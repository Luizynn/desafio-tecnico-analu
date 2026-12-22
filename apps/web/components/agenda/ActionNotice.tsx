'use client'

/**
 * Aviso de sucesso com até duas ações (D-19, D-31, D-32, D-34;
 * docs/design/aviso-com-acao.md) e alerta de falha (D-27, D-28), que só tem
 * botão na falha do "Desfazer" (D-35, item 7). Não conhece regra: recebe a
 * mensagem e as ações prontas.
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

/** Caixa com texto e botões: coluna no celular, linha no desktop. */
const BOX_LAYOUT =
  'flex flex-col items-start gap-2 rounded-control border px-3.5 py-2.5 desktop:flex-row desktop:items-center desktop:justify-between desktop:gap-4'

/** Seletor do botão de uma ação dentro do aviso. */
export function noticeActionSelector(actionId: string): string {
  return `[data-notice-action="${CSS.escape(actionId)}"]`
}

export function ActionNotice({
  notice,
  actions = NO_ACTIONS,
  ref,
}: ActionNoticeProps) {
  return (
    <div
      ref={ref}
      className={
        notice
          ? `${BOX_LAYOUT} border-green-line bg-green-soft text-green`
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
      {notice && <NoticeButtons actions={actions} />}
    </div>
  )
}

export interface ActionAlertProps {
  readonly alert: {
    /** Muda a cada falha: o nó novo repete o anúncio. */
    readonly id: number
    readonly message: string
  }
  /** Só o "Desfazer" que falhou usa (D-35, item 7). */
  readonly actions?: readonly NoticeAction[]
  readonly ref?: Ref<HTMLDivElement>
}

/**
 * Falha e volta atrás. Diferente do status, o alerta é anunciado quando entra
 * na página já com o texto, então ele só existe enquanto há falha, e a `key`
 * nova (de quem usa) repete o anúncio. Como no aviso de sucesso, a região
 * `role="alert"` tem só o texto e o botão fica fora dela, na mesma caixa.
 */
export function ActionAlert({
  alert,
  actions = NO_ACTIONS,
  ref,
}: ActionAlertProps) {
  return (
    <div
      ref={ref}
      className={`${BOX_LAYOUT} border-red/30 bg-red-soft text-red`}
    >
      <div role="alert" className="min-w-0">
        <p className="text-body">{alert.message}</p>
      </div>
      <NoticeButtons actions={actions} />
    </div>
  )
}

function NoticeButtons({
  actions,
}: {
  readonly actions: readonly NoticeAction[]
}) {
  if (actions.length === 0) return null
  return (
    <div className="flex shrink-0 flex-wrap gap-2">
      {actions.map((action) => (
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
  )
}
