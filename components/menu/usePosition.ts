'use client'

/**
 * Posição do menu na tela (issue #18; spec `docs/design/menu-acoes.md`,
 * "Bordas da tela"). O menu fica num portal em <body> com `position: fixed`,
 * então não é cortado pelo card nem pela faixa rolável; esta parte garante que
 * ele também não saia da janela.
 *
 * A conta é uma função pura (`computeMenuPosition`), testada sem navegador. O
 * hook só mede o botão e o painel e aplica o resultado.
 */
import { useLayoutEffect, type RefObject } from 'react'

/** Distância entre o botão e o menu. */
export const MENU_GAP_PX = 4
/** Distância mínima do menu até qualquer borda da janela. */
export const MENU_MARGIN_PX = 8

export interface TriggerRect {
  readonly top: number
  readonly bottom: number
  readonly left: number
  readonly right: number
}

export interface Size {
  readonly width: number
  readonly height: number
}

export interface MenuPosition {
  readonly top: number
  readonly left: number
  /** Abaixo ou acima do botão. */
  readonly placement: 'bottom' | 'top'
  /** `start`: borda esquerda com a do botão; `end`: borda direita com a do botão. */
  readonly align: 'start' | 'end'
}

export function computeMenuPosition({
  trigger,
  menu,
  viewport,
  margin,
}: {
  trigger: TriggerRect
  menu: Size
  viewport: Size
  margin: number
}): MenuPosition {
  // Vertical: embaixo por padrão; em cima só quando não cabe embaixo e cabe em
  // cima (logo há mais espaço em cima). Sem espaço nos dois lados, o painel
  // fica na margem de cima e rola por dentro (max-height no CSS).
  const below = trigger.bottom + MENU_GAP_PX
  const above = trigger.top - MENU_GAP_PX - menu.height
  const fitsBelow = below + menu.height <= viewport.height - margin
  const fitsAbove = above >= margin

  let top: number
  let placement: MenuPosition['placement']
  if (fitsBelow) {
    top = below
    placement = 'bottom'
  } else if (fitsAbove) {
    top = above
    placement = 'top'
  } else {
    top = margin
    placement = 'bottom'
  }

  // Horizontal: alinhado à esquerda do botão; se passar da borda direita, vira
  // para a esquerda (direita com direita). Depois, prende dentro da janela,
  // com a borda esquerda tendo a palavra final quando nem assim cabe.
  const fitsStart = trigger.left + menu.width <= viewport.width - margin
  const align: MenuPosition['align'] = fitsStart ? 'start' : 'end'
  const preferredLeft = fitsStart ? trigger.left : trigger.right - menu.width
  const left = Math.max(
    margin,
    Math.min(preferredLeft, viewport.width - margin - menu.width),
  )

  return { top, left, placement, align }
}

/**
 * Mede o botão e o painel antes de pintar (`useLayoutEffect`) e escreve
 * `top`/`left` direto no estilo do painel. O painel nasce com `invisible` e só
 * aparece depois de posicionado, para não piscar no canto da tela.
 *
 * Escrever no estilo, e não em estado do React, evita uma segunda renderização
 * e garante que o painel já está visível quando o foco entra no primeiro item
 * (o navegador não foca elementos com `visibility: hidden`).
 *
 * - Redimensionar a janela: recalcula a posição.
 * - Rolagem que tira o botão do lugar (a página ou uma área que contém o
 *   botão): chama `onScroll`, que fecha o menu, senão ele ficaria solto.
 *   Rolagens que não mexem no botão (a faixa de dias, que rola na horizontal
 *   no celular, ou o próprio menu) são ignoradas.
 */
export function useMenuPosition({
  isOpen,
  triggerRef,
  menuRef,
  onScroll,
}: {
  isOpen: boolean
  triggerRef: RefObject<HTMLElement | null>
  menuRef: RefObject<HTMLElement | null>
  onScroll: () => void
}) {
  useLayoutEffect(() => {
    const trigger = triggerRef.current
    const panel = menuRef.current
    if (!isOpen || !trigger || !panel) return

    // Onde o botão estava na última vez que o menu foi posicionado.
    let placedFrom = trigger.getBoundingClientRect()

    function place() {
      if (!trigger || !panel) return
      placedFrom = trigger.getBoundingClientRect()
      const { top, left } = computeMenuPosition({
        trigger: placedFrom,
        menu: { width: panel.offsetWidth, height: panel.offsetHeight },
        // clientWidth/Height descontam a barra de rolagem, diferente de innerWidth.
        viewport: {
          width: document.documentElement.clientWidth,
          height: document.documentElement.clientHeight,
        },
        margin: MENU_MARGIN_PX,
      })
      panel.style.top = `${top}px`
      panel.style.left = `${left}px`
      panel.style.visibility = 'visible'
    }

    function handleScroll() {
      if (!trigger) return
      const now = trigger.getBoundingClientRect()
      const moved =
        Math.abs(now.top - placedFrom.top) > 0.5 ||
        Math.abs(now.left - placedFrom.left) > 0.5
      if (moved) onScroll()
    }

    place()
    window.addEventListener('resize', place)
    // Captura: o evento de rolagem não sobe, e a área rolada pode ser qualquer uma.
    document.addEventListener('scroll', handleScroll, {
      capture: true,
      passive: true,
    })
    return () => {
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', handleScroll, { capture: true })
    }
  }, [isOpen, triggerRef, menuRef, onScroll])
}
