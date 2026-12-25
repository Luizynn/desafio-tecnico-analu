// Consultas da clínica num período (API-D-29, itens 2 a 4). O contrato está no
// topo de test/adapters/inbound/http/clinics.test.ts.

import type { DateRange } from '../domain/availability'
import { addDays } from '../domain/clinic-time'
import type { Interval } from '../domain/interval'
import { wallBoundaryInstant } from '../domain/working-hours'
import { validatePeriod, type PeriodIssue } from './get-availability'
import type { Appointment, Repositories } from './ports/repositories'

export interface ListAppointmentsInput {
  clinicId: string
  from: string
  to: string
}

export type ListAppointmentsResult =
  | {
      ok: true
      /** Todos os status, por início e, no empate, por id. */
      appointments: Appointment[]
      timeZone: string
    }
  | {
      ok: false
      error:
        | { code: 'CLINIC_NOT_FOUND' }
        | { code: 'VALIDATION_ERROR'; details: PeriodIssue[] }
    }

export type ListAppointments = (
  input: ListAppointmentsInput,
) => Promise<ListAppointmentsResult>

/**
 * Os dias do período no calendário da clínica, como instantes: da 00:00 de
 * `from` até a 00:00 do dia seguinte a `to`, exclusive. Se a meia-noite não
 * existir naquele dia (o relógio pulou), vale o primeiro instante do dia
 * (API-D-18, item 2).
 */
function clinicDays(range: DateRange, timeZone: string): Interval {
  return {
    start: wallBoundaryInstant(range.from, '00:00', timeZone),
    end: wallBoundaryInstant(addDays(range.to, 1), '00:00', timeZone),
  }
}

export function createListAppointments({
  repositories,
}: {
  repositories: Repositories
}): ListAppointments {
  return async ({ clinicId, from, to }) => {
    // A mesma regra de período do GET de disponibilidade (API-D-12).
    const period = validatePeriod(from, to)
    if (!period.ok)
      return {
        ok: false,
        error: { code: 'VALIDATION_ERROR', details: period.details },
      }

    const clinic = await repositories.clinics.findById(clinicId)
    if (!clinic) return { ok: false, error: { code: 'CLINIC_NOT_FOUND' } }

    const appointments = await repositories.appointments.listByClinic(
      clinic.id,
      clinicDays(period.range, clinic.timeZone),
    )
    return { ok: true, appointments, timeZone: clinic.timeZone }
  }
}
