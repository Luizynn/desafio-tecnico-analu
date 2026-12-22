/**
 * Geometria do gesto de arrastar (história 06; CA-264; D-64, D-67).
 *
 * Contrato a implementar em `@/lib/drag-gesture`:
 *
 *   MOUSE_DRAG_THRESHOLD_PX = 5
 *   TOUCH_SLOP_PX = 8
 *   interface Point { x: number; y: number }           // clientX, clientY
 *   interface DayRect {
 *     day: DayKey
 *     rect: { left; top; right; bottom }               // um DOMRect serve
 *   }
 *   startsMouseDrag(origin: Point, current: Point): boolean
 *     distância em linha reta >= 5 px (mouse e caneta começam o arraste).
 *   cancelsTouchHold(origin: Point, current: Point): boolean
 *     distância em linha reta >= 8 px (o toque vira rolagem).
 *   dayAtPoint(point: Point, days: readonly DayRect[]): DayKey | null
 *     o dia cujo retângulo contém o ponto (esquerda e topo inclusivos, direita
 *     e base exclusivas), ou `null`.
 */
import { describe, expect, it } from 'vitest'
import {
  cancelsTouchHold,
  dayAtPoint,
  startsMouseDrag,
} from '@/lib/drag-gesture'

const ORIGIN = { x: 100, y: 100 }

describe('limiar do mouse: 5 px (CA-264)', () => {
  it.each([
    [0, 0, false],
    [4, 0, false],
    [3, 3, false], // 4,24 px
    [5, 0, true],
    [0, -5, true],
    [-3, 4, true], // 5 px na diagonal
    [40, 0, true],
  ])('deslocamento (%i, %i): %s', (dx, dy, expected) => {
    expect(startsMouseDrag(ORIGIN, { x: 100 + dx, y: 100 + dy })).toBe(expected)
  })
})

describe('tolerância do toque: 8 px antes de segurar (D-64, item 3)', () => {
  it.each([
    [0, 0, false],
    [7, 0, false],
    [5, 5, false], // 7,07 px
    [8, 0, true],
    [0, -8, true],
    [6, 6, true], // 8,49 px
  ])('deslocamento (%i, %i): %s', (dx, dy, expected) => {
    expect(cancelsTouchHold(ORIGIN, { x: 100 + dx, y: 100 + dy })).toBe(
      expected,
    )
  })
})

describe('dia sob o ponteiro (D-67, item 4)', () => {
  const days = [
    { day: '2026-12-18', rect: { left: 0, top: 10, right: 100, bottom: 80 } },
    { day: '2026-12-19', rect: { left: 110, top: 10, right: 210, bottom: 80 } },
  ]

  it.each([
    ['dentro do primeiro', 50, 40, '2026-12-18'],
    ['dentro do segundo', 200, 70, '2026-12-19'],
    ['no canto de cima à esquerda', 110, 10, '2026-12-19'],
    ['no vão entre os dias', 105, 40, null],
    ['acima da faixa', 50, 5, null],
    ['abaixo da faixa', 50, 200, null],
    ['na borda direita, exclusiva', 210, 40, null],
  ])('ponto %s', (_name, x, y, expected) => {
    expect(dayAtPoint({ x, y }, days)).toBe(expected)
  })

  it('sem retângulos não há dia', () => {
    expect(dayAtPoint({ x: 0, y: 0 }, [])).toBeNull()
  })
})
