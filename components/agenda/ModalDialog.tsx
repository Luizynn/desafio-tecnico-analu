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
 *   leva o foco para a barra do navegador, e a D-22 pede a volta.
 * Quem usa devolve o foco ao ⋯ depois de desmontar (o ⋯ pode ter sido recriado).
 */
import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'

/** Controles que entram na ordem do Tab dentro do diálogo. */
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

  /** Foco preso: do último controle volta ao primeiro, e vice-versa. */
  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return
    const tabbable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(TABBABLE),
    )
    const first = tabbable[0]
    const last = tabbable.at(-1)
    if (!first || !last) return
    const active = document.activeElement
    if (
      event.shiftKey &&
      (active === first || active === event.currentTarget)
    ) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={dialogClass}
      onKeyDown={handleKeyDown}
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
      <div className="flex flex-col gap-4 p-5">{children}</div>
    </dialog>
  )
}
