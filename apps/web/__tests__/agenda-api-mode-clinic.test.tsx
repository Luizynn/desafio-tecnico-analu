/**
 * Ressalva da revisão da história 08: se a primeira leitura da clínica falha,
 * o aviso de modo precisa ganhar as frases de fuso e de relógio (D-81, itens 3
 * e 4) depois que "Tentar de novo" der certo.
 */
import { Suspense } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AgendaRoute } from '@/app/agenda-route'
import {
  BASE_URL,
  clinicBody,
  createFakeFetch,
  json,
  readRoutes,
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
  vi.useFakeTimers({ toFake: ['Date'] })
  // Longe do `now` da clínica falsa (26/02/2027), para haver frase de relógio.
  vi.setSystemTime(new Date('2026-12-25T10:00:00-03:00'))
  vi.stubEnv('NEXT_PUBLIC_API_URL', BASE_URL)
  vi.stubEnv('NEXT_PUBLIC_CLINIC_ID', undefined)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

/** A API começa fora do ar e volta antes do "Tentar de novo". */
async function failThenRetry(clinic = clinicBody()) {
  let down = true
  const reads = readRoutes({ clinic })
  const server = createFakeFetch((request) =>
    down ? json({}, 500) : reads(request),
  )
  vi.stubGlobal('fetch', server.fetch)
  const user = userEvent.setup()
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: 1, retryDelay: 0 } },
        })
      }
    >
      <Suspense fallback={null}>
        <AgendaRoute />
      </Suspense>
    </QueryClientProvider>,
  )
  const retry = await screen.findByRole('button', { name: 'Tentar de novo' })
  down = false
  await user.click(retry)
}

describe('aviso de modo depois de "Tentar de novo"', () => {
  it('ganha a frase do relógio da API', async () => {
    await failThenRetry()
    await screen.findByText('Paula Reis')

    await waitFor(() =>
      expect(document.body).toHaveTextContent(
        'O relógio da API está em sex, 26 fev, 09:00, diferente do seu.',
      ),
    )
  })

  it('ganha a frase do fuso da clínica', async () => {
    await failThenRetry(clinicBody({ timeZone: 'America/Manaus' }))

    await waitFor(() =>
      expect(document.body).toHaveTextContent(
        'A clínica da API está no fuso America/Manaus. A agenda só funciona no fuso de São Paulo.',
      ),
    )
  })
})
