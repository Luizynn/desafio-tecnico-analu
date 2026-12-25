// Desfazer um cancelamento (API-D-28). O contrato está no topo de
// test/application/undo-cancellation.test.ts. Assinatura sem regra (I5-T1).

import type { Appointment, Repositories } from './ports/repositories'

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

export function createUndoCancellation(_dependencies: {
  repositories: Repositories
}): UndoCancellation {
  return async () => {
    throw new Error('Não implementado (I5-T2).')
  }
}
