/**
 * Simulação de falha na página (fase 5; história 04, CA-143 a CA-145; D-29).
 *
 * - `readFailuresParam(search)` devolve o valor cru de `falhas` (ou undefined)
 *   e `isFailureSimulationOn(valor)` só liga com "1".
 * - `toAgendaSearch(params, now, { failures })` devolve `falhas` como veio, por
 *   último, para trocar de semana, dia ou filtro (e recarregar) manter o valor
 *   e para um valor desconhecido não ser reescrito.
 * - `AgendaScreen` com `simulatingFailures` mostra no topo o aviso com o link
 *   "Desligar simulação", que leva para a mesma tela sem `falhas`.
 * - A taxa de 0,2 e o "só nas alterações" estão em api.test.ts.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AgendaScreen } from '@/components/agenda/AgendaScreen'
import {
  changeWeek,
  isFailureSimulationOn,
  readFailuresParam,
  toAgendaSearch,
} from '@/lib/url-state'
import { SIMULATED_FAILURE_RATE } from '@/lib/api'
import {
  FRIDAY,
  NOW,
  makeBaseApi,
  renderScreen,
} from './helpers/agenda-harness'

afterEach(cleanup)

const BANNER =
  'Simulação de falhas ligada: cerca de 1 em cada 5 alterações falha de propósito.'

describe('parâmetro falhas na URL (D-29)', () => {
  it('só "1" liga a simulação (CA-144, CA-145)', () => {
    expect(isFailureSimulationOn(readFailuresParam({ falhas: '1' }))).toBe(true)
    for (const value of ['0', 'abc', '', undefined]) {
      expect(isFailureSimulationOn(readFailuresParam({ falhas: value }))).toBe(
        false,
      )
    }
    expect(
      isFailureSimulationOn(readFailuresParam(new URLSearchParams('falhas=1'))),
    ).toBe(true)
  })

  it('a escrita mantém falhas=1 ao trocar de semana, dia e filtro (CA-144)', () => {
    const failures = readFailuresParam({ falhas: '1' })
    const nextWeek = changeWeek(FRIDAY, 1, NOW)
    for (const params of [
      nextWeek,
      { ...FRIDAY, day: '2026-12-16' },
      { ...FRIDAY, status: 'confirmed' as const },
    ]) {
      const search = new URLSearchParams(
        toAgendaSearch(params, NOW, { failures }),
      )
      expect(search.get('falhas')).toBe('1')
    }
  })

  it('sem falhas na URL, a escrita não inventa o parâmetro (CA-143)', () => {
    expect(toAgendaSearch(FRIDAY, NOW, { failures: undefined })).toBe(
      toAgendaSearch(FRIDAY, NOW),
    )
    expect(toAgendaSearch(FRIDAY, NOW)).not.toContain('falhas')
  })

  it('valor diferente de 1 não é reescrito (CA-145)', () => {
    const search = new URLSearchParams(
      toAgendaSearch(FRIDAY, NOW, { failures: 'abc' }),
    )
    expect(search.get('falhas')).toBe('abc')
  })

  it('a taxa da simulação é 0,2 (cerca de 1 em 5)', () => {
    expect(SIMULATED_FAILURE_RATE).toBe(0.2)
  })
})

describe('aviso de simulação na tela (D-29)', () => {
  function renderWith(simulatingFailures: boolean) {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={client}>
        <AgendaScreen
          api={makeBaseApi()}
          now={NOW}
          params={{ ...FRIDAY, status: 'confirmed' }}
          simulatingFailures={simulatingFailures}
          onParamsChange={() => {}}
        />
      </QueryClientProvider>,
    )
  }

  it('ligada: aviso no topo e link para a mesma tela sem falhas (CA-144)', () => {
    renderWith(true)
    expect(screen.getByText(/^Simulação de falhas ligada/)).toHaveTextContent(
      BANNER,
    )
    const link = screen.getByRole('link', { name: 'Desligar simulação' })
    const href = link.getAttribute('href') ?? ''
    expect(href.startsWith('?')).toBe(true)
    const search = new URLSearchParams(href.slice(1))
    expect(search.get('falhas')).toBeNull()
    expect(search.get('semana')).toBe('2026-12-14')
    expect(search.get('dia')).toBe('2026-12-18')
    expect(search.get('status')).toBe('confirmed')
  })

  it('desligada: nenhum aviso (CA-143, CA-145)', () => {
    renderScreen(FRIDAY, makeBaseApi())
    expect(screen.queryByText(/Simulação de falhas/)).toBeNull()
    expect(
      screen.queryByRole('link', { name: 'Desligar simulação' }),
    ).toBeNull()
  })
})
