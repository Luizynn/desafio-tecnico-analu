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
  useKeyboardShortcuts,
  useShortcutsPreference,
} from '@/hooks/useKeyboardShortcuts'
import {
  agendaQueryKeys,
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
} from '@/lib/action-feedback'
import {
  clearFilters,
  emptyStateFor,
  formatListTitle,
  formatWeekRange,
  listAnnouncement,
  showAppointmentParams,
  showsPastTag,
  summarizeDay,
  type DayCount,
} from '@/lib/agenda-view'
import type { AgendaApi } from '@/lib/api'
import { countByDayForStrip, filterAppointments } from '@/lib/filters'
import type { Clock } from '@/lib/clock'
import type { Shortcut } from '@/lib/keyboard-shortcuts'
import {
  initialNewAppointmentValues,
  type NewAppointmentInput,
} from '@/lib/new-appointment'
import type { Action, Appointment, Professional } from '@/lib/types'
import { changeWeek, toAgendaSearch, type AgendaParams } from '@/lib/url-state'
import {
  isValidDayKey,
  startOfWeek,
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
import { DayStrip } from './DayStrip'
import { Filters } from './Filters'
import { ShortcutsHelpDialog } from './ShortcutsHelpDialog'
import { eyebrowClass, primaryButtonClass } from './styles'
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
}

/** O que o aviso guarda além do texto e dos botões. */
type FeedbackExtras = Pick<ActionFeedback, 'created' | 'review'>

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

/** Uma troca de semana: a anterior, a próxima ou a de hoje (D-14, D-37). */
type WeekStep = Parameters<typeof changeWeek>[1]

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
  const {
    applyAppointmentAction,
    undoCancellation,
    canUndoCancellation,
    createAppointment,
    canCreateAppointment,
    pendingIds,
    isPending,
  } = useAppointmentAction(api)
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
      setDialog({
        kind: 'reschedule',
        appointment,
        now: getNow(),
        openedFrom: 'menu',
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
  const pendingFocus = useRef<PendingFocus | null>(null)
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
    const card = titleRef.current?.closest('section')
    const button = findMenuButton(card, target.id)
    if (button) {
      pendingFocus.current = null
      button.focus()
      return
    }
    const current = latestParams.current
    const week = queryClient.getQueryData<Appointment[]>(
      agendaQueryKeys.week(current.week),
    )
    // Semana ainda carregando ("Ver consulta" noutra semana): espera a lista.
    if (!week) return
    const inList = filterAppointments(week, current).some(
      (a) => a.id === target.id,
    )
    if (inList) return
    pendingFocus.current = null
    titleRef.current?.focus()
  })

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
  function keepFocusAfterRollback(appointmentId: string) {
    setTimeout(() => {
      const active = document.activeElement
      if (active && active !== document.body && active.isConnected) return
      focusMenuButton(appointmentId)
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
    const week = queryClient.getQueryData<Appointment[]>(
      agendaQueryKeys.week(current.week),
    )
    return filterAppointments(week ?? [], current).some(
      (a) => a.id === appointmentId,
    )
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
   * `focused` é quem tinha o foco, conferido depois da troca.
   */
  function goToWeek(step: WeekStep, focused: HTMLElement | null = null) {
    const pending = pendingChange.current
    change((base) => changeWeek(base, step, now), {
      // Em ← ← rápido vale o foco da primeira tecla: na segunda ele pode já
      // ter se perdido numa tela de passagem.
      focused: pending ? pending.focused : focused,
    })
  }

  // --- Atalhos de teclado (D-37 a D-41) -------------------------------------
  const [shortcutsEnabled, setShortcutsEnabled] = useShortcutsPreference()
  const dayStripRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const shortcutsButtonRef = useRef<HTMLButtonElement>(null)

  useKeyboardShortcuts({
    enabled: shortcutsEnabled,
    dayStripRef,
    onShortcut: handleShortcut,
  })

  function handleShortcut(shortcut: Shortcut) {
    switch (shortcut) {
      case 'previousWeek':
        return goToWeekByShortcut(-1)
      case 'nextWeek':
        return goToWeekByShortcut(1)
      case 'today':
        return goToWeekByShortcut('today')
      case 'focusSearch':
        return focusSearch()
      case 'openHelp':
        return openShortcutsHelp()
    }
  }

  /**
   * ←, → e T: a mesma troca dos botões, e o foco não se move (D-40, item 1).
   * Foco no corpo da página continua no corpo.
   */
  function goToWeekByShortcut(step: WeekStep) {
    const active = document.activeElement
    const focused =
      active instanceof HTMLElement && active !== document.body ? active : null
    goToWeek(step, focused)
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
        {/* Os controles ficam juntos: no desktop estreito (760 a ~1000 px) eles
            descem em bloco para a linha de baixo, em vez de se separarem
            (D-48, item 3). No celular, o intervalo e "Nova consulta" vão para
            linhas próprias dentro deste bloco. */}
        <div className="flex basis-full flex-wrap items-center justify-end gap-x-4 gap-y-2 desktop:ml-auto desktop:basis-auto desktop:flex-nowrap">
          <WeekNav
            rangeLabel={formatWeekRange(days)}
            onPrevious={() => goToWeek(-1)}
            onToday={() => goToWeek('today')}
            onNext={() => goToWeek(1)}
          />
          {/* Depois de ‹ Hoje › e antes da faixa na ordem do Tab (D-41, item 1).
            Abre a ajuda mesmo com os atalhos desligados: é o caminho para religar. */}
          <button
            ref={shortcutsButtonRef}
            type="button"
            aria-label="Atalhos de teclado"
            aria-haspopup="dialog"
            title="Atalhos de teclado"
            className={`${iconButtonClass} bg-card font-medium`}
            onClick={openShortcutsHelp}
          >
            ?
          </button>
          {/* Depois do "?" (D-48, item 1). No celular vai para uma linha própria,
            de largura toda, abaixo do intervalo de datas (que também é
            `order-last` e vem antes no DOM); no desktop fica na linha dos
            botões. Só a ordem visual muda: o intervalo não recebe foco. */}
          {canCreateAppointment && (
            <button
              ref={newAppointmentButtonRef}
              type="button"
              aria-haspopup="dialog"
              aria-disabled={!canOpenNewAppointment || undefined}
              className={`${primaryButtonClass} order-last basis-full desktop:order-none desktop:basis-auto`}
              onClick={openNewAppointment}
            >
              Nova consulta
            </button>
          )}
        </div>
      </header>

      <DayStrip
        ref={dayStripRef}
        days={days}
        selectedDay={params.day}
        today={today}
        countOf={countOf}
        // O dia é da semana desenhada na faixa; os filtros, os mais novos.
        onSelectDay={(day) =>
          change((base) => ({ ...base, week: params.week, day }))
        }
      />

      <Filters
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

      <AppointmentList
        title={formatListTitle(params.day)}
        state={listState}
        summary={summary}
        professionalsById={professionalsById}
        isPastTagShown={(appointment) => showsPastTag(appointment, now)}
        onClearFilters={() => change(clearFilters)}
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
            closeDialog(() =>
              dialog.openedFrom === 'notice'
                ? focusNoticeAction(dialog.appointment.id)
                : focusMenuButton(dialog.appointment.id),
            )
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
