/**
 * Regras puras de `lib/schedule-layout.ts` (história 07, CA-309, CA-311 a
 * CA-313 e CA-344; D-70 a D-72).
 *
 * - `weekHourRange(appointments, weekStart)`: minutos desde a meia-noite em
 *   São Paulo. Padrão 08:00 a 18:00; estica à meia hora cheia.
 * - `layoutDay(appointments, range)`: consultas de um dia, já filtradas. Um
 *   item por consulta, na ordem da D-15, com `top` e `height` em faixas de 30
 *   minutos, `lane` (a partir de 0) e `laneCount` do grupo.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { layoutDay, weekHourRange } from '@/lib/schedule-layout'
import type { Appointment, Status } from '@/lib/types'

const WEEK = '2026-12-14'
const DAY_RANGE = { startMinute: 8 * 60, endMinute: 18 * 60 }

function at(
  patientName: string,
  startInSaoPaulo: string,
  durationMinutes = 30,
  status: Status = 'confirmed',
): Appointment {
  return {
    id: `${patientName}-${startInSaoPaulo}`,
    patientName,
    patientPhone: '(11) 90000-0000',
    professionalId: 'prof-1',
    start: new Date(`${startInSaoPaulo}:00-03:00`).toISOString(),
    durationMinutes,
    status,
  }
}

const INVALID: Appointment = {
  ...at('Sem Data', '2026-12-16T09:00'),
  start: 'não é data',
}

/** [paciente, topo, altura, trilha, trilhas] de cada bloco, na ordem devolvida. */
function place(appointments: readonly Appointment[], range = DAY_RANGE) {
  return layoutDay(appointments, range).map((b) => [
    b.appointment.patientName,
    b.top,
    b.height,
    b.lane,
    b.laneCount,
  ])
}

const shuffles = <T>(list: readonly T[]): T[][] => [
  [...list],
  [...list].reverse(),
  [...list.slice(1), list[0]],
]

afterEach(() => vi.unstubAllEnvs())

const CA_309 = [
  at('Lia Exemplo', '2026-12-19T09:00', 45),
  at('Caio Exemplo', '2026-12-19T11:00', 15),
  at('Bia Exemplo', '2026-12-19T08:15'),
]
const CA_311 = [
  at('Márcia Conceição', '2026-12-16T08:30'),
  at('José Antônio', '2026-12-16T09:00'),
  at('Lia Exemplo', '2026-12-16T08:30'),
]
const JOAO = at('João Marcelo', '2026-12-16T14:00', 60, 'no_show')
const LIA_LONG = at('Lia Exemplo', '2026-12-16T14:30', 60)
const CAIO = at('Caio Exemplo', '2026-12-16T15:00')

describe('layoutDay: posição, altura e trilhas', () => {
  it.each([
    [
      'CA-309: 45 min, 15 min e início às 08:15',
      CA_309,
      [
        ['Bia Exemplo', 0.5, 1, 0, 1],
        ['Lia Exemplo', 2, 1.5, 0, 1],
        ['Caio Exemplo', 6, 0.5, 0, 1],
      ],
    ],
    [
      'CA-311: mesmo início divide a coluna; encostar não divide',
      CA_311,
      [
        ['Lia Exemplo', 1, 1, 0, 2],
        ['Márcia Conceição', 1, 1, 1, 2],
        ['José Antônio', 2, 1, 0, 1],
      ],
    ],
    [
      'CA-311: a cancelada visível ocupa trilha',
      [
        at('Rui Teixeira', '2026-12-18T16:00', 30, 'cancelled'),
        at('Lia Exemplo', '2026-12-18T16:00'),
      ],
      [
        ['Lia Exemplo', 16, 1, 0, 2],
        ['Rui Teixeira', 16, 1, 1, 2],
      ],
    ],
    [
      'CA-312: cadeia forma um grupo de duas trilhas',
      [JOAO, LIA_LONG, CAIO],
      [
        ['João Marcelo', 12, 2, 0, 2],
        ['Lia Exemplo', 13, 2, 1, 2],
        ['Caio Exemplo', 14, 1, 0, 2],
      ],
    ],
    [
      'CA-312: sem a consulta do meio, as outras têm a largura toda',
      [JOAO, CAIO],
      [
        ['João Marcelo', 12, 2, 0, 1],
        ['Caio Exemplo', 14, 1, 0, 1],
      ],
    ],
    [
      'três no mesmo horário usam três trilhas',
      [
        at('Caio Exemplo', '2026-12-16T09:00'),
        at('Bia Exemplo', '2026-12-16T09:00'),
        at('Ana Exemplo', '2026-12-16T09:00'),
      ],
      [
        ['Ana Exemplo', 2, 1, 0, 3],
        ['Bia Exemplo', 2, 1, 1, 3],
        ['Caio Exemplo', 2, 1, 2, 3],
      ],
    ],
  ])('%s, em qualquer ordem de entrada', (_case, appointments, expected) => {
    for (const input of shuffles(appointments)) {
      expect(place(input)).toEqual(expected)
    }
  })

  it('conta o topo a partir do começo da faixa de horas', () => {
    expect(
      place([at('Lia Exemplo', '2026-12-17T07:15')], {
        startMinute: 7 * 60,
        endMinute: 18 * 60 + 30,
      }),
    ).toEqual([['Lia Exemplo', 0.5, 1, 0, 1]])
  })

  it('consulta que atravessa a meia-noite é cortada no fim do dia', () => {
    expect(
      place([at('Lia Exemplo', '2026-12-17T23:30', 60)], {
        startMinute: 8 * 60,
        endMinute: 24 * 60,
      }),
    ).toEqual([['Lia Exemplo', 31, 1, 0, 1]])
  })

  it('consulta com start inválido não entra', () => {
    expect(place([INVALID, CAIO])).toEqual([['Caio Exemplo', 14, 1, 0, 1]])
  })
})

describe('weekHourRange: faixa de horas da semana (CA-313)', () => {
  const EARLY = at('Lia Exemplo', '2026-12-17T07:15')
  const LATE = at('Caio Exemplo', '2026-12-19T17:45')

  it.each([
    ['sem consultas', [], 480, 1080],
    ['só consultas dentro do expediente', [JOAO, CAIO], 480, 1080],
    ['07:15 e 17:45 (dados do CA-313)', [EARLY, JOAO, LATE], 420, 1110],
    [
      'início às 07:30 em ponto',
      [at('Lia Exemplo', '2026-12-17T07:30')],
      450,
      1080,
    ],
    [
      'atravessa a meia-noite',
      [at('Lia Exemplo', '2026-12-17T23:50')],
      480,
      1440,
    ],
    ['start inválido é ignorado', [INVALID], 480, 1080],
    [
      'consulta de outra semana não conta',
      [at('Lia Exemplo', '2026-12-21T06:00')],
      480,
      1080,
    ],
  ])('%s', (_case, appointments, startMinute, endMinute) => {
    expect(weekHourRange(appointments, WEEK)).toEqual({
      startMinute,
      endMinute,
    })
  })
})

describe.each(['UTC', 'Asia/Tokyo'])('com TZ=%s (CA-344)', (timeZone) => {
  it('a faixa de horas e o layout são os de São Paulo', () => {
    vi.stubEnv('TZ', timeZone)
    const early = at('Lia Exemplo', '2026-12-17T07:15')
    expect(weekHourRange([early], WEEK)).toEqual({
      startMinute: 420,
      endMinute: 1080,
    })
    expect(place([JOAO])).toEqual([['João Marcelo', 12, 2, 0, 1]])
  })
})
