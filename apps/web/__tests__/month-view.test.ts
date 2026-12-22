/**
 * Regras puras da visão do mês (extra, issue #51; história 05, seção 5,
 * CA-247; D-49, D-50, D-52, D-56).
 *
 * Contrato proposto:
 *
 * `lib/week.ts`
 *  - monthWeeks(day: DayKey): DayKey[]
 *      Segundas-feiras das linhas da grade do mês de `day` (4 a 6).
 *
 * `lib/month-view.ts` (novo)
 *  - countByDayForMonth(appointments, day, professionalId): Record<DayKey, number>
 *      Um número para cada dia da grade (inclusive os de outro mês), pela
 *      mesma regra da faixa (D-13).
 *  - monthTotal(appointments, day, professionalId): number
 *      Soma só os dias do mês de `day`.
 *  - dayCountsForMonth(day, weekData, professionalId): Record<DayKey, DayCount>
 *      A contagem de `countByDayForMonth` nas semanas que chegaram; 'loading'
 *      e 'unavailable' nos dias das semanas que carregam ou falharam.
 *  - monthGridTarget(month, focused, event): MonthGridTarget | null
 *      `month` é qualquer dia do mês mostrado; `event` é
 *      { key, ctrlKey, altKey, metaKey }.
 *      { kind: 'focus', day }          seta, Home ou End (na borda, o próprio dia)
 *      { kind: 'month', step, day }    PageUp (-1) e PageDown (1)
 *      null                            tecla que não é da grade (sem preventDefault)
 *
 * `lib/url-state.ts`
 *  - AgendaParams.view?: 'month'       ausente na visão da semana
 *  - changeMonth(params, step: -1 | 1 | 'today', now): AgendaParams
 *
 * `lib/agenda-view.ts`
 *  - formatMonthLabel(day): string
 *  - formatMonthTotal(total): string
 *  - formatEmptyMonth(day, professionalName?): string
 *  - monthAnnouncement(day, total): string
 *  - formatMonthDayName(day, count: DayCount, today): string
 *
 * A URL e os textos estão em month-url.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  countByDayForMonth,
  dayCountsForMonth,
  monthGridTarget,
  monthHolidays,
  monthTotal,
  type MonthWeekData,
} from '@/lib/month-view'
import type { Appointment, Status } from '@/lib/types'
import { monthWeeks, weekDays } from '@/lib/week'

function appointment(
  id: string,
  start: string,
  professionalId = 'prof-1',
  status: Status = 'confirmed',
): Appointment {
  return {
    id,
    patientName: `Paciente ${id}`,
    patientPhone: '(11) 90000-0001',
    professionalId,
    start,
    durationMinutes: 30,
    status,
  }
}

const sp = (local: string) => new Date(`${local}:00-03:00`).toISOString()

describe('linhas da grade (CA-229, CA-247)', () => {
  it.each([
    [
      'dezembro de 2026: 5 linhas, começa e termina fora do mês',
      '2026-12-18',
      ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'],
    ],
    [
      'janeiro de 2027: 5 linhas, começa no ano anterior',
      '2027-01-01',
      ['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'],
    ],
    [
      'fevereiro de 2027: 4 linhas, sem dias de outro mês',
      '2027-02-10',
      ['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22'],
    ],
    [
      'novembro de 2026: 6 linhas',
      '2026-11-30',
      [
        '2026-10-26',
        '2026-11-02',
        '2026-11-09',
        '2026-11-16',
        '2026-11-23',
        '2026-11-30',
      ],
    ],
    [
      'fevereiro bissexto de 2028: termina depois do dia 29',
      '2028-02-29',
      ['2028-01-31', '2028-02-07', '2028-02-14', '2028-02-21', '2028-02-28'],
    ],
  ])('%s', (_name, day, expected) => {
    expect(monthWeeks(day)).toEqual(expected)
  })

  describe('com o processo em outro fuso', () => {
    const original = process.env.TZ
    beforeEach(() => {
      process.env.TZ = 'Asia/Tokyo'
    })
    afterEach(() => {
      if (original === undefined) delete process.env.TZ
      else process.env.TZ = original
    })

    it('as semanas de dezembro são as mesmas', () => {
      expect(monthWeeks('2026-12-01')).toEqual([
        '2026-11-30',
        '2026-12-07',
        '2026-12-14',
        '2026-12-21',
        '2026-12-28',
      ])
    })
  })
})

describe('contagem por dia e total do mês (CA-230, CA-247; D-13)', () => {
  const appointments = [
    appointment('nov', sp('2026-11-30T09:00')),
    appointment('a', sp('2026-12-16T08:30'), 'prof-1'),
    appointment('b', sp('2026-12-16T09:00'), 'prof-2'),
    appointment('cancelada', sp('2026-12-16T10:00'), 'prof-1', 'cancelled'),
    appointment('faltou', sp('2026-12-16T11:00'), 'prof-2', 'no_show'),
    // 23:30 de 31/12 em São Paulo, já 2027 em UTC.
    appointment('virada', '2027-01-01T02:30:00.000Z'),
    appointment('jan', sp('2027-01-02T09:00')),
    appointment('invalida', 'não é data'),
  ]

  it('tem um número para cada dia da grade, inclusive os de outro mês', () => {
    const counts = countByDayForMonth(appointments, '2026-12-18', 'all')
    expect(Object.keys(counts)).toEqual(
      monthWeeks('2026-12-18').flatMap((week) => weekDays(week)),
    )
    expect(counts['2026-11-30']).toBe(1)
    expect(counts['2026-12-16']).toBe(3)
    expect(counts['2026-12-17']).toBe(0)
    expect(counts['2026-12-31']).toBe(1)
    expect(counts['2027-01-01']).toBe(0)
    expect(counts['2027-01-02']).toBe(1)
  })

  it.each([
    ['all', 3, 4],
    ['prof-1', 1, 2],
    ['prof-2', 2, 2],
  ])(
    'filtro %s: dia 16 tem %i e o total, só dos dias do mês, é %i',
    (professionalId, day16, total) => {
      const counts = countByDayForMonth(
        appointments,
        '2026-12-18',
        professionalId,
      )
      expect(counts['2026-12-16']).toBe(day16)
      expect(monthTotal(appointments, '2026-12-18', professionalId)).toBe(total)
    },
  )

  it('mês sem consultas tem total zero', () => {
    expect(monthTotal(appointments, '2027-03-01', 'all')).toBe(0)
  })
})

describe('contagem com o estado de cada semana (CA-243, CA-244; D-56)', () => {
  // Cada semana da grade de dezembro com as consultas dela, como no cache.
  const weeks: Record<string, Appointment[]> = {
    '2026-11-30': [appointment('nov', sp('2026-11-30T09:00'))],
    '2026-12-14': [
      appointment('a', sp('2026-12-16T08:30'), 'prof-1'),
      appointment('b', sp('2026-12-16T09:00'), 'prof-2'),
      appointment('cancelada', sp('2026-12-16T10:00'), 'prof-1', 'cancelled'),
    ],
    '2026-12-21': [appointment('vespera', sp('2026-12-24T09:00'), 'prof-2')],
    '2026-12-28': [appointment('jan', sp('2027-01-02T09:00'))],
  }
  const byWeek = (week: string): MonthWeekData => weeks[week] ?? []
  const appointments = Object.values(weeks).flat()

  it('com todas as semanas, é a contagem de countByDayForMonth', () => {
    const counts = dayCountsForMonth('2026-12-18', byWeek, 'all')
    expect(counts).toEqual(
      countByDayForMonth(appointments, '2026-12-18', 'all'),
    )
  })

  it('semana que carrega dá "loading" e semana que falhou dá "unavailable"', () => {
    const state: Record<string, MonthWeekData> = {
      '2026-12-14': 'loading',
      '2026-12-21': 'unavailable',
    }
    const counts = dayCountsForMonth(
      '2026-12-18',
      (week) => state[week] ?? byWeek(week),
      'all',
    )
    expect(Object.keys(counts)).toEqual(
      monthWeeks('2026-12-18').flatMap((week) => weekDays(week)),
    )
    for (const day of weekDays('2026-12-14')) {
      expect(counts[day]).toBe('loading')
    }
    for (const day of weekDays('2026-12-21')) {
      expect(counts[day]).toBe('unavailable')
    }
    expect(counts['2026-11-30']).toBe(1)
    expect(counts['2026-12-01']).toBe(0)
    expect(counts['2027-01-02']).toBe(1)
  })

  it.each([
    ['all', 2, 1],
    ['prof-1', 1, 0],
    ['prof-2', 1, 1],
  ])(
    'filtro %s: dia 16 tem %i e dia 24 tem %i, sem as canceladas',
    (professionalId, day16, day24) => {
      const counts = dayCountsForMonth('2026-12-18', byWeek, professionalId)
      expect(counts['2026-12-16']).toBe(day16)
      expect(counts['2026-12-24']).toBe(day24)
    },
  )
})

describe('feriados do mês para a legenda do celular (CA-251; D-57, item 4)', () => {
  it('novembro tem três feriados, em ordem de data', () => {
    expect(monthHolidays('2026-11-18')).toEqual([
      { day: '2026-11-02', name: 'Finados' },
      { day: '2026-11-15', name: 'Proclamação da República' },
      {
        day: '2026-11-20',
        name: 'Dia Nacional de Zumbi e da Consciência Negra',
      },
    ])
  })

  it.each([
    // Páscoa em 5 de abril de 2026: a Sexta-feira Santa vem antes de Tiradentes.
    [
      '2026-04-30',
      [
        { day: '2026-04-03', name: 'Sexta-feira Santa' },
        { day: '2026-04-21', name: 'Tiradentes' },
      ],
    ],
    // Páscoa em 28 de março de 2027: a Sexta-feira Santa cai em março.
    ['2027-03-01', [{ day: '2027-03-26', name: 'Sexta-feira Santa' }]],
    ['2027-04-15', [{ day: '2027-04-21', name: 'Tiradentes' }]],
  ])('Sexta-feira Santa calculada no mês de %s', (month, holidays) => {
    expect(monthHolidays(month)).toEqual(holidays)
  })

  it('não traz os feriados dos dias de outro mês nas pontas da grade', () => {
    // A grade de dezembro de 2026 vai até domingo 03/01/2027, com o 1º de
    // janeiro; a de janeiro de 2027 não tem feriado nas pontas.
    expect(monthWeeks('2026-12-01').at(-1)).toBe('2026-12-28')
    expect(monthHolidays('2026-12-01')).toEqual([
      { day: '2026-12-25', name: 'Natal' },
    ])
    expect(monthHolidays('2027-01-31')).toEqual([
      { day: '2027-01-01', name: 'Confraternização Universal' },
    ])
  })

  it.each(['2027-02-01', '2027-02-28', '2026-02-14'])(
    'fevereiro de %s não tem feriado',
    (month) => {
      expect(monthHolidays(month)).toEqual([])
    },
  )
})

describe('teclado da grade (CA-235, CA-236, CA-247; D-52)', () => {
  const key = (value: string, modifiers = {}) => ({
    key: value,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    ...modifiers,
  })
  const DEC = '2026-12-18'

  it.each([
    ['→ vai para o dia seguinte', '2026-12-18', 'ArrowRight', '2026-12-19'],
    [
      '→ no domingo vai para a segunda de baixo',
      '2026-12-20',
      'ArrowRight',
      '2026-12-21',
    ],
    ['← vai para o dia anterior', '2026-12-14', 'ArrowLeft', '2026-12-13'],
    ['↑ volta 7 dias', '2026-12-21', 'ArrowUp', '2026-12-14'],
    ['↓ avança 7 dias', '2026-12-13', 'ArrowDown', '2026-12-20'],
    ['Home vai para a segunda da linha', '2026-12-16', 'Home', '2026-12-14'],
    ['End vai para o domingo da linha', '2026-12-16', 'End', '2026-12-20'],
    ['← no primeiro dia não se move', '2026-11-30', 'ArrowLeft', '2026-11-30'],
    ['↑ na primeira linha não se move', '2026-12-02', 'ArrowUp', '2026-12-02'],
    ['→ no último dia não se move', '2027-01-03', 'ArrowRight', '2027-01-03'],
    ['↓ na última linha não se move', '2026-12-30', 'ArrowDown', '2026-12-30'],
  ])('%s', (_name, from, pressed, to) => {
    expect(monthGridTarget(DEC, from, key(pressed))).toEqual({
      kind: 'focus',
      day: to,
    })
  })

  it.each([
    ['PageDown', '2026-12-18', '2026-12-18', 1, '2027-01-18'],
    ['PageUp', '2026-12-18', '2026-12-18', -1, '2026-11-18'],
    ['PageDown', '2027-01-31', '2027-01-31', 1, '2027-02-28'],
    ['PageDown', '2028-01-31', '2028-01-31', 1, '2028-02-29'],
    ['PageUp', '2027-03-31', '2027-03-31', -1, '2027-02-28'],
    ['PageDown', '2026-12-18', '2026-11-30', 1, '2027-01-30'],
  ])(
    '%s no mês de %s com o foco em %s troca %i mês e foca %s',
    (pressed, month, from, step, to) => {
      expect(monthGridTarget(month, from, key(pressed))).toEqual({
        kind: 'month',
        step,
        day: to,
      })
    },
  )

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Alt', { altKey: true }],
    ['Meta', { metaKey: true }],
  ])('com %s a grade não trata a tecla', (_name, modifiers) => {
    for (const pressed of ['PageDown', 'ArrowRight', 'Home']) {
      expect(monthGridTarget(DEC, DEC, key(pressed, modifiers))).toBeNull()
    }
  })

  it.each(['t', '/', '?', 'Tab', 'Enter', ' ', 'Escape'])(
    'a tecla %j não é da grade',
    (pressed) => {
      expect(monthGridTarget(DEC, DEC, key(pressed))).toBeNull()
    },
  )
})
