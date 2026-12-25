// Mudanças de status da consulta (API-D-25), remarcação (API-D-27),
// cancelamento (API-D-26) e desfazer o cancelamento (API-D-28). O contrato está
// no topo de test/domain/transitions.test.ts.
//
// É a tabela da D-07 do front (apps/web/lib/appointment-rules.ts), com os
// mesmos textos e ponto final: a recusa da API vai direto para a tela.

import type { AppointmentStatus } from './availability'

/** Os status que se pedem na mudança de status; cancelar é no `DELETE`. */
export const TARGET_STATUSES = [
  'confirmed',
  'completed',
  'no_show',
] as const satisfies readonly AppointmentStatus[]

export type TargetStatus = (typeof TARGET_STATUSES)[number]

/**
 * Os status que ainda aceitam remarcar e cancelar (D-03 do front). Cancelada
 * e realizada são finais. Os repositórios condicionam o `UPDATE` a esta lista.
 */
export const OPEN_STATUSES = [
  'scheduled',
  'confirmed',
  'no_show',
] as const satisfies readonly AppointmentStatus[]

export type OpenStatus = (typeof OPEN_STATUSES)[number]

type FinalStatus = Exclude<AppointmentStatus, OpenStatus>

/**
 * O único lugar com os textos das recusas de status, da remarcação e do
 * desfazer.
 */
const REFUSALS = {
  cancelled: 'Consultas canceladas não podem ser alteradas.',
  completed: 'Consultas realizadas não podem ser alteradas.',
  alreadyConfirmed: 'A consulta já está confirmada.',
  onlyAwaitingCanBeConfirmed:
    'Só consultas aguardando confirmação podem ser confirmadas.',
  noShowAlreadyRegistered: 'A falta já foi registrada.',
  alreadyStarted: 'A consulta já começou.',
  notStartedYet: 'A consulta ainda não começou.',
  sameStart: 'Escolha uma data ou um horário diferente do atual.',
  undoNotAllowed: 'Este cancelamento não pode mais ser desfeito.',
} as const

const FINAL_STATUS_REFUSALS: Record<FinalStatus, string> = {
  cancelled: REFUSALS.cancelled,
  completed: REFUSALS.completed,
}

export function isOpenStatus(status: AppointmentStatus): status is OpenStatus {
  return (OPEN_STATUSES as readonly AppointmentStatus[]).includes(status)
}

/**
 * O texto da recusa, ou `null` se a mudança é permitida. Vale o primeiro
 * requisito que falhar, na ordem da D-07: status final, status de origem,
 * passado ou futuro.
 */
export function statusChangeRefusal(
  appointment: { status: AppointmentStatus; start: Date },
  to: TargetStatus,
  now: Date,
): string | null {
  const { status } = appointment
  if (!isOpenStatus(status)) return FINAL_STATUS_REFUSALS[status]

  const originRefusal = statusOriginRefusal(status, to)
  if (originRefusal) return originRefusal

  // D-04 do front: começar exatamente agora já conta como começou. Compara
  // instantes, então o fuso do processo não interfere.
  const started = appointment.start.getTime() <= now.getTime()
  if (to === 'confirmed') return started ? REFUSALS.alreadyStarted : null
  return started ? null : REFUSALS.notStartedYet
}

/**
 * Confirmar só a partir de aguardando confirmação; realizada e não
 * compareceu só a partir de aguardando ou confirmada. Pedir o status que a
 * consulta já tem é recusa, não idempotência (API-D-25, item 4).
 */
function statusOriginRefusal(from: OpenStatus, to: TargetStatus) {
  if (to === 'confirmed') {
    if (from === 'scheduled') return null
    return from === 'confirmed'
      ? REFUSALS.alreadyConfirmed
      : REFUSALS.onlyAwaitingCanBeConfirmed
  }
  return from === 'no_show' ? REFUSALS.noShowAlreadyRegistered : null
}

export interface RescheduleRefusal {
  code: 'TRANSITION_NOT_ALLOWED' | 'SAME_START'
  message: string
}

/**
 * As conferências da remarcação que vêm antes das regras de horário livre
 * (API-D-27, item 2), nesta ordem: o status deixa remarcar, que é qualquer
 * status aberto, no passado ou no futuro (D-03 e D-06 do front); e o novo
 * início é outro instante (D-23 do front). `null` se as duas passam.
 */
export function rescheduleRefusal(
  appointment: { status: AppointmentStatus; start: Date },
  newStart: Date,
): RescheduleRefusal | null {
  const { status } = appointment
  if (!isOpenStatus(status))
    return {
      code: 'TRANSITION_NOT_ALLOWED',
      message: FINAL_STATUS_REFUSALS[status],
    }
  // Instantes, não texto: o mesmo horário em outro offset é o mesmo início.
  if (newStart.getTime() === appointment.start.getTime())
    return { code: 'SAME_START', message: REFUSALS.sameStart }
  return null
}

/**
 * Cancelar vale para qualquer status aberto, no passado ou no futuro, e
 * cancelar a já cancelada é idempotente (API-D-26): só a realizada recusa.
 */
export function cancellationRefusal(status: AppointmentStatus): string | null {
  return status === 'completed' ? FINAL_STATUS_REFUSALS.completed : null
}

/**
 * A recusa do desfazer (API-D-28, item 2; texto da D-35 do front). Vale para
 * a consulta que não está cancelada e para a cancelada sem o status anterior
 * guardado. Quem sabe se há status guardado é o repositório, que devolve
 * `null` nos dois casos; por isso aqui só o texto, sem condição.
 */
export const UNDO_CANCELLATION_REFUSAL = REFUSALS.undoNotAllowed
