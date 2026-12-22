'use client'

/**
 * Card da visão do mês (D-50 a D-52, D-55, D-56; docs/design/visao-do-mes.md):
 * título, total, a grade (desktop) e a lista dos dias com consultas
 * (celular). Só mostra: as contagens, o total e os textos chegam prontos da
 * tela, que os tira de `lib/`.
 */
import {
  useEffect,
  useId,
  useState,
  type KeyboardEvent,
  type Ref,
  type RefObject,
} from 'react'
import {
  appointmentNoun,
  dayOfMonthLabel,
  formatAppointmentCount,
  formatDayCountSpoken,
  formatWeekdayAndDay,
  monthLong,
  weekdayLong,
  weekdayShort,
  type DayCount,
} from '@/lib/agenda-view'
import { holidayName, isClinicClosed } from '@/lib/holidays'
import { monthGridTarget } from '@/lib/month-view'
import { isSameMonth, weekDays, type DayKey } from '@/lib/week'
import { SkeletonRows } from './AppointmentList'
import { secondaryButtonClass } from './styles'

/** Estado do mês: todas as semanas chegaram, alguma falhou ou alguma carrega. */
export type MonthStatus = 'ready' | 'error' | 'loading'

interface MonthCardProps {
  /** Qualquer dia do mês mostrado: o `dia` da URL. */
  readonly month: DayKey
  /** Segundas das linhas da grade (`monthWeeks`). */
  readonly weeks: readonly DayKey[]
  readonly today: DayKey
  /** "Consultas · dezembro de 2026". */
  readonly title: string
  readonly status: MonthStatus
  /** Alguma semana ainda carrega (`aria-busy` da grade). */
  readonly busy: boolean
  /** Contagem de cada dia da grade (D-50, itens 2 e 3). */
  readonly countOf: (day: DayKey) => DayCount
  /** Dias da lista do celular (`monthDaysWithAppointments`, D-55, item 1). */
  readonly listDays: readonly DayKey[]
  /** "5 consultas no mês"; `null` enquanto o total não está completo. */
  readonly totalText: string | null
  /** Texto do mês sem consultas (D-56, item 3); `null` quando há consultas. */
  readonly emptyText: string | null
  /** Título do card: recebe o foco quando o elemento com foco some (D-52, item 5). */
  readonly titleRef?: Ref<HTMLHeadingElement>
  /** A grade: nela ← e → são das células, não dos atalhos (D-52, item 4). */
  readonly gridRef: RefObject<HTMLDivElement | null>
  /**
   * Dia que deve receber o foco quando a grade mostrar o mês dele (PageUp,
   * PageDown e T com o foco na grade, D-52, itens 2 e 5).
   */
  readonly focusRequest: DayKey | null
  readonly onFocusRequestDone: () => void
  /** Clique, Enter ou Espaço num dia (D-49, item 5). */
  readonly onOpenDay: (day: DayKey, button: HTMLElement) => void
  /** PageUp e PageDown: troca de mês e foca `day` no mês novo. */
  readonly onMonthStep: (step: -1 | 1, day: DayKey) => void
  /**
   * "Tentar de novo": busca de novo só as semanas que falharam. Recebe o
   * botão, para a tela levar o foco ao título quando ele sumir (D-56, item 2).
   */
  readonly onRetry: (button: HTMLElement) => void
}

export function MonthCard({
  month,
  weeks,
  today,
  title,
  status,
  busy,
  countOf,
  listDays,
  totalText,
  emptyText,
  titleRef,
  gridRef,
  focusRequest,
  onFocusRequestDone,
  onOpenDay,
  onMonthStep,
  onRetry,
}: MonthCardProps) {
  const titleId = useId()

  return (
    <section
      aria-labelledby={titleId}
      className="rounded-card border border-line bg-card"
    >
      <div className="flex flex-col gap-2 border-b border-line px-4 py-3.5 desktop:flex-row desktop:items-center desktop:justify-between">
        <h2
          ref={titleRef}
          id={titleId}
          tabIndex={-1}
          className="text-title-sm font-semibold"
        >
          {title}
        </h2>
        {totalText && <p className="text-caption text-muted">{totalText}</p>}
        {/* No celular o vazio aparece no bloco no lugar da lista (abaixo). */}
        {emptyText && (
          <p className="hidden text-caption text-muted desktop:block">
            {emptyText}
          </p>
        )}
      </div>

      {/* Um bloco só para as duas larguras: acima da grade no desktop e no
          lugar da lista no celular (D-56, item 2). */}
      {status === 'error' && <MonthErrorBlock onRetry={onRetry} />}

      <MonthGrid
        month={month}
        weeks={weeks}
        today={today}
        titleId={titleId}
        busy={busy}
        countOf={countOf}
        gridRef={gridRef}
        focusRequest={focusRequest}
        onFocusRequestDone={onFocusRequestDone}
        onOpenDay={onOpenDay}
        onMonthStep={onMonthStep}
      />

      {/* Celular (D-55): só uma das duas, grade ou lista, existe em cada
          largura; `display: none` tira a outra da árvore de acessibilidade. */}
      <div className="desktop:hidden">
        {status === 'loading' && <SkeletonRows />}
        {status === 'ready' && listDays.length > 0 && (
          <ul aria-labelledby={titleId}>
            {listDays.map((day) => (
              <MonthListItem
                key={day}
                day={day}
                today={today}
                count={countOf(day)}
                onOpenDay={onOpenDay}
              />
            ))}
          </ul>
        )}
        {status === 'ready' && emptyText && (
          <div className="flex flex-col items-center gap-1 px-4 py-12 text-center">
            <span aria-hidden="true" className="text-[28px] text-faint">
              ○
            </span>
            <p className="font-medium text-ink-2">{emptyText}</p>
          </div>
        )}
      </div>
    </section>
  )
}

/** Contagem visível na célula: "4 consultas"; zero não mostra nada (D-50, item 3). */
function visibleCount(count: DayCount): string | null {
  if (count === 'loading') return '…'
  if (count === 'unavailable') return '—'
  return count === 0 ? null : formatAppointmentCount(count)
}

/**
 * Texto como se vê e como se ouve. Quando os dois diferem (zero não mostra
 * nada e se ouve "nenhuma consulta"; "…" se ouve "carregando"), o visível sai
 * da leitura e entra a versão falada, como na faixa de dias. A vírgula que
 * separa o próximo pedaço do nome vai junto da versão falada: num elemento
 * próprio, depois de um item de grid, o Chrome lê um espaço antes dela.
 */
function Spoken({
  visible,
  spoken,
}: {
  readonly visible: string | null
  readonly spoken: string
}) {
  if (visible === spoken) return visible
  return (
    <>
      {visible && <span aria-hidden="true">{visible}</span>}
      <span className="sr-only">{spoken}</span>
    </>
  )
}

/** Contagem do dia, com a vírgula do pedaço seguinte quando há (`more`). */
function CountText({
  count,
  more,
}: {
  readonly count: DayCount
  readonly more: boolean
}) {
  return (
    <Spoken
      visible={visibleCount(count)}
      spoken={`${formatDayCountSpoken(count)}${more ? ',' : ''}`}
    />
  )
}

/**
 * Contagem da célula da grade. Na célula estreita (conteúdo com menos de
 * 60 px, de 760 px até uns 880 px de janela), "consultas" não cabe na linha:
 * aí só o número aparece, e a palavra some da vista pela consulta de contêiner
 * do botão (`@container`). A leitura é sempre a versão falada inteira
 * ("4 consultas"), que contém o que se vê nas duas larguras (WCAG 2.5.3).
 */
function CellCountText({
  count,
  more,
}: {
  readonly count: DayCount
  readonly more: boolean
}) {
  if (typeof count !== 'number' || count === 0) {
    return <CountText count={count} more={more} />
  }
  return (
    <>
      <span aria-hidden="true">
        {count}
        <span className="@max-[3.75rem]:hidden"> {appointmentNoun(count)}</span>
      </span>
      <span className="sr-only">
        {formatDayCountSpoken(count)}
        {more ? ',' : ''}
      </span>
    </>
  )
}

/**
 * Rótulo "HOJE": no DOM em minúsculas, em maiúsculas pelo CSS, como na faixa.
 * `more`: vem o feriado depois, e a vírgula entra na leitura.
 * `hideWhenNarrow` (célula da grade): na célula estreita (conteúdo com menos
 * de 60 px) "HOJE" não cabe ao lado do número e some da vista, como a palavra
 * "consultas"; hoje continua marcado pela borda escura e pelo
 * `aria-current="date"`, e a leitura continua dizendo "hoje".
 */
function TodayTag({
  className,
  more,
  hideWhenNarrow = false,
}: {
  readonly className: string
  readonly more: boolean
  readonly hideWhenNarrow?: boolean
}) {
  const spoken = more ? 'hoje,' : 'hoje'
  if (hideWhenNarrow) {
    return (
      <span
        className={`font-mono text-micro text-accent-ink uppercase ${className}`}
      >
        <span aria-hidden="true" className="@max-[3.75rem]:hidden">
          hoje
        </span>
        <span className="sr-only">{spoken}</span>
      </span>
    )
  }
  return (
    <span
      className={`font-mono text-micro text-accent-ink uppercase ${className}`}
    >
      <Spoken visible="hoje" spoken={spoken} />
    </span>
  )
}

interface MonthGridProps {
  readonly month: DayKey
  readonly weeks: readonly DayKey[]
  readonly today: DayKey
  readonly titleId: string
  readonly busy: boolean
  readonly countOf: (day: DayKey) => DayCount
  readonly gridRef: RefObject<HTMLDivElement | null>
  readonly focusRequest: DayKey | null
  readonly onFocusRequestDone: () => void
  readonly onOpenDay: (day: DayKey, button: HTMLElement) => void
  readonly onMonthStep: (step: -1 | 1, day: DayKey) => void
}

/**
 * Grade no padrão do WAI-ARIA (APG "Grid" e "Date Picker Dialog"): uma linha
 * de cabeçalho e uma linha por semana, cada dia um botão dentro de um
 * `gridcell`. Tabindex móvel: só um dia tem `tabindex="0"`, então a grade
 * inteira é uma parada de Tab (D-52, item 1).
 */
function MonthGrid({
  month,
  weeks,
  today,
  titleId,
  busy,
  countOf,
  gridRef,
  focusRequest,
  onFocusRequestDone,
  onOpenDay,
  onMonthStep,
}: MonthGridProps) {
  const monthKey = month.slice(0, 7)
  // Dia da parada de Tab: o `dia` da URL ao entrar e, depois, o último dia
  // focado, enquanto o mês não muda. Ao trocar de mês, volta para o `dia`
  // (ajuste de estado durante a renderização, sem efeito).
  const [roving, setRoving] = useState({ monthKey, day: month })
  if (roving.monthKey !== monthKey) {
    setRoving({ monthKey, day: month })
  }
  const tabStop = roving.monthKey === monthKey ? roving.day : month

  function buttonOf(day: DayKey): HTMLElement | null {
    return (
      gridRef.current?.querySelector<HTMLElement>(`[data-day="${day}"]`) ?? null
    )
  }

  // Foco pedido para um dia do mês novo: espera a grade mostrar esse mês (a
  // URL chega numa renderização seguinte).
  useEffect(() => {
    if (focusRequest === null || !isSameMonth(focusRequest, month)) return
    buttonOf(focusRequest)?.focus()
    onFocusRequestDone()
  })

  // A regra de cada tecla está em `monthGridTarget` (lib/month-view.ts):
  // → ← andam um dia, ↓ ↑ uma semana, Home e End vão à segunda e ao domingo
  // da linha, e na borda o foco fica onde está. PageUp e PageDown trocam de
  // mês. Enter e Espaço não são tratados aqui: são o clique do próprio botão.
  // Toda tecla da grade chama `preventDefault`, para a página não rolar e
  // para os atalhos (que ouvem no documento) não tratarem a mesma tecla.
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const focused =
      event.target instanceof HTMLElement
        ? event.target.closest<HTMLElement>('[data-day]')?.dataset.day
        : undefined
    if (!focused) return
    const target = monthGridTarget(month, focused, event)
    if (!target) return
    event.preventDefault()
    if (target.kind === 'focus') buttonOf(target.day)?.focus()
    else onMonthStep(target.step, target.day)
  }

  return (
    <div
      ref={gridRef}
      role="grid"
      aria-labelledby={titleId}
      aria-busy={busy || undefined}
      onKeyDown={handleKeyDown}
      className="hidden flex-col gap-1.5 p-3 desktop:flex"
    >
      <div role="row" className="grid grid-cols-7 gap-1.5">
        {weekDays(weeks[0]).map((day) => (
          <div
            key={day}
            role="columnheader"
            className="px-2 font-mono text-eyebrow text-muted uppercase"
          >
            <span aria-hidden="true">{weekdayShort(day)}</span>
            <span className="sr-only">{weekdayLong(day)}</span>
          </div>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week} role="row" className="grid grid-cols-7 gap-1.5">
          {weekDays(week).map((day) => (
            <div key={day} role="gridcell" className="min-w-0">
              <MonthDayButton
                day={day}
                inMonth={isSameMonth(day, month)}
                today={today}
                count={countOf(day)}
                tabStop={day === tabStop}
                onFocus={() => setRoving({ monthKey, day })}
                onOpenDay={onOpenDay}
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

interface MonthDayButtonProps {
  readonly day: DayKey
  readonly inMonth: boolean
  readonly today: DayKey
  readonly count: DayCount
  readonly tabStop: boolean
  readonly onFocus: () => void
  readonly onOpenDay: (day: DayKey, button: HTMLElement) => void
}

/**
 * Célula do dia (spec, "Célula (dia)"). O nome acessível vem do conteúdo, sem
 * `aria-label`: o texto visível mais pedaços `sr-only`, na ordem da frase da
 * D-50, item 7 ("Sexta, 18 de dezembro, 1 consulta, hoje, feriado: Natal").
 * Assim o nome contém o que está escrito (WCAG 2.5.3). A ordem visual é outra
 * ("HOJE" ao lado do número): quem a decide é a grade do CSS, não o DOM. O
 * botão é `relative` para os `sr-only` (absolutos) ficarem presos nele.
 */
function MonthDayButton({
  day,
  inMonth,
  today,
  count,
  tabStop,
  onFocus,
  onOpenDay,
}: MonthDayButtonProps) {
  const isToday = day === today
  const closed = isClinicClosed(day)
  const holiday = holidayName(day)
  return (
    <button
      type="button"
      data-day={day}
      data-outside-month={inMonth ? undefined : true}
      data-closed={closed ? true : undefined}
      tabIndex={tabStop ? 0 : -1}
      aria-current={isToday ? 'date' : undefined}
      onFocus={onFocus}
      onClick={(event) => onOpenDay(day, event.currentTarget)}
      className={[
        '@container relative grid min-h-20 w-full grid-cols-[auto_minmax(0,1fr)] content-start items-baseline gap-x-1.5 gap-y-0.5 rounded-control border px-2 py-1.5 text-left hover:border-faint',
        closed ? 'border-dashed bg-surface' : 'bg-card',
        isToday ? 'border-ink' : 'border-line',
      ].join(' ')}
    >
      {/* Os espaços entre os pedaços não aparecem (filhos de grid só com
          espaço são ignorados), mas separam as palavras no nome. */}
      <span className="sr-only">{weekdayLong(day)},</span>{' '}
      <span
        className={`col-start-1 row-start-1 text-body ${inMonth ? 'font-semibold' : 'text-muted'}`}
      >
        {dayOfMonthLabel(day)}
      </span>{' '}
      <span className="sr-only">de {monthLong(day)},</span>{' '}
      <span
        className={`col-span-2 row-start-2 text-caption font-medium ${
          typeof count === 'number' && inMonth ? 'text-ink-2' : 'text-muted'
        }`}
      >
        <CellCountText count={count} more={isToday || holiday !== undefined} />
      </span>
      {isToday && (
        <>
          {' '}
          <TodayTag
            className="col-start-2 row-start-1"
            more={holiday !== undefined}
            hideWhenNarrow
          />
        </>
      )}
      {holiday && (
        <>
          {' '}
          <span className="sr-only">feriado:</span>{' '}
          <span className="col-span-2 row-start-3 truncate text-caption text-muted">
            {holiday}
          </span>
        </>
      )}
    </button>
  )
}

/**
 * Item da lista do celular (D-55, item 2): "Quarta, 16" e "4 consultas". O
 * nome é o da célula (D-50, item 7), montado do conteúdo como nela: começa
 * pelo texto visível ("Quarta, 16") e um pedaço `sr-only` completa o mês, que
 * na tela já está no título do card (WCAG 2.5.3).
 */
function MonthListItem({
  day,
  today,
  count,
  onOpenDay,
}: {
  readonly day: DayKey
  readonly today: DayKey
  readonly count: DayCount
  readonly onOpenDay: (day: DayKey, button: HTMLElement) => void
}) {
  const isToday = day === today
  const holiday = holidayName(day)
  return (
    <li className="border-b border-line-2 last:border-b-0">
      <button
        type="button"
        aria-current={isToday ? 'date' : undefined}
        onClick={(event) => onOpenDay(day, event.currentTarget)}
        className="relative grid min-h-touch w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-1.5 px-4 py-3 text-left hover:bg-line-2"
      >
        <span className="col-start-1 row-start-1 font-medium">
          {formatWeekdayAndDay(day)}
        </span>{' '}
        <span className="sr-only">de {monthLong(day)},</span>{' '}
        <span className="col-start-3 row-span-2 row-start-1 pl-1.5 text-caption font-medium whitespace-nowrap text-ink-2">
          <CountText count={count} more={isToday || holiday !== undefined} />
        </span>
        {isToday && (
          <>
            {' '}
            <TodayTag
              className="col-start-2 row-start-1"
              more={holiday !== undefined}
            />
          </>
        )}
        {holiday && (
          <>
            {' '}
            <span className="sr-only">feriado:</span>{' '}
            <span className="col-span-2 row-start-2 truncate text-caption text-muted">
              {holiday}
            </span>
          </>
        )}
      </button>
    </li>
  )
}

/** Alguma semana falhou (D-56, item 2). Mesmas classes do erro do card do dia. */
function MonthErrorBlock({
  onRetry,
}: {
  readonly onRetry: (button: HTMLElement) => void
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-1 px-4 py-12 text-center desktop:py-6"
    >
      <span aria-hidden="true" className="text-[28px] text-red">
        !
      </span>
      <p className="font-medium text-red">
        Não foi possível carregar todas as consultas do mês
      </p>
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
