// Expediente (API-D-06, API-D-18). O contrato está no topo de
// test/domain/working-hours.test.ts.

import type { LocalDate } from './clinic-time'
import type { WorkingHours, WorkingPeriod } from './entities'
import type { Interval } from './interval'

export function periodsOn(
  workingHours: WorkingHours,
  date: LocalDate,
): WorkingPeriod[] {
  throw new Error('não implementado')
}

export function fitsWorkingHours(
  interval: Interval,
  workingHours: WorkingHours,
  timeZone: string,
): boolean {
  throw new Error('não implementado')
}
