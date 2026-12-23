/**
 * Atalhos de teclado da agenda (história 05, seção 3; D-37 a D-39).
 *
 * Função pura que traduz uma tecla, os modificadores e o contexto da tela em
 * um atalho, e a leitura e a gravação da preferência de ligar ou desligar.
 * Quem resolve o contexto a partir do DOM é `hooks/useKeyboardShortcuts.ts`.
 */

/**
 * Os cinco atalhos (D-37). Na visão do mês, `previousWeek`, `nextWeek` e
 * `today` trocam de mês (D-52, item 3): quem decide é a tela.
 */
export type Shortcut =
  'previousWeek' | 'nextWeek' | 'today' | 'focusSearch' | 'openHelp'

/** O que a função precisa do `KeyboardEvent` (um `KeyboardEvent` serve). */
export interface ShortcutKeyEvent {
  readonly key: string
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly metaKey: boolean
  readonly shiftKey: boolean
  readonly repeat: boolean
  readonly isComposing: boolean
  readonly defaultPrevented: boolean
  getModifierState(key: string): boolean
}

/** Onde a tecla foi apertada (D-38 e D-39). */
export interface ShortcutContext {
  /** Foco num campo de texto ou de escolha (D-38, item 1). */
  readonly editableTarget: boolean
  /** Algum menu ⋯ aberto na página (item 2). */
  readonly menuOpen: boolean
  /** Algum `<dialog>` aberto na página (item 3). */
  readonly dialogOpen: boolean
  /** Foco na faixa de dias (item 5): só as setas deixam de valer. */
  readonly inDayStrip: boolean
  /**
   * Foco na grade do mês (D-52, item 4): como na faixa, ← e → são da grade.
   * Ausente vale `false`.
   */
  readonly inMonthGrid?: boolean
  /**
   * Visão do mês na tela: não há campo de busca, então / não faz nada e
   * fica livre (D-52, item 3). Ausente vale `false`.
   */
  readonly monthView?: boolean
  /**
   * Uma consulta está sendo arrastada (D-64, item 6): nenhum atalho vale.
   * Ausente vale `false`.
   */
  readonly dragging?: boolean
  /** Atalhos desligados pela pessoa (D-39). */
  readonly disabled: boolean
}

/**
 * Atalho da tecla, ou `null` quando a tecla deve fazer o que faria sem os
 * atalhos (e a página não chama `preventDefault`).
 *
 * A tecla é reconhecida pelo caractere (`key`), não pela posição (`code`),
 * para valer igual em ABNT2, US e outros layouts (D-37, item 5).
 */
export function shortcutFor(
  event: ShortcutKeyEvent,
  context: ShortcutContext,
): Shortcut | null {
  if (
    context.disabled ||
    context.editableTarget ||
    context.menuOpen ||
    context.dialogOpen ||
    context.dragging
  ) {
    return null
  }
  // Tecla segurada, tecla morta ou IME, ou outro componente já tratou (item 6).
  if (event.repeat || event.isComposing || event.defaultPrevented) return null

  // Ctrl, Alt e Meta são do navegador e do sistema (item 4). AltGr chega como
  // Ctrl + Alt com o estado AltGraph ligado e faz parte do caractere (no ABNT2
  // do Windows, AltGr+Q digita "/"), então não conta como modificador.
  const altGraph = event.getModifierState('AltGraph')
  const commandModifier =
    event.metaKey || ((event.ctrlKey || event.altKey) && !altGraph)

  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      // Nas setas nenhum modificador vale, nem Shift (seleciona texto) nem
      // AltGr; e na faixa de dias as setas ficam livres (item 5).
      const anyModifier =
        event.ctrlKey || event.altKey || event.metaKey || event.shiftKey
      if (anyModifier || context.inDayStrip || context.inMonthGrid) return null
      return event.key === 'ArrowLeft' ? 'previousWeek' : 'nextWeek'
    }
    case 't':
    case 'T':
      // Maiúsculo com Shift ou Caps Lock também vale.
      return commandModifier ? null : 'today'
    case '/':
      // Com ou sem Shift: no alemão, francês, espanhol e PT-PT a barra é
      // Shift + 7 (ou Shift + :), e ela continua sendo a barra (D-37, item 3).
      return commandModifier || context.monthView ? null : 'focusSearch'
    case '?':
      return commandModifier ? null : 'openHelp'
    default:
      return null
  }
}

// --- Preferência de ligar ou desligar (D-39) --------------------------------

/** Chave no `localStorage`. Sem a chave, os atalhos estão ligados. */
export const SHORTCUTS_STORAGE_KEY = 'agenda:atalhos'
const DISABLED_VALUE = 'desligados'

export type ShortcutsStorage = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
>

/**
 * O `localStorage` do navegador. Só é acessado dentro de `try`: com cookies
 * bloqueados, ler `window.localStorage` já lança `SecurityError`.
 */
function browserStorage(): ShortcutsStorage {
  return window.localStorage
}

/**
 * Os atalhos estão ligados? Sem armazenamento, com erro ou com valor
 * desconhecido, ficam ligados (D-39, itens 1 e 3). Nunca lança.
 */
export function readShortcutsEnabled(storage?: ShortcutsStorage): boolean {
  try {
    const source = storage ?? browserStorage()
    return source.getItem(SHORTCUTS_STORAGE_KEY) !== DISABLED_VALUE
  } catch {
    return true
  }
}

/**
 * Grava a escolha: desligar grava `desligados`, ligar remove a chave. Se o
 * armazenamento der erro, a escolha só vale até recarregar, sem mensagem
 * (D-39, item 3). Nunca lança.
 */
export function writeShortcutsEnabled(
  enabled: boolean,
  storage?: ShortcutsStorage,
): void {
  try {
    const target = storage ?? browserStorage()
    if (enabled) target.removeItem(SHORTCUTS_STORAGE_KEY)
    else target.setItem(SHORTCUTS_STORAGE_KEY, DISABLED_VALUE)
  } catch {
    // A escolha continua na memória da tela até recarregar.
  }
}
