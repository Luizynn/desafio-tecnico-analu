// Marcar consulta (API-D-04, API-D-11, API-D-16). O contrato está no topo de
// test/application/book-appointment.test.ts.

import { checkAvailability } from '../domain/availability'
import type { Interval } from '../domain/interval'
import { rejectionMessage, type RejectionCode } from '../domain/rejection'
import { findAppointmentDuration } from './appointment-duration'
import { AppointmentConflictError } from './errors'
import type { Clock } from './ports/clock'
import type { Appointment, Repositories } from './ports/repositories'
import { findProfessionalSchedule } from './professional-schedule'

const MINUTE_MS = 60_000

export interface BookAppointmentInput {
  professionalId: string
  start: Date
  patientName: string
  /** Serviço opcional (API-D-21). Sem ele, vale a duração do profissional. */
  serviceId?: string
  /** Encaixe explícito (API-D-22). Implementação na B6-T4. */
  override?: { reason: string }
}

export type BookAppointmentResult =
  | { ok: true; appointment: Appointment; timeZone: string }
  | {
      ok: false
      error:
        | { code: 'PROFESSIONAL_NOT_FOUND' }
        | { code: 'SERVICE_NOT_FOUND' }
        | { code: RejectionCode; message: string }
    }

export type BookAppointment = (
  input: BookAppointmentInput,
) => Promise<BookAppointmentResult>

export function createBookAppointment({
  repositories,
  clock,
}: {
  repositories: Repositories
  clock: Clock
}): BookAppointment {
  return async ({ professionalId, start, patientName, serviceId }) => {
    const schedule = await findProfessionalSchedule(
      repositories,
      professionalId,
    )
    if (!schedule)
      return { ok: false, error: { code: 'PROFESSIONAL_NOT_FOUND' } }
    const { professional, clinic } = schedule

    // Depois do profissional: sem ele não há clínica para conferir o serviço.
    const duration = await findAppointmentDuration(
      repositories,
      professional,
      serviceId,
    )
    if (!duration) return { ok: false, error: { code: 'SERVICE_NOT_FOUND' } }

    // O fim sai da duração usada, a do serviço ou a padrão (API-D-21, item
    // 5). Cópias, para o chamador não mudar o intervalo depois de conferido.
    const interval: Interval = {
      start: new Date(start.getTime()),
      end: new Date(start.getTime() + duration.durationMinutes * MINUTE_MS),
    }

    // Basta o que se sobrepõe ao intervalo pedido: só isso pode dar SLOT_TAKEN.
    const appointments = await repositories.appointments.listByProfessional(
      professional.id,
      interval,
    )

    // Só o primeiro motivo vai na resposta (API-D-16).
    const [rejection] = checkAvailability(interval, {
      clinic,
      professional,
      appointments,
      now: clock.now(),
      serviceDurationMinutes: duration.durationMinutes,
    })
    if (rejection)
      return {
        ok: false,
        error: { code: rejection.code, message: rejectionMessage(rejection) },
      }

    try {
      const appointment = await repositories.appointments.create({
        professionalId: professional.id,
        patientName,
        ...interval,
        durationMinutes: duration.durationMinutes,
        serviceId: duration.serviceId,
        override: null,
      })
      return { ok: true, appointment, timeZone: clinic.timeZone }
    } catch (error) {
      // Outra marcação entrou entre a conferência e a gravação, e a
      // constraint do banco recusou esta (API-D-04).
      if (error instanceof AppointmentConflictError) {
        const taken = { code: 'SLOT_TAKEN' } as const
        return {
          ok: false,
          error: { ...taken, message: rejectionMessage(taken) },
        }
      }
      throw error
    }
  }
}
