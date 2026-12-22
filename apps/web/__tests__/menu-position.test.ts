/**
 * Contrato de `computeMenuPosition` em `@/components/menu/usePosition` (issue #18;
 * docs/design/menu-acoes.md, "Bordas da tela").
 *
 * computeMenuPosition({ trigger, menu, viewport, margin }) -> { top, left, placement, align }
 *   trigger:  { top, bottom, left, right } do botão (coordenadas da janela)
 *   menu:     { width, height } medidos do painel
 *   viewport: { width, height } da janela
 *   margin:   distância mínima até qualquer borda (o app usa 8)
 *
 * - Distância fixa de 4px entre botão e menu.
 * - placement 'bottom' (padrão): top = trigger.bottom + 4.
 * - placement 'top': quando não cabe embaixo e há mais espaço em cima:
 *   top = trigger.top - 4 - menu.height.
 * - align 'start' (padrão): left = trigger.left. align 'end' quando não cabe à
 *   direita: borda direita do menu na do botão (left = trigger.right - menu.width).
 *   Se ainda assim ficaria fora, left = margin.
 * - Sem espaço em cima nem embaixo: top = margin (o painel rola por dentro).
 */
import { describe, expect, it } from 'vitest'
import { computeMenuPosition } from '@/components/menu/usePosition'

const VIEWPORT = { width: 1280, height: 720 }
const MENU = { width: 240, height: 200 }

function trigger(left: number, top: number, size = 32) {
  return { left, top, right: left + size, bottom: top + size }
}

describe('computeMenuPosition', () => {
  it('abre embaixo e alinhado à esquerda do botão por padrão', () => {
    expect(
      computeMenuPosition({
        trigger: trigger(200, 100),
        menu: MENU,
        viewport: VIEWPORT,
        margin: 8,
      }),
    ).toEqual({ top: 136, left: 200, placement: 'bottom', align: 'start' })
  })

  it('abre para cima quando não cabe embaixo (perto do fundo)', () => {
    expect(
      computeMenuPosition({
        trigger: trigger(200, 668),
        menu: MENU,
        viewport: VIEWPORT,
        margin: 8,
      }),
    ).toEqual({
      top: 668 - 4 - 200,
      left: 200,
      placement: 'top',
      align: 'start',
    })
  })

  it('abre embaixo quando cabe exatamente até a margem', () => {
    // bottom 508 + 4 + 200 = 712 = 720 - 8
    const result = computeMenuPosition({
      trigger: trigger(200, 476),
      menu: MENU,
      viewport: VIEWPORT,
      margin: 8,
    })
    expect(result.placement).toBe('bottom')
  })

  it('vira para a esquerda na borda direita', () => {
    expect(
      computeMenuPosition({
        trigger: trigger(1240, 100),
        menu: MENU,
        viewport: VIEWPORT,
        margin: 8,
      }),
    ).toEqual({ top: 136, left: 1272 - 240, placement: 'bottom', align: 'end' })
  })

  it('no celular o menu fica dentro da janela na horizontal', () => {
    const viewport = { width: 375, height: 667 }
    const result = computeMenuPosition({
      trigger: trigger(331, 200, 44),
      menu: { width: 280, height: 180 },
      viewport,
      margin: 8,
    })
    expect(result.align).toBe('end')
    expect(result.left).toBeGreaterThanOrEqual(8)
    expect(result.left + 280).toBeLessThanOrEqual(375 - 8)
  })

  it('usa a margem como mínimo quando nem virar cabe', () => {
    const result = computeMenuPosition({
      trigger: trigger(60, 100),
      menu: { width: 280, height: 100 },
      viewport: { width: 300, height: 720 },
      margin: 8,
    })
    expect(result.left).toBe(8)
  })

  it('respeita a margem recebida ao decidir entre cima e baixo', () => {
    // bottom 502 + 4 + 200 = 706: cabe com margem 8, não com 16.
    const base = { trigger: trigger(200, 470), menu: MENU, viewport: VIEWPORT }
    expect(computeMenuPosition({ ...base, margin: 8 }).placement).toBe('bottom')
    expect(computeMenuPosition({ ...base, margin: 16 }).placement).toBe('top')
  })

  it('sem espaço em cima nem embaixo, fica na margem de cima', () => {
    const result = computeMenuPosition({
      trigger: trigger(200, 130),
      menu: { width: 240, height: 400 },
      viewport: { width: 1280, height: 300 },
      margin: 8,
    })
    expect(result.top).toBe(8)
  })

  it('nunca devolve posição fora da janela com o menu cabendo', () => {
    for (const top of [0, 100, 300, 500, 650, 688]) {
      for (const left of [8, 400, 1000, 1248]) {
        const r = computeMenuPosition({
          trigger: trigger(left, top),
          menu: MENU,
          viewport: VIEWPORT,
          margin: 8,
        })
        expect(r.top).toBeGreaterThanOrEqual(8)
        expect(r.top + MENU.height).toBeLessThanOrEqual(720 - 8)
        expect(r.left).toBeGreaterThanOrEqual(8)
        expect(r.left + MENU.width).toBeLessThanOrEqual(1280 - 8)
      }
    }
  })
})
