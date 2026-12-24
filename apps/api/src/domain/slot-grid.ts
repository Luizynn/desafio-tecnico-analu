// Grade de candidatos (API-D-07, API-D-18). O contrato está no topo de
// test/domain/slot-grid.test.ts.
//
// Só gera candidatos. Bloqueios, `now`, horizonte e consultas são filtros
// aplicados depois, fora daqui.

import { fromWallClock, type LocalDate } from './clinic-time'
import type { WorkingHours } from './entities'
import type { Interval } from './interval'
import {
  minutesToWallTime,
  periodsOn,
  wallBoundaryInstant,
  wallTimeToMinutes,
} from './working-hours'

const MINUTE_MS = 60_000

export interface SlotGridInput {
  date: LocalDate
  workingHours: WorkingHours
  durationMinutes: number
  /** Passo da grade (API-D-07, item 5). Contrato em test/domain/services.test.ts. */
  stepMinutes?: number
  timeZone: string
}

export function slotGrid(input: SlotGridInput): Interval[] {
  const { date, workingHours, durationMinutes, timeZone } = input
  // Sem essa guarda, um passo zero ou negativo nunca sai do laço.
  if (!Number.isInteger(durationMinutes) || durationMinutes <= 0)
    throw new RangeError(
      `Duração da consulta inválida: ${durationMinutes} minutos.`,
    )

  const slots: Interval[] = []
  for (const period of periodsOn(workingHours, date)) {
    const periodEnd = wallBoundaryInstant(date, period.end, timeZone).getTime()
    // O passo anda no relógio de parede, a partir do início de cada intervalo.
    for (
      let minute = wallTimeToMinutes(period.start);
      minute < wallTimeToMinutes(period.end);
      minute += durationMinutes
    ) {
      const start = fromWallClock(date, minutesToWallTime(minute), timeZone)
      // Hora que o relógio pulou: não é oferecida (API-D-18, item 1).
      if (!start) continue
      // A duração é em minutos reais, mesmo que o relógio mude no meio.
      const end = new Date(start.getTime() + durationMinutes * MINUTE_MS)
      if (end.getTime() <= periodEnd) slots.push({ start, end })
    }
  }
  return slots
}
