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
 *
 * Rolagem automática (A-T7; CA-280; D-64, item 7):
 *
 *   AUTO_SCROLL_EDGE_PX = 48
 *   autoScrollDirection({ point, viewportHeight, strip }):
 *     { page: -1 | 0 | 1; strip: -1 | 0 | 1 }
 *     `page`: -1 a até 48 px do topo da janela, 1 a até 48 px da base.
 *     `strip` (retângulo da faixa): só com o ponteiro sobre ela; -1 a até
 *     48 px da borda esquerda dela, 1 a até 48 px da direita.
 */
import { describe, expect, it } from 'vitest'
import {
  AUTO_SCROLL_EDGE_PX,
  autoScrollDirection,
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

describe('rolagem automática: 48 px das bordas (CA-280)', () => {
  const strip = { left: 10, top: 200, right: 370, bottom: 280 }
  const at = (x: number, y: number) =>
    autoScrollDirection({ point: { x, y }, viewportHeight: 560, strip })

  it('a faixa de borda tem 48 px', () => {
    expect(AUTO_SCROLL_EDGE_PX).toBe(48)
  })

  it.each([
    [0, -1],
    [48, -1],
    [49, 0],
    [300, 0],
    [511, 0],
    [512, 1],
    [560, 1],
  ])('com o ponteiro em y = %i, a página anda %i', (y, expected) => {
    expect(at(180, y).page).toBe(expected)
  })

  it.each([
    [10, -1],
    [58, -1],
    [59, 0],
    [321, 0],
    [322, 1],
    [369, 1],
  ])('sobre a faixa em x = %i, a faixa anda %i', (x, expected) => {
    expect(at(x, 240).strip).toBe(expected)
  })

  it.each([
    ['acima', 150],
    ['abaixo', 320],
  ])('%s da faixa, ela não anda', (_name, y) => {
    expect(at(360, y).strip).toBe(0)
  })
})
