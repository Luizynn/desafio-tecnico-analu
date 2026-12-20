'use client'

/**
 * Tela da agenda (issue #14). Não conhece o router: recebe `params` já
 * validados e devolve as mudanças por `onParamsChange` (a página grava na URL).
 * Toda regra vem de `lib/`; aqui só se junta dados, regra e componentes.
 */
import { useMemo } from 'react'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useProfessionals, useWeekAppointments } from '@/hooks/useAppointments'
import {
  clearFilters,
  emptyStateFor,
  formatListTitle,
  formatWeekRange,
  listAnnouncement,
  showsPastTag,
  summarizeDay,
  type DayCount,
} from '@/lib/agenda-view'
import type { AgendaApi } from '@/lib/api'
import { countByDayForStrip, filterAppointments } from '@/lib/filters'
import type { Professional } from '@/lib/types'
import { changeWeek, type AgendaParams } from '@/lib/url-state'
import { todayKey, weekDays, type DayKey } from '@/lib/week'
import { AppointmentList, type ListState } from './AppointmentList'
import { DayStrip } from './DayStrip'
import { Filters } from './Filters'
import { eyebrowClass } from './styles'
import { WeekNav } from './WeekNav'

/** Espera depois da última tecla antes de anunciar o resultado da busca. */
const ANNOUNCE_SEARCH_DELAY_MS = 300

export interface AgendaScreenProps {
  readonly api: AgendaApi
  /** Relógio injetado: a tela nunca lê a hora sozinha. */
  readonly now: Date
  readonly params: AgendaParams
  readonly onParamsChange: (
    next: AgendaParams,
    options: { replace: boolean },
  ) => void
}

const NO_PROFESSIONALS: readonly Professional[] = []

export function AgendaScreen({
  api,
  now,
  params,
  onParamsChange,
}: AgendaScreenProps) {
  const appointmentsQuery = useWeekAppointments(api, params.week)
  const professionalsQuery = useProfessionals(api)

  const professionals = professionalsQuery.data ?? NO_PROFESSIONALS
  const professionalsById = useMemo(
    () => new Map(professionals.map((p) => [p.id, p])),
    [professionals],
  )

  const days = weekDays(params.week)
  const today = todayKey(now)
  const appointments = appointmentsQuery.data

  const counts = useMemo(
    () =>
      appointments &&
      countByDayForStrip(appointments, params.week, params.professionalId),
    [appointments, params.week, params.professionalId],
  )
  const countOf = (day: DayKey): DayCount =>
    counts
      ? (counts[day] ?? 0)
      : appointmentsQuery.isError
        ? 'unavailable'
        : 'loading'

  const visible = useMemo(
    () => appointments && filterAppointments(appointments, params),
    [appointments, params],
  )

  // Pílulas do card: o dia inteiro do profissional escolhido, como a faixa (D-13).
  const summary = useMemo(
    () =>
      appointments &&
      summarizeDay(
        filterAppointments(appointments, {
          day: params.day,
          professionalId: params.professionalId,
          status: 'all',
          query: '',
        }),
      ),
    [appointments, params.day, params.professionalId],
  )

  let listState: ListState
  if (visible) {
    listState =
      visible.length > 0
        ? { kind: 'ready', appointments: visible }
        : { kind: 'empty', reason: emptyStateFor(params) }
  } else if (appointmentsQuery.isError && !appointmentsQuery.isFetching) {
    listState = { kind: 'error' }
  } else {
    listState = { kind: 'loading' }
  }

  // Região viva: a busca só é anunciada quando a pessoa para de digitar.
  const announcedQuery = useDebouncedValue(
    params.query,
    ANNOUNCE_SEARCH_DELAY_MS,
  )
  const announcement = useMemo(() => {
    if (!appointments) {
      return appointmentsQuery.isError ? '' : 'Carregando consultas…'
    }
    const announced = { ...params, query: announcedQuery }
    return listAnnouncement(
      announced,
      filterAppointments(appointments, announced).length,
    )
  }, [appointments, appointmentsQuery.isError, params, announcedQuery])

  const change = (next: AgendaParams) =>
    onParamsChange(next, { replace: false })

  return (
    <>
      <header className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <div>
          <p className={eyebrowClass}>
            <span aria-hidden="true" className="text-accent">
              —{' '}
            </span>
            Painel · Agenda
          </p>
          <h1 className="text-title-mobile font-bold desktop:text-title">
            Agenda da semana
          </h1>
        </div>
        <WeekNav
          rangeLabel={formatWeekRange(days)}
          onPrevious={() => change(changeWeek(params, -1, now))}
          onToday={() => change(changeWeek(params, 'today', now))}
          onNext={() => change(changeWeek(params, 1, now))}
        />
      </header>

      <DayStrip
        days={days}
        selectedDay={params.day}
        today={today}
        countOf={countOf}
        onSelectDay={(day) => change({ ...params, day })}
      />

      <Filters
        professionals={professionals}
        professionalId={params.professionalId}
        status={params.status}
        query={params.query}
        onProfessionalChange={(professionalId) =>
          change({ ...params, professionalId })
        }
        onStatusChange={(status) => change({ ...params, status })}
        onQueryChange={(query) =>
          onParamsChange({ ...params, query }, { replace: true })
        }
      />

      <AppointmentList
        title={formatListTitle(params.day)}
        state={listState}
        summary={summary}
        professionalsById={professionalsById}
        isPastTagShown={(appointment) => showsPastTag(appointment, now)}
        onClearFilters={() => change(clearFilters(params))}
        onRetry={() => void appointmentsQuery.refetch()}
      />

      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    </>
  )
}
