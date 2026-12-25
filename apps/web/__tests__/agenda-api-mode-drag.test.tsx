/**
 * CA-413 no modo API: remarcar arrastando para outro dia da faixa (D-61) ou
 * para outro dia e horário na grade (história 07, D-74) chega ao backend como
 * `POST /appointments/:id/reschedule`.
 */
import { Suspense } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AgendaRoute } from '@/app/agenda-route'
import {
  alertText,
  avisoCom,
  blockItem,
  dayColumn,
  rowOf,
} from './helpers/agenda-harness'
import { arrastar, instalarLayout } from './helpers/drag'
import { arrastarPara, instalarGrade } from './helpers/time-grid-drag'
import {
  apiError,
  apiRoutes,
  appointmentBody,
  BASE_URL,
  createFakeFetch,
  json,
  PAULA_ID,
  sentChanges,
} from './helpers/fake-fetch'

const navigation = vi.hoisted(() => ({
  router: { push: () => {}, replace: () => {} },
  search: '',
}))

vi.mock('next/navigation', () => ({
  useRouter: () => navigation.router,
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(navigation.search),
}))

const WEEK_SEARCH = 'semana=2027-03-01&dia=2027-03-01'

beforeEach(() => {
  navigation.search = WEEK_SEARCH
  instalarLayout()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-02-26T09:00:00-03:00'))
  vi.stubEnv('NEXT_PUBLIC_API_URL', BASE_URL)
  vi.stubEnv('NEXT_PUBLIC_CLINIC_ID', undefined)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function renderRoute() {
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
}

describe('arrastar no modo API (CA-413)', () => {
  it('manda o mesmo horário no dia novo para a rota de remarcar', async () => {
    const server = createFakeFetch(
      apiRoutes(() =>
        json(appointmentBody({ start: '2027-03-02T09:00:00-03:00' })),
      ),
    )
    vi.stubGlobal('fetch', server.fetch)
    renderRoute()
    await rowOf('Paula Reis')
    await waitFor(() =>
      expect(screen.getAllByText(/Dra\. Ana Exemplo/).length).toBeGreaterThan(
        1,
      ),
    )

    await arrastar('Paula Reis', '2027-03-02')

    await avisoCom('Consulta de Paula Reis remarcada para ter, 2 mar, 09:00.')
    expect(
      sentChanges(server).map(({ method, url, body }) => [method, url, body]),
    ).toEqual([
      [
        'POST',
        `${BASE_URL}/appointments/${PAULA_ID}/reschedule`,
        JSON.stringify({ start: '2027-03-02T12:00:00.000Z' }),
      ],
    ])
  })
})

describe('arrastar um bloco da grade no modo API (CA-322, CA-330, CA-413)', () => {
  // Terça 2 mar, 10:30 em São Paulo.
  const NEW_START = '2027-03-02T10:30:00-03:00'
  const reschedule = [
    'POST',
    `${BASE_URL}/appointments/${PAULA_ID}/reschedule`,
    JSON.stringify({ start: '2027-03-02T13:30:00.000Z' }),
  ]

  beforeEach(() => {
    navigation.search = `${WEEK_SEARCH}&visao=horarios`
    instalarGrade()
  })

  const sent = (server: ReturnType<typeof createFakeFetch>) =>
    sentChanges(server).map(({ method, url, body }) => [method, url, body])

  const monday = () => dayColumn(/^Segunda, 1 de março/)
  const tuesday = () => dayColumn(/^Terça, 2 de março/)

  async function openGrid(changes: Parameters<typeof apiRoutes>[0]) {
    const server = createFakeFetch(apiRoutes(changes))
    vi.stubGlobal('fetch', server.fetch)
    renderRoute()
    await waitFor(() =>
      expect(blockItem('Paula Reis')).toHaveTextContent('Dra. Ana Exemplo'),
    )
    return server
  }

  it('manda o dia e o horário novos, em UTC, para a rota de remarcar', async () => {
    const server = await openGrid(() =>
      json(appointmentBody({ start: NEW_START })),
    )

    arrastarPara('Paula Reis', '2027-03-02', '10:30')

    await avisoCom('Consulta de Paula Reis remarcada para ter, 2 mar, 10:30.')
    expect(sent(server)).toEqual([reschedule])
  })

  it('recusa OUTSIDE_WORKING_HOURS: o bloco volta, com "Revisar"', async () => {
    let answer: (response: Response) => void = () => {}
    const server = await openGrid(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve
        }),
    )

    arrastarPara('Paula Reis', '2027-03-02', '10:30')

    // O bloco vai na hora, antes da resposta.
    await waitFor(() =>
      expect(tuesday()).toContainElement(blockItem('Paula Reis')),
    )
    await waitFor(() => expect(sent(server)).toEqual([reschedule]))

    answer(
      apiError(422, 'OUTSIDE_WORKING_HOURS', 'Fora do horário de atendimento.'),
    )

    expect(await alertText()).toBe(
      'A consulta de Paula Reis não foi remarcada. Revise a data e o horário.',
    )
    expect(monday()).toContainElement(blockItem('Paula Reis'))
    expect(blockItem('Paula Reis')).toHaveTextContent('09:00 · Paula Reis')
    expect(
      screen.getByRole('button', {
        name: 'Revisar remarcação de Paula Reis',
      }),
    ).toHaveTextContent('Revisar')
  })
})
