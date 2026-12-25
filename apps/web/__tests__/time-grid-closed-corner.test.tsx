/**
 * Canto do card no dia fechado (história 07, CA-306; spec da grade: "os
 * cantos de baixo do corpo usam rounded-b-card"). O cinza do domingo ou
 * feriado é pintado no corpo da coluna (`data-schedule-day`), e o card não
 * usa `overflow-hidden`, para não cortar o anel de foco. Então o próprio
 * corpo da última coluna precisa do arredondamento.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, waitFor } from '@testing-library/react'
import type { AgendaParams } from '@/lib/url-state'
import {
  SCHEDULE,
  blockItem,
  makeBaseApi,
  renderScreen,
  scheduleCard,
} from './helpers/agenda-harness'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

/** Janela de celular: nenhuma consulta de largura mínima casa (D-76). */
function mobileViewport() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

const columnBodies = () => [
  ...scheduleCard().querySelectorAll<HTMLElement>('[data-schedule-day]'),
]

async function openGrid(params: AgendaParams = SCHEDULE) {
  renderScreen(params, makeBaseApi())
  await waitFor(() => expect(columnBodies().length).toBeGreaterThan(0))
  await waitFor(() =>
    expect(scheduleCard()).not.toHaveAttribute('aria-busy', 'true'),
  )
}

describe('canto de baixo do card com o dia fechado', () => {
  it('o corpo da última coluna acompanha o canto inferior direito do card', async () => {
    await openGrid()
    await waitFor(() => blockItem('Paula Reis'))
    const bodies = columnBodies()
    expect(bodies).toHaveLength(7)
    const sunday = bodies[6]
    expect(sunday).toHaveAttribute('data-schedule-day', '2026-12-20')
    expect(sunday).toHaveClass('bg-line-2')
    expect(sunday).toHaveClass('rounded-br-card')
  })

  it('as outras colunas continuam com o canto reto', async () => {
    await openGrid()
    for (const body of columnBodies().slice(0, -1)) {
      expect(body).not.toHaveClass('rounded-br-card')
      expect(body).not.toHaveClass('rounded-b-card')
    }
  })

  // A coluna de horas fica à esquerda da coluna única, então só o canto de
  // baixo à direita é canto do card.
  it('no celular, a coluna única arredonda só o canto de baixo à direita', async () => {
    mobileViewport()
    await openGrid({ ...SCHEDULE, day: '2026-12-20' })
    const bodies = columnBodies()
    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toHaveClass('bg-line-2')
    expect(bodies[0]).toHaveClass('rounded-br-card')
    expect(bodies[0]).not.toHaveClass('rounded-b-card')
  })
})
