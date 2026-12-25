// Desfazer um cancelamento (API-D-28). O contrato está no topo de
// test/application/undo-cancellation.test.ts.

import { UNDO_CANCELLATION_REFUSAL } from '../domain/transitions'
import { AppointmentConflictError } from './errors'
import type { Appointment, Repositories } from './ports/repositories'
import { requireAppointmentSchedule } from './professional-schedule'
import { slotTakenError } from './slot-check'

export interface UndoCancellationInput {
  appointmentId: string
}

export type UndoCancellationResult =
  | { ok: true; appointment: Appointment; timeZone: string }
  | {
      ok: false
      error:
        | { code: 'APPOINTMENT_NOT_FOUND' }
        | { code: 'UNDO_NOT_ALLOWED' | 'SLOT_TAKEN'; message: string }
    }

export type UndoCancellation = (
  input: UndoCancellationInput,
) => Promise<UndoCancellationResult>

/**
 * Sem relógio: desfazer não confere data nem regra de horário (API-D-28, item
 * 4). A consulta volta mesmo no passado, num bloqueio ou fora do expediente;
 * o único que protege o horário é a exclusion constraint.
 */
export function createUndoCancellation({
  repositories,
}: {
  repositories: Repositories
}): UndoCancellation {
  return async ({ appointmentId }) => {
    // Sem ler antes: o repositório só muda a consulta se ela ainda estiver
    // cancelada com o status anterior guardado. Ler e depois gravar abriria
    // uma corrida entre dois desfazer simultâneos.
    let restored: Appointment | null
    try {
      restored = await repositories.appointments.undoCancellation(appointmentId)
    } catch (error) {
      // Outra consulta ocupou o horário depois do cancelamento, e a constraint
      // recusou a volta. Nada mudou: a consulta segue cancelada, com o motivo
      // e o status guardado, e pode voltar quando o horário liberar.
      if (error instanceof AppointmentConflictError)
        return { ok: false, error: slotTakenError() }
      throw error
    }

    if (!restored) {
      // `null` junta "não existe" e "não se desfaz"; só a leitura separa os
      // dois. A leitura vem depois da gravação, então não abre corrida.
      const current = await repositories.appointments.findById(appointmentId)
      if (!current)
        return { ok: false, error: { code: 'APPOINTMENT_NOT_FOUND' } }
      return {
        ok: false,
        error: { code: 'UNDO_NOT_ALLOWED', message: UNDO_CANCELLATION_REFUSAL },
      }
    }

    const { clinic } = await requireAppointmentSchedule(repositories, restored)
    return { ok: true, appointment: restored, timeZone: clinic.timeZone }
  }
}
