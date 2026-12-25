/**
 * Bloco de uma consulta na grade de horários (D-70, D-71, D-73;
 * docs/design/grade-de-horarios.md, "Bloco"). A posição vem de `layoutDay` e
 * os textos de `lib/agenda-view.ts`.
 *
 * O bloco inteiro é o botão do menu ⋯ da consulta (D-73, item 1): o mesmo
 * `ActionMenu` da lista, com o bloco no lugar do ⋯. Quando a consulta pode ser
 * remarcada, o mesmo botão também arrasta (D-73, item 2); quem separa clique
 * de arraste é `useAppointmentDrag`. O nome acessível é o inteiro da D-70,
 * item 6, num texto só para leitor de tela, e o desenho fica fora da
 * leitura, para o bloco não ser lido duas vezes.
 */
import { ActionMenu } from '@/components/menu/ActionMenu'
import type { RowPressHandlers } from '@/hooks/useAppointmentDrag'
import {
  formatBlockName,
  formatBlockSubtitle,
  formatBlockTitle,
} from '@/lib/agenda-view'
import type { Clock } from '@/lib/clock'
import type { BlockLayout } from '@/lib/schedule-layout'
import type { Action, Status } from '@/lib/types'

/**
 * Altura de uma faixa de 30 minutos, em px. É a mesma da classe `h-[48px]`
 * das faixas em `ScheduleGrid` (a raiz tem 14px, então `h-12` não serve).
 */
export const SLOT_HEIGHT_PX = 48

/**
 * Menor altura do bloco, em px (WCAG 2.5.8, alvo de 24 px): o bloco é o
 * botão do menu, então uma consulta curta não pode virar um alvo fino. Só o
 * desenho cresce; a duração (`data-height`) e o encaixe (`top`) continuam os
 * reais. Com 24 px cabe exatamente a linha 1: 1 px de folga, 1 px de borda e
 * 2 px de respiro em cima e embaixo, mais os 16 px da linha de `text-caption`.
 */
export const MIN_BLOCK_HEIGHT_PX = 24

/** Fundo suave por status (identidade.md): o Tailwind só gera o que vê escrito. */
const STATUS_FILL_CLASS: Readonly<Record<Status, string>> = {
  awaiting_confirmation: 'bg-status-awaiting-confirmation-soft',
  confirmed: 'bg-status-confirmed-soft',
  completed: 'bg-status-completed-soft',
  cancelled: 'bg-status-cancelled-soft',
  no_show: 'bg-status-no-show-soft',
}

/** Borda esquerda forte por status. */
const STATUS_EDGE_CLASS: Readonly<Record<Status, string>> = {
  awaiting_confirmation: 'border-l-status-awaiting-confirmation',
  confirmed: 'border-l-status-confirmed',
  completed: 'border-l-status-completed',
  cancelled: 'border-l-status-cancelled',
  no_show: 'border-l-status-no-show',
}

/**
 * Bloco que arrasta (spec, "Estados"): cursor de pegar e, no toque, sem
 * seleção de texto nem menu de contexto ao segurar. Sem `touch-none`:
 * deslizar sobre o bloco continua rolando a página.
 */
const DRAGGABLE_CLASS =
  'cursor-grab pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]'

/**
 * Bloco de origem durante o arraste (D-75, item 1): fundo cinza e contorno
 * tracejado, sem esmaecer o texto (o contraste continua o de sempre).
 */
const ORIGIN_CLASS =
  'bg-line-2 outline-dashed outline-2 -outline-offset-2 outline-line-strong'

interface ScheduleBlockProps {
  readonly layout: BlockLayout
  readonly professionalName: string
  /** Uma ação desta consulta está salvando (D-27; D-70, item 3). */
  readonly saving: boolean
  /** Relógio lido quando o menu abre (D-08). */
  readonly getNow: Clock
  readonly onAction: (action: Action) => void
  /** Presente só quando o bloco pode ser arrastado (D-74, item 1). */
  readonly pressHandlers?: RowPressHandlers
  /** Esta é a consulta sendo arrastada: o bloco fica marcado como origem. */
  readonly dragging: boolean
}

export function ScheduleBlock({
  layout,
  professionalName,
  saving,
  getNow,
  onAction,
  pressHandlers,
  dragging,
}: ScheduleBlockProps) {
  const { appointment, top, height, lane, laneCount } = layout
  // A linha 2 só cabe a partir de uma faixa inteira (30 minutos, D-70, item 2).
  const hasSecondLine = height >= 1
  // Em JS, e não com `min-height` ou `max()` no CSS, para o `style` dizer a
  // medida que a tela usa.
  const heightPx = Math.max(height * SLOT_HEIGHT_PX, MIN_BLOCK_HEIGHT_PX)
  // Cancelada: riscada e esmaecida, como na lista. "Salvando…" nunca é riscado.
  const struck =
    appointment.status === 'cancelled' ? 'text-muted line-through' : ''
  const cursor = saving
    ? 'cursor-not-allowed'
    : pressHandlers
      ? DRAGGABLE_CLASS
      : 'cursor-default'
  const fill = dragging ? ORIGIN_CLASS : STATUS_FILL_CLASS[appointment.status]

  return (
    <ActionMenu
      appointment={appointment}
      getNow={getNow}
      pending={saving}
      onAction={onAction}
      renderButton={(trigger) => (
        <button
          {...trigger}
          data-schedule-block=""
          data-top={top}
          data-height={height}
          data-lane={lane}
          data-lanes={laneCount}
          onPointerDown={pressHandlers?.onPointerDown}
          onMouseDown={pressHandlers?.onMouseDown}
          // A medida do bloco é a área de clique e de toque, nunca abaixo de
          // 24 px; trilhas lado a lado, com a mesma largura (D-71).
          style={{
            top: `${top * SLOT_HEIGHT_PX}px`,
            height: `${heightPx}px`,
            left: `${(lane / laneCount) * 100}%`,
            width: `${100 / laneCount}%`,
          }}
          className={`group @container absolute block rounded-tag text-left focus-visible:z-30 ${cursor}`}
        >
          {/* O nome vem do conteúdo, e não de `aria-label`: o texto visível
              resume o nome ("Aguardando" por "Aguardando confirmação") e um
              `aria-label` que não o contém palavra por palavra falha na WCAG
              2.5.3 (o axe acusa `label-content-name-mismatch`). */}
          <span className="sr-only">
            {formatBlockName(appointment, professionalName, { saving })}
          </span>
          {/* O desenho fica 1px para dentro, para blocos vizinhos não
              encostarem. Hover e menu aberto mudam só as bordas de cima, de
              baixo e da direita; a esquerda é a cor do status. */}
          <span
            aria-hidden="true"
            className={`absolute inset-px flex flex-col overflow-hidden rounded-tag border border-l-4 border-line px-1 py-[2px] group-hover:border-y-line-strong group-hover:border-r-line-strong group-aria-expanded:border-y-ink group-aria-expanded:border-r-ink ${STATUS_EDGE_CLASS[appointment.status]} ${fill}`}
          >
            {/* `pr-4` deixa lugar para o ⋯; no bloco estreito o ⋯ sai e o
                texto fica com a largura toda. */}
            <span className="truncate pr-4 text-caption font-medium text-ink @max-[56px]:pr-0">
              <span className={struck}>{formatBlockTitle(appointment)}</span>
              {saving && !hasSecondLine && ' · Salvando…'}
            </span>
            {hasSecondLine && (
              <span
                className={`truncate text-caption text-ink-2 ${saving ? '' : struck}`}
              >
                {saving
                  ? 'Salvando…'
                  : formatBlockSubtitle(appointment, professionalName)}
              </span>
            )}
            <span className="absolute top-0 right-1 text-caption text-ink-2 @max-[56px]:hidden">
              ⋯
            </span>
          </span>
        </button>
      )}
    />
  )
}
