/**
 * Contrato esperado de `@/lib/filters` (issue #10; decisões D-05, D-11, D-13,
 * D-15, D-16; história 02, CA-46 a CA-49 e CA-51 a CA-64).
 *
 * - normalizeText(s: string): string
 *     Minúsculas (pt-BR), sem acentos nem cedilha (NFD + remover marcas
 *     diacríticas) e sem espaços nas pontas. "  José Conceição " -> "jose conceicao".
 *
 * - filterAppointments(appointments, filters): Appointment[]
 *     filters = { day: DayKey; professionalId: 'all' | string;
 *                 status: 'all' | Status; query: string }
 *     Devolve um array novo (não muta a entrada) com as consultas que:
 *       1. começam no `day` em São Paulo (D-05), independente do fuso do processo;
 *       2. passam pelo profissional ('all' deixa passar todas);
 *       3. passam pelo status ('all' deixa passar todas, inclusive canceladas);
 *       4. passam pela busca (D-16): termo normalizado contido em qualquer parte
 *          do nome normalizado; termo vazio ou só com espaços não filtra.
 *     Ordem (D-15): início; empate pelo nome do paciente em pt-BR sem diferenciar
 *     acento e maiúscula; depois pelo id.
 *     Consulta com `start` inválido nunca aparece (D-11) e não lança erro.
 *
 * - countByDayForStrip(appointments, weekStart, professionalId): Record<DayKey, number>
 *     Os 7 dias da semana (zeros incluídos), sem as canceladas, aplicando só o
 *     filtro de profissional (D-13). Consultas fora da semana e com `start`
 *     inválido não contam.
 *
 * `now` não entra aqui: os filtros não dependem do relógio.
 */
import { describe, expect, it } from 'vitest'
import type { Appointment, Status } from '@/lib/types'
import {
  countByDayForStrip,
  filterAppointments,
  normalizeText,
} from '@/lib/filters'

type Filters = Parameters<typeof filterAppointments>[1]

function makeAppointment(
  id: string,
  patientName: string,
  start: string,
  professionalId: string,
  status: Status,
): Appointment {
  return {
    id,
    patientName,
    patientPhone: '(11) 90000-0000',
    professionalId,
    start,
    durationMinutes: 30,
    status,
  }
}

// Quarta 2026-12-16, entregues fora de ordem (tabela da história 02).
const WEDNESDAY: readonly Appointment[] = [
  makeAppointment(
    'a1',
    'João Marcelo',
    '2026-12-16T14:00:00-03:00',
    'prof-1',
    'no_show',
  ),
  makeAppointment(
    'a2',
    'Márcia Conceição',
    '2026-12-16T08:30:00-03:00',
    'prof-1',
    'confirmed',
  ),
  makeAppointment(
    'a3',
    'Marcos Lima',
    '2026-12-16T10:00:00-03:00',
    'prof-1',
    'cancelled',
  ),
  makeAppointment(
    'a4',
    'José Antônio',
    '2026-12-16T09:00:00-03:00',
    'prof-2',
    'awaiting_confirmation',
  ),
  makeAppointment(
    'a5',
    'Ana Júlia Souza',
    '2026-12-16T11:00:00-03:00',
    'prof-2',
    'completed',
  ),
]

// Sexta 2026-12-18.
const FRIDAY: readonly Appointment[] = [
  makeAppointment(
    'a6',
    'Paula Reis',
    '2026-12-18T15:00:00-03:00',
    'prof-1',
    'awaiting_confirmation',
  ),
  makeAppointment(
    'a7',
    'Rui Teixeira',
    '2026-12-18T16:00:00-03:00',
    'prof-2',
    'cancelled',
  ),
]

const ALL: readonly Appointment[] = [...WEDNESDAY, ...FRIDAY]
const WEEK_START = '2026-12-14'

const NO_FILTERS: Filters = {
  day: '2026-12-16',
  professionalId: 'all',
  status: 'all',
  query: '',
}

function names(list: readonly Appointment[]): string[] {
  return list.map((appointment) => appointment.patientName)
}

function filteredNames(filters: Partial<Filters>): string[] {
  return names(filterAppointments(ALL, { ...NO_FILTERS, ...filters }))
}

describe('normalizeText', () => {
  it('passa para minúsculas', () => {
    expect(normalizeText('JOSE')).toBe('jose')
  })

  it('remove acentos', () => {
    expect(normalizeText('José Antônio Júlia Márcia')).toBe(
      'jose antonio julia marcia',
    )
  })

  it('troca ç por c', () => {
    expect(normalizeText('Conceição')).toBe('conceicao')
  })

  it('remove espaços nas pontas', () => {
    expect(normalizeText('  antonio  ')).toBe('antonio')
  })

  it('só espaços vira texto vazio', () => {
    expect(normalizeText('   ')).toBe('')
  })

  it('mantém espaços do meio', () => {
    expect(normalizeText('Ana Júlia')).toBe('ana julia')
  })
})

describe('filterAppointments: dia e ordem (D-05, D-15)', () => {
  it('lista só as consultas do dia, ordenadas pelo início (CA-51)', () => {
    expect(filteredNames({})).toEqual([
      'Márcia Conceição',
      'José Antônio',
      'Marcos Lima',
      'Ana Júlia Souza',
      'João Marcelo',
    ])
  })

  it('canceladas aparecem com status "all" (CA-52)', () => {
    expect(filteredNames({})).toContain('Marcos Lima')
  })

  it('dia sem consultas devolve lista vazia', () => {
    expect(filteredNames({ day: '2026-12-15' })).toEqual([])
  })

  it('não muta o array de entrada', () => {
    const input = [...WEDNESDAY]
    const before = [...input]
    filterAppointments(input, NO_FILTERS)
    expect(input).toEqual(before)
  })

  it('empate de horário desempata pelo nome do paciente (CA-53)', () => {
    const tie = [
      makeAppointment(
        'b1',
        'Bruna Dias',
        '2026-12-16T09:00:00-03:00',
        'prof-1',
        'confirmed',
      ),
      makeAppointment(
        'b2',
        'Ana Costa',
        '2026-12-16T09:00:00-03:00',
        'prof-1',
        'confirmed',
      ),
    ]
    expect(names(filterAppointments(tie, NO_FILTERS))).toEqual([
      'Ana Costa',
      'Bruna Dias',
    ])
  })

  it('desempate pelo nome ignora acento e maiúscula', () => {
    const tie = [
      makeAppointment(
        'b1',
        'beatriz Melo',
        '2026-12-16T09:00:00-03:00',
        'prof-1',
        'confirmed',
      ),
      makeAppointment(
        'b2',
        'Ângela Rocha',
        '2026-12-16T09:00:00-03:00',
        'prof-1',
        'confirmed',
      ),
    ]
    expect(names(filterAppointments(tie, NO_FILTERS))).toEqual([
      'Ângela Rocha',
      'beatriz Melo',
    ])
  })

  it('mesmo horário e mesmo nome desempata pelo id', () => {
    const tie = [
      makeAppointment(
        'z9',
        'Ana Costa',
        '2026-12-16T09:00:00-03:00',
        'prof-1',
        'confirmed',
      ),
      makeAppointment(
        'a1',
        'Ana Costa',
        '2026-12-16T09:00:00-03:00',
        'prof-2',
        'confirmed',
      ),
    ]
    expect(
      filterAppointments(tie, NO_FILTERS).map((appointment) => appointment.id),
    ).toEqual(['a1', 'z9'])
  })

  it('usa o dia em São Paulo, mesmo que em UTC já seja o dia seguinte', () => {
    const lateSunday = makeAppointment(
      'c1',
      'Paciente Tarde',
      '2026-12-20T23:30:00-03:00', // 2026-12-21T02:30Z
      'prof-1',
      'confirmed',
    )
    expect(
      names(
        filterAppointments([lateSunday], { ...NO_FILTERS, day: '2026-12-20' }),
      ),
    ).toEqual(['Paciente Tarde'])
    expect(
      filterAppointments([lateSunday], { ...NO_FILTERS, day: '2026-12-21' }),
    ).toEqual([])
  })

  it('ignora consulta com start inválido sem lançar erro (D-11)', () => {
    const broken = makeAppointment(
      'x1',
      'Data Quebrada',
      'não é data',
      'prof-1',
      'confirmed',
    )
    expect(() =>
      filterAppointments([broken, ...WEDNESDAY], NO_FILTERS),
    ).not.toThrow()
    expect(
      names(filterAppointments([broken, ...WEDNESDAY], NO_FILTERS)),
    ).not.toContain('Data Quebrada')
  })
})

describe('filterAppointments: profissional e status', () => {
  it('filtra por profissional (CA-54)', () => {
    expect(filteredNames({ professionalId: 'prof-2' })).toEqual([
      'José Antônio',
      'Ana Júlia Souza',
    ])
  })

  it('filtra por status (CA-55)', () => {
    expect(filteredNames({ status: 'confirmed' })).toEqual(['Márcia Conceição'])
  })

  it('status "cancelled" mostra só as canceladas (CA-56)', () => {
    expect(filteredNames({ status: 'cancelled' })).toEqual(['Marcos Lima'])
  })

  it('outro status esconde as canceladas', () => {
    expect(filteredNames({ status: 'no_show' })).toEqual(['João Marcelo'])
  })

  it('profissional sem consultas no dia devolve lista vazia', () => {
    expect(filteredNames({ professionalId: 'prof-3' })).toEqual([])
  })
})

describe('filterAppointments: busca (D-16)', () => {
  it.each(['JOSE', 'jose', 'José'])(
    'busca "%s" acha José Antônio (CA-58)',
    (query) => {
      expect(filteredNames({ query })).toEqual(['José Antônio'])
    },
  )

  it('busca "conceicao" acha Márcia Conceição (CA-58)', () => {
    expect(filteredNames({ query: 'conceicao' })).toEqual(['Márcia Conceição'])
  })

  it('busca por parte do nome, em qualquer posição, na ordem da lista (CA-59)', () => {
    expect(filteredNames({ query: 'marc' })).toEqual([
      'Márcia Conceição',
      'Marcos Lima',
      'João Marcelo',
    ])
  })

  it('acha pelo sobrenome', () => {
    expect(filteredNames({ query: 'souza' })).toEqual(['Ana Júlia Souza'])
  })

  it('ignora espaços nas pontas do termo (CA-60)', () => {
    expect(filteredNames({ query: ' antonio ' })).toEqual(['José Antônio'])
  })

  it('busca só com espaços não filtra (CA-60)', () => {
    expect(filteredNames({ query: '   ' })).toHaveLength(5)
  })

  it('busca vale só para o dia selecionado (CA-61)', () => {
    expect(filteredNames({ day: '2026-12-18', query: 'jose' })).toEqual([])
  })

  it('trocar de dia mantendo a busca filtra o novo dia (CA-62)', () => {
    expect(filteredNames({ day: '2026-12-18', query: 'marc' })).toEqual([])
    expect(filteredNames({ day: '2026-12-18', query: 'paula' })).toEqual([
      'Paula Reis',
    ])
  })

  it('termo sem resultado devolve lista vazia', () => {
    expect(filteredNames({ query: 'xyz' })).toEqual([])
  })
})

describe('filterAppointments: combinação dos filtros', () => {
  it('profissional + busca, com canceladas (CA-63)', () => {
    expect(filteredNames({ professionalId: 'prof-1', query: 'marc' })).toEqual([
      'Márcia Conceição',
      'Marcos Lima',
      'João Marcelo',
    ])
  })

  it('profissional + status + busca (CA-63)', () => {
    expect(
      filteredNames({
        professionalId: 'prof-1',
        status: 'confirmed',
        query: 'marc',
      }),
    ).toEqual(['Márcia Conceição'])
  })

  it('combinação sem resultado devolve lista vazia (CA-64)', () => {
    expect(
      filteredNames({ professionalId: 'prof-2', status: 'cancelled' }),
    ).toEqual([])
  })
})

describe('countByDayForStrip (D-13)', () => {
  it('devolve os 7 dias da semana, com zeros (CA-45)', () => {
    expect(countByDayForStrip(ALL, WEEK_START, 'all')).toEqual({
      '2026-12-14': 0,
      '2026-12-15': 0,
      '2026-12-16': 4,
      '2026-12-17': 0,
      '2026-12-18': 1,
      '2026-12-19': 0,
      '2026-12-20': 0,
    })
  })

  it('não conta as canceladas (CA-46)', () => {
    const counts = countByDayForStrip(ALL, WEEK_START, 'all')
    expect(counts['2026-12-16']).toBe(4)
    expect(counts['2026-12-18']).toBe(1)
  })

  it('filtro prof-1 muda a contagem (CA-47)', () => {
    const counts = countByDayForStrip(ALL, WEEK_START, 'prof-1')
    expect(counts['2026-12-16']).toBe(2)
    expect(counts['2026-12-18']).toBe(1)
  })

  it('filtro prof-2 muda a contagem (CA-47)', () => {
    const counts = countByDayForStrip(ALL, WEEK_START, 'prof-2')
    expect(counts['2026-12-16']).toBe(2)
    expect(counts['2026-12-18']).toBe(0)
  })

  it('conta pelo dia em São Paulo (CA-49)', () => {
    const lateSunday = makeAppointment(
      'c1',
      'Paciente Tarde',
      '2026-12-20T23:30:00-03:00',
      'prof-1',
      'confirmed',
    )
    const counts = countByDayForStrip([lateSunday], WEEK_START, 'all')
    expect(counts['2026-12-20']).toBe(1)
    expect(Object.hasOwn(counts, '2026-12-21')).toBe(false)
  })

  it('ignora consultas fora da semana', () => {
    const nextWeek = makeAppointment(
      'c2',
      'Outra Semana',
      '2026-12-22T10:00:00-03:00',
      'prof-1',
      'confirmed',
    )
    const counts = countByDayForStrip([nextWeek], WEEK_START, 'all')
    expect(Object.values(counts).every((count) => count === 0)).toBe(true)
  })

  it('ignora consulta com start inválido sem lançar erro (D-11)', () => {
    const broken = makeAppointment(
      'x1',
      'Data Quebrada',
      'não é data',
      'prof-1',
      'confirmed',
    )
    expect(countByDayForStrip([broken, ...ALL], WEEK_START, 'all')).toEqual(
      countByDayForStrip(ALL, WEEK_START, 'all'),
    )
  })
})
