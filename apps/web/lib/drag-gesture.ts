/**
 * Funções puras do gesto de arrastar (D-64, D-67). Esqueleto criado com os
 * testes (A-T2); a regra é da A-T3. Contrato em `__tests__/drag-gesture.test.ts`.
 */
import type { DayKey } from './week'

export const MOUSE_DRAG_THRESHOLD_PX = 5
export const TOUCH_SLOP_PX = 8

export interface Point {
  readonly x: number
  readonly y: number
}

export interface DayRect {
  readonly day: DayKey
  readonly rect: {
    readonly left: number
    readonly top: number
    readonly right: number
    readonly bottom: number
  }
}

export function startsMouseDrag(_origin: Point, _current: Point): boolean {
  throw new Error('não implementado')
}

export function cancelsTouchHold(_origin: Point, _current: Point): boolean {
  throw new Error('não implementado')
}

export function dayAtPoint(
  _point: Point,
  _days: readonly DayRect[],
): DayKey | null {
  throw new Error('não implementado')
}
