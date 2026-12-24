/*
 * Contrato de `src/domain/rejection.ts` (API-D-16, API-D-22).
 *
 *   Rejection =
 *     | { code: 'IN_THE_PAST' }
 *     | { code: 'TOO_SOON'; minNoticeMinutes: number }
 *     | { code: 'BEYOND_HORIZON'; lastDate: LocalDate }   // último dia marcável
 *     | { code: 'CLINIC_BLOCKED'; block: Block }
 *     | { code: 'PROFESSIONAL_BLOCKED'; block: Block }
 *     | { code: 'OUTSIDE_WORKING_HOURS' }
 *     | { code: 'SLOT_TAKEN' }
 *   RejectionCode = Rejection['code']
 *
 *   rejectionMessage(rejection: Rejection): string
 *     O único lugar que monta o texto em português. O bloqueio sem `start` é
 *     "Data indisponível", com `start` é "Horário indisponível"; `reason` entra
 *     sem mudança. A data sai como dd/mm/aaaa sem depender do TZ do processo.
 *
 *   O código HTTP não é do domínio (fica no adapter, B4).
 *
 * `checkAvailability` (availability.test.ts) devolve a lista completa na ordem
 * da tabela da API-D-16; a resposta do POST usa só o primeiro item.
 */
import { describe, expect, it } from 'bun:test'

import {
  checkAvailability,
  type AvailabilityContext,
} from '../../src/domain/availability'
import type { Block } from '../../src/domain/entities'
import { rejectionMessage, type Rejection } from '../../src/domain/rejection'
import { NOW, ana, at, booked, testClinic } from '../support/fixtures'

function context(
  overrides: Partial<AvailabilityContext> = {},
): AvailabilityContext {
  return {
    clinic: testClinic(),
    professional: ana(),
    appointments: [],
    now: new Date(NOW),
    ...overrides,
  }
}

function codes(
  date: string,
  time: string,
  ctx: AvailabilityContext = context(),
): string[] {
  return checkAvailability(at(date, time, 30), ctx).map((found) => found.code)
}

/** Texto do primeiro motivo, o que a resposta do POST mostra. */
function firstMessage(
  date: string,
  time: string,
  ctx: AvailabilityContext = context(),
): string {
  return rejectionMessage(checkAvailability(at(date, time, 30), ctx)[0])
}

const WHOLE_DAY: Block = {
  from: '2027-03-09',
  to: '2027-03-09',
  reason: 'Carnaval',
}
const STRETCH: Block = { ...WHOLE_DAY, start: '14:00', end: '16:00' }

describe('texto exato de cada motivo', () => {
  it.each<[string, Rejection, string]>([
    ['passado', { code: 'IN_THE_PAST' }, 'Horário já passou.'],
    [
      'antecedência',
      { code: 'TOO_SOON', minNoticeMinutes: 120 },
      'Antecedência mínima de 120 minutos não respeitada.',
    ],
    [
      'horizonte, com dia e mês de dois dígitos',
      { code: 'BEYOND_HORIZON', lastDate: '2027-05-01' },
      'Fora do horizonte de agendamento: só é possível marcar até 01/05/2027.',
    ],
    [
      'clínica, dia inteiro',
      { code: 'CLINIC_BLOCKED', block: WHOLE_DAY },
      'Data indisponível: Carnaval.',
    ],
    [
      'clínica, trecho',
      { code: 'CLINIC_BLOCKED', block: STRETCH },
      'Horário indisponível: Carnaval.',
    ],
    [
      'profissional, dia inteiro',
      { code: 'PROFESSIONAL_BLOCKED', block: WHOLE_DAY },
      'Data indisponível: Carnaval.',
    ],
    [
      'profissional, trecho',
      { code: 'PROFESSIONAL_BLOCKED', block: STRETCH },
      'Horário indisponível: Carnaval.',
    ],
    [
      'motivo do bloqueio sem mudança',
      {
        code: 'CLINIC_BLOCKED',
        block: { ...WHOLE_DAY, reason: 'Dedetização da ALA b' },
      },
      'Data indisponível: Dedetização da ALA b.',
    ],
    [
      'fora do expediente',
      { code: 'OUTSIDE_WORKING_HOURS' },
      'Fora do horário de atendimento.',
    ],
    ['ocupado', { code: 'SLOT_TAKEN' }, 'Horário já ocupado.'],
  ])('%s', (_case, rejection, message) => {
    expect(rejectionMessage(rejection)).toBe(message)
  })
})

describe('dados que acompanham cada motivo', () => {
  it('antecedência leva os minutos da clínica', () => {
    const clinic = { ...testClinic(), minNoticeMinutes: 90 }

    expect(
      checkAvailability(at('2027-03-01', '08:00', 30), context({ clinic })),
    ).toEqual([{ code: 'TOO_SOON', minNoticeMinutes: 90 }])
  })

  it('horizonte leva o último dia no calendário da clínica', () => {
    const ctx = context({ now: new Date('2027-03-01T23:30:00-03:00') })

    expect(checkAvailability(at('2027-05-03', '08:00', 30), ctx)).toEqual([
      { code: 'BEYOND_HORIZON', lastDate: '2027-04-30' },
    ])
  })

  it('bloqueios levam o próprio bloqueio de cada origem', () => {
    const block: Block = {
      from: '2027-03-09',
      to: '2027-03-09',
      reason: 'Curso',
    }
    const ctx = context({ professional: ana(block) })

    expect(checkAvailability(at('2027-03-09', '09:00', 30), ctx)).toEqual([
      {
        code: 'CLINIC_BLOCKED',
        block: { from: '2027-03-08', to: '2027-03-09', reason: 'Recesso' },
      },
      { code: 'PROFESSIONAL_BLOCKED', block },
    ])
  })
})

describe('todos os motivos, na ordem da API-D-16', () => {
  // Terça, 09/03, 19:00: Recesso, curso da Ana, fora do expediente e ocupado.
  const course: Block = {
    from: '2027-03-09',
    to: '2027-03-09',
    reason: 'Curso',
  }
  const busy = {
    professional: ana(course),
    appointments: [booked(ana(), '2027-03-09', '19:00')],
  }
  const tail = [
    'CLINIC_BLOCKED',
    'PROFESSIONAL_BLOCKED',
    'OUTSIDE_WORKING_HOURS',
    'SLOT_TAKEN',
  ]

  it.each([
    ['passado', '2027-03-10T07:00:00-03:00', 'IN_THE_PAST'],
    ['em cima da hora', '2027-03-09T18:00:00-03:00', 'TOO_SOON'],
    ['além do horizonte', '2027-01-01T07:00:00-03:00', 'BEYOND_HORIZON'],
  ])('%s vem antes dos demais', (_case, now, first) => {
    const ctx = context({ ...busy, now: new Date(now) })

    expect(codes('2027-03-09', '19:00', ctx)).toEqual([first, ...tail])
  })

  it('Recesso fora do expediente responde CLINIC_BLOCKED primeiro', () => {
    expect(codes('2027-03-09', '07:00')).toEqual([
      'CLINIC_BLOCKED',
      'OUTSIDE_WORKING_HOURS',
    ])
    expect(firstMessage('2027-03-09', '07:00')).toBe(
      'Data indisponível: Recesso.',
    )
  })

  it('em cima da hora e ocupado responde TOO_SOON primeiro', () => {
    const ctx = context({
      appointments: [booked(ana(), '2027-03-01', '08:00')],
    })

    expect(codes('2027-03-01', '08:00', ctx)).toEqual([
      'TOO_SOON',
      'SLOT_TAKEN',
    ])
  })

  it('bloqueio da clínica vem antes do Congresso da Ana', () => {
    const clinic = testClinic({
      from: '2027-03-11',
      to: '2027-03-11',
      reason: 'Feriado',
    })

    expect(codes('2027-03-11', '09:00', context({ clinic }))).toEqual([
      'CLINIC_BLOCKED',
      'PROFESSIONAL_BLOCKED',
    ])
  })

  it('duas consultas sobrepostas ao pedido dão um só SLOT_TAKEN', () => {
    const ctx = context({
      appointments: [
        booked(ana(), '2027-03-02', '09:00', 15),
        booked(ana(), '2027-03-02', '09:15', 15),
      ],
    })

    expect(codes('2027-03-02', '09:00', ctx)).toEqual(['SLOT_TAKEN'])
  })
})

describe('desempate entre dois bloqueios do mesmo tipo', () => {
  const date = '2027-03-12'
  const day = { from: date, to: date }
  const later = { ...day, start: '10:15', end: '11:00', reason: 'Depois' }
  const earlier = { ...day, start: '10:00', end: '10:30', reason: 'Antes' }
  const wholeDay = { ...day, reason: 'Dia todo' }
  const fromMidnight = {
    ...day,
    start: '00:00',
    end: '23:00',
    reason: 'Desde a meia-noite',
  }

  it.each<[string, Block[], string]>([
    [
      'vale o que começa antes, mesmo listado depois',
      [later, earlier],
      'Horário indisponível: Antes.',
    ],
    [
      'no empate vale o de dia inteiro',
      [fromMidnight, wholeDay],
      'Data indisponível: Dia todo.',
    ],
  ])('clínica: %s', (_case, blocks, message) => {
    const clinic = testClinic(...blocks)

    expect(firstMessage(date, '10:00', context({ clinic }))).toBe(message)
  })

  it('profissional: vale o que começa antes', () => {
    const ctx = context({ professional: ana(later, earlier) })

    expect(firstMessage(date, '10:00', ctx)).toBe(
      'Horário indisponível: Antes.',
    )
  })
})
