/**
 * Estado da agenda na URL (D-14): leitura sempre válida e escrita que omite os
 * padrões. Parâmetros: `semana`, `dia`, `visao` (D-49), `prof`, `status` e
 * `q`, e `falhas`, a
 * simulação de falha da página (D-29), que fica fora de `AgendaParams` porque
 * não muda o que a agenda mostra.
 *
 * Funções puras: recebem `now` (o relógio injetado) em vez de chamar
 * `new Date()`, e nunca lançam erro com valor vindo da URL.
 */
import { STATUSES, type Professional, type Status } from './types'
import {
  addMonths,
  addWeeks,
  isSameMonth,
  isValidDayKey,
  startOfMonth,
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
  /**
   * Visão do mês (`visao=mes`, D-49). Ausente na visão da semana, que é o
   * padrão e nunca vai para a URL. O mês mostrado é o mês de `day`.
   */
  readonly view?: 'month' | 'schedule'
}

/** As duas visões da agenda (controle "Semana | Mês", D-53). */
export type AgendaView = 'week' | 'month'

export type AgendaSearch =
  URLSearchParams | Readonly<Record<string, string | undefined>>

const PARAM = {
  week: 'semana',
  day: 'dia',
  professional: 'prof',
  status: 'status',
  query: 'q',
  view: 'visao',
  failures: 'falhas',
} as const

/** Único valor de `visao` que liga a visão do mês (D-49, item 1). */
const MONTH_VIEW = 'mes'

/** Valor de `falhas` que liga a simulação de falha (D-29). */
const FAILURES_ON = '1'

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
    ...(readParam(search, PARAM.view) === MONTH_VIEW && {
      view: 'month' as const,
    }),
  }
}

/**
 * Valor de `falhas` como veio na URL (D-29), ou `undefined`. A escrita devolve
 * o mesmo valor, para trocar de semana, dia ou filtro (e recarregar) manter a
 * simulação, e para um valor desconhecido não ser reescrito.
 */
export function readFailuresParam(search: AgendaSearch): string | undefined {
  return readParam(search, PARAM.failures)
}

/** Só `falhas=1` liga a simulação; `0`, `abc` ou ausente deixam desligada. */
export function isFailureSimulationOn(value: string | undefined): boolean {
  return value === FAILURES_ON
}

/**
 * Monta a query string (sem `?`). `semana` e `dia` sempre vão, para o link
 * abrir o mesmo dia amanhã; `prof`, `status` e `q` só quando não são padrão.
 *
 * `failures` é o valor de `falhas` a manter (ver `readFailuresParam`); vai por
 * último e só quando existe.
 *
 * `now` não é usado hoje: fica na assinatura do contrato (D-14) para a escrita
 * poder depender do relógio sem mudar quem chama.
 */
export function toAgendaSearch(
  params: AgendaParams,
  _now: Instant,
  { failures }: { failures?: string } = {},
): string {
  const search = new URLSearchParams()
  search.set(PARAM.week, params.week)
  search.set(PARAM.day, params.day)
  if (params.view === 'month') {
    search.set(PARAM.view, MONTH_VIEW)
  }
  if (params.professionalId !== 'all') {
    search.set(PARAM.professional, params.professionalId)
  }
  if (params.status !== 'all') {
    search.set(PARAM.status, params.status)
  }
  if (params.query !== '') {
    search.set(PARAM.query, params.query)
  }
  if (failures !== undefined && failures !== '') {
    search.set(PARAM.failures, failures)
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

/** Visão da tela: a do mês com `view: 'month'`, senão a da semana. */
export function viewOf(params: AgendaParams): AgendaView {
  return params.view === 'month' ? 'month' : 'week'
}

/**
 * Troca de visão (D-49, item 3): só põe ou tira `view`. Semana, dia e
 * filtros não mudam, então ir e voltar leva ao mesmo lugar.
 */
export function changeView(
  params: AgendaParams,
  view: AgendaView,
): AgendaParams {
  if (view === 'month') return { ...params, view: 'month' }
  // Sem a chave `view` na visão da semana, como sai da leitura da URL.
  const { week, day, professionalId, status, query } = params
  return { week, day, professionalId, status, query }
}

/**
 * Troca de mês (D-49, item 4): -1/1 vai para o mês anterior/próximo com o dia
 * 1, ou hoje se o mês novo for o atual. 'today' vai para o mês atual com
 * hoje. A semana passa a ser a do dia; visão e filtros não mudam.
 */
export function changeMonth(
  params: AgendaParams,
  step: -1 | 1 | 'today',
  now: Instant,
): AgendaParams {
  const today = todayKey(now)
  let day = today
  if (step !== 'today') {
    const first = addMonths(startOfMonth(params.day), step)
    day = isSameMonth(first, today) ? today : first
  }
  return { ...params, week: startOfWeek(day), day }
}

/**
 * Abre um dia da grade ou da lista do mês (D-49, item 5): volta para a visão
 * da semana, com o dia escolhido e a semana dele. Filtros não mudam.
 */
export function openDayFromMonth(
  params: AgendaParams,
  day: DayKey,
): AgendaParams {
  return { ...changeView(params, 'week'), week: startOfWeek(day), day }
}
