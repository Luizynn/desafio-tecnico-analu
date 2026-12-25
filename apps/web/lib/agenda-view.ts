/**
 * Textos e decisões da tela da agenda (issue #14; spec `docs/design/agenda.md`).
 *
 * Funções puras, sem React: os componentes só mostram o que sai daqui. Datas
 * chegam como `DayKey` (dia de São Paulo, D-05) e são lidas como calendário,
 * nunca com os métodos locais de `Date`, que dependem do fuso do navegador.
 */
import { isPast } from './appointment-rules'
import type { Instant } from './clinic-time'
import { filterAppointments, filterWeekAppointments } from './filters'
import { holidayName, isClinicClosed } from './holidays'
import type { AgendaParams } from './url-state'
import { STATUS_LABEL, type Appointment, type Status } from './types'
import {
  addDays,
  dayOfWeek,
  formatClinicTime,
  startOfWeek,
  toDayKey,
  weekDays,
  type DayKey,
} from './week'

// Índice 0 = domingo, igual a `dayOfWeek`. Em minúsculas no DOM: a faixa mostra
// em maiúsculas pelo CSS, e o leitor de tela lê "Seg" como palavra, sem soletrar.
const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const
const WEEKDAY_LONG = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
] as const
const MONTH_SHORT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
] as const
const MONTH_LONG = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const

/** Dia do mês e índice do mês (0 a 11) de um `DayKey` já validado. */
function dayParts(day: DayKey): { dayOfMonth: number; monthIndex: number } {
  return {
    dayOfMonth: Number(day.slice(8, 10)),
    monthIndex: Number(day.slice(5, 7)) - 1,
  }
}

/** "Seg", "Sáb"... (rótulo da faixa, que aparece em maiúsculas pelo CSS). */
export function weekdayShort(day: DayKey): string {
  return WEEKDAY_SHORT[dayOfWeek(day)]
}

/** Número do dia, sem zero à esquerda: "7", "16". */
export function dayOfMonthLabel(day: DayKey): string {
  return String(dayParts(day).dayOfMonth)
}

/** Mês por extenso: "dezembro". */
export function monthLong(day: DayKey): string {
  return MONTH_LONG[dayParts(day).monthIndex]
}

/** "16 dez". */
function shortDate(day: DayKey): string {
  const { dayOfMonth, monthIndex } = dayParts(day)
  return `${dayOfMonth} ${MONTH_SHORT[monthIndex]}`
}

/** Intervalo da semana no cabeçalho: "14 dez – 20 dez", "29 dez – 4 jan". */
export function formatWeekRange(weekDays: readonly DayKey[]): string {
  return `${shortDate(weekDays[0])} – ${shortDate(weekDays[weekDays.length - 1])}`
}

/** Dia curto: "qua, 16 dez". */
export function formatDayShort(day: DayKey): string {
  return `${weekdayShort(day).toLowerCase()}, ${shortDate(day)}`
}

/** Título do card: "Consultas · qua, 16 dez". */
export function formatListTitle(day: DayKey): string {
  return `Consultas · ${formatDayShort(day)}`
}

/** Dia por extenso para leitor de tela: "Quarta, 16 de dezembro". */
export function formatDayLong(day: DayKey): string {
  const { dayOfMonth, monthIndex } = dayParts(day)
  return `${WEEKDAY_LONG[dayOfWeek(day)]}, ${dayOfMonth} de ${MONTH_LONG[monthIndex]}`
}

/** A palavra da contagem, no singular ou no plural: "consulta", "consultas". */
export function appointmentNoun(count: number): 'consulta' | 'consultas' {
  return count === 1 ? 'consulta' : 'consultas'
}

/** Contagem da faixa: "Nenhuma", "1 consulta", "8 consultas". */
export function formatAppointmentCount(count: number): string {
  if (count === 0) return 'Nenhuma'
  return `${count} ${appointmentNoun(count)}`
}

/** Estado da contagem de um dia: o número, ou ainda carregando, ou sem dados (erro). */
export type DayCount = number | 'loading' | 'unavailable'

/** Contagem visível no dia da faixa: "…" carregando, "—" sem dados. */
export function formatDayCount(count: DayCount): string {
  if (count === 'loading') return '…'
  if (count === 'unavailable') return '—'
  return formatAppointmentCount(count)
}

/**
 * Contagem do dia como o leitor de tela ouve, no meio da frase do dia:
 * "nenhuma consulta", "1 consulta", "carregando", "contagem indisponível".
 * Sempre contém as palavras da contagem visível ("…" e "—" são só símbolos).
 */
export function formatDayCountSpoken(count: DayCount): string {
  if (count === 'loading') return 'carregando'
  if (count === 'unavailable') return 'contagem indisponível'
  return count === 0 ? 'nenhuma consulta' : formatAppointmentCount(count)
}

// --- Visão do mês (D-50, D-56) ---------------------------------------------

/** Dia da semana por extenso: "Segunda" (cabeçalho da grade, para leitor de tela). */
export function weekdayLong(day: DayKey): string {
  return WEEKDAY_LONG[dayOfWeek(day)]
}

/**
 * Inicial do dia da semana: "S", "T", "Q", "Q", "S", "S", "D" de segunda a
 * domingo. Cabeçalho da grade no celular (D-57, item 2); o leitor de tela
 * ouve o dia por extenso (`weekdayLong`).
 */
export function weekdayInitial(day: DayKey): string {
  return WEEKDAY_LONG[dayOfWeek(day)].charAt(0)
}

/** Item da legenda de feriados do mês no celular: "25 · Natal" (D-57, item 4). */
export function formatHolidayLegendItem(day: DayKey, name: string): string {
  return `${dayOfMonthLabel(day)} · ${name}`
}

/** Mês por extenso e ano, em minúsculas: "dezembro de 2026". */
export function formatMonthLabel(day: DayKey): string {
  return `${monthLong(day)} de ${day.slice(0, 4)}`
}

/** Título do card do mês: "Consultas · dezembro de 2026". */
export function formatMonthTitle(day: DayKey): string {
  return `Consultas · ${formatMonthLabel(day)}`
}

/** Total no cabeçalho do card: "1 consulta no mês", "5 consultas no mês". */
export function formatMonthTotal(total: number): string {
  return `${total === 1 ? '1 consulta' : `${total} consultas`} no mês`
}

/**
 * Mês sem consultas (D-56, item 3): "Nenhuma consulta em janeiro de 2027." ou,
 * com filtro de profissional, "Nenhuma consulta de {nome} em janeiro de 2027.".
 */
export function formatEmptyMonth(
  day: DayKey,
  professionalName?: string,
): string {
  const of = professionalName ? ` de ${professionalName}` : ''
  return `Nenhuma consulta${of} em ${formatMonthLabel(day)}.`
}

/**
 * Frase da região viva quando o mês fica pronto (D-56, item 4):
 * "5 consultas em dezembro de 2026", "Nenhuma consulta em janeiro de 2027".
 */
export function monthAnnouncement(day: DayKey, total: number): string {
  const count = total === 0 ? 'Nenhuma consulta' : formatAppointmentCount(total)
  return `${count} em ${formatMonthLabel(day)}`
}

/**
 * Nome falado de um dia do mês (D-50, item 7):
 * "{Dia da semana}, {dia} de {mês}, {contagem}[, hoje][, feriado: {nome}]".
 * Contém todo o texto visível da célula (número, contagem, "hoje", feriado).
 */
export function formatMonthDayName(
  day: DayKey,
  count: DayCount,
  today: DayKey,
): string {
  const parts = [formatDayLong(day), formatDayCountSpoken(count)]
  if (day === today) parts.push('hoje')
  const holiday = holidayName(day)
  if (holiday) parts.push(`feriado: ${holiday}`)
  return parts.join(', ')
}

/** Iniciais do avatar: "Márcia Conceição" vira "MC". */
export function patientInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ''
  const first = words[0][0]
  const last = words.length > 1 ? words[words.length - 1][0] : ''
  return `${first}${last}`.toLocaleUpperCase('pt-BR')
}

/** Rótulos do filtro de status (no plural, como no enunciado). */
export const STATUS_FILTER_LABEL: Readonly<Record<Status, string>> = {
  awaiting_confirmation: 'Aguardando confirmação',
  confirmed: 'Confirmadas',
  completed: 'Realizadas',
  cancelled: 'Canceladas',
  no_show: 'Não compareceu',
}

/**
 * Etiqueta "horário passou": a consulta já começou e ainda está aguardando ou
 * confirmada, ou seja, ficou para trás sem desfecho (spec, linha da lista).
 */
export function showsPastTag(appointment: Appointment, now: Instant): boolean {
  return (
    (appointment.status === 'awaiting_confirmation' ||
      appointment.status === 'confirmed') &&
    Number.isFinite(Date.parse(appointment.start)) &&
    isPast(appointment, now)
  )
}

/** Quantas consultas confirmadas e aguardando há na lista (pílulas do card). */
export function summarizeDay(appointments: readonly Appointment[]): {
  confirmed: number
  awaiting: number
} {
  let confirmed = 0
  let awaiting = 0
  for (const appointment of appointments) {
    if (appointment.status === 'confirmed') confirmed += 1
    if (appointment.status === 'awaiting_confirmation') awaiting += 1
  }
  return { confirmed, awaiting }
}

/** O que a lista vazia explica (tabela "Vazio" da spec). */
export type EmptyState =
  | { kind: 'search'; query: string }
  | { kind: 'filters' }
  | { kind: 'holiday'; name: string }
  | { kind: 'sunday' }
  | { kind: 'no-appointments' }

/**
 * Título e texto de cada vazio do dia (tabela "Vazio" de `agenda.md`): na
 * lista do dia e na grade de um dia do celular (D-76, item 2).
 */
export function emptyDayText(reason: EmptyState): {
  title: string
  text: string
} {
  switch (reason.kind) {
    case 'search':
      return {
        title: `Nenhuma consulta para “${reason.query}”`,
        text: 'Confira o nome ou limpe a busca.',
      }
    case 'filters':
      return {
        title: 'Nenhuma consulta com esses filtros',
        text: 'Troque o dia ou limpe os filtros para ver mais consultas.',
      }
    case 'holiday':
      return {
        title: `Feriado: ${reason.name}`,
        text: 'A clínica não atende neste dia.',
      }
    case 'sunday':
      return { title: 'Domingo', text: 'A clínica não atende neste dia.' }
    case 'no-appointments':
      return {
        title: 'Nenhuma consulta neste dia',
        text: 'Escolha outro dia na faixa acima.',
      }
  }
}

/**
 * Busca, profissional ou status fora do padrão: o vazio traz "Limpar
 * filtros" (lista do dia e grade, D-69, item 7).
 */
export function hasActiveFilters(params: AgendaParams): boolean {
  return (
    params.query.trim() !== '' ||
    params.professionalId !== 'all' ||
    params.status !== 'all'
  )
}

/**
 * Motivo da lista vazia. Busca e filtros vêm primeiro, porque só eles têm
 * a ação "Limpar filtros"; sem nenhum ativo, o dia explica (feriado, domingo).
 */
export function emptyStateFor(params: AgendaParams): EmptyState {
  const query = params.query.trim()
  if (query !== '') return { kind: 'search', query }
  if (params.professionalId !== 'all' || params.status !== 'all') {
    return { kind: 'filters' }
  }
  const holiday = holidayName(params.day)
  if (holiday) return { kind: 'holiday', name: holiday }
  if (dayOfWeek(params.day) === 0) return { kind: 'sunday' }
  return { kind: 'no-appointments' }
}

/** Params com profissional, status e busca no padrão ("Limpar filtros", D-14). */
export function clearFilters(params: AgendaParams): AgendaParams {
  return { ...params, professionalId: 'all', status: 'all', query: '' }
}

/**
 * Tela que mostra a consulta ("Ver consulta", D-47, item 6): a semana e o dia
 * dela, e no padrão só os filtros que a escondem (profissional, status,
 * busca). Os outros ficam como estão. Na grade de horários, a visão fica
 * (D-68, item 5); vindo da semana ou do mês, abre a visão da semana.
 */
export function showAppointmentParams(
  params: AgendaParams,
  appointment: Appointment,
): AgendaParams {
  const day = toDayKey(Date.parse(appointment.start))
  const passes = (filters: Partial<AgendaParams>) =>
    filterAppointments([appointment], {
      day,
      professionalId: 'all',
      status: 'all',
      query: '',
      ...filters,
    }).length > 0
  return {
    week: startOfWeek(day),
    day,
    professionalId: passes({ professionalId: params.professionalId })
      ? params.professionalId
      : 'all',
    status: passes({ status: params.status }) ? params.status : 'all',
    query: passes({ query: params.query }) ? params.query : '',
    ...(params.view === 'schedule' && { view: 'schedule' as const }),
  }
}

/**
 * Quantos dias a grade de horários desenha (D-76): a semana inteira a partir
 * de 760 px, ou só o dia da URL no celular. A largura é lida pela tela; aqui
 * fica só o que muda com ela.
 */
export type ScheduleSpan = 'week' | 'day'

/**
 * A tela mostra a semana inteira? Só a grade do desktop (D-69, item 6). A
 * lista do dia e a grade de um dia do celular seguem o dia da URL, com a
 * busca valendo para ele (D-16; D-76, item 2).
 */
export function showsWholeWeek(
  params: AgendaParams,
  span: ScheduleSpan,
): boolean {
  return params.view === 'schedule' && span === 'week'
}

/** As colunas da grade: os 7 dias da semana, ou só o dia da URL (D-76, item 1). */
export function scheduleDays(
  params: AgendaParams,
  span: ScheduleSpan,
): DayKey[] {
  return span === 'week' ? weekDays(params.week) : [params.day]
}

/**
 * Consultas que a tela mostra com os filtros, na ordem da D-15: as do dia na
 * lista da visão da semana e na grade do celular (D-76, item 2), as da semana
 * inteira na grade do desktop, em que a busca vale para os 7 dias (D-69,
 * item 6). É a "lista" do foco depois de uma ação (D-19; D-73, item 5) e do
 * "Ver consulta" (D-47; D-73, item 6). Sem `span`, vale a grade do desktop.
 */
export function shownAppointments(
  appointments: readonly Appointment[],
  params: AgendaParams,
  span: ScheduleSpan = 'week',
): Appointment[] {
  return showsWholeWeek(params, span)
    ? filterWeekAppointments(appointments, {
        ...params,
        weekStart: params.week,
      })
    : filterAppointments(appointments, params)
}

/**
 * Frase da região viva da lista ou da grade: a da semana na grade do desktop
 * (D-78, item 2), a do dia na lista e na grade do celular (D-76, item 7).
 */
export function agendaAnnouncement(
  params: AgendaParams,
  visibleCount: number,
  span: ScheduleSpan,
): string {
  return showsWholeWeek(params, span)
    ? scheduleAnnouncement(params, visibleCount)
    : listAnnouncement(params, visibleCount)
}

/**
 * Frase da região viva depois de trocar dia, semana ou filtro:
 * "8 consultas em segunda, 14 de dezembro" /
 * "Nenhuma consulta para “ana” em segunda, 14 de dezembro".
 */
export function listAnnouncement(
  params: AgendaParams,
  visibleCount: number,
): string {
  const day = formatDayLong(params.day)
  const where = `em ${day.charAt(0).toLowerCase()}${day.slice(1)}`
  if (visibleCount > 0) {
    return `${formatAppointmentCount(visibleCount)} ${where}`
  }
  const query = params.query.trim()
  return query !== ''
    ? `Nenhuma consulta para “${query}” ${where}`
    : `Nenhuma consulta ${where}`
}

// --- Grade de horários (D-69, D-70, D-78) ----------------------------------

/** Título do card da grade no desktop: "Horários · 14 dez – 20 dez" (D-69, item 1). */
export function formatScheduleTitle(days: readonly DayKey[]): string {
  return `Horários · ${formatWeekRange(days)}`
}

/** Título do card da grade no celular: "Horários · sex, 18 dez" (D-76, item 1). */
export function formatScheduleDayTitle(day: DayKey): string {
  return `Horários · ${formatDayShort(day)}`
}

/**
 * Status curto da linha 2 do bloco (D-70, item 2): os da D-28 (Aguardando,
 * Confirmada, Não compareceu), mais Realizada e Cancelada.
 */
const BLOCK_STATUS_LABEL: Readonly<Record<Status, string>> = {
  ...STATUS_LABEL,
  awaiting_confirmation: 'Aguardando',
}

/** Linha 1 do bloco: "15:00 · Paula Reis", com a hora de São Paulo. */
export function formatBlockTitle(appointment: Appointment): string {
  return `${formatClinicTime(Date.parse(appointment.start))} · ${appointment.patientName}`
}

/** Linha 2 do bloco: "Aguardando · Dra. Ana Exemplo". */
export function formatBlockSubtitle(
  appointment: Appointment,
  professionalName: string,
): string {
  return `${BLOCK_STATUS_LABEL[appointment.status]} · ${professionalName}`
}

/** "Quarta, 16 de dezembro" com a inicial minúscula, para o meio da frase. */
function dayLongInSentence(day: DayKey): string {
  const text = formatDayLong(day)
  return `${text.charAt(0).toLowerCase()}${text.slice(1)}`
}

/**
 * Nome acessível do bloco (D-70, item 6): "15:00 · Paula Reis, Aguardando
 * confirmação, Dra. Ana Exemplo, sexta, 18 de dezembro, das 15:00 às 15:30".
 * Começa pela linha 1 e contém a linha 2 (WCAG 2.5.3). Salvando, acrescenta
 * ", salvando".
 */
export function formatBlockName(
  appointment: Appointment,
  professionalName: string,
  { saving = false }: { readonly saving?: boolean } = {},
): string {
  const start = Date.parse(appointment.start)
  const end = start + appointment.durationMinutes * 60_000
  const parts = [
    formatBlockTitle(appointment),
    STATUS_LABEL[appointment.status],
    professionalName,
    dayLongInSentence(toDayKey(start)),
    `das ${formatClinicTime(start)} às ${formatClinicTime(end)}`,
  ]
  if (saving) parts.push('salvando')
  return parts.join(', ')
}

/**
 * Nome do título `h3` de uma coluna (D-78, item 1): "{Dia da semana}, {dia}
 * de {mês}, {contagem falada}[, hoje][, feriado: {nome}][, sem atendimento]".
 * "Sem atendimento" é o motivo do domingo; no feriado, o nome dele já diz.
 */
export function formatColumnName(
  day: DayKey,
  count: DayCount,
  today: DayKey,
): string {
  const parts = [formatDayLong(day), formatDayCountSpoken(count)]
  if (day === today) parts.push('hoje')
  const holiday = holidayName(day)
  if (holiday) parts.push(`feriado: ${holiday}`)
  else if (isClinicClosed(day)) parts.push('sem atendimento')
  return parts.join(', ')
}

/**
 * Aviso de semana sem blocos no desktop (D-69, item 7). A busca vem primeiro,
 * como no vazio da lista (`emptyStateFor`).
 */
export function formatEmptyScheduleWeek(params: AgendaParams): string {
  const query = params.query.trim()
  if (query !== '') return `Nenhuma consulta para “${query}” nesta semana.`
  if (params.professionalId !== 'all' || params.status !== 'all') {
    return 'Nenhuma consulta com esses filtros nesta semana.'
  }
  return 'Nenhuma consulta nesta semana.'
}

/**
 * "semana de 14 a 20 de dezembro"; se a semana cruza meses, "semana de 28 de
 * dezembro a 3 de janeiro".
 */
function weekInSentence(weekStart: DayKey): string {
  const last = addDays(weekStart, 6)
  const first = dayParts(weekStart)
  const from =
    first.monthIndex === dayParts(last).monthIndex
      ? String(first.dayOfMonth)
      : `${first.dayOfMonth} de ${monthLong(weekStart)}`
  return `semana de ${from} a ${dayOfMonthLabel(last)} de ${monthLong(last)}`
}

/**
 * Frase da região viva na grade depois de trocar de visão, de semana ou de
 * filtro (D-78, item 2): "7 consultas na semana de 14 a 20 de dezembro",
 * "Nenhuma consulta para “zz” na semana de …". `visibleCount` é o número de
 * blocos visíveis, com as canceladas.
 */
export function scheduleAnnouncement(
  params: AgendaParams,
  visibleCount: number,
): string {
  const where = `na ${weekInSentence(params.week)}`
  if (visibleCount > 0) {
    return `${formatAppointmentCount(visibleCount)} ${where}`
  }
  const query = params.query.trim()
  return query !== ''
    ? `Nenhuma consulta para “${query}” ${where}`
    : `Nenhuma consulta ${where}`
}
