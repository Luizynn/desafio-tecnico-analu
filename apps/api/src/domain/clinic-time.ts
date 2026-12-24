// Tempo da clínica (API-D-03). Assinaturas da B2-T1; as regras chegam na B2-T2.
// O contrato de cada função está no topo de test/domain/clinic-time.test.ts.

/** Dia do calendário da clínica: 'YYYY-MM-DD'. */
export type LocalDate = string

/** Hora de relógio de parede, 24 horas: 'HH:MM'. */
export type WallTime = string

export type Weekday =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday'

export interface WallClock {
  date: LocalDate
  time: WallTime
}

export function toWallClock(instant: Date, timeZone: string): WallClock {
  throw new Error('não implementado')
}

/** `null`: a hora não existe nesse dia e fuso (API-D-18). */
export function fromWallClock(
  date: LocalDate,
  time: WallTime,
  timeZone: string,
): Date | null {
  throw new Error('não implementado')
}

export function formatInstant(instant: Date, timeZone: string): string {
  throw new Error('não implementado')
}

export function addDays(date: LocalDate, days: number): LocalDate {
  throw new Error('não implementado')
}

export function weekdayOf(date: LocalDate): Weekday {
  throw new Error('não implementado')
}

export function isRealDate(value: string): boolean {
  throw new Error('não implementado')
}

export function inclusiveDayCount(from: LocalDate, to: LocalDate): number {
  throw new Error('não implementado')
}
