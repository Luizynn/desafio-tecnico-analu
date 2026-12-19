/**
 * Validação da nova data ao remarcar (D-23 a D-26). Função pura, usada pelo
 * modal de remarcar (antes de chamar a API) e pela API fake (que confere de
 * novo, inclusive o conflito com o mesmo profissional).
 *
 * Data e horário chegam como texto de parede de São Paulo ("YYYY-MM-DD" e
 * "HH:mm"), do jeito que saem dos campos do modal, e viram instante só aqui.
 */
import { suggestRescheduleDate } from './appointment-rules'
import { availableStartTimes } from './clinic-hours'
import { fromClinicWallClock, toMillis, type Instant } from './clinic-time'
import { holidayName } from './holidays'
import type { Appointment } from './types'
import {
  dayOfWeek,
  formatClinicTime,
  isValidDayKey,
  toDayKey,
  todayKey,
  type DayKey,
} from './week'

export type RescheduleField = 'date' | 'time'

export interface RescheduleError {
  readonly field: RescheduleField
  readonly message: string
}

export interface RescheduleInput {
  /** A consulta que está sendo remarcada. */
  readonly appointment: Appointment
  /** Nome do profissional, para a mensagem de conflito (D-26). */
  readonly professionalName: string
  /** "" ou "YYYY-MM-DD" (São Paulo). */
  readonly date: string
  /** "" ou "HH:mm" (São Paulo). */
  readonly time: string
  readonly now: Instant
  /** Outras consultas; a própria, as canceladas e as de outro profissional são ignoradas. */
  readonly others?: readonly Appointment[]
}

export const RESCHEDULE_MESSAGES = {
  emptyDate: 'Escolha a nova data.',
  emptyTime: 'Escolha o horário.',
  past: 'Escolha uma data e um horário no futuro.',
  sunday: 'A clínica não atende aos domingos. Escolha outro dia.',
  outsideHours: 'Horário fora do atendimento da clínica.',
  sameAsCurrent: 'Escolha uma data ou um horário diferente do atual.',
} as const

const SUNDAY = 0
const TIME_PATTERN = /^(\d{2}):(\d{2})$/
const MS_PER_MINUTE = 60_000

/** Instante da data e do horário de parede de São Paulo, em qualquer fuso (D-23). */
export function rescheduleStart(date: DayKey, time: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  const [, hour, minute] = TIME_PATTERN.exec(time) ?? []
  return new Date(
    fromClinicWallClock({
      year,
      month,
      day,
      hour: Number(hour),
      minute: Number(minute),
      second: 0,
      millisecond: 0,
    }),
  )
}

/** "25/12 é feriado (Natal). Escolha outro dia." */
function holidayMessage(date: DayKey, name: string): string {
  const [, month, day] = date.split('-')
  return `${day}/${month} é feriado (${name}). Escolha outro dia.`
}

/** Primeira consulta do mesmo profissional que se sobrepõe a `[start, end)` (D-26). */
function findConflict(
  appointment: Appointment,
  start: number,
  end: number,
  others: readonly Appointment[],
): { start: number; end: number } | null {
  const overlapping = others
    .filter(
      (other) =>
        other.id !== appointment.id &&
        other.status !== 'cancelled' &&
        other.professionalId === appointment.professionalId,
    )
    .map((other) => {
      const otherStart = Date.parse(other.start)
      return {
        start: otherStart,
        end: otherStart + other.durationMinutes * MS_PER_MINUTE,
      }
    })
    // Intervalos que só encostam não conflitam: comparação estrita.
    .filter((other) => other.start < end && start < other.end)
    .sort((a, b) => a.start - b.start)
  return overlapping[0] ?? null
}

/**
 * Primeiro erro da nova data, na ordem da D-23 (item 4), ou `null` se ela
 * vale: data vazia, horário vazio, passado, domingo ou feriado, horário fora
 * da lista (D-24), mesmo instante atual e conflito com o mesmo profissional.
 */
export function validateReschedule({
  appointment,
  professionalName,
  date,
  time,
  now,
  others = [],
}: RescheduleInput): RescheduleError | null {
  if (!isValidDayKey(date)) {
    return { field: 'date', message: RESCHEDULE_MESSAGES.emptyDate }
  }
  if (!TIME_PATTERN.test(time)) {
    return { field: 'time', message: RESCHEDULE_MESSAGES.emptyTime }
  }

  // D-09 e D-04: dia anterior a hoje (em São Paulo) é erro na data; hoje com
  // horário menor ou igual a agora é erro no horário.
  const start = rescheduleStart(date, time).getTime()
  if (date < todayKey(now)) {
    return { field: 'date', message: RESCHEDULE_MESSAGES.past }
  }
  if (start <= toMillis(now)) {
    return { field: 'time', message: RESCHEDULE_MESSAGES.past }
  }

  // D-25: feriado vem antes de domingo (feriado num domingo diz o feriado).
  const holiday = holidayName(date)
  if (holiday) {
    return { field: 'date', message: holidayMessage(date, holiday) }
  }
  if (dayOfWeek(date) === SUNDAY) {
    return { field: 'date', message: RESCHEDULE_MESSAGES.sunday }
  }

  if (!availableStartTimes(appointment.durationMinutes).includes(time)) {
    return { field: 'time', message: RESCHEDULE_MESSAGES.outsideHours }
  }

  if (start === Date.parse(appointment.start)) {
    return { field: 'time', message: RESCHEDULE_MESSAGES.sameAsCurrent }
  }

  const end = start + appointment.durationMinutes * MS_PER_MINUTE
  const conflict = findConflict(appointment, start, end, others)
  if (conflict) {
    return {
      field: 'time',
      message: `${professionalName} já tem uma consulta das ${formatClinicTime(conflict.start)} às ${formatClinicTime(conflict.end)} neste dia. Escolha outro horário.`,
    }
  }
  return null
}

/**
 * Valores iniciais do modal (D-23, item 2): a data sugerida (D-09, D-12) e o
 * mesmo horário de parede. Se esse horário não está na lista da duração
 * (consulta às 08:15, por exemplo), o horário vem sem escolha (D-24, item 4).
 */
export function initialRescheduleValues(
  appointment: Appointment,
  now: Instant,
): { date: DayKey; time: string } {
  if (!Number.isFinite(Date.parse(appointment.start))) {
    return { date: todayKey(now), time: '' }
  }
  const suggestion = suggestRescheduleDate(appointment, now)
  const time = formatClinicTime(suggestion)
  return {
    date: toDayKey(suggestion),
    time: availableStartTimes(appointment.durationMinutes).includes(time)
      ? time
      : '',
  }
}
