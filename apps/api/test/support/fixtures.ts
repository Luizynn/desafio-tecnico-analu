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
export function ana(...extraBlocks: Block[]): Professional {
  const day = () => [
    { start: '08:00', end: '12:00' },
    { start: '14:00', end: '18:00' },
  ]
  return {
    id: 'aaaaaaaa-0000-4000-8000-000000000002',
    name: 'Ana (teste)',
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
export function bruno(): Professional {
  const day = () => [{ start: '09:00', end: '15:00' }]
  return {
    id: 'aaaaaaaa-0000-4000-8000-000000000003',
    name: 'Bruno (teste)',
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
