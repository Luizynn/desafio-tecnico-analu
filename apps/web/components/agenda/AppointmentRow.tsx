import { ActionMenu } from '@/components/menu/ActionMenu'
import type { RowPressHandlers } from '@/hooks/useAppointmentDrag'
import { patientInitials } from '@/lib/agenda-view'
import type { Clock } from '@/lib/clock'
import type { Action, Appointment, Professional, Status } from '@/lib/types'
import { STATUS_LABEL } from '@/lib/types'
import { formatClinicTime } from '@/lib/week'

/** O arraste da linha: quem pode ser arrastada recebe os ouvintes do gesto. */
export interface RowDrag extends RowPressHandlers {
  /** Esta é a consulta sendo arrastada (fica marcada, D-65, item 2). */
  readonly dragging: boolean
}

/**
 * Linha que arrasta (`docs/design/arrastar.md`): cursor de pegar e, no toque,
 * sem seleção de texto nem menu de contexto ao segurar.
 */
const DRAGGABLE_CLASS =
  'cursor-grab pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]'

/**
 * Linha sendo arrastada (D-65, item 2): fundo cinza e contorno tracejado. Sem
 * `opacity`, que derrubaria o contraste do texto abaixo de 4,5:1 (o axe acusa
 * `color-contrast`, CA-278); `text-ink` sobre `bg-line-2` mantém o contraste.
 */
const DRAGGING_CLASS =
  'bg-line-2 outline-dashed outline-2 -outline-offset-2 outline-line-strong'

/** Classes completas por status (identidade.md): o Tailwind só gera o que vê escrito. */
const STATUS_PILL_CLASS: Readonly<Record<Status, string>> = {
  awaiting_confirmation:
    'text-status-awaiting-confirmation bg-status-awaiting-confirmation-soft',
  confirmed: 'text-status-confirmed bg-status-confirmed-soft',
  completed: 'text-status-completed bg-status-completed-soft',
  cancelled: 'text-status-cancelled bg-status-cancelled-soft',
  no_show: 'text-status-no-show bg-status-no-show-soft',
}

interface AppointmentRowProps {
  readonly appointment: Appointment
  readonly professional: Professional | undefined
  /** Etiqueta "horário passou" (decidida por `showsPastTag`). */
  readonly showPastTag: boolean
  /** Relógio lido quando o menu ⋯ abre (D-08). */
  readonly getNow: Clock
  /** Ação desta consulta salvando (D-27). */
  readonly pending: boolean
  readonly onAction: (appointment: Appointment, action: Action) => void
  /**
   * Presente só quando a linha pode ser arrastada (D-61, item 2). Só
   * ouvintes e classes: nenhum atributo novo na linha (D-66, item 2).
   */
  readonly drag?: RowDrag
}

/**
 * Uma consulta da lista do dia. No celular vira uma grade de 3 colunas (hora,
 * paciente com status embaixo, espaço do botão ⋯); no desktop, uma linha só.
 */
export function AppointmentRow({
  appointment,
  professional,
  showPastTag,
  getNow,
  pending,
  onAction,
  drag,
}: AppointmentRowProps) {
  const isCancelled = appointment.status === 'cancelled'
  const struck = isCancelled ? 'text-muted line-through' : 'text-ink'

  return (
    <li
      onPointerDown={drag?.onPointerDown}
      onMouseDown={drag?.onMouseDown}
      className={`grid grid-cols-[44px_1fr_44px] items-start gap-x-2.5 gap-y-1 border-b border-line-2 px-3 py-3 last:border-b-0 desktop:flex desktop:items-center desktop:gap-3.5 desktop:px-4 ${
        drag ? DRAGGABLE_CLASS : ''
      } ${drag?.dragging ? DRAGGING_CLASS : ''}`}
    >
      <span
        className={`font-mono text-body-sm font-medium desktop:w-11 desktop:shrink-0 ${struck}`}
      >
        {formatClinicTime(Date.parse(appointment.start))}
      </span>

      <span
        aria-hidden="true"
        className="hidden size-7.5 shrink-0 place-items-center rounded-full border border-dashed border-faint font-mono text-micro text-muted desktop:grid"
      >
        {patientInitials(appointment.patientName)}
      </span>

      <div className="min-w-0 desktop:flex-1">
        <p className={`truncate font-medium ${struck}`}>
          {appointment.patientName}
        </p>
        {professional && (
          <p className="truncate text-caption text-muted">
            {professional.name} · {professional.specialty}
          </p>
        )}
      </div>

      {/* Celular: status e etiqueta embaixo do nome. Desktop: viram itens da linha. */}
      <div className="col-start-2 flex flex-wrap items-center gap-1.5 desktop:contents">
        {showPastTag && (
          <span className="order-last rounded-tag border border-line px-1.5 font-mono text-micro whitespace-nowrap text-muted desktop:order-none">
            horário passou
          </span>
        )}
        <span
          className={`rounded-full px-2.5 py-0.5 text-caption whitespace-nowrap ${STATUS_PILL_CLASS[appointment.status]}`}
        >
          {STATUS_LABEL[appointment.status]}
        </span>
        {/* D-27: a pílula já mostra o status novo; este aviso diz que ainda
            não foi salvo. */}
        {pending && (
          <span className="text-caption whitespace-nowrap text-muted">
            Salvando…
          </span>
        )}
      </div>

      {/* Mesmo lugar e tamanho do espaço reservado na fase 3. */}
      <ActionMenu
        appointment={appointment}
        getNow={getNow}
        pending={pending}
        onAction={(action) => onAction(appointment, action)}
        // O ⋯ não arrasta: cursor normal mesmo numa linha que arrasta.
        className="col-start-3 row-start-1 cursor-default"
      />
    </li>
  )
}
