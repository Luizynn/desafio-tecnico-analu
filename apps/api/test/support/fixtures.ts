// Dados fictícios dos critérios de aceite ("Valores fixos" da história 01 do
// backend). Cada função devolve um objeto novo, para um teste não afetar outro.

import type { BookedAppointment } from '../../src/domain/availability'
import type { Block, Clinic, Professional } from '../../src/domain/entities'
import type { Interval } from '../../src/domain/interval'

export const TIME_ZONE = 'America/Sao_Paulo'

/** `agora` dos critérios: segunda, 2027-03-01 07:00 em São Paulo. */
export const NOW = '2027-03-01T07:00:00-03:00'

export function testClinic(...extraBlocks: Block[]): Clinic {
  return {
    id: 'aaaaaaaa-0000-4000-8000-000000000001',
    name: 'Clínica de teste',
    timeZone: TIME_ZONE,
    minNoticeMinutes: 120,
    horizonDays: 60,
    blocks: [
      { from: '2027-03-08', to: '2027-03-09', reason: 'Recesso' },
      {
        from: '2027-03-10',
        to: '2027-03-10',
        start: '14:00',
        end: '16:00',
        reason: 'Reunião',
      },
      ...extraBlocks,
    ],
  }
}

/** Segunda a sexta, com almoço, consulta de 30 minutos. */
export function ana(
  ...extraBlocks: Block[]
): Professional & { specialty: string } {
  const day = () => [
    { start: '08:00', end: '12:00' },
    { start: '14:00', end: '18:00' },
  ]
  return {
    id: 'aaaaaaaa-0000-4000-8000-000000000002',
    name: 'Ana (teste)',
    specialty: 'Clínica geral (teste)',
    durationMinutes: 30,
    workingHours: {
      monday: day(),
      tuesday: day(),
      wednesday: day(),
      thursday: day(),
      friday: day(),
    },
    blocks: [
      { from: '2027-03-11', to: '2027-03-11', reason: 'Congresso' },
      ...extraBlocks,
    ],
  }
}

/** Terça a sábado, sem intervalo, consulta de 45 minutos, sem bloqueios. */
export function bruno(): Professional & { specialty: string } {
  const day = () => [{ start: '09:00', end: '15:00' }]
  return {
    id: 'aaaaaaaa-0000-4000-8000-000000000003',
    name: 'Bruno (teste)',
    specialty: 'Dermatologia (teste)',
    durationMinutes: 45,
    workingHours: {
      tuesday: day(),
      wednesday: day(),
      thursday: day(),
      friday: day(),
      saturday: day(),
    },
    blocks: [],
  }
}

/** Serviços da API-CA-45, todos da clínica de teste. */
export const CONSULTA = {
  id: 'aaaaaaaa-0000-4000-8000-000000000011',
  clinicId: 'aaaaaaaa-0000-4000-8000-000000000001',
  name: 'Consulta',
  durationMinutes: 30,
}
export const RETORNO = {
  id: 'aaaaaaaa-0000-4000-8000-000000000012',
  clinicId: 'aaaaaaaa-0000-4000-8000-000000000001',
  name: 'Retorno',
  durationMinutes: 15,
}
export const PROCEDIMENTO = {
  id: 'aaaaaaaa-0000-4000-8000-000000000013',
  clinicId: 'aaaaaaaa-0000-4000-8000-000000000001',
  name: 'Procedimento',
  durationMinutes: 60,
}

/** Outra clínica e um serviço dela, que aqui conta como inexistente. */
export function otherClinic(): Clinic {
  return {
    ...testClinic(),
    id: 'cccccccc-0000-4000-8000-000000000001',
    name: 'Outra clínica de teste',
    blocks: [],
  }
}
export const OTHER_CLINIC_SERVICE = {
  id: 'cccccccc-0000-4000-8000-000000000011',
  clinicId: 'cccccccc-0000-4000-8000-000000000001',
  name: 'Serviço de outra clínica',
  durationMinutes: 20,
}

/** Consulta de `minutes` minutos no relógio de São Paulo (-03:00). */
export function at(date: string, time: string, minutes: number): Interval {
  const start = new Date(`${date}T${time}:00-03:00`)
  return { start, end: new Date(start.getTime() + minutes * 60_000) }
}

/** Consulta já gravada de `professional`, no relógio de São Paulo. */
export function booked(
  professional: Professional,
  date: string,
  time: string,
  minutes = professional.durationMinutes,
  status: BookedAppointment['status'] = 'scheduled',
): BookedAppointment {
  return {
    ...at(date, time, minutes),
    professionalId: professional.id,
    status,
  }
}

export const MANAUS = 'America/Manaus'
export const NEW_YORK = 'America/New_York'

/** Clínica de outro fuso (API-CA-47 a 49), sem bloqueios. */
export function clinicIn(timeZone: string): Clinic {
  return {
    ...testClinic(),
    id: 'dddddddd-0000-4000-8000-000000000001',
    name: 'Clínica de outro fuso (teste)',
    timeZone,
    blocks: [],
  }
}

/** Atende só no domingo, de madrugada, com consulta de 30 minutos. */
export function sundayProfessional(start: string, end: string): Professional {
  return {
    id: 'dddddddd-0000-4000-8000-000000000002',
    name: 'Plantonista (teste)',
    durationMinutes: 30,
    workingHours: { sunday: [{ start, end }] },
    blocks: [],
  }
}
