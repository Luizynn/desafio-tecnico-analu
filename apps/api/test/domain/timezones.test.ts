/**
 * Outros fusos e horário de verão no domínio (B6-T1). API-CA-47, 48 e 49;
 * API-D-03 e API-D-18.
 *
 * Os esperados são textos com offset, escritos por `formatInstant` no fuso da
 * clínica: conferem a hora de parede e o instante de uma vez. O resultado não
 * pode mudar com o `TZ` do processo.
 */
import { describe, expect, it } from 'bun:test'

import {
  checkAvailability,
  listAvailability,
  type AvailabilityContext,
} from '../../src/domain/availability'
import { findBlocks } from '../../src/domain/blocks'
import { formatInstant } from '../../src/domain/clinic-time'
import type { Block, Professional } from '../../src/domain/entities'
import type { Interval } from '../../src/domain/interval'
import { slotGrid } from '../../src/domain/slot-grid'
import {
  MANAUS,
  NEW_YORK,
  ana,
  clinicIn,
  sundayProfessional,
} from '../support/fixtures'

const MANAUS_NOW = '2027-03-01T07:00:00-04:00'
const SPRING_NOW = '2027-03-10T09:00:00-05:00'
const SPRING_SUNDAY = '2027-03-14'
const FALL_NOW = '2027-11-01T09:00:00-04:00'
const FALL_SUNDAY = '2027-11-07'

function context(
  timeZone: string,
  professional: Professional,
  now: string,
): AvailabilityContext {
  return {
    clinic: clinicIn(timeZone),
    professional,
    appointments: [],
    now: new Date(now),
  }
}

const springContext = () =>
  context(NEW_YORK, sundayProfessional('01:00', '04:00'), SPRING_NOW)

const fallContext = () =>
  context(NEW_YORK, sundayProfessional('00:00', '03:00'), FALL_NOW)

function formatted(slots: readonly Interval[], timeZone: string) {
  return slots.map((slot) => ({
    start: formatInstant(slot.start, timeZone),
    end: formatInstant(slot.end, timeZone),
  }))
}

function listed(date: string, availability: AvailabilityContext) {
  const [day] = listAvailability({ from: date, to: date }, availability)
  return formatted(day.slots, availability.clinic.timeZone)
}

function grid(date: string, start: string, end: string) {
  return formatted(
    slotGrid({
      date,
      workingHours: sundayProfessional(start, end).workingHours,
      durationMinutes: 30,
      timeZone: NEW_YORK,
    }),
    NEW_YORK,
  )
}

/** Consulta de 30 minutos que começa no instante dado. */
function halfHour(start: string): Interval {
  const instant = new Date(start)
  return { start: instant, end: new Date(instant.getTime() + 30 * 60_000) }
}

const slot = (start: string, end: string) => ({ start, end })

const SPRING_SLOTS = [
  slot('2027-03-14T01:00:00-05:00', '2027-03-14T01:30:00-05:00'),
  slot('2027-03-14T01:30:00-05:00', '2027-03-14T03:00:00-04:00'),
  slot('2027-03-14T03:00:00-04:00', '2027-03-14T03:30:00-04:00'),
  slot('2027-03-14T03:30:00-04:00', '2027-03-14T04:00:00-04:00'),
]

const FALL_SLOTS = [
  slot('2027-11-07T00:00:00-04:00', '2027-11-07T00:30:00-04:00'),
  slot('2027-11-07T00:30:00-04:00', '2027-11-07T01:00:00-04:00'),
  slot('2027-11-07T01:00:00-04:00', '2027-11-07T01:30:00-04:00'),
  slot('2027-11-07T01:30:00-04:00', '2027-11-07T01:00:00-05:00'),
  slot('2027-11-07T02:00:00-05:00', '2027-11-07T02:30:00-05:00'),
  slot('2027-11-07T02:30:00-05:00', '2027-11-07T03:00:00-05:00'),
]

describe('clínica em America/Manaus (API-CA-47)', () => {
  const manaus = () => context(MANAUS, ana(), MANAUS_NOW)

  it('o primeiro horário do dia seguinte é 08:00 com offset -04:00', () => {
    const [first] = listed('2027-03-02', manaus())

    expect(first).toEqual(
      slot('2027-03-02T08:00:00-04:00', '2027-03-02T08:30:00-04:00'),
    )
  })

  it('no próprio dia, a antecedência deixa 09:00 como primeiro horário', () => {
    const [first] = listed('2027-03-01', manaus())

    expect(first.start).toBe('2027-03-01T09:00:00-04:00')
  })

  it('12:00Z é a consulta livre das 08:00 de Manaus', () => {
    expect(
      checkAvailability(halfHour('2027-03-02T12:00:00Z'), manaus()),
    ).toEqual([])
  })

  it('11:30Z, 07:30 em Manaus, fica fora do expediente', () => {
    expect(
      checkAvailability(halfHour('2027-03-02T11:30:00Z'), manaus()),
    ).toEqual([{ code: 'OUTSIDE_WORKING_HOURS' }])
  })
})

describe('dia em que o relógio pula em America/New_York (API-CA-48)', () => {
  it('a disponibilidade traz exatamente 01:00, 01:30, 03:00 e 03:30', () => {
    expect(listed(SPRING_SUNDAY, springContext())).toEqual(SPRING_SLOTS)
  })

  it('a grade não oferece 02:00 nem 02:30', () => {
    expect(grid(SPRING_SUNDAY, '01:00', '04:00')).toEqual(SPRING_SLOTS)
  })

  it('a consulta de 01:30 que termina 03:00 está livre', () => {
    expect(
      checkAvailability(halfHour('2027-03-14T01:30:00-05:00'), springContext()),
    ).toEqual([])
  })

  it('expediente que começa na hora inexistente começa às 03:00', () => {
    expect(grid(SPRING_SUNDAY, '02:00', '04:00')).toEqual(SPRING_SLOTS.slice(2))
  })

  it('expediente que termina na hora inexistente vai até 03:00', () => {
    expect(grid(SPRING_SUNDAY, '01:00', '02:30')).toEqual(
      SPRING_SLOTS.slice(0, 2),
    )
  })
})

describe('dia em que o relógio volta em America/New_York (API-CA-49)', () => {
  it('a disponibilidade traz a hora repetida uma vez só, na primeira', () => {
    expect(listed(FALL_SUNDAY, fallContext())).toEqual(FALL_SLOTS)
  })

  it('a segunda 01:30 está livre, mesmo fora da grade', () => {
    expect(
      checkAvailability(halfHour('2027-11-07T01:30:00-05:00'), fallContext()),
    ).toEqual([])
  })

  it('a segunda 01:30 continua livre com a primeira ocupada', () => {
    const availability = fallContext()

    expect(
      checkAvailability(halfHour('2027-11-07T01:30:00-05:00'), {
        ...availability,
        appointments: [
          {
            ...halfHour('2027-11-07T01:30:00-04:00'),
            professionalId: availability.professional.id,
            status: 'scheduled',
          },
        ],
      }),
    ).toEqual([])
  })

  it('expediente que termina na hora repetida acaba na primeira ocorrência', () => {
    expect(grid(FALL_SUNDAY, '00:00', '01:30')).toEqual(FALL_SLOTS.slice(0, 3))
  })
})

/**
 * Bloqueio por trecho no dia em que o relógio volta (ponto em aberto 3 das
 * tarefas do motor, aprovado em 2026-12-25; complementa a API-D-18): o bloqueio
 * começa na primeira ocorrência do seu início e termina um minuto depois da
 * última ocorrência do minuto anterior ao fim (API-D-18, item 6). Vale só para
 * o trecho: expediente e grade continuam na primeira.
 *
 * Em New York, 2027-11-07: 01:00 -04:00 é 05:00Z e 01:00 -05:00 é 06:00Z.
 */
const stretch = (date: string, start: string, end: string): Block => ({
  from: date,
  to: date,
  start,
  end,
  reason: 'Manutenção',
})

/** Contexto com o mesmo bloqueio na clínica ou no profissional. */
function blockedContext(
  source: 'clinic' | 'professional',
  block: Block,
  base: AvailabilityContext = fallContext(),
): AvailabilityContext {
  return {
    ...base,
    [source]: { ...base[source], blocks: [block] },
  }
}

function found(start: string, availability: AvailabilityContext) {
  return findBlocks(
    halfHour(start),
    availability.clinic,
    availability.professional,
  )
}

describe.each([
  {
    who: 'da clínica',
    source: 'clinic' as const,
    code: 'CLINIC_BLOCKED' as const,
  },
  {
    who: 'do profissional',
    source: 'professional' as const,
    code: 'PROFESSIONAL_BLOCKED' as const,
  },
])('bloqueio $who na hora repetida', ({ source, code }) => {
  // 01:00 a 01:30 pega os instantes [05:00Z, 06:30Z).
  const block = stretch(FALL_SUNDAY, '01:00', '01:30')
  const blocked = () => blockedContext(source, block)
  const none = { clinic: null, professional: null }

  it.each([
    ['a primeira 01:00', '2027-11-07T01:00:00-04:00'],
    ['a primeira 01:30, entre as duas', '2027-11-07T01:30:00-04:00'],
    ['a segunda 01:00', '2027-11-07T01:00:00-05:00'],
    ['a segunda 01:15', '2027-11-07T01:15:00-05:00'],
  ])('pega %s', (_name, start) => {
    expect(found(start, blocked())).toEqual({ ...none, [source]: block })
    expect(checkAvailability(halfHour(start), blocked())).toEqual([
      { code, block },
    ])
  })

  it.each([
    ['a segunda 01:30', '2027-11-07T01:30:00-05:00'],
    ['a consulta que termina na primeira 01:00', '2027-11-07T00:30:00-04:00'],
  ])('encostar não conflita: %s fica livre', (_name, start) => {
    expect(found(start, blocked())).toEqual(none)
    expect(checkAvailability(halfHour(start), blocked())).toEqual([])
  })

  it('a listagem do dia perde 01:00 e 01:30, os dois com -04:00', () => {
    expect(listed(FALL_SUNDAY, blocked())).toEqual([
      ...FALL_SLOTS.slice(0, 2),
      ...FALL_SLOTS.slice(4),
    ])
  })
})

describe('pontas do trecho no dia em que o relógio volta', () => {
  // O bloqueio de 00:30 a 01:00 não tem nenhum minuto da hora repetida
  // (01:00 a 01:59): termina na primeira 01:00 e dura [04:30Z, 05:00Z). A
  // última ocorrência só vale para o fim quando o minuto antes dele se repete.
  const untilOne = () =>
    blockedContext('professional', stretch(FALL_SUNDAY, '00:30', '01:00'))

  it('fim às 01:00 não avança para a hora repetida', () => {
    expect(
      found('2027-11-07T00:30:00-04:00', untilOne()).professional,
    ).not.toBeNull()
    expect(
      found('2027-11-07T01:00:00-04:00', untilOne()).professional,
    ).toBeNull()
    expect(
      found('2027-11-07T01:30:00-04:00', untilOne()).professional,
    ).toBeNull()
  })

  it('fim às 01:00 deixa a segunda 01:00 livre', () => {
    expect(
      checkAvailability(halfHour('2027-11-07T01:00:00-05:00'), untilOne()),
    ).toEqual([])
  })

  // Início repetido e fim sem repetição: [05:30Z, 07:00Z).
  const fromHalfPastOne = () =>
    blockedContext('professional', stretch(FALL_SUNDAY, '01:30', '02:00'))

  it('início às 01:30 começa na primeira ocorrência', () => {
    expect(
      found('2027-11-07T01:30:00-04:00', fromHalfPastOne()).professional,
    ).not.toBeNull()
    expect(
      found('2027-11-07T01:00:00-04:00', fromHalfPastOne()).professional,
    ).toBeNull()
  })
})

describe('bloqueio por trecho fora da hora repetida', () => {
  it('em dia comum, começa e termina na hora marcada', () => {
    // 2027-11-14, o domingo seguinte: só existe -05:00.
    const availability = blockedContext(
      'professional',
      stretch('2027-11-14', '01:00', '01:30'),
    )

    expect(listed('2027-11-14', availability).map((s) => s.start)).toEqual([
      '2027-11-14T00:00:00-05:00',
      '2027-11-14T00:30:00-05:00',
      '2027-11-14T01:30:00-05:00',
      '2027-11-14T02:00:00-05:00',
      '2027-11-14T02:30:00-05:00',
    ])
  })

  it('no dia em que o relógio pula, o fim na hora inexistente vai até 03:00', () => {
    const availability = blockedContext(
      'professional',
      stretch(SPRING_SUNDAY, '01:30', '02:30'),
      springContext(),
    )

    expect(listed(SPRING_SUNDAY, availability)).toEqual([
      SPRING_SLOTS[0],
      ...SPRING_SLOTS.slice(2),
    ])
  })

  it('bloqueio de dia inteiro não invade a meia-noite repetida do dia seguinte', () => {
    // Em Havana o relógio volta de 01:00 para 00:00 em 2027-11-07. O dia 06
    // termina na primeira 00:00 do dia 07 (04:00Z), não na segunda.
    const availability = context(
      'America/Havana',
      sundayProfessional('00:00', '03:00'),
      FALL_NOW,
    )
    const wholeDay = {
      from: '2027-11-06',
      to: '2027-11-06',
      reason: 'Recesso',
    }

    expect(
      found(
        '2027-11-07T00:00:00-04:00',
        blockedContext('clinic', wholeDay, availability),
      ).clinic,
    ).toBeNull()
  })
})
