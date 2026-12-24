// Expediente (API-D-06, API-D-18). O contrato está no topo de
// test/domain/working-hours.test.ts.

import {
  addDays,
  fromWallClock,
  toWallClock,
  weekdayOf,
  type LocalDate,
  type WallTime,
} from './clinic-time'
import type { WorkingHours, WorkingPeriod } from './entities'
import type { Interval } from './interval'

const MINUTES_PER_DAY = 24 * 60

/** 'HH:MM' em minutos desde a meia-noite. */
export function wallTimeToMinutes(time: WallTime): number {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

/** Minutos desde a meia-noite (0 a 1439) em 'HH:MM'. */
export function minutesToWallTime(minutes: number): WallTime {
  const hours = Math.floor(minutes / 60)
  return `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/**
 * Instante de um início ou fim de intervalo de parede (expediente ou bloqueio),
 * pela API-D-18, item 2. Hora repetida: `fromWallClock` já devolve a primeira
 * ocorrência. Hora que não existe: anda de minuto em minuto no relógio de
 * parede até a primeira hora que existe, que é o instante logo depois do pulo
 * (02:30 no dia em que Nova York pula de 02:00 para 03:00 vira 03:00 EDT).
 */
export function wallBoundaryInstant(
  date: LocalDate,
  time: WallTime,
  timeZone: string,
): Date {
  const start = wallTimeToMinutes(time)
  // Um pulo dura no máximo algumas horas; um dia inteiro de folga cobre até
  // fusos que já saltaram uma data (Samoa em 2011).
  for (let step = 0; step <= 2 * MINUTES_PER_DAY; step++) {
    const total = start + step
    const instant = fromWallClock(
      addDays(date, Math.floor(total / MINUTES_PER_DAY)),
      minutesToWallTime(total % MINUTES_PER_DAY),
      timeZone,
    )
    if (instant) return instant
  }
  throw new RangeError(`Hora ${date} ${time} sem instante em ${timeZone}.`)
}

export function periodsOn(
  workingHours: WorkingHours,
  date: LocalDate,
): WorkingPeriod[] {
  const periods = workingHours[weekdayOf(date)] ?? []
  // Ordena uma cópia para não mexer na entrada.
  return [...periods].sort(
    (a, b) => wallTimeToMinutes(a.start) - wallTimeToMinutes(b.start),
  )
}

export function fitsWorkingHours(
  interval: Interval,
  workingHours: WorkingHours,
  timeZone: string,
): boolean {
  // O dia que conta é o do relógio da clínica, não o do UTC.
  const { date } = toWallClock(interval.start, timeZone)
  return periodsOn(workingHours, date).some(
    (period) =>
      interval.start.getTime() >=
        wallBoundaryInstant(date, period.start, timeZone).getTime() &&
      interval.end.getTime() <=
        wallBoundaryInstant(date, period.end, timeZone).getTime(),
  )
}
