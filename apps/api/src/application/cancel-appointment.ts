// Cancelar consulta (API-D-17). O contrato está no topo de
// test/application/cancel-appointment.test.ts.

import type { Clock } from './ports/clock'
import type { Appointment, Repositories } from './ports/repositories'

export interface CancelAppointmentInput {
  appointmentId: string
  reason: string
}

export type CancelAppointmentResult =
  | { ok: true; appointment: Appointment; timeZone: string }
  | { ok: false; error: { code: 'APPOINTMENT_NOT_FOUND' } }

export type CancelAppointment = (
  input: CancelAppointmentInput,
) => Promise<CancelAppointmentResult>

export function createCancelAppointment(_dependencies: {
  repositories: Repositories
  clock: Clock
}): CancelAppointment {
  return async () => {
    throw new Error('não implementado')
  }
}
