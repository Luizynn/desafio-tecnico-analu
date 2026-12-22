/**
 * Contrato esperado de `@/lib/url-state` (issue #12; decisão D-14; história 02,
 * CA-39 a CA-44 e CA-73 a CA-83).
 *
 * - type AgendaParams = {
 *     week: DayKey            // sempre uma segunda-feira
 *     day: DayKey             // sempre dentro de `week`
 *     professionalId: 'all' | string
 *     status: 'all' | Status
 *     query: string
 *   }
 *
 * - parseAgendaParams(search, now, professionalIds): AgendaParams
 *     search: URLSearchParams | Record<string, string | undefined>
 *     Parâmetros: `semana`, `dia`, `prof`, `status`, `q`. Nunca lança erro;
 *     valor inválido, vazio ou ausente cai para o padrão (D-14):
 *       - semana: padrão = semana de hoje em SP. Data real `YYYY-MM-DD`; se não
 *         for segunda, vira a segunda da sua semana.
 *       - dia: padrão = hoje se hoje estiver na semana, senão a segunda. Precisa
 *         ser data real dentro da semana. Se só `dia` vier (sem `semana` válida
 *         na URL), a semana é a do dia.
 *       - prof: 'all' ou um id de `professionalIds`; senão 'all'.
 *       - status: 'all' ou um id de STATUSES; senão 'all'.
 *       - q: o texto como veio (sem trim). Quem ignora os espaços nas pontas é o
 *         filtro (D-16); assim, digitar "jose " não come o espaço antes de
 *         "antonio". Ausente vira ''.
 *
 * - toAgendaSearch(params, now): string
 *     Sem `?`, na ordem semana, dia, prof, status, q, codificado como
 *     URLSearchParams. Decisão desta suíte: `semana` e `dia` SEMPRE aparecem
 *     (links estáveis: um link enviado hoje abre o mesmo dia amanhã). `prof`,
 *     `status` e `q` só aparecem quando diferentes do padrão ('all', 'all', '').
 *     Ida e volta: parseAgendaParams(toAgendaSearch(p, now), now, ids) === p para
 *     todo `p` válido.
 *
 * - changeWeek(params, direction: -1 | 1 | 'today', now): AgendaParams
 *     -1/1: semana anterior/próxima; o dia vira a segunda da nova semana, ou hoje
 *     se a nova semana for a atual. 'today': semana atual com hoje selecionado.
 *     Profissional, status e busca não mudam. Não muta a entrada.
 *
 * `now` fixo: sexta 2026-12-18 14:00 em São Paulo. Semana atual: 14 a 20/12.
 */
import { describe, expect, it } from 'vitest'
import {
  changeWeek,
  parseAgendaParams,
  toAgendaSearch,
  type AgendaParams,
} from '@/lib/url-state'

const NOW = new Date('2026-12-18T17:00:00Z')
const IDS = ['prof-1', 'prof-2', 'prof-3'] as const

const DEFAULTS: AgendaParams = {
  week: '2026-12-14',
  day: '2026-12-18',
  professionalId: 'all',
  status: 'all',
  query: '',
}

function parse(
  search: URLSearchParams | Record<string, string | undefined>,
): AgendaParams {
  return parseAgendaParams(search, NOW, IDS)
}

function parseQuery(query: string): AgendaParams {
  return parse(new URLSearchParams(query))
}

describe('parseAgendaParams: padrões (D-14)', () => {
  it('sem parâmetros abre a semana de hoje com hoje selecionado (CA-39)', () => {
    expect(parseQuery('')).toEqual(DEFAULTS)
  })

  it('aceita um objeto simples no lugar de URLSearchParams', () => {
    expect(parse({})).toEqual(DEFAULTS)
  })

  it('trata valores undefined no objeto como ausentes', () => {
    expect(
      parse({ semana: undefined, dia: undefined, prof: undefined }),
    ).toEqual(DEFAULTS)
  })

  it('valores vazios caem para o padrão', () => {
    expect(parseQuery('semana=&dia=&prof=&status=&q=')).toEqual(DEFAULTS)
  })

  it('usa o dia de hoje em São Paulo, não em UTC', () => {
    // 2026-12-21T01:00Z ainda é domingo 20/12 às 22h em São Paulo.
    const lateSunday = new Date('2026-12-21T01:00:00Z')
    expect(parseAgendaParams({}, lateSunday, IDS)).toEqual({
      ...DEFAULTS,
      week: '2026-12-14',
      day: '2026-12-20',
    })
  })
})

describe('parseAgendaParams: link completo', () => {
  it('lê todos os parâmetros de um link (CA-73)', () => {
    expect(
      parseQuery(
        'semana=2026-12-14&dia=2026-12-16&prof=prof-1&status=confirmed&q=marc',
      ),
    ).toEqual({
      week: '2026-12-14',
      day: '2026-12-16',
      professionalId: 'prof-1',
      status: 'confirmed',
      query: 'marc',
    })
  })

  it('lê a mesma coisa de um objeto simples', () => {
    expect(
      parse({
        semana: '2026-12-21',
        dia: '2026-12-23',
        prof: 'prof-2',
        q: 'ana',
      }),
    ).toEqual({
      week: '2026-12-21',
      day: '2026-12-23',
      professionalId: 'prof-2',
      status: 'all',
      query: 'ana',
    })
  })

  it('semana diferente da atual sem dia seleciona a segunda', () => {
    expect(parseQuery('semana=2026-12-07')).toEqual({
      ...DEFAULTS,
      week: '2026-12-07',
      day: '2026-12-07',
    })
  })
})

describe('parseAgendaParams: semana', () => {
  it.each(['banana', '2026-02-30', '2026-13-01', '14/12/2026', '2026-12-1'])(
    'semana inválida "%s" cai para a semana atual com hoje (CA-78)',
    (value) => {
      expect(parse({ semana: value })).toEqual(DEFAULTS)
    },
  )

  it('semana que não é segunda é ajustada para a segunda (CA-79)', () => {
    expect(parseQuery('semana=2026-12-16')).toEqual(DEFAULTS)
  })

  it('domingo é ajustado para a segunda da mesma semana', () => {
    expect(parseQuery('semana=2026-12-27').week).toBe('2026-12-21')
  })

  it('semana ajustada mantém um dia válido da URL', () => {
    expect(parseQuery('semana=2026-12-24&dia=2026-12-26')).toEqual({
      ...DEFAULTS,
      week: '2026-12-21',
      day: '2026-12-26',
    })
  })
})

describe('parseAgendaParams: dia', () => {
  it('dia de outra semana cai para a segunda da semana (CA-80)', () => {
    expect(parseQuery('semana=2026-12-21&dia=2026-12-16')).toEqual({
      ...DEFAULTS,
      week: '2026-12-21',
      day: '2026-12-21',
    })
  })

  it('dia inválido numa semana futura cai para a segunda (CA-80)', () => {
    expect(parseQuery('semana=2026-12-21&dia=ontem')).toEqual({
      ...DEFAULTS,
      week: '2026-12-21',
      day: '2026-12-21',
    })
  })

  it('dia inválido na semana atual cai para hoje (CA-80)', () => {
    expect(parseQuery('semana=2026-12-14&dia=xyz')).toEqual(DEFAULTS)
  })

  it('dia que não existe no calendário cai para o padrão', () => {
    expect(parseQuery('semana=2026-12-14&dia=2026-12-32').day).toBe(
      '2026-12-18',
    )
  })

  it('só o dia na URL define a semana (CA-81)', () => {
    expect(parseQuery('dia=2026-12-23')).toEqual({
      ...DEFAULTS,
      week: '2026-12-21',
      day: '2026-12-23',
    })
  })

  it('dia sozinho inválido cai para semana e dia padrão', () => {
    expect(parseQuery('dia=banana')).toEqual(DEFAULTS)
  })

  it('semana inválida com dia válido usa a semana do dia', () => {
    expect(parseQuery('semana=banana&dia=2026-12-09')).toEqual({
      ...DEFAULTS,
      week: '2026-12-07',
      day: '2026-12-09',
    })
  })
})

describe('parseAgendaParams: profissional, status e busca', () => {
  it('profissional e status inválidos caem para "all" (CA-82)', () => {
    expect(parseQuery('prof=prof-999&status=pago')).toEqual(DEFAULTS)
  })

  it('aceita "all" explícito', () => {
    expect(parseQuery('prof=all&status=all')).toEqual(DEFAULTS)
  })

  it.each([
    'awaiting_confirmation',
    'confirmed',
    'completed',
    'cancelled',
    'no_show',
  ] as const)('aceita o status "%s"', (status) => {
    expect(parse({ status }).status).toBe(status)
  })

  it('status com outra caixa é inválido', () => {
    expect(parse({ status: 'Confirmed' }).status).toBe('all')
  })

  it.each(IDS)('aceita o profissional existente "%s"', (id) => {
    expect(parse({ prof: id }).professionalId).toBe(id)
  })

  it('busca com acento vinda da URL é decodificada (CA-83)', () => {
    expect(parseQuery('dia=2026-12-16&q=Jos%C3%A9')).toEqual({
      ...DEFAULTS,
      day: '2026-12-16',
      query: 'José',
    })
  })

  it('busca mantém os espaços como vieram (o filtro faz o trim)', () => {
    expect(parse({ q: 'jose ' }).query).toBe('jose ')
  })
})

describe('toAgendaSearch', () => {
  it('padrões: só semana e dia, sem prof, status e q (CA-77)', () => {
    expect(toAgendaSearch(DEFAULTS, NOW)).toBe(
      'semana=2026-12-14&dia=2026-12-18',
    )
  })

  it('próxima semana grava semana e dia (CA-40)', () => {
    expect(
      toAgendaSearch(
        { ...DEFAULTS, week: '2026-12-21', day: '2026-12-21' },
        NOW,
      ),
    ).toBe('semana=2026-12-21&dia=2026-12-21')
  })

  it('grava filtros diferentes do padrão, na ordem fixa', () => {
    expect(
      toAgendaSearch(
        {
          week: '2026-12-14',
          day: '2026-12-16',
          professionalId: 'prof-1',
          status: 'confirmed',
          query: 'marc',
        },
        NOW,
      ),
    ).toBe(
      'semana=2026-12-14&dia=2026-12-16&prof=prof-1&status=confirmed&q=marc',
    )
  })

  it('não começa com "?"', () => {
    expect(toAgendaSearch(DEFAULTS, NOW).startsWith('?')).toBe(false)
  })

  it('omite só o que é padrão', () => {
    const search = new URLSearchParams(
      toAgendaSearch({ ...DEFAULTS, status: 'cancelled' }, NOW),
    )
    expect(search.get('status')).toBe('cancelled')
    expect(search.has('prof')).toBe(false)
    expect(search.has('q')).toBe(false)
  })

  it('codifica acentos e espaços da busca', () => {
    const search = toAgendaSearch({ ...DEFAULTS, query: 'José Antônio' }, NOW)
    expect(search).not.toContain(' ')
    expect(new URLSearchParams(search).get('q')).toBe('José Antônio')
  })

  it('codifica "&" e "=" na busca sem quebrar os outros parâmetros', () => {
    const search = toAgendaSearch({ ...DEFAULTS, query: 'a&prof=x' }, NOW)
    const parsed = new URLSearchParams(search)
    expect(parsed.get('q')).toBe('a&prof=x')
    expect(parsed.has('prof')).toBe(false)
  })
})

describe('ida e volta: parse(toAgendaSearch(p)) === p', () => {
  const cases: AgendaParams[] = [
    DEFAULTS,
    {
      week: '2026-12-14',
      day: '2026-12-16',
      professionalId: 'prof-1',
      status: 'confirmed',
      query: 'marc',
    },
    // CA-74: recarregar mantém semana, dia, filtros e busca.
    {
      week: '2026-12-21',
      day: '2026-12-23',
      professionalId: 'prof-2',
      status: 'all',
      query: 'ana',
    },
    {
      week: '2026-12-07',
      day: '2026-12-13',
      professionalId: 'all',
      status: 'no_show',
      query: 'José Antônio',
    },
    { ...DEFAULTS, query: ' conceição ' },
    { ...DEFAULTS, query: 'a&b=c?d#e+f%' },
    // Virada de ano.
    { ...DEFAULTS, week: '2026-12-28', day: '2027-01-03' },
  ]

  it.each(cases)('$week $day $professionalId $status "$query"', (params) => {
    expect(parseQuery(toAgendaSearch(params, NOW))).toEqual(params)
  })
})

describe('changeWeek (D-14)', () => {
  const FILTERED: AgendaParams = {
    ...DEFAULTS,
    professionalId: 'prof-1',
    status: 'confirmed',
    query: 'marc',
  }

  it('próxima semana seleciona a segunda (CA-40)', () => {
    expect(changeWeek(DEFAULTS, 1, NOW)).toEqual({
      ...DEFAULTS,
      week: '2026-12-21',
      day: '2026-12-21',
    })
  })

  it('semana anterior seleciona a segunda (CA-41)', () => {
    expect(changeWeek(DEFAULTS, -1, NOW)).toEqual({
      ...DEFAULTS,
      week: '2026-12-07',
      day: '2026-12-07',
    })
  })

  it('voltar para a semana atual com as setas seleciona hoje (CA-42)', () => {
    const next = { ...DEFAULTS, week: '2026-12-21', day: '2026-12-23' }
    expect(changeWeek(next, -1, NOW)).toEqual(DEFAULTS)
  })

  it('avançar até a semana atual também seleciona hoje', () => {
    const previous = { ...DEFAULTS, week: '2026-12-07', day: '2026-12-09' }
    expect(changeWeek(previous, 1, NOW)).toEqual(DEFAULTS)
  })

  it('"Hoje" de outra semana vai para a semana atual com hoje (CA-43)', () => {
    const other = { ...DEFAULTS, week: '2026-12-21', day: '2026-12-23' }
    expect(changeWeek(other, 'today', NOW)).toEqual(DEFAULTS)
  })

  it('"Hoje" na semana atual só seleciona hoje (CA-43)', () => {
    const wednesday = { ...DEFAULTS, day: '2026-12-16' }
    expect(changeWeek(wednesday, 'today', NOW)).toEqual(DEFAULTS)
  })

  it.each([-1, 1, 'today'] as const)(
    'trocar de semana (%s) mantém profissional, status e busca (CA-44)',
    (direction) => {
      const result = changeWeek(
        { ...FILTERED, week: '2026-12-21', day: '2026-12-22' },
        direction,
        NOW,
      )
      expect(result.professionalId).toBe('prof-1')
      expect(result.status).toBe('confirmed')
      expect(result.query).toBe('marc')
    },
  )

  it('atravessa a virada de ano', () => {
    const lastWeek = { ...DEFAULTS, week: '2026-12-28', day: '2026-12-28' }
    expect(changeWeek(lastWeek, 1, NOW)).toEqual({
      ...DEFAULTS,
      week: '2027-01-04',
      day: '2027-01-04',
    })
  })

  it('não muta os params de entrada', () => {
    const input = { ...FILTERED }
    changeWeek(input, 1, NOW)
    expect(input).toEqual(FILTERED)
  })

  it('o resultado de changeWeek sobrevive à ida e volta pela URL', () => {
    const result = changeWeek(FILTERED, 1, NOW)
    expect(parseQuery(toAgendaSearch(result, NOW))).toEqual(result)
  })
})
