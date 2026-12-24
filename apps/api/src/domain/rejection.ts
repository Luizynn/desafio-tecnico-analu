// Motivos de recusa (API-D-16). O contrato está no topo de
// test/domain/rejection.test.ts.

import type { LocalDate } from './clinic-time'
import type { Block } from './entities'

export type Rejection =
  | { code: 'IN_THE_PAST' }
  | { code: 'TOO_SOON'; minNoticeMinutes: number }
  | { code: 'BEYOND_HORIZON'; lastDate: LocalDate }
  | { code: 'CLINIC_BLOCKED'; block: Block }
  | { code: 'PROFESSIONAL_BLOCKED'; block: Block }
  | { code: 'OUTSIDE_WORKING_HOURS' }
  | { code: 'SLOT_TAKEN' }

export type RejectionCode = Rejection['code']

/** 'YYYY-MM-DD' em 'dd/mm/aaaa', só no texto, sem passar por `Date` nem TZ. */
function formatBrazilianDate(date: LocalDate): string {
  const [year, month, day] = date.split('-')
  return `${day}/${month}/${year}`
}

/** Sem `start`, o bloqueio pega o dia inteiro (API-D-10). */
function blockMessage(block: Block): string {
  const subject = block.start === undefined ? 'Data' : 'Horário'
  return `${subject} indisponível: ${block.reason}.`
}

/** O único lugar que monta o texto em português dos motivos (API-D-16). */
export function rejectionMessage(rejection: Rejection): string {
  switch (rejection.code) {
    case 'IN_THE_PAST':
      return 'Horário já passou.'
    case 'TOO_SOON':
      return `Antecedência mínima de ${rejection.minNoticeMinutes} minutos não respeitada.`
    case 'BEYOND_HORIZON':
      return `Fora do horizonte de agendamento: só é possível marcar até ${formatBrazilianDate(rejection.lastDate)}.`
    case 'CLINIC_BLOCKED':
    case 'PROFESSIONAL_BLOCKED':
      return blockMessage(rejection.block)
    case 'OUTSIDE_WORKING_HOURS':
      return 'Fora do horário de atendimento.'
    case 'SLOT_TAKEN':
      return 'Horário já ocupado.'
  }
}
