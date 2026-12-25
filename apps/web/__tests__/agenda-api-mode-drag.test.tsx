/**
 * CA-413 no modo API: remarcar arrastando para outro dia da faixa (D-61)
 * chega ao backend como `POST /appointments/:id/reschedule`.
 */
import { Suspense } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AgendaRoute } from '@/app/agenda-route'
import { avisoCom, rowOf } from './helpers/agenda-harness'
import { arrastar, instalarLayout } from './helpers/drag'
import {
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
}))

vi.mock('next/navigation', () => ({
  useRouter: () => navigation.router,
  usePathname: () => '/',
  useSearchParams: () =>
    new URLSearchParams('semana=2027-03-01&dia=2027-03-01'),
}))

beforeEach(() => {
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

describe('arrastar no modo API (CA-413)', () => {
  it('manda o mesmo horário no dia novo para a rota de remarcar', async () => {
    const server = createFakeFetch(
      apiRoutes(() =>
        json(appointmentBody({ start: '2027-03-02T09:00:00-03:00' })),
      ),
    )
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
