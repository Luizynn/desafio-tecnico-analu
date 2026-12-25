/**
 * A página da agenda nos modos fake e API (R-T4). CA-401 a CA-404, CA-408 e
 * CA-409; D-80 e D-81.
 *
 * Desenha a rota de verdade (`AgendaRoute`): só o router do Next, o relógio
 * (`Date`) e o `fetch` global são falsos. Sem rede.
 */
import { Suspense } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AgendaRoute } from '@/app/agenda-route'
import { installDialogStub } from './helpers/dialog-stub'
import {
  BASE_URL,
  CLINIC_ID,
  clinicBody,
  createFakeFetch,
  expectPlainGet,
  readRoutes,
  type Handler,
} from './helpers/fake-fetch'

const navigation = vi.hoisted(() => ({
  search: '',
  router: { push: () => {}, replace: () => {} },
}))

vi.mock('next/navigation', () => ({
  useRouter: () => navigation.router,
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(navigation.search),
}))

installDialogStub()

const CLINIC_URL = `${BASE_URL}/clinics/${CLINIC_ID}`
const OTHER_CLINIC = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const MODE_NOTICE = `Dados da API em ${BASE_URL}. As mudanças ficam salvas no banco.`
const SEED_WEEK = 'semana=2027-03-01&dia=2027-03-01'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-02-26T09:00:00-03:00'))
  vi.stubEnv('NEXT_PUBLIC_API_URL', undefined)
  vi.stubEnv('NEXT_PUBLIC_CLINIC_ID', undefined)
  navigation.search = SEED_WEEK
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function openAgenda({
  url,
  clinicId,
  handler = readRoutes(),
}: { url?: string; clinicId?: string; handler?: Handler } = {}) {
  vi.stubEnv('NEXT_PUBLIC_API_URL', url)
  vi.stubEnv('NEXT_PUBLIC_CLINIC_ID', clinicId)
  const server = createFakeFetch(handler)
  vi.stubGlobal('fetch', server.fetch)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <Suspense fallback={null}>
        <AgendaRoute />
      </Suspense>
    </QueryClientProvider>,
  )
  return server
}

const professionalOptions = () =>
  within(screen.getByRole('combobox', { name: 'Profissional' }))
    .getAllByRole('option')
    .map((option) => option.textContent)

async function waitForProfessionals(expected: readonly string[]) {
  await screen.findByRole('combobox', { name: 'Profissional' })
  await waitFor(() =>
    expect(professionalOptions()).toEqual(['Todos', ...expected]),
  )
}

const SEED_PROFESSIONALS = ['Dra. Ana Exemplo', 'Dr. Bruno Fictício']
const FAKE_PROFESSIONALS = [...SEED_PROFESSIONALS, 'Dra. Carla Modelo']

/** O menor elemento com a frase, mesmo que o endereço esteja num `<span>`. */
function withText(sentence: string) {
  const has = (element: Element) =>
    element.textContent?.replace(/\s+/g, ' ').includes(sentence) ?? false
  return (_content: string, element: Element | null) =>
    element !== null && has(element) && ![...element.children].some(has)
}

const findNotice = (sentence: string) => screen.findByText(withText(sentence))

function expectNoModeNotice() {
  expect(document.body).not.toHaveTextContent('Dados da API')
  expect(document.body).not.toHaveTextContent('Endereço da API inválido')
}

describe('sem endereço (CA-401)', () => {
  it.each([
    ['ausente', undefined],
    ['vazia', ''],
    ['só com espaços', '   '],
  ])(
    'com a variável %s, mostra os dados de exemplo, sem pedido e sem aviso',
    async (_case, url) => {
      const server = openAgenda({ url })

      await waitForProfessionals(FAKE_PROFESSIONALS)

      expect(server.requests).toEqual([])
      expectNoModeNotice()
    },
  )
})

describe('com endereço (CA-402)', () => {
  it('o primeiro pedido é o da clínica, e o filtro tem os dois profissionais dela', async () => {
    const server = openAgenda({ url: BASE_URL })

    await waitForProfessionals(SEED_PROFESSIONALS)

    expect(server.requests[0]?.url).toBe(CLINIC_URL)
    server.requests.forEach(expectPlainGet)
  })

  it('mostra as consultas que vieram da API', async () => {
    openAgenda({ url: BASE_URL })

    expect(await screen.findByText('Paula Reis')).toBeVisible()
    expect(screen.getByText('Marcos Exemplo')).toBeVisible()
  })

  it('avisa no topo que os dados são da API', async () => {
    openAgenda({ url: BASE_URL })

    const notice = await findNotice(MODE_NOTICE)

    const title = screen.getByRole('heading', { level: 1 })
    expect(
      notice.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('o aviso não é região viva nem entra na ordem do Tab', async () => {
    openAgenda({ url: BASE_URL })

    const notice = await findNotice(MODE_NOTICE)

    expect(
      notice.closest(
        '[aria-live], [role="status"], [role="alert"], [role="log"], a, button',
      ),
    ).toBeNull()
    expect(
      notice.querySelector('a, button, input, select, [tabindex]'),
    ).toBeNull()
  })

  it('com barra no fim, os pedidos e o aviso saem sem ela', async () => {
    const server = openAgenda({ url: `${BASE_URL}/` })

    expect(await findNotice(MODE_NOTICE)).toBeVisible()
    await screen.findByText('Paula Reis')

    expect(server.urls()).toContain(CLINIC_URL)
    expect(server.urls().join(' ')).not.toContain('3001//')
  })
})

describe('endereço inválido (CA-403)', () => {
  it.each(['localhost:3001', 'ftp://exemplo.test'])(
    'com %s, usa os dados de exemplo e avisa',
    async (url) => {
      const server = openAgenda({ url })

      expect(
        await findNotice(
          `Endereço da API inválido (${url}). A agenda usa os dados de exemplo.`,
        ),
      ).toBeVisible()
      await waitForProfessionals(FAKE_PROFESSIONALS)
      expect(server.requests).toEqual([])
    },
  )
})

describe('outra clínica (CA-404)', () => {
  it('os pedidos de leitura usam o id informado', async () => {
    const server = openAgenda({
      url: BASE_URL,
      clinicId: OTHER_CLINIC,
      handler: readRoutes({ clinicId: OTHER_CLINIC }),
    })

    await screen.findByText('Paula Reis')

    for (const url of server.urls()) {
      expect(url).toContain(`/clinics/${OTHER_CLINIC}`)
    }
  })
})

describe('clínica fora do fuso de São Paulo (CA-408)', () => {
  const openManaus = () =>
    openAgenda({
      url: BASE_URL,
      handler: readRoutes({
        clinic: clinicBody({ timeZone: 'America/Manaus' }),
      }),
    })

  it('mostra o bloco de erro de carga e não pede consulta', async () => {
    const server = openManaus()

    const alert = await screen.findByRole('alert')

    expect(alert).toHaveTextContent('Não foi possível carregar a agenda')
    expect(
      within(alert).getByRole('button', { name: 'Tentar de novo' }),
    ).toBeVisible()
    expect(server.urls().filter((url) => url !== CLINIC_URL)).toEqual([])
  })

  it('o aviso diz o fuso da clínica', async () => {
    openManaus()

    expect(
      await findNotice(
        'A clínica da API está no fuso America/Manaus. A agenda só funciona no fuso de São Paulo.',
      ),
    ).toBeVisible()
    expect(await findNotice(MODE_NOTICE)).toBeVisible()
  })
})

describe('visão do mês no modo API (CA-409)', () => {
  it('pede a clínica e uma semana de sete dias por linha da grade', async () => {
    navigation.search = `${SEED_WEEK}&visao=mes`
    const server = openAgenda({ url: BASE_URL })

    const expected = [
      CLINIC_URL,
      ...[
        ['2027-03-01', '2027-03-07'],
        ['2027-03-08', '2027-03-14'],
        ['2027-03-15', '2027-03-21'],
        ['2027-03-22', '2027-03-28'],
        ['2027-03-29', '2027-04-04'],
      ].map(([from, to]) => `${CLINIC_URL}/appointments?from=${from}&to=${to}`),
    ]
    await waitFor(() =>
      expect(server.urls().toSorted()).toEqual(expected.toSorted()),
    )
  })
})
