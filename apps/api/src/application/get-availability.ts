// Consultar disponibilidade (API-D-12, API-D-13). O contrato está no topo de
// test/application/get-availability.test.ts.

import {
  listAvailability,
  type DateRange,
  type DayAvailability,
} from '../domain/availability'
import {
  addDays,
  inclusiveDayCount,
  isRealDate,
  type LocalDate,
} from '../domain/clinic-time'
import type { Interval } from '../domain/interval'
import { findAppointmentDuration } from './appointment-duration'
import type { Clock } from './ports/clock'
import type { Repositories } from './ports/repositories'
import { findProfessionalSchedule } from './professional-schedule'

export interface GetAvailabilityInput {
  professionalId: string
  from: string
  to: string
  /** Serviço opcional (API-D-21). Sem ele, vale a duração do profissional. */
  serviceId?: string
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
      /** A duração usada: a do serviço, ou a do profissional sem serviço. */
      durationMinutes: number
      from: LocalDate
      to: LocalDate
      days: DayAvailability[]
    }
  | {
      ok: false
      error:
        | { code: 'PROFESSIONAL_NOT_FOUND' }
        | { code: 'SERVICE_NOT_FOUND' }
        | { code: 'VALIDATION_ERROR'; details: PeriodIssue[] }
    }

export type GetAvailability = (
  input: GetAvailabilityInput,
) => Promise<GetAvailabilityResult>

/** Contando os dois extremos (API-D-12). */
export const MAX_PERIOD_DAYS = 31

export type PeriodValidation =
  { ok: true; range: DateRange } | { ok: false; details: PeriodIssue[] }

/**
 * Período do GET (API-D-12): datas reais 'YYYY-MM-DD', from <= to e no máximo
 * 31 dias. Função pura, para a rota (B4) poder reaproveitar.
 */
export function validatePeriod(from: string, to: string): PeriodValidation {
  const details: PeriodIssue[] = []
  if (!isRealDate(from))
    details.push({
      field: 'from',
      message: 'Use uma data real no formato AAAA-MM-DD.',
    })
  if (!isRealDate(to))
    details.push({
      field: 'to',
      message: 'Use uma data real no formato AAAA-MM-DD.',
    })
  if (details.length > 0) return { ok: false, details }

  // Datas 'YYYY-MM-DD' comparam bem como texto.
  if (from > to)
    return {
      ok: false,
      details: [{ field: 'from', message: 'from não pode ser depois de to.' }],
    }
  if (inclusiveDayCount(from, to) > MAX_PERIOD_DAYS)
    return {
      ok: false,
      details: [
        {
          field: 'to',
          message: `O período tem no máximo ${MAX_PERIOD_DAYS} dias, contando from e to.`,
        },
      ],
    }

  return { ok: true, range: { from, to } }
}

/**
 * Janela de busca das consultas: do início do dia anterior a `from` ao fim do
 * dia seguinte a `to`, em UTC. Qualquer offset real (de -12 h a +14 h)
 * cai dentro dela, então ela cobre os dias inteiros no fuso da clínica sem
 * depender de a meia-noite local existir (API-D-18). Consulta a mais não muda
 * nada: quem decide a sobreposição é `checkAvailability`.
 */
function searchWindow(range: DateRange): Interval {
  return {
    start: new Date(`${addDays(range.from, -1)}T00:00:00Z`),
    end: new Date(`${addDays(range.to, 2)}T00:00:00Z`),
  }
}

export function createGetAvailability({
  repositories,
  clock,
}: {
  repositories: Repositories
  clock: Clock
}): GetAvailability {
  return async ({ professionalId, from, to, serviceId }) => {
    const period = validatePeriod(from, to)
    if (!period.ok)
      return {
        ok: false,
        error: { code: 'VALIDATION_ERROR', details: period.details },
      }

    const schedule = await findProfessionalSchedule(
      repositories,
      professionalId,
    )
    if (!schedule)
      return { ok: false, error: { code: 'PROFESSIONAL_NOT_FOUND' } }
    const { professional, clinic } = schedule

    // Depois do profissional: sem ele não há clínica para conferir o serviço.
    const duration = await findAppointmentDuration(
      repositories,
      professional,
      serviceId,
    )
    if (!duration) return { ok: false, error: { code: 'SERVICE_NOT_FOUND' } }

    const appointments = await repositories.appointments.listByProfessional(
      professional.id,
      searchWindow(period.range),
    )

    // Um único `now` para todos os dias: com o mesmo `now`, todo slot listado
    // é aceito pela marcação (API-CA-22).
    const days = listAvailability(period.range, {
      clinic,
      professional,
      appointments,
      now: clock.now(),
      serviceDurationMinutes: duration.durationMinutes,
    })

    return {
      ok: true,
      professionalId: professional.id,
      timeZone: clinic.timeZone,
      durationMinutes: duration.durationMinutes,
      from: period.range.from,
      to: period.range.to,
      days,
    }
  }
}
