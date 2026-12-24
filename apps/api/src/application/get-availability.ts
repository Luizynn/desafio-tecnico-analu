// Consultar disponibilidade (API-D-12, API-D-13). O contrato está no topo de
// test/application/get-availability.test.ts.

import type { DayAvailability } from '../domain/availability'
import type { LocalDate } from '../domain/clinic-time'
import type { Clock } from './ports/clock'
import type { Repositories } from './ports/repositories'

export interface GetAvailabilityInput {
  professionalId: string
  from: string
  to: string
}

export interface PeriodIssue {
  field: 'from' | 'to'
  message: string
}

export type GetAvailabilityResult =
  | {
      ok: true
      professionalId: string
      timeZone: string
      durationMinutes: number
      from: LocalDate
      to: LocalDate
      days: DayAvailability[]
    }
  | {
      ok: false
      error:
        | { code: 'PROFESSIONAL_NOT_FOUND' }
        | { code: 'VALIDATION_ERROR'; details: PeriodIssue[] }
    }

export type GetAvailability = (
  input: GetAvailabilityInput,
) => Promise<GetAvailabilityResult>

export function createGetAvailability(_dependencies: {
  repositories: Repositories
  clock: Clock
}): GetAvailability {
  return async () => {
    throw new Error('não implementado')
  }
}
