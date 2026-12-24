// Disponibilidade (API-D-06 a API-D-11, API-D-16). O contrato está no topo de
// test/domain/availability.test.ts.

import type { LocalDate } from './clinic-time'
import type { Clinic, Professional } from './entities'
import type { Interval } from './interval'
import type { Rejection } from './rejection'

export type AppointmentStatus = 'scheduled' | 'cancelled'

export interface BookedAppointment extends Interval {
  professionalId: string
  status: AppointmentStatus
}

export interface AvailabilityContext {
  clinic: Clinic
  professional: Professional
  appointments: readonly BookedAppointment[]
  now: Date
}

export interface DateRange {
  from: LocalDate
  to: LocalDate
}

export interface DayAvailability {
  date: LocalDate
  slots: Interval[]
}

export function checkAvailability(
  interval: Interval,
  context: AvailabilityContext,
): Rejection[] {
  throw new Error('não implementado')
}

export function listAvailability(
  range: DateRange,
  context: AvailabilityContext,
): DayAvailability[] {
  throw new Error('não implementado')
}
