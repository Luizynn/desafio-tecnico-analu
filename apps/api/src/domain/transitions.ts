// Mudanças de status da consulta (API-D-25). O contrato está no topo de
// test/domain/transitions.test.ts.

import type { AppointmentStatus } from './availability'

export type TargetStatus = 'confirmed' | 'completed' | 'no_show'

/** O texto da recusa, ou `null` se a mudança é permitida. */
export function statusChangeRefusal(
  _appointment: { status: AppointmentStatus; start: Date },
  _to: TargetStatus,
  _now: Date,
): string | null {
  throw new Error('não implementado')
}
