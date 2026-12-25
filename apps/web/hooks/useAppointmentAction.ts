'use client'

/**
 * Aplicar uma ação do menu numa consulta (issue #19; fase 5: D-23, D-27).
 *
 * - Confirmar, Cancelar, Realizada e Não compareceu são otimistas (D-27): a
 *   regra é conferida com o `now` do clique (D-08) e, se passar, a versão nova
 *   entra no cache da semana antes da resposta. Se a API falhar, só aquela
 *   consulta volta para a versão de antes.
 * - Remarcar também é otimista (D-60): a consulta sai do cache da semana de
 *   origem e entra no da de destino na hora; se a API falhar ou recusar, ela
 *   volta para a data, o horário e o status de antes.
 * - Desfazer um cancelamento também espera a API (D-35, item 5), com o mesmo
 *   controle de pendentes: a pílula continua "Cancelada" até a resposta.
 * - Criar uma consulta é otimista (D-46): ela entra no cache da semana com um
 *   id provisório e, com a resposta, dá lugar à versão da API (sucesso) ou sai
 *   (falha ou recusa).
 *
 * Mexer no cache (e não numa cópia) faz a lista, os filtros e a contagem da
 * faixa mudarem juntos, sem buscar a semana de novo.
 *
 * Depois de uma alteração que não deu certo, algumas semanas são relidas
 * (D-84, complemento; a regra está em `weeksToRereadAfterError`): no modo
 * API, uma falha pode ter sido gravada do outro lado, e um `SLOT_TAKEN` diz
 * que outra consulta ocupou o horário. A releitura espera não haver nenhuma
 * alteração salvando: a semana relida traria por cima a versão de antes de
 * uma consulta que ainda salva (D-27).
 */
import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ActionRefusedError, type AgendaApi } from '@/lib/api'
import { applyAction } from '@/lib/appointment-rules'
import { weeksToRereadAfterError } from '@/lib/reread-after-error'
import {
  buildNewAppointment,
  type NewAppointmentInput,
} from '@/lib/new-appointment'
import type { Action, Appointment } from '@/lib/types'
import { startOfWeek, toDayKey, weekDays, type DayKey } from '@/lib/week'
import { agendaQueryKeys } from './useAppointments'

export interface AppointmentActionVariables {
  /** A consulta como estava na tela quando a ação foi escolhida. */
  readonly appointment: Appointment
  readonly action: Action
  /** O "agora" do clique (D-08). */
  readonly now: Date
  /** Nova data escolhida no modal, só em `reschedule` (D-23). */
  readonly start?: Date
}

export interface AppointmentActionCallbacks {
  /**
   * Chamado logo depois de a versão otimista entrar no cache, antes da
   * resposta: é a hora de mover o foco (D-27, item 3).
   */
  readonly onOptimisticUpdate?: () => void
}

export interface NewAppointmentVariables {
  /** Os campos do modal, com o nome já normalizado (D-43, item 2). */
  readonly input: NewAppointmentInput
  /** Início já validado (D-45), para a linha provisória. */
  readonly start: Date
  /** O "agora" do clique em "Criar consulta" (D-44, item 5). */
  readonly now: Date
}

export interface NewAppointmentRequest {
  /** Id provisório da linha que entrou na lista antes da resposta (D-46, item 1). */
  readonly provisionalId: Appointment['id']
  /** Resolve com a consulta da API; rejeita depois de tirá-la do cache. */
  readonly saved: Promise<Appointment>
}

/**
 * Prefixo do id provisório. Só a tela usa: nunca vai para a API, e o id
 * definitivo vem dela (D-42, item 4).
 */
const PROVISIONAL_ID_PREFIX = 'provisoria-'

/** A consulta já tem uma ação salvando (D-27, item 9). */
export class ActionInProgressError extends Error {
  constructor() {
    super('A consulta já tem uma alteração sendo salva')
    this.name = 'ActionInProgressError'
  }
}

/** Segunda-feira da semana da consulta, ou `null` com data inválida (D-11). */
function weekOf(start: string): DayKey | null {
  const ms = Date.parse(start)
  return Number.isNaN(ms) ? null : startOfWeek(toDayKey(ms))
}

/**
 * Lista da semana com a consulta atualizada: tira a versão antiga e põe a nova
 * se o início dela ainda cai nesta semana (remarcar pode tirá-la daqui).
 */
export function replaceInWeek(
  list: readonly Appointment[],
  updated: Appointment,
  weekStart: DayKey,
): Appointment[] {
  const others = list.filter((appointment) => appointment.id !== updated.id)
  const ms = Date.parse(updated.start)
  const staysInWeek =
    !Number.isNaN(ms) && weekDays(weekStart).includes(toDayKey(ms))
  return staysInWeek ? [...others, updated] : others
}

export interface AppointmentActionOptions {
  /**
   * A API pode ter gravado uma alteração cuja resposta falhou (modo API: a
   * resposta se perde depois de o banco salvar). Com `true`, depois da volta
   * atrás as semanas envolvidas são relidas. Padrão `false` (API fake).
   */
  readonly failureMayHaveSaved?: boolean
}

export function useAppointmentAction(
  api: AgendaApi,
  { failureMayHaveSaved = false }: AppointmentActionOptions = {},
) {
  const queryClient = useQueryClient()
  // Consultas com ação salvando. O estado desenha "Salvando…" e o ⋯
  // desabilitado; a ref responde na hora, mesmo antes de renderizar de novo
  // (clique duplo no item do menu, CA-140).
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const pendingRef = useRef(new Set<string>())
  const provisionalCount = useRef(0)
  // Semanas a reler quando nenhuma alteração estiver salvando.
  const weeksToReread = useRef(new Set<DayKey>())

  function setPending(id: string, pending: boolean) {
    if (pending) pendingRef.current.add(id)
    else pendingRef.current.delete(id)
    setPendingIds(new Set(pendingRef.current))
    if (!pending) flushRereads()
  }

  /**
   * Anota as semanas a reler depois de uma alteração que não deu certo. Quem
   * chama ainda está pendente: a releitura sai no `setPending(id, false)`.
   */
  function scheduleReread(
    error: unknown,
    originStart: string,
    destinationStart: string,
  ) {
    const weeks = weeksToRereadAfterError(error, {
      originWeek: weekOf(originStart),
      destinationWeek: weekOf(destinationStart),
      failureMayHaveSaved,
    })
    for (const weekStart of weeks) weeksToReread.current.add(weekStart)
  }

  /**
   * Invalida as semanas anotadas, se nenhuma alteração estiver salvando (D-27).
   * A semana na tela é buscada na hora; uma já vista, fora da tela, quando
   * voltar a aparecer, mesmo dentro do `staleTime`. Se a busca falhar, o
   * TanStack Query mantém os dados de antes, e a tela continua com eles.
   */
  function flushRereads() {
    if (pendingRef.current.size > 0 || weeksToReread.current.size === 0) return
    const weeks = [...weeksToReread.current]
    weeksToReread.current.clear()
    for (const weekStart of weeks) {
      void queryClient.invalidateQueries({
        queryKey: agendaQueryKeys.week(weekStart),
      })
    }
  }

  /**
   * Cancela a busca da semana em andamento, que traria a versão antiga por
   * cima da otimista. Se ela era uma releitura pedida (a semana continua
   * invalidada depois do cancelamento), a semana volta para a fila.
   *
   * Devolve `null` sem busca em andamento, para quem chama só esperar quando
   * precisa: sem `await`, a versão otimista entra no cache no mesmo instante
   * do clique.
   */
  function cancelWeekFetch(weekStart: DayKey): Promise<void> | null {
    const queryKey = agendaQueryKeys.week(weekStart)
    if (!queryClient.isFetching({ queryKey })) return null
    return queryClient.cancelQueries({ queryKey }).then(() => {
      if (queryClient.getQueryState(queryKey)?.isInvalidated) {
        weeksToReread.current.add(weekStart)
      }
    })
  }

  /**
   * Grava a consulta no cache das semanas em que ela estava e em que está
   * agora. Semana fora do cache fica como está: será buscada da API quando
   * for aberta, já com a mudança.
   */
  function writeToCache(previous: Appointment, next: Appointment) {
    const weeks = new Set([weekOf(previous.start), weekOf(next.start)])
    for (const weekStart of weeks) {
      if (weekStart === null) continue
      queryClient.setQueryData<Appointment[]>(
        agendaQueryKeys.week(weekStart),
        (list) => list && replaceInWeek(list, next, weekStart),
      )
    }
  }

  /** A versão da consulta que está no cache agora (pode ser mais nova que a da tela). */
  function currentVersion(appointment: Appointment): Appointment {
    const weekStart = weekOf(appointment.start)
    if (weekStart === null) return appointment
    return (
      queryClient
        .getQueryData<Appointment[]>(agendaQueryKeys.week(weekStart))
        ?.find((item) => item.id === appointment.id) ?? appointment
    )
  }

  function callApi({
    appointment,
    action,
    now,
    start,
  }: AppointmentActionVariables) {
    // Sem nova data, sem 4º argumento (só remarcar leva `{ start }`).
    return start
      ? api.applyAppointmentAction(appointment.id, action, now, { start })
      : api.applyAppointmentAction(appointment.id, action, now)
  }

  /**
   * Desfazer (D-35): espera a resposta e só então muda o cache. Enquanto isso
   * a consulta fica pendente ("Salvando…").
   */
  async function applyAndWait(
    appointment: Appointment,
    request: () => Promise<Appointment>,
  ): Promise<Appointment> {
    setPending(appointment.id, true)
    try {
      const updated = await request()
      writeToCache(appointment, updated)
      return updated
    } catch (error) {
      scheduleReread(error, appointment.start, appointment.start)
      throw error
    } finally {
      setPending(appointment.id, false)
    }
  }

  /**
   * Muda na hora e volta atrás se a API falhar: ações sem data (D-27) e
   * remarcar (D-60).
   */
  async function applyOptimistically(
    variables: AppointmentActionVariables,
    callbacks: AppointmentActionCallbacks,
  ): Promise<Appointment> {
    const previous = currentVersion(variables.appointment)
    // D-27, item 2: a regra decide antes de a tela mudar. Recusada, a pílula
    // nunca pisca e nenhuma chamada é feita.
    const result = applyAction(
      previous,
      variables.action,
      variables.now,
      variables.start,
    )
    if (!result.ok) throw new ActionRefusedError(result.reason)
    setPending(previous.id, true)

    // Uma busca da semana em andamento traria a versão antiga por cima da
    // otimista; cancelá-la devolve o cache ao que era antes dela. Remarcar
    // mexe em duas semanas: a de origem e a de destino (D-60, item 2).
    const weeks = new Set([
      weekOf(previous.start),
      weekOf(result.appointment.start),
    ])
    for (const weekStart of weeks) {
      const cancelling = weekStart === null ? null : cancelWeekFetch(weekStart)
      if (cancelling) await cancelling
    }

    writeToCache(previous, result.appointment)
    callbacks.onOptimisticUpdate?.()
    try {
      const saved = await callApi(variables)
      writeToCache(result.appointment, saved)
      return saved
    } catch (error) {
      // D-27, item 5, e D-60, item 4: só esta consulta volta; as outras
      // linhas ficam como estão.
      writeToCache(result.appointment, previous)
      scheduleReread(error, previous.start, result.appointment.start)
      throw error
    } finally {
      setPending(previous.id, false)
    }
  }

  /**
   * Aplica a ação. A promessa resolve com a consulta salva ou rejeita com o
   * erro (o cache já voltou à versão de antes). Uma consulta nunca tem duas
   * ações em andamento: a segunda rejeita com `ActionInProgressError`.
   */
  async function applyAppointmentAction(
    variables: AppointmentActionVariables,
    callbacks: AppointmentActionCallbacks = {},
  ): Promise<Appointment> {
    if (pendingRef.current.has(variables.appointment.id)) {
      throw new ActionInProgressError()
    }
    return applyOptimistically(variables, callbacks)
  }

  /**
   * Desfaz o cancelamento (D-35). Manda só o id: a API sabe o status de antes.
   * Rejeita com `ActionInProgressError` se a consulta já está salvando (clique
   * duplo faz uma chamada só, D-35, item 5).
   */
  async function undoCancellation(
    appointment: Appointment,
    now: Date,
  ): Promise<Appointment> {
    if (pendingRef.current.has(appointment.id)) {
      throw new ActionInProgressError()
    }
    const undo = api.undoCancellation
    if (!undo) throw new Error('Esta API não desfaz cancelamentos')
    const cancelled = currentVersion(appointment)
    return applyAndWait(cancelled, () => undo.call(api, cancelled.id, now))
  }

  /** Troca a lista da semana no cache, se ela estiver lá. */
  function updateWeek(
    weekStart: DayKey,
    update: (list: Appointment[]) => Appointment[],
  ) {
    queryClient.setQueryData<Appointment[]>(
      agendaQueryKeys.week(weekStart),
      (list) => list && update(list),
    )
  }

  /**
   * Cria a consulta (D-46). A linha provisória entra no cache da semana dela
   * na hora (se essa semana estiver no cache) e fica pendente ("Salvando…",
   * ⋯ com `aria-disabled`). Várias criações podem correr juntas; cada uma
   * mexe só na própria linha (item 10).
   */
  function createAppointment({
    input,
    start,
    now,
  }: NewAppointmentVariables): NewAppointmentRequest {
    const create = api.createAppointment
    if (!create) throw new Error('Esta API não cria consultas')
    provisionalCount.current += 1
    const provisional = buildNewAppointment({
      id: `${PROVISIONAL_ID_PREFIX}${provisionalCount.current}`,
      patientName: input.patientName,
      professionalId: input.professionalId,
      start,
    })
    const weekStart = startOfWeek(toDayKey(start))
    const withoutProvisional = (list: Appointment[]) =>
      list.filter((appointment) => appointment.id !== provisional.id)

    // Até o primeiro `await`, roda no mesmo instante do clique: sem busca em
    // andamento, a linha já está no cache quando o modal fecha.
    const saved = (async () => {
      setPending(provisional.id, true)
      try {
        // Como na D-27: uma busca em andamento traria a semana sem a linha nova.
        const cancelling = cancelWeekFetch(weekStart)
        if (cancelling) await cancelling
        updateWeek(weekStart, (list) => [...list, provisional])
        try {
          const created = await create.call(api, input, now)
          // A versão da API toma o lugar da provisória, na mesma posição.
          updateWeek(weekStart, (list) =>
            list.some((appointment) => appointment.id === provisional.id)
              ? list.map((appointment) =>
                  appointment.id === provisional.id ? created : appointment,
                )
              : replaceInWeek(list, created, weekStart),
          )
          return created
        } catch (error) {
          updateWeek(weekStart, withoutProvisional)
          scheduleReread(error, provisional.start, provisional.start)
          throw error
        }
      } finally {
        setPending(provisional.id, false)
      }
    })()
    return { provisionalId: provisional.id, saved }
  }

  /** A API sabe criar consultas (D-42). */
  const canCreateAppointment = typeof api.createAppointment === 'function'

  /** A API sabe desfazer um cancelamento (D-35). */
  const canUndoCancellation = typeof api.undoCancellation === 'function'

  /** Lido na hora (ref), para bloquear antes da próxima renderização. */
  function isPending(id: string): boolean {
    return pendingRef.current.has(id)
  }

  return {
    applyAppointmentAction,
    undoCancellation,
    canUndoCancellation,
    createAppointment,
    canCreateAppointment,
    pendingIds,
    isPending,
  }
}
