// Grade de candidatos (API-D-07, API-D-18). O contrato está no topo de
// test/domain/slot-grid.test.ts.
//
// Só gera candidatos. Bloqueios, `now`, horizonte e consultas são filtros
// aplicados depois, fora daqui.
//
// O passo e o tamanho são separados por causa dos serviços (API-D-21): o
// passo é sempre a duração padrão do profissional (API-D-07, item 5), e o
// tamanho é a duração da consulta que precisa caber, a do serviço pedido.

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
  /** Tamanho de cada slot: fim = início + duração. */
  durationMinutes: number
  /** Passo entre inícios (API-D-07, item 5). Ausente, vale `durationMinutes`. */
  stepMinutes?: number
  timeZone: string
}

export function slotGrid(input: SlotGridInput): Interval[] {
  const { date, workingHours, durationMinutes, timeZone } = input
  const stepMinutes = input.stepMinutes ?? durationMinutes
  if (!isPositiveInteger(durationMinutes))
    throw new RangeError(
      `Duração da consulta inválida: ${durationMinutes} minutos.`,
    )
  // Sem essa guarda, um passo zero ou negativo nunca sai do laço.
  if (!isPositiveInteger(stepMinutes))
    throw new RangeError(`Passo da grade inválido: ${stepMinutes} minutos.`)

  const slots: Interval[] = []
  for (const period of periodsOn(workingHours, date)) {
    const periodEnd = wallBoundaryInstant(date, period.end, timeZone).getTime()
    // O passo anda no relógio de parede, a partir do início de cada intervalo.
    for (
      let minute = wallTimeToMinutes(period.start);
      minute < wallTimeToMinutes(period.end);
      minute += stepMinutes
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

function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0
}
