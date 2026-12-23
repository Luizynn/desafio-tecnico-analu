'use client'

/**
 * Atalhos de teclado da agenda (D-37 a D-39). Um único ouvinte de `keydown`
 * no documento: resolve o contexto a partir do DOM (onde está o foco, se há
 * menu ou diálogo aberto) e pergunta à função pura `shortcutFor` se a tecla
 * é atalho. Só quando é, chama `preventDefault` e avisa a tela.
 *
 * O ouvinte fica na fase de bolha: os componentes (menu, diálogos) tratam a
 * tecla antes e, se chamarem `preventDefault`, o atalho não vale (D-38, item 6).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import {
  readShortcutsEnabled,
  shortcutFor,
  writeShortcutsEnabled,
  type Shortcut,
} from '@/lib/keyboard-shortcuts'

/** Campos de texto e de escolha: as teclas são deles (D-38, item 1). */
const EDITABLE_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="spinbutton"]',
  '[role="slider"]',
].join(', ')

/** Menu ⋯ aberto, esteja o foco onde estiver (D-38, item 2). */
const OPEN_MENU_SELECTOR = '[aria-haspopup="menu"][aria-expanded="true"]'

/** Qualquer `<dialog>` aberto, inclusive a própria ajuda (D-38, item 3). */
const OPEN_DIALOG_SELECTOR = 'dialog[open]'

interface UseKeyboardShortcutsOptions {
  /** `false`: nenhum atalho vale (D-39). */
  readonly enabled: boolean
  /** Faixa de dias: nela ← e → não trocam de semana (D-38, item 5). */
  readonly dayStripRef: RefObject<HTMLElement | null>
  /** Grade do mês: nela ← e → andam entre os dias (D-52, item 4). */
  readonly monthGridRef?: RefObject<HTMLElement | null>
  /** Visão do mês na tela: / não vale, porque não há busca (D-52, item 3). */
  readonly monthView?: boolean
  /** Uma consulta sendo arrastada: nenhum atalho vale (D-64, item 6). */
  readonly dragging?: boolean
  readonly onShortcut: (shortcut: Shortcut) => void
}

export function useKeyboardShortcuts({
  enabled,
  dayStripRef,
  monthGridRef,
  monthView = false,
  dragging = false,
  onShortcut,
}: UseKeyboardShortcutsOptions): void {
  // O ouvinte é registrado uma vez; a função de agora (com os params de agora)
  // fica numa ref, para não registrar de novo a cada renderização.
  const latestOnShortcut = useRef(onShortcut)
  useEffect(() => {
    latestOnShortcut.current = onShortcut
  })

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target instanceof Element ? event.target : null
      const shortcut = shortcutFor(event, {
        editableTarget: target?.closest(EDITABLE_SELECTOR) != null,
        menuOpen: document.querySelector(OPEN_MENU_SELECTOR) !== null,
        dialogOpen: document.querySelector(OPEN_DIALOG_SELECTOR) !== null,
        inDayStrip:
          target !== null && (dayStripRef.current?.contains(target) ?? false),
        inMonthGrid:
          target !== null && (monthGridRef?.current?.contains(target) ?? false),
        monthView,
        dragging,
        disabled: !enabled,
      })
      if (!shortcut) return
      // A seta não rola, a barra não é escrita, a Busca rápida do Firefox não abre.
      event.preventDefault()
      latestOnShortcut.current(shortcut)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [enabled, dayStripRef, monthGridRef, monthView, dragging])
}

// A preferência não acompanha outras abas (D-39, consequências): nada a assinar.
const subscribeToNothing = () => () => {}
// No servidor (e na hidratação) os atalhos começam ligados, o padrão da D-39.
const enabledOnServer = () => true

/**
 * Ligar ou desligar os atalhos, lembrado no navegador (D-39). O
 * `localStorage` só é lido no cliente (`useSyncExternalStore` usa o valor do
 * servidor na hidratação). A escolha feita na tela fica também na memória:
 * se o armazenamento der erro, ela vale até recarregar.
 */
export function useShortcutsPreference(): readonly [
  enabled: boolean,
  setEnabled: (enabled: boolean) => void,
] {
  const stored = useSyncExternalStore(
    subscribeToNothing,
    readShortcutsEnabled,
    enabledOnServer,
  )
  const [chosen, setChosen] = useState<boolean | null>(null)

  function setEnabled(next: boolean) {
    setChosen(next)
    writeShortcutsEnabled(next)
  }

  return [chosen ?? stored, setEnabled] as const
}
