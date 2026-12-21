'use client'

import { useEffect, useRef } from 'react'
import {
  dayAccessibleName,
  dayOfMonthLabel,
  formatDayCount,
  weekdayShort,
  type DayCount,
} from '@/lib/agenda-view'
import { holidayName } from '@/lib/holidays'
import type { DayKey } from '@/lib/week'

interface DayStripProps {
  readonly days: readonly DayKey[]
  readonly selectedDay: DayKey
  readonly today: DayKey
  /** Contagem de cada dia (D-13), ou o estado de carregamento. */
  readonly countOf: (day: DayKey) => DayCount
  readonly onSelectDay: (day: DayKey) => void
}

/**
 * Faixa dos 7 dias (segunda a domingo). Grupo de botões com `aria-pressed`,
 * e não tablist: ver "Acessibilidade" em docs/design/agenda.md.
 */
export function DayStrip({
  days,
  selectedDay,
  today,
  countOf,
  onSelectDay,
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
      role="group"
      aria-label="Dias da semana"
      className="-mx-3.5 mt-5 mb-4 flex snap-x snap-mandatory scroll-px-3.5 gap-2 overflow-x-auto overscroll-x-contain px-3.5 pb-1 desktop:mx-0 desktop:grid desktop:grid-cols-7 desktop:overflow-visible desktop:px-0 desktop:pb-0"
    >
      {days.map((day) => {
        const isSelected = day === selectedDay
        const isToday = day === today
        const holiday = holidayName(day)
        const count = countOf(day)
        return (
          <button
            key={day}
            ref={isSelected ? selectedRef : undefined}
            type="button"
            aria-pressed={isSelected}
            aria-current={isToday ? 'date' : undefined}
            aria-label={dayAccessibleName(day, count, isToday)}
            onClick={() => onSelectDay(day)}
            className={[
              'flex min-h-touch w-26 shrink-0 snap-start flex-col gap-0.5 rounded-card border px-3 py-2.5 text-left desktop:w-auto desktop:min-w-0',
              isSelected
                ? 'border-ink bg-ink text-white'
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
                  {' '}
                  · Hoje
                </span>
              )}
            </span>
            <span className="text-day font-semibold">
              {dayOfMonthLabel(day)}
            </span>
            <span
              className={`text-caption ${isSelected ? 'text-faint' : 'text-muted'}`}
            >
              {formatDayCount(count)}
            </span>
            {holiday && (
              <span
                className={`truncate text-caption ${isSelected ? 'text-faint' : 'text-muted'}`}
              >
                {holiday}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
