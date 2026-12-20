/**
 * Estado da agenda na URL (D-14): leitura sempre válida e escrita que omite os
 * padrões. Parâmetros: `semana`, `dia`, `prof`, `status` e `q`.
 *
 * Funções puras: recebem `now` (o relógio injetado) em vez de chamar
 * `new Date()`, e nunca lançam erro com valor vindo da URL.
 */
import { STATUSES, type Professional, type Status } from './types'
import {
  addWeeks,
  isValidDayKey,
  startOfWeek,
  todayKey,
  weekDays,
  type DayKey,
} from './week'
import type { Instant } from './clinic-time'

export interface AgendaParams {
  /** Sempre uma segunda-feira. */
  readonly week: DayKey
  /** Sempre um dos 7 dias de `week`. */
  readonly day: DayKey
  readonly professionalId: 'all' | Professional['id']
  readonly status: 'all' | Status
  /** Como veio da URL, sem trim: quem ignora os espaços é o filtro (D-16). */
  readonly query: string
}

export type AgendaSearch =
  URLSearchParams | Readonly<Record<string, string | undefined>>

const PARAM = {
  week: 'semana',
  day: 'dia',
  professional: 'prof',
  status: 'status',
  query: 'q',
} as const

/** Valor do parâmetro; vazio conta como ausente. */
function readParam(search: AgendaSearch, name: string): string | undefined {
  const value =
    search instanceof URLSearchParams ? search.get(name) : search[name]
  return value === null || value === undefined || value === ''
    ? undefined
    : value
}

function readDayKey(search: AgendaSearch, name: string): DayKey | undefined {
  const value = readParam(search, name)
  return value !== undefined && isValidDayKey(value) ? value : undefined
}

function isStatus(value: string): value is Status {
  return (STATUSES as readonly string[]).includes(value)
}

/** Dia padrão da semana: hoje se hoje estiver nela, senão a segunda. */
function defaultDay(week: DayKey, now: Instant): DayKey {
  const today = todayKey(now)
  return startOfWeek(today) === week ? today : week
}

/**
 * Lê os parâmetros da URL. Valor inválido, vazio ou ausente cai para o padrão
 * de D-14; o resultado é sempre um estado válido.
 */
export function parseAgendaParams(
  search: AgendaSearch,
  now: Instant,
  professionalIds: readonly Professional['id'][],
): AgendaParams {
  const weekParam = readDayKey(search, PARAM.week)
  const dayParam = readDayKey(search, PARAM.day)

  // Sem `semana` válida, um `dia` válido decide a semana (CA-81).
  const week = startOfWeek(weekParam ?? dayParam ?? todayKey(now))
  const day =
    dayParam !== undefined && weekDays(week).includes(dayParam)
      ? dayParam
      : defaultDay(week, now)

  const professional = readParam(search, PARAM.professional)
  const status = readParam(search, PARAM.status)

  return {
    week,
    day,
    professionalId:
      professional !== undefined && professionalIds.includes(professional)
        ? professional
        : 'all',
    status: status !== undefined && isStatus(status) ? status : 'all',
    query: readParam(search, PARAM.query) ?? '',
  }
}

/**
 * Monta a query string (sem `?`). `semana` e `dia` sempre vão, para o link
 * abrir o mesmo dia amanhã; `prof`, `status` e `q` só quando não são padrão.
 *
 * `now` não é usado hoje: fica na assinatura do contrato (D-14) para a escrita
 * poder depender do relógio sem mudar quem chama.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- `now` faz parte do contrato
export function toAgendaSearch(params: AgendaParams, _now: Instant): string {
  const search = new URLSearchParams()
  search.set(PARAM.week, params.week)
  search.set(PARAM.day, params.day)
  if (params.professionalId !== 'all') {
    search.set(PARAM.professional, params.professionalId)
  }
  if (params.status !== 'all') {
    search.set(PARAM.status, params.status)
  }
  if (params.query !== '') {
    search.set(PARAM.query, params.query)
  }
  return search.toString()
}

/**
 * Troca de semana (D-14, item 3). -1/1 vai para a semana anterior/próxima e
 * seleciona a segunda, ou hoje se a nova semana for a atual. 'today' vai para
 * a semana atual com hoje. Profissional, status e busca não mudam.
 */
export function changeWeek(
  params: AgendaParams,
  direction: -1 | 1 | 'today',
  now: Instant,
): AgendaParams {
  const week =
    direction === 'today'
      ? startOfWeek(todayKey(now))
      : addWeeks(params.week, direction)
  return { ...params, week, day: defaultDay(week, now) }
}
