/**
 * Filtros da lista do dia e contagem da faixa de dias (D-13, D-15, D-16).
 *
 * Funções puras: não dependem do relógio nem do fuso do processo. O dia de uma
 * consulta é sempre o dia em São Paulo (D-05), via `toDayKey`.
 */
import type { Appointment, Professional, Status } from './types'
import { toDayKey, weekDays, type DayKey } from './week'

export interface AppointmentFilters {
  readonly day: DayKey
  readonly professionalId: 'all' | Professional['id']
  readonly status: 'all' | Status
  readonly query: string
}

/**
 * Texto para comparar na busca (D-16): minúsculas, sem acentos nem cedilha e
 * sem espaços nas pontas. "  José Conceição " vira "jose conceicao".
 */
export function normalizeText(text: string): string {
  return (
    text
      // NFD separa a letra da marca ("é" vira "e" + acento), que o replace tira.
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLocaleLowerCase('pt-BR')
      .trim()
  )
}

/** Dia da consulta em São Paulo, ou `null` se o `start` não for data (D-11). */
function appointmentDay(appointment: Appointment): DayKey | null {
  const ms = Date.parse(appointment.start)
  return Number.isNaN(ms) ? null : toDayKey(ms)
}

function matchesProfessional(
  appointment: Appointment,
  professionalId: AppointmentFilters['professionalId'],
): boolean {
  return (
    professionalId === 'all' || appointment.professionalId === professionalId
  )
}

/** Profissional, status e busca (`query` já normalizada), sem o dia. */
function matchesFilters(
  appointment: Appointment,
  filters: Omit<AppointmentFilters, 'day'>,
  query: string,
): boolean {
  return (
    matchesProfessional(appointment, filters.professionalId) &&
    (filters.status === 'all' || appointment.status === filters.status) &&
    (query === '' || normalizeText(appointment.patientName).includes(query))
  )
}

const patientNameCollator = new Intl.Collator('pt-BR', { sensitivity: 'base' })

/** Ordem da lista (D-15): início, depois nome do paciente, depois id. */
export function compareAppointments(a: Appointment, b: Appointment): number {
  return (
    Date.parse(a.start) - Date.parse(b.start) ||
    patientNameCollator.compare(a.patientName, b.patientName) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  )
}

/**
 * Consultas do dia que passam pelo profissional, pelo status e pela busca,
 * já ordenadas (D-15). Devolve um array novo; consultas com `start` inválido
 * nunca aparecem (D-11).
 */
export function filterAppointments(
  appointments: readonly Appointment[],
  filters: AppointmentFilters,
): Appointment[] {
  const query = normalizeText(filters.query)
  return appointments
    .filter(
      (appointment) =>
        appointmentDay(appointment) === filters.day &&
        matchesFilters(appointment, filters, query),
    )
    .sort(compareAppointments)
}

/**
 * Número de cada dia da faixa (D-13): consultas da semana que passam pelo
 * filtro de profissional, sem as canceladas. Status e busca não entram. Os 7
 * dias sempre aparecem, com zero quando vazios.
 */
export function countByDayForStrip(
  appointments: readonly Appointment[],
  weekStart: DayKey,
  professionalId: AppointmentFilters['professionalId'],
): Record<DayKey, number> {
  const counts: Record<DayKey, number> = Object.fromEntries(
    weekDays(weekStart).map((day) => [day, 0]),
  )
  for (const appointment of appointments) {
    if (
      appointment.status === 'cancelled' ||
      !matchesProfessional(appointment, professionalId)
    ) {
      continue
    }
    const day = appointmentDay(appointment)
    if (day !== null && Object.hasOwn(counts, day)) {
      counts[day] += 1
    }
  }
  return counts
}

/**
 * Consultas da semana que passam pelo profissional, pelo status e pela busca,
 * na ordem da D-15: o filtro da lista sem o dia, para a grade de horários do
 * desktop, em que a busca vale para os 7 dias (D-69, item 6). Consultas com
 * `start` inválido nunca aparecem (D-11).
 */
export function filterWeekAppointments(
  appointments: readonly Appointment[],
  filters: Omit<AppointmentFilters, 'day'> & { readonly weekStart: DayKey },
): Appointment[] {
  const days = new Set(weekDays(filters.weekStart))
  const query = normalizeText(filters.query)
  return appointments
    .filter((appointment) => {
      const day = appointmentDay(appointment)
      return (
        day !== null &&
        days.has(day) &&
        matchesFilters(appointment, filters, query)
      )
    })
    .sort(compareAppointments)
}
