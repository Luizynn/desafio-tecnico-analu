/**
 * GET /professionals/:id/availability (API-CA-23 a 28 e API-CA-41).
 *
 * Contrato para o engenheiro (B4-T2):
 *
 * - `src/adapters/inbound/http/app.ts` exporta
 *   `createApp({ repositories, clock }): Hono`, com as portas `Repositories` e
 *   `Clock`. Criar o app não lê o banco nem o relógio. O `app` fixo deixa de
 *   existir (o `main.ts` passa a chamar `createApp`) e `GET /health` continua.
 * - `schemas.ts`: schemas Zod da entrada. `routes/availability.ts`: valida,
 *   chama `createGetAvailability` e formata a saída (API-D-13).
 * - `errors.ts`: tradutor central de erros para HTTP (API-D-15). Corpo sempre
 *   `{ error: { code, message } }`; só `VALIDATION_ERROR` leva também
 *   `error.details: { field, message }[]` (o texto de `details` é livre).
 * - Erro inesperado (repositório lança): 500 com `INTERNAL_ERROR` e
 *   "Erro inesperado. Tente de novo.", sem nada do erro original na resposta
 *   (ponto em aberto 2 das tarefas, aprovado).
 * - `start` e `end`: `YYYY-MM-DDTHH:MM:SS±HH:MM`, sem milissegundos e nunca `Z`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import {
  createClockFromEnv,
  createFixedClock,
} from '../../../../src/adapters/outbound/clock'
import {
  createDatabase,
  type DatabaseConnection,
} from '../../../../src/adapters/outbound/postgres/client'
import { createPostgresRepositories } from '../../../../src/adapters/outbound/postgres/repositories'
import { seedDatabase } from '../../../../src/adapters/outbound/postgres/seed'
import type { Repositories } from '../../../../src/application/ports/repositories'
import {
  ANA_FULL_DAY,
  ANA_ID,
  BRUNO_ID,
  UNKNOWN_ID,
  testRepositories,
} from '../../../support/application'
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../../../support/database'
import { NOW } from '../../../support/fixtures'

interface Slot {
  time: string
  start: string
  end: string
}

interface Availability {
  professionalId: string
  timeZone: string
  durationMinutes: number
  from: string
  to: string
  days: { date: string; weekday: string; slots: Slot[] }[]
}

interface ErrorBody {
  error: {
    code: string
    message: string
    details?: { field: string; message: string }[]
  }
}

const WEEK = 'from=2027-03-01&to=2027-03-07'

const BRUNO_FULL_DAY = [
  '09:00',
  '09:45',
  '10:30',
  '11:15',
  '12:00',
  '12:45',
  '13:30',
  '14:15',
]

function testApp(now = NOW) {
  return createApp({
    repositories: testRepositories(),
    clock: createFixedClock(new Date(now)),
  })
}

function get(query: string, { professionalId = ANA_ID, app = testApp() } = {}) {
  return app.request(`/professionals/${professionalId}/availability?${query}`)
}

/** Corpo de uma resposta que precisa ser 200. */
async function availability(
  query: string,
  options?: Parameters<typeof get>[1],
): Promise<Availability> {
  const response = await get(query, options)
  expect(response.status).toBe(200)
  return (await response.json()) as Availability
}

const times = (body: Availability, date: string) =>
  body.days.find((day) => day.date === date)?.slots.map((slot) => slot.time)

describe('formato da resposta (API-CA-23)', () => {
  it('devolve exatamente os campos da API-D-13', async () => {
    const response = await get('from=2027-03-01&to=2027-03-02', {
      professionalId: BRUNO_ID,
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    const slot = (time: string, end: string) => ({
      time,
      start: `2027-03-02T${time}:00-03:00`,
      end: `2027-03-02T${end}:00-03:00`,
    })
    expect(await response.json()).toEqual({
      professionalId: BRUNO_ID,
      timeZone: 'America/Sao_Paulo',
      durationMinutes: 45,
      from: '2027-03-01',
      to: '2027-03-02',
      days: [
        { date: '2027-03-01', weekday: 'monday', slots: [] },
        {
          date: '2027-03-02',
          weekday: 'tuesday',
          slots: [
            slot('09:00', '09:45'),
            slot('09:45', '10:30'),
            slot('10:30', '11:15'),
            slot('11:15', '12:00'),
            slot('12:00', '12:45'),
            slot('12:45', '13:30'),
            slot('13:30', '14:15'),
            slot('14:15', '15:00'),
          ],
        },
      ],
    })
  })

  it('traz a semana da Ana com o primeiro slot de terça às 08:00 em -03:00', async () => {
    const body = await availability(WEEK)

    expect(body).toMatchObject({
      professionalId: ANA_ID,
      timeZone: 'America/Sao_Paulo',
      durationMinutes: 30,
      from: '2027-03-01',
      to: '2027-03-07',
    })
    expect(body.days[1]).toMatchObject({
      date: '2027-03-02',
      weekday: 'tuesday',
    })
    expect(body.days[1]?.slots[0]).toEqual({
      time: '08:00',
      start: '2027-03-02T08:00:00-03:00',
      end: '2027-03-02T08:30:00-03:00',
    })
  })

  it('usa o relógio injetado para tirar os horários que já passaram', async () => {
    const app = testApp('2027-03-02T14:00:00-03:00')

    const body = await availability('from=2027-03-02&to=2027-03-02', { app })

    // Antecedência de 120 minutos: o primeiro marcável é 16:00.
    expect(times(body, '2027-03-02')).toEqual([
      '16:00',
      '16:30',
      '17:00',
      '17:30',
    ])
  })
})

describe('todos os dias do período (API-CA-24)', () => {
  it('lista os 7 dias em ordem, cada um com o dia da semana', async () => {
    const body = await availability(WEEK)

    expect(body.days.map((day) => [day.date, day.weekday])).toEqual([
      ['2027-03-01', 'monday'],
      ['2027-03-02', 'tuesday'],
      ['2027-03-03', 'wednesday'],
      ['2027-03-04', 'thursday'],
      ['2027-03-05', 'friday'],
      ['2027-03-06', 'saturday'],
      ['2027-03-07', 'sunday'],
    ])
  })

  it('mantém sábado e domingo com a lista de slots vazia', async () => {
    const body = await availability(WEEK)

    expect(times(body, '2027-03-06')).toEqual([])
    expect(times(body, '2027-03-07')).toEqual([])
  })

  it('traz os slots de cada dia em ordem crescente', async () => {
    const body = await availability(WEEK)

    expect(times(body, '2027-03-02')).toEqual(ANA_FULL_DAY)
    for (const day of body.days) {
      const starts = day.slots.map((slot) => Date.parse(slot.start))
      expect(starts).toEqual([...starts].sort((a, b) => a - b))
    }
  })

  it.each([
    ['no passado', '2027-02-22'],
    ['depois do horizonte', '2027-05-10'],
  ])('dia %s responde 200 com o dia vazio', async (_case, date) => {
    const body = await availability(`from=${date}&to=${date}`)

    expect(body.days).toEqual([{ date, weekday: 'monday', slots: [] }])
  })
})

describe('validação do período (API-CA-25 e API-CA-26)', () => {
  it.each([
    ['sem from', 'to=2027-03-07', ['from']],
    ['sem to', 'from=2027-03-01', ['to']],
    ['sem from e sem to', '', ['from', 'to']],
    ['com from vazio', 'from=&to=2027-03-07', ['from']],
    ['com from em dd/mm/aaaa', 'from=01/03/2027&to=2027-03-07', ['from']],
    ['com to em dd/mm/aaaa', 'from=2027-03-01&to=07/03/2027', ['to']],
    ['com from que não existe', 'from=2027-02-30&to=2027-03-07', ['from']],
    ['com to que não existe', 'from=2027-02-01&to=2027-02-30', ['to']],
    ['com from depois de to', 'from=2027-03-07&to=2027-03-01', ['from']],
    ['com 32 dias', 'from=2027-03-01&to=2027-04-01', ['to']],
  ])(
    'pedido %s responde 400 e aponta o campo',
    async (_case, query, fields) => {
      const response = await get(query)

      expect(response.status).toBe(400)
      const { error } = (await response.json()) as ErrorBody
      expect(error.code).toBe('VALIDATION_ERROR')
      expect(error.message).toBe('Dados inválidos.')
      expect([...new Set(error.details?.map((d) => d.field))].sort()).toEqual(
        fields,
      )
      for (const detail of error.details ?? [])
        expect(detail.message).toEqual(expect.any(String))
    },
  )

  it('aceita um período de 31 dias', async () => {
    const body = await availability('from=2027-03-01&to=2027-03-31')

    expect(body.days).toHaveLength(31)
    expect(body.days.at(-1)?.date).toBe('2027-03-31')
  })

  it('aceita from igual a to e devolve um dia', async () => {
    const body = await availability('from=2027-03-02&to=2027-03-02')

    expect(body.days.map((day) => day.date)).toEqual(['2027-03-02'])
  })
})

describe('profissional não encontrado (API-CA-27)', () => {
  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['um id mal formado', 'abc'],
  ])('%s responde 404 PROFESSIONAL_NOT_FOUND', async (_case, id) => {
    const response = await get(WEEK, { professionalId: id })

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({
      error: {
        code: 'PROFESSIONAL_NOT_FOUND',
        message: 'Profissional não encontrado.',
      },
    })
  })
})

describe('fuso do processo (API-CA-28)', () => {
  const originalTimeZone = process.env.TZ

  afterAll(() => {
    // O `bun test` roda em UTC quando `TZ` não vem definida.
    process.env.TZ = originalTimeZone ?? 'Etc/UTC'
  })

  it('escreve todo start e end com offset -03:00, nunca Z', async () => {
    const body = await availability(WEEK)

    const instants = body.days
      .flatMap((day) => day.slots)
      .flatMap((slot) => [slot.start, slot.end])
    expect(instants.length).toBeGreaterThan(0)
    for (const instant of instants)
      expect(instant).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00-03:00$/)
  })

  it.each([
    ['UTC', 0],
    ['Asia/Tokyo', -540],
    ['America/New_York', 300],
  ])('responde igual com o processo em %s', async (timeZone, offset) => {
    process.env.TZ = timeZone
    // Garante que a troca de fuso valeu, para o teste não passar em branco.
    expect(new Date('2027-03-01T12:00:00Z').getTimezoneOffset()).toBe(offset)

    const body = await availability('from=2027-03-02&to=2027-03-02')

    expect(body.days[0]?.date).toBe('2027-03-02')
    expect(body.days[0]?.slots).toHaveLength(16)
    expect(body.days[0]?.slots[0]?.start).toBe('2027-03-02T08:00:00-03:00')
    expect(body.days[0]?.slots.at(-1)?.end).toBe('2027-03-02T18:00:00-03:00')
  })
})

describe('erro inesperado', () => {
  const INTERNAL_DETAIL = 'falha-interna-de-teste em tabela_secreta'

  const failing = async () => {
    throw new Error(INTERNAL_DETAIL)
  }

  it.each<[string, (base: Repositories) => Repositories]>([
    [
      'de profissionais',
      (base) => ({
        ...base,
        professionals: { ...base.professionals, findById: failing },
      }),
    ],
    [
      'de consultas',
      (base) => ({
        ...base,
        appointments: {
          ...base.appointments,
          listByProfessional: failing,
        },
      }),
    ],
  ])(
    'repositório %s que lança responde 500 sem detalhe interno',
    async (_case, broken) => {
      const app = createApp({
        repositories: broken(testRepositories()),
        clock: createFixedClock(new Date(NOW)),
      })

      const response = await get(WEEK, { app })

      expect(response.status).toBe(500)
      const text = await response.text()
      expect(text).not.toContain(INTERNAL_DETAIL)
      expect(JSON.parse(text)).toEqual({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Erro inesperado. Tente de novo.',
        },
      })
    },
  )
})

describeWithDatabase('demonstração do seed pela rota (API-CA-41)', () => {
  // Os ids fixos da API-D-19.
  const SEED_ANA = '22222222-2222-4222-8222-222222222222'
  const SEED_BRUNO = '33333333-3333-4333-8333-333333333333'

  let testDb: TestDatabase
  let connection: DatabaseConnection

  beforeAll(async () => {
    testDb = await createTestDatabase()
    connection = createDatabase(testDb.url)
    await seedDatabase(connection.db)
  }, 30_000)

  afterAll(async () => {
    await connection?.close()
    await testDb?.drop()
  }, 30_000)

  function demoWeek(professionalId: string) {
    const app = createApp({
      repositories: createPostgresRepositories(connection.db),
      clock: createClockFromEnv({ API_NOW: '2027-02-26T09:00:00-03:00' }),
    })
    return availability(WEEK, { professionalId, app })
  }

  const without = (...removed: string[]) =>
    ANA_FULL_DAY.filter((time) => !removed.includes(time))

  it('devolve a semana da Dra. Ana com os horários livres de cada dia', async () => {
    const body = await demoWeek(SEED_ANA)

    expect(
      body.days.map((day) => [day.date, day.slots.map((s) => s.time)]),
    ).toEqual([
      // Paula Reis ocupa 09:00; a consulta cancelada das 10:00 está livre.
      ['2027-03-01', without('09:00')],
      ['2027-03-02', ANA_FULL_DAY],
      ['2027-03-03', []],
      ['2027-03-04', without('14:00', '14:30', '15:00', '15:30')],
      ['2027-03-05', ANA_FULL_DAY],
      ['2027-03-06', []],
      ['2027-03-07', []],
    ])
  })

  it('devolve a semana do Dr. Bruno de terça a sábado', async () => {
    const body = await demoWeek(SEED_BRUNO)

    expect(body.durationMinutes).toBe(45)
    expect(
      body.days.map((day) => [day.date, day.slots.map((s) => s.time)]),
    ).toEqual([
      ['2027-03-01', []],
      ['2027-03-02', BRUNO_FULL_DAY],
      ['2027-03-03', BRUNO_FULL_DAY],
      ['2027-03-04', BRUNO_FULL_DAY],
      ['2027-03-05', BRUNO_FULL_DAY],
      ['2027-03-06', BRUNO_FULL_DAY],
      ['2027-03-07', []],
    ])
  })
})
