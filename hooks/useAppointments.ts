'use client'

/**
 * Consultas da agenda com TanStack Query (issue #13).
 *
 * Cada semana tem a sua chave (`['agenda', 'appointments', weekStart]`), então a
 * resposta atrasada de uma semana vai para o cache dela e nunca aparece no lugar
 * da semana que está na tela (CA-71). Voltar para uma semana já vista usa o cache.
 */
import { useQueries, useQuery, type Query } from '@tanstack/react-query'
import type { AgendaApi } from '@/lib/api'
import type { Appointment } from '@/lib/types'
import type { DayKey } from '@/lib/week'

export const agendaQueryKeys = {
  all: ['agenda'] as const,
  professionals: () => [...agendaQueryKeys.all, 'professionals'] as const,
  week: (weekStart: DayKey) =>
    [...agendaQueryKeys.all, 'appointments', weekStart] as const,
}

/** Consultas da semana que começa na segunda `weekStart`. */
export function useWeekAppointments(api: AgendaApi, weekStart: DayKey) {
  return useQuery({
    queryKey: agendaQueryKeys.week(weekStart),
    queryFn: () => api.listAppointments(weekStart),
  })
}

/**
 * Consultas de cada semana da grade do mês (D-54): uma `listAppointments` por
 * semana, em paralelo, com a mesma chave da visão da semana. Assim toda
 * mudança que já atualiza o cache da semana (otimista, volta atrás, remarcar,
 * desfazer, criar) aparece na grade sem código a mais. Lista vazia na visão
 * da semana: nenhuma consulta é observada.
 *
 * `isSaving` diz se uma consulta tem alteração salvando. Uma semana com
 * alteração salvando não é buscada de novo ao abrir o mês: a resposta, ainda
 * sem a alteração, apagaria a versão otimista da tela (D-27). Ela é buscada de
 * novo nas outras regras do TanStack Query, como na visão da semana.
 */
export function useMonthAppointments(
  api: AgendaApi,
  weeks: readonly DayKey[],
  isSaving: (appointmentId: string) => boolean,
) {
  const refetchOnMount = (query: Query<Appointment[]>) =>
    !(query.state.data ?? []).some((appointment) => isSaving(appointment.id))
  return useQueries({
    queries: weeks.map((weekStart) => ({
      queryKey: agendaQueryKeys.week(weekStart),
      queryFn: () => api.listAppointments(weekStart),
      refetchOnMount,
    })),
  })
}

/** Profissionais da clínica (filtro e subtítulo das linhas). */
export function useProfessionals(api: AgendaApi) {
  return useQuery({
    queryKey: agendaQueryKeys.professionals(),
    queryFn: () => api.listProfessionals(),
    // A lista de profissionais quase não muda durante o uso da tela.
    staleTime: Infinity,
  })
}
