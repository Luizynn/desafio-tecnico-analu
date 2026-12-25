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
import {
  useAppointmentDrag,
  useDayStripTargets,
  useScheduleTargets,
} from '@/hooks/useAppointmentDrag'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useIsDesktop } from '@/hooks/useIsDesktop'
import {
  useKeyboardShortcuts,
  useShortcutsPreference,
} from '@/hooks/useKeyboardShortcuts'
import {
  agendaQueryKeys,
  useMonthAppointments,
  useProfessionals,
  useWeekAppointments,
} from '@/hooks/useAppointments'
import {
  actionFailureMessage,
  actionSuccessMessage,
  focusTargetAfterAction,
  newAppointmentFailureMessage,
  newAppointmentRefusal,
  newAppointmentSuccessMessage,
  reviewShortcut,
  successNoticeActions,
  undoFailureNotice,
  undoingLabels,
  undoSuccessMessage,
  viewShortcut,
  type NoticeShortcut,
  isActionRefusal,
  rescheduleDropRefusedMessage,
  rescheduleFailureMessage,
  rescheduleRefusalField,
  rescheduleRefusedMessage,
  rescheduleReviewShortcut,
} from '@/lib/action-feedback'
import {
  agendaAnnouncement,
  clearFilters,
  emptyDayText,
  emptyStateFor,
  formatEmptyMonth,
  formatEmptyScheduleWeek,
  formatListTitle,
  formatMonthLabel,
  formatMonthTitle,
  formatMonthTotal,
  formatScheduleDayTitle,
  formatScheduleTitle,
  formatWeekRange,
  hasActiveFilters,
  monthAnnouncement,
  scheduleDays,
  showAppointmentParams,
  shownAppointments,
  showsPastTag,
  summarizeDay,
  type DayCount,
  type ScheduleSpan,
} from '@/lib/agenda-view'
import type { AgendaApi } from '@/lib/api'
import {
  canDrag,
  dragDayStates,
  dragSlotStates,
  dropTarget,
} from '@/lib/drag-target'
import { countByDayForStrip, filterAppointments } from '@/lib/filters'
import {
  CLINIC_HOUR_RANGE,
  layoutWeek,
  weekHourRange,
} from '@/lib/schedule-layout'
import type { Clock } from '@/lib/clock'
import type { RescheduleError } from '@/lib/reschedule'
import type { Shortcut } from '@/lib/keyboard-shortcuts'
import {
  dayCountsForMonth,
  monthTotal,
  type MonthWeekData,
} from '@/lib/month-view'
import {
  initialNewAppointmentValues,
  type NewAppointmentInput,
} from '@/lib/new-appointment'
import type { Action, Appointment, Professional } from '@/lib/types'
import {
  changeMonth,
  changeView,
  changeWeek,
  openDayFromMonth,
  toAgendaSearch,
  viewOf,
  type AgendaParams,
  type AgendaView,
} from '@/lib/url-state'
import {
  isValidDayKey,
  monthWeeks,
  startOfWeek,
  toDayKey,
  todayKey,
  weekDays,
  type DayKey,
} from '@/lib/week'
import {
  ActionAlert,
  ActionNotice,
  noticeActionSelector,
  type NoticeAction,
} from './ActionNotice'
import { AppointmentList, type ListState } from './AppointmentList'
import { CancelDialog } from './CancelDialog'
import {
  NewAppointmentDialog,
  type NewAppointmentFieldError,
} from './NewAppointmentDialog'
import { RescheduleDialog } from './RescheduleDialog'
import { SLOT_HEIGHT_PX } from './ScheduleBlock'
import { ScheduleGrid, type ScheduleStatus } from './ScheduleGrid'
import { DayStrip } from './DayStrip'
import { DragGhost } from './DragGhost'
import { Filters } from './Filters'
import { MonthCard, type MonthStatus } from './MonthView'
import { ShortcutsHelpDialog } from './ShortcutsHelpDialog'
import { eyebrowClass, primaryButtonClass } from './styles'
import { ViewSwitch } from './ViewSwitch'
import { WeekNav, iconButtonClass } from './WeekNav'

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
  /**
   * A API pode ter gravado uma alteração cuja resposta falhou (modo API).
   * Com `true`, a tela relê as semanas envolvidas depois da volta atrás
   * (D-84, complemento). Padrão `false` (API fake).
   */
  readonly failureMayHaveSaved?: boolean
  /**
   * Chamado em todo "Tentar de novo" de carga, depois de a tela pedir de novo
   * o que falhou: a rota relê o que só ela usa (a clínica do aviso de modo).
   */
  readonly onRetryLoad?: () => void
  readonly onParamsChange: (
    next: AgendaParams,
    options: { replace: boolean },
  ) => void
}

const NO_PROFESSIONALS: readonly Professional[] = []

/** O que foi enviado numa criação que falhou, guardado para o "Revisar" (D-46, item 5). */
interface ReviewDraft {
  /** Os campos enviados, com o nome já normalizado. */
  readonly values: NewAppointmentInput
  /** Recusa da API com campo: a mensagem aparece nele. */
  readonly fieldError: NewAppointmentFieldError | null
  /** Recusa da API sem campo: a mensagem aparece no topo do modal. */
  readonly topError: string | null
}

/**
 * Aviso depois de uma ação do menu, do desfazer ou da nova consulta (D-19,
 * D-27, D-28, D-31, D-35, D-46, D-47).
 */
interface ActionFeedback {
  /** Muda a cada aviso, para o leitor de tela anunciar mesmo texto repetido. */
  readonly id: number
  readonly kind: 'success' | 'error'
  readonly message: string
  /**
   * Botões do aviso: "Remarcar" no de "Não compareceu" (D-31), "Desfazer" no
   * de Cancelar (D-34) e no alerta de falha do próprio desfazer (D-35, item 7).
   */
  readonly actions: readonly NoticeShortcut[]
  /** Tela (semana, dia e filtros) em que o aviso apareceu. */
  readonly viewKey: string
  /** Aviso de criação: a consulta criada, para o "Ver consulta" (D-47, item 5). */
  readonly created?: Appointment
  /**
   * Alerta de criação que falhou: os dados do "Revisar". Somem junto com o
   * alerta (D-46, item 8).
   */
  readonly review?: ReviewDraft
  /**
   * Alerta de remarcação que falhou: os dados do "Revisar" (D-60, item 6).
   * Somem junto com o alerta.
   */
  readonly rescheduleReview?: RescheduleReviewDraft
}

/** O que foi enviado numa remarcação que falhou, guardado para o "Revisar" (D-60, item 6). */
interface RescheduleReviewDraft {
  /** A consulta como era antes da remarcação (a versão que voltou). */
  readonly appointment: Appointment
  /** Data e horário escolhidos no modal. */
  readonly values: { readonly date: string; readonly time: string }
  /** Recusa da API com campo: a mensagem aparece nele. */
  readonly fieldError: RescheduleError | null
}

/** O que o aviso guarda além do texto e dos botões. */
type FeedbackExtras = Pick<
  ActionFeedback,
  'created' | 'review' | 'rescheduleReview'
>

/**
 * Foco decidido agora e aplicado depois de a tela desenhar o resultado: a
 * resposta do desfazer (D-36, itens 4 e 5), a linha da consulta criada (D-47,
 * item 3), o "Revisar" (D-46, item 7) e o "Ver consulta" (D-47, item 6).
 */
type PendingFocus =
  | {
      readonly kind: 'appointment'
      readonly id: Appointment['id']
      /**
       * Tela (`viewKeyOf`) em que a consulta vai aparecer, quando a URL ainda
       * vai mudar ("Ver consulta"): o foco espera a tela e a lista chegarem.
       */
      readonly viewKey?: string
      /** `preventScroll` depois de soltar um arraste (D-66, item 4). */
      readonly focusOptions?: FocusOptions
    }
  | { readonly kind: 'notice-action'; readonly actionId: string }

/** Diálogo aberto sobre a agenda, com a consulta de quando foi aberto. */
type OpenDialog =
  | { readonly kind: 'cancel'; readonly appointment: Appointment }
  | {
      readonly kind: 'reschedule'
      readonly appointment: Appointment
      /** Relógio de quando o modal abriu (sugestão e validação, D-23). */
      readonly now: Date
      /**
       * Quem abriu: o ⋯ da consulta ou o botão "Remarcar" do aviso. Fechar
       * sem salvar devolve o foco a ele (D-32, item 6).
       */
      readonly openedFrom: 'menu' | 'notice'
      /**
       * Aberto pelo "Revisar" (D-60, item 6): a data enviada, o erro da API e
       * o botão que recebe o foco de volta. `null` nas outras aberturas.
       */
      readonly review:
        (RescheduleReviewDraft & { readonly actionId: string }) | null
    }
  | {
      readonly kind: 'shortcuts'
      /** Quem tinha o foco ao abrir a ajuda; recebe de volta ao fechar (D-41, item 5). */
      readonly returnFocusTo: Element | null
    }
  | {
      readonly kind: 'new-appointment'
      /** Relógio de quando o modal abriu (valores iniciais e mínimo da data, D-44). */
      readonly openedAt: Date
      readonly values: NewAppointmentInput
      /**
       * Aberto pelo "Revisar" (D-46, item 5): os erros da API e o botão que
       * recebe o foco de volta. `null` quando aberto pelo cabeçalho.
       */
      readonly review: (ReviewDraft & { readonly actionId: string }) | null
    }

/**
 * Uma troca de semana ou, na visão do mês, de mês: a anterior, a próxima ou a
 * de hoje (D-14, D-37, D-49).
 */
type PeriodStep = Parameters<typeof changeWeek>[1]

/**
 * Mudança de tela (semana, dia, filtro ou busca) pedida e ainda não aplicada.
 * A página grava na URL e o router aplica numa transição, então os `params`
 * novos só chegam numa renderização seguinte. Até lá, a mudança seguinte
 * parte daqui, e não do que ainda está na tela: ← ← rápido anda duas semanas,
 * e um filtro trocado logo depois de → fica na semana nova.
 */
interface PendingParamsChange {
  readonly target: AgendaParams
  /** Telas (`viewKeyOf`) por onde a mudança passa até chegar ao destino. */
  readonly passingThrough: readonly string[]
  /**
   * Só na troca de semana: quem tinha o foco ao pedir a troca (D-40, item 1),
   * conferido quando ela chega. `null` nas outras mudanças, em que o foco
   * está no próprio controle.
   */
  readonly focused: HTMLElement | null
}

/**
 * Identifica o que está na tela: trocar dia, semana, filtro ou visão some com
 * o aviso (D-19; D-51, item 5).
 */
function viewKeyOf(params: AgendaParams): string {
  return [
    viewOf(params),
    params.week,
    params.day,
    params.professionalId,
    params.status,
    params.query,
  ].join('|')
}

/** Identifica o botão do aviso (`data-notice-action`), para achar e focar. */
function noticeActionId(
  action: Pick<NoticeShortcut, 'kind' | 'appointmentId'>,
): string {
  return `${action.kind}:${action.appointmentId}`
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

/**
 * Na grade, o bloco já está na coluna do dia que o cache diz? Logo depois
 * de uma remarcação para outro dia, uma renderização ainda pode mostrar o
 * bloco antigo, que vai sumir: focar nele perderia o foco. Fora da grade
 * (lista do dia), o botão é sempre o certo.
 */
function isDrawnWhereCached(
  button: HTMLElement,
  appointmentId: string,
  week: readonly Appointment[] | undefined,
): boolean {
  const column = button.closest<HTMLElement>('[data-schedule-day]')
  if (!column) return true
  const cached = week?.find((a) => a.id === appointmentId)
  if (!cached) return true
  return column.dataset.scheduleDay === toDayKey(Date.parse(cached.start))
}

export function AgendaScreen({
  api,
  now,
  clock,
  params,
  simulatingFailures = false,
  failureMayHaveSaved = false,
  onRetryLoad,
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

  // A grade desenha 7 dias a partir de 760 px e só o dia da URL abaixo
  // disso (D-76). Na lista e no mês, a largura não muda o que se mostra.
  const scheduleSpan: ScheduleSpan = useIsDesktop() ? 'week' : 'day'
  // O mesmo valor para as respostas da API, que chegam depois (ver
  // `latestParams`): a janela pode ter mudado de largura enquanto salvava.
  const latestScheduleSpan = useRef(scheduleSpan)
  useEffect(() => {
    latestScheduleSpan.current = scheduleSpan
  })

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

  // A lista do dia na visão da semana e na grade do celular; a semana inteira
  // na grade do desktop (D-69, item 6; D-76, item 2).
  const visible = useMemo(
    () => appointments && shownAppointments(appointments, params, scheduleSpan),
    [appointments, params, scheduleSpan],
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

  // --- Grade de horários (D-69 a D-72) --------------------------------------
  // A faixa de horas usa a semana toda, sem filtro, para a grade não mudar de
  // altura quando a recepção filtra (D-72, item 1).
  const scheduleRange = useMemo(
    () =>
      appointments
        ? weekHourRange(appointments, params.week)
        : CLINIC_HOUR_RANGE,
    [appointments, params.week],
  )
  // Carregando ou com erro, a grade fica sem blocos (D-69, item 8).
  const scheduleBlocks = useMemo(
    () => layoutWeek(visible ?? [], params.week, scheduleRange),
    [visible, params.week, scheduleRange],
  )
  // As colunas que a grade desenha: 7 ou 1 (D-76, item 1).
  const shownScheduleDays = useMemo(
    () => scheduleDays(params, scheduleSpan),
    [params, scheduleSpan],
  )
  const scheduleStatus: ScheduleStatus =
    listState.kind === 'error'
      ? 'error'
      : listState.kind === 'loading'
        ? 'loading'
        : 'ready'

  // --- Ações do menu ⋯ (issue #19) ---------------------------------------
  const queryClient = useQueryClient()
  const {
    applyAppointmentAction,
    undoCancellation,
    canUndoCancellation,
    createAppointment,
    canCreateAppointment,
    pendingIds,
    isPending,
  } = useAppointmentAction(api, { failureMayHaveSaved })

  // --- Visão do mês (D-49 a D-56) -------------------------------------------
  const view = viewOf(params)
  const isMonthView = view === 'month'
  // A grade de horários navega por semana, como a visão da semana (D-68,
  // item 4): só o mês troca os nomes de ‹ › e os textos da ajuda.
  const isScheduleView = view === 'schedule'
  // A faixa de dias escolhe o dia da lista e, no celular, o da grade
  // (D-76, item 1). Na grade do desktop e no mês, ela não existe.
  const showsDayStrip =
    view === 'week' || (isScheduleView && scheduleSpan === 'day')
  // Na visão da semana a lista fica vazia e nenhuma semana a mais é buscada.
  const gridWeeks = useMemo(
    () => (isMonthView ? monthWeeks(params.day) : []),
    [isMonthView, params.day],
  )
  const monthQueries = useMonthAppointments(api, gridWeeks, isPending)
  // Cada semana: chegou (tem dados), falhou sem dados, ou ainda carrega.
  const monthLoading = monthQueries.some(
    (query) => query.data === undefined && !query.isError,
  )
  const monthFailed = monthQueries.some(
    (query) => query.data === undefined && query.isError,
  )
  const monthStatus: MonthStatus = monthFailed
    ? 'error'
    : monthLoading
      ? 'loading'
      : 'ready'
  // Contagem de cada dia da grade (D-50, item 2): "…" na semana que carrega e
  // "—" na que falhou. A regra está em `dayCountsForMonth`.
  const monthWeekData = new Map<DayKey, MonthWeekData>(
    gridWeeks.map((week, index) => {
      const query = monthQueries[index]
      return [week, query?.data ?? (query?.isError ? 'unavailable' : 'loading')]
    }),
  )
  const monthCounts = isMonthView
    ? dayCountsForMonth(
        params.day,
        (week) => monthWeekData.get(week) ?? 'loading',
        params.professionalId,
      )
    : {}
  const monthCountOf = (day: DayKey): DayCount => monthCounts[day] ?? 'loading'
  // O total só aparece com todas as semanas (D-50, item 5).
  const monthTotalCount =
    isMonthView && monthStatus === 'ready'
      ? monthTotal(
          monthQueries.flatMap((query) => query.data ?? []),
          params.day,
          params.professionalId,
        )
      : null
  const monthGridRef = useRef<HTMLDivElement>(null)
  // Dia da grade que recebe o foco quando o mês dele aparecer (PageUp,
  // PageDown e T com o foco na grade, D-52, itens 2 e 5).
  const [gridFocusRequest, setGridFocusRequest] = useState<DayKey | null>(null)

  const titleRef = useRef<HTMLHeadingElement>(null)

  // "Tentar de novo" com o foco: o botão some quando a busca volta a andar
  // (semana: o card passa a carregar) ou dá certo (mês: o alerta sai). O foco
  // estava nele e cairia no corpo da página; vai para o título do card, o
  // destino de sempre quando o foco se perde (D-40, item 1; D-52, item 5).
  // Se a busca falha de novo no mês, o botão fica e o foco também.
  const retryButton = useRef<HTMLElement | null>(null)
  function watchRetryButton(button: HTMLElement) {
    retryButton.current = document.activeElement === button ? button : null
  }
  /**
   * O que todo "Tentar de novo" relê além das consultas: os profissionais, se
   * falharam (sem eles, o filtro e os nomes ficam vazios), e o que a rota
   * pedir (`onRetryLoad`). O estado vem do cache na hora do clique: a tela não
   * desenha de novo só porque os profissionais falharam.
   */
  function retryOtherLoads() {
    const professionalsState = queryClient.getQueryState(
      agendaQueryKeys.professionals(),
    )
    if (professionalsState?.status === 'error') {
      void professionalsQuery.refetch()
    }
    onRetryLoad?.()
  }
  useEffect(() => {
    const button = retryButton.current
    if (!button) return
    if (button.isConnected) {
      // Quem tirou o foco do botão já escolheu outro lugar.
      if (document.activeElement !== button) retryButton.current = null
      return
    }
    retryButton.current = null
    const active = document.activeElement
    if (!active || active === document.body) titleRef.current?.focus()
  })

  const [feedback, setFeedback] = useState<ActionFeedback | null>(null)
  // Foco a aplicar depois de a tela desenhar (ver `PendingFocus`).
  const pendingFocus = useRef<PendingFocus | null>(null)
  const feedbackCount = useRef(0)
  const viewKey = viewKeyOf(params)
  // A resposta da API chega depois; ela precisa da tela de agora, não da do clique.
  const latestParams = useRef(params)
  useEffect(() => {
    latestParams.current = params
  })
  // O aviso só vale para a tela em que apareceu (CA-109).
  const visibleFeedback = feedback?.viewKey === viewKey ? feedback : null

  function showFeedback(
    kind: ActionFeedback['kind'],
    message: string,
    actions: readonly NoticeShortcut[] = [],
    extras: FeedbackExtras = {},
  ) {
    feedbackCount.current += 1
    setFeedback({
      id: feedbackCount.current,
      kind,
      message,
      actions,
      viewKey: viewKeyOf(latestParams.current),
      ...extras,
    })
  }

  /**
   * Foco depois da ação (D-19). Só mexe no foco se ele ainda está no ⋯ da
   * consulta (ou se perdeu): quem já foi para outro lugar enquanto salvava não
   * é puxado de volta. `focusOptions` com `preventScroll` depois de soltar
   * um arraste, para a página não pular até o ⋯ (D-66, item 4).
   */
  function moveFocusAfterAction(
    appointmentId: string,
    previousIds: readonly string[],
    focusOptions?: FocusOptions,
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
    const nextIds = shownAppointments(
      week ?? [],
      current,
      latestScheduleSpan.current,
    ).map((a) => a.id)
    const target = focusTargetAfterAction(previousIds, nextIds, appointmentId)
    if (target.kind === 'title') {
      titleRef.current?.focus(focusOptions)
    } else if (viewOf(current) === 'schedule') {
      // Na grade, o bloco que muda de dia é desenhado de novo noutra coluna
      // (outro nó): o foco espera a tela desenhar o cache novo (D-73,
      // item 5), pelo efeito de `pendingFocus`.
      pendingFocus.current = {
        kind: 'appointment',
        id: target.id,
        focusOptions,
      }
    } else {
      findMenuButton(card, target.id)?.focus(focusOptions)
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

  function focusMenuButton(appointmentId: string, focusOptions?: FocusOptions) {
    const card = titleRef.current?.closest('section')
    const button = findMenuButton(card, appointmentId)
    if (button) button.focus(focusOptions)
    else titleRef.current?.focus(focusOptions)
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
      setDialog({
        kind: 'reschedule',
        appointment,
        now: getNow(),
        openedFrom: 'menu',
        review: null,
      })
      return
    }
    handleAction(appointment, action)
  }

  // --- Atalho "Remarcar" do aviso de "Não compareceu" (D-31 a D-33) --------
  const noticeRef = useRef<HTMLDivElement>(null)

  /**
   * A consulta do atalho sai do cache da semana pelo id, não da lista
   * filtrada: ela pode ter saído da lista pelo filtro (D-33) e a versão do
   * cache é a que a API devolveu (D-31, item 4).
   */
  function cachedAppointment(appointmentId: string): Appointment | undefined {
    return appointments?.find((a) => a.id === appointmentId)
  }

  function openRescheduleFromNotice(appointmentId: string) {
    // Salvando outra ação ou fora do cache: o botão não faz nada (D-31,
    // item 5; D-33). A ref de pendentes responde antes de renderizar de novo.
    if (isPending(appointmentId)) return
    const appointment = cachedAppointment(appointmentId)
    if (!appointment) return
    setDialog({
      kind: 'reschedule',
      appointment,
      now: getNow(),
      openedFrom: 'notice',
      review: null,
    })
  }

  function toNoticeAction(
    action: NoticeShortcut,
    feedback: ActionFeedback,
  ): NoticeAction {
    // "Ver consulta" e "Revisar" (D-46, D-47) não dependem do cache: a
    // consulta pode estar noutra semana ou nem existir (a criação falhou).
    if (action.kind === 'view' || action.kind === 'review') {
      const id = noticeActionId(action)
      return {
        id,
        label: action.label,
        accessibleName: action.accessibleName,
        disabled: false,
        onActivate: () => {
          if (action.kind === 'view' && feedback.created) {
            showCreatedAppointment(feedback.created)
          } else if (action.kind === 'review' && feedback.review) {
            openReview(feedback.review, id)
          } else if (action.kind === 'review' && feedback.rescheduleReview) {
            openRescheduleReview(feedback.rescheduleReview, id)
          }
        },
      }
    }
    const pending = pendingIds.has(action.appointmentId)
    const appointment = cachedAppointment(action.appointmentId)
    // Desfazendo: o texto muda junto com o nome (D-36, item 3).
    const labels =
      action.kind === 'undo' && pending && appointment
        ? undoingLabels(appointment.patientName)
        : action
    return {
      id: noticeActionId(action),
      label: labels.label,
      accessibleName: labels.accessibleName,
      disabled: pending || !appointment,
      onActivate: () =>
        action.kind === 'undo'
          ? handleUndo(action.appointmentId)
          : openRescheduleFromNotice(action.appointmentId),
    }
  }

  /** Botões do aviso. Sem desfazer na API, o "Desfazer" não é oferecido. */
  function noticeActionsOf(feedback: ActionFeedback): NoticeAction[] {
    return feedback.actions
      .filter((action) => action.kind !== 'undo' || canUndoCancellation)
      .map((action) => toNoticeAction(action, feedback))
  }

  /**
   * Fechou o modal aberto pelo aviso sem salvar: o foco volta ao botão que o
   * abriu (D-32, item 6). Se o aviso já mudou nesse meio-tempo, vale o ⋯ da
   * consulta (ou o título do card).
   */
  function focusNoticeAction(appointmentId: string) {
    const button = findNoticeButton(`reschedule:${appointmentId}`)
    if (button) button.focus()
    else focusMenuButton(appointmentId)
  }

  /** Botão de um aviso, no de sucesso ou no alerta (o "Desfazer" pode estar nos dois). */
  function findNoticeButton(actionId: string): HTMLElement | null {
    const selector = noticeActionSelector(actionId)
    return (
      noticeRef.current?.querySelector<HTMLElement>(selector) ??
      alertRef.current?.querySelector<HTMLElement>(selector) ??
      null
    )
  }

  // --- "Desfazer" do aviso de Cancelar (D-34 a D-36) ------------------------
  const alertRef = useRef<HTMLDivElement>(null)
  // Mudança de tela pedida e ainda não aplicada: ver `PendingParamsChange`.
  const pendingChange = useRef<PendingParamsChange | null>(null)

  /**
   * Sem otimismo (D-35, item 5): a pílula continua "Cancelada" e o botão
   * mostra "Desfazendo…" até a API responder. O aviso troca pelo resultado.
   */
  function handleUndo(appointmentId: string) {
    // Clique duplo: a ref de pendentes responde antes de renderizar de novo.
    if (isPending(appointmentId)) return
    const cancelled = cachedAppointment(appointmentId)
    if (!cancelled) return
    const actionId = noticeActionId({ kind: 'undo', appointmentId })

    // D-36, itens 4 e 5: o foco só é levado se ainda está no botão (ou se
    // perdeu quando ele saiu da tela); quem já foi para outro lugar fica lá.
    const focusIsOnButton = () => {
      const active = document.activeElement
      return (
        !active ||
        active === document.body ||
        !active.isConnected ||
        active === findNoticeButton(actionId)
      )
    }

    undoCancellation(cancelled, getNow()).then(
      (restored) => {
        if (focusIsOnButton()) {
          pendingFocus.current = { kind: 'appointment', id: restored.id }
        }
        showFeedback('success', undoSuccessMessage(restored))
      },
      (error: unknown) => {
        if (error instanceof ActionInProgressError) return
        const failure = undoFailureNotice(cancelled, error)
        if (focusIsOnButton()) {
          // Falha: o mesmo botão reaparece no alerta e o foco fica nele.
          // Recusa: sem botão, o foco vai para a consulta.
          pendingFocus.current =
            failure.actions.length > 0
              ? { kind: 'notice-action', actionId }
              : { kind: 'appointment', id: appointmentId }
        }
        showFeedback('error', failure.message, failure.actions)
      },
    )
  }

  // Aplica o foco pendente depois de a tela desenhar o resultado. A linha da
  // consulta pode chegar numa renderização seguinte à do aviso (o cache e o
  // aviso mudam em momentos diferentes): enquanto o cache já a tem na lista
  // filtrada mas a tela ainda não, espera a próxima. Com um diálogo aberto, a
  // página é inerte: espera ele fechar.
  useEffect(() => {
    const target = pendingFocus.current
    if (!target || dialog) return
    if (target.kind === 'notice-action') {
      pendingFocus.current = null
      findNoticeButton(target.actionId)?.focus()
      return
    }
    if (target.viewKey !== undefined && target.viewKey !== viewKey) {
      // A URL ainda não trouxe a tela da consulta; se outra mudança passou
      // na frente (o Voltar do navegador), desiste.
      if (!pendingChange.current) pendingFocus.current = null
      return
    }
    // Na visão do mês não há linhas: a resposta de uma ação pedida na semana
    // chegou depois da troca, e o foco fica onde está.
    if (viewOf(latestParams.current) === 'month') {
      pendingFocus.current = null
      return
    }
    const card = titleRef.current?.closest('section')
    const button = findMenuButton(card, target.id)
    const current = latestParams.current
    const week = queryClient.getQueryData<Appointment[]>(
      agendaQueryKeys.week(current.week),
    )
    if (button && isDrawnWhereCached(button, target.id, week)) {
      pendingFocus.current = null
      button.focus(target.focusOptions)
      return
    }
    // Semana ainda carregando ("Ver consulta" noutra semana): espera a lista.
    if (!week) return
    const inList = shownAppointments(
      week,
      current,
      latestScheduleSpan.current,
    ).some((a) => a.id === target.id)
    if (inList) return
    pendingFocus.current = null
    titleRef.current?.focus(target.focusOptions)
  })

  /**
   * Salvar do modal de remarcar (D-60): o modal fecha e, depois que ele sai
   * da tela, a remarcação segue por `submitReschedule`.
   */
  function saveReschedule(
    appointment: Appointment,
    start: Date,
    values: { date: string; time: string },
    reviewing: boolean,
  ) {
    // Remarcar de novo pelo "Revisar" tira o alerta na hora (D-60, item 6).
    if (reviewing) setFeedback(null)
    const previousIds = (visible ?? []).map((a) => a.id)
    closeDialog(() => {
      // Como no Cancelar: o foco volta ao ⋯ (ou ao título, se a consulta não
      // está na lista) antes da ação, que decide o foco seguinte (D-19).
      focusMenuButton(appointment.id)
      submitReschedule(appointment, start, values, previousIds)
    })
  }

  /**
   * Remarcação otimista (D-60), comum ao modal e ao soltar um arraste (D-61,
   * item 3): a consulta já aparece na nova data (o hook mexe no cache das
   * duas semanas) e o foco segue a D-19 com a lista nova. O aviso de sucesso
   * só vem com a resposta; falha e recusa devolvem a consulta à data de
   * antes e mostram o alerta com "Revisar". Quem chama já pôs o foco no ⋯
   * da consulta; `previousIds` é a lista de antes, para a D-19.
   */
  function submitReschedule(
    appointment: Appointment,
    start: Date,
    values: { date: string; time: string },
    previousIds: readonly string[],
    focusOptions?: FocusOptions,
  ) {
    applyAppointmentAction(
      { appointment, action: 'reschedule', now: getNow(), start },
      {
        onOptimisticUpdate: () =>
          moveFocusAfterAction(appointment.id, previousIds, focusOptions),
      },
    ).then(
      (saved) =>
        showFeedback('success', actionSuccessMessage(saved, 'reschedule')),
      (error: unknown) => {
        if (error instanceof ActionInProgressError) return
        const field = rescheduleRefusalField(error)
        // Recusa sem campo (o status mudou, D-08): só o motivo, sem
        // "Revisar", porque remarcar de novo daria a mesma recusa.
        if (isActionRefusal(error) && field === null) {
          showFeedback(
            'error',
            actionFailureMessage(appointment, 'reschedule', error),
          )
          keepFocusAfterRollback(appointment.id, focusOptions)
          return
        }
        const review = rescheduleReviewShortcut(appointment)
        showFeedback(
          'error',
          field
            ? rescheduleRefusedMessage(appointment)
            : rescheduleFailureMessage(appointment),
          [review],
          {
            rescheduleReview: {
              appointment,
              values,
              fieldError: field
                ? { field, message: (error as Error).message }
                : null,
            },
          },
        )
        // D-60, item 7: o foco não se move. Se se perdeu, vai para o ⋯ da
        // consulta que voltou ou, se ela não está na lista, para o "Revisar".
        setTimeout(() => {
          const active = document.activeElement
          if (active && active !== document.body && active.isConnected) return
          const card = titleRef.current?.closest('section')
          const button =
            findMenuButton(card, appointment.id) ??
            findNoticeButton(noticeActionId(review))
          if (button) button.focus(focusOptions)
          else titleRef.current?.focus(focusOptions)
        }, 0)
      },
    )
  }

  /**
   * Soltou uma consulta num dia da faixa (D-61, D-63): o mesmo horário de
   * parede no dia do alvo, validado com o relógio de agora e as consultas da
   * semana em cache. Na grade (D-74), `time` é o horário da faixa do encaixe. Se não vale, nada muda e aparece o alerta com
   * "Revisar" (D-63, itens 4 a 6), sem mover o foco. Se vale, segue o mesmo
   * caminho do modal; o foco vai para o ⋯ e segue a D-19 sem rolar a
   * página, mesmo que estivesse em outro lugar antes do arraste (D-66,
   * item 4).
   */
  function dropAppointment(dragged: Appointment, day: DayKey, time?: string) {
    // A versão do cache é a mais nova (a semana pode ter sido buscada de novo).
    const appointment = cachedAppointment(dragged.id) ?? dragged
    const target = dropTarget({
      appointment,
      professionalName: professionalNameOf(appointment),
      now: getNow(),
      others: cachedAppointmentsFor(day),
      day,
      time,
    })
    // O mesmo início de agora (a origem, D-74, item 5): nada, nem aviso.
    if (target.start.getTime() === Date.parse(appointment.start)) return
    if (target.error) {
      showFeedback(
        'error',
        rescheduleDropRefusedMessage(
          appointment,
          target.start,
          target.error.message,
        ),
        [rescheduleReviewShortcut(appointment)],
        {
          rescheduleReview: {
            appointment,
            values: target.values,
            fieldError: target.error,
          },
        },
      )
      return
    }
    const previousIds = (visible ?? []).map((a) => a.id)
    const noScroll = { preventScroll: true }
    focusMenuButton(appointment.id, noScroll)
    submitReschedule(
      appointment,
      target.start,
      target.values,
      previousIds,
      noScroll,
    )
  }

  /** "Revisar" da remarcação: reabre com a data enviada e o erro da API (D-60, item 6). */
  function openRescheduleReview(
    review: RescheduleReviewDraft,
    actionId: string,
  ) {
    if (isPending(review.appointment.id)) return
    setDialog({
      kind: 'reschedule',
      // A versão do cache é a que voltou; fora do cache, a de antes da ação.
      appointment:
        cachedAppointment(review.appointment.id) ?? review.appointment,
      now: getNow(),
      openedFrom: 'notice',
      review: { ...review, actionId },
    })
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
      (saved) =>
        showFeedback(
          'success',
          actionSuccessMessage(saved, action),
          successNoticeActions(saved, action),
        ),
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
  function keepFocusAfterRollback(
    appointmentId: string,
    focusOptions?: FocusOptions,
  ) {
    setTimeout(() => {
      const active = document.activeElement
      if (active && active !== document.body && active.isConnected) return
      focusMenuButton(appointmentId, focusOptions)
    }, 0)
  }

  // --- Nova consulta (D-42 a D-48) -----------------------------------------
  const newAppointmentButtonRef = useRef<HTMLButtonElement>(null)
  // Sem a lista de profissionais, o campo Profissional não teria opções: o
  // botão fica com aria-disabled e não abre (D-48, item 5).
  const canOpenNewAppointment = professionalsQuery.data !== undefined

  /** Abre pelo cabeçalho, com os valores iniciais da D-44. */
  function openNewAppointment() {
    if (!canOpenNewAppointment) return
    const openedAt = getNow()
    const initial = initialNewAppointmentValues(
      params.day,
      params.professionalId,
      openedAt,
    )
    setDialog({
      kind: 'new-appointment',
      openedAt,
      values: {
        patientName: '',
        ...initial,
        // Filtro com um profissional que não está na lista: vem vazio.
        professionalId: professionalsById.has(initial.professionalId)
          ? initial.professionalId
          : '',
      },
      review: null,
    })
  }

  /** "Revisar": reabre com o que foi enviado e o erro da API (D-46, item 5). */
  function openReview(review: ReviewDraft, actionId: string) {
    setDialog({
      kind: 'new-appointment',
      openedAt: getNow(),
      values: review.values,
      review: { ...review, actionId },
    })
  }

  /**
   * Consultas da semana da data que a tela já tem, para o modal conferir o
   * conflito (D-45, item 4). Semana fora do cache: nada, e só a API confere.
   */
  function cachedAppointmentsFor(date: string): readonly Appointment[] {
    if (!isValidDayKey(date)) return []
    return (
      queryClient.getQueryData<Appointment[]>(
        agendaQueryKeys.week(startOfWeek(date)),
      ) ?? []
    )
  }

  /** A consulta está na lista que a tela mostra agora (pelo cache). */
  function isInCurrentList(appointmentId: string): boolean {
    const current = latestParams.current
    // Na visão do mês não há lista (D-51, item 4).
    if (viewOf(current) === 'month') return false
    const week = queryClient.getQueryData<Appointment[]>(
      agendaQueryKeys.week(current.week),
    )
    return shownAppointments(
      week ?? [],
      current,
      latestScheduleSpan.current,
    ).some((a) => a.id === appointmentId)
  }

  /** O foco está no ⋯ da consulta, ou se perdeu (o elemento saiu da tela). */
  function focusIsOnRowOrLost(appointmentId: string): boolean {
    const active = document.activeElement
    if (!active || active === document.body || !active.isConnected) return true
    const card = titleRef.current?.closest('section')
    return active === findMenuButton(card, appointmentId)
  }

  /**
   * Criação otimista (D-46): o modal fecha e a linha provisória já está no
   * cache. O aviso de sucesso só vem com a resposta (D-47, item 4); falha e
   * recusa tiram a linha e mostram o alerta com "Revisar".
   */
  function handleCreate(input: NewAppointmentInput, start: Date) {
    // Criar de novo pelo "Revisar" tira o alerta na hora (D-46, item 5).
    if (dialog?.kind === 'new-appointment' && dialog.review) setFeedback(null)
    const { provisionalId, saved } = createAppointment({
      input,
      start,
      now: getNow(),
    })
    closeDialog(() => {
      // D-47, item 3: o ⋯ da linha nova, se ela aparece na lista (a linha
      // pode chegar numa renderização seguinte); senão, "Nova consulta".
      if (isInCurrentList(provisionalId)) {
        pendingFocus.current = { kind: 'appointment', id: provisionalId }
      } else {
        newAppointmentButtonRef.current?.focus()
      }
    })

    saved.then(
      (created) => {
        // A linha provisória dá lugar à definitiva (outro id, outro nó): o
        // foco que estava nela passa para ela de novo.
        if (focusIsOnRowOrLost(provisionalId)) {
          pendingFocus.current = { kind: 'appointment', id: created.id }
        }
        // "Ver consulta" só quando ela não está na lista da tela (D-47, item 5).
        showFeedback(
          'success',
          newAppointmentSuccessMessage(created),
          isInCurrentList(created.id) ? [] : [viewShortcut(created)],
          { created },
        )
      },
      (error: unknown) => {
        const review = reviewShortcut(provisionalId, input.patientName)
        // D-46, item 7: o foco não se move, salvo se estava no ⋯ provisório,
        // que deixou de existir; aí vai para o "Revisar".
        if (focusIsOnRowOrLost(provisionalId)) {
          pendingFocus.current = {
            kind: 'notice-action',
            actionId: noticeActionId(review),
          }
        }
        const refusal = newAppointmentRefusal(error)
        showFeedback(
          'error',
          newAppointmentFailureMessage(input.patientName, error),
          [review],
          {
            review: {
              values: input,
              fieldError:
                refusal?.field != null
                  ? { field: refusal.field, message: refusal.message }
                  : null,
              topError:
                refusal && refusal.field === null ? refusal.message : null,
            },
          },
        )
      },
    )
  }

  /** Fechou sem criar: o foco volta a quem abriu (D-42; D-46, item 5). */
  function closeNewAppointment(reviewActionId: string | null) {
    closeDialog(() => {
      const review = reviewActionId && findNoticeButton(reviewActionId)
      if (review) review.focus()
      else newAppointmentButtonRef.current?.focus()
    })
  }

  /**
   * "Ver consulta" (D-47, item 6): a semana e o dia dela, sem os filtros que
   * a escondem, numa entrada nova do histórico. O foco vai para o ⋯ dela
   * quando a tela e a lista chegarem.
   */
  function showCreatedAppointment(created: Appointment) {
    const next = change((base) => showAppointmentParams(base, created))
    pendingFocus.current = {
      kind: 'appointment',
      id: created.id,
      viewKey: viewKeyOf(next),
    }
  }

  // Mudança pedida e ainda não aplicada: ver `PendingParamsChange`. A ref é
  // declarada lá em cima, junto de `pendingFocus`, cujo efeito também a lê.
  useEffect(() => {
    const pending = pendingChange.current
    if (!pending) return
    if (viewKey === viewKeyOf(pending.target)) {
      pendingChange.current = null
      // D-40, item 1: o elemento que tinha o foco sumiu com a troca (o ⋯ de
      // uma consulta, o botão do aviso): o foco vai para o título do card.
      if (pending.focused && !pending.focused.isConnected) {
        titleRef.current?.focus()
      }
    } else if (!pending.passingThrough.includes(viewKey)) {
      // Outra mudança passou na frente (por exemplo, o Voltar do navegador).
      pendingChange.current = null
    }
  })

  // Região viva: a busca só é anunciada quando a pessoa para de digitar.
  const announcedQuery = useDebouncedValue(
    params.query,
    ANNOUNCE_SEARCH_DELAY_MS,
  )
  const weekAnnouncement = useMemo(() => {
    if (!appointments) {
      return appointmentsQuery.isError ? '' : 'Carregando consultas…'
    }
    const announced = { ...params, query: announcedQuery }
    const count = shownAppointments(
      appointments,
      announced,
      scheduleSpan,
    ).length
    // Na grade do desktop, a frase é da semana (D-78, item 2); na do
    // celular, do dia, como na lista (D-76, item 7).
    return agendaAnnouncement(announced, count, scheduleSpan)
  }, [
    appointments,
    appointmentsQuery.isError,
    params,
    announcedQuery,
    scheduleSpan,
  ])
  // Na visão do mês (D-56, item 4): carregando, nada com erro (o alerta já é
  // anunciado), ou o total do mês.
  let announcement = weekAnnouncement
  if (isMonthView) {
    announcement =
      monthStatus === 'loading'
        ? 'Carregando consultas…'
        : monthTotalCount === null
          ? ''
          : monthAnnouncement(params.day, monthTotalCount)
  }

  /**
   * Toda mudança de semana, dia, filtro ou busca passa por aqui. `update`
   * recebe a tela mais nova pedida: a da mudança que a URL ainda não trouxe
   * (ver `PendingParamsChange`), ou a que está na tela.
   */
  function change(
    update: (base: AgendaParams) => AgendaParams,
    {
      replace = false,
      focused = null,
    }: { replace?: boolean; focused?: HTMLElement | null } = {},
  ): AgendaParams {
    // Trocar de dia, semana ou filtro tira o aviso da ação (CA-109) e o
    // foco que ainda ia ser levado.
    setFeedback(null)
    pendingFocus.current = null
    const pending = pendingChange.current
    const base = pending?.target ?? params
    const next = update(base)
    onParamsChange(next, { replace })
    // Nada muda na tela (T com hoje já selecionado e sem aviso): nada a esperar.
    if (!pending && viewKeyOf(next) === viewKey && !visibleFeedback) {
      return next
    }
    pendingChange.current = {
      target: next,
      passingThrough: [...(pending?.passingThrough ?? []), viewKeyOf(base)],
      focused,
    }
    return next
  }

  /**
   * O mesmo para os botões ‹ Hoje › e para os atalhos ←, → e T (D-37, item 1).
   * Troca de semana, ou de mês na visão do mês (D-49, item 4). `focused` é
   * quem tinha o foco, conferido depois da troca.
   */
  function goToPeriod(step: PeriodStep, focused: HTMLElement | null = null) {
    const pending = pendingChange.current
    change(
      (base) =>
        viewOf(base) === 'month'
          ? changeMonth(base, step, now)
          : changeWeek(base, step, now),
      {
        // Em ← ← rápido vale o foco da primeira tecla: na segunda ele pode
        // já ter se perdido numa tela de passagem.
        focused: pending ? pending.focused : focused,
      },
    )
  }

  /**
   * "Semana | Mês" (D-49, item 3; D-53): só põe ou tira a visão. A visão que
   * já está na tela (ou já pedida) não faz nada, nem entrada no histórico.
   * O foco fica no botão usado.
   */
  function switchView(next: AgendaView) {
    const base = pendingChange.current?.target ?? params
    if (viewOf(base) === next) return
    change((latest) => changeView(latest, next))
  }

  /**
   * Abre um dia da grade ou da lista do mês na visão da semana (D-49, item
   * 5). O botão do dia some com a troca, então o foco vai para o título do
   * card do dia (D-52, item 7), pelo mesmo caminho da D-40, item 1.
   */
  function openDay(day: DayKey, button: HTMLElement) {
    change((base) => openDayFromMonth(base, day), { focused: button })
  }

  /**
   * PageUp e PageDown na grade (D-52, item 2), e T com o foco nela (item 5):
   * troca de mês e leva o foco para `focusDay` quando a grade mostrar o mês
   * novo. Sem `focused`: quem cuida do foco é a grade, não o título.
   */
  function goToMonthFromGrid(step: PeriodStep, focusDay: DayKey) {
    setGridFocusRequest(focusDay)
    change((base) => changeMonth(base, step, now))
  }

  // --- Atalhos de teclado (D-37 a D-41) -------------------------------------
  const [shortcutsEnabled, setShortcutsEnabled] = useShortcutsPreference()
  const dayStripRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const shortcutsButtonRef = useRef<HTMLButtonElement>(null)

  // --- Arrastar e soltar na faixa (D-61 a D-67) -----------------------------
  // O gesto fica em `useAppointmentDrag`; as regras, em `lib/drag-target`.
  // Com o relógio do começo do arraste (D-61, item 2).
  const canStartDrag = (appointment: Appointment) =>
    canDrag(appointment, getNow(), isPending(appointment.id))
  const isDragShown = (id: Appointment['id']) =>
    visible?.some((a) => a.id === id) ?? false
  const dayStripTargets = useDayStripTargets(dayStripRef)
  const { drag, pressHandlers, ghostRef } = useAppointmentDrag({
    dayStripRef,
    ...dayStripTargets,
    canStart: canStartDrag,
    // A semana da faixa é a que está em cache para a lista (D-63, item 2).
    statesFor: (appointment) =>
      dragDayStates({
        appointment,
        professionalName: professionalNameOf(appointment),
        now: getNow(),
        others: appointments ?? [],
        days,
      }),
    isListed: isDragShown,
    onDrop: (appointment, day) => dropAppointment(appointment, day),
  })

  // --- Arrastar na grade de horários (D-73 a D-75) --------------------------
  // O mesmo gesto, com as faixas da grade como alvo. Sem a faixa de dias: na
  // grade ela não é alvo e não rola (D-76, itens 3 e 4).
  const scheduleGridRef = useRef<HTMLDivElement>(null)
  const scheduleTargets = useScheduleTargets(
    scheduleGridRef,
    scheduleRange,
    SLOT_HEIGHT_PX,
  )
  const { drag: scheduleDrag, pressHandlers: schedulePressHandlers } =
    useAppointmentDrag({
      ...scheduleTargets,
      canStart: canStartDrag,
      // As faixas dos dias desenhados (os 7, ou o do celular, em que o
      // arraste só muda o horário, D-76, item 3), com as consultas da semana
      // em cache (D-75, item 3).
      statesFor: (appointment) =>
        dragSlotStates({
          appointment,
          professionalName: professionalNameOf(appointment),
          now: getNow(),
          others: appointments ?? [],
          days: shownScheduleDays,
          range: scheduleRange,
        }),
      isListed: isDragShown,
      onDrop: (appointment, slot) =>
        dropAppointment(appointment, slot.day, slot.time),
    })

  useKeyboardShortcuts({
    enabled: shortcutsEnabled,
    dayStripRef,
    monthGridRef,
    monthView: isMonthView,
    dragging: drag !== null || scheduleDrag !== null,
    onShortcut: handleShortcut,
  })

  function handleShortcut(shortcut: Shortcut) {
    switch (shortcut) {
      // Na visão do mês, os três trocam de mês (D-52, item 3).
      case 'previousWeek':
        return goToPeriodByShortcut(-1)
      case 'nextWeek':
        return goToPeriodByShortcut(1)
      case 'today':
        return goToPeriodByShortcut('today')
      case 'focusSearch':
        return focusSearch()
      case 'openHelp':
        return openShortcutsHelp()
    }
  }

  /**
   * ←, → e T: a mesma troca dos botões, e o foco não se move (D-40, item 1).
   * Foco no corpo da página continua no corpo. Exceção: T com o foco na grade
   * do mês leva o foco para o dia de hoje (D-52, item 5); ← e → nunca chegam
   * aqui com o foco na grade, porque são dela (D-52, item 4).
   */
  function goToPeriodByShortcut(step: PeriodStep) {
    const active = document.activeElement
    if (
      step === 'today' &&
      active &&
      monthGridRef.current?.contains(active) &&
      viewOf(pendingChange.current?.target ?? params) === 'month'
    ) {
      goToMonthFromGrid('today', todayKey(now))
      return
    }
    const focused =
      active instanceof HTMLElement && active !== document.body ? active : null
    goToPeriod(step, focused)
  }

  /** /: foco na busca, cursor no fim e nada selecionado (D-37, item 3). */
  function focusSearch() {
    const input = searchInputRef.current
    if (!input) return
    input.focus()
    const end = input.value.length
    input.setSelectionRange(end, end)
  }

  /** ? ou botão "?" (D-41). */
  function openShortcutsHelp() {
    setDialog({ kind: 'shortcuts', returnFocusTo: document.activeElement })
  }

  /** O foco volta para quem o tinha, se ainda existe e não era o corpo; senão, para o botão "?". */
  function closeShortcutsHelp(returnFocusTo: Element | null) {
    closeDialog(() => {
      if (
        returnFocusTo instanceof HTMLElement &&
        returnFocusTo !== document.body &&
        returnFocusTo.isConnected
      ) {
        returnFocusTo.focus()
      } else {
        shortcutsButtonRef.current?.focus()
      }
    })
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
          {/* No celular o sobretítulo sai: repete o título (D-58, item 2). */}
          <p className={`${eyebrowClass} hidden desktop:block`}>
            <span aria-hidden="true" className="text-accent">
              —{' '}
            </span>
            Painel · Agenda
          </p>
          <h1 className="text-title-mobile font-bold desktop:text-title">
            {isMonthView ? 'Agenda do mês' : 'Agenda da semana'}
          </h1>
        </div>
        {/* Bloco de controles com duas partes, o grupo "Semana | Mês" e a
            navegação, que nunca se quebram por dentro (D-53, item 4). Quando
            não cabem ao lado do título, descem juntas para a linha de baixo;
            se nem assim couberem (desktop estreito), o grupo fica numa linha
            acima da navegação, as duas alinhadas à direita. No celular, cada
            parte ocupa a largura toda (D-53, item 5; D-58, item 3). */}
        <div className="flex basis-full flex-wrap items-center justify-end gap-x-4 gap-y-2 desktop:ml-auto desktop:basis-auto">
          {/* Primeiro do bloco, antes de ‹ Hoje ›: decide o que eles fazem. */}
          <ViewSwitch view={view} onChange={switchView} />
          {/* A navegação fica junta (D-48, item 3). No celular é uma grade de
              duas colunas e duas linhas (D-58, item 3): ‹ Hoje › à esquerda e
              "?" à direita; embaixo, o intervalo à esquerda e "Nova consulta"
              à direita. O intervalo e "Nova consulta" são `order-last`, então
              descem para a segunda linha sem mudar a ordem do DOM e do Tab. */}
          <div className="grid basis-full grid-cols-[1fr_auto] items-center gap-2 desktop:flex desktop:basis-auto desktop:flex-nowrap desktop:justify-end desktop:gap-x-4">
            <WeekNav
              unit={isMonthView ? 'month' : 'week'}
              rangeLabel={
                isMonthView
                  ? formatMonthLabel(params.day)
                  : formatWeekRange(days)
              }
              onPrevious={() => goToPeriod(-1)}
              onToday={() => goToPeriod('today')}
              onNext={() => goToPeriod(1)}
            />
            {/* Depois de ‹ Hoje › e antes da faixa na ordem do Tab (D-41, item 1).
              Abre a ajuda mesmo com os atalhos desligados: é o caminho para religar. */}
            <button
              ref={shortcutsButtonRef}
              type="button"
              aria-label="Atalhos de teclado"
              aria-haspopup="dialog"
              title="Atalhos de teclado"
              className={`${iconButtonClass} justify-self-end bg-card font-medium`}
              onClick={openShortcutsHelp}
            >
              ?
            </button>
            {/* Depois do "?" (D-48, item 1). No celular fica na linha do
              intervalo de datas, encostado na borda direita (D-58, item 3; o
              intervalo também é `order-last` e vem antes no DOM); no desktop
              fica na linha dos botões. Só a ordem visual muda: o intervalo não
              recebe foco. */}
            {canCreateAppointment && (
              <button
                ref={newAppointmentButtonRef}
                type="button"
                aria-haspopup="dialog"
                aria-disabled={!canOpenNewAppointment || undefined}
                className={`${primaryButtonClass} order-last justify-self-end max-desktop:whitespace-nowrap desktop:order-none`}
                onClick={openNewAppointment}
              >
                Nova consulta
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Na visão do mês, a faixa e a lista do dia dão lugar ao card do mês
          (D-51, item 1); na grade do desktop, ao card "Horários" (D-69, item
          1). Na grade do celular a faixa fica e escolhe o dia mostrado (D-76,
          item 1). */}
      {showsDayStrip && (
        <DayStrip
          ref={dayStripRef}
          days={days}
          selectedDay={params.day}
          today={today}
          countOf={countOf}
          // O dia é da semana desenhada na faixa; os filtros, os mais novos.
          // Uma entrada no histórico por troca de dia (D-14, item 6).
          onSelectDay={(day) =>
            change((base) => ({ ...base, week: params.week, day }))
          }
          // Na grade, a faixa nunca é alvo do arraste (D-76, item 3).
          drag={
            view === 'week' && drag
              ? { states: drag.states, overDay: drag.over }
              : null
          }
        />
      )}

      <Filters
        onlyProfessional={isMonthView}
        // Sem a faixa, o mesmo espaço que ela deixa acima dos filtros.
        className={showsDayStrip ? undefined : 'mt-5'}
        professionals={professionals}
        professionalId={params.professionalId}
        status={params.status}
        query={params.query}
        onProfessionalChange={(professionalId) =>
          change((base) => ({ ...base, professionalId }))
        }
        onStatusChange={(status) => change((base) => ({ ...base, status }))}
        searchInputRef={searchInputRef}
        // Digitar substitui a entrada do histórico (D-14, item 6).
        onQueryChange={(query) =>
          change((base) => ({ ...base, query }), { replace: true })
        }
      />

      {/* Sucesso em role="status" (D-19), com os botões fora da região
          (D-32, item 4; D-36, item 2). Fica entre a busca e o card, na ordem
          do Tab. */}
      <ActionNotice
        ref={noticeRef}
        notice={visibleFeedback?.kind === 'success' ? visibleFeedback : null}
        actions={
          visibleFeedback?.kind === 'success'
            ? noticeActionsOf(visibleFeedback)
            : undefined
        }
      />
      {/* Falha e volta atrás em role="alert" (D-27, D-28); só a falha do
          "Desfazer" traz botão (D-35, item 7). A `key` nova repete o anúncio. */}
      {visibleFeedback?.kind === 'error' && (
        <ActionAlert
          key={visibleFeedback.id}
          ref={alertRef}
          alert={visibleFeedback}
          actions={noticeActionsOf(visibleFeedback)}
        />
      )}

      {isMonthView ? (
        <MonthCard
          month={params.day}
          weeks={gridWeeks}
          today={today}
          title={formatMonthTitle(params.day)}
          status={monthStatus}
          busy={monthLoading}
          countOf={monthCountOf}
          totalText={monthTotalCount ? formatMonthTotal(monthTotalCount) : null}
          emptyText={
            monthTotalCount === 0
              ? formatEmptyMonth(
                  params.day,
                  professionalsById.get(params.professionalId)?.name,
                )
              : null
          }
          titleRef={titleRef}
          gridRef={monthGridRef}
          focusRequest={gridFocusRequest}
          onFocusRequestDone={() => setGridFocusRequest(null)}
          onOpenDay={openDay}
          onMonthStep={goToMonthFromGrid}
          onRetry={(button) => {
            watchRetryButton(button)
            // Só as semanas que falharam (D-56, item 2).
            for (const query of monthQueries) {
              if (query.data === undefined && query.isError) {
                void query.refetch()
              }
            }
            retryOtherLoads()
          }}
        />
      ) : isScheduleView ? (
        <ScheduleGrid
          title={
            scheduleSpan === 'week'
              ? formatScheduleTitle(days)
              : formatScheduleDayTitle(params.day)
          }
          titleRef={titleRef}
          days={shownScheduleDays}
          today={today}
          getNow={getNow}
          status={scheduleStatus}
          range={scheduleRange}
          blocksByDay={scheduleBlocks}
          countOf={countOf}
          professionalsById={professionalsById}
          isPending={(appointment) => pendingIds.has(appointment.id)}
          empty={
            visible && visible.length === 0
              ? {
                  // Celular: os textos do vazio da lista do dia (D-76, item 2).
                  ...(scheduleSpan === 'week'
                    ? { title: formatEmptyScheduleWeek(params) }
                    : emptyDayText(emptyStateFor(params))),
                  canClear: hasActiveFilters(params),
                }
              : null
          }
          onClearFilters={() => change(clearFilters)}
          onRetry={(button) => {
            watchRetryButton(button)
            void appointmentsQuery.refetch()
            retryOtherLoads()
          }}
          onAction={handleMenuAction}
          gridRef={scheduleGridRef}
          drag={scheduleDrag}
          // Na renderização vale o `now` da tela; o começo do arraste confere
          // de novo com o relógio (`canStart`).
          dragOf={(appointment) =>
            canDrag(appointment, now, pendingIds.has(appointment.id))
              ? schedulePressHandlers(appointment)
              : undefined
          }
        />
      ) : (
        <AppointmentList
          title={formatListTitle(params.day)}
          state={listState}
          summary={summary}
          professionalsById={professionalsById}
          isPastTagShown={(appointment) => showsPastTag(appointment, now)}
          onClearFilters={() => change(clearFilters)}
          onRetry={(button) => {
            watchRetryButton(button)
            void appointmentsQuery.refetch()
            retryOtherLoads()
          }}
          titleRef={titleRef}
          getNow={getNow}
          isPending={(appointment) => pendingIds.has(appointment.id)}
          onAction={handleMenuAction}
          // Na renderização vale o `now` da tela; o começo do arraste confere
          // de novo com o relógio (`canStart`).
          dragOf={(appointment) =>
            canDrag(appointment, now, pendingIds.has(appointment.id))
              ? {
                  ...pressHandlers(appointment),
                  dragging: drag?.appointment.id === appointment.id,
                }
              : undefined
          }
        />
      )}
      {drag && view === 'week' && (
        <DragGhost ref={ghostRef} appointment={drag.appointment} />
      )}

      {dialog?.kind === 'reschedule' && (
        <RescheduleDialog
          appointment={dialog.appointment}
          professionalName={professionalNameOf(dialog.appointment)}
          now={dialog.now}
          initialValues={dialog.review?.values}
          initialFieldError={dialog.review?.fieldError ?? null}
          cachedAppointmentsFor={cachedAppointmentsFor}
          onSubmit={(start, values) =>
            saveReschedule(
              dialog.appointment,
              start,
              values,
              dialog.review !== null,
            )
          }
          onClose={() =>
            closeDialog(() => {
              const review =
                dialog.review && findNoticeButton(dialog.review.actionId)
              if (review) review.focus()
              else if (dialog.openedFrom === 'notice')
                focusNoticeAction(dialog.appointment.id)
              else focusMenuButton(dialog.appointment.id)
            })
          }
        />
      )}
      {dialog?.kind === 'new-appointment' && (
        <NewAppointmentDialog
          professionals={professionals}
          openedAt={dialog.openedAt}
          getNow={getNow}
          initialValues={dialog.values}
          reviewing={dialog.review !== null}
          initialFieldError={dialog.review?.fieldError ?? null}
          initialTopError={dialog.review?.topError ?? null}
          cachedAppointmentsFor={cachedAppointmentsFor}
          onCreate={handleCreate}
          onClose={() => closeNewAppointment(dialog.review?.actionId ?? null)}
        />
      )}
      {dialog?.kind === 'shortcuts' && (
        <ShortcutsHelpDialog
          shortcutsEnabled={shortcutsEnabled}
          onShortcutsEnabledChange={setShortcutsEnabled}
          view={view}
          onClose={() => closeShortcutsHelp(dialog.returnFocusTo)}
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
