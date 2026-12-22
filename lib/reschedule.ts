/**
 * Validação da nova data ao remarcar (D-23 a D-26). Função pura, usada pelo
 * modal de remarcar (antes de chamar a API) e pela API fake (que confere de
 * novo, inclusive o conflito com o mesmo profissional). A parte de "horário
 * válido" é comum com a nova consulta e fica em `appointment-slot` (D-45).
 *
 * Data e horário chegam como texto de parede de São Paulo ("YYYY-MM-DD" e
 * "HH:mm"), do jeito que saem dos campos do modal, e viram instante só aqui.
 */
import { suggestRescheduleDate } from './appointment-rules'
import {
  SLOT_MESSAGES,
  slotStart,
  validateSlotConflict,
  validateSlotTiming,
  type SlotError,
  type SlotField,
} from './appointment-slot'
import { availableStartTimes } from './clinic-hours'
import type { Instant } from './clinic-time'
import type { Appointment } from './types'
import { formatClinicTime, toDayKey, todayKey, type DayKey } from './week'

export type RescheduleField = SlotField

export type RescheduleError = SlotError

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
  ...SLOT_MESSAGES,
  emptyDate: 'Escolha a nova data.',
  sameAsCurrent: 'Escolha uma data ou um horário diferente do atual.',
} as const

/** Instante da data e do horário de parede de São Paulo, em qualquer fuso (D-23). */
export const rescheduleStart = slotStart

/**
 * Primeiro erro da nova data, na ordem da D-23 (item 4), ou `null` se ela
 * vale: data vazia, horário vazio, passado, domingo ou feriado, horário fora
 * da lista (D-24), mesmo instante atual e conflito com o mesmo profissional.
 * Tudo, menos o "mesmo instante atual", é a regra comum de `appointment-slot`.
 */
export function validateReschedule({
  appointment,
  professionalName,
  date,
  time,
  now,
  others = [],
}: RescheduleInput): RescheduleError | null {
  // A duração não muda ao remarcar (D-24, item 2).
  const timing = validateSlotTiming({
    date,
    time,
    durationMinutes: appointment.durationMinutes,
    now,
    emptyDateMessage: RESCHEDULE_MESSAGES.emptyDate,
  })
  if (timing) return timing

  const start = slotStart(date, time)
  if (start.getTime() === Date.parse(appointment.start)) {
    return { field: 'time', message: RESCHEDULE_MESSAGES.sameAsCurrent }
  }

  return validateSlotConflict({
    start,
    durationMinutes: appointment.durationMinutes,
    professionalId: appointment.professionalId,
    professionalName,
    others,
    ignoreId: appointment.id,
  })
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
