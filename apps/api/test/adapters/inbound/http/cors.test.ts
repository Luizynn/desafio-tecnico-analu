/**
 * CORS (I1-T5). API-CA-63; API-D-30.
 *
 * CONTRATO para o engenheiro (I1-T6)
 *
 *   - `createApp({ repositories, clock, corsOrigins? })`: lista de origens
 *     permitidas. Sem o parâmetro, vale ['http://localhost:3000'].
 *   - Origem da lista: `Access-Control-Allow-Origin` com o valor exato, também
 *     nas respostas de erro. Fora da lista ou sem `Origin`: sem o cabeçalho.
 *   - OPTIONS de origem permitida: 204, métodos GET, POST, DELETE e OPTIONS,
 *     cabeçalho permitido só `Content-Type`.
 *   - Nunca `*` nem `Access-Control-Allow-Credentials`.
 *   - `main.ts` lê `CORS_ORIGINS` (origens separadas por vírgula; sem valor ou
 *     vazia vale o padrão) e passa a lista ao `createApp`.
 *   - `*` na lista (sozinho ou no meio) é configuração inválida: o servidor
 *     não sobe, sai com código 1 e a mensagem cita `CORS_ORIGINS` e `*`
 *     (API-D-30, item 2: nunca `*`).
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { join } from 'node:path'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
import type { Repositories } from '../../../../src/application/ports/repositories'
import {
  ANA_ID,
  UNKNOWN_ID,
  testRepositories,
} from '../../../support/application'
import { NOW } from '../../../support/fixtures'

const FRONT = 'http://localhost:3000'
const LOOPBACK = 'http://127.0.0.1:3000'
const OUTSIDE = 'http://exemplo.test'
const ALLOW_ORIGIN = 'access-control-allow-origin'

const AVAILABILITY = `/professionals/${ANA_ID}/availability?from=2027-03-02&to=2027-03-02`

let repositories: Repositories

beforeEach(() => {
  repositories = testRepositories()
})

function testApp(corsOrigins?: string[]) {
  return createApp({
    repositories,
    clock: createFixedClock(new Date(NOW)),
    ...(corsOrigins ? { corsOrigins } : {}),
  })
}

type App = ReturnType<typeof testApp>

function preflight(
  app: App,
  origin: string,
  method = 'DELETE',
  headers = 'content-type',
) {
  return app.request(`/appointments/${UNKNOWN_ID}`, {
    method: 'OPTIONS',
    headers: {
      origin,
      'access-control-request-method': method,
      'access-control-request-headers': headers,
    },
  })
}

const getFrom = (app: App, origin: string, path = AVAILABILITY) =>
  app.request(path, { headers: { origin } })

/** Os itens de um cabeçalho de lista, em minúsculas e em ordem. */
const listHeader = (response: Response, name: string) =>
  (response.headers.get(name) ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .sort()

describe('origem padrão (API-CA-63)', () => {
  it('responde o OPTIONS de DELETE com 204 e a origem', async () => {
    const response = await preflight(testApp(), FRONT)

    expect(response.status).toBe(204)
    expect(response.headers.get(ALLOW_ORIGIN)).toBe(FRONT)
  })

  it('permite os métodos GET, POST, DELETE e OPTIONS, e nenhum outro', async () => {
    const response = await preflight(testApp(), FRONT)

    expect(listHeader(response, 'access-control-allow-methods')).toEqual([
      'delete',
      'get',
      'options',
      'post',
    ])
  })

  it('permite só o cabeçalho Content-Type, mesmo que peçam outros', async () => {
    const response = await preflight(
      testApp(),
      FRONT,
      'POST',
      'content-type,authorization',
    )

    expect(listHeader(response, 'access-control-allow-headers')).toEqual([
      'content-type',
    ])
  })

  it('põe a origem na resposta do GET', async () => {
    const response = await getFrom(testApp(), FRONT)

    expect(response.status).toBe(200)
    expect(response.headers.get(ALLOW_ORIGIN)).toBe(FRONT)
  })

  it.each([
    [
      'recusa de validação',
      `/professionals/${ANA_ID}/availability`,
      400,
    ] as const,
    ['rota inexistente', '/nada', 404] as const,
  ])(
    'põe a origem numa %s, para o front ler o erro',
    async (_case, path, status) => {
      const response = await getFrom(testApp(), FRONT, path)

      expect(response.status).toBe(status)
      expect(response.headers.get(ALLOW_ORIGIN)).toBe(FRONT)
    },
  )
})

describe('origem fora da lista (API-CA-63)', () => {
  it.each([
    OUTSIDE,
    'http://localhost:3001',
    'https://localhost:3000',
    'http://localhost:3000.exemplo.test',
    'null',
  ])('não libera o GET de %s', async (origin) => {
    const response = await getFrom(testApp(), origin)

    expect(response.headers.get(ALLOW_ORIGIN)).toBeNull()
  })

  it('não libera o OPTIONS', async () => {
    const response = await preflight(testApp(), OUTSIDE)

    expect(response.headers.get(ALLOW_ORIGIN)).toBeNull()
  })
})

describe('lista de origens (API-CA-63)', () => {
  it.each([FRONT, LOOPBACK])(
    'libera %s quando as duas estão na lista',
    async (origin) => {
      const app = testApp([FRONT, LOOPBACK])

      const options = await preflight(app, origin)
      const get = await getFrom(app, origin)

      expect(options.headers.get(ALLOW_ORIGIN)).toBe(origin)
      expect(get.headers.get(ALLOW_ORIGIN)).toBe(origin)
    },
  )

  it('a lista informada substitui a origem padrão', async () => {
    const app = testApp([LOOPBACK])

    const allowed = await getFrom(app, LOOPBACK)
    const replaced = await getFrom(app, FRONT)

    expect(allowed.headers.get(ALLOW_ORIGIN)).toBe(LOOPBACK)
    expect(replaced.headers.get(ALLOW_ORIGIN)).toBeNull()
  })
})

describe('pedido sem Origin e cabeçalhos proibidos (API-CA-63)', () => {
  it('atende o pedido sem Origin como hoje, sem cabeçalho de origem', async () => {
    const response = await testApp().request('/appointments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        professionalId: ANA_ID,
        start: '2027-03-02T09:00:00-03:00',
        patientName: 'Paula Reis',
      }),
    })

    expect(response.status).toBe(201)
    expect(response.headers.get(ALLOW_ORIGIN)).toBeNull()
  })

  it.each([FRONT, OUTSIDE])(
    'nunca responde * nem libera credenciais para %s',
    async (origin) => {
      const app = testApp()

      for (const response of [
        await preflight(app, origin),
        await getFrom(app, origin),
      ]) {
        expect(response.headers.get(ALLOW_ORIGIN)).not.toBe('*')
        expect(
          response.headers.get('access-control-allow-credentials'),
        ).toBeNull()
      }
    },
  )
})

// O `main.ts` é quem lê a variável: só subindo o servidor para conferir. O
// /health e o OPTIONS não tocam o banco, então a URL dele pode ser qualquer uma.
describe('CORS_ORIGINS no servidor (API-CA-63)', () => {
  let server: ReturnType<typeof Bun.spawn> | undefined

  afterEach(async () => {
    server?.kill()
    await server?.exited
    server = undefined
  })

  async function freePort(): Promise<number> {
    const probe = Bun.serve({ port: 0, fetch: () => new Response() })
    const { port } = probe
    await probe.stop(true)
    return port!
  }

  async function startServer(corsOrigins: string): Promise<string> {
    const port = await freePort()
    server = Bun.spawn([process.execPath, 'src/main.ts'], {
      cwd: join(import.meta.dir, '../../../..'),
      // Variável definida, mesmo vazia, vale mais que a de um `.env` local.
      env: {
        ...process.env,
        PORT: String(port),
        CORS_ORIGINS: corsOrigins,
        DATABASE_URL: 'postgres://teste:teste@127.0.0.1:1/teste',
        API_NOW: NOW,
      },
      stdout: 'ignore',
      stderr: 'inherit',
    })
    const url = `http://localhost:${port}`
    for (let attempt = 0; attempt < 200; attempt++) {
      try {
        await fetch(`${url}/health`)
        return url
      } catch {
        await Bun.sleep(25)
      }
    }
    throw new Error('O servidor não subiu em 5 segundos.')
  }

  const allowedOrigin = async (url: string, origin: string) =>
    (await fetch(`${url}/health`, { headers: { origin } })).headers.get(
      ALLOW_ORIGIN,
    )

  it('sem valor, libera só http://localhost:3000', async () => {
    const url = await startServer('')

    expect(await allowedOrigin(url, FRONT)).toBe(FRONT)
    expect(await allowedOrigin(url, LOOPBACK)).toBeNull()
  }, 15_000)

  it('com duas origens separadas por vírgula, libera as duas', async () => {
    const url = await startServer(`${FRONT},${LOOPBACK}`)

    expect(await allowedOrigin(url, FRONT)).toBe(FRONT)
    expect(await allowedOrigin(url, LOOPBACK)).toBe(LOOPBACK)
    expect(await allowedOrigin(url, OUTSIDE)).toBeNull()
  }, 15_000)

  it.each(['*', ' * ', `${FRONT},*`])(
    'com "%s" não sobe: sai com código 1 e explica o motivo',
    async (corsOrigins) => {
      const child = Bun.spawn([process.execPath, 'src/main.ts'], {
        cwd: join(import.meta.dir, '../../../..'),
        env: {
          ...process.env,
          PORT: String(await freePort()),
          CORS_ORIGINS: corsOrigins,
          DATABASE_URL: 'postgres://teste:teste@127.0.0.1:1/teste',
          API_NOW: NOW,
        },
        stdout: 'ignore',
        stderr: 'pipe',
      })
      server = child

      const exit = await Promise.race([
        child.exited,
        Bun.sleep(5_000).then(() => 'continuou no ar'),
      ])

      expect(exit).toBe(1)
      const message = await new Response(child.stderr).text()
      expect(message).toContain('CORS_ORIGINS')
      expect(message).toContain('*')
    },
    15_000,
  )
})
