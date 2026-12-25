// Mudar o status de uma consulta (API-D-25). O contrato está no topo de
// test/application/change-status.test.ts.

import { statusChangeRefusal, type TargetStatus } from '../domain/transitions'
import type { Clock } from './ports/clock'
import type { Appointment, Repositories } from './ports/repositories'
import { requireAppointmentSchedule } from './professional-schedule'

/**
 * Quantas vezes a regra é conferida e a gravação tentada. Cada tentativa que
 * falha é outra mudança que entrou entre a leitura e a gravação; depois de
 * tantas seguidas o erro sobe, em vez de repetir sem fim.
 */
const MAX_ATTEMPTS = 3

export interface ChangeStatusInput {
  appointmentId: string
  status: TargetStatus
}

export type ChangeStatusResult =
  | { ok: true; appointment: Appointment; timeZone: string }
  | {
      ok: false
      error:
        | { code: 'APPOINTMENT_NOT_FOUND' }
        | { code: 'TRANSITION_NOT_ALLOWED'; message: string }
    }

export type ChangeStatus = (
  input: ChangeStatusInput,
) => Promise<ChangeStatusResult>

export function createChangeStatus({
  repositories,
  clock,
}: {
  repositories: Repositories
  clock: Clock
}): ChangeStatus {
  return async ({ appointmentId, status: to }) => {
    // Lido uma vez: as tentativas conferem a regra com o mesmo instante.
    const now = clock.now()

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const current = await repositories.appointments.findById(appointmentId)
      if (!current)
        return { ok: false, error: { code: 'APPOINTMENT_NOT_FOUND' } }

      const refusal = statusChangeRefusal(current, to, now)
      if (refusal)
        return {
          ok: false,
          error: { code: 'TRANSITION_NOT_ALLOWED', message: refusal },
        }

      // Só grava se o status e o início ainda são os que a regra conferiu
      // (API-D-25, item 6): realizar e faltou dependem de a consulta já ter
      // começado, e uma remarcação no meio muda isso. Com `null`, outra
      // mudança entrou no meio: a volta seguinte relê e confere a regra de
      // novo, que recusa com o motivo certo ou, se ainda permitir, grava a
      // partir do status e do início novos.
      const updated = await repositories.appointments.updateStatus(current.id, {
        from: current.status,
        to,
        start: current.start,
      })
      if (updated) {
        const { clinic } = await requireAppointmentSchedule(
          repositories,
          updated,
        )
        return { ok: true, appointment: updated, timeZone: clinic.timeZone }
      }
    }

    throw new Error(
      `O status da consulta "${appointmentId}" mudou ${MAX_ATTEMPTS} vezes durante a gravação.`,
    )
  }
}
