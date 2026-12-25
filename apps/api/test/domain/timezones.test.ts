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
import { formatInstant } from '../../src/domain/clinic-time'
import type { Professional } from '../../src/domain/entities'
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
