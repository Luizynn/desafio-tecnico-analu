// Apoio dos testes de caso de uso: repositórios em memória com a clínica, a Ana
// e o Bruno das fixtures, e um relógio fixo que conta as leituras.

import { createMemoryRepositories } from '../../src/adapters/outbound/memory'
import type { Clock } from '../../src/application/ports/clock'
import type {
  Appointment,
  Repositories,
} from '../../src/application/ports/repositories'
import type { DayAvailability } from '../../src/domain/availability'
import { toWallClock } from '../../src/domain/clinic-time'
import type { Block, Clinic, Professional } from '../../src/domain/entities'
import {
  CONSULTA,
  NOW,
  OTHER_CLINIC_SERVICE,
  PROCEDIMENTO,
  RETORNO,
  TIME_ZONE,
  ana,
  at,
  bruno,
  otherClinic,
  testClinic,
} from './fixtures'

export const ANA_ID = ana().id
export const BRUNO_ID = bruno().id
export const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999'

export function testRepositories(...anaBlocks: Block[]): Repositories {
  const clinic = testClinic()
  return createMemoryRepositories({
    clinics: [clinic, otherClinic()],
    professionals: [
      { ...ana(...anaBlocks), clinicId: clinic.id },
      { ...bruno(), clinicId: clinic.id },
    ],
    services: [CONSULTA, RETORNO, PROCEDIMENTO, OTHER_CLINIC_SERVICE],
  })
}

/** Uma clínica e um profissional só, para os casos de outros fusos. */
export function repositoriesFor(
  clinic: Clinic,
  professional: Professional,
): Repositories {
  return createMemoryRepositories({
    clinics: [clinic],
    professionals: [{ ...professional, clinicId: clinic.id }],
    services: [],
  })
}

export interface CountingClock extends Clock {
  reads: number
}

export function countingClock(instant: string = NOW): CountingClock {
  return {
    reads: 0,
    now() {
      this.reads += 1
      return new Date(instant)
    },
  }
}

/** Instante do relógio de parede de São Paulo (-03:00). */
export function instant(date: string, time: string): Date {
  return new Date(`${date}T${time}:00-03:00`)
}

/** Grava direto no repositório, sem passar pelas regras de marcação. */
export function storeAppointment(
  repositories: Repositories,
  date: string,
  time: string,
  { professionalId = ANA_ID, minutes = 30, patientName = 'Paula Reis' } = {},
): Promise<Appointment> {
  return repositories.appointments.create({
    professionalId,
    patientName,
    ...at(date, time, minutes),
    durationMinutes: minutes,
    serviceId: null,
    override: null,
  })
}

/** Tudo o que está gravado para o profissional, inclusive canceladas. */
export function storedAppointments(
  repositories: Repositories,
  professionalId = ANA_ID,
): Promise<Appointment[]> {
  return repositories.appointments.listByProfessional(professionalId, {
    start: instant('2026-01-01', '00:00'),
    end: instant('2029-01-01', '00:00'),
  })
}

/** Os inícios 'HH:MM' dos slots de um dia, no relógio da clínica. */
export function slotTimes(day: DayAvailability): string[] {
  return day.slots.map((slot) => toWallClock(slot.start, TIME_ZONE).time)
}

export const ANA_FULL_DAY = [
  '08:00',
  '08:30',
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
  '17:30',
]
