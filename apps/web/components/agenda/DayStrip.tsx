'use client'

import { useEffect, useRef, type Ref } from 'react'
import {
  dayOfMonthLabel,
  formatDayCount,
  formatDayCountSpoken,
  monthLong,
  weekdayShort,
  type DayCount,
} from '@/lib/agenda-view'
import type { DragDayState } from '@/lib/drag-target'
import { holidayName } from '@/lib/holidays'
import type { DayKey } from '@/lib/week'

/** Os dias durante um arraste (D-65): o estado de cada um e o que está sob o ponteiro. */
export interface DayStripDrag {
  readonly states: Readonly<Record<DayKey, DragDayState>>
  readonly overDay: DayKey | null
}

/** Rótulo no lugar da contagem durante o arraste (spec, "Onde entra o texto"). */
const DRAG_LABEL_CLASS =
  'absolute top-0 left-0 whitespace-nowrap desktop:-inset-x-3 desktop:text-center desktop:text-micro desktop:tracking-tight lg:inset-x-auto lg:left-0 lg:text-left lg:text-caption lg:tracking-normal'

interface DayStripProps {
  readonly days: readonly DayKey[]
  readonly selectedDay: DayKey
  readonly today: DayKey
  /** Contagem de cada dia (D-13), ou o estado de carregamento. */
  readonly countOf: (day: DayKey) => DayCount
  readonly onSelectDay: (day: DayKey) => void
  /** Uma consulta sendo arrastada: os dias viram alvos (D-62, D-65). */
  readonly drag?: DayStripDrag | null
  /** Grupo da faixa: nele as setas não trocam de semana (D-38, item 5). */
  readonly ref?: Ref<HTMLDivElement>
}

/**
 * Faixa dos 7 dias (segunda a domingo). Grupo de botões com `aria-pressed`,
 * e não tablist: ver "Acessibilidade" em docs/design/agenda.md.
 *
 * O nome acessível de cada dia vem do próprio conteúdo, sem `aria-label`: o
 * texto visível, na ordem, mais pedaços `sr-only` que completam a frase
 * ("Sex, hoje, 18 de dezembro, 1 consulta, feriado: Natal"). Assim o nome
 * contém o que está escrito no botão (WCAG 2.5.3, rótulo no nome) e quem usa
 * comando de voz pode dizer o que vê. O botão é `relative` para os `sr-only`
 * (absolutos) ficarem presos nele e não alargarem a página quando a faixa rola.
 */
export function DayStrip({
  days,
  selectedDay,
  today,
  countOf,
  onSelectDay,
  drag = null,
  ref,
}: DayStripProps) {
  const selectedRef = useRef<HTMLButtonElement>(null)

  // No celular a faixa rola na horizontal: traz o dia escolhido para a vista.
  // Espera um quadro para o layout (fontes, larguras) assentar antes de rolar.
  // `?.` porque o jsdom dos testes não implementa scrollIntoView.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      selectedRef.current?.scrollIntoView?.({
        inline: 'nearest',
        block: 'nearest',
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [selectedDay])

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Dias da semana"
      // Durante o arraste, sem encaixe: o encaixe obrigatório faria a rolagem
      // pular de dia em dia (spec, "Faixa").
      className={`-mx-3.5 mt-5 mb-4 flex ${drag ? 'snap-none' : 'snap-x snap-mandatory'} scroll-px-3.5 gap-2 overflow-x-auto overscroll-x-contain px-3.5 pb-1 desktop:mx-0 desktop:grid desktop:grid-cols-7 desktop:overflow-visible desktop:px-0 desktop:pb-0`}
    >
      {days.map((day) => {
        const isSelected = day === selectedDay
        const isToday = day === today
        const holiday = holidayName(day)
        const count = countOf(day)
        const target = dragTargetOf(day, drag)
        return (
          <button
            key={day}
            ref={isSelected ? selectedRef : undefined}
            type="button"
            data-day={day}
            aria-pressed={isSelected}
            aria-current={isToday ? 'date' : undefined}
            onClick={() => onSelectDay(day)}
            className={[
              'relative flex min-h-touch w-26 shrink-0 snap-start flex-col gap-0.5 rounded-card border px-3 py-2.5 text-left desktop:w-auto desktop:min-w-0',
              isSelected
                ? 'border-ink bg-ink text-white'
                : target
                  ? DRAG_TARGET_CLASS[target](Boolean(holiday))
                  : holiday
                    ? 'border-dashed border-line bg-surface hover:border-faint'
                    : 'border-line bg-card hover:border-faint',
            ].join(' ')}
          >
            <span
              className={`font-mono text-eyebrow whitespace-nowrap uppercase desktop:whitespace-normal ${
                isSelected ? 'text-faint' : 'text-muted'
              }`}
            >
              {weekdayShort(day)}
              {isToday && (
                <span
                  className={
                    isSelected ? 'text-accent-on-ink' : 'text-accent-ink'
                  }
                >
                  {/* Vê-se "SEX · HOJE"; ouve-se "Sex, hoje". */}
                  <span className="sr-only">,</span>{' '}
                  <span aria-hidden="true">·</span> hoje
                </span>
              )}
              <span className="sr-only">,</span>
            </span>
            {/* Os espaços entre as linhas não aparecem (filhos de flex só com
                espaço são ignorados), mas separam as palavras no nome. */}{' '}
            <span
              className={`text-day font-semibold ${target === 'invalid' ? 'text-muted' : ''}`}
            >
              {dayOfMonthLabel(day)}{' '}
              <span className="sr-only">de {monthLong(day)},</span>
            </span>{' '}
            <span
              className={`relative text-caption ${isSelected ? 'text-faint' : 'text-muted'}`}
            >
              {/* Com rótulo, a contagem fica transparente (e não escondida):
                  o nome acessível do dia não muda durante o arraste. */}
              <span className={target && DRAG_LABEL[target] ? 'opacity-0' : ''}>
                <DayCountText count={count} />
              </span>
              {target && DRAG_LABEL[target] && (
                <span
                  aria-hidden="true"
                  className={`${DRAG_LABEL_CLASS} ${DRAG_LABEL[target].className}`}
                >
                  {DRAG_LABEL[target].text}
                </span>
              )}
              {holiday && <span className="sr-only">,</span>}
            </span>
            {holiday && (
              <>
                {' '}
                <span
                  className={`truncate text-caption ${isSelected ? 'text-faint' : 'text-muted'}`}
                >
                  <span className="sr-only">feriado:</span> {holiday}
                </span>
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Contagem do dia. Quando a frase falada difere do que se vê ("Nenhuma" vira
 * "nenhuma consulta"; "…" vira "carregando"), o visível sai da leitura e entra
 * a versão falada, para o leitor não repetir nem ler o símbolo.
 */
function DayCountText({ count }: { readonly count: DayCount }) {
  const visible = formatDayCount(count)
  const spoken = formatDayCountSpoken(count)
  if (visible === spoken) return visible
  return (
    <>
      <span aria-hidden="true">{visible}</span>
      <span className="sr-only">{spoken}</span>
    </>
  )
}

/** Como um dia aparece durante o arraste; `null` fora do arraste e na origem. */
type DragTarget = 'valid' | 'over' | 'invalid'

function dragTargetOf(
  day: DayKey,
  drag: DayStripDrag | null,
): DragTarget | null {
  const state = drag?.states[day]
  if (!state || state.kind === 'origin') return null
  if (state.kind === 'invalid') return 'invalid'
  return drag?.overDay === day ? 'over' : 'valid'
}

/** Classes do botão em cada estado; substituem as de hoje, sem `hover:`. */
const DRAG_TARGET_CLASS: Readonly<
  Record<DragTarget, (holiday: boolean) => string>
> = {
  valid: () => 'border-accent bg-card',
  over: () => 'border-accent bg-accent-soft ring-2 ring-inset ring-accent',
  invalid: (holiday) =>
    holiday ? 'border-dashed border-line bg-line-2' : 'border-line bg-line-2',
}

/** Texto no lugar da contagem: o válido sem ponteiro fica só com a borda. */
const DRAG_LABEL: Readonly<
  Record<DragTarget, { text: string; className: string } | null>
> = {
  valid: null,
  over: { text: 'Soltar aqui', className: 'font-medium text-accent-ink' },
  invalid: { text: 'Indisponível', className: 'text-muted' },
}
