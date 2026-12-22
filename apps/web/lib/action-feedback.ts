/**
 * Textos, ações do aviso e foco depois de uma ação do menu e da nova consulta
 * (histórias 03 a 05; D-17, D-19, D-22, D-23, D-28, D-31, D-32, D-34 a D-36,
 * D-45 a D-47).
 *
 * Funções puras, sem React: a tela só mostra o que sai daqui.
 */
import { formatDayShort } from './agenda-view'
import { DEFAULT_APPOINTMENT_MINUTES } from './clinic-hours'
import type { NewAppointmentField } from './new-appointment'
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

/**
 * Falha ao salvar a remarcação (D-60, item 4; substitui a D-28, item 2): a
 * consulta já tinha mudado de lugar na tela e voltou para a data de antes.
 */
export function rescheduleFailureMessage(appointment: Appointment): string {
  return `Não foi possível remarcar. A consulta voltou para ${formatRescheduledDate(appointment.start)}.`
}

/**
 * Recusa antes de mudar a tela, ao soltar (D-63, item 4): o dia e o horário
 * do alvo, porque não há campo à vista com o valor errado, e o motivo de
 * `validateReschedule` (já com ponto final). "A consulta de Paula Reis não foi
 * remarcada para dom, 20 dez, 15:00. A clínica não atende aos domingos.
 * Escolha outro dia."
 */
export function rescheduleDropRefusedMessage(
  appointment: Appointment,
  start: Date,
  reason: string,
): string {
  return `A consulta de ${appointment.patientName} não foi remarcada para ${formatRescheduledDate(start.toISOString())}. ${reason}`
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

interface NoticeShortcutBase {
  readonly appointmentId: Appointment['id']
  /** Texto visível no botão. */
  readonly label: string
  /** Nome acessível; começa pelo texto visível (WCAG 2.5.3, D-32 e D-36). */
  readonly accessibleName: string
}

/**
 * Botão oferecido no aviso (D-31, D-34, D-46, D-47). Só descreve o que o
 * botão faz; a tela liga `kind` ao que acontece no clique e decide se ele está
 * indisponível (consulta salvando ou fora do cache, D-31 e D-33).
 * - `reschedule`: abre o modal de remarcar (aviso de "Não compareceu").
 * - `undo`: desfaz o cancelamento (aviso de Cancelar e, na falha simulada do
 *   próprio desfazer, o alerta; D-35, item 7).
 * - `view`: leva à semana e ao dia da consulta criada (D-47, item 5); `start`
 *   diz para onde, porque ela pode estar numa semana fora do cache.
 * - `review`: reabre o modal "Nova consulta" com o que foi enviado (D-46,
 *   item 5; `appointmentId` é o id provisório da criação que falhou) ou o
 *   modal de remarcar com a data escolhida (D-60, item 6).
 */
export type NoticeShortcut =
  | (NoticeShortcutBase & { readonly kind: 'reschedule' | 'undo' | 'review' })
  | (NoticeShortcutBase & {
      readonly kind: 'view'
      readonly start: Appointment['start']
    })

const NO_NOTICE_ACTIONS: readonly NoticeShortcut[] = []

function undoShortcut(appointment: Appointment): NoticeShortcut {
  return {
    kind: 'undo',
    appointmentId: appointment.id,
    label: 'Desfazer',
    accessibleName: `Desfazer cancelamento de ${appointment.patientName}`,
  }
}

/**
 * Ações do aviso de sucesso, com a consulta já atualizada pela API:
 * - "Não compareceu" ganha o "Remarcar" (D-31, item 1): depois de uma falta,
 *   remarcar é o passo mais comum (D-03);
 * - Cancelar ganha o "Desfazer" (D-34, item 1): é a única ação destrutiva.
 */
export function successNoticeActions(
  updated: Appointment,
  action: Action,
): readonly NoticeShortcut[] {
  if (action === 'cancel') return [undoShortcut(updated)]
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
 * Texto do "Desfazer" enquanto a API não responde (D-35, item 5; D-36,
 * item 3). Texto visível e nome mudam juntos.
 */
export function undoingLabels(patientName: string): {
  readonly label: string
  readonly accessibleName: string
} {
  return {
    label: 'Desfazendo…',
    accessibleName: `Desfazendo cancelamento de ${patientName}`,
  }
}

/** "Cancelamento desfeito. A consulta de Paula Reis voltou para Aguardando." (D-35, item 6) */
export function undoSuccessMessage(restored: Appointment): string {
  return `Cancelamento desfeito. A consulta de ${restored.patientName} voltou para ${STATUS_SHORT_LABEL[restored.status]}.`
}

/** A API recusou pela regra (D-20, item 3), em vez de falhar. */
function isRefusal(error: unknown): error is Error {
  return error instanceof Error && error.name === ACTION_REFUSED_ERROR_NAME
}

/** A API recusou pela regra (`ActionRefusedError`), e não falhou. */
export const isActionRefusal = isRefusal

/** O motivo da recusa, com ponto final ("A consulta já começou."). */
function refusalMessage(error: Error): string {
  const reason = error.message.trim()
  return reason.endsWith('.') ? reason : `${reason}.`
}

/**
 * Alerta quando o desfazer não deu certo (D-35, itens 7 e 8). A consulta
 * nunca saiu de Cancelada, porque o desfazer não é otimista.
 * - Recusa da API: o motivo, sem botão (tentar de novo daria a mesma recusa).
 * - Falha: o texto da D-35 e o mesmo "Desfazer", para tentar de novo. É o
 *   único alerta com botão.
 */
export function undoFailureNotice(
  cancelled: Appointment,
  error: unknown,
): { readonly message: string; readonly actions: readonly NoticeShortcut[] } {
  if (isRefusal(error)) {
    return { message: refusalMessage(error), actions: NO_NOTICE_ACTIONS }
  }
  return {
    message:
      'Não foi possível desfazer o cancelamento. A consulta continua Cancelada.',
    actions: [undoShortcut(cancelled)],
  }
}

/**
 * Aviso de falha, com a consulta como era antes da ação:
 * - a regra recusou: o motivo dela com ponto final ("A consulta já começou.");
 * - remarcar falhou: para onde a consulta voltou (D-60, item 4);
 * - as outras voltaram atrás (D-27): "Não foi possível confirmar. A consulta
 *   voltou para Aguardando." (D-28, item 1).
 */
export function actionFailureMessage(
  previous: Appointment,
  action: Action,
  error: unknown,
): string {
  if (isRefusal(error)) return refusalMessage(error)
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

// --- Nova consulta (D-45 a D-47) -------------------------------------------

/** Descrição do modal "Nova consulta" (D-45, item 1). */
export const NEW_APPOINTMENT_DIALOG_DESCRIPTION = `A consulta nasce como ${STATUS_LABEL.awaiting_confirmation} e dura ${DEFAULT_APPOINTMENT_MINUTES} minutos.`

/** "Consulta de Lia Exemplo criada para sex, 18 dez, 16:30." (D-47, item 4) */
export function newAppointmentSuccessMessage(created: Appointment): string {
  return `Consulta de ${created.patientName} criada para ${formatRescheduledDate(created.start)}.`
}

/**
 * Alerta quando a criação não deu certo (D-46, itens 3 e 4). Diz o nome do
 * paciente porque a linha provisória já saiu da lista.
 */
export function newAppointmentFailureMessage(
  patientName: string,
  error: unknown,
): string {
  return isRefusal(error)
    ? `A consulta de ${patientName} não foi criada. Revise os dados.`
    : `Não foi possível criar a consulta de ${patientName}. Nada foi salvo.`
}

/**
 * O que a recusa da API diz para o modal reaberto pelo "Revisar" (D-46,
 * item 5): o campo e a mensagem, ou só a mensagem (vai para o topo). `null`
 * quando não foi recusa, e sim falha (o modal reabre sem erro).
 */
export function newAppointmentRefusal(error: unknown): {
  readonly field: NewAppointmentField | null
  readonly message: string
} | null {
  if (!isRefusal(error)) return null
  const field = (error as { field?: unknown }).field
  const isField =
    field === 'patient' ||
    field === 'professional' ||
    field === 'date' ||
    field === 'time'
  return {
    field: isField ? field : null,
    message: isField ? error.message : refusalMessage(error),
  }
}

/** "Ver consulta" no aviso de sucesso (D-47, item 5). */
export function viewShortcut(created: Appointment): NoticeShortcut {
  return {
    kind: 'view',
    appointmentId: created.id,
    start: created.start,
    label: 'Ver consulta',
    accessibleName: `Ver consulta de ${created.patientName}`,
  }
}

/** "Revisar" no alerta de falha ou de recusa da criação (D-46, item 3). */
export function reviewShortcut(
  provisionalId: Appointment['id'],
  patientName: string,
): NoticeShortcut {
  return {
    kind: 'review',
    appointmentId: provisionalId,
    label: 'Revisar',
    accessibleName: `Revisar consulta de ${patientName}`,
  }
}

/**
 * Alerta quando a remarcação foi recusada pela API com um campo (D-60,
 * item 5), por exemplo conflito numa semana que a tela não tinha em cache. O
 * motivo aparece no campo do modal reaberto pelo "Revisar".
 */
export function rescheduleRefusedMessage(appointment: Appointment): string {
  return `A consulta de ${appointment.patientName} não foi remarcada. Revise a data e o horário.`
}

/**
 * Campo da recusa da remarcação (D-60, item 5), ou `null` se não foi recusa
 * ou se a recusa não diz o campo (o status mudou, D-08).
 */
export function rescheduleRefusalField(error: unknown): 'date' | 'time' | null {
  if (!isRefusal(error)) return null
  const field = (error as { field?: unknown }).field
  return field === 'date' || field === 'time' ? field : null
}

/** "Revisar" no alerta de falha ou de recusa da remarcação (D-60, item 4). */
export function rescheduleReviewShortcut(
  appointment: Appointment,
): NoticeShortcut {
  return {
    kind: 'review',
    appointmentId: appointment.id,
    label: 'Revisar',
    accessibleName: `Revisar remarcação de ${appointment.patientName}`,
  }
}
