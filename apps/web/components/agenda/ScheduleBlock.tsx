/**
 * Bloco de uma consulta na grade de horários (D-70, D-71;
 * docs/design/grade-de-horarios.md, "Bloco"). Só mostra: a posição vem de
 * `layoutDay` e os textos de `lib/agenda-view.ts`.
 *
 * Ainda não abre o menu nem arrasta (G-T8 e G-T12): por isso é um elemento
 * comum, e não um botão, e o nome inteiro da D-70, item 6, vai num texto só
 * para leitor de tela. O desenho fica escondido da leitura, para o bloco não
 * ser lido duas vezes.
 */
import {
  formatBlockName,
  formatBlockSubtitle,
  formatBlockTitle,
} from '@/lib/agenda-view'
import type { BlockLayout } from '@/lib/schedule-layout'
import type { Status } from '@/lib/types'

/**
 * Altura de uma faixa de 30 minutos, em px. É a mesma da classe `h-[48px]`
 * das faixas em `ScheduleGrid` (a raiz tem 14px, então `h-12` não serve).
 */
export const SLOT_HEIGHT_PX = 48

/** Classes completas por status (identidade.md): o Tailwind só gera o que vê escrito. */
const STATUS_BLOCK_CLASS: Readonly<Record<Status, string>> = {
  awaiting_confirmation:
    'bg-status-awaiting-confirmation-soft border-l-status-awaiting-confirmation',
  confirmed: 'bg-status-confirmed-soft border-l-status-confirmed',
  completed: 'bg-status-completed-soft border-l-status-completed',
  cancelled: 'bg-status-cancelled-soft border-l-status-cancelled',
  no_show: 'bg-status-no-show-soft border-l-status-no-show',
}

interface ScheduleBlockProps {
  readonly layout: BlockLayout
  readonly professionalName: string
  /** Uma ação desta consulta está salvando (D-27; D-70, item 3). */
  readonly saving: boolean
}

export function ScheduleBlock({
  layout,
  professionalName,
  saving,
}: ScheduleBlockProps) {
  const { appointment, top, height, lane, laneCount } = layout
  // A linha 2 só cabe a partir de uma faixa inteira (30 minutos, D-70, item 2).
  const hasSecondLine = height >= 1
  // Cancelada: riscada e esmaecida, como na lista. "Salvando…" nunca é riscado.
  const struck =
    appointment.status === 'cancelled' ? 'text-muted line-through' : ''

  return (
    <div
      data-schedule-block=""
      data-top={top}
      data-height={height}
      data-lane={lane}
      data-lanes={laneCount}
      // A medida exata do bloco; trilhas lado a lado, com a mesma largura (D-71).
      style={{
        top: `${top * SLOT_HEIGHT_PX}px`,
        height: `${height * SLOT_HEIGHT_PX}px`,
        left: `${(lane / laneCount) * 100}%`,
        width: `${100 / laneCount}%`,
      }}
      className="@container absolute block cursor-default rounded-tag text-left"
    >
      <span className="sr-only">
        {formatBlockName(appointment, professionalName, { saving })}
      </span>
      {/* O desenho fica 1px para dentro, para blocos vizinhos não encostarem. */}
      <span
        aria-hidden="true"
        className={`absolute inset-px flex flex-col overflow-hidden rounded-tag border border-l-4 border-line px-1 py-[2px] ${STATUS_BLOCK_CLASS[appointment.status]}`}
      >
        {/* `pr-4` deixa lugar para o ⋯; no bloco estreito o ⋯ sai e o texto
            fica com a largura toda. */}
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
    </div>
  )
}
