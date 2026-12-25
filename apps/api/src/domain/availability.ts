// Disponibilidade (API-D-06 a API-D-11, API-D-16). O contrato está no topo de
// test/domain/availability.test.ts.

import {
  addDays,
  inclusiveDayCount,
  toWallClock,
  type LocalDate,
} from './clinic-time'
import { findBlocks } from './blocks'
import type { Clinic, Professional } from './entities'
import { overlaps, type Interval } from './interval'
import type { Rejection } from './rejection'
import { slotGrid } from './slot-grid'
import { fitsWorkingHours } from './working-hours'

const MINUTE_MS = 60_000

export type AppointmentStatus =
  'scheduled' | 'confirmed' | 'completed' | 'no_show' | 'cancelled'

export interface BookedAppointment extends Interval {
  professionalId: string
  status: AppointmentStatus
}

export interface AvailabilityContext {
  clinic: Clinic
  professional: Professional
  appointments: readonly BookedAppointment[]
  now: Date
  /**
   * Duração do serviço pedido (API-D-21): o tamanho dos slots que o
   * `listAvailability` gera. Ausente, vale a duração padrão do profissional.
   * O `checkAvailability` não a lê: confere o intervalo que recebe, cujo fim
   * quem chama já montou com essa duração.
   */
  serviceDurationMinutes?: number
}

export interface DateRange {
  from: LocalDate
  to: LocalDate
}

export interface DayAvailability {
  date: LocalDate
  slots: Interval[]
}

/**
 * A única conferência de "livre", usada pelo GET (em cada slot da grade) e
 * pelo POST (API-D-11). Devolve todos os motivos, na ordem da API-D-16, porque
 * o encaixe (API-D-22) precisa saber quais regras ignorou; lista vazia é livre.
 */
export function checkAvailability(
  interval: Interval,
  context: AvailabilityContext,
): Rejection[] {
  const { clinic, professional, appointments, now } = context
  const { timeZone } = clinic
  const rejections: Rejection[] = []

  // Antecedência de instante a instante, sem arredondar `now` (API-D-08).
  // Passado e "em cima da hora" se excluem: o passado tem motivo próprio.
  const start = interval.start.getTime()
  if (start < now.getTime()) rejections.push({ code: 'IN_THE_PAST' })
  else if (start < now.getTime() + clinic.minNoticeMinutes * MINUTE_MS)
    rejections.push({
      code: 'TOO_SOON',
      minNoticeMinutes: clinic.minNoticeMinutes,
    })

  // Horizonte em dias de calendário da clínica, não em 24 h × N (API-D-09):
  // o último dia vale inteiro. Datas 'YYYY-MM-DD' comparam bem como texto.
  const lastDate = addDays(toWallClock(now, timeZone).date, clinic.horizonDays)
  if (toWallClock(interval.start, timeZone).date > lastDate)
    rejections.push({ code: 'BEYOND_HORIZON', lastDate })

  const blocks = findBlocks(interval, clinic, professional)
  if (blocks.clinic)
    rejections.push({ code: 'CLINIC_BLOCKED', block: blocks.clinic })
  if (blocks.professional)
    rejections.push({
      code: 'PROFESSIONAL_BLOCKED',
      block: blocks.professional,
    })

  if (!fitsWorkingHours(interval, professional.workingHours, timeZone))
    rejections.push({ code: 'OUTSIDE_WORKING_HOURS' })

  // `appointments` pode trazer canceladas e consultas de outro profissional.
  // Só a cancelada libera o horário (API-D-24): confirmada, realizada e falta
  // ocupam, como na exclusion constraint do banco.
  const taken = appointments.some(
    (appointment) =>
      appointment.status !== 'cancelled' &&
      appointment.professionalId === professional.id &&
      overlaps(appointment, interval),
  )
  if (taken) rejections.push({ code: 'SLOT_TAKEN' })

  return rejections
}

/**
 * Um item por dia do período, mesmo sem slots. A grade só gera candidatos; o
 * que decide se cada um aparece é `checkAvailability`, a mesma do POST, para
 * todo slot listado ser aceito com o mesmo `now` (API-CA-22).
 *
 * Com serviço, os inícios continuam no passo do profissional e só o tamanho
 * do slot muda (API-D-07, item 5, e API-D-21).
 */
export function listAvailability(
  range: DateRange,
  context: AvailabilityContext,
): DayAvailability[] {
  const { clinic, professional } = context
  const durationMinutes =
    context.serviceDurationMinutes ?? professional.durationMinutes
  return Array.from(
    { length: inclusiveDayCount(range.from, range.to) },
    (_, index) => {
      const date = addDays(range.from, index)
      const candidates = slotGrid({
        date,
        workingHours: professional.workingHours,
        durationMinutes,
        stepMinutes: professional.durationMinutes,
        timeZone: clinic.timeZone,
      })
      return {
        date,
        slots: candidates.filter(
          (candidate) => checkAvailability(candidate, context).length === 0,
        ),
      }
    },
  )
}
