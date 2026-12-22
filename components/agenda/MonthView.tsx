'use client'

/**
 * Card da visão do mês (D-50 a D-52, D-56, D-57; docs/design/visao-do-mes.md):
 * título, total e a grade, a mesma nas duas larguras (no celular, um
 * calendário de 7 colunas com a legenda dos feriados embaixo). Só mostra: as
 * contagens, o total e os textos chegam prontos da tela ou de `lib/`.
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
  formatHolidayLegendItem,
  monthLong,
  weekdayInitial,
  weekdayLong,
  weekdayShort,
  type DayCount,
} from '@/lib/agenda-view'
import { holidayName, isClinicClosed } from '@/lib/holidays'
import { monthGridTarget, monthHolidays } from '@/lib/month-view'
import { isSameMonth, weekDays, type DayKey } from '@/lib/week'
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
  const holidays = monthHolidays(month)

  return (
    // No celular a grade encosta nas bordas do card: `overflow-hidden` faz os
    // cantos arredondados cortarem o fundo das células da ponta.
    <section
      aria-labelledby={titleId}
      className="rounded-card border border-line bg-card max-desktop:overflow-hidden"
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
        {/* O mesmo lugar nas duas larguras (D-56, item 3; D-57, item 6). */}
        {emptyText && <p className="text-caption text-muted">{emptyText}</p>}
      </div>

      {/* Acima da grade nas duas larguras (D-56, item 2; D-57, item 6). */}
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

      {/* Só no celular, onde o nome do feriado não cabe na célula (D-57,
          item 4). Mês sem feriado não tem legenda. */}
      {holidays.length > 0 && (
        <ul
          aria-label="Feriados do mês"
          className="border-t border-line px-4 py-3 text-caption text-muted desktop:hidden"
        >
          {holidays.map(({ day, name }) => (
            <li key={day}>{formatHolidayLegendItem(day, name)}</li>
          ))}
        </ul>
      )}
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
 * do botão (`@container`). No celular a palavra nunca aparece e o número fica
 * num selo, para não se confundir com a data (D-57, item 3); dia de outro mês
 * fica sem selo, esmaecido. A leitura é sempre a versão falada inteira
 * ("4 consultas"), que contém o que se vê em todas as larguras (WCAG 2.5.3).
 */
function CellCountText({
  count,
  more,
  inMonth,
}: {
  readonly count: DayCount
  readonly more: boolean
  readonly inMonth: boolean
}) {
  if (typeof count !== 'number' || count === 0) {
    return <CountText count={count} more={more} />
  }
  return (
    <>
      <span
        aria-hidden="true"
        className={
          inMonth
            ? 'max-desktop:rounded-tag max-desktop:bg-accent-soft max-desktop:px-1 max-desktop:text-accent-ink'
            : undefined
        }
      >
        {count}
        <span className="@max-[3.75rem]:hidden max-desktop:hidden">
          {' '}
          {appointmentNoun(count)}
        </span>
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
 * `aria-current="date"`, e a leitura continua dizendo "hoje". No celular o
 * rótulo também some: lá hoje é o número no círculo preenchido (D-57, item 3).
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
        <span
          aria-hidden="true"
          className="@max-[3.75rem]:hidden max-desktop:hidden"
        >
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
 * inteira é uma parada de Tab (D-52, item 1). A mesma grade nas duas larguras
 * (D-57, item 1): no celular, sem vão e sem margem, para cada coluna ter toda
 * a largura do card, e com linhas finas entre as células, como uma tabela.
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
      className="flex flex-col desktop:gap-1.5 desktop:p-3"
    >
      <div
        role="row"
        className="grid grid-cols-7 max-desktop:border-b max-desktop:border-line desktop:gap-1.5"
      >
        {weekDays(weeks[0]).map((day) => (
          <div
            key={day}
            role="columnheader"
            className="font-mono text-eyebrow text-muted uppercase max-desktop:py-2 max-desktop:text-center desktop:px-2"
          >
            {/* "S T Q Q S S D" no celular e "Seg" a "Dom" no desktop (D-57,
                item 2); o leitor de tela ouve só o dia por extenso. */}
            <span aria-hidden="true" className="desktop:hidden">
              {weekdayInitial(day)}
            </span>
            <span aria-hidden="true" className="hidden desktop:inline">
              {weekdayShort(day)}
            </span>
            <span className="sr-only">{weekdayLong(day)}</span>
          </div>
        ))}
      </div>
      {weeks.map((week, row) => (
        <div key={week} role="row" className="grid grid-cols-7 desktop:gap-1.5">
          {weekDays(week).map((day, column) => (
            <div key={day} role="gridcell" className="min-w-0">
              <MonthDayButton
                day={day}
                inMonth={isSameMonth(day, month)}
                today={today}
                count={countOf(day)}
                tabStop={day === tabStop}
                lastColumn={column === 6}
                lastRow={row === weeks.length - 1}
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
  /** Domingo, a sétima coluna: no celular, sem a linha da direita. */
  readonly lastColumn: boolean
  /** Última semana: no celular, sem a linha de baixo (a borda do card ou a
   * da legenda já fecha a grade). */
  readonly lastRow: boolean
  readonly onFocus: () => void
  readonly onOpenDay: (day: DayKey, button: HTMLElement) => void
}

/**
 * Célula do dia (spec, "Célula (dia)" e "Calendário no celular"). O nome acessível vem do conteúdo, sem
 * `aria-label`: o texto visível mais pedaços `sr-only`, na ordem da frase da
 * D-50, item 7 ("Sexta, 18 de dezembro, 1 consulta, hoje, feriado: Natal").
 * Assim o nome contém o que está escrito (WCAG 2.5.3). A ordem visual é outra
 * ("HOJE" ao lado do número): quem a decide é a grade do CSS, não o DOM. O
 * botão é `relative` para os `sr-only` (absolutos) ficarem presos nele.
 *
 * As classes de cada largura têm o prefixo dela: `desktop:` para a caixa com
 * borda da D-50 e `max-desktop:` para a célula da tabela do celular (D-57,
 * item 3), em que o conteúdo fica em coluna e centralizado, só o número e a
 * contagem aparecem e o resto continua no nome, fora da vista.
 */
function MonthDayButton({
  day,
  inMonth,
  today,
  count,
  tabStop,
  lastColumn,
  lastRow,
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
        '@container relative w-full border-line',
        'desktop:grid desktop:min-h-20 desktop:grid-cols-[auto_minmax(0,1fr)] desktop:content-start desktop:items-baseline desktop:gap-x-1.5 desktop:gap-y-0.5 desktop:rounded-control desktop:border desktop:px-2 desktop:py-1.5 desktop:text-left desktop:hover:border-faint',
        // O anel de foco fica por dentro da célula, e a célula com foco fica
        // por cima das vizinhas, que encostam nela sem vão.
        'max-desktop:flex max-desktop:min-h-[52px] max-desktop:flex-col max-desktop:items-center max-desktop:px-0.5 max-desktop:py-1.5 max-desktop:hover:bg-line-2 max-desktop:focus-visible:z-10 max-desktop:focus-visible:-outline-offset-2',
        lastColumn ? '' : 'max-desktop:border-r',
        lastRow ? '' : 'max-desktop:border-b',
        // Sem atendimento: tracejado no desktop; no celular, onde a borda é a
        // linha da tabela, o fundo `line-2`.
        closed
          ? 'max-desktop:bg-line-2 desktop:border-dashed desktop:bg-surface'
          : 'bg-card',
        isToday ? 'desktop:border-ink' : '',
      ].join(' ')}
    >
      {/* Os espaços entre os pedaços não aparecem (filhos de grid só com
          espaço são ignorados), mas separam as palavras no nome. */}
      <span className="sr-only">{weekdayLong(day)},</span>{' '}
      <span
        className={[
          'col-start-1 row-start-1 text-body',
          'max-desktop:inline-flex max-desktop:size-6 max-desktop:items-center max-desktop:justify-center',
          inMonth ? 'font-semibold' : 'text-muted',
          // Celular: hoje é o número num círculo preenchido, e o feriado do
          // mês tem o número sublinhado, porque o nome dele fica fora da vista
          // e vai para a legenda. A legenda só lista os feriados do mês, então
          // o de outro mês (1º de janeiro na grade de dezembro) fica sem o
          // sublinhado; o nome acessível continua dizendo o feriado.
          isToday
            ? 'max-desktop:rounded-full max-desktop:bg-ink max-desktop:text-white'
            : '',
          holiday && inMonth
            ? 'max-desktop:underline max-desktop:decoration-dashed max-desktop:underline-offset-4'
            : '',
        ].join(' ')}
      >
        {dayOfMonthLabel(day)}
      </span>{' '}
      <span className="sr-only">de {monthLong(day)},</span>{' '}
      <span
        className={`col-span-2 row-start-2 text-caption font-medium max-desktop:mt-0.5 ${
          typeof count === 'number' && inMonth ? 'text-ink-2' : 'text-muted'
        }`}
      >
        <CellCountText
          count={count}
          more={isToday || holiday !== undefined}
          inMonth={inMonth}
        />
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
          {/* No celular não cabe: sai da vista, fica no nome e aparece na
              legenda abaixo da grade (D-57, item 4). */}
          <span className="col-span-2 row-start-3 truncate text-caption text-muted max-desktop:sr-only">
            {holiday}
          </span>
        </>
      )}
    </button>
  )
}

/**
 * Alguma semana falhou (D-56, item 2). Mesmas classes do erro do card do dia,
 * com `py-6`, porque a grade continua embaixo nas duas larguras (D-57, item 6).
 */
function MonthErrorBlock({
  onRetry,
}: {
  readonly onRetry: (button: HTMLElement) => void
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-1 px-4 py-6 text-center"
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
