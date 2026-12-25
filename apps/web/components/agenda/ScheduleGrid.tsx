'use client'

/**
 * Card da grade de horários da semana (D-69 a D-72, D-78;
 * docs/design/grade-de-horarios.md). Só mostra: as posições, as contagens e os
 * textos chegam prontos da tela ou de `lib/`.
 *
 * Estrutura acessível (D-78): sem `role="grid"`, porque não há navegação por
 * setas. Cada dia é uma `section` com um `h3`; os blocos ficam numa `ul`, na
 * ordem da D-15, e o dia sem blocos não tem lista. Horas, linhas, faixas e a
 * linha de "agora" ficam fora da leitura.
 *
 * Durante o arraste (D-75), as faixas onde a consulta não pode começar ficam
 * listradas e a prévia aparece no encaixe. Nada disso muda nomes acessíveis
 * nem regiões vivas (D-75, item 4).
 */
import { useEffect, useId, useRef, useState, type Ref } from 'react'
import {
  appointmentNoun,
  dayOfMonthLabel,
  formatColumnName,
  formatDayCount,
  weekdayShort,
  type DayCount,
} from '@/lib/agenda-view'
import type { Clock } from '@/lib/clock'
import type { RowPressHandlers } from '@/hooks/useAppointmentDrag'
import type { DragSlotState, ScheduleSlotTarget } from '@/lib/drag-target'
import { holidayName, isClinicClosed } from '@/lib/holidays'
import { SLOT_MINUTES } from '@/lib/clinic-hours'
import {
  nowLinePosition,
  scheduleSlots,
  type BlockLayout,
  type HourRange,
  type ScheduleSlot,
} from '@/lib/schedule-layout'
import type { Action, Appointment, Professional } from '@/lib/types'
import type { DayKey } from '@/lib/week'
import { ScheduleBlock, SLOT_HEIGHT_PX } from './ScheduleBlock'
import { secondaryButtonClass } from './styles'

/** A linha de "agora" relê o relógio da tela a cada minuto (D-69, item 5). */
const NOW_LINE_REFRESH_MS = 60_000

/** Estado da semana: chegou, falhou sem dados ou ainda carrega. */
export type ScheduleStatus = 'ready' | 'error' | 'loading'

/** Uma consulta sendo arrastada na grade (D-74, D-75). */
export interface ScheduleDrag {
  readonly appointment: Appointment
  /** Estado de cada faixa de cada dia, do começo do arraste. */
  readonly states: Readonly<
    Record<DayKey, Readonly<Record<string, DragSlotState>>>
  >
  /** Faixa onde o topo do bloco cai agora, ou `null` fora das colunas. */
  readonly over: ScheduleSlotTarget | null
}

/**
 * Aviso sem blocos: o da semana no desktop (D-69, item 7), só com o título; o
 * da lista do dia no celular (D-76, item 2), com título e texto.
 */
export interface ScheduleEmpty {
  readonly title: string
  readonly text?: string
  /** Busca ou filtro ativo: o aviso traz "Limpar filtros". */
  readonly canClear: boolean
}

interface ScheduleGridProps {
  /** "Horários · 14 dez – 20 dez", ou "Horários · sex, 18 dez" no celular. */
  readonly title: string
  /** Título do card: recebe o foco quando o elemento com foco some (D-69, item 8). */
  readonly titleRef?: Ref<HTMLHeadingElement>
  /**
   * As colunas: de segunda a domingo no desktop, ou só o dia mostrado no
   * celular (D-76, item 1). Só elas vão para o DOM.
   */
  readonly days: readonly DayKey[]
  readonly today: DayKey
  /** Relógio da tela, para a linha de "agora". */
  readonly getNow: Clock
  readonly status: ScheduleStatus
  /** Faixa de horas da semana (`weekHourRange`). */
  readonly range: HourRange
  /** Blocos visíveis de cada dia (`layoutWeek`); vazio enquanto carrega. */
  readonly blocksByDay: ReadonlyMap<DayKey, readonly BlockLayout[]>
  /** Contagem do topo de cada coluna (D-13). */
  readonly countOf: (day: DayKey) => DayCount
  readonly professionalsById: ReadonlyMap<string, Professional>
  readonly isPending: (appointment: Appointment) => boolean
  /** `null` quando há blocos, ou enquanto carrega ou com erro. */
  readonly empty: ScheduleEmpty | null
  readonly onClearFilters: () => void
  /** "Tentar de novo"; recebe o botão, para a tela cuidar do foco quando ele sumir. */
  readonly onRetry: (button: HTMLElement) => void
  /** Ação escolhida no menu ⋯ de um bloco (D-73). */
  readonly onAction: (appointment: Appointment, action: Action) => void
  /** Ouvintes do gesto, só para o bloco que pode ser arrastado (D-74, item 1). */
  readonly dragOf: (appointment: Appointment) => RowPressHandlers | undefined
  readonly drag: ScheduleDrag | null
  /** Contém os corpos das colunas, onde o gesto procura a faixa sob o ponteiro. */
  readonly gridRef?: Ref<HTMLDivElement>
}

export function ScheduleGrid({
  title,
  titleRef,
  days,
  today,
  getNow,
  status,
  range,
  blocksByDay,
  countOf,
  professionalsById,
  isPending,
  empty,
  onClearFilters,
  onRetry,
  onAction,
  dragOf,
  drag,
  gridRef,
}: ScheduleGridProps) {
  const titleId = useId()
  const now = useMinuteClock(getNow)
  const nowLine = nowLinePosition(now, days, range)
  const slots = scheduleSlots(range)

  return (
    // Sem `overflow-hidden`: ele cortaria o anel de foco dos blocos.
    <section
      aria-labelledby={titleId}
      aria-busy={status === 'loading' || undefined}
      className="rounded-card border border-line bg-card"
    >
      <div className="border-b border-line px-4 py-3.5">
        <h2
          ref={titleRef}
          id={titleId}
          tabIndex={-1}
          className="text-title-sm font-semibold"
        >
          {title}
        </h2>
      </div>

      {/* Acima da grade, que continua desenhada (D-69, itens 7 e 8). */}
      {status === 'error' && <ScheduleErrorBlock onRetry={onRetry} />}
      {empty && (
        <ScheduleEmptyBlock empty={empty} onClearFilters={onClearFilters} />
      )}

      {/* Duas linhas: os topos e os corpos. Cada dia ocupa as duas com
          `grid-rows-subgrid`, para os topos terem a mesma altura. */}
      <div
        ref={gridRef}
        className="grid"
        style={{
          gridTemplateColumns: `48px repeat(${days.length}, minmax(0, 1fr))`,
        }}
      >
        <div aria-hidden="true" className="col-start-1 row-start-1" />
        <HourLabels slots={slots} />
        {days.map((day, index) => (
          <DayColumn
            key={day}
            day={day}
            today={today}
            count={countOf(day)}
            slots={slots}
            blocks={blocksByDay.get(day) ?? []}
            nowTop={nowLine?.day === day ? nowLine.top : null}
            isLast={index === days.length - 1}
            professionalsById={professionalsById}
            isPending={isPending}
            getNow={getNow}
            onAction={onAction}
            dragOf={dragOf}
            drag={drag}
            range={range}
          />
        ))}
      </div>
    </section>
  )
}

/**
 * O relógio da tela relido a cada minuto. A linha de "agora" anda sozinha,
 * sem a tela inteira desenhar de novo.
 */
function useMinuteClock(getNow: Clock): Date {
  const [now, setNow] = useState(getNow)
  // O relógio de cada renderização, sem reiniciar o intervalo.
  const latestGetNow = useRef(getNow)
  useEffect(() => {
    latestGetNow.current = getNow
  })
  useEffect(() => {
    const id = setInterval(
      () => setNow(latestGetNow.current()),
      NOW_LINE_REFRESH_MS,
    )
    return () => clearInterval(id)
  }, [])
  return now
}

/** Linha de cada faixa: mais forte na hora cheia, fraca na meia hora. */
function slotLineClass(slot: ScheduleSlot): string {
  return slot.fullHour ? 'border-line' : 'border-line-2'
}

/** Coluna de horas: um rótulo por faixa, logo abaixo da linha em que ela começa. */
function HourLabels({ slots }: { readonly slots: readonly ScheduleSlot[] }) {
  return (
    <div aria-hidden="true" className="col-start-1 row-start-2">
      {slots.map((slot) => (
        <div
          key={slot.time}
          data-schedule-hour={slot.time}
          className={`h-[48px] border-t pt-[2px] pr-1.5 text-right font-mono text-caption text-muted ${slotLineClass(slot)}`}
        >
          {slot.time}
        </div>
      ))}
    </div>
  )
}

interface DayColumnProps {
  readonly day: DayKey
  readonly today: DayKey
  readonly count: DayCount
  readonly slots: readonly ScheduleSlot[]
  readonly blocks: readonly BlockLayout[]
  /** Altura da linha de "agora", em faixas; `null` fora de hoje. */
  readonly nowTop: number | null
  /** Última coluna: o canto de baixo acompanha o do card. */
  readonly isLast: boolean
  readonly professionalsById: ReadonlyMap<string, Professional>
  readonly isPending: (appointment: Appointment) => boolean
  readonly getNow: Clock
  readonly onAction: (appointment: Appointment, action: Action) => void
  readonly dragOf: (appointment: Appointment) => RowPressHandlers | undefined
  readonly drag: ScheduleDrag | null
  readonly range: HourRange
}

/** Um dia: o topo (o `h3` da seção) e o corpo com faixas e blocos. */
function DayColumn({
  day,
  today,
  count,
  slots,
  blocks,
  nowTop,
  isLast,
  professionalsById,
  isPending,
  getNow,
  onAction,
  dragOf,
  drag,
  range,
}: DayColumnProps) {
  const headingId = useId()
  // Domingo e feriado: o dia inteiro em cinza, com o motivo escrito no topo
  // (D-69, item 4). As consultas marcadas nele aparecem normais.
  const closed = isClinicClosed(day)
  const closedFill = closed ? 'bg-line-2' : ''
  // Durante o arraste, o estado de cada faixa deste dia (D-75, item 3).
  const slotStates = drag?.states[day]
  const preview =
    drag && drag.over?.day === day
      ? { appointment: drag.appointment, time: drag.over.time }
      : null
  const previewState = preview && slotStates?.[preview.time]

  return (
    <section
      aria-labelledby={headingId}
      className="row-span-2 row-start-1 grid min-w-0 grid-rows-subgrid border-l border-line"
    >
      <ColumnTop
        id={headingId}
        day={day}
        today={today}
        count={count}
        className={closedFill}
      />
      {/* Última coluna: o card não usa `overflow-hidden` (cortaria o anel de
          foco), então o próprio corpo arredonda o canto de baixo à direita,
          para o cinza do dia fechado não sair do card. As faixas, por dentro,
          cortam as listras no mesmo canto. */}
      <div
        data-schedule-day={day}
        className={`relative ${closedFill} ${isLast ? 'rounded-br-card' : ''}`}
      >
        <div
          aria-hidden="true"
          className={isLast ? 'overflow-hidden rounded-br-card' : undefined}
        >
          {slots.map((slot) => (
            <div
              key={slot.time}
              data-schedule-slot={slot.time}
              // Fora do atendimento sempre; no arraste, também onde a
              // consulta não pode começar. A mesma listra para "aqui não dá".
              className={`h-[48px] border-t ${slotLineClass(slot)} ${
                slot.outsideClinicHours ||
                slotStates?.[slot.time]?.kind === 'invalid'
                  ? 'bg-unavailable'
                  : ''
              }`}
            />
          ))}
        </div>
        {nowTop !== null && <NowLine top={nowTop} />}
        {blocks.length > 0 && (
          <ul className="absolute inset-0">
            {blocks.map((layout) => (
              <li key={layout.appointment.id}>
                <ScheduleBlock
                  layout={layout}
                  professionalName={
                    professionalsById.get(layout.appointment.professionalId)
                      ?.name ?? 'o profissional'
                  }
                  saving={isPending(layout.appointment)}
                  getNow={getNow}
                  onAction={(action) => onAction(layout.appointment, action)}
                  pressHandlers={dragOf(layout.appointment)}
                  dragging={drag?.appointment.id === layout.appointment.id}
                />
              </li>
            ))}
          </ul>
        )}
        {/* Na origem não há prévia: soltar ali não faz nada (D-75, item 2). */}
        {preview && previewState && previewState.kind !== 'origin' && (
          <DropPreview
            appointment={preview.appointment}
            time={preview.time}
            valid={previewState.kind === 'valid'}
            range={range}
          />
        )}
      </div>
    </section>
  )
}

/** Minutos desde a meia-noite de um "HH:mm". */
function minutesOf(time: string): number {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

/**
 * Prévia do encaixe (D-75, item 2; spec, "Prévia"): no horário da faixa, com
 * a altura da duração e a largura toda da coluna. Válida, mostra
 * "{novo horário} · {paciente}"; inválida, listrada com "Indisponível". Fora
 * da leitura: o resultado é anunciado pelos avisos de sempre (D-75, item 4).
 */
function DropPreview({
  appointment,
  time,
  valid,
  range,
}: {
  readonly appointment: Appointment
  readonly time: string
  readonly valid: boolean
  readonly range: HourRange
}) {
  const slotsFromTop = (minutesOf(time) - range.startMinute) / SLOT_MINUTES
  const slotsTall = appointment.durationMinutes / SLOT_MINUTES
  return (
    <div
      data-schedule-preview=""
      aria-hidden="true"
      style={{
        top: `${slotsFromTop * SLOT_HEIGHT_PX}px`,
        height: `${slotsTall * SLOT_HEIGHT_PX}px`,
      }}
      className={`@container pointer-events-none absolute inset-x-0 z-20 overflow-hidden rounded-tag border-2 px-1 py-[2px] text-caption font-medium shadow-menu ${
        valid
          ? 'border-accent bg-accent-soft text-ink'
          : 'border-line-strong bg-card bg-unavailable'
      }`}
    >
      {valid ? (
        <span className="block truncate">
          {time} · {appointment.patientName}
        </span>
      ) : (
        // Fundo de cartão atrás do texto, para ele não ficar sobre a listra.
        <span className="bg-card text-muted @max-[76px]:text-micro @max-[76px]:tracking-tight">
          Indisponível
        </span>
      )}
    </div>
  )
}

/**
 * Contagem visível no topo: "4 consultas", "Nenhuma", "…" carregando e "—"
 * com erro. Na coluna estreita, a palavra sai da vista e fica o número.
 */
function ColumnCount({ count }: { readonly count: DayCount }) {
  if (typeof count === 'number' && count > 0) {
    return (
      <>
        {count}
        <span className="@max-[76px]:hidden"> {appointmentNoun(count)}</span>
      </>
    )
  }
  return formatDayCount(count)
}

/**
 * Topo da coluna (spec, "Topo das colunas"). Não é botão. O texto visível
 * fica fora da leitura, e o nome inteiro da D-78, item 1, vai num `sr-only`:
 * "Sexta, 18 de dezembro, 1 consulta, hoje".
 */
function ColumnTop({
  id,
  day,
  today,
  count,
  className,
}: {
  readonly id: string
  readonly day: DayKey
  readonly today: DayKey
  readonly count: DayCount
  readonly className: string
}) {
  const holiday = holidayName(day)
  const closedReason = holiday ?? (isClinicClosed(day) ? 'Sem atendimento' : '')
  return (
    <h3
      id={id}
      // No celular há uma coluna só, larga: os itens ficam em linha (spec,
      // "Topo das colunas").
      className={`@container flex min-w-0 flex-col items-center px-[2px] py-2 text-center max-desktop:flex-row max-desktop:flex-wrap max-desktop:justify-center max-desktop:gap-x-2 ${className}`}
    >
      <span aria-hidden="true">
        {/* Em minúsculas no DOM e em maiúsculas pelo CSS, como na faixa. */}
        <span className="font-mono text-eyebrow text-muted uppercase">
          {weekdayShort(day)}
        </span>{' '}
        <span className="text-body font-semibold text-ink">
          {dayOfMonthLabel(day)}
        </span>
      </span>
      {day === today && (
        <span
          aria-hidden="true"
          className="max-w-full truncate font-mono text-eyebrow text-accent-ink uppercase"
        >
          hoje
        </span>
      )}
      {/* Nada passa da borda da coluna: o que não cabe termina em "…". */}
      <span
        aria-hidden="true"
        className="max-w-full truncate text-caption text-muted"
      >
        <ColumnCount count={count} />
      </span>
      {closedReason && (
        // Exceção ao mínimo de 12px na coluna estreita, como a do arraste.
        <span
          aria-hidden="true"
          className="max-w-full text-caption break-words text-muted @max-[76px]:text-micro @max-[76px]:tracking-tight"
        >
          {closedReason}
        </span>
      )}
      <span className="sr-only">{formatColumnName(day, count, today)}</span>
    </h3>
  )
}

/** Linha de "agora", por cima dos blocos para não sumir durante uma consulta. */
function NowLine({ top }: { readonly top: number }) {
  return (
    <div
      data-schedule-now=""
      data-top={top}
      aria-hidden="true"
      style={{ top: `${top * SLOT_HEIGHT_PX}px` }}
      className="pointer-events-none absolute inset-x-0 z-10 h-[2px] -translate-y-1/2 bg-accent"
    >
      <span className="absolute -top-[3px] -left-[3px] size-[8px] rounded-full bg-accent" />
    </div>
  )
}

function ScheduleEmptyBlock({
  empty,
  onClearFilters,
}: {
  readonly empty: ScheduleEmpty
  readonly onClearFilters: () => void
}) {
  return (
    <div className="flex flex-col items-center gap-2 border-b border-line px-4 py-6 text-center">
      <p className="font-medium text-ink-2">{empty.title}</p>
      {empty.text && <p className="text-muted">{empty.text}</p>}
      {empty.canClear && (
        <button
          type="button"
          className={secondaryButtonClass}
          onClick={onClearFilters}
        >
          Limpar filtros
        </button>
      )}
    </div>
  )
}

/** Erro ao buscar a semana (D-69, item 8): o mesmo texto do card do dia. */
function ScheduleErrorBlock({
  onRetry,
}: {
  readonly onRetry: (button: HTMLElement) => void
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-1 border-b border-line px-4 py-6 text-center"
    >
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
