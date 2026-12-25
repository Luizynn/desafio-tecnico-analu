/**
 * Montagem comum dos testes de integração da fase 5 (diálogo de cancelar,
 * modal de remarcar, atualização otimista).
 *
 * - Dados: as consultas de referência da história 04, mais as três da semana de
 *   2026-12-21 usadas nos critérios de conflito (D-26).
 * - `gatedApi`: envolve a API fake e segura cada chamada de
 *   `applyAppointmentAction` até o teste liberar (`succeed`) ou derrubar
 *   (`fail`) a resposta. Faz o papel de `latencyMs: 1000` e de
 *   `failureRate: 1` sem depender de relógio nem de sorte, e sem fazer o
 *   carregamento da agenda falhar.
 * - O stub do `<dialog>` é instalado ao importar este módulo.
 */
import { useState } from 'react'
import { expect, vi } from 'vitest'
import { render, screen, waitFor, act, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AgendaScreen } from '@/components/agenda/AgendaScreen'
import { createFakeApi, type AgendaApi } from '@/lib/api'
import type { Clock } from '@/lib/clock'
import { toAgendaSearch, type AgendaParams } from '@/lib/url-state'
import type { Appointment, Professional, Status } from '@/lib/types'
import { installDialogStub } from './dialog-stub'

installDialogStub()

export const NOW = new Date('2026-12-18T14:00:00-03:00')

export const PROFESSIONALS: readonly Professional[] = [
  { id: 'prof-1', name: 'Dra. Ana Exemplo', specialty: 'Clínica geral' },
  { id: 'prof-2', name: 'Dr. Bruno Fictício', specialty: 'Dermatologia' },
]

export function appointment(
  id: string,
  startInSaoPaulo: string,
  patientName: string,
  professionalId: string,
  status: Status,
  durationMinutes = 30,
): Appointment {
  return {
    id,
    patientName,
    patientPhone: '(11) 90000-0001',
    professionalId,
    start: new Date(`${startInSaoPaulo}:00-03:00`).toISOString(),
    durationMinutes,
    status,
  }
}

export const APPOINTMENTS: readonly Appointment[] = [
  appointment(
    'a1',
    '2026-12-16T14:00',
    'João Marcelo',
    'prof-1',
    'no_show',
    60,
  ),
  appointment(
    'a2',
    '2026-12-16T08:30',
    'Márcia Conceição',
    'prof-1',
    'confirmed',
  ),
  appointment('a3', '2026-12-16T10:00', 'Marcos Lima', 'prof-1', 'cancelled'),
  appointment(
    'a4',
    '2026-12-16T09:00',
    'José Antônio',
    'prof-2',
    'awaiting_confirmation',
  ),
  appointment(
    'a5',
    '2026-12-16T11:00',
    'Ana Júlia Souza',
    'prof-2',
    'completed',
  ),
  appointment(
    'a6',
    '2026-12-18T15:00',
    'Paula Reis',
    'prof-1',
    'awaiting_confirmation',
  ),
  appointment('a7', '2026-12-18T16:00', 'Rui Teixeira', 'prof-2', 'cancelled'),
  // Só da história 04 (conflitos, D-26): semana de 2026-12-21.
  appointment(
    'b1',
    '2026-12-22T09:00',
    'Bia Nunes',
    'prof-2',
    'awaiting_confirmation',
  ),
  appointment(
    'b2',
    '2026-12-22T10:00',
    'Lucas Prado',
    'prof-1',
    'confirmed',
    60,
  ),
  appointment('b3', '2026-12-22T14:00', 'Caio Mendes', 'prof-1', 'cancelled'),
]

export const FRIDAY: AgendaParams = {
  week: '2026-12-14',
  day: '2026-12-18',
  professionalId: 'all',
  status: 'all',
  query: '',
}
export const WEDNESDAY: AgendaParams = { ...FRIDAY, day: '2026-12-16' }
/** "A grade" da história 07. */
export const SCHEDULE: AgendaParams = { ...FRIDAY, view: 'schedule' }
/** Só as consultas de referência: a semana de 2026-12-21 fica vazia. */
export const STORY_APPOINTMENTS = APPOINTMENTS.filter((a) =>
  a.id.startsWith('a'),
)

export function makeBaseApi(
  appointments: readonly Appointment[] = APPOINTMENTS,
): AgendaApi {
  return createFakeApi({
    appointments,
    professionals: PROFESSIONALS,
    latencyMs: 0,
    failureRate: 0,
  })
}

type ApplyArgs = Parameters<AgendaApi['applyAppointmentAction']>

/**
 * `mode: 'manual'` segura a resposta até `succeed(i)`/`fail(i)` (i = ordem da
 * chamada, a partir de 0); `'fail'` rejeita na hora com a falha simulada.
 */
export function gatedApi(
  base: AgendaApi = makeBaseApi(),
  mode: 'manual' | 'fail' = 'manual',
) {
  const held: Array<{
    run: () => Promise<Appointment>
    resolve: (a: Appointment) => void
    reject: (e: unknown) => void
  }> = []
  const SAVE_ERROR = new Error('Não foi possível salvar a alteração.')
  const calls = vi.fn((...args: ApplyArgs) => {
    if (mode === 'fail') return Promise.reject(SAVE_ERROR)
    return new Promise<Appointment>((resolve, reject) => {
      held.push({
        run: () => base.applyAppointmentAction(...args),
        resolve,
        reject,
      })
    })
  })
  const api: AgendaApi = { ...base, applyAppointmentAction: calls }
  return {
    api,
    calls,
    async succeed(index = 0) {
      const entry = held[index]
      await act(async () => {
        await entry.run().then(entry.resolve, entry.reject)
      })
    },
    async fail(index = 0) {
      const entry = held[index]
      await act(async () => {
        entry.reject(SAVE_ERROR)
      })
    },
  }
}

export interface ParamsChange {
  readonly params: AgendaParams
  readonly replace: boolean
}

function Harness({
  api,
  initial,
  now,
  clock,
  onChange,
}: {
  api: AgendaApi
  initial: AgendaParams
  now: Date
  clock?: Clock
  onChange: (change: ParamsChange) => void
}) {
  const [params, setParams] = useState(initial)
  return (
    <AgendaScreen
      api={api}
      now={now}
      clock={clock}
      params={params}
      onParamsChange={(next, { replace }) => {
        onChange({ params: next, replace })
        setParams(next)
      }}
    />
  )
}

export function renderScreen(
  initial: AgendaParams,
  api: AgendaApi,
  options: { now?: Date; clock?: Clock } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const user = userEvent.setup()
  const changes: ParamsChange[] = []
  render(
    <QueryClientProvider client={client}>
      <Harness
        api={api}
        initial={initial}
        now={options.now ?? NOW}
        clock={options.clock}
        onChange={(change) => changes.push(change)}
      />
    </QueryClientProvider>,
  )
  return {
    user,
    changes,
    /** A query string que a página gravaria agora. */
    lastUrl: () =>
      toAgendaSearch(changes.at(-1)?.params ?? initial, options.now ?? NOW),
  }
}

export type User = ReturnType<typeof userEvent.setup>

export function card() {
  return screen.getByRole('region', { name: /^Consultas · / })
}

export async function rowOf(patient: string) {
  await within(card()).findByRole('list')
  const row = within(card())
    .getAllByRole('listitem')
    .find((li) => li.textContent?.includes(patient))
  if (!row) throw new Error(`Linha de ${patient} não encontrada`)
  return row
}

export function menuButton(patient: string) {
  return screen.getByRole('button', {
    name: new RegExp(`^Ações da consulta de ${patient} às `),
  })
}

export async function choose(user: User, patient: string, label: string) {
  await rowOf(patient)
  await user.click(menuButton(patient))
  await user.click(
    screen.getByRole('menuitem', { name: new RegExp(`^${label}`) }),
  )
}

export function dayButton(name: RegExp) {
  return within(
    screen.getByRole('group', { name: 'Dias da semana' }),
  ).getByRole('button', { name })
}

export async function avisoCom(message: string | RegExp) {
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(message),
  )
}

export function dialog(name: string) {
  return screen.getByRole('dialog', { name })
}

/** Texto do alerta, sem espaços nas pontas, para comparar com `toBe`. */
export async function alertText() {
  return (await screen.findByRole('alert')).textContent?.trim()
}

// --- Grade de horários (história 07) ---------------------------------------

export function scheduleCard() {
  return screen.getByRole('region', { name: /^Horários · / })
}

/** Coluna de um dia, pelo nome do `h3` (D-78): /^Quarta, 16 de dezembro/. */
export function dayColumn(name: RegExp) {
  return within(scheduleCard()).getByRole('region', { name })
}

/** Item de lista do bloco de um paciente na grade. */
export function blockItem(patient: string) {
  const item = within(scheduleCard())
    .queryAllByRole('listitem')
    .find((li) => li.textContent?.includes(patient))
  if (!item) throw new Error(`Bloco de ${patient} não encontrado`)
  return item
}

/** Elemento posicionado do bloco, com `data-top`, `data-height` e trilhas. */
export function scheduleBlock(patient: string) {
  const element = blockItem(patient).querySelector<HTMLElement>(
    '[data-schedule-block]',
  )
  if (!element) throw new Error(`Bloco de ${patient} sem data-schedule-block`)
  return element
}
