/**
 * Geometria do gesto de arrastar (D-64, D-67): quando um movimento vira
 * arraste e qual dia da faixa está sob o ponteiro. Funções puras; quem lê os
 * eventos e o DOM é `hooks/useAppointmentDrag.ts`.
 */
import type { DayKey } from './week'

/** Mouse e caneta: a partir desta distância do ponto inicial, é arraste (D-64, item 2). */
export const MOUSE_DRAG_THRESHOLD_PX = 5
/** Toque: mexer esta distância antes de segurar é rolagem, não arraste (D-64, item 3). */
export const TOUCH_SLOP_PX = 8

export interface Point {
  readonly x: number
  readonly y: number
}

export interface DayRect {
  readonly day: DayKey
  /** Um `DOMRect` serve. */
  readonly rect: {
    readonly left: number
    readonly top: number
    readonly right: number
    readonly bottom: number
  }
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

/** O mouse (ou a caneta) com o botão apertado já se afastou o bastante para arrastar? */
export function startsMouseDrag(origin: Point, current: Point): boolean {
  return distance(origin, current) >= MOUSE_DRAG_THRESHOLD_PX
}

/** O dedo se mexeu antes de completar o segurar, então é rolagem? */
export function cancelsTouchHold(origin: Point, current: Point): boolean {
  return distance(origin, current) >= TOUCH_SLOP_PX
}

/**
 * O dia cujo retângulo contém o ponto, ou `null`. Esquerda e topo são
 * inclusivos e direita e base exclusivas, para um ponto na divisa entre dois
 * dias vizinhos cair em um só.
 */
export function dayAtPoint(
  point: Point,
  days: readonly DayRect[],
): DayKey | null {
  const hit = days.find(
    ({ rect }) =>
      point.x >= rect.left &&
      point.x < rect.right &&
      point.y >= rect.top &&
      point.y < rect.bottom,
  )
  return hit?.day ?? null
}

/** Distância mínima entre o fantasma e as bordas da janela (spec, "Fantasma"). */
const GHOST_MARGIN_PX = 8

export interface GhostPositionInput {
  /** Onde está o ponteiro. */
  readonly point: Point
  /** Largura e altura do fantasma. */
  readonly size: { readonly width: number; readonly height: number }
  /** Área visível da janela (`documentElement.clientWidth` e `clientHeight`). */
  readonly viewport: { readonly width: number; readonly height: number }
  readonly pointerType: string
}

/**
 * `left` e `top` do fantasma (D-65, item 1; `docs/design/arrastar.md`): no
 * mouse e na caneta, acima e à direita do ponteiro, para não cobrir o
 * "Soltar aqui"; no toque, centrado acima do dedo. Depois, preso na janela
 * com 8 px de margem, para nunca alargar a página.
 */
export function ghostPosition({
  point,
  size,
  viewport,
  pointerType,
}: GhostPositionInput): Point {
  const touch = pointerType === 'touch'
  const left = touch ? point.x - size.width / 2 : point.x + 12
  const top = touch ? point.y - size.height - 48 : point.y - size.height - 8
  return {
    x: clamp(left, viewport.width - size.width - GHOST_MARGIN_PX),
    y: clamp(top, viewport.height - size.height - GHOST_MARGIN_PX),
  }
}

/** Entre a margem e `max`; numa janela menor que o fantasma, vale a margem. */
function clamp(value: number, max: number): number {
  return Math.max(GHOST_MARGIN_PX, Math.min(value, max))
}
