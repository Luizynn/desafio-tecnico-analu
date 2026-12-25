/**
 * Atalhos dos testes da grade de horários com ações (história 07, G-T7 e
 * G-T11). Completa `agenda-harness.tsx`.
 *
 * Contrato: o bloco é um `<button>` dentro do `li`, e é o próprio elemento com
 * `data-schedule-block` (D-73, item 1).
 */
import { waitFor, within } from '@testing-library/react'
import type { AgendaApi } from '@/lib/api'
import type { Clock } from '@/lib/clock'
import type { AgendaParams } from '@/lib/url-state'
import {
  SCHEDULE,
  blockItem,
  dayColumn,
  renderScreen,
  scheduleCard,
} from './agenda-harness'

export const PAULA = 'Paula Reis'

export function blockButton(patient: string) {
  return within(blockItem(patient)).getByRole('button')
}

/** A grade com os blocos e os nomes dos profissionais já na tela. */
export async function openTimeGrid(
  api: AgendaApi,
  params: AgendaParams = SCHEDULE,
  options: { patient?: string; clock?: Clock } = {},
) {
  const view = renderScreen(params, api, { clock: options.clock })
  const patient = options.patient ?? PAULA
  await waitFor(() => blockItem(patient))
  await waitFor(() => {
    if (!/Dra?\. (Ana|Bruno)/.test(scheduleCard().textContent ?? '')) {
      throw new Error('Profissionais ainda não chegaram')
    }
  })
  return view
}

export const cardTitle = () =>
  within(scheduleCard()).getByRole('heading', { level: 2 })

const WEEKDAY: Readonly<Record<string, RegExp>> = {
  seg: /^Segunda, /,
  ter: /^Terça, /,
  qua: /^Quarta, /,
  qui: /^Quinta, /,
  sex: /^Sexta, /,
  sab: /^Sábado, /,
  dom: /^Domingo, /,
}

export function column(day: keyof typeof WEEKDAY) {
  return dayColumn(WEEKDAY[day])
}
