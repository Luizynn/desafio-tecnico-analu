'use client'

/**
 * Aviso de sucesso com até duas ações (D-19, D-31, D-32;
 * docs/design/aviso-com-acao.md). Não conhece regra: recebe a mensagem e as
 * ações prontas. O "Desfazer" (história 05, seção 2) reaproveita este
 * componente.
 *
 * A caixa e a região `role="status"` ficam sempre montadas, vazias e sem
 * estilo quando não há aviso: alguns leitores de tela não anunciam uma região
 * viva que já nasce preenchida. A região tem só o texto; os botões vêm logo
 * depois, fora dela, para o anúncio ser só a frase (D-32, item 4).
 */
import type { Ref } from 'react'
import { secondaryButtonClass } from './styles'

export interface NoticeAction {
  /** Identifica o botão (`data-notice-action`), para devolver o foco a ele. */
  readonly id: string
  /** Texto visível. */
  readonly label: string
  /** Nome acessível; deve começar pelo texto visível (WCAG 2.5.3). */
  readonly accessibleName: string
  /**
   * Indisponível: `aria-disabled` em vez de `disabled`, para o botão continuar
   * focável e na ordem do Tab, e o clique não fazer nada (D-31, item 5).
   */
  readonly disabled: boolean
  readonly onActivate: () => void
}

export interface ActionNoticeProps {
  /** Aviso na tela, ou `null` (caixa vazia). */
  readonly notice: {
    /** Muda a cada aviso: o nó novo faz o leitor anunciar texto repetido. */
    readonly id: number
    readonly message: string
  } | null
  /** No máximo duas, na ordem em que aparecem (D-31, item 6). */
  readonly actions?: readonly NoticeAction[]
  readonly ref?: Ref<HTMLDivElement>
}

const NO_ACTIONS: readonly NoticeAction[] = []

/** Seletor do botão de uma ação dentro do aviso. */
export function noticeActionSelector(actionId: string): string {
  return `[data-notice-action="${CSS.escape(actionId)}"]`
}

export function ActionNotice({
  notice,
  actions = NO_ACTIONS,
  ref,
}: ActionNoticeProps) {
  const shownActions = notice ? actions : NO_ACTIONS
  return (
    <div
      ref={ref}
      className={
        notice
          ? 'flex flex-col items-start gap-2 rounded-control border border-green-line bg-green-soft px-3.5 py-2.5 text-green desktop:flex-row desktop:items-center desktop:justify-between desktop:gap-4'
          : undefined
      }
    >
      <div role="status" className="min-w-0">
        {notice && (
          <p key={notice.id} className="text-body">
            {notice.message}
          </p>
        )}
      </div>
      {shownActions.length > 0 && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {shownActions.map((action) => (
            <button
              key={action.id}
              type="button"
              data-notice-action={action.id}
              aria-label={action.accessibleName}
              aria-disabled={action.disabled || undefined}
              className={`${secondaryButtonClass} text-ink aria-disabled:cursor-not-allowed aria-disabled:hover:bg-card`}
              onClick={() => {
                if (!action.disabled) action.onActivate()
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
