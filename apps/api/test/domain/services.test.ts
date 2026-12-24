/**
 * Serviços com durações diferentes no domínio (B5-T3). API-CA-45; API-D-07
 * (item 5), API-D-11 e API-D-21.
 *
 * CONTRATO (para a B5-T4)
 *
 * src/domain/entities.ts
 *   Service { id, name, durationMinutes }
 *
 * src/domain/slot-grid.ts
 *   slotGrid({ date, workingHours, durationMinutes, stepMinutes?, timeZone })
 *   - `stepMinutes` é o passo da grade; ausente, vale `durationMinutes`.
 *   - `durationMinutes` é o tamanho do slot: fim = início + duração, e a
 *     consulta inteira precisa caber no intervalo de trabalho.
 *
 * src/domain/availability.ts
 *   AvailabilityContext ganha `serviceDurationMinutes?: number`.
 *   - `listAvailability` usa o passo de `professional.durationMinutes` e o
 *     tamanho de `serviceDurationMinutes ?? professional.durationMinutes`.
 *   - `checkAvailability` continua conferindo o intervalo que recebe: quem
 *     chama monta o fim com a duração do serviço.
 */
import { describe, expect, it } from 'bun:test'
import {
  checkAvailability,
  listAvailability,
  type BookedAppointment,
} from '../../src/domain/availability'
import { toWallClock } from '../../src/domain/clinic-time'
import type { Interval } from '../../src/domain/interval'
import { slotGrid } from '../../src/domain/slot-grid'
import { ANA_FULL_DAY } from '../support/application'
import {
  NOW,
  TIME_ZONE,
  ana,
  at,
  booked,
  bruno,
  testClinic,
} from '../support/fixtures'

const TUESDAY = '2027-03-02'

/** 08:00 a 11:00 e 14:00 a 17:00, de 30 em 30. */
const PROCEDURE_DAY = ANA_FULL_DAY.filter(
  (time) => time !== '11:30' && time !== '17:30',
)

const startsOf = (slots: readonly Interval[]) =>
  slots.map((slot) => toWallClock(slot.start, TIME_ZONE).time)

const minutesOf = (slots: readonly Interval[]) => [
  ...new Set(
    slots.map((slot) => (slot.end.getTime() - slot.start.getTime()) / 60_000),
  ),
]

describe('grade com passo do profissional e tamanho do serviço', () => {
  const grid = (durationMinutes: number, stepMinutes?: number) =>
    slotGrid({
      date: TUESDAY,
      workingHours: ana().workingHours,
      durationMinutes,
      stepMinutes,
      timeZone: TIME_ZONE,
    })

  it('com 60 minutos e passo 30, só lista onde a hora inteira cabe', () => {
    const slots = grid(60, 30)

    expect(startsOf(slots)).toEqual(PROCEDURE_DAY)
    expect(minutesOf(slots)).toEqual([60])
  })

  it('com 15 minutos e passo 30, mantém os inícios de 30 em 30', () => {
    const slots = grid(15, 30)

    expect(startsOf(slots)).toEqual(ANA_FULL_DAY)
    expect(minutesOf(slots)).toEqual([15])
  })

  it('sem passo informado, anda de duração em duração', () => {
    expect(startsOf(grid(30))).toEqual(ANA_FULL_DAY)
  })
})

describe('disponibilidade com a duração do serviço', () => {
  function day(
    serviceDurationMinutes: number | undefined,
    {
      date = TUESDAY,
      professional = ana(),
      appointments = [] as BookedAppointment[],
    } = {},
  ) {
    const [result] = listAvailability(
      { from: date, to: date },
      {
        clinic: testClinic(),
        professional,
        appointments,
        now: new Date(NOW),
        serviceDurationMinutes,
      },
    )
    return result!.slots
  }

  it('o Procedimento tem 14 slots de 60 minutos, sem 11:30 nem 17:30', () => {
    const slots = day(60)

    expect(startsOf(slots)).toEqual(PROCEDURE_DAY)
    expect(minutesOf(slots)).toEqual([60])
  })

  it('o Retorno tem os 16 inícios da consulta padrão, com 15 minutos', () => {
    const slots = day(15)

    expect(startsOf(slots)).toEqual(ANA_FULL_DAY)
    expect(minutesOf(slots)).toEqual([15])
  })

  it('o passo de quem atende de 45 em 45 não muda com o serviço', () => {
    expect(startsOf(day(60, { professional: bruno() }))).toEqual([
      '09:00',
      '09:45',
      '10:30',
      '11:15',
      '12:00',
      '12:45',
      '13:30',
    ])
  })

  it('sem serviço, vale a duração padrão do profissional', () => {
    const slots = day(undefined)

    expect(startsOf(slots)).toEqual(ANA_FULL_DAY)
    expect(minutesOf(slots)).toEqual([30])
  })

  it('uma consulta às 09:30 tira do Procedimento os inícios 09:00 e 09:30', () => {
    const slots = day(60, {
      appointments: [booked(ana(), TUESDAY, '09:30')],
    })

    expect(startsOf(slots)).toEqual(
      PROCEDURE_DAY.filter((time) => !['09:00', '09:30'].includes(time)),
    )
  })

  it('o Retorno cabe antes de uma consulta que começa às 09:15', () => {
    const slots = day(15, {
      appointments: [booked(ana(), TUESDAY, '09:15', 15)],
    })

    expect(startsOf(slots)).toEqual(ANA_FULL_DAY)
  })

  it('um Procedimento marcado às 09:00 tira 09:00 e 09:30 da consulta padrão', () => {
    const slots = day(undefined, {
      appointments: [booked(ana(), TUESDAY, '09:00', 60)],
    })

    expect(startsOf(slots)).toEqual(
      ANA_FULL_DAY.filter((time) => !['09:00', '09:30'].includes(time)),
    )
  })

  it('um bloqueio de trecho corta o Procedimento que o invadiria', () => {
    // Reunião da clínica: 2027-03-10, das 14:00 às 16:00.
    const afternoon = startsOf(day(60, { date: '2027-03-10' })).filter(
      (time) => time >= '12:00',
    )

    expect(afternoon).toEqual(['16:00', '16:30', '17:00'])
  })

  it.each([
    ['o Retorno às 11:45 é livre', '11:45', 15, []],
    [
      'o Procedimento às 11:30 passa do expediente',
      '11:30',
      60,
      [{ code: 'OUTSIDE_WORKING_HOURS' }],
    ],
  ])('%s', (_case, time, minutes, expected) => {
    expect(
      checkAvailability(at(TUESDAY, time, minutes), {
        clinic: testClinic(),
        professional: ana(),
        appointments: [],
        now: new Date(NOW),
        serviceDurationMinutes: minutes,
      }),
    ).toEqual(expected as ReturnType<typeof checkAvailability>)
  })
})
