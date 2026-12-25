// Mudar o status de uma consulta (API-D-25). O contrato está no topo de
// test/application/change-status.test.ts.

import type { TargetStatus } from '../domain/transitions'
import type { Clock } from './ports/clock'
import type { Appointment, Repositories } from './ports/repositories'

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

export function createChangeStatus(_dependencies: {
  repositories: Repositories
  clock: Clock
}): ChangeStatus {
  return async () => {
    throw new Error('não implementado')
  }
}
