// Marcar consulta (API-D-04, API-D-11, API-D-16). O contrato está no topo de
// test/application/book-appointment.test.ts.

import type { RejectionCode } from '../domain/rejection'
import type { Clock } from './ports/clock'
import type { Appointment, Repositories } from './ports/repositories'

export interface BookAppointmentInput {
  professionalId: string
  start: Date
  patientName: string
}

export type BookAppointmentResult =
  | { ok: true; appointment: Appointment; timeZone: string }
  | {
      ok: false
      error:
        | { code: 'PROFESSIONAL_NOT_FOUND' }
        | { code: RejectionCode; message: string }
    }

export type BookAppointment = (
  input: BookAppointmentInput,
) => Promise<BookAppointmentResult>

export function createBookAppointment(_dependencies: {
  repositories: Repositories
  clock: Clock
}): BookAppointment {
  return async () => {
    throw new Error('não implementado')
  }
}
