/**
 * A página da agenda nos modos fake e API. R-T4: CA-401 a CA-404, CA-408 e
 * CA-409. R-T6: CA-410 a CA-415. R-T8: CA-416 a CA-418. R-T10: CA-419 e
 * CA-420. D-80 a D-88.
 *
 * Desenha a rota de verdade (`AgendaRoute`): só o router do Next, o relógio
 * (`Date`) e o `fetch` global são falsos. Sem rede.
 */
import { Suspense } from 'react'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AgendaRoute } from '@/app/agenda-route'
import {
  alertText,
  avisoCom,
  choose,
  dialog,
  menuButton,
  rowOf,
  type User,
} from './helpers/agenda-harness'
import { installDialogStub } from './helpers/dialog-stub'
import {
  apiError,
  apiRoutes,
  appointmentBody,
  BASE_URL,
  BRUNO_ID,
  CLINIC_ID,
  clinicBody,
  createFakeFetch,
  expectPlainGet,
  json,
  marcosBody,
  PAULA_ID,
  readRoutes,
  sentChanges,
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
  vi.restoreAllMocks()
  window.localStorage.clear()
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

// --- Alterações pela tela (R-T6, R-T8 e R-T10) -------------------------------

const PAULA = 'Paula Reis'
const LIA = 'Lia Exemplo'
const NEW_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001'
const APPOINTMENT_URL = `${BASE_URL}/appointments/${PAULA_ID}`
const SERVICE_30 = '77777777-7777-4777-8777-000000000001'
const NOT_CREATED = `A consulta de ${LIA} não foi criada. Revise os dados.`

const confirmed = () => json(appointmentBody({ status: 'confirmed' }))
const offline: Handler = () => Promise.reject(new TypeError('Failed to fetch'))

/** Leituras com a Paula Reis no status pedido. */
const readsWith = (status: string, clinic = clinicBody()) =>
  readRoutes({
    clinic,
    appointments: [appointmentBody({ status }), marcosBody()],
  })

async function openWithPaula(
  changes: Handler,
  {
    status = 'scheduled',
    clinic,
  }: { status?: string; clinic?: ReturnType<typeof clinicBody> } = {},
) {
  const user = userEvent.setup()
  const server = openAgenda({
    url: BASE_URL,
    handler: apiRoutes(changes, readsWith(status, clinic)),
  })
  await screen.findByText(PAULA)
  return { server, user }
}

/** Resposta que só sai quando o teste mandar. */
function held() {
  let release: (response: Response) => void = () => {}
  const response = new Promise<Response>((resolve) => {
    release = resolve
  })
  return {
    handler: (() => response) as Handler,
    release: (value: Response) => act(async () => release(value)),
  }
}

const sent = (server: ReturnType<typeof createFakeFetch>) =>
  sentChanges(server).map(({ method, url, body }) => ({
    method,
    url,
    body: body === null ? null : (JSON.parse(body) as unknown),
  }))

const statusRequest = (status: string) => ({
  method: 'POST',
  url: `${APPOINTMENT_URL}/status`,
  body: { status },
})

async function expectRowStatus(patient: string, label: string) {
  expect(await rowOf(patient)).toHaveTextContent(label)
}

async function cancelPaula(user: User) {
  await choose(user, PAULA, 'Cancelar')
  await user.click(
    within(dialog('Cancelar a consulta?')).getByRole('button', {
      name: 'Cancelar consulta',
    }),
  )
}

const undoButton = () =>
  screen.findByRole('button', {
    name: `Desfazer cancelamento de ${PAULA}`,
  })

async function reschedulePaula(user: User) {
  await choose(user, PAULA, 'Remarcar')
  const form = within(dialog('Remarcar consulta'))
  fireEvent.change(form.getByLabelText('Nova data'), {
    target: { value: '2027-03-08' },
  })
  fireEvent.change(form.getByLabelText('Horário'), {
    target: { value: '10:00' },
  })
  await user.click(form.getByRole('button', { name: 'Salvar nova data' }))
}

async function createLia(user: User) {
  const button = await screen.findByRole('button', { name: 'Nova consulta' })
  await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'))
  await user.click(button)
  const form = within(dialog('Nova consulta'))
  await user.type(form.getByLabelText('Paciente'), ` ${LIA} `)
  fireEvent.change(form.getByLabelText('Profissional'), {
    target: { value: BRUNO_ID },
  })
  fireEvent.change(form.getByLabelText('Data'), {
    target: { value: '2027-03-02' },
  })
  fireEvent.change(form.getByLabelText('Horário'), {
    target: { value: '10:00' },
  })
  await user.click(form.getByRole('button', { name: 'Criar consulta' }))
}

const createdLia = () =>
  json(
    appointmentBody({
      id: NEW_ID,
      professionalId: BRUNO_ID,
      patientName: LIA,
      start: '2027-03-02T10:00:00-03:00',
      serviceId: SERVICE_30,
    }),
    201,
  )

const noReviewButton = () =>
  expect(screen.queryByRole('button', { name: /^Revisar/ })).toBeNull()

describe('mudar o status pela tela (CA-410)', () => {
  it('a pílula muda na hora e o aviso sai com a resposta', async () => {
    const gate = held()
    const { server, user } = await openWithPaula(gate.handler)

    await choose(user, PAULA, 'Confirmar')

    await expectRowStatus(PAULA, 'Confirmada')
    await expectRowStatus(PAULA, 'Salvando…')
    await waitFor(() =>
      expect(sent(server)).toEqual([statusRequest('confirmed')]),
    )
    await gate.release(confirmed())
    await avisoCom('Consulta de Paula Reis confirmada.')
  })

  it.each([
    ['Realizada', 'completed'],
    ['Não compareceu', 'no_show'],
  ])('"%s" numa consulta que já passou manda %s', async (label, status) => {
    vi.setSystemTime(new Date('2027-03-01T12:00:00-03:00'))
    const { server, user } = await openWithPaula(
      () => json(appointmentBody({ status })),
      { status: 'confirmed' },
    )

    await choose(user, PAULA, label)

    await waitFor(() => expect(sent(server)).toEqual([statusRequest(status)]))
  })
})

describe('cancelar e desfazer pela tela (CA-411, CA-412)', () => {
  const cancelled = () => json(appointmentBody({ status: 'cancelled' }))
  /** O DELETE dá certo; o desfazer responde o que o teste disser. */
  const cancelThen =
    (undoResponse: () => Response): Handler =>
    ({ method }) =>
      method === 'DELETE' ? cancelled() : undoResponse()

  it('cancelar manda o motivo fixo e oferece "Desfazer"', async () => {
    const { server, user } = await openWithPaula(cancelled, {
      status: 'confirmed',
    })

    await cancelPaula(user)

    await avisoCom('Consulta de Paula Reis cancelada.')
    expect(await undoButton()).toBeVisible()
    expect(sent(server)).toEqual([
      {
        method: 'DELETE',
        url: APPOINTMENT_URL,
        body: { reason: 'Cancelada pela recepção na agenda.' },
      },
    ])
  })

  it('o diálogo de cancelar não ganha campo', async () => {
    const { user } = await openWithPaula(cancelled, { status: 'confirmed' })

    await choose(user, PAULA, 'Cancelar')

    expect(
      within(dialog('Cancelar a consulta?')).queryByRole('textbox'),
    ).toBeNull()
  })

  it('"Desfazer" chama a rota sem corpo e avisa o status restaurado', async () => {
    const { server, user } = await openWithPaula(cancelThen(confirmed), {
      status: 'confirmed',
    })
    await cancelPaula(user)

    await user.click(await undoButton())

    await avisoCom(
      'Cancelamento desfeito. A consulta de Paula Reis voltou para Confirmada.',
    )
    expect(sent(server).at(-1)).toEqual({
      method: 'POST',
      url: `${APPOINTMENT_URL}/undo-cancellation`,
      body: null,
    })
  })

  it.each([
    ['UNDO_NOT_ALLOWED', 'Este cancelamento não pode mais ser desfeito.'],
    ['SLOT_TAKEN', 'Horário já ocupado.'],
  ])(
    'desfazer recusado com %s: alerta sem botão e a consulta continua Cancelada',
    async (code, message) => {
      // O banco guarda o cancelamento: a semana relida o mostra.
      const rows = [appointmentBody({ status: 'confirmed' }), marcosBody()]
      const user = userEvent.setup()
      openAgenda({
        url: BASE_URL,
        handler: apiRoutes(
          ({ method }) => {
            if (method !== 'DELETE') return apiError(409, code, message)
            rows[0] = appointmentBody({ status: 'cancelled' })
            return cancelled()
          },
          readRoutes({ appointments: rows }),
        ),
      })
      await screen.findByText(PAULA)
      await cancelPaula(user)

      await user.click(await undoButton())

      expect(await alertText()).toBe(message)
      await expectRowStatus(PAULA, 'Cancelada')
      expect(screen.queryByRole('button', { name: /^Desfaz/ })).toBeNull()
    },
  )
})

describe('remarcar pela tela (CA-413)', () => {
  it('manda o instante em UTC e avisa a data nova', async () => {
    const { server, user } = await openWithPaula(() =>
      json(appointmentBody({ start: '2027-03-08T10:00:00-03:00' })),
    )

    await reschedulePaula(user)

    await avisoCom('Consulta de Paula Reis remarcada para seg, 8 mar, 10:00.')
    expect(sent(server)).toEqual([
      {
        method: 'POST',
        url: `${APPOINTMENT_URL}/reschedule`,
        body: { start: '2027-03-08T13:00:00.000Z' },
      },
    ])
  })
})

describe('nova consulta pela tela (CA-414, CA-415)', () => {
  beforeEach(() => {
    navigation.search = 'semana=2027-03-01&dia=2027-03-02'
  })

  async function openEmptyDay(
    changes: Handler,
    clinic?: ReturnType<typeof clinicBody>,
  ) {
    const user = userEvent.setup()
    const server = openAgenda({
      url: BASE_URL,
      handler: apiRoutes(changes, readsWith('scheduled', clinic)),
    })
    await screen.findByRole('combobox', { name: 'Profissional' })
    return { server, user }
  }

  it('mostra "Salvando…", manda o serviço de 30 minutos e avisa', async () => {
    const gate = held()
    const { server, user } = await openEmptyDay(gate.handler)

    await createLia(user)

    await expectRowStatus(LIA, 'Salvando…')
    await waitFor(() =>
      expect(sent(server)).toEqual([
        {
          method: 'POST',
          url: `${BASE_URL}/appointments`,
          body: {
            professionalId: BRUNO_ID,
            start: '2027-03-02T13:00:00.000Z',
            patientName: LIA,
            serviceId: SERVICE_30,
          },
        },
      ]),
    )
    await gate.release(createdLia())
    await avisoCom('Consulta de Lia Exemplo criada para ter, 2 mar, 10:00.')
    expect(await rowOf(LIA)).not.toHaveTextContent('Salvando…')
  })

  it('a consulta criada passa a usar o id da API', async () => {
    const { server, user } = await openEmptyDay(({ url }) =>
      url.endsWith('/status')
        ? json(
            appointmentBody({
              id: NEW_ID,
              professionalId: BRUNO_ID,
              patientName: LIA,
              start: '2027-03-02T10:00:00-03:00',
              status: 'confirmed',
            }),
          )
        : createdLia(),
    )
    await createLia(user)
    await avisoCom(/^Consulta de Lia Exemplo criada/)

    await user.click(menuButton(LIA))
    await user.click(screen.getByRole('menuitem', { name: /^Confirmar/ }))

    await waitFor(() =>
      expect(sent(server).at(-1)?.url).toBe(
        `${BASE_URL}/appointments/${NEW_ID}/status`,
      ),
    )
  })

  it('sem serviço de 30 minutos: nenhum POST, e "Revisar" mostra o motivo', async () => {
    const { server, user } = await openEmptyDay(
      createdLia,
      clinicBody({ services: [] }),
    )

    await createLia(user)

    expect(await alertText()).toBe(NOT_CREATED)
    await user.click(
      screen.getByRole('button', { name: `Revisar consulta de ${LIA}` }),
    )
    expect(
      within(dialog('Nova consulta')).getByRole('alert'),
    ).toHaveTextContent('A clínica não tem um serviço de 30 minutos.')
    expect(sent(server)).toEqual([])
  })
})

describe('recusas e falhas na tela (CA-416 a CA-418)', () => {
  it('remarcação fora do expediente volta e "Revisar" mostra o motivo no horário', async () => {
    const { user } = await openWithPaula(() =>
      apiError(422, 'OUTSIDE_WORKING_HOURS', 'Fora do horário de atendimento.'),
    )

    await reschedulePaula(user)

    expect(await alertText()).toBe(
      'A consulta de Paula Reis não foi remarcada. Revise a data e o horário.',
    )
    await expectRowStatus(PAULA, '09:00')
    await user.click(
      screen.getByRole('button', { name: `Revisar remarcação de ${PAULA}` }),
    )
    const time = within(dialog('Remarcar consulta')).getByLabelText('Horário')
    expect(time).toHaveAttribute('aria-invalid', 'true')
    expect(time).toHaveAccessibleDescription('Fora do horário de atendimento.')
  })

  it('status que mudou do outro lado: volta atrás com o motivo, sem botão', async () => {
    const { user } = await openWithPaula(() =>
      apiError(409, 'TRANSITION_NOT_ALLOWED', 'A consulta já começou.'),
    )

    await choose(user, PAULA, 'Confirmar')

    expect(await alertText()).toBe('A consulta já começou.')
    await expectRowStatus(PAULA, 'Aguardando confirmação')
    noReviewButton()
  })

  it.each<[string, Handler]>([
    ['rede fora', offline],
    ['500', () => apiError(500, 'INTERNAL_ERROR', 'Erro inesperado.')],
  ])('%s ao confirmar: volta atrás com o texto de sempre', async (_c, fail) => {
    const { server, user } = await openWithPaula(fail)

    await choose(user, PAULA, 'Confirmar')

    expect(await alertText()).toBe(
      'Não foi possível confirmar. A consulta voltou para Aguardando.',
    )
    await expectRowStatus(PAULA, 'Aguardando confirmação')
    expect(sent(server)).toHaveLength(1)
  })

  it('500 ao carregar a semana mostra o bloco de erro de sempre', async () => {
    const reads = readRoutes()
    openAgenda({
      url: BASE_URL,
      handler: (request) =>
        request.url.includes('/appointments')
          ? apiError(500, 'INTERNAL_ERROR', 'Erro inesperado.')
          : reads(request),
    })

    const alert = await screen.findByRole('alert')

    expect(alert).toHaveTextContent('Não foi possível carregar a agenda')
    expect(
      within(alert).getByRole('button', { name: 'Tentar de novo' }),
    ).toBeVisible()
  })
})

const CLOCK_SENTENCE = 'O relógio da API está em'

describe('relógios diferentes (CA-419)', () => {
  const openAt = (browserNow: string) => {
    vi.setSystemTime(new Date(browserNow))
    return openAgenda({ url: BASE_URL })
  }

  it('mais de 5 minutos: o aviso de modo diz a hora da API', async () => {
    openAt('2026-12-25T10:00:00-03:00')

    const notice = await findNotice(
      'O relógio da API está em sex, 26 fev, 09:00, diferente do seu. Algumas ações podem ser recusadas.',
    )

    expect(notice).toHaveTextContent(MODE_NOTICE)
  })

  it.each([
    ['atrasado', '2027-02-26T08:54:00-03:00'],
    ['adiantado', '2027-02-26T09:06:00-03:00'],
  ])('navegador 6 minutos %s também avisa', async (_case, browserNow) => {
    openAt(browserNow)

    await waitFor(() => expect(document.body).toHaveTextContent(CLOCK_SENTENCE))
  })

  it.each([
    ['5 minutos atrás', '2027-02-26T08:55:00-03:00'],
    ['5 minutos à frente', '2027-02-26T09:05:00-03:00'],
  ])('navegador %s não ganha a frase', async (_case, browserNow) => {
    openAt(browserNow)
    await screen.findByText(PAULA)

    expect(await findNotice(MODE_NOTICE)).toBeVisible()
    expect(document.body).not.toHaveTextContent(CLOCK_SENTENCE)
  })

  it('a tela continua no relógio do navegador', async () => {
    navigation.search = ''
    const server = openAt('2026-12-25T10:00:00-03:00')

    await waitFor(() =>
      expect(server.urls()).toContain(
        `${CLINIC_URL}/appointments?from=2026-12-21&to=2026-12-27`,
      ),
    )
    await waitFor(() => expect(document.body).toHaveTextContent(CLOCK_SENTENCE))
    expect(server.urls().join(' ')).not.toContain('from=2027-02')
  })
})

describe('?falhas=1 no modo API (CA-420)', () => {
  const SIMULATION = 'Simulação de falhas ligada'
  /** 0 faz o sorteio falhar; 0,99 deixa passar. */
  let random: MockInstance<() => number>

  beforeEach(() => {
    navigation.search = `${SEED_WEEK}&falhas=1`
    random = vi.spyOn(Math, 'random').mockReturnValue(0)
  })

  const unexpected: Handler = () => confirmed()

  it('mostra o aviso de modo e depois o da simulação, com as leituras de pé', async () => {
    await openWithPaula(unexpected)

    const mode = await findNotice(MODE_NOTICE)
    const simulation = screen.getByText(new RegExp(`^${SIMULATION}`))

    expect(
      mode.compareDocumentPosition(simulation) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('confirmar falha sem enviar e volta atrás', async () => {
    const { server, user } = await openWithPaula(unexpected)

    await choose(user, PAULA, 'Confirmar')

    expect(await alertText()).toBe(
      'Não foi possível confirmar. A consulta voltou para Aguardando.',
    )
    await expectRowStatus(PAULA, 'Aguardando confirmação')
    expect(sent(server)).toEqual([])
  })

  it('cancelar falha sem enviar', async () => {
    const { server, user } = await openWithPaula(unexpected)

    await cancelPaula(user)

    expect(await alertText()).toBe(
      'Não foi possível cancelar. A consulta voltou para Aguardando.',
    )
    expect(sent(server)).toEqual([])
  })

  it('remarcar falha sem enviar', async () => {
    const { server, user } = await openWithPaula(unexpected)

    await reschedulePaula(user)

    expect(await alertText()).toBe(
      'Não foi possível remarcar. A consulta voltou para seg, 1 mar, 09:00.',
    )
    expect(sent(server)).toEqual([])
  })

  it('desfazer falha sem enviar', async () => {
    random.mockReturnValue(0.99)
    const { server, user } = await openWithPaula(() =>
      json(appointmentBody({ status: 'cancelled' })),
    )
    await cancelPaula(user)
    const undo = await undoButton()
    random.mockReturnValue(0)

    await user.click(undo)

    expect(await alertText()).toBe(
      'Não foi possível desfazer o cancelamento. A consulta continua Cancelada.',
    )
    expect(sentChanges(server).map(({ method }) => method)).toEqual(['DELETE'])
  })

  it('criar falha sem enviar', async () => {
    const { server, user } = await openWithPaula(unexpected)

    await createLia(user)

    expect(await alertText()).toBe(
      `Não foi possível criar a consulta de ${LIA}. Nada foi salvo.`,
    )
    expect(sent(server)).toEqual([])
  })
})
