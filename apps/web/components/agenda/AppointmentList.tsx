import { useId, type Ref } from 'react'
import type { EmptyState } from '@/lib/agenda-view'
import type { Clock } from '@/lib/clock'
import type { Action, Appointment, Professional } from '@/lib/types'
import { AppointmentRow, type RowDrag } from './AppointmentRow'
import { secondaryButtonClass } from './styles'

const SKELETON_ROWS = 4

/** O que o card mostra no lugar da lista. */
export type ListState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'empty'; reason: EmptyState }
  | { kind: 'ready'; appointments: readonly Appointment[] }

interface AppointmentListProps {
  /** "Consultas · qua, 16 dez". */
  readonly title: string
  readonly state: ListState
  /** Pílulas do cabeçalho; `undefined` enquanto não há dados. */
  readonly summary: { confirmed: number; awaiting: number } | undefined
  readonly professionalsById: ReadonlyMap<string, Professional>
  readonly isPastTagShown: (appointment: Appointment) => boolean
  readonly onClearFilters: () => void
  /** "Tentar de novo"; recebe o botão, para a tela cuidar do foco quando ele sumir. */
  readonly onRetry: (button: HTMLElement) => void
  /** Título do card; recebe o foco quando a lista fica vazia após uma ação (D-19). */
  readonly titleRef?: Ref<HTMLHeadingElement>
  readonly getNow: Clock
  readonly isPending: (appointment: Appointment) => boolean
  readonly onAction: (appointment: Appointment, action: Action) => void
  /** O arraste de cada linha, ou `undefined` se ela não arrasta (D-61). */
  readonly dragOf?: (appointment: Appointment) => RowDrag | undefined
}

/** Card da lista do dia (spec, seção 5, e estados carregando, vazio e erro). */
export function AppointmentList({
  title,
  state,
  summary,
  professionalsById,
  isPastTagShown,
  onClearFilters,
  onRetry,
  titleRef,
  getNow,
  isPending,
  onAction,
  dragOf,
}: AppointmentListProps) {
  const titleId = useId()

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={state.kind === 'loading' ? true : undefined}
      className="rounded-card border border-line bg-card"
    >
      <div className="flex flex-col gap-2 border-b border-line px-4 py-3.5 desktop:flex-row desktop:flex-wrap desktop:items-center desktop:justify-between">
        <h2
          ref={titleRef}
          id={titleId}
          tabIndex={-1}
          className="text-title-sm font-semibold"
        >
          {title}
        </h2>
        {summary && (
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full border border-green-line bg-green-soft px-2.5 py-0.5 text-caption text-green">
              Confirmadas {summary.confirmed}
            </span>
            <span className="rounded-full border border-amber-line bg-amber-soft px-2.5 py-0.5 text-caption text-amber">
              Aguardando {summary.awaiting}
            </span>
          </div>
        )}
      </div>

      {state.kind === 'loading' && <SkeletonRows />}
      {state.kind === 'error' && <ErrorBlock onRetry={onRetry} />}
      {state.kind === 'empty' && (
        <EmptyBlock reason={state.reason} onClearFilters={onClearFilters} />
      )}
      {state.kind === 'ready' && (
        <ul>
          {state.appointments.map((appointment) => (
            <AppointmentRow
              key={appointment.id}
              appointment={appointment}
              professional={professionalsById.get(appointment.professionalId)}
              showPastTag={isPastTagShown(appointment)}
              getNow={getNow}
              pending={isPending(appointment)}
              onAction={onAction}
              drag={dragOf?.(appointment)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * Linhas-esqueleto. Não são uma lista: não há consultas para anunciar ainda.
 * Também ficam no lugar da lista de dias do mês no celular (D-56, item 1).
 */
export function SkeletonRows() {
  return (
    <div aria-hidden="true">
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <div
          key={index}
          className="flex items-center gap-3.5 border-b border-line-2 px-4 py-3 last:border-b-0"
        >
          <span className="h-4 w-11 animate-pulse rounded-tag bg-line-2" />
          <span className="h-4 flex-1 animate-pulse rounded-tag bg-line-2" />
          <span className="h-4 w-24 animate-pulse rounded-tag bg-line-2" />
        </div>
      ))}
    </div>
  )
}

/** Título e texto de cada vazio (tabela "Vazio" da spec). */
function emptyText(reason: EmptyState): { title: string; text: string } {
  switch (reason.kind) {
    case 'search':
      return {
        title: `Nenhuma consulta para “${reason.query}”`,
        text: 'Confira o nome ou limpe a busca.',
      }
    case 'filters':
      return {
        title: 'Nenhuma consulta com esses filtros',
        text: 'Troque o dia ou limpe os filtros para ver mais consultas.',
      }
    case 'holiday':
      return {
        title: `Feriado: ${reason.name}`,
        text: 'A clínica não atende neste dia.',
      }
    case 'sunday':
      return { title: 'Domingo', text: 'A clínica não atende neste dia.' }
    case 'no-appointments':
      return {
        title: 'Nenhuma consulta neste dia',
        text: 'Escolha outro dia na faixa acima.',
      }
  }
}

function EmptyBlock({
  reason,
  onClearFilters,
}: {
  reason: EmptyState
  onClearFilters: () => void
}) {
  const { title, text } = emptyText(reason)
  const canClear = reason.kind === 'search' || reason.kind === 'filters'
  return (
    <div className="flex flex-col items-center gap-1 px-4 py-12 text-center">
      <span aria-hidden="true" className="text-[28px] text-faint">
        ○
      </span>
      <p className="font-medium text-ink-2">{title}</p>
      <p className="text-muted">{text}</p>
      {canClear && (
        <button
          type="button"
          className={`${secondaryButtonClass} mt-3`}
          onClick={onClearFilters}
        >
          Limpar filtros
        </button>
      )}
    </div>
  )
}

function ErrorBlock({
  onRetry,
}: {
  readonly onRetry: (button: HTMLElement) => void
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-1 px-4 py-12 text-center"
    >
      <span aria-hidden="true" className="text-[28px] text-red">
        !
      </span>
      <p className="font-medium text-red">Não foi possível carregar a agenda</p>
      <p className="text-muted">Verifique a conexão e tente de novo.</p>
      <button
        type="button"
        className={`${secondaryButtonClass} mt-3`}
        onClick={(event) => onRetry(event.currentTarget)}
      >
        Tentar de novo
      </button>
    </div>
  )
}
