/**
 * Layout da grade de horários (história 07; D-70 a D-72).
 *
 * Funções puras, sem React e sem relógio. Todo horário é de parede em São
 * Paulo (D-01), lido com `toClinicWallClock`, então o resultado não depende
 * do fuso do processo. A unidade de posição é a faixa de 30 minutos: a tela
 * multiplica pela altura da faixa em px.
 */
import { toClinicWallClock, type Instant } from './clinic-time'
import {
  CLINIC_CLOSE_HOUR,
  CLINIC_OPEN_HOUR,
  SLOT_MINUTES,
} from './clinic-hours'
import { compareAppointments } from './filters'
import type { Appointment } from './types'
import { toDayKey, weekDays, type DayKey } from './week'

const MINUTES_PER_HOUR = 60
/** A grade nunca passa da meia-noite (D-72, item 5). */
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR

/** Faixa de horas da grade, em minutos desde a meia-noite em São Paulo. */
export interface HourRange {
  readonly startMinute: number
  readonly endMinute: number
}

/** Lugar de um bloco: `top` e `height` em faixas de 30 minutos. */
export interface BlockLayout {
  readonly appointment: Appointment
  readonly top: number
  readonly height: number
  /** Trilha do bloco dentro do grupo, a partir de 0 (da esquerda). */
  readonly lane: number
  /** Quantas trilhas o grupo tem; 1 quando o bloco não cruza nenhum outro. */
  readonly laneCount: number
}

/** Faixa padrão: o atendimento da clínica, das 08:00 às 18:00 (D-24). */
export const CLINIC_HOUR_RANGE: HourRange = {
  startMinute: CLINIC_OPEN_HOUR * MINUTES_PER_HOUR,
  endMinute: CLINIC_CLOSE_HOUR * MINUTES_PER_HOUR,
}

/** Intervalo `[início, fim)` da consulta no dia dela, ou `null` se a data é inválida. */
interface DayInterval {
  readonly appointment: Appointment
  readonly day: DayKey
  readonly startMinute: number
  readonly endMinute: number
}

function dayInterval(appointment: Appointment): DayInterval | null {
  const ms = Date.parse(appointment.start)
  if (Number.isNaN(ms)) return null
  const { hour, minute, second } = toClinicWallClock(ms)
  const startMinute = hour * MINUTES_PER_HOUR + minute + second / 60
  const duration = Math.max(appointment.durationMinutes, 0)
  return {
    appointment,
    day: toDayKey(ms),
    startMinute,
    // Atravessa a meia-noite: o bloco é cortado no fim do dia (D-72, item 5).
    endMinute: Math.min(startMinute + duration, MINUTES_PER_DAY),
  }
}

/**
 * Faixa de horas da semana (D-72): 08:00 a 18:00, esticada até a meia hora
 * cheia anterior ao início mais cedo e a seguinte ao fim mais tarde de
 * qualquer consulta da semana. Usa todas as consultas com data válida, sem
 * filtro, para a grade não mudar de altura quando a recepção filtra.
 */
export function weekHourRange(
  appointments: readonly Appointment[],
  weekStart: DayKey,
): HourRange {
  const days = new Set(weekDays(weekStart))
  let { startMinute, endMinute } = CLINIC_HOUR_RANGE
  for (const appointment of appointments) {
    const interval = dayInterval(appointment)
    if (!interval || !days.has(interval.day)) continue
    startMinute = Math.min(
      startMinute,
      Math.floor(interval.startMinute / SLOT_MINUTES) * SLOT_MINUTES,
    )
    endMinute = Math.max(
      endMinute,
      Math.ceil(interval.endMinute / SLOT_MINUTES) * SLOT_MINUTES,
    )
  }
  return { startMinute, endMinute: Math.min(endMinute, MINUTES_PER_DAY) }
}

/**
 * Lugar de cada bloco de um dia (D-70, D-71), na ordem da D-15. Recebe as
 * consultas visíveis do dia (já filtradas: quem está escondido não ocupa
 * trilha) e a faixa de horas da semana. Consulta com `start` inválido não
 * entra (D-11).
 *
 * Trilhas: blocos ligados por sobreposição, mesmo em cadeia, formam um grupo.
 * Intervalos que só encostam (um termina 09:00, o outro começa 09:00) não se
 * sobrepõem. Cada bloco vai para a primeira trilha da esquerda que já está
 * livre no início dele, e todos do grupo dividem a coluna pelo número de
 * trilhas do grupo.
 */
export function layoutDay(
  appointments: readonly Appointment[],
  range: HourRange,
): BlockLayout[] {
  const intervals = appointments
    .map(dayInterval)
    .filter((interval) => interval !== null)
    .sort((a, b) => compareAppointments(a.appointment, b.appointment))

  const layouts: BlockLayout[] = []
  // Grupo aberto: os blocos dele com a trilha, e o fim de cada trilha.
  let group: { interval: DayInterval; lane: number }[] = []
  let laneEnds: number[] = []
  let groupEnd = -Infinity

  const closeGroup = () => {
    for (const { interval, lane } of group) {
      layouts.push({
        appointment: interval.appointment,
        top: (interval.startMinute - range.startMinute) / SLOT_MINUTES,
        height: (interval.endMinute - interval.startMinute) / SLOT_MINUTES,
        lane,
        laneCount: laneEnds.length,
      })
    }
    group = []
    laneEnds = []
    groupEnd = -Infinity
  }

  // A ordem da D-15 começa pelo início, então quem vem depois nunca começa
  // antes: se começa no fim do grupo ou depois, o grupo está fechado.
  for (const interval of intervals) {
    if (interval.startMinute >= groupEnd) closeGroup()
    let lane = laneEnds.findIndex((end) => end <= interval.startMinute)
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = interval.endMinute
    group.push({ interval, lane })
    groupEnd = Math.max(groupEnd, interval.endMinute)
  }
  closeGroup()
  return layouts
}

/** Uma faixa de 30 minutos da grade. */
export interface ScheduleSlot {
  /** Início da faixa: "08:00", "08:30". */
  readonly time: string
  /** Começa numa hora cheia (linha mais forte, spec "Linhas"). */
  readonly fullHour: boolean
  /** Antes da abertura ou a partir do fechamento: listrada (D-72, item 2). */
  readonly outsideClinicHours: boolean
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** As faixas de 30 minutos da faixa de horas, de cima para baixo. */
export function scheduleSlots(range: HourRange): ScheduleSlot[] {
  const slots: ScheduleSlot[] = []
  for (
    let minute = range.startMinute;
    minute < range.endMinute;
    minute += SLOT_MINUTES
  ) {
    slots.push({
      time: `${pad(Math.floor(minute / MINUTES_PER_HOUR))}:${pad(minute % MINUTES_PER_HOUR)}`,
      fullHour: minute % MINUTES_PER_HOUR === 0,
      outsideClinicHours:
        minute < CLINIC_HOUR_RANGE.startMinute ||
        minute >= CLINIC_HOUR_RANGE.endMinute,
    })
  }
  return slots
}

/**
 * Blocos de cada dia da semana (`layoutDay` por coluna). Recebe as consultas
 * visíveis; os 7 dias sempre aparecem, com lista vazia quando não há blocos.
 */
export function layoutWeek(
  appointments: readonly Appointment[],
  weekStart: DayKey,
  range: HourRange,
): Map<DayKey, BlockLayout[]> {
  const byDay = new Map<DayKey, Appointment[]>(
    weekDays(weekStart).map((day) => [day, []]),
  )
  for (const appointment of appointments) {
    const ms = Date.parse(appointment.start)
    if (Number.isNaN(ms)) continue
    byDay.get(toDayKey(ms))?.push(appointment)
  }
  return new Map([...byDay].map(([day, list]) => [day, layoutDay(list, range)]))
}

/**
 * Linha de "agora" (D-69, item 5): o dia de hoje em São Paulo e a altura do
 * minuto atual, em faixas. `null` quando hoje não está em `days` ou agora
 * está fora da faixa de horas (antes do início ou a partir do fim).
 */
export function nowLinePosition(
  now: Instant,
  days: readonly DayKey[],
  range: HourRange,
): { readonly day: DayKey; readonly top: number } | null {
  const day = toDayKey(now)
  if (!days.includes(day)) return null
  // Em minutos inteiros: a tela relê o relógio a cada minuto.
  const { hour, minute } = toClinicWallClock(now)
  const current = hour * MINUTES_PER_HOUR + minute
  if (current < range.startMinute || current >= range.endMinute) return null
  return { day, top: (current - range.startMinute) / SLOT_MINUTES }
}
