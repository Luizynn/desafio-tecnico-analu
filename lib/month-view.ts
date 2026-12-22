/**
 * Regras da visão do mês (história 05, seção 5; D-50, D-52).
 *
 * Funções puras, sem React e sem relógio: a contagem de cada dia é a mesma da
 * faixa (D-13, `countByDayForStrip`), aplicada a cada semana da grade, e o
 * teclado da grade é uma tabela de "tecla e dia com foco" para "próximo foco".
 */
import { countByDayForStrip, type AppointmentFilters } from './filters'
import type { Appointment } from './types'
import {
  addDays,
  addMonths,
  endOfMonth,
  isSameMonth,
  monthWeeks,
  startOfMonth,
  startOfWeek,
  type DayKey,
} from './week'

const DAYS_PER_WEEK = 7

/**
 * Número de cada dia da grade do mês de `day`, inclusive os dias de outro mês
 * nas pontas (D-50, itens 1 e 2), em ordem de data. Mesma regra da faixa:
 * filtro de profissional, sem canceladas e sem `start` inválido.
 */
export function countByDayForMonth(
  appointments: readonly Appointment[],
  day: DayKey,
  professionalId: AppointmentFilters['professionalId'],
): Record<DayKey, number> {
  return Object.assign(
    {},
    ...monthWeeks(day).map((week) =>
      countByDayForStrip(appointments, week, professionalId),
    ),
  )
}

/** Total do mês de `day` (D-50, item 5): só os dias do mês, sem as pontas. */
export function monthTotal(
  appointments: readonly Appointment[],
  day: DayKey,
  professionalId: AppointmentFilters['professionalId'],
): number {
  const counts = countByDayForMonth(appointments, day, professionalId)
  let total = 0
  for (const [key, count] of Object.entries(counts)) {
    if (isSameMonth(key, day)) total += count
  }
  return total
}

/** O que a grade precisa do `KeyboardEvent` (um `KeyboardEvent` serve). */
export interface MonthGridKeyEvent {
  readonly key: string
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly metaKey: boolean
}

/** Para onde a tecla leva, dentro da grade. */
export type MonthGridTarget =
  /** Seta, Home ou End: só move o foco (na borda, o próprio dia). */
  | { readonly kind: 'focus'; readonly day: DayKey }
  /** PageUp e PageDown: troca de mês e foca `day` no mês novo. */
  | { readonly kind: 'month'; readonly step: -1 | 1; readonly day: DayKey }

/** Quantos dias cada seta anda pela data (D-52, item 2). */
const ARROW_STEP: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowLeft: -1,
  ArrowDown: DAYS_PER_WEEK,
  ArrowUp: -DAYS_PER_WEEK,
}

/**
 * Destino da tecla na grade do mês (D-52, item 2). `month` é qualquer dia do
 * mês mostrado e `focused` é o dia com foco (pode ser de outro mês, nas
 * pontas). Devolve `null` quando a tecla não é da grade: aí a grade não chama
 * `preventDefault` e a tecla segue para o resto da página (Enter e Espaço são
 * do próprio botão do dia; T, / e ? são atalhos).
 */
export function monthGridTarget(
  month: DayKey,
  focused: DayKey,
  event: MonthGridKeyEvent,
): MonthGridTarget | null {
  // Ctrl, Alt e Meta são do navegador (Ctrl+PageDown troca de aba).
  if (event.ctrlKey || event.altKey || event.metaKey) return null

  if (event.key === 'PageUp' || event.key === 'PageDown') {
    const step = event.key === 'PageUp' ? -1 : 1
    // O mesmo número de dia no mês novo, contado a partir do mês mostrado (e
    // não do dia com foco, que pode ser de outro mês). Se o número não existe
    // no mês novo, vale o último dia dele (31 jan dá 28 fev).
    const newMonth = addMonths(startOfMonth(month), step)
    const lastDay = Number(endOfMonth(newMonth).slice(8, 10))
    const dayNumber = Math.min(Number(focused.slice(8, 10)), lastDay)
    return {
      kind: 'month',
      step,
      day: `${newMonth.slice(0, 8)}${String(dayNumber).padStart(2, '0')}`,
    }
  }

  let candidate: DayKey
  if (event.key in ARROW_STEP) {
    candidate = addDays(focused, ARROW_STEP[event.key])
  } else if (event.key === 'Home') {
    candidate = startOfWeek(focused)
  } else if (event.key === 'End') {
    candidate = addDays(startOfWeek(focused), DAYS_PER_WEEK - 1)
  } else {
    return null
  }

  // Fora da grade (antes do primeiro dia ou depois do último): não se move.
  const weeks = monthWeeks(month)
  const first = weeks[0]
  const last = addDays(weeks[weeks.length - 1], DAYS_PER_WEEK - 1)
  const inside = candidate >= first && candidate <= last
  return { kind: 'focus', day: inside ? candidate : focused }
}
