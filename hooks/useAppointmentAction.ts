'use client'

/**
 * Aplicar uma ação do menu numa consulta (issue #19; D-17, D-19, D-20).
 *
 * Sem atualização otimista (D-20): a tela espera a API. Depois do sucesso, a
 * consulta devolvida pela API entra no cache da semana de origem e, quando a
 * consulta foi remarcada para outra semana, no da semana de destino. Assim a
 * lista e a contagem da faixa mudam na hora, sem buscar a semana de novo.
 */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AgendaApi } from '@/lib/api'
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

export function useAppointmentAction(api: AgendaApi) {
  const queryClient = useQueryClient()
  // Consultas com ação salvando. Estado do React (e não do cache do TanStack)
  // para mudar na mesma renderização do aviso de sucesso ou de erro.
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  )

  const mutation = useMutation({
    mutationKey: [...agendaQueryKeys.all, 'action'],
    mutationFn: ({
      appointment,
      action,
      now,
      start,
    }: AppointmentActionVariables) =>
      start
        ? api.applyAppointmentAction(appointment.id, action, now, { start })
        : api.applyAppointmentAction(appointment.id, action, now),
    onSuccess: (updated, { appointment }) => {
      const weeks = new Set([weekOf(appointment.start), weekOf(updated.start)])
      for (const weekStart of weeks) {
        if (weekStart === null) continue
        // Semana que não está no cache fica como está: será buscada da API
        // quando for aberta, já com a mudança.
        queryClient.setQueryData<Appointment[]>(
          agendaQueryKeys.week(weekStart),
          (list) => list && replaceInWeek(list, updated, weekStart),
        )
      }
    },
  })

  function setPending(id: string, pending: boolean) {
    setPendingIds((current) => {
      const next = new Set(current)
      if (pending) next.add(id)
      else next.delete(id)
      return next
    })
  }

  /**
   * Aplica a ação. A promessa resolve com a consulta atualizada (o cache já
   * mudou) ou rejeita com o erro da API (o cache não mudou).
   */
  async function applyAppointmentAction(
    variables: AppointmentActionVariables,
  ): Promise<Appointment> {
    const { id } = variables.appointment
    setPending(id, true)
    try {
      return await mutation.mutateAsync(variables)
    } finally {
      setPending(id, false)
    }
  }

  return { applyAppointmentAction, pendingIds }
}
