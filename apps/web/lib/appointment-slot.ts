/**
 * Horário válido para uma consulta (D-24 a D-26, D-45, item 5): a regra comum
 * do remarcar e da nova consulta. Funções puras, usadas pelos modais e pela
 * API fake.
 *
 * Data e horário chegam como texto de parede de São Paulo ("YYYY-MM-DD" e
 * "HH:mm"), do jeito que saem dos campos, e viram instante só aqui. Quem chama
 * acrescenta as regras próprias: o remarcar recusa o mesmo instante atual
 * (D-23), e a nova consulta confere paciente e profissional antes (D-45).
 */
import { availableStartTimes } from './clinic-hours'
import { fromClinicWallClock, toMillis, type Instant } from './clinic-time'
import { holidayName } from './holidays'
import type { Appointment } from './types'
import {
  dayOfWeek,
  formatClinicTime,
  isValidDayKey,
  todayKey,
  type DayKey,
} from './week'

export type SlotField = 'date' | 'time'

export interface SlotError {
  readonly field: SlotField
  readonly message: string
}

/** Mensagens comuns. O texto de data vazia é de quem chama (D-45, item 5). */
export const SLOT_MESSAGES = {
  emptyTime: 'Escolha o horário.',
  past: 'Escolha uma data e um horário no futuro.',
  sunday: 'A clínica não atende aos domingos. Escolha outro dia.',
  outsideHours: 'Horário fora do atendimento da clínica.',
} as const

const SUNDAY = 0
const TIME_PATTERN = /^(\d{2}):(\d{2})$/
const MS_PER_MINUTE = 60_000

/** Instante da data e do horário de parede de São Paulo, em qualquer fuso (D-01). */
export function slotStart(date: DayKey, time: string): Date {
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

export interface SlotTimingInput {
  /** "" ou "YYYY-MM-DD" (São Paulo). */
  readonly date: string
  /** "" ou "HH:mm" (São Paulo). */
  readonly time: string
  readonly durationMinutes: number
  readonly now: Instant
  /** "Escolha a nova data." no remarcar, "Escolha a data." na nova consulta. */
  readonly emptyDateMessage: string
}

/**
 * Primeiro erro de data e horário, sem olhar outras consultas: data vazia,
 * horário vazio, passado (D-04, D-09), domingo ou feriado (D-25) e horário
 * fora da lista da duração (D-24). `null` se nada disso acontece.
 */
export function validateSlotTiming({
  date,
  time,
  durationMinutes,
  now,
  emptyDateMessage,
}: SlotTimingInput): SlotError | null {
  if (!isValidDayKey(date)) {
    return { field: 'date', message: emptyDateMessage }
  }
  if (!TIME_PATTERN.test(time)) {
    return { field: 'time', message: SLOT_MESSAGES.emptyTime }
  }

  // Dia anterior a hoje (em São Paulo) é erro na data; hoje com horário menor
  // ou igual a agora é erro no horário.
  if (date < todayKey(now)) {
    return { field: 'date', message: SLOT_MESSAGES.past }
  }
  if (slotStart(date, time).getTime() <= toMillis(now)) {
    return { field: 'time', message: SLOT_MESSAGES.past }
  }

  // D-25: feriado vem antes de domingo (feriado num domingo diz o feriado).
  const holiday = holidayName(date)
  if (holiday) {
    return { field: 'date', message: holidayMessage(date, holiday) }
  }
  if (dayOfWeek(date) === SUNDAY) {
    return { field: 'date', message: SLOT_MESSAGES.sunday }
  }

  if (!availableStartTimes(durationMinutes).includes(time)) {
    return { field: 'time', message: SLOT_MESSAGES.outsideHours }
  }
  return null
}

export interface SlotConflictInput {
  readonly start: Date
  readonly durationMinutes: number
  readonly professionalId: Appointment['professionalId']
  /** Nome do profissional, para a mensagem (D-26, item 3). */
  readonly professionalName: string
  /** Outras consultas; as canceladas e as de outro profissional não contam. */
  readonly others: readonly Appointment[]
  /** A consulta que está sendo remarcada: não conflita consigo mesma. */
  readonly ignoreId?: Appointment['id']
}

/**
 * Conflito com o mesmo profissional (D-26): a primeira consulta dele que se
 * sobrepõe a `[início, início + duração)`. Intervalos que só encostam não
 * conflitam. `null` sem conflito.
 */
export function validateSlotConflict({
  start,
  durationMinutes,
  professionalId,
  professionalName,
  others,
  ignoreId,
}: SlotConflictInput): SlotError | null {
  const from = start.getTime()
  const to = from + durationMinutes * MS_PER_MINUTE
  const conflict = others
    .filter(
      (other) =>
        other.id !== ignoreId &&
        other.status !== 'cancelled' &&
        other.professionalId === professionalId,
    )
    .map((other) => {
      const otherStart = Date.parse(other.start)
      return {
        start: otherStart,
        end: otherStart + other.durationMinutes * MS_PER_MINUTE,
      }
    })
    // Comparação estrita: terminar quando a outra começa não é conflito.
    .filter((other) => other.start < to && from < other.end)
    .sort((a, b) => a.start - b.start)[0]
  if (!conflict) return null
  return {
    field: 'time',
    message: `${professionalName} já tem uma consulta das ${formatClinicTime(conflict.start)} às ${formatClinicTime(conflict.end)} neste dia. Escolha outro horário.`,
  }
}
