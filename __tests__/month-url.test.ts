/**
 * Visão do mês na URL e textos (extra, issue #51; história 05, CA-228, CA-232,
 * CA-233, CA-234, CA-245 e CA-247; D-49, D-50, D-56). O contrato completo está
 * no topo de month-view.test.ts.
 */
import { describe, expect, it } from 'vitest'
import {
  appointmentNoun,
  formatAppointmentCount,
  formatEmptyMonth,
  formatHolidayLegendItem,
  formatMonthDayName,
  formatMonthLabel,
  formatMonthTotal,
  monthAnnouncement,
  showAppointmentParams,
  weekdayInitial,
  type DayCount,
} from '@/lib/agenda-view'
import type { Appointment } from '@/lib/types'
import {
  changeMonth,
  parseAgendaParams,
  toAgendaSearch,
  type AgendaParams,
} from '@/lib/url-state'

const NOW = new Date('2026-12-18T14:00:00-03:00')
const IDS = ['prof-1', 'prof-2']

const WEEK_VIEW: AgendaParams = {
  week: '2026-12-14',
  day: '2026-12-18',
  professionalId: 'all',
  status: 'all',
  query: '',
}
const MONTH_VIEW: AgendaParams = { ...WEEK_VIEW, view: 'month' }

const parse = (search: string, now = NOW) =>
  parseAgendaParams(new URLSearchParams(search), now, IDS)

describe('parâmetro visao (CA-228, CA-247; D-49)', () => {
  it('visao=mes dá a visão do mês', () => {
    expect(parse('visao=mes')).toEqual(MONTH_VIEW)
  })

  it.each(['', 'visao=semana', 'visao=abc', 'visao=', 'visao=MES'])(
    '%j dá a visão da semana',
    (search) => {
      expect(parse(search).view).toBeUndefined()
    },
  )

  it('só com dia e visao, a semana e o mês vêm do dia', () => {
    expect(parse('dia=2027-02-10&visao=mes')).toEqual({
      ...MONTH_VIEW,
      week: '2027-02-08',
      day: '2027-02-10',
    })
  })

  it('escreve visao=mes logo depois de dia', () => {
    expect(toAgendaSearch(MONTH_VIEW, NOW)).toBe(
      'semana=2026-12-14&dia=2026-12-18&visao=mes',
    )
  })

  it('mantém a ordem com os outros parâmetros e falhas no fim', () => {
    expect(
      toAgendaSearch(
        {
          ...MONTH_VIEW,
          professionalId: 'prof-1',
          status: 'confirmed',
          query: 'marc',
        },
        NOW,
        { failures: '1' },
      ),
    ).toBe(
      'semana=2026-12-14&dia=2026-12-18&visao=mes&prof=prof-1&status=confirmed&q=marc&falhas=1',
    )
  })

  it('a visão da semana não grava visao', () => {
    expect(toAgendaSearch(WEEK_VIEW, NOW)).toBe(
      'semana=2026-12-14&dia=2026-12-18',
    )
  })
})

describe('trocar de mês (CA-233, CA-247; D-49, item 4)', () => {
  const at = (week: string, day: string): AgendaParams => ({
    ...MONTH_VIEW,
    week,
    day,
  })

  it.each([
    [
      'próximo: dia 1',
      '2026-12-14',
      '2026-12-18',
      1,
      '2026-12-28',
      '2027-01-01',
    ],
    [
      'anterior: dia 1',
      '2026-12-14',
      '2026-12-18',
      -1,
      '2026-10-26',
      '2026-11-01',
    ],
    [
      'anterior para o mês atual: hoje',
      '2026-12-28',
      '2027-01-01',
      -1,
      '2026-12-14',
      '2026-12-18',
    ],
    [
      'próximo para o mês atual: hoje',
      '2026-10-26',
      '2026-11-01',
      1,
      '2026-12-14',
      '2026-12-18',
    ],
  ] as const)('%s', (_name, week, day, step, newWeek, newDay) => {
    expect(changeMonth(at(week, day), step, NOW)).toEqual(at(newWeek, newDay))
  })

  it('"Hoje" volta ao mês atual com hoje, mantendo visão e filtros', () => {
    const params: AgendaParams = {
      ...at('2027-02-01', '2027-02-01'),
      professionalId: 'prof-2',
      status: 'confirmed',
      query: 'marc',
    }
    expect(changeMonth(params, 'today', NOW)).toEqual({
      ...params,
      week: '2026-12-14',
      day: '2026-12-18',
    })
  })

  it('perto da meia-noite, hoje é o de São Paulo', () => {
    // 31/12 23:30 em São Paulo, já janeiro em UTC.
    const newYearsEve = new Date('2027-01-01T02:30:00Z')
    expect(changeMonth(MONTH_VIEW, 'today', newYearsEve).day).toBe('2026-12-31')
  })

  it('"Ver consulta" sempre leva à visão da semana (D-49, item 7)', () => {
    const created: Appointment = {
      id: 'nova-001',
      patientName: 'Lia Exemplo',
      patientPhone: '',
      professionalId: 'prof-1',
      start: '2026-12-19T13:00:00.000Z',
      durationMinutes: 30,
      status: 'awaiting_confirmation',
    }
    expect(showAppointmentParams(MONTH_VIEW, created).view).toBeUndefined()
  })
})

describe('textos do mês (CA-247; D-50, D-56)', () => {
  it.each([
    ['2026-12-18', 'dezembro de 2026'],
    ['2027-01-01', 'janeiro de 2027'],
    ['2027-03-31', 'março de 2027'],
  ])('mês de %s: "%s"', (day, label) => {
    expect(formatMonthLabel(day)).toBe(label)
  })

  it.each([
    [1, '1 consulta no mês'],
    [5, '5 consultas no mês'],
  ])('total %i: "%s"', (total, text) => {
    expect(formatMonthTotal(total)).toBe(text)
  })

  it.each([
    [1, 'consulta', '1 consulta'],
    [2, 'consultas', '2 consultas'],
    [12, 'consultas', '12 consultas'],
  ])('palavra da contagem de %i: "%s"', (count, noun, text) => {
    expect(appointmentNoun(count)).toBe(noun)
    expect(formatAppointmentCount(count)).toBe(text)
  })

  it('mês vazio, sem e com profissional', () => {
    expect(formatEmptyMonth('2027-01-01')).toBe(
      'Nenhuma consulta em janeiro de 2027.',
    )
    expect(formatEmptyMonth('2027-01-01', 'Dr. Bruno Fictício')).toBe(
      'Nenhuma consulta de Dr. Bruno Fictício em janeiro de 2027.',
    )
  })

  it.each([
    ['2026-12-18', 5, '5 consultas em dezembro de 2026'],
    ['2026-12-18', 1, '1 consulta em dezembro de 2026'],
    ['2027-01-01', 0, 'Nenhuma consulta em janeiro de 2027'],
  ])('anúncio de %s com %i', (day, total, text) => {
    expect(monthAnnouncement(day, total)).toBe(text)
  })

  it.each<[string, DayCount, string]>([
    ['2026-12-18', 1, 'Sexta, 18 de dezembro, 1 consulta, hoje'],
    ['2026-12-16', 4, 'Quarta, 16 de dezembro, 4 consultas'],
    ['2026-12-20', 0, 'Domingo, 20 de dezembro, nenhuma consulta'],
    [
      '2026-12-25',
      0,
      'Sexta, 25 de dezembro, nenhuma consulta, feriado: Natal',
    ],
    [
      '2027-01-01',
      0,
      'Sexta, 1 de janeiro, nenhuma consulta, feriado: Confraternização Universal',
    ],
    ['2026-12-16', 'loading', 'Quarta, 16 de dezembro, carregando'],
    [
      '2026-12-25',
      'unavailable',
      'Sexta, 25 de dezembro, contagem indisponível, feriado: Natal',
    ],
  ])('nome falado de %s com %j', (day, count, name) => {
    expect(formatMonthDayName(day, count, '2026-12-18')).toBe(name)
  })
})

describe('textos do calendário no celular (CA-251; D-57, itens 2 e 4)', () => {
  it('as iniciais vão de segunda a domingo: S T Q Q S S D', () => {
    const week = [
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]
    expect(week.map(weekdayInitial)).toEqual([
      'S',
      'T',
      'Q',
      'Q',
      'S',
      'S',
      'D',
    ])
  })

  it.each([
    ['2027-01-01', 'S'],
    ['2027-02-28', 'D'],
    ['2028-02-29', 'T'],
  ])('inicial de %s: "%s"', (day, initial) => {
    expect(weekdayInitial(day)).toBe(initial)
  })

  it.each([
    ['2026-12-25', 'Natal', '25 · Natal'],
    ['2026-11-02', 'Finados', '2 · Finados'],
    ['2027-03-26', 'Sexta-feira Santa', '26 · Sexta-feira Santa'],
    [
      '2026-11-20',
      'Dia Nacional de Zumbi e da Consciência Negra',
      '20 · Dia Nacional de Zumbi e da Consciência Negra',
    ],
  ])('item da legenda de %s: "%s"', (day, name, text) => {
    expect(formatHolidayLegendItem(day, name)).toBe(text)
  })
})
