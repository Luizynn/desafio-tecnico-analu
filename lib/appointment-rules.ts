/**
 * Regras do menu de ações (⋯) de uma consulta.
 *
 * Tudo aqui é função pura: nada de React, nada de estado global e nenhuma
 * chamada a `new Date()` sem argumento. O "agora" vem sempre de quem chama,
 * para que a regra seja testável e dê o mesmo resultado em qualquer fuso.
 *
 * Decisões de produto citadas (D-xx) estão em `docs/decisoes.md`.
 */
import { ACTIONS, type Action, type Appointment, type Status } from './types'

/** Um instante: `Date` ou milissegundos desde a época (D-01). */
export type Instant = Date | number

export interface ActionAvailability {
  readonly action: Action
  readonly enabled: boolean
  /** Motivo em português para mostrar na tela. Só existe quando `enabled` é false. */
  readonly reason?: string
}

export type ApplyResult =
  | { readonly ok: true; readonly appointment: Appointment }
  | { readonly ok: false; readonly reason: string }

const CLINIC_TIME_ZONE = 'America/Sao_Paulo'
const RESCHEDULE_OFFSET_DAYS = 7

function toMillis(instant: Instant): number {
  return typeof instant === 'number' ? instant : instant.getTime()
}

/**
 * A consulta "já passou" quando o início é anterior ou igual a agora.
 * D-01: compara instantes absolutos, então o fuso do processo não interfere,
 * e só o início conta (fim e duração não entram).
 * D-04: começar exatamente agora já conta como passou (`<=`).
 */
export function isPast(appointment: Appointment, now: Instant): boolean {
  return Date.parse(appointment.start) <= toMillis(now)
}

// ---------------------------------------------------------------------------
// Tabela de regras (D-07)
//
// Cada ação lista os requisitos que precisam valer para ela ficar habilitada.
// O primeiro requisito que falhar desabilita a ação e fornece o `reason`.
// Lida de cima para baixo, a tabela abaixo é a mesma do enunciado:
//
//   Confirmar       -> status Aguardando confirmação e ainda não começou
//   Remarcar        -> status não é Cancelada nem Realizada (D-03)
//   Cancelar        -> status não é Cancelada nem Realizada (D-03)
//   Realizada       -> status Aguardando ou Confirmada e já começou
//   Não compareceu  -> status Aguardando ou Confirmada e já começou
// ---------------------------------------------------------------------------

interface RuleContext {
  readonly status: Status
  readonly past: boolean
}

interface Requirement {
  readonly holds: (context: RuleContext) => boolean
  readonly reasonIfNot: (context: RuleContext) => string
}

/** Cancelada e Realizada são estados finais: nenhuma ação vale para elas. */
const notClosed: Requirement = {
  holds: ({ status }) => status !== 'cancelled' && status !== 'completed',
  reasonIfNot: ({ status }) =>
    status === 'cancelled'
      ? 'Consultas canceladas não podem ser alteradas'
      : 'Consultas realizadas não podem ser alteradas',
}

const notStartedYet: Requirement = {
  holds: ({ past }) => !past,
  reasonIfNot: () => 'A consulta já começou',
}

const alreadyStarted: Requirement = {
  holds: ({ past }) => past,
  reasonIfNot: () => 'A consulta ainda não começou',
}

const isAwaitingConfirmation: Requirement = {
  holds: ({ status }) => status === 'awaiting_confirmation',
  reasonIfNot: ({ status }) =>
    status === 'confirmed'
      ? 'A consulta já está confirmada'
      : 'Só consultas aguardando confirmação podem ser confirmadas',
}

/** Realizada e Não compareceu só fazem sentido para quem ainda não teve desfecho. */
const isAwaitingOrConfirmed: Requirement = {
  holds: ({ status }) =>
    status === 'awaiting_confirmation' || status === 'confirmed',
  reasonIfNot: () => 'A falta já foi registrada',
}

const ACTION_REQUIREMENTS: Readonly<Record<Action, readonly Requirement[]>> = {
  confirm: [notClosed, isAwaitingConfirmation, notStartedYet],
  reschedule: [notClosed],
  cancel: [notClosed],
  mark_completed: [notClosed, isAwaitingOrConfirmed, alreadyStarted],
  mark_no_show: [notClosed, isAwaitingOrConfirmed, alreadyStarted],
}

/** Status que cada ação produz (D-08). Remarcar também troca o início (D-02). */
const RESULTING_STATUS: Readonly<Record<Action, Status>> = {
  confirm: 'confirmed',
  reschedule: 'awaiting_confirmation',
  cancel: 'cancelled',
  mark_completed: 'completed',
  mark_no_show: 'no_show',
}

function checkAction(action: Action, context: RuleContext): ActionAvailability {
  const failed = ACTION_REQUIREMENTS[action].find((req) => !req.holds(context))
  return failed
    ? { action, enabled: false, reason: failed.reasonIfNot(context) }
    : { action, enabled: true }
}

/**
 * As 5 ações do menu, sempre na ordem de `ACTIONS`, cada uma dizendo se está
 * habilitada. Ações desabilitadas continuam na lista (o menu as mostra
 * desabilitadas) e trazem o motivo.
 */
export function getAvailableActions(
  appointment: Appointment,
  now: Instant,
): ActionAvailability[] {
  const context: RuleContext = {
    status: appointment.status,
    past: isPast(appointment, now),
  }
  return ACTIONS.map((action) => checkAction(action, context))
}

/**
 * Aplica uma ação e devolve uma nova consulta, sem mexer na recebida.
 *
 * D-08: confere a regra de novo com o `now` do clique, porque a tela pode estar
 * desatualizada (por exemplo, o horário de início chegou com o menu aberto).
 * D-09: remarcar exige `newStart` estritamente depois de `now`.
 */
export function applyAction(
  appointment: Appointment,
  action: Action,
  now: Instant,
  newStart?: Date,
): ApplyResult {
  const availability = checkAction(action, {
    status: appointment.status,
    past: isPast(appointment, now),
  })
  if (!availability.enabled) {
    return { ok: false, reason: availability.reason ?? 'Ação indisponível' }
  }

  const status = RESULTING_STATUS[action]

  if (action !== 'reschedule') {
    return { ok: true, appointment: { ...appointment, status } }
  }

  if (!newStart) {
    return { ok: false, reason: 'Escolha a nova data da consulta' }
  }
  if (newStart.getTime() <= toMillis(now)) {
    return { ok: false, reason: 'A nova data precisa ser no futuro' }
  }
  // D-02: o paciente ainda não aceitou a nova data, então volta para Aguardando.
  return {
    ok: true,
    appointment: { ...appointment, status, start: newStart.toISOString() },
  }
}

// ---------------------------------------------------------------------------
// Data sugerida para remarcar (D-09)
// ---------------------------------------------------------------------------

/**
 * Sugestão de nova data enquanto o modal de remarcar não existe (D-09):
 * mesma hora (de parede, em São Paulo) 7 dias depois do início. Se isso ainda
 * não estiver no futuro, mesma hora 7 dias depois de hoje em São Paulo.
 *
 * Os dias são somados no calendário, não em milissegundos (D-05), para não
 * quebrar caso o horário de verão volte.
 */
export function suggestRescheduleDate(
  appointment: Appointment,
  now: Instant,
): Date {
  const nowMs = toMillis(now)
  const startWall = toClinicWallClock(Date.parse(appointment.start))

  const weekAfterStart = fromClinicWallClock({
    ...startWall,
    day: startWall.day + RESCHEDULE_OFFSET_DAYS,
  })
  if (weekAfterStart > nowMs) {
    return new Date(weekAfterStart)
  }

  const today = toClinicWallClock(nowMs)
  return new Date(
    fromClinicWallClock({
      ...startWall,
      year: today.year,
      month: today.month,
      day: today.day + RESCHEDULE_OFFSET_DAYS,
    }),
  )
}

// ---------------------------------------------------------------------------
// Conversão entre instante e horário de parede em São Paulo, sem depender do
// fuso do processo e sem biblioteca externa (a escolha de lib de datas fica
// para a issue #8; se ela vier, estas funções podem migrar para lá).
// ---------------------------------------------------------------------------

/** Data e hora "de relógio de parede" em São Paulo. `month` vai de 1 a 12. */
interface WallClock {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
  readonly second: number
  readonly millisecond: number
}

const clinicPartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: CLINIC_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function toClinicWallClock(ms: number): WallClock {
  const parts: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {}
  for (const part of clinicPartsFormatter.formatToParts(ms)) {
    parts[part.type] = Number(part.value)
  }
  return {
    year: parts.year ?? 0,
    month: parts.month ?? 1,
    day: parts.day ?? 1,
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
    second: parts.second ?? 0,
    // Intl não devolve milissegundos; eles não dependem do fuso.
    millisecond: ((ms % 1000) + 1000) % 1000,
  }
}

/** Diferença entre o horário de parede em São Paulo e o UTC, no instante dado. */
function clinicOffsetMs(ms: number): number {
  const wall = toClinicWallClock(ms)
  return wallClockAsUtc(wall) - ms
}

/** Lê o horário de parede como se fosse UTC. `Date.UTC` normaliza dia 32 etc. */
function wallClockAsUtc(wall: WallClock): number {
  return Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
    wall.millisecond,
  )
}

/**
 * Instante em que São Paulo marca o horário de parede dado.
 * Primeiro chuta usando o offset no próprio "horário como UTC" e depois corrige
 * com o offset do instante encontrado, o que cobre uma eventual troca de offset
 * (horário de verão) entre os dois pontos.
 */
function fromClinicWallClock(wall: WallClock): number {
  const asUtc = wallClockAsUtc(wall)
  const guess = asUtc - clinicOffsetMs(asUtc)
  return asUtc - clinicOffsetMs(guess)
}
