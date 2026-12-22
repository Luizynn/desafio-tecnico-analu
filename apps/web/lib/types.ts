/**
 * Tipos de domínio da agenda.
 *
 * Os identificadores (`'awaiting_confirmation'`, `'confirm'`, ...) são estáveis e
 * em inglês: é o que vai nos dados, na URL e nos testes. O texto em português que
 * aparece na tela fica só nos mapas de rótulos (`STATUS_LABEL`, `ACTION_LABEL`).
 */

/** Status de uma consulta, na ordem em que aparecem no filtro de status. */
export const STATUSES = [
  'awaiting_confirmation',
  'confirmed',
  'completed',
  'cancelled',
  'no_show',
] as const

export type Status = (typeof STATUSES)[number]

export const STATUS_LABEL: Readonly<Record<Status, string>> = {
  awaiting_confirmation: 'Aguardando confirmação',
  confirmed: 'Confirmada',
  completed: 'Realizada',
  cancelled: 'Cancelada',
  no_show: 'Não compareceu',
}

/** Ações do menu ⋯, na ordem em que aparecem no menu. */
export const ACTIONS = [
  'confirm',
  'reschedule',
  'cancel',
  'mark_completed',
  'mark_no_show',
] as const

export type Action = (typeof ACTIONS)[number]

export const ACTION_LABEL: Readonly<Record<Action, string>> = {
  confirm: 'Confirmar',
  reschedule: 'Remarcar',
  cancel: 'Cancelar',
  mark_completed: 'Realizada',
  mark_no_show: 'Não compareceu',
}

/**
 * Instante em ISO 8601 no UTC, por exemplo `2026-12-18T17:00:00.000Z`.
 * É um apelido de `string` para deixar a intenção clara nas assinaturas.
 */
export type IsoUtcDateTime = string

export interface Professional {
  readonly id: string
  readonly name: string
  readonly specialty: string
}

export interface Appointment {
  readonly id: string
  readonly patientName: string
  readonly patientPhone: string
  readonly professionalId: Professional['id']
  /** Início da consulta. Ver D-01: "já passou" compara só este instante. */
  readonly start: IsoUtcDateTime
  readonly durationMinutes: number
  readonly status: Status
}
