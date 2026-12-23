/**
 * Geometria do gesto de arrastar (D-64, D-67): quando um movimento vira
 * arraste, qual dia da faixa está sob o ponteiro, onde fica o fantasma e para
 * onde a rolagem automática anda. Funções puras; quem lê os eventos e o DOM é
 * `hooks/useAppointmentDrag.ts`.
 */
import type { DayKey } from './week'

/** Mouse e caneta: a partir desta distância do ponto inicial, é arraste (D-64, item 2). */
export const MOUSE_DRAG_THRESHOLD_PX = 5
/** Toque: mexer esta distância antes de segurar é rolagem, não arraste (D-64, item 3). */
export const TOUCH_SLOP_PX = 8
/** Toque: tempo segurando parado para o arraste começar (D-64, item 3). */
export const TOUCH_HOLD_MS = 400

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

/** Distância das bordas em que a rolagem automática liga (D-64, item 7). */
export const AUTO_SCROLL_EDGE_PX = 48

/** Para onde rolar: -1 para cima (ou esquerda), 1 para baixo (ou direita), 0 parado. */
export type ScrollStep = -1 | 0 | 1

export interface AutoScrollInput {
  /** Onde está o ponteiro. */
  readonly point: Point
  /** Altura visível da janela. */
  readonly viewportHeight: number
  /** Retângulo da faixa dos dias, ou `null` se ela não está na tela. */
  readonly strip: DayRect['rect'] | null
}

/**
 * Quanto da faixa pode ficar cortado pela borda da janela e ela ainda contar
 * como inteira à vista: o layout tem posições fracionárias, e
 * `scrollIntoView` costuma deixar meio pixel para fora.
 */
const STRIP_CUT_TOLERANCE_PX = 1

/**
 * Rolagem automática durante o arraste (D-64, item 7; CA-280). A página anda
 * com o ponteiro a até 48 px (inclusive) da borda de cima ou de baixo da
 * janela. A faixa anda na horizontal só com o ponteiro sobre ela (mesma regra
 * de `dayAtPoint`: esquerda e topo inclusivos), a até 48 px da borda esquerda
 * ou direita dela. A direita é exclusiva, então a borda direita da faixa é o
 * último pixel antes de `right`.
 *
 * Com o ponteiro sobre a faixa, a página só rola enquanto a faixa estiver
 * cortada pela borda daquele lado. No celular a faixa costuma ficar colada no
 * alto da janela, com metade dos dias dentro dos 48 px: sem essa exceção, a
 * página rolaria para cima e tiraria os dias de baixo do dedo, justo quando
 * ele chegou ao alvo.
 */
export function autoScrollDirection({
  point,
  viewportHeight,
  strip,
}: AutoScrollInput): { page: ScrollStep; strip: ScrollStep } {
  let page: ScrollStep = 0
  if (point.y <= AUTO_SCROLL_EDGE_PX) page = -1
  else if (point.y >= viewportHeight - AUTO_SCROLL_EDGE_PX) page = 1

  let horizontal: ScrollStep = 0
  const overStrip =
    strip !== null &&
    point.x >= strip.left &&
    point.x < strip.right &&
    point.y >= strip.top &&
    point.y < strip.bottom
  if (overStrip) {
    if (point.x <= strip.left + AUTO_SCROLL_EDGE_PX) horizontal = -1
    else if (point.x >= strip.right - AUTO_SCROLL_EDGE_PX) horizontal = 1

    const cutAtTop = strip.top < -STRIP_CUT_TOLERANCE_PX
    const cutAtBottom = strip.bottom > viewportHeight + STRIP_CUT_TOLERANCE_PX
    if ((page === -1 && !cutAtTop) || (page === 1 && !cutAtBottom)) page = 0
  }
  return { page, strip: horizontal }
}
