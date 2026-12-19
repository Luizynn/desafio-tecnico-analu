'use client'

/**
 * Consultas da agenda com TanStack Query (issue #13).
 *
 * Cada semana tem a sua chave (`['agenda', 'appointments', weekStart]`), então a
 * resposta atrasada de uma semana vai para o cache dela e nunca aparece no lugar
 * da semana que está na tela (CA-71). Voltar para uma semana já vista usa o cache.
 */
import { useQuery } from '@tanstack/react-query'
import type { AgendaApi } from '@/lib/api'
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

/** Profissionais da clínica (filtro e subtítulo das linhas). */
export function useProfessionals(api: AgendaApi) {
  return useQuery({
    queryKey: agendaQueryKeys.professionals(),
    queryFn: () => api.listProfessionals(),
    // A lista de profissionais quase não muda durante o uso da tela.
    staleTime: Infinity,
  })
}
