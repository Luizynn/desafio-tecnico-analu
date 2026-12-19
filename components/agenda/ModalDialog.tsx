'use client'

/**
 * Casco comum dos diálogos da agenda (D-22, D-23; docs/design/dialogos.md):
 * o elemento nativo `<dialog>` aberto com `showModal()`.
 *
 * O navegador já entrega o essencial: foco preso dentro do diálogo, o resto
 * da página inerte (sem foco e sem clique), Esc (evento `cancel`), camada
 * superior e o fundo escurecido (`::backdrop`). Aqui ficam só as decisões:
 * - abrir = montar: o diálogo abre ao montar e quem usa o desmonta para fechar;
 * - Esc e clique no fundo chamam `onDismiss` (nunca fecham sozinhos), e nada
 *   fecha enquanto `canDismiss` é false (salvando);
 * - o foco inicial vai para `initialFocusRef`;
 * - Tab e Shift+Tab dão a volta dentro do diálogo (CA-118). O `showModal()`
 *   deixa o resto da página inerte, mas depois do último controle o Chrome
 *   leva o foco para a barra do navegador, e a D-22 pede a volta. A volta usa
 *   sentinelas focáveis no começo e no fim (ver `FocusSentinel`), e não
 *   intercepta o Tab nos controles: assim o navegador continua decidindo os
 *   passos de dentro de cada controle (o campo de data do Chrome tem um passo
 *   por segmento: dia, mês e ano).
 * Quem usa devolve o foco ao ⋯ depois de desmontar (o ⋯ pode ter sido recriado).
 */
import {
  useEffect,
  useRef,
  type FocusEvent,
  type ReactNode,
  type RefObject,
} from 'react'

/** Controles que entram na ordem do Tab dentro do conteúdo do diálogo. */
const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Celular (D-30): 16px de margem de cada lado e altura máxima da janela menos
 * 32px, com rolagem por dentro (teclado virtual, telas baixas). A rolagem não
 * "vaza" para a página (`overscroll-contain`).
 */
const dialogClass =
  'm-auto max-h-[calc(100dvh-32px)] w-[min(440px,calc(100vw-32px))] overflow-y-auto overscroll-contain rounded-modal border border-line bg-card p-0 text-ink shadow-menu backdrop:bg-overlay'

interface ModalDialogProps {
  /** Id do título (nome acessível). */
  readonly labelledBy: string
  /** Id(s) do texto que descreve o diálogo. */
  readonly describedBy: string
  readonly initialFocusRef: RefObject<HTMLElement | null>
  /** Esc ou clique no fundo. */
  readonly onDismiss: () => void
  /** `false` ignora Esc e clique no fundo (ex.: salvando). */
  readonly canDismiss?: boolean
  readonly children: ReactNode
}

export function ModalDialog({
  labelledBy,
  describedBy,
  initialFocusRef,
  onDismiss,
  canDismiss = true,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  // O clique só conta como "no fundo" se também começou no fundo: arrastar
  // para selecionar um texto e soltar fora não fecha o diálogo.
  const pressStartedOnBackdrop = useRef(false)
  const contentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    // `open` já ligado: o React (modo estrito) rodou o efeito de novo.
    if (dialog && !dialog.open) dialog.showModal()
    // Foco inicial explícito: o `showModal()` de cada navegador escolhe o seu.
    initialFocusRef.current?.focus()
  }, [initialFocusRef])

  function dismiss() {
    if (canDismiss) onDismiss()
  }

  /**
   * Uma sentinela recebeu o foco, então ele está saindo do conteúdo. Vindo de
   * dentro, dá a volta: a do começo (Shift+Tab no primeiro controle) manda ao
   * último e a do fim (Tab no último) manda ao primeiro. Vindo de fora (ex.:
   * da barra do navegador, ou o `showModal()` focando o primeiro focável),
   * entra pelo lado mais próximo.
   */
  function handleSentinelFocus(
    event: FocusEvent<HTMLSpanElement>,
    edge: 'start' | 'end',
  ) {
    const content = contentRef.current
    if (!content) return
    const tabbable = Array.from(content.querySelectorAll<HTMLElement>(TABBABLE))
    const first = tabbable[0]
    const last = tabbable.at(-1)
    if (!first || !last) return
    const cameFromInside =
      event.relatedTarget instanceof Node &&
      content.contains(event.relatedTarget)
    const goToLast = cameFromInside ? edge === 'start' : edge === 'end'
    ;(goToLast ? last : first).focus()
  }

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={dialogClass}
      onCancel={(event) => {
        // Esc: quem decide é quem usa (o diálogo some ao ser desmontado).
        event.preventDefault()
        dismiss()
      }}
      onClose={() => {
        // O navegador pode fechar sem respeitar o `preventDefault` do Esc
        // (Chrome, com Esc repetido). Se não pode fechar agora, reabre.
        if (canDismiss) onDismiss()
        else dialogRef.current?.showModal()
      }}
      onMouseDown={(event) => {
        pressStartedOnBackdrop.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        // O conteúdo fica num <div> interno com o padding; clique direto no
        // <dialog> é clique no fundo escurecido.
        if (
          event.target === event.currentTarget &&
          pressStartedOnBackdrop.current
        ) {
          dismiss()
        }
      }}
    >
      <FocusSentinel onFocus={(event) => handleSentinelFocus(event, 'start')} />
      <div ref={contentRef} className="flex flex-col gap-4 p-5">
        {children}
      </div>
      <FocusSentinel onFocus={(event) => handleSentinelFocus(event, 'end')} />
    </dialog>
  )
}

/**
 * Elemento vazio na ordem do Tab, só para perceber o foco saindo do conteúdo
 * do diálogo. Nunca fica com o foco (quem recebe o evento o manda adiante) e
 * não ocupa espaço. Sem texto nem papel, o leitor de tela não tem o que ler.
 */
function FocusSentinel({
  onFocus,
}: {
  readonly onFocus: (event: FocusEvent<HTMLSpanElement>) => void
}) {
  return <span tabIndex={0} className="sr-only" onFocus={onFocus} />
}
