'use client'

/**
 * Comportamento de um botão que abre um menu, no padrão Menu Button do
 * WAI-ARIA APG (https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/), sem
 * biblioteca. Detalhes que o padrão deixa em aberto seguem a D-21.
 *
 * O hook cuida de ARIA, teclado, foco e de fechar o menu. Quem usa decide o
 * que são os itens e como desenhá-los (ver `ActionMenu`).
 *
 * Os itens são `<button role="menuitem">`. Enter e Espaço não são tratados à
 * mão: o próprio navegador transforma essas teclas em `click`, no botão ⋯ e
 * nos itens. Isso evita um problema clássico: se o menu abrisse no `keydown`
 * do Espaço, o foco iria para o item antes do `keyup`, e o `keyup` do Espaço
 * escolheria o item sem querer. Como o `click` do Espaço só sai no `keyup`, o
 * foco só entra no menu depois que a tecla já foi solta.
 */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { nextMenuIndex, type MenuMove } from './menu-navigation'

const ITEM_SELECTOR = '[role="menuitem"]'

/** Elementos que recebem foco quando clicados (o clique não deve roubar esse foco). */
const FOCUSABLE_ON_CLICK =
  'a[href], button, input, select, textarea, summary, label, [tabindex], [contenteditable="true"], [contenteditable=""]'

/** Teclas de navegação dentro do menu e para onde cada uma leva o foco. */
const MOVE_BY_KEY: Readonly<Record<string, MenuMove>> = {
  ArrowDown: 'next', // próximo habilitado, voltando ao primeiro depois do último
  ArrowUp: 'previous', // anterior habilitado, voltando ao último antes do primeiro
  Home: 'first', // primeiro habilitado
  End: 'last', // último habilitado
}

/**
 * Só um menu aberto por vez na página (CA-87), mesmo entre instâncias do hook.
 * Guarda a função que fecha o menu aberto agora; abrir outro chama essa função.
 */
let closeActiveMenu: (() => void) | null = null

/** O `dismiss` do menu aberto agora (ver `dismissOpenMenu`). */
let dismissActiveMenu: (() => void) | null = null

/**
 * Fecha o menu aberto, se houver, como um motivo externo (`dismiss`): o foco
 * volta ao ⋯ só se estava dentro do menu, sem rolar a página. Serve a quem
 * precisa fechar o menu sem um `mousedown`, como o arraste por toque (D-64,
 * item 6): o toque segurado não gera `mousedown`.
 */
export function dismissOpenMenu() {
  dismissActiveMenu?.()
}

interface OpenState<T> {
  /** Itens calculados no momento da abertura (D-08: o "agora" de quando abre). */
  readonly items: readonly T[]
  readonly disabled: readonly boolean[]
  /** Onde o foco começa: primeiro ou último item habilitado (D-21, item 3). */
  readonly initialFocus: 'first' | 'last'
}

export interface UseMenuButtonOptions<T> {
  /** Lido a cada abertura, nunca na renderização da linha. */
  readonly getItems: () => readonly T[]
  readonly isItemDisabled: (item: T) => boolean
  /** Chamado só para item habilitado, depois que o menu fecha e o foco volta ao botão. */
  readonly onSelect: (item: T) => void
  /** `true` deixa o botão com `aria-disabled` e impede de abrir (ex.: salvando). */
  readonly blocked?: boolean
}

export function useMenuButton<T>({
  getItems,
  isItemDisabled,
  onSelect,
  blocked = false,
}: UseMenuButtonOptions<T>) {
  const buttonId = useId()
  const menuId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [openState, setOpenState] = useState<OpenState<T> | null>(null)
  const isOpen = openState !== null

  /** Fecha sem mexer no foco (o foco já foi para outro lugar ou vai ser movido). */
  const closeSilently = useCallback(() => setOpenState(null), [])

  /** Fecha e devolve o foco ao botão (Esc, item escolhido, clique no botão). */
  const closeAndFocusButton = useCallback(() => {
    setOpenState(null)
    buttonRef.current?.focus()
  }, [])

  /**
   * Fecha por um motivo externo (ex.: a página rolou). Se o foco estava no
   * menu, volta ao botão sem rolar a página de novo; senão, fica onde está.
   */
  const dismiss = useCallback(() => {
    const focusWasInMenu = menuRef.current?.contains(document.activeElement)
    setOpenState(null)
    if (focusWasInMenu) buttonRef.current?.focus({ preventScroll: true })
  }, [])

  function open(initialFocus: OpenState<T>['initialFocus']) {
    if (blocked) return
    if (closeActiveMenu && closeActiveMenu !== closeSilently) {
      closeActiveMenu()
    }
    closeActiveMenu = closeSilently
    dismissActiveMenu = dismiss
    const items = getItems()
    setOpenState({
      items,
      disabled: items.map(isItemDisabled),
      initialFocus,
    })
  }

  function menuItems(): HTMLElement[] {
    return Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? [],
    )
  }

  // Ao abrir, o foco vai para o primeiro (ou último) item habilitado. Se todos
  // estiverem desabilitados, vai para o primeiro (ou último) item mesmo assim,
  // para o leitor de tela ler o motivo (D-21, item 2).
  useEffect(() => {
    if (!openState) return
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? [],
    )
    const index = nextMenuIndex(openState.disabled, -1, openState.initialFocus)
    items[index]?.focus({ preventScroll: true })
  }, [openState])

  // Enquanto aberto: clique fora e foco fora fecham o menu.
  useEffect(() => {
    if (!isOpen) return

    function isInside(target: EventTarget | null): boolean {
      return (
        target instanceof Node &&
        Boolean(
          menuRef.current?.contains(target) ||
          buttonRef.current?.contains(target),
        )
      )
    }

    function handleMouseDown(event: MouseEvent) {
      // O clique no próprio botão é tratado pelo onClick dele (abre/fecha).
      if (isInside(event.target)) return
      const clickedFocusable =
        event.target instanceof Element &&
        event.target.closest(FOCUSABLE_ON_CLICK) !== null
      if (clickedFocusable) {
        // Clique num controle (busca, filtro, outro ⋯): fecha e deixa o foco
        // ir para onde a pessoa clicou (D-21, item 5).
        closeSilently()
        return
      }
      // Clique numa área sem foco: sem o preventDefault o navegador jogaria o
      // foco no <body>. Em vez disso, o foco volta ao botão ⋯.
      event.preventDefault()
      closeAndFocusButton()
    }

    // Foco que sai por outro caminho (leitor de tela, atalho do navegador).
    function handleFocusIn(event: FocusEvent) {
      if (!isInside(event.target)) closeSilently()
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('focusin', handleFocusIn)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('focusin', handleFocusIn)
      if (closeActiveMenu === closeSilently) closeActiveMenu = null
      if (dismissActiveMenu === dismiss) dismissActiveMenu = null
    }
  }, [isOpen, closeSilently, closeAndFocusButton, dismiss])

  function handleButtonClick() {
    // Clique, Enter e Espaço chegam aqui como `click` (ver o comentário do topo).
    if (isOpen) {
      closeAndFocusButton()
    } else {
      open('first')
    }
  }

  function handleButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown') {
      // Seta para baixo abre e foca o primeiro habilitado.
      event.preventDefault()
      open('first')
    } else if (event.key === 'ArrowUp') {
      // Seta para cima abre e foca o último habilitado.
      event.preventDefault()
      open('last')
    }
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!openState) return
    const move = MOVE_BY_KEY[event.key]
    if (move) {
      // preventDefault: as setas e Home/End não rolam a página.
      event.preventDefault()
      const items = menuItems()
      const current = items.findIndex((item) => item === document.activeElement)
      items[nextMenuIndex(openState.disabled, current, move)]?.focus()
      return
    }
    if (event.key === 'Escape') {
      // Esc fecha e devolve o foco ao botão ⋯; nada mais na tela muda.
      event.preventDefault()
      closeAndFocusButton()
      return
    }
    if (event.key === 'Tab') {
      // Tab e Shift+Tab fecham e seguem a ordem da página a partir do ⋯: o
      // foco volta ao botão aqui, sem preventDefault, e o próprio navegador
      // completa o Tab a partir dele. O menu fica no fim do <body> (portal),
      // então sem isso o Tab sairia do lugar errado.
      buttonRef.current?.focus()
      closeSilently()
    }
  }

  function selectItem(index: number) {
    if (!openState || openState.disabled[index]) {
      // Item desabilitado: clique, Enter e Espaço não fazem nada e o menu
      // continua aberto (CA-93, CA-100).
      return
    }
    const item = openState.items[index]
    closeAndFocusButton()
    onSelect(item)
  }

  return {
    isOpen,
    /** Itens calculados na abertura; vazio com o menu fechado. */
    items: openState?.items ?? [],
    buttonRef,
    menuRef,
    dismiss,
    buttonProps: {
      id: buttonId,
      type: 'button' as const,
      'aria-haspopup': 'menu' as const,
      'aria-expanded': isOpen,
      'aria-controls': isOpen ? menuId : undefined,
      // aria-disabled, e não `disabled`: o botão continua focável e o foco
      // pode ficar nele enquanto a ação salva.
      'aria-disabled': blocked ? true : undefined,
      onClick: handleButtonClick,
      onKeyDown: handleButtonKeyDown,
    },
    menuProps: {
      id: menuId,
      role: 'menu' as const,
      'aria-labelledby': buttonId,
      tabIndex: -1,
      onKeyDown: handleMenuKeyDown,
    },
    getItemProps(index: number) {
      const disabled = openState?.disabled[index] ?? false
      return {
        type: 'button' as const,
        role: 'menuitem' as const,
        // O foco anda por código (setas); os itens nunca entram na ordem do Tab.
        tabIndex: -1,
        'aria-disabled': disabled ? true : undefined,
        onClick: () => selectItem(index),
      }
    },
  }
}
