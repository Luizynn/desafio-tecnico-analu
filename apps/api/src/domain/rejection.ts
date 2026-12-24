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

export function rejectionMessage(rejection: Rejection): string {
  throw new Error('não implementado')
}
