// Remarcar uma consulta (API-D-27). O contrato está no topo de
// test/application/reschedule-appointment.test.ts.

import type { RejectionCode } from '../domain/rejection'
import type { Clock } from './ports/clock'
import type { Appointment, Repositories } from './ports/repositories'

export interface RescheduleAppointmentInput {
  appointmentId: string
  start: Date
}

export type RescheduleAppointmentResult =
  | { ok: true; appointment: Appointment; timeZone: string }
  | {
      ok: false
      error:
        | { code: 'APPOINTMENT_NOT_FOUND' }
        | {
            code: 'TRANSITION_NOT_ALLOWED' | 'SAME_START' | RejectionCode
            message: string
          }
    }

export type RescheduleAppointment = (
  input: RescheduleAppointmentInput,
) => Promise<RescheduleAppointmentResult>

export function createRescheduleAppointment(_dependencies: {
  repositories: Repositories
  clock: Clock
}): RescheduleAppointment {
  return async () => {
    throw new Error('não implementado')
  }
}
