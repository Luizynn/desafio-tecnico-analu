/**
 * Ressalvas da revisão da história 08, no modo API (D-84).
 *
 * CONTRATO
 * - Falha (rede, 5xx, 10 s sem resposta) numa alteração ou criação pode ter
 *   acontecido depois de o servidor gravar: depois da volta atrás, as semanas
 *   envolvidas (origem e destino; a da criação) são invalidadas e relidas.
 * - Recusa `SLOT_TAKEN`: a semana de destino é invalidada, para a consulta
 *   que ocupou aparecer.
 * - A releitura não apaga a versão otimista de outra consulta que ainda está
 *   salvando (D-27).
 *
 * O servidor daqui guarda as consultas: o teste grava nele e depois faz a
 * resposta falhar. O cliente usa o `staleTime` de `app/providers.tsx`, para
 * uma semana já vista não ser relida só por voltar à tela.
 */
import { Suspense } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
  rowOf,
  type User,
} from './helpers/agenda-harness'
import { installDialogStub } from './helpers/dialog-stub'
import {
  ANA_ID,
  apiError,
  apiRoutes,
  appointmentBody,
  BASE_URL,
  createFakeFetch,
  hang,
  json,
  marcosBody,
  PAULA_ID,
  readRoutes,
  type Handler,
  type SentRequest,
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

const WEEK_1 = 'semana=2027-03-01&dia=2027-03-01'
const WEEK_2 = 'semana=2027-03-08&dia=2027-03-08'
const NOW = new Date('2027-02-26T09:00:00-03:00')
const PAULA = 'Paula Reis'
const LIA = 'Lia Exemplo'
const RUI = 'Rui Ocupante'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.stubEnv('NEXT_PUBLIC_API_URL', BASE_URL)
  vi.stubEnv('NEXT_PUBLIC_CLINIC_ID', undefined)
  navigation.search = WEEK_1
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

type Row = ReturnType<typeof appointmentBody>

/** As consultas "no banco" e a alteração que o teste quiser fazer nelas. */
function statefulServer(initial: Row[] = [appointmentBody(), marcosBody()]) {
  const rows = [...initial]
  return {
    rows,
    /** Grava na Paula o que o teste disser. */
    savePaula(changes: Record<string, unknown>) {
      const index = rows.findIndex((row) => row.id === PAULA_ID)
      rows[index] = { ...rows[index]!, ...changes }
      return rows[index]!
    },
    /** Uma consulta que outra pessoa marcou, ou que o servidor acabou de criar. */
    add(overrides: Record<string, unknown>) {
      rows.push(
        appointmentBody({
          id: `cccccccc-cccc-4ccc-8ccc-00000000000${rows.length}`,
          ...overrides,
        }),
      )
    },
  }
}

async function openAgenda(
  database: ReturnType<typeof statefulServer>,
  changes: Handler,
  { search = WEEK_1, user = userEvent.setup() } = {},
) {
  navigation.search = search
  const server = createFakeFetch(
    apiRoutes(changes, readRoutes({ appointments: database.rows })),
  )
  vi.stubGlobal('fetch', server.fetch)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
  })
  const tree = () => (
    <QueryClientProvider client={client}>
      <Suspense fallback={null}>
        <AgendaRoute />
      </Suspense>
    </QueryClientProvider>
  )
  const view = render(tree())
  await screen.findByRole('button', { name: 'Nova consulta' })
  await waitFor(() =>
    expect(screen.queryByText('Carregando consultas…')).toBeNull(),
  )
  /** Como mudar de semana: a URL muda e a rota desenha de novo. */
  async function goTo(next: string) {
    navigation.search = next
    await act(async () => view.rerender(tree()))
  }
  const weekReads = (from: string) =>
    server.urls().filter((url) => url.includes(`?from=${from}&`)).length
  return { server, user, goTo, weekReads }
}

const offline = () => Promise.reject(new TypeError('Failed to fetch'))
const serverError = () =>
  apiError(500, 'INTERNAL_ERROR', 'Erro inesperado no servidor.')

const FAILURES = [
  ['rede fora', offline],
  ['500', serverError],
] as const

/** O servidor grava e só a resposta falha. */
const saveThenFail =
  (
    save: (request: SentRequest) => void,
    fail: () => Response | Promise<Response>,
  ): Handler =>
  (request) => {
    save(request)
    return fail()
  }

async function reschedulePaula(user: User, date: string) {
  await choose(user, PAULA, 'Remarcar')
  const form = within(dialog('Remarcar consulta'))
  fireEvent.change(form.getByLabelText('Nova data'), {
    target: { value: date },
  })
  fireEvent.change(form.getByLabelText('Horário'), {
    target: { value: '10:00' },
  })
  await user.click(form.getByRole('button', { name: 'Salvar nova data' }))
}

async function createLia(user: User, date: string) {
  const button = screen.getByRole('button', { name: 'Nova consulta' })
  await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'))
  await user.click(button)
  const form = within(dialog('Nova consulta'))
  await user.type(form.getByLabelText('Paciente'), LIA)
  fireEvent.change(form.getByLabelText('Profissional'), {
    target: { value: ANA_ID },
  })
  fireEvent.change(form.getByLabelText('Data'), { target: { value: date } })
  fireEvent.change(form.getByLabelText('Horário'), {
    target: { value: '10:00' },
  })
  await user.click(form.getByRole('button', { name: 'Criar consulta' }))
}

async function cancelPaula(user: User) {
  await choose(user, PAULA, 'Cancelar')
  await user.click(
    within(dialog('Cancelar a consulta?')).getByRole('button', {
      name: 'Cancelar consulta',
    }),
  )
}

async function expectRow(patient: string, text: string) {
  await waitFor(async () =>
    expect(await rowOf(patient)).toHaveTextContent(text),
  )
}

describe('falha depois de o servidor gravar: a tela relê a semana', () => {
  it.each(FAILURES)(
    'confirmar com %s mostra o status que ficou no banco',
    async (_case, fail) => {
      const database = statefulServer()
      const { user } = await openAgenda(
        database,
        saveThenFail(() => database.savePaula({ status: 'confirmed' }), fail),
      )

      await choose(user, PAULA, 'Confirmar')

      await alertText()
      await expectRow(PAULA, 'Confirmada')
    },
  )

  it('confirmar sem resposta em 10 segundos relê a semana', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(NOW)
    const database = statefulServer()
    const { user } = await openAgenda(
      database,
      (request) => {
        database.savePaula({ status: 'confirmed' })
        return hang(request)
      },
      {
        user: userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync }),
      },
    )

    await choose(user, PAULA, 'Confirmar')
    await act(() => vi.advanceTimersByTimeAsync(10_000))

    await alertText()
    await expectRow(PAULA, 'Confirmada')
  })

  it('cancelar mostra a consulta Cancelada, como ficou no banco', async () => {
    const database = statefulServer()
    const { user } = await openAgenda(
      database,
      saveThenFail(
        () => database.savePaula({ status: 'cancelled' }),
        serverError,
      ),
    )

    await cancelPaula(user)

    await alertText()
    await expectRow(PAULA, 'Cancelada')
  })

  it('desfazer mostra o status que o banco restaurou', async () => {
    const database = statefulServer([
      appointmentBody({ status: 'confirmed' }),
      marcosBody(),
    ])
    const { user } = await openAgenda(database, ({ method }) => {
      if (method === 'DELETE') {
        return json(database.savePaula({ status: 'cancelled' }))
      }
      database.savePaula({ status: 'confirmed' })
      return serverError()
    })
    await cancelPaula(user)

    await user.click(
      await screen.findByRole('button', {
        name: `Desfazer cancelamento de ${PAULA}`,
      }),
    )

    await alertText()
    await expectRow(PAULA, 'Confirmada')
  })

  it('remarcar na mesma semana tira a consulta do dia de origem', async () => {
    const database = statefulServer()
    const { user } = await openAgenda(
      database,
      saveThenFail(
        () => database.savePaula({ start: '2027-03-02T10:00:00-03:00' }),
        offline,
      ),
    )

    await reschedulePaula(user, '2027-03-02')

    await alertText()
    await waitFor(() => expect(screen.queryByText(PAULA)).toBeNull())
  })

  it.each(FAILURES)(
    'remarcar para outra semana com %s relê a origem e a de destino já vista',
    async (_case, fail) => {
      const database = statefulServer()
      const { user, goTo } = await openAgenda(
        database,
        saveThenFail(
          () => database.savePaula({ start: '2027-03-08T10:00:00-03:00' }),
          fail,
        ),
        { search: WEEK_2 },
      )
      await goTo(WEEK_1)
      await screen.findByText(PAULA)

      await reschedulePaula(user, '2027-03-08')

      await alertText()
      await waitFor(() => expect(screen.queryByText(PAULA)).toBeNull())
      await goTo(WEEK_2)
      await expectRow(PAULA, '10:00')
    },
  )

  const saveLia = (database: ReturnType<typeof statefulServer>, date: string) =>
    saveThenFail(
      () =>
        database.add({
          patientName: LIA,
          start: `${date}T10:00:00-03:00`,
        }),
      offline,
    )

  it('criar mostra a consulta que o banco gravou, já sem "Salvando…"', async () => {
    const database = statefulServer()
    const { user } = await openAgenda(database, saveLia(database, '2027-03-01'))

    await createLia(user, '2027-03-01')

    await alertText()
    await expectRow(LIA, '10:00')
    expect(await rowOf(LIA)).not.toHaveTextContent('Salvando…')
  })

  it('criar em outra semana já vista relê a semana da criação', async () => {
    const database = statefulServer()
    const { user, goTo } = await openAgenda(
      database,
      saveLia(database, '2027-03-08'),
      { search: WEEK_2 },
    )
    await goTo(WEEK_1)
    await screen.findByText(PAULA)

    await createLia(user, '2027-03-08')

    await alertText()
    await goTo(WEEK_2)
    await expectRow(LIA, '10:00')
  })

  it('se a releitura também falha, a agenda continua com a consulta de antes', async () => {
    const database = statefulServer()
    let down = false
    const server = createFakeFetch((request) => {
      if (down) return offline()
      if (request.method === 'GET') {
        return readRoutes({ appointments: database.rows })(request)
      }
      down = true
      return offline()
    })
    const user = userEvent.setup()
    vi.stubGlobal('fetch', server.fetch)
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <Suspense fallback={null}>
          <AgendaRoute />
        </Suspense>
      </QueryClientProvider>,
    )
    await screen.findByText(PAULA)

    await choose(user, PAULA, 'Confirmar')

    await alertText()
    await waitFor(() =>
      expect(server.requests.at(-1)?.url).toContain('?from=2027-03-01'),
    )
    await expectRow(PAULA, 'Aguardando confirmação')
  })

  it('a releitura não desfaz na tela a alteração de outra consulta que ainda salva', async () => {
    const RITA_ID = 'cccccccc-cccc-4ccc-8ccc-0000000000aa'
    const rita = appointmentBody({
      id: RITA_ID,
      patientName: 'Rita Exemplo',
      start: '2027-03-01T11:00:00-03:00',
    })
    const database = statefulServer([appointmentBody(), rita])
    let release: () => void = () => {}
    const { user } = await openAgenda(database, ({ url }) => {
      if (url.includes(PAULA_ID)) {
        return new Promise<Response>((resolve) => {
          release = () =>
            resolve(json(database.savePaula({ status: 'confirmed' })))
        })
      }
      database.rows[1] = { ...rita, status: 'confirmed' }
      return serverError()
    })
    await choose(user, PAULA, 'Confirmar')

    await choose(user, 'Rita Exemplo', 'Confirmar')
    await alertText()
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))

    expect(await rowOf(PAULA)).toHaveTextContent('Confirmada')
    await act(async () => release())
    await avisoCom('Consulta de Paula Reis confirmada.')
    await expectRow('Rita Exemplo', 'Confirmada')
  })
})

describe('recusa SLOT_TAKEN: a semana de destino é relida', () => {
  const taken = () => apiError(409, 'SLOT_TAKEN', 'Horário já ocupado.')

  /** Outra pessoa marcou o horário antes: aparece no banco junto da recusa. */
  const occupied = (
    database: ReturnType<typeof statefulServer>,
    start: string,
  ) => saveThenFail(() => database.add({ patientName: RUI, start }), taken)

  it('ao remarcar, a consulta que ocupou aparece na semana de destino', async () => {
    const database = statefulServer()
    const { user, goTo } = await openAgenda(
      database,
      occupied(database, '2027-03-08T10:00:00-03:00'),
      { search: WEEK_2 },
    )
    await goTo(WEEK_1)
    await screen.findByText(PAULA)

    await reschedulePaula(user, '2027-03-08')

    await alertText()
    await goTo(WEEK_2)
    await expectRow(RUI, '10:00')
  })

  it('ao criar, a consulta que ocupou aparece no dia', async () => {
    const database = statefulServer()
    const { user } = await openAgenda(
      database,
      occupied(database, '2027-03-01T10:00:00-03:00'),
    )

    await createLia(user, '2027-03-01')

    await alertText()
    await expectRow(RUI, '10:00')
  })

  it('ao desfazer, a consulta que ocupou aparece no dia', async () => {
    const database = statefulServer([appointmentBody({ status: 'confirmed' })])
    const { user } = await openAgenda(database, ({ method }) => {
      if (method === 'DELETE') {
        return json(database.savePaula({ status: 'cancelled' }))
      }
      database.add({ patientName: RUI })
      return taken()
    })
    await cancelPaula(user)

    await user.click(
      await screen.findByRole('button', {
        name: `Desfazer cancelamento de ${PAULA}`,
      }),
    )

    await alertText()
    await expectRow(RUI, '09:00')
    await expectRow(PAULA, 'Cancelada')
  })
})
