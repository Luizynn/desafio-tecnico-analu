/**
 * Regra do alvo do arraste (D-61, D-63, D-65): quem pode ser arrastado, o que
 * acontece ao soltar num dia e o estado de cada dia da faixa durante o
 * arraste. Funções puras, sem React e sem relógio (`now` vem de quem chama).
 *
 * Nenhuma regra nova: "pode arrastar" é "Remarcar habilitado" pela tabela da
 * D-07 (`getAvailableActions`), e o alvo é validado por `validateReschedule`
 * com o mesmo horário de parede no dia do alvo (`rescheduleStart`).
 */
import { getAvailableActions } from './appointment-rules'
import { availableStartTimes } from './clinic-hours'
import type { Instant } from './clinic-time'
import type { DayRect, Point } from './drag-gesture'
import {
  rescheduleStart,
  validateReschedule,
  type RescheduleError,
} from './reschedule'
import type { HourRange } from './schedule-layout'
import type { Appointment } from './types'
import { formatClinicTime, toDayKey, type DayKey } from './week'

export interface DragInput {
  /** A consulta arrastada. */
  readonly appointment: Appointment
  /** Nome do profissional, para a mensagem de conflito (D-26). */
  readonly professionalName: string
  readonly now: Instant
  /** Consultas da semana em cache (pode incluir a própria). */
  readonly others: readonly Appointment[]
}

export interface DropTarget {
  /**
   * Valores do modal aberto pelo "Revisar" (D-63, item 5). `time` fica vazio
   * quando o horário não está na lista da duração (D-24, item 4).
   */
  readonly values: { readonly date: DayKey; readonly time: string }
  /** O dia do alvo com o horário real de parede da consulta (D-63, item 1). */
  readonly start: Date
  /** O primeiro erro de `validateReschedule`, ou `null` se o alvo vale. */
  readonly error: RescheduleError | null
}

export type DragDayState =
  | { readonly kind: 'origin' }
  | { readonly kind: 'valid' }
  | { readonly kind: 'invalid'; readonly error: RescheduleError }

/**
 * A linha pode ser arrastada? Só quando o menu deixaria remarcar (D-61,
 * item 2) e nenhuma ação dela está salvando (D-27, item 9). Data inválida
 * (D-11) já sai desabilitada de `getAvailableActions`.
 */
export function canDrag(
  appointment: Appointment,
  now: Instant,
  pending: boolean,
): boolean {
  if (pending) return false
  return getAvailableActions(appointment, now).some(
    (availability) =>
      availability.action === 'reschedule' && availability.enabled,
  )
}

/** Soltar a consulta em `day`: o novo início, os valores do modal e o erro. */
export function dropTarget({
  day,
  ...input
}: DragInput & {
  day: DayKey
  /** Horário da faixa da grade (D-74); sem ele, o horário atual. */
  time?: string
}): DropTarget {
  const { appointment, professionalName, now, others } = input
  // O horário de parede de São Paulo, igual em qualquer fuso do navegador.
  const time = formatClinicTime(Date.parse(appointment.start))
  const offered = availableStartTimes(appointment.durationMinutes).includes(
    time,
  )
  return {
    values: { date: day, time: offered ? time : '' },
    start: rescheduleStart(day, time),
    error: validateReschedule({
      appointment,
      professionalName,
      date: day,
      time,
      now,
      others,
    }),
  }
}

/**
 * O estado de cada dia da faixa durante o arraste (D-65, item 3): o dia da
 * consulta é a origem (soltar ali não faz nada, D-62, item 2); os outros são
 * válidos ou inválidos pelo resultado de `dropTarget`.
 */
export function dragDayStates({
  days,
  ...input
}: DragInput & { days: readonly DayKey[] }): Readonly<
  Record<DayKey, DragDayState>
> {
  const origin = toDayKey(Date.parse(input.appointment.start))
  const states: Record<DayKey, DragDayState> = {}
  for (const day of days) {
    if (day === origin) {
      states[day] = { kind: 'origin' }
      continue
    }
    const { error } = dropTarget({ ...input, day })
    states[day] = error ? { kind: 'invalid', error } : { kind: 'valid' }
  }
  return states
}

// --- Grade de horários (história 07; D-74, D-75) ----------------------------
// Só as assinaturas, para os testes de G-T9. O corpo é da G-T10.

export type DragSlotState = DragDayState

/** A faixa de 30 minutos onde o topo do bloco vai cair, ou `null`. */
export function slotAtPoint(input: {
  readonly point: Point
  /** Retângulo do corpo de cada coluna. */
  readonly columns: readonly DayRect[]
  /** Do topo do bloco até o ponto onde foi pego, em px. */
  readonly grabOffsetY: number
  readonly range: HourRange
  readonly slotHeight: number
}): { readonly day: DayKey; readonly time: string } | null {
  throw new Error(`slotAtPoint não implementada (${input.columns.length})`)
}

/** O estado de cada faixa ("HH:mm") de cada dia durante o arraste. */
export function dragSlotStates(
  input: DragInput & {
    readonly days: readonly DayKey[]
    readonly range: HourRange
  },
): Readonly<Record<DayKey, Readonly<Record<string, DragSlotState>>>> {
  throw new Error(`dragSlotStates não implementada (${input.days.length})`)
}
