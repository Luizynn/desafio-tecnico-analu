'use client'

/**
 * Botão ⋯ e menu de ações de uma consulta (issue #17; spec
 * `docs/design/menu-acoes.md`; história 03, CA-84 a CA-103).
 *
 * O componente só mostra o que a regra decide: habilitado/desabilitado e o
 * motivo vêm de `getAvailableActions`, calculado com `getNow()` no momento em
 * que o menu abre (D-08). A ação em si (API, aviso) fica com quem usa, por
 * `onAction`.
 */
import { useId, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import {
  getAvailableActions,
  type ActionAvailability,
} from '@/lib/appointment-rules'
import type { Clock } from '@/lib/clock'
import { ACTION_LABEL, type Action, type Appointment } from '@/lib/types'
import { formatClinicTime } from '@/lib/week'
import { useMenuButton } from './useMenuButton'
import { useMenuPosition } from './usePosition'

/** Divisória decorativa antes destes itens: isola "Cancelar" (spec, Anatomia). */
const DIVIDER_BEFORE: ReadonlySet<Action> = new Set([
  'cancel',
  'mark_completed',
])

const buttonClass =
  'inline-grid size-touch shrink-0 place-items-center rounded-control text-ink-2 hover:bg-line-2 aria-expanded:bg-line-2 aria-disabled:cursor-not-allowed aria-disabled:text-faint aria-disabled:hover:bg-transparent desktop:size-8'

/** Nasce `invisible`; `useMenuPosition` mostra depois de posicionar. */
const panelClass =
  'invisible fixed z-50 max-h-[calc(100vh-16px)] w-[min(280px,calc(100vw-16px))] overflow-y-auto rounded-menu border border-line bg-card p-1 shadow-menu desktop:w-60'

/**
 * O anel de foco usa `focus:` (e não só o `:focus-visible` global): aberto pelo
 * mouse, o navegador pode não considerar "visível" o foco que o menu põe no
 * primeiro item, e com todos desabilitados nada mostraria onde ele está. O
 * offset negativo deixa o anel dentro do painel, sem ser cortado pelo `p-1`.
 */
const itemBaseClass =
  'flex min-h-touch w-full flex-col items-start justify-center rounded-item px-3 py-2 text-left text-body font-medium focus:outline-2 focus:outline-offset-[-2px] focus:outline-ink desktop:min-h-control'

/** Strings completas por estado, para o Tailwind encontrar as classes. */
const ITEM_STATE_CLASS = {
  enabled: 'text-ink hover:bg-line-2 focus:bg-line-2',
  destructive: 'text-red hover:bg-red-soft focus:bg-red-soft',
  disabled: 'cursor-not-allowed text-muted focus:bg-line-2',
} as const

/**
 * Tudo o que faz de um `<button>` o botão do menu: ARIA, teclado, clique, a
 * ref (para o foco e a posição do painel) e o id da consulta (para a tela
 * achar o botão e devolver o foco, D-19). Quem desenha outro gatilho espalha
 * estas props num `<button>` e dá a ele um nome acessível.
 */
export type MenuTriggerProps = ReturnType<
  typeof useMenuButton
>['buttonProps'] & {
  readonly ref: RefObject<HTMLButtonElement | null>
  readonly 'data-appointment-id': string
}

export interface ActionMenuProps {
  readonly appointment: Appointment
  /** Relógio lido a cada abertura do menu (D-08, CA-103). */
  readonly getNow: Clock
  /** Chamado só para ação habilitada, já com o menu fechado. */
  readonly onAction: (action: Action) => void
  /** Ação desta consulta salvando: o ⋯ fica `aria-disabled` e não abre (D-27, item 9). */
  readonly pending?: boolean
  /** Classes extras do botão ⋯ (posição na grade da linha). */
  readonly className?: string
  /**
   * Desenha outro botão no lugar do ⋯, com o mesmo menu e as mesmas regras:
   * o bloco da grade de horários (D-73, item 1). Sem ele, o ⋯ da lista.
   */
  readonly renderButton?: (trigger: MenuTriggerProps) => ReactNode
}

/** "Ações da consulta de Paula Reis às 15:00" (hora de São Paulo). */
function buttonLabel(appointment: Appointment): string {
  const start = Date.parse(appointment.start)
  // D-11: com data inválida a hora some do rótulo, mas o botão continua.
  const time = Number.isNaN(start) ? '' : ` às ${formatClinicTime(start)}`
  return `Ações da consulta de ${appointment.patientName}${time}`
}

export function ActionMenu({
  appointment,
  getNow,
  onAction,
  pending = false,
  className = '',
  renderButton,
}: ActionMenuProps) {
  const menu = useMenuButton<ActionAvailability>({
    getItems: () => getAvailableActions(appointment, getNow()),
    isItemDisabled: (availability) => !availability.enabled,
    onSelect: (availability) => onAction(availability.action),
    blocked: pending,
  })
  const { isOpen, buttonRef, menuRef } = menu
  useMenuPosition({
    isOpen,
    triggerRef: buttonRef,
    menuRef,
    onScroll: menu.dismiss,
  })

  const trigger: MenuTriggerProps = {
    ...menu.buttonProps,
    ref: buttonRef,
    'data-appointment-id': appointment.id,
  }

  return (
    <>
      {renderButton ? (
        renderButton(trigger)
      ) : (
        <button
          {...trigger}
          aria-label={buttonLabel(appointment)}
          className={`${buttonClass} ${className}`}
        >
          <span aria-hidden="true" className="text-title-sm leading-none">
            ⋯
          </span>
        </button>
      )}

      {isOpen &&
        createPortal(
          <div ref={menuRef} {...menu.menuProps} className={panelClass}>
            {menu.items.map((availability, index) => (
              <ActionMenuItem
                key={availability.action}
                availability={availability}
                itemProps={menu.getItemProps(index)}
              />
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}

function ActionMenuItem({
  availability,
  itemProps,
}: {
  availability: ActionAvailability
  itemProps: ReturnType<ReturnType<typeof useMenuButton>['getItemProps']>
}) {
  const reasonId = useId()
  const { action, enabled, reason } = availability
  const isCancel = action === 'cancel'
  const stateClass = !enabled
    ? ITEM_STATE_CLASS.disabled
    : isCancel
      ? ITEM_STATE_CLASS.destructive
      : ITEM_STATE_CLASS.enabled

  return (
    <>
      {DIVIDER_BEFORE.has(action) && (
        <div aria-hidden="true" className="mx-1 my-1 border-t border-line" />
      )}
      <button
        {...itemProps}
        // O nome do item vem do conteúdo e é só a ação; o motivo entra como
        // descrição, para o leitor de tela dizer "Confirmar, indisponível, A
        // consulta já está confirmada" sem repetir o motivo. O motivo fica
        // escrito no item (D-21) mas com aria-hidden, para não entrar também
        // no nome; aria-describedby lê texto escondido mesmo assim. Sem
        // aria-labelledby o nome é o próprio texto visível da ação (WCAG
        // 2.5.3, rótulo no nome).
        aria-describedby={enabled ? undefined : reasonId}
        className={`${itemBaseClass} ${stateClass}`}
      >
        <span className="inline-flex items-center gap-1.5">
          {isCancel && <CrossIcon />}
          {ACTION_LABEL[action]}
        </span>
        {!enabled && reason && (
          <span
            id={reasonId}
            aria-hidden="true"
            className="text-caption font-normal text-wrap text-muted"
          >
            {reason}
          </span>
        )}
      </button>
    </>
  )
}

/** "×" da ação destrutiva, além da cor (spec, "Cancelar sem depender só de cor"). */
function CrossIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      className="size-3"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    >
      <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
    </svg>
  )
}
