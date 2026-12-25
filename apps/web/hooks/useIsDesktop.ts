import { useSyncExternalStore } from 'react'

/**
 * O mesmo corte do layout de celular no CSS (`--breakpoint-desktop`, 47.5rem
 * em `app/globals.css`). Em px porque `rem` na media query vale 16 px, e não
 * os 14 px da raiz: os dois dão 760 px.
 */
const DESKTOP_QUERY = '(min-width: 760px)'

/** A consulta da janela, ou `null` sem `matchMedia` (jsdom, servidor). */
function desktopQuery(): MediaQueryList | null {
  const hasMatchMedia =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  return hasMatchMedia ? window.matchMedia(DESKTOP_QUERY) : null
}

function subscribe(onChange: () => void): () => void {
  const query = desktopQuery()
  if (!query) return () => {}
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/** Sem `matchMedia`, vale desktop: a tela desenha os 7 dias (D-76). */
const getSnapshot = () => desktopQuery()?.matches ?? true
const getServerSnapshot = () => true

/**
 * A tela está no layout de desktop (760 px ou mais)? Decide se a grade de
 * horários desenha 7 dias ou 1 (D-76): a tela escolhe o que desenha, em vez
 * de desenhar os dois e esconder um por CSS, para não duplicar blocos (e
 * botões de menu) no DOM. Acompanha a janela quando ela muda de largura.
 */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
