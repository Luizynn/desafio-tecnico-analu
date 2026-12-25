// Conferência de horário livre comum à marcação (API-D-11, API-D-16) e à
// remarcação (API-D-27): as duas gravam um intervalo novo e precisam passar
// pelas mesmas regras, senão remarcar seria um jeito de furar a antecedência
// ou o expediente.

import { checkAvailability } from '../domain/availability'
import type { Interval } from '../domain/interval'
import {
  rejectionMessage,
  type Rejection,
  type RejectionCode,
} from '../domain/rejection'
import type { Repositories } from './ports/repositories'
import type { ProfessionalSchedule } from './professional-schedule'

const MINUTE_MS = 60_000

/**
 * O intervalo da consulta: o fim sai da duração (API-D-21, item 5). Cópias,
 * para o chamador não mudar o intervalo depois de conferido.
 */
export function appointmentInterval(
  start: Date,
  durationMinutes: number,
): Interval {
  return {
    start: new Date(start.getTime()),
    end: new Date(start.getTime() + durationMinutes * MINUTE_MS),
  }
}

/**
 * Todos os motivos de recusa do intervalo, na ordem da API-D-16; lista vazia
 * é livre. `ignoredAppointmentId` é a consulta que está sendo remarcada, que
 * não conta como conflito com ela mesma.
 */
export async function checkRequestedInterval(
  repositories: Repositories,
  { professional, clinic }: ProfessionalSchedule,
  interval: Interval,
  options: {
    now: Date
    durationMinutes: number
    ignoredAppointmentId?: string
  },
): Promise<Rejection[]> {
  // Basta o que se sobrepõe ao intervalo pedido: só isso pode dar SLOT_TAKEN.
  const found = await repositories.appointments.listByProfessional(
    professional.id,
    interval,
  )
  const appointments = found.filter(
    ({ id }) => id !== options.ignoredAppointmentId,
  )
  return checkAvailability(interval, {
    clinic,
    professional,
    appointments,
    now: options.now,
    serviceDurationMinutes: options.durationMinutes,
  })
}

/** A recusa como sai no resultado dos casos de uso, com o texto do domínio. */
export function rejectionError(rejection: Rejection): {
  code: RejectionCode
  message: string
} {
  return { code: rejection.code, message: rejectionMessage(rejection) }
}

/**
 * Outra gravação entrou entre a conferência e esta, e a constraint do banco
 * recusou (API-D-04): o resultado é o mesmo de um horário ocupado.
 */
export function slotTakenError(): { code: 'SLOT_TAKEN'; message: string } {
  return {
    code: 'SLOT_TAKEN',
    message: rejectionMessage({ code: 'SLOT_TAKEN' }),
  }
}
