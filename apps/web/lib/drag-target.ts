/**
 * Regra do alvo do arraste (D-61, D-63, D-65; na grade, D-74 e D-75): quem
 * pode ser arrastado, o que acontece ao soltar num dia (ou numa faixa da
 * grade) e o estado de cada dia (ou faixa) durante o arraste. Funções puras,
 * sem React e sem relógio (`now` vem de quem chama).
 *
 * Nenhuma regra nova: "pode arrastar" é "Remarcar habilitado" pela tabela da
 * D-07 (`getAvailableActions`), e o alvo é validado por `validateReschedule`
 * com o horário de parede no dia do alvo (`rescheduleStart`): o mesmo da
 * consulta na faixa de dias, o da faixa na grade.
 */
import { getAvailableActions } from './appointment-rules'
import { availableStartTimes } from './clinic-hours'
import type { Instant } from './clinic-time'
import { dayAtPoint, type DayRect, type Point } from './drag-gesture'
import {
  rescheduleStart,
  validateReschedule,
  type RescheduleError,
} from './reschedule'
import { scheduleSlots, type HourRange } from './schedule-layout'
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

/**
 * Soltar a consulta em `day`: o novo início, os valores do modal e o erro.
 * Na faixa de dias vale o horário atual da consulta (D-63, item 1); na grade,
 * o horário da faixa onde o topo do bloco caiu (D-74, item 4).
 */
export function dropTarget({
  day,
  time: slotTime,
  ...input
}: DragInput & {
  day: DayKey
  /** Horário da faixa da grade (D-74); sem ele, o horário atual. */
  time?: string
}): DropTarget {
  const { appointment, professionalName, now, others } = input
  // O horário de parede de São Paulo, igual em qualquer fuso do navegador.
  const time = slotTime ?? formatClinicTime(Date.parse(appointment.start))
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

/** O estado de uma faixa de 30 minutos durante o arraste: o mesmo de um dia. */
export type DragSlotState = DragDayState

/** Uma faixa da grade: o dia da coluna e o início da faixa ("HH:mm"). */
export interface ScheduleSlotTarget {
  readonly day: DayKey
  readonly time: string
}

/**
 * Arredondamento para evitar que 0,49999… px vire a faixa de cima: as alturas
 * vêm do layout, com frações de pixel.
 */
const SLOT_EPSILON = 1e-6

/**
 * A faixa de 30 minutos onde o topo do bloco vai cair (D-74, item 3), ou
 * `null` fora dos corpos das colunas (topo das colunas, coluna de horas e
 * qualquer lugar fora da grade não são alvo, D-74, item 2).
 *
 * O dia é o da coluna sob o ponteiro. O horário é a altura do topo do bloco
 * (o ponteiro menos o ponto pego), arredondada para a meia hora mais
 * próxima; no meio exato, para a seguinte. Topo acima da primeira faixa vale
 * a primeira; abaixo da última, a última.
 */
export function slotAtPoint({
  point,
  columns,
  grabOffsetY,
  range,
  slotHeight,
}: {
  readonly point: Point
  /** Retângulo do corpo de cada coluna (sem o topo). */
  readonly columns: readonly DayRect[]
  /** Do topo do bloco até o ponto onde foi pego, em px. */
  readonly grabOffsetY: number
  readonly range: HourRange
  readonly slotHeight: number
}): ScheduleSlotTarget | null {
  const day = dayAtPoint(point, columns)
  if (day === null) return null
  const column = columns.find((each) => each.day === day)!
  const slots = scheduleSlots(range)
  if (slots.length === 0) return null

  const blockTop = point.y - grabOffsetY - column.rect.top
  const index = Math.floor(blockTop / slotHeight + 0.5 + SLOT_EPSILON)
  const clamped = Math.min(Math.max(index, 0), slots.length - 1)
  return { day, time: slots[clamped].time }
}

/**
 * O estado de cada faixa ("HH:mm") de cada dia durante o arraste (D-75,
 * item 3). A faixa do dia e do horário atuais é a origem (soltar ali não faz
 * nada, D-74, item 5); uma consulta fora do passo (08:15) não tem origem. As
 * outras valem ou não pelo `dropTarget` com o horário da faixa: passado,
 * domingo, feriado, fora da lista da duração (inclusive as faixas fora do
 * atendimento, D-72, item 2) e conflito com o mesmo profissional.
 */
export function dragSlotStates({
  days,
  range,
  ...input
}: DragInput & {
  readonly days: readonly DayKey[]
  readonly range: HourRange
}): Readonly<Record<DayKey, Readonly<Record<string, DragSlotState>>>> {
  const startMs = Date.parse(input.appointment.start)
  const originDay = toDayKey(startMs)
  const originTime = formatClinicTime(startMs)
  const slots = scheduleSlots(range)

  const states: Record<DayKey, Record<string, DragSlotState>> = {}
  for (const day of days) {
    const daySlots: Record<string, DragSlotState> = {}
    for (const { time } of slots) {
      if (day === originDay && time === originTime) {
        daySlots[time] = { kind: 'origin' }
        continue
      }
      const { error } = dropTarget({ ...input, day, time })
      daySlots[time] = error ? { kind: 'invalid', error } : { kind: 'valid' }
    }
    states[day] = daySlots
  }
  return states
}
