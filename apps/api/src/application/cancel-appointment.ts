// Cancelar consulta (API-D-17, API-D-26). O contrato está no topo de
// test/application/cancel-appointment.test.ts.

import { cancellationRefusal } from '../domain/transitions'
import type { Clock } from './ports/clock'
import type { Appointment, Repositories } from './ports/repositories'
import { requireAppointmentSchedule } from './professional-schedule'

export interface CancelAppointmentInput {
  appointmentId: string
  reason: string
}

export type CancelAppointmentResult =
  | { ok: true; appointment: Appointment; timeZone: string }
  | {
      ok: false
      error:
        | { code: 'APPOINTMENT_NOT_FOUND' }
        | { code: 'TRANSITION_NOT_ALLOWED'; message: string }
    }

export type CancelAppointment = (
  input: CancelAppointmentInput,
) => Promise<CancelAppointmentResult>

export function createCancelAppointment({
  repositories,
  clock,
}: {
  repositories: Repositories
  clock: Clock
}): CancelAppointment {
  return async ({ appointmentId, reason }) => {
    // Sem ler antes: o próprio repositório só muda a consulta se o status
    // ainda deixar cancelar (API-D-26), e devolve como está a já cancelada,
    // com o primeiro instante e motivo (API-D-17), e a realizada. Ler e
    // depois gravar abriria uma corrida.
    const appointment = await repositories.appointments.cancel(appointmentId, {
      cancelledAt: clock.now(),
      reason,
    })
    if (!appointment)
      return { ok: false, error: { code: 'APPOINTMENT_NOT_FOUND' } }

    // A consulta volta cancelada (agora ou antes) ou com o status que não
    // deixou cancelar: só a realizada recusa.
    const refusal = cancellationRefusal(appointment.status)
    if (refusal)
      return {
        ok: false,
        error: { code: 'TRANSITION_NOT_ALLOWED', message: refusal },
      }

    const schedule = await requireAppointmentSchedule(repositories, appointment)
    return { ok: true, appointment, timeZone: schedule.clinic.timeZone }
  }
}
