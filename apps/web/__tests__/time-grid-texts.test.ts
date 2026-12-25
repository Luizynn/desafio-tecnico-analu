/**
 * Textos da grade em `lib/agenda-view.ts` e filtro da semana inteira em
 * `lib/filters.ts` (história 07, CA-305, CA-306, CA-308, CA-310, CA-314,
 * CA-315 e CA-340; D-69, D-70 e D-78).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  formatBlockName,
  formatBlockSubtitle,
  formatBlockTitle,
  formatColumnName,
  formatEmptyScheduleWeek,
  formatScheduleTitle,
  scheduleAnnouncement,
  type DayCount,
} from '@/lib/agenda-view'
import { filterWeekAppointments } from '@/lib/filters'
import type { Appointment, Status } from '@/lib/types'
import type { AgendaParams } from '@/lib/url-state'
import { weekDays } from '@/lib/week'

const ANA = 'Dra. Ana Exemplo'
const TODAY = '2026-12-18'
const PARAMS: AgendaParams = {
  week: '2026-12-14',
  day: TODAY,
  professionalId: 'all',
  status: 'all',
  query: '',
  view: 'schedule',
}

function at(
  patientName: string,
  startInSaoPaulo: string,
  status: Status = 'awaiting_confirmation',
  professionalId = 'prof-1',
  durationMinutes = 30,
): Appointment {
  return {
    id: patientName,
    patientName,
    patientPhone: '(11) 90000-0000',
    professionalId,
    start: new Date(`${startInSaoPaulo}:00-03:00`).toISOString(),
    durationMinutes,
    status,
  }
}

const PAULA = at('Paula Reis', '2026-12-18T15:00')
const JOAO = at('João Marcelo', '2026-12-16T14:00', 'no_show', 'prof-1', 60)

afterEach(() => vi.unstubAllEnvs())

describe('título do card e linhas do bloco (CA-301, CA-308)', () => {
  it('o título traz o intervalo da semana', () => {
    expect(formatScheduleTitle(weekDays('2026-12-14'))).toBe(
      'Horários · 14 dez – 20 dez',
    )
  })

  it('a linha 1 é a hora de início e o paciente', () => {
    expect(formatBlockTitle(PAULA)).toBe('15:00 · Paula Reis')
  })

  it.each<[Status, string]>([
    ['awaiting_confirmation', 'Aguardando'],
    ['confirmed', 'Confirmada'],
    ['completed', 'Realizada'],
    ['cancelled', 'Cancelada'],
    ['no_show', 'Não compareceu'],
  ])('a linha 2 de %s usa o status curto "%s"', (status, label) => {
    expect(formatBlockSubtitle({ ...PAULA, status }, ANA)).toBe(
      `${label} · ${ANA}`,
    )
  })
})

describe.each(['UTC', 'Asia/Tokyo'])(
  'nome acessível do bloco com TZ=%s (CA-310)',
  (timeZone) => {
    it.each([
      [
        PAULA,
        '15:00 · Paula Reis, Aguardando confirmação, Dra. Ana Exemplo, sexta, 18 de dezembro, das 15:00 às 15:30',
      ],
      [
        JOAO,
        '14:00 · João Marcelo, Não compareceu, Dra. Ana Exemplo, quarta, 16 de dezembro, das 14:00 às 15:00',
      ],
    ])('traz status, profissional, dia e intervalo', (appointment, name) => {
      vi.stubEnv('TZ', timeZone)
      expect(formatBlockName(appointment, ANA)).toBe(name)
    })

    it('salvando, termina em ", salvando"', () => {
      vi.stubEnv('TZ', timeZone)
      expect(formatBlockName(PAULA, ANA, { saving: true })).toBe(
        `${formatBlockName(PAULA, ANA)}, salvando`,
      )
    })
  },
)

describe('nome da coluna (CA-339)', () => {
  it.each<[string, DayCount, string]>([
    ['2026-12-16', 4, 'Quarta, 16 de dezembro, 4 consultas'],
    ['2026-12-18', 1, 'Sexta, 18 de dezembro, 1 consulta, hoje'],
    [
      '2026-12-20',
      0,
      'Domingo, 20 de dezembro, nenhuma consulta, sem atendimento',
    ],
    ['2026-12-14', 'loading', 'Segunda, 14 de dezembro, carregando'],
    [
      '2026-12-14',
      'unavailable',
      'Segunda, 14 de dezembro, contagem indisponível',
    ],
  ])('%s com contagem %s', (day, count, name) => {
    expect(formatColumnName(day, count, TODAY)).toBe(name)
  })

  it('no feriado diz o nome dele', () => {
    expect(formatColumnName('2026-12-25', 0, TODAY)).toMatch(
      /^Sexta, 25 de dezembro, nenhuma consulta, feriado: Natal/,
    )
  })
})

describe('semana sem blocos (CA-315)', () => {
  it.each<[string, Partial<AgendaParams>, string]>([
    ['sem filtros', {}, 'Nenhuma consulta nesta semana.'],
    ['com busca', { query: 'zz' }, 'Nenhuma consulta para “zz” nesta semana.'],
    [
      'com status',
      { status: 'no_show' },
      'Nenhuma consulta com esses filtros nesta semana.',
    ],
    [
      'com profissional',
      { professionalId: 'prof-2' },
      'Nenhuma consulta com esses filtros nesta semana.',
    ],
  ])('%s', (_case, filters, message) => {
    expect(formatEmptyScheduleWeek({ ...PARAMS, ...filters })).toBe(message)
  })
})

describe('anúncio da grade (CA-340)', () => {
  it.each<[string, number, Partial<AgendaParams>, string]>([
    ['várias', 7, {}, '7 consultas na semana de 14 a 20 de dezembro'],
    ['uma', 1, {}, '1 consulta na semana de 14 a 20 de dezembro'],
    [
      'nenhuma',
      0,
      { week: '2026-12-21' },
      'Nenhuma consulta na semana de 21 a 27 de dezembro',
    ],
    [
      'semana que cruza meses',
      0,
      { week: '2026-12-28' },
      'Nenhuma consulta na semana de 28 de dezembro a 3 de janeiro',
    ],
    [
      'com busca',
      0,
      { query: 'zz' },
      'Nenhuma consulta para “zz” na semana de 14 a 20 de dezembro',
    ],
  ])('%s', (_case, count, filters, message) => {
    expect(scheduleAnnouncement({ ...PARAMS, ...filters }, count)).toBe(message)
  })
})

describe('filterWeekAppointments: o filtro sem o dia (CA-314)', () => {
  const WEEK: readonly Appointment[] = [
    PAULA,
    at('José Antônio', '2026-12-16T09:00', 'awaiting_confirmation', 'prof-2'),
    at('Márcia Conceição', '2026-12-16T08:30', 'confirmed'),
    at('Marcos Lima', '2026-12-16T10:00', 'cancelled'),
    JOAO,
    at('Fora da Semana', '2026-12-21T09:00', 'confirmed'),
    { ...at('Sem Data', '2026-12-16T09:00'), start: 'não é data' },
  ]
  const names = (
    filters: Partial<Parameters<typeof filterWeekAppointments>[1]> = {},
  ) =>
    filterWeekAppointments(WEEK, {
      weekStart: '2026-12-14',
      professionalId: 'all',
      status: 'all',
      query: '',
      ...filters,
    }).map((a) => a.patientName)

  it('devolve a semana toda, na ordem de início, com as canceladas', () => {
    expect(names()).toEqual([
      'Márcia Conceição',
      'José Antônio',
      'Marcos Lima',
      'João Marcelo',
      'Paula Reis',
    ])
  })

  it.each([
    [{ professionalId: 'prof-2' }, ['José Antônio']],
    [{ status: 'confirmed' as const }, ['Márcia Conceição']],
    [{ query: ' JO ' }, ['José Antônio', 'João Marcelo']],
    [{ query: 'paula' }, ['Paula Reis']],
    [
      { professionalId: 'prof-1', status: 'no_show' as const, query: 'joao' },
      ['João Marcelo'],
    ],
  ])('filtra por %j', (filters, expected) => {
    expect(names(filters)).toEqual(expected)
  })
})
