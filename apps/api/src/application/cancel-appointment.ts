// Cancelar consulta (API-D-17). O contrato está no topo de
// test/application/cancel-appointment.test.ts.

import type { Clock } from './ports/clock'
import type { Appointment, Repositories } from './ports/repositories'
import { findProfessionalSchedule } from './professional-schedule'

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

export function createCancelAppointment({
  repositories,
  clock,
}: {
  repositories: Repositories
  clock: Clock
}): CancelAppointment {
  return async ({ appointmentId, reason }) => {
    // Sem ler antes: o próprio repositório só muda a consulta se ela ainda
    // estiver marcada, e a já cancelada volta como estava, com o primeiro
    // instante e motivo (API-D-17). Ler e depois gravar abriria uma corrida.
    const appointment = await repositories.appointments.cancel(appointmentId, {
      cancelledAt: clock.now(),
      reason,
    })
    if (!appointment)
      return { ok: false, error: { code: 'APPOINTMENT_NOT_FOUND' } }

    const schedule = await findProfessionalSchedule(
      repositories,
      appointment.professionalId,
    )
    // A chave estrangeira garante o profissional de toda consulta gravada.
    if (!schedule)
      throw new Error(
        `Profissional "${appointment.professionalId}" da consulta "${appointment.id}" não encontrado.`,
      )

    return { ok: true, appointment, timeZone: schedule.clinic.timeZone }
  }
}
