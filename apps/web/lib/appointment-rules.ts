/**
 * Regras do menu de ações (⋯) de uma consulta.
 *
 * Tudo aqui é função pura: nada de React, nada de estado global e nenhuma
 * chamada a `new Date()` sem argumento. O "agora" vem sempre de quem chama,
 * para que a regra seja testável e dê o mesmo resultado em qualquer fuso.
 *
 * Decisões de produto citadas (D-xx) estão em `docs/decisoes.md`.
 */
import {
  fromClinicWallClock,
  toClinicWallClock,
  toMillis,
  type Instant,
  type WallClock,
} from './clinic-time'
import { isClinicClosed } from './holidays'
import { toDayKey } from './week'
import { ACTIONS, type Action, type Appointment, type Status } from './types'

export type { Instant }

export interface ActionAvailability {
  readonly action: Action
  readonly enabled: boolean
  /** Motivo em português para mostrar na tela. Só existe quando `enabled` é false. */
  readonly reason?: string
}

export type ApplyResult =
  | { readonly ok: true; readonly appointment: Appointment }
  | { readonly ok: false; readonly reason: string }

const RESCHEDULE_OFFSET_DAYS = 7

const INVALID_START_REASON = 'Data da consulta inválida'
const INVALID_NEW_START_REASON = 'A nova data da consulta é inválida'

/**
 * D-11: um `start` que não é data (vindo do mock ou de uma API) não pode
 * derrubar a tela. Quem decide regra confere isto antes de chamar `isPast`.
 */
function hasValidStart(appointment: Appointment): boolean {
  return Number.isFinite(Date.parse(appointment.start))
}

/**
 * A consulta "já passou" quando o início é anterior ou igual a agora.
 * D-01: compara instantes absolutos, então o fuso do processo não interfere,
 * e só o início conta (fim e duração não entram).
 * D-04: começar exatamente agora já conta como passou (`<=`).
 *
 * Com `start` inválido o resultado não tem significado; por isso
 * `getAvailableActions` e `applyAction` validam a data antes (D-11).
 */
export function isPast(appointment: Appointment, now: Instant): boolean {
  return Date.parse(appointment.start) <= toMillis(now)
}

// ---------------------------------------------------------------------------
// Tabela de regras (D-07)
//
// Cada ação lista os requisitos que precisam valer para ela ficar habilitada.
// O primeiro requisito que falhar desabilita a ação e fornece o `reason`.
// Cada `reasonIfNot` decide o texto pelo próprio status, então o motivo não
// depende da ordem em que os requisitos aparecem na lista.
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
  reasonIfNot: ({ status }) => {
    switch (status) {
      case 'no_show':
        return 'A falta já foi registrada'
      case 'completed':
        return 'A consulta já foi marcada como realizada'
      default:
        return 'Consultas canceladas não podem ser alteradas'
    }
  },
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
  // D-11: sem saber quando é a consulta, nenhuma ação é garantidamente válida.
  if (!hasValidStart(appointment)) {
    return ACTIONS.map((action) => ({
      action,
      enabled: false,
      reason: INVALID_START_REASON,
    }))
  }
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
 * D-11: datas inválidas viram `ok: false`, nunca exceção.
 */
export function applyAction(
  appointment: Appointment,
  action: Action,
  now: Instant,
  newStart?: Date,
): ApplyResult {
  if (!hasValidStart(appointment)) {
    return { ok: false, reason: INVALID_START_REASON }
  }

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
  // Sem esta checagem, `toISOString()` lançaria RangeError (D-11).
  if (!Number.isFinite(newStart.getTime())) {
    return { ok: false, reason: INVALID_NEW_START_REASON }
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
 * quebrar caso o horário de verão volte. Se a data cair num domingo ou
 * feriado nacional, avança para o próximo dia de atendimento (D-12).
 */
export function suggestRescheduleDate(
  appointment: Appointment,
  now: Instant,
): Date {
  const nowMs = toMillis(now)
  const startWall = toClinicWallClock(Date.parse(appointment.start))

  const weekAfterStart = {
    ...startWall,
    day: startWall.day + RESCHEDULE_OFFSET_DAYS,
  }
  if (fromClinicWallClock(weekAfterStart) > nowMs) {
    return new Date(nextOpenDay(weekAfterStart))
  }

  const today = toClinicWallClock(nowMs)
  return new Date(
    nextOpenDay({
      ...startWall,
      year: today.year,
      month: today.month,
      day: today.day + RESCHEDULE_OFFSET_DAYS,
    }),
  )
}

/**
 * D-12: avança dia a dia, mantendo a hora, até um dia em que a clínica atende.
 * Sempre termina: nenhuma semana tem mais de dois dias fechados seguidos.
 */
function nextOpenDay(wall: WallClock): number {
  let candidate = fromClinicWallClock(wall)
  let extraDays = 0
  while (isClinicClosed(toDayKey(candidate))) {
    extraDays += 1
    candidate = fromClinicWallClock({ ...wall, day: wall.day + extraDays })
  }
  return candidate
}

// ---------------------------------------------------------------------------
// Desfazer um cancelamento (D-35)
//
// Não é uma ação do menu: fica fora de `ACTIONS` e da tabela da D-07, que
// continua dizendo que uma Cancelada não pode ser alterada. É a única exceção,
// e ela mora só aqui.
// ---------------------------------------------------------------------------

/** Status de onde Cancelar pode sair (D-07), os únicos para onde se volta. */
const UNDOABLE_PREVIOUS_STATUSES: ReadonlySet<Status> = new Set<Status>([
  'awaiting_confirmation',
  'confirmed',
  'no_show',
])

/**
 * Devolve a consulta cancelada ao status que ela tinha antes (D-35, item 3),
 * com o mesmo início e sem mexer na recebida. Não confere `now`: se o horário
 * passou entre cancelar e desfazer, volta assim mesmo e o menu da D-07 cuida
 * do resto (D-35, item 4). Quem diz qual era o status anterior é a API.
 */
export function undoCancellation(
  appointment: Appointment,
  previousStatus: Status,
): ApplyResult {
  if (!hasValidStart(appointment)) {
    return { ok: false, reason: INVALID_START_REASON }
  }
  if (appointment.status !== 'cancelled') {
    return { ok: false, reason: 'Só consultas canceladas podem ser desfeitas' }
  }
  if (!UNDOABLE_PREVIOUS_STATUSES.has(previousStatus)) {
    return { ok: false, reason: 'Este cancelamento não pode ser desfeito' }
  }
  return { ok: true, appointment: { ...appointment, status: previousStatus } }
}
