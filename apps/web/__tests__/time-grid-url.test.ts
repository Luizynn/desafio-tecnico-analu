/**
 * Terceira visão na URL (história 07, CA-301 a CA-304 e CA-344; D-68):
 * `view: 'schedule'` em `AgendaParams` é `visao=horarios`.
 */
import { describe, expect, it } from 'vitest'
import { showAppointmentParams } from '@/lib/agenda-view'
import type { Appointment } from '@/lib/types'
import {
  changeView,
  changeWeek,
  openDayFromMonth,
  parseAgendaParams,
  toAgendaSearch,
  viewOf,
  type AgendaParams,
  type AgendaView,
} from '@/lib/url-state'

const NOW = new Date('2026-12-18T14:00:00-03:00')
const IDS = ['prof-1', 'prof-2']
const SCHEDULE_VIEW = 'schedule' as string as AgendaView

const WEEK: AgendaParams = {
  week: '2026-12-14',
  day: '2026-12-18',
  professionalId: 'all',
  status: 'all',
  query: '',
}
const SCHEDULE: AgendaParams = { ...WEEK, view: 'schedule' }
const FILTERED: AgendaParams = {
  ...WEEK,
  professionalId: 'prof-1',
  status: 'awaiting_confirmation',
  query: 'paula',
}
const FILTERS_SEARCH = 'prof=prof-1&status=awaiting_confirmation&q=paula'

const parse = (search: string) =>
  parseAgendaParams(new URLSearchParams(search), NOW, IDS)
const write = (params: AgendaParams, failures?: string) =>
  toAgendaSearch(params, NOW, { failures })

describe('parâmetro visao=horarios (CA-302, CA-344)', () => {
  it('visao=horarios dá a grade', () => {
    expect(parse('visao=horarios')).toEqual(SCHEDULE)
    expect(viewOf(parse('visao=horarios'))).toBe('schedule')
  })

  it.each(['visao=Horarios', 'visao=horários', 'visao=abc', 'visao='])(
    '%j dá a visão da semana, e a URL reescrita fica sem visao',
    (search) => {
      expect(parse(search).view).toBeUndefined()
      expect(write(parse(search))).toBe('semana=2026-12-14&dia=2026-12-18')
    },
  )

  it('escreve visao=horarios logo depois de dia', () => {
    expect(write(SCHEDULE)).toBe(
      'semana=2026-12-14&dia=2026-12-18&visao=horarios',
    )
  })

  it('mantém a ordem com os filtros e falhas no fim', () => {
    expect(write({ ...FILTERED, view: 'schedule' }, '1')).toBe(
      `semana=2026-12-14&dia=2026-12-18&visao=horarios&${FILTERS_SEARCH}&falhas=1`,
    )
  })
})

describe('trocar entre as três visões (CA-301, CA-304)', () => {
  it('da semana para a grade só acrescenta a visão', () => {
    expect(changeView(FILTERED, SCHEDULE_VIEW)).toEqual({
      ...FILTERED,
      view: 'schedule',
    })
  })

  it('semana, grade, mês, grade e semana voltam ao mesmo lugar', () => {
    const schedule = changeView(FILTERED, SCHEDULE_VIEW)
    const month = changeView(schedule, 'month')
    expect(write(month)).toBe(
      `semana=2026-12-14&dia=2026-12-18&visao=mes&${FILTERS_SEARCH}`,
    )
    const again = changeView(month, SCHEDULE_VIEW)
    expect(again).toEqual(schedule)
    expect(changeView(again, 'week')).toStrictEqual(FILTERED)
  })

  it('abrir um dia no mês continua levando à visão da semana', () => {
    const month: AgendaParams = { ...WEEK, view: 'month' }
    expect(openDayFromMonth(month, '2026-12-16')).toStrictEqual({
      ...WEEK,
      day: '2026-12-16',
    })
  })
})

describe('navegar de semana na grade (CA-303)', () => {
  it('a próxima semana mantém a grade e seleciona a segunda', () => {
    expect(write(changeWeek(SCHEDULE, 1, NOW))).toBe(
      'semana=2026-12-21&dia=2026-12-21&visao=horarios',
    )
  })

  it('"Hoje" volta para a semana atual na grade', () => {
    expect(changeWeek(changeWeek(SCHEDULE, 1, NOW), 'today', NOW)).toEqual(
      SCHEDULE,
    )
  })
})

describe('"Ver consulta" a partir da grade (CA-304; D-68, item 5)', () => {
  const lia: Appointment = {
    id: 'n1',
    patientName: 'Lia Exemplo',
    patientPhone: '(11) 90000-0000',
    professionalId: 'prof-2',
    start: '2026-12-19T19:30:00.000Z',
    durationMinutes: 30,
    status: 'awaiting_confirmation',
  }

  it('mantém visao=horarios e leva à semana da consulta', () => {
    const from: AgendaParams = {
      ...SCHEDULE,
      week: '2026-12-21',
      day: '2026-12-21',
    }
    expect(write(showAppointmentParams(from, lia))).toBe(
      'semana=2026-12-14&dia=2026-12-19&visao=horarios',
    )
  })

  it('vindo do mês, continua abrindo a visão da semana', () => {
    expect(
      showAppointmentParams({ ...WEEK, view: 'month' }, lia).view,
    ).toBeUndefined()
  })
})
