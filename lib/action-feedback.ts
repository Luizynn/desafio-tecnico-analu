/**
 * Textos, ações do aviso e foco depois de uma ação do menu (histórias 03 a 05;
 * D-17, D-19, D-22, D-23, D-28, D-31, D-32).
 *
 * Funções puras, sem React: a tela só mostra o que sai daqui.
 */
import { formatDayShort } from './agenda-view'
import {
  STATUS_LABEL,
  type Action,
  type Appointment,
  type Status,
} from './types'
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

/** O verbo de cada ação, para "Não foi possível {verbo}." (D-28). */
const ACTION_VERB: Readonly<Record<Action, string>> = {
  confirm: 'confirmar',
  reschedule: 'remarcar',
  cancel: 'cancelar',
  mark_completed: 'marcar como realizada',
  mark_no_show: 'marcar como não compareceu',
}

/**
 * Status em forma curta, como no enunciado ("voltou para Aguardando"). Pela
 * D-07 só Aguardando, Confirmada e Não compareceu podem ser a origem de uma
 * ação sem data; os outros ficam com o rótulo normal.
 */
const STATUS_SHORT_LABEL: Readonly<Record<Status, string>> = {
  ...STATUS_LABEL,
  awaiting_confirmation: 'Aguardando',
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
 * Atalho oferecido no aviso de sucesso (D-31). Só descreve o que o botão faz;
 * a tela liga `kind` ao que acontece no clique e decide se ele está
 * indisponível (consulta salvando outra ação ou fora do cache, D-31 e D-33).
 */
export interface SuccessNoticeAction {
  readonly kind: 'reschedule'
  readonly appointmentId: Appointment['id']
  /** Texto visível no botão. */
  readonly label: string
  /** Nome acessível; começa pelo texto visível (WCAG 2.5.3, D-32, item 3). */
  readonly accessibleName: string
}

const NO_NOTICE_ACTIONS: readonly SuccessNoticeAction[] = []

/**
 * Ações do aviso de sucesso, com a consulta já atualizada pela API. Só
 * "Não compareceu" ganha o "Remarcar" (D-31, item 1): depois de uma falta,
 * remarcar é o passo mais comum (D-03).
 */
export function successNoticeActions(
  updated: Appointment,
  action: Action,
): readonly SuccessNoticeAction[] {
  if (action !== 'mark_no_show') return NO_NOTICE_ACTIONS
  return [
    {
      kind: 'reschedule',
      appointmentId: updated.id,
      label: 'Remarcar',
      accessibleName: `Remarcar consulta de ${updated.patientName}`,
    },
  ]
}

/**
 * Aviso de falha, com a consulta como era antes da ação:
 * - a regra recusou: o motivo dela com ponto final ("A consulta já começou.");
 * - remarcar falhou: onde a consulta continua (D-28, item 2);
 * - as outras voltaram atrás (D-27): "Não foi possível confirmar. A consulta
 *   voltou para Aguardando." (D-28, item 1).
 */
export function actionFailureMessage(
  previous: Appointment,
  action: Action,
  error: unknown,
): string {
  if (error instanceof Error && error.name === ACTION_REFUSED_ERROR_NAME) {
    const reason = error.message.trim()
    return reason.endsWith('.') ? reason : `${reason}.`
  }
  if (action === 'reschedule') return rescheduleFailureMessage(previous)
  return `Não foi possível ${ACTION_VERB[action]}. A consulta voltou para ${STATUS_SHORT_LABEL[previous.status]}.`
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
 * - a lista ficou vazia: o título do card do dia;
 * - a consulta já não estava na lista antes (ação pelo atalho do aviso com a
 *   consulta fora do filtro, D-33): o título do card do dia (D-32, item 8).
 */
export function focusTargetAfterAction(
  previousIds: readonly string[],
  nextIds: readonly string[],
  id: string,
): FocusTarget {
  const index = previousIds.indexOf(id)
  if (index === -1) return { kind: 'title' }

  const stillVisible = new Set(nextIds)
  if (stillVisible.has(id)) return { kind: 'row', id }
  const after = previousIds
    .slice(index + 1)
    .find((other) => stillVisible.has(other))
  if (after) return { kind: 'row', id: after }
  const before = previousIds
    .slice(0, index)
    .findLast((other) => stillVisible.has(other))
  if (before) return { kind: 'row', id: before }
  // Lista com outras consultas que não estavam antes (raro): a primeira delas.
  return nextIds.length > 0
    ? { kind: 'row', id: nextIds[0] }
    : { kind: 'title' }
}
