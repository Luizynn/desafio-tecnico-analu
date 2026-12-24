/*
 * Contrato de `src/domain/slot-grid.ts` (API-D-07, API-D-18).
 *
 *   SlotGridInput = { date: LocalDate; workingHours: WorkingHours;
 *                     durationMinutes: number; timeZone: string }
 *
 *   slotGrid(input: SlotGridInput): Interval[]
 *     Candidatos do dia, em ordem crescente, como instantes [start, end).
 *     Em cada intervalo de trabalho, os inícios partem do início do intervalo e
 *     andam de `durationMinutes` em `durationMinutes` no relógio de parede.
 *     end = start + durationMinutes em minutos reais. Só entra o que cabe
 *     inteiro no intervalo. Dia sem atendimento: [].
 *     Só gera candidatos: não recebe bloqueios, `now`, horizonte nem consultas.
 *     Início em hora que não existe não é oferecido; hora repetida aparece uma
 *     vez, na primeira ocorrência (API-D-18, item 1). Início e fim de intervalo
 *     seguem o item 2 (ver working-hours.test.ts).
 */
import { describe, expect, it } from 'bun:test'

import { formatInstant, toWallClock } from '../../src/domain/clinic-time'
import type { Professional, WorkingHours } from '../../src/domain/entities'
import { slotGrid } from '../../src/domain/slot-grid'
import { TIME_ZONE, ana, bruno } from '../support/fixtures'

function grid(professional: Professional, date: string) {
  return slotGrid({
    date,
    workingHours: professional.workingHours,
    durationMinutes: professional.durationMinutes,
    timeZone: TIME_ZONE,
  })
}

function starts(professional: Professional, date: string): string[] {
  return grid(professional, date).map(
    (slot) => toWallClock(slot.start, TIME_ZONE).time,
  )
}

// prettier-ignore
const ANA_DAY = [
  '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30',
]
// prettier-ignore
const BRUNO_DAY = [
  '09:00', '09:45', '10:30', '11:15', '12:00', '12:45', '13:30', '14:15',
]

describe('grade de horários candidatos', () => {
  it('grade de 30 minutos tem 16 horários, nenhum no almoço', () => {
    expect(starts(ana(), '2027-03-02')).toEqual(ANA_DAY)
  })

  it('cada candidato é o intervalo em instantes, com a duração do profissional', () => {
    const [first] = grid(ana(), '2027-03-02')

    expect(first).toEqual({
      start: new Date('2027-03-02T08:00:00-03:00'),
      end: new Date('2027-03-02T08:30:00-03:00'),
    })
  })

  it('grade de 45 minutos termina no último horário que cabe inteiro', () => {
    expect(starts(bruno(), '2027-03-02')).toEqual(BRUNO_DAY)
  })

  it('grade de 45 minutos é ancorada no início de cada intervalo', () => {
    const professional = { ...ana(), durationMinutes: 45 }

    // prettier-ignore
    expect(starts(professional, '2027-03-02')).toEqual([
      '08:00', '08:45', '09:30', '10:15', '11:00',
      '14:00', '14:45', '15:30', '16:15', '17:00',
    ])
  })

  it('âncora quebrada vale para o intervalo que começa nela', () => {
    const professional: Professional = {
      ...ana(),
      workingHours: { tuesday: [{ start: '08:10', end: '09:30' }] },
    }

    expect(starts(professional, '2027-03-02')).toEqual(['08:10', '08:40'])
  })

  it('intervalo menor que a consulta não gera horário', () => {
    const professional: Professional = {
      ...bruno(),
      workingHours: { tuesday: [{ start: '09:00', end: '09:30' }] },
    }

    expect(grid(professional, '2027-03-02')).toEqual([])
  })

  it('os candidatos saem em ordem mesmo com o expediente fora de ordem', () => {
    const professional: Professional = {
      ...ana(),
      workingHours: {
        tuesday: [
          { start: '14:00', end: '14:30' },
          { start: '08:00', end: '08:30' },
        ],
      },
    }

    expect(starts(professional, '2027-03-02')).toEqual(['08:00', '14:00'])
  })

  it.each([
    ['Ana no sábado', ana, '2027-03-06'],
    ['Ana no domingo', ana, '2027-03-07'],
    ['Bruno na segunda', bruno, '2027-03-01'],
  ])('dia sem atendimento vem vazio: %s', (_case, who, date) => {
    expect(grid(who(), date)).toEqual([])
  })

  it('Bruno tem 8 horários no sábado', () => {
    expect(starts(bruno(), '2027-03-06')).toEqual(BRUNO_DAY)
  })

  it('não recebe bloqueios: dia de Recesso continua com a grade completa', () => {
    expect(starts(ana(), '2027-03-08')).toEqual(ANA_DAY)
  })
})

describe('grade na mudança de horário de verão (America/New_York)', () => {
  const NEW_YORK = 'America/New_York'
  const sunday = (start: string, end: string, date: string) => {
    const workingHours: WorkingHours = { sunday: [{ start, end }] }
    return slotGrid({
      date,
      workingHours,
      durationMinutes: 30,
      timeZone: NEW_YORK,
    }).map((slot) => [
      formatInstant(slot.start, NEW_YORK),
      formatInstant(slot.end, NEW_YORK),
    ])
  }

  it('não oferece início em hora que não existe', () => {
    expect(sunday('01:00', '04:00', '2027-03-14')).toEqual([
      ['2027-03-14T01:00:00-05:00', '2027-03-14T01:30:00-05:00'],
      ['2027-03-14T01:30:00-05:00', '2027-03-14T03:00:00-04:00'],
      ['2027-03-14T03:00:00-04:00', '2027-03-14T03:30:00-04:00'],
      ['2027-03-14T03:30:00-04:00', '2027-03-14T04:00:00-04:00'],
    ])
  })

  it('oferece a hora repetida uma vez, na primeira ocorrência', () => {
    expect(
      sunday('00:00', '02:00', '2027-11-07').map(([start]) => start),
    ).toEqual([
      '2027-11-07T00:00:00-04:00',
      '2027-11-07T00:30:00-04:00',
      '2027-11-07T01:00:00-04:00',
      '2027-11-07T01:30:00-04:00',
    ])
  })
})
