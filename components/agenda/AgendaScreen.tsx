'use client'

/**
 * Tela da agenda (issue #14). Não conhece o router: recebe `params` já
 * validados e devolve as mudanças por `onParamsChange` (a página grava na URL).
 * Toda regra vem de `lib/`; aqui só se junta dados, regra e componentes.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  ActionInProgressError,
  useAppointmentAction,
} from '@/hooks/useAppointmentAction'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import {
  agendaQueryKeys,
  useProfessionals,
  useWeekAppointments,
} from '@/hooks/useAppointments'
import {
  actionFailureMessage,
  actionSuccessMessage,
  focusTargetAfterAction,
} from '@/lib/action-feedback'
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
import type { Clock } from '@/lib/clock'
import type { Action, Appointment, Professional } from '@/lib/types'
import { changeWeek, toAgendaSearch, type AgendaParams } from '@/lib/url-state'
import { todayKey, weekDays, type DayKey } from '@/lib/week'
import { AppointmentList, type ListState } from './AppointmentList'
import { CancelDialog } from './CancelDialog'
import { RescheduleDialog } from './RescheduleDialog'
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
  /**
   * Relógio lido quando o menu abre e quando a ação é escolhida (D-08). Sem
   * ele, vale o `now` fixo (testes).
   */
  readonly clock?: Clock
  readonly params: AgendaParams
  /** `?falhas=1`: mostra o aviso de simulação de falha no topo (D-29). */
  readonly simulatingFailures?: boolean
  readonly onParamsChange: (
    next: AgendaParams,
    options: { replace: boolean },
  ) => void
}

const NO_PROFESSIONALS: readonly Professional[] = []

/** Aviso depois de uma ação do menu (D-19, D-27, D-28). */
interface ActionFeedback {
  /** Muda a cada aviso, para o leitor de tela anunciar mesmo texto repetido. */
  readonly id: number
  readonly kind: 'success' | 'error'
  readonly message: string
  /** Tela (semana, dia e filtros) em que o aviso apareceu. */
  readonly viewKey: string
}

/** Diálogo aberto sobre a agenda, com a consulta de quando foi aberto. */
type OpenDialog =
  | { readonly kind: 'cancel'; readonly appointment: Appointment }
  | {
      readonly kind: 'reschedule'
      readonly appointment: Appointment
      /** Relógio de quando o modal abriu (sugestão e validação, D-23). */
      readonly now: Date
    }

/** Identifica o que está na tela: trocar dia, semana ou filtro some com o aviso. */
function viewKeyOf(params: AgendaParams): string {
  return [
    params.week,
    params.day,
    params.professionalId,
    params.status,
    params.query,
  ].join('|')
}

/** Botão ⋯ de uma consulta dentro do card (ver `data-appointment-id` no ActionMenu). */
function findMenuButton(
  container: Element | null | undefined,
  appointmentId: string,
): HTMLElement | null {
  return (
    container?.querySelector<HTMLElement>(
      `[data-appointment-id="${CSS.escape(appointmentId)}"]`,
    ) ?? null
  )
}

export function AgendaScreen({
  api,
  now,
  clock,
  params,
  simulatingFailures = false,
  onParamsChange,
}: AgendaScreenProps) {
  const getNow: Clock = clock ?? (() => now)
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

  // --- Ações do menu ⋯ (issue #19) ---------------------------------------
  const queryClient = useQueryClient()
  const { applyAppointmentAction, pendingIds, isPending } =
    useAppointmentAction(api)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null)
  const feedbackCount = useRef(0)
  const viewKey = viewKeyOf(params)
  // A resposta da API chega depois; ela precisa da tela de agora, não da do clique.
  const latestParams = useRef(params)
  useEffect(() => {
    latestParams.current = params
  })
  // O aviso só vale para a tela em que apareceu (CA-109).
  const visibleFeedback = feedback?.viewKey === viewKey ? feedback : null

  function showFeedback(kind: ActionFeedback['kind'], message: string) {
    feedbackCount.current += 1
    setFeedback({
      id: feedbackCount.current,
      kind,
      message,
      viewKey: viewKeyOf(latestParams.current),
    })
  }

  /**
   * Foco depois da ação (D-19). Só mexe no foco se ele ainda está no ⋯ da
   * consulta (ou se perdeu): quem já foi para outro lugar enquanto salvava não
   * é puxado de volta.
   */
  function moveFocusAfterAction(
    appointmentId: string,
    previousIds: readonly string[],
  ) {
    const card = titleRef.current?.closest('section')
    const active = document.activeElement
    const ownButton = findMenuButton(card, appointmentId)
    if (active && active !== document.body && active !== ownButton) return

    // A lista nova sai do cache, que o hook já atualizou (versão otimista
    // ou resposta da API).
    const current = latestParams.current
    const week = queryClient.getQueryData<Appointment[]>(
      agendaQueryKeys.week(current.week),
    )
    const nextIds = filterAppointments(week ?? [], current).map((a) => a.id)
    const target = focusTargetAfterAction(previousIds, nextIds, appointmentId)
    if (target.kind === 'title') {
      titleRef.current?.focus()
    } else {
      findMenuButton(card, target.id)?.focus()
    }
  }

  // --- Diálogos (D-22) ----------------------------------------------------
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  // O que fazer depois que o diálogo sai da tela. Enquanto o <dialog> está
  // aberto o resto da página é inerte e não aceita foco, então devolver o
  // foco ao ⋯ precisa esperar a renderização sem ele.
  const afterDialogCloses = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (dialog) return
    const run = afterDialogCloses.current
    afterDialogCloses.current = null
    run?.()
  })

  function closeDialog(then: () => void) {
    afterDialogCloses.current = then
    setDialog(null)
  }

  function focusMenuButton(appointmentId: string) {
    const card = titleRef.current?.closest('section')
    const button = findMenuButton(card, appointmentId)
    if (button) button.focus()
    else titleRef.current?.focus()
  }

  function professionalNameOf(appointment: Appointment): string {
    return (
      professionalsById.get(appointment.professionalId)?.name ??
      'o profissional'
    )
  }

  function handleMenuAction(appointment: Appointment, action: Action) {
    // Salvando: o menu já não abre, mas um clique duplo no item chega aqui.
    if (isPending(appointment.id)) return
    if (action === 'cancel') {
      // D-22: nada muda e nenhuma chamada é feita até confirmar.
      setDialog({ kind: 'cancel', appointment })
      return
    }
    if (action === 'reschedule') {
      // D-23: a nova data é escolhida no modal.
      setDialog({ kind: 'reschedule', appointment, now: getNow() })
      return
    }
    handleAction(appointment, action)
  }

  /**
   * Salva a remarcação do modal (D-23, item 5). Sem atualização otimista: a
   * tela espera a API. Se ela falhar, a promessa rejeita e o modal (que
   * continua aberto) mostra o erro.
   */
  async function saveReschedule(appointment: Appointment, start: Date) {
    const previousIds = (visible ?? []).map((a) => a.id)
    const updated = await applyAppointmentAction({
      appointment,
      action: 'reschedule',
      now: getNow(),
      start,
    })
    showFeedback('success', actionSuccessMessage(updated, 'reschedule'))
    // A tela não navega para a nova data; o foco segue a D-19.
    closeDialog(() => moveFocusAfterAction(appointment.id, previousIds))
  }

  /**
   * Confirmar, Cancelar, Realizada e Não compareceu: atualização otimista
   * (D-27). A pílula, a lista e a contagem mudam na hora e o foco segue a
   * D-19 já com a lista nova; o aviso de sucesso só vem com a resposta.
   */
  function handleAction(appointment: Appointment, action: Action) {
    // D-19: o foco é decidido pela posição na lista de antes da ação.
    const previousIds = (visible ?? []).map((a) => a.id)
    applyAppointmentAction(
      { appointment, action, now: getNow() },
      {
        onOptimisticUpdate: () =>
          moveFocusAfterAction(appointment.id, previousIds),
      },
    ).then(
      (saved) => showFeedback('success', actionSuccessMessage(saved, action)),
      (error: unknown) => {
        // Segunda ação na mesma consulta: só é ignorada (D-27, item 9).
        if (error instanceof ActionInProgressError) return
        // A consulta já voltou à versão de antes no cache (D-27, item 5).
        showFeedback('error', actionFailureMessage(appointment, action, error))
        keepFocusAfterRollback(appointment.id)
      },
    )
  }

  /**
   * D-27, item 7: a volta atrás não move o foco. Exceção: se o elemento com
   * foco sumiu na nova renderização, o foco vai para o ⋯ da consulta que
   * voltou. O `setTimeout` espera a lista desenhada com o cache restaurado.
   */
  function keepFocusAfterRollback(appointmentId: string) {
    setTimeout(() => {
      const active = document.activeElement
      if (active && active !== document.body && active.isConnected) return
      focusMenuButton(appointmentId)
    }, 0)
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

  const change = (next: AgendaParams) => {
    // Trocar de dia, semana ou filtro tira o aviso da ação (CA-109).
    setFeedback(null)
    onParamsChange(next, { replace: false })
  }

  return (
    <>
      {simulatingFailures && (
        <p className="mb-4 rounded-control border border-amber-line bg-amber-soft px-3.5 py-2 text-amber">
          Simulação de falhas ligada: cerca de 1 em cada 5 alterações falha de
          propósito.{' '}
          {/* Link comum (e não do Next): recarregar a página é o que desliga,
              porque a simulação é lida ao carregar (D-29). A mesma tela, sem
              `falhas`. */}
          <a
            href={`?${toAgendaSearch(params, now)}`}
            className="inline-flex min-h-touch items-center font-medium underline underline-offset-2 desktop:min-h-0"
          >
            Desligar simulação
          </a>
        </p>
      )}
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
        onQueryChange={(query) => {
          setFeedback(null)
          onParamsChange({ ...params, query }, { replace: true })
        }}
      />

      {/* Sucesso em role="status" (D-19). A região fica sempre montada, vazia
          e sem ocupar espaço quando não há aviso: alguns leitores de tela não
          anunciam uma região viva que já nasce preenchida. Só o texto de
          dentro muda; a `key` nova troca o nó e faz o leitor anunciar de novo
          um texto repetido. */}
      <div role="status">
        {visibleFeedback?.kind === 'success' && (
          <p
            key={visibleFeedback.id}
            className="rounded-control border border-green-line bg-green-soft px-3.5 py-2.5 text-green"
          >
            {visibleFeedback.message}
          </p>
        )}
      </div>
      {/* Falha e volta atrás em role="alert" (D-27, D-28). Diferente do status, o alerta é
          anunciado quando entra na página já com o texto, então ele só existe
          enquanto há falha (e a `key` nova repete o anúncio). */}
      {visibleFeedback?.kind === 'error' && (
        <p
          key={visibleFeedback.id}
          role="alert"
          className="rounded-control border border-red/30 bg-red-soft px-3.5 py-2.5 text-red"
        >
          {visibleFeedback.message}
        </p>
      )}

      <AppointmentList
        title={formatListTitle(params.day)}
        state={listState}
        summary={summary}
        professionalsById={professionalsById}
        isPastTagShown={(appointment) => showsPastTag(appointment, now)}
        onClearFilters={() => change(clearFilters(params))}
        onRetry={() => void appointmentsQuery.refetch()}
        titleRef={titleRef}
        getNow={getNow}
        isPending={(appointment) => pendingIds.has(appointment.id)}
        onAction={handleMenuAction}
      />

      {dialog?.kind === 'reschedule' && (
        <RescheduleDialog
          appointment={dialog.appointment}
          professionalName={professionalNameOf(dialog.appointment)}
          now={dialog.now}
          onSubmit={(start) => saveReschedule(dialog.appointment, start)}
          onClose={() =>
            closeDialog(() => focusMenuButton(dialog.appointment.id))
          }
        />
      )}
      {dialog?.kind === 'cancel' && (
        <CancelDialog
          appointment={dialog.appointment}
          professionalName={professionalNameOf(dialog.appointment)}
          onKeep={() =>
            closeDialog(() => focusMenuButton(dialog.appointment.id))
          }
          onConfirm={() =>
            closeDialog(() => {
              // O foco volta ao ⋯ antes da ação, que decide o foco seguinte (D-19).
              focusMenuButton(dialog.appointment.id)
              handleAction(dialog.appointment, 'cancel')
            })
          }
        />
      )}

      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    </>
  )
}
