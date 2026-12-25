// Remarcar uma consulta (API-D-27). O contrato está no topo de
// test/application/reschedule-appointment.test.ts.

import type { RejectionCode } from '../domain/rejection'
import { rescheduleRefusal } from '../domain/transitions'
import { AppointmentConflictError } from './errors'
import type { Clock } from './ports/clock'
import type { Appointment, Repositories } from './ports/repositories'
import { requireAppointmentSchedule } from './professional-schedule'
import {
  appointmentInterval,
  checkRequestedInterval,
  rejectionError,
  slotTakenError,
} from './slot-check'

/**
 * Quantas vezes as conferências rodam quando a consulta muda entre a leitura
 * e a gravação e, relida, ainda pode ser remarcada. Depois disso o erro sobe,
 * em vez de repetir sem fim.
 */
const MAX_ATTEMPTS = 3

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

export function createRescheduleAppointment({
  repositories,
  clock,
}: {
  repositories: Repositories
  clock: Clock
}): RescheduleAppointment {
  return async ({ appointmentId, start }) => {
    // Lido uma vez: as tentativas conferem as regras com o mesmo instante.
    const now = clock.now()

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      // Ordem da API-D-27, item 2: existe, status, início diferente e, por
      // último, as regras de horário livre do POST.
      const current = await repositories.appointments.findById(appointmentId)
      if (!current)
        return { ok: false, error: { code: 'APPOINTMENT_NOT_FOUND' } }

      const refusal = rescheduleRefusal(current, start)
      if (refusal) return { ok: false, error: refusal }

      const schedule = await requireAppointmentSchedule(repositories, current)
      // A duração é a gravada na consulta, não a atual do profissional nem a
      // do serviço: remarcar não muda o tamanho da consulta.
      const interval = appointmentInterval(start, current.durationMinutes)
      // Sem encaixe (API-D-27, item 4): o primeiro motivo recusa.
      const [rejection] = await checkRequestedInterval(
        repositories,
        schedule,
        interval,
        {
          now,
          durationMinutes: current.durationMinutes,
          ignoredAppointmentId: current.id,
        },
      )
      if (rejection) return { ok: false, error: rejectionError(rejection) }

      try {
        // Condicionada ao início lido (API-D-27, item 5): as conferências
        // acima valem para a consulta como ela estava.
        const moved = await repositories.appointments.reschedule(current.id, {
          ...interval,
          fromStart: current.start,
        })
        if (moved)
          return {
            ok: true,
            appointment: moved,
            timeZone: schedule.clinic.timeZone,
          }
        // `null`: a consulta foi cancelada, realizada ou remarcada depois da
        // leitura. A volta seguinte relê e confere de novo: recusa com o
        // motivo certo (`SAME_START`, se já foi para este horário) ou, se
        // ainda puder, grava a partir do início novo.
      } catch (error) {
        // Outra consulta ocupou o horário depois da conferência, e a
        // constraint do banco recusou a remarcação (API-D-27, item 5).
        if (error instanceof AppointmentConflictError)
          return { ok: false, error: slotTakenError() }
        throw error
      }
    }

    throw new Error(
      `A consulta "${appointmentId}" mudou ${MAX_ATTEMPTS} vezes durante a remarcação.`,
    )
  }
}
