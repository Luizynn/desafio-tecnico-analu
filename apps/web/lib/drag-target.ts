/**
 * Regra do alvo do arraste (D-61, D-63, D-65). Esqueleto criado com os testes
 * (A-T2); a regra é da A-T3. O contrato está em `__tests__/drag-target.test.ts`.
 */
import type { Instant } from './clinic-time'
import type { RescheduleError } from './reschedule'
import type { Appointment } from './types'
import type { DayKey } from './week'

export interface DragInput {
  readonly appointment: Appointment
  readonly professionalName: string
  readonly now: Instant
  readonly others: readonly Appointment[]
}

export interface DropTarget {
  readonly values: { readonly date: DayKey; readonly time: string }
  readonly start: Date
  readonly error: RescheduleError | null
}

export type DragDayState =
  | { readonly kind: 'origin' }
  | { readonly kind: 'valid' }
  | { readonly kind: 'invalid'; readonly error: RescheduleError }

export function canDrag(
  _appointment: Appointment,
  _now: Instant,
  _pending: boolean,
): boolean {
  throw new Error('não implementado')
}

export function dropTarget(_input: DragInput & { day: DayKey }): DropTarget {
  throw new Error('não implementado')
}

export function dragDayStates(
  _input: DragInput & { days: readonly DayKey[] },
): Readonly<Record<DayKey, DragDayState>> {
  throw new Error('não implementado')
}
