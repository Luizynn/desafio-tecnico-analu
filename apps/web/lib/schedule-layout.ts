/**
 * Layout da grade de horários (história 07; D-70 a D-72). Só assinaturas: a
 * implementação é da tarefa G-T3.
 */
import type { Appointment } from './types'
import type { DayKey } from './week'

/** Faixa de horas da grade, em minutos desde a meia-noite em São Paulo. */
export interface HourRange {
  readonly startMinute: number
  readonly endMinute: number
}

/** Lugar de um bloco: `top` e `height` em faixas de 30 minutos. */
export interface BlockLayout {
  readonly appointment: Appointment
  readonly top: number
  readonly height: number
  readonly lane: number
  readonly laneCount: number
}

export function weekHourRange(
  _appointments: readonly Appointment[],
  _weekStart: DayKey,
): HourRange {
  throw new Error('Não implementado')
}

export function layoutDay(
  _appointments: readonly Appointment[],
  _range: HourRange,
): BlockLayout[] {
  throw new Error('Não implementado')
}
