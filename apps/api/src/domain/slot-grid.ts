// Grade de candidatos (API-D-07, API-D-18). O contrato está no topo de
// test/domain/slot-grid.test.ts.

import type { LocalDate } from './clinic-time'
import type { WorkingHours } from './entities'
import type { Interval } from './interval'

export interface SlotGridInput {
  date: LocalDate
  workingHours: WorkingHours
  durationMinutes: number
  timeZone: string
}

export function slotGrid(input: SlotGridInput): Interval[] {
  throw new Error('não implementado')
}
