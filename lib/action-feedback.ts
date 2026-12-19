/**
 * Textos e foco depois de uma ação do menu (história 03; D-17, D-19, D-20).
 *
 * Funções puras, sem React: a tela só mostra o que sai daqui.
 */
import { formatDayShort } from './agenda-view'
import type { Action, Appointment } from './types'
import { formatClinicTime, toDayKey } from './week'

/** Nome do erro que a API usa quando a regra recusa a ação (D-20, item 3). */
const ACTION_REFUSED_ERROR_NAME = 'ActionRefusedError'

/** O que vem depois de "Consulta de {paciente}" no aviso de sucesso. */
const SUCCESS_SUFFIX: Readonly<Record<Exclude<Action, 'reschedule'>, string>> =
  {
    confirm: 'confirmada',
    cancel: 'cancelada',
    mark_completed: 'marcada como realizada',
    mark_no_show: 'marcada como não compareceu',
  }

/** A ação no infinitivo, para "Não foi possível {…} a consulta de …". */
const ACTION_INFINITIVE: Readonly<Record<Action, string>> = {
  confirm: 'confirmar',
  reschedule: 'remarcar',
  cancel: 'cancelar',
  mark_completed: 'marcar como realizada',
  mark_no_show: 'marcar como não compareceu',
}

/** "sáb, 26 dez, 15:00", no horário de São Paulo (D-17). */
export function formatRescheduledDate(start: string): string {
  const ms = Date.parse(start)
  return `${formatDayShort(toDayKey(ms))}, ${formatClinicTime(ms)}`
}

/** "Consulta de Paula Reis com Dra. Ana Exemplo, sex, 18 dez, 15:00." (D-22) */
export function cancelDialogSummary(
  appointment: Appointment,
  professionalName: string,
): string {
  return `Consulta de ${appointment.patientName} com ${professionalName}, ${formatRescheduledDate(appointment.start)}.`
}

/** Consequência do cancelamento, logo abaixo do resumo (D-22, D-07). */
export const CANCEL_DIALOG_WARNING =
  'Depois de cancelada, a consulta não pode mais ser alterada.'

/** "Consulta de Paula Reis com Dra. Ana Exemplo, marcada para sex, 18 dez, 15:00." (D-23) */
export function rescheduleDialogSummary(
  appointment: Appointment,
  professionalName: string,
): string {
  return `Consulta de ${appointment.patientName} com ${professionalName}, marcada para ${formatRescheduledDate(appointment.start)}.`
}

/** Falha ao salvar a remarcação, no topo do modal (D-28, item 2). */
export function rescheduleFailureMessage(appointment: Appointment): string {
  return `Não foi possível remarcar. A consulta continua em ${formatRescheduledDate(appointment.start)}.`
}

/**
 * Aviso de sucesso (D-19), com a consulta já atualizada pela API:
 * "Consulta de Paula Reis confirmada." ou
 * "Consulta de Paula Reis remarcada para sáb, 26 dez, 15:00.".
 */
export function actionSuccessMessage(
  updated: Appointment,
  action: Action,
): string {
  const suffix =
    action === 'reschedule'
      ? `remarcada para ${formatRescheduledDate(updated.start)}`
      : SUCCESS_SUFFIX[action]
  return `Consulta de ${updated.patientName} ${suffix}.`
}

/**
 * Aviso de falha (D-20). Se a regra recusou, mostra o motivo dela com ponto
 * final ("A consulta já começou."); qualquer outra falha vira a mensagem
 * genérica "Não foi possível confirmar a consulta de Paula Reis. Tente de novo.".
 */
export function actionFailureMessage(
  appointment: Appointment,
  action: Action,
  error: unknown,
): string {
  if (error instanceof Error && error.name === ACTION_REFUSED_ERROR_NAME) {
    const reason = error.message.trim()
    return reason.endsWith('.') ? reason : `${reason}.`
  }
  return `Não foi possível ${ACTION_INFINITIVE[action]} a consulta de ${appointment.patientName}. Tente de novo.`
}

export type FocusTarget =
  | { readonly kind: 'row'; readonly id: Appointment['id'] }
  | { readonly kind: 'title' }

/**
 * Para onde vai o foco depois da ação (D-19, item 2), pela posição da
 * consulta na lista de antes da ação:
 * - continua na lista: o ⋯ dela;
 * - saiu da lista: o ⋯ da seguinte que ainda está na lista; se não houver, o
 *   da anterior;
 * - a lista ficou vazia: o título do card do dia.
 */
export function focusTargetAfterAction(
  previousIds: readonly string[],
  nextIds: readonly string[],
  id: string,
): FocusTarget {
  const stillVisible = new Set(nextIds)
  if (stillVisible.has(id)) return { kind: 'row', id }

  const index = previousIds.indexOf(id)
  const after = previousIds
    .slice(index + 1)
    .find((other) => stillVisible.has(other))
  if (after) return { kind: 'row', id: after }
  const before = previousIds
    .slice(0, Math.max(index, 0))
    .findLast((other) => stillVisible.has(other))
  if (before) return { kind: 'row', id: before }
  // Lista com outras consultas que não estavam antes (raro): a primeira delas.
  return nextIds.length > 0
    ? { kind: 'row', id: nextIds[0] }
    : { kind: 'title' }
}
