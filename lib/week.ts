/**
 * Semana da clínica e agrupamento por dia (D-05: segunda a domingo, dias
 * contados no fuso de São Paulo).
 *
 * Sem biblioteca de datas: o Intl nativo resolve o fuso (ver `clinic-time.ts`)
 * e, depois que um instante vira `DayKey`, toda a conta é de calendário puro
 * com `Date.UTC`, que não tem fuso nem horário de verão. Assim somar 7 dias é
 * sempre "mesmo dia da semana seguinte", nunca "7 x 24h".
 */
import {
  CLINIC_TIME_ZONE,
  fromClinicWallClock,
  toClinicWallClock,
  type Instant,
} from './clinic-time'
import type { Appointment } from './types'

export { CLINIC_TIME_ZONE }

/** Dia no calendário de São Paulo, no formato `YYYY-MM-DD`. Vai na URL. */
export type DayKey = string

const DAYS_PER_WEEK = 7
const DAY_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

interface CalendarDate {
  readonly year: number
  /** 1 a 12. */
  readonly month: number
  readonly day: number
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0')
}

function formatDayKey({ year, month, day }: CalendarDate): DayKey {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`
}

function parseDayKey(day: DayKey): CalendarDate {
  const match = DAY_KEY_PATTERN.exec(day)
  if (!match) {
    throw new Error(`Dia inválido: "${day}". Use o formato YYYY-MM-DD.`)
  }
  const date: CalendarDate = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  }
  // Date.UTC aceita mês 13 ou 30 de fevereiro e "normaliza" para outra data.
  // Se o dia não volta igual depois da ida e volta, ele não existe no calendário.
  if (formatDayKey(fromUtcCalendar(calendarDateAsUtc(date))) !== day) {
    throw new Error(`Dia inválido: "${day}" não existe no calendário.`)
  }
  return date
}

/**
 * Diz se o texto é um dia real no formato `YYYY-MM-DD`, sem lançar erro.
 * Serve para validar o que chega da URL antes de usar as outras funções.
 */
export function isValidDayKey(value: string): value is DayKey {
  try {
    parseDayKey(value)
    return true
  } catch {
    return false
  }
}

function fromUtcCalendar(date: Date): CalendarDate {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  }
}

/**
 * O dia como um "instante" à meia-noite UTC. Não representa um momento real:
 * é só um jeito de usar `Date.UTC` e `getUTC*` como calculadora de calendário.
 */
function calendarDateAsUtc({ year, month, day }: CalendarDate): Date {
  return new Date(Date.UTC(year, month - 1, day))
}

/** Soma `amount` dias de calendário (negativo volta). */
export function addDays(day: DayKey, amount: number): DayKey {
  const { year, month, day: dayOfMonth } = parseDayKey(day)
  // Date.UTC normaliza o estouro: 31/12 + 1 vira 01/01 do ano seguinte.
  const shifted = calendarDateAsUtc({ year, month, day: dayOfMonth + amount })
  return formatDayKey(fromUtcCalendar(shifted))
}

/** Dia em São Paulo daquele instante, mesmo que em UTC já seja outro dia. */
export function toDayKey(instant: Instant): DayKey {
  return formatDayKey(toClinicWallClock(instant))
}

/** Dia de hoje em São Paulo. Usado pelo botão "Hoje". */
export function todayKey(now: Instant): DayKey {
  return toDayKey(now)
}

/** Dia da semana: 0 = domingo, 1 = segunda, ..., 6 = sábado. */
export function dayOfWeek(day: DayKey): number {
  return calendarDateAsUtc(parseDayKey(day)).getUTCDay()
}

/** Segunda-feira da semana que contém o dia. */
export function startOfWeek(day: DayKey): DayKey {
  const weekday = dayOfWeek(day)
  const daysSinceMonday = (weekday + 6) % DAYS_PER_WEEK
  return addDays(day, -daysSinceMonday)
}

/** Os 7 dias da semana, de segunda a domingo. */
export function weekDays(weekStart: DayKey): DayKey[] {
  return Array.from({ length: DAYS_PER_WEEK }, (_, index) =>
    addDays(weekStart, index),
  )
}

/** Soma `amount` semanas de calendário (negativo volta). */
export function addWeeks(weekStart: DayKey, amount: number): DayKey {
  return addDays(weekStart, amount * DAYS_PER_WEEK)
}

// --- Mês (visão do mês, D-49 e D-50) ----------------------------------------

/** Dias de cada mês do ano (fevereiro conferido à parte, pelo ano bissexto). */
function daysInMonth(year: number, month: number): number {
  // Dia 0 do mês seguinte é o último dia deste mês.
  return calendarDateAsUtc({ year, month: month + 1, day: 0 }).getUTCDate()
}

/** Dia 1 do mês do dia. */
export function startOfMonth(day: DayKey): DayKey {
  const { year, month } = parseDayKey(day)
  return formatDayKey({ year, month, day: 1 })
}

/** Último dia do mês do dia. */
export function endOfMonth(day: DayKey): DayKey {
  const { year, month } = parseDayKey(day)
  return formatDayKey({ year, month, day: daysInMonth(year, month) })
}

/** Os dois dias estão no mesmo mês do mesmo ano. */
export function isSameMonth(a: DayKey, b: DayKey): boolean {
  return a.slice(0, 7) === b.slice(0, 7)
}

/**
 * O mesmo número de dia `amount` meses depois (negativo volta). Se o número
 * não existe no mês novo, vale o último dia dele: 31 jan + 1 mês = 28 fev
 * (ou 29, em ano bissexto).
 */
export function addMonths(day: DayKey, amount: number): DayKey {
  const { year, month, day: dayOfMonth } = parseDayKey(day)
  // Date.UTC normaliza o mês: mês 13 vira janeiro do ano seguinte.
  const first = fromUtcCalendar(
    calendarDateAsUtc({ year, month: month + amount, day: 1 }),
  )
  const lastDay = daysInMonth(first.year, first.month)
  return formatDayKey({ ...first, day: Math.min(dayOfMonth, lastDay) })
}

/**
 * Segundas-feiras das linhas da grade do mês do dia (D-50, item 1): uma linha
 * por semana que tem algum dia do mês, de 4 a 6, sem linhas a mais.
 */
export function monthWeeks(day: DayKey): DayKey[] {
  const last = startOfWeek(endOfMonth(day))
  const weeks: DayKey[] = []
  // `DayKey` em YYYY-MM-DD compara certo como texto.
  let week = startOfWeek(startOfMonth(day))
  while (week <= last) {
    weeks.push(week)
    week = addWeeks(week, 1)
  }
  return weeks
}

/**
 * Faixa de instantes do dia em São Paulo: de 00:00 (inclusivo) até 00:00 do dia
 * seguinte (exclusivo). Serve para filtrar consultas de um dia.
 */
export function dayRangeUtc(day: DayKey): { start: Date; end: Date } {
  const midnightOf = (key: DayKey) =>
    new Date(
      fromClinicWallClock({
        ...parseDayKey(key),
        hour: 0,
        minute: 0,
        second: 0,
        millisecond: 0,
      }),
    )
  return { start: midnightOf(day), end: midnightOf(addDays(day, 1)) }
}

/**
 * Quantas consultas cada dia da semana tem. Os 7 dias sempre aparecem (com zero
 * quando vazios) e consultas fora da semana são ignoradas.
 */
export function countByDay(
  appointments: readonly Appointment[],
  weekStart: DayKey,
): Record<DayKey, number> {
  const counts: Record<DayKey, number> = Object.fromEntries(
    weekDays(weekStart).map((day) => [day, 0]),
  )
  for (const appointment of appointments) {
    const day = toDayKey(Date.parse(appointment.start))
    if (Object.hasOwn(counts, day)) {
      counts[day] += 1
    }
  }
  return counts
}

/** Hora de parede em São Paulo, no formato `HH:mm` (meia-noite é `00:00`). */
export function formatClinicTime(instant: Instant): string {
  const { hour, minute } = toClinicWallClock(instant)
  return `${pad(hour)}:${pad(minute)}`
}
