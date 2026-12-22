/**
 * Contrato de `@/lib/week` (decisão D-05: semana de segunda a domingo, dias
 * contados no fuso da clínica).
 *
 * - `CLINIC_TIME_ZONE = 'America/Sao_Paulo'`.
 * - `DayKey` é uma string `YYYY-MM-DD`, sempre no calendário de São Paulo.
 * - `toDayKey(instant)`: dia em São Paulo daquele instante.
 * - `todayKey(now)`: igual a `toDayKey(now)`; existe para o botão Hoje.
 * - `startOfWeek(day)`: segunda-feira da semana do dia.
 * - `weekDays(weekStart)`: 7 dias, de segunda a domingo.
 * - `addWeeks(weekStart, n)`: soma `n` semanas de calendário (n negativo volta).
 * - `dayRangeUtc(day)`: `{ start, end }` com 00:00 SP (inclusivo) e 00:00 SP do
 *   dia seguinte (exclusivo), como instantes.
 * - `countByDay(appointments, weekStart)`: contagem por dia, com os 7 dias
 *   presentes (zeros incluídos).
 * - `formatClinicTime(instant)`: "HH:mm" em São Paulo.
 *
 * Nenhum teste depende do fuso do processo. Para conferir, rode a suíte também
 * com `TZ=Asia/Tokyo` e `TZ=America/New_York`.
 */
import { describe, expect, it } from 'vitest'
import {
  CLINIC_TIME_ZONE,
  addWeeks,
  countByDay,
  dayRangeUtc,
  formatClinicTime,
  startOfWeek,
  toDayKey,
  todayKey,
  weekDays,
} from '@/lib/week'
import type { Appointment } from '@/lib/types'

function appointment(id: string, start: string): Appointment {
  return {
    id,
    patientName: 'Paciente Teste',
    patientPhone: '(11) 90000-0099',
    professionalId: 'p1',
    start,
    durationMinutes: 30,
    status: 'confirmed',
  }
}

describe('fuso da clínica', () => {
  it('usa America/Sao_Paulo', () => {
    expect(CLINIC_TIME_ZONE).toBe('America/Sao_Paulo')
  })
})

describe('startOfWeek', () => {
  it('sexta-feira pertence à semana que começa na segunda 14/12', () => {
    expect(startOfWeek('2026-12-18')).toBe('2026-12-14')
  })

  it('domingo 20/12 pertence à semana de 14/12', () => {
    expect(startOfWeek('2026-12-20')).toBe('2026-12-14')
  })

  it('segunda-feira pertence à própria semana', () => {
    expect(startOfWeek('2026-12-14')).toBe('2026-12-14')
  })

  it('na virada de ano, 31/12/2026 pertence à semana de 28/12', () => {
    expect(startOfWeek('2026-12-31')).toBe('2026-12-28')
  })
})

describe('weekDays', () => {
  it('devolve 7 dias de segunda a domingo', () => {
    expect(weekDays('2026-12-14')).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ])
  })

  it('atravessa a virada de ano', () => {
    expect(weekDays('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
  })
})

describe('addWeeks', () => {
  it('soma uma semana atravessando a virada de ano', () => {
    expect(addWeeks('2026-12-28', 1)).toBe('2027-01-04')
  })

  it('volta uma semana com n negativo', () => {
    expect(addWeeks('2026-12-14', -1)).toBe('2026-12-07')
  })

  it('n zero devolve a mesma semana', () => {
    expect(addWeeks('2026-12-14', 0)).toBe('2026-12-14')
  })
})

describe('toDayKey e todayKey', () => {
  it('23h30 em São Paulo ainda é o dia 18 (02:30Z do dia 19)', () => {
    expect(toDayKey(new Date('2026-12-19T02:30:00Z'))).toBe('2026-12-18')
  })

  it('00h30 em São Paulo já é o dia 19 (03:30Z)', () => {
    expect(toDayKey(new Date('2026-12-19T03:30:00Z'))).toBe('2026-12-19')
  })

  it('exatamente 00:00 em São Paulo (03:00Z) já é o novo dia', () => {
    expect(toDayKey(new Date('2026-12-19T03:00:00Z'))).toBe('2026-12-19')
  })

  it('todayKey ignora o dia UTC: já é dia 19 em UTC, mas hoje é 18 em SP', () => {
    expect(todayKey(new Date('2026-12-19T02:30:00Z'))).toBe('2026-12-18')
  })

  it('todayKey acompanha o dia seguinte depois da meia-noite de SP', () => {
    expect(todayKey(new Date('2026-12-19T03:30:00Z'))).toBe('2026-12-19')
  })
})

describe('dayRangeUtc', () => {
  it('o dia 18/12 vai de 03:00Z até 03:00Z do dia 19', () => {
    const { start, end } = dayRangeUtc('2026-12-18')
    expect(start.toISOString()).toBe('2026-12-18T03:00:00.000Z')
    expect(end.toISOString()).toBe('2026-12-19T03:00:00.000Z')
  })

  it('o fim de 31/12 é o início de 01/01', () => {
    const { end } = dayRangeUtc('2026-12-31')
    expect(end).toEqual(dayRangeUtc('2027-01-01').start)
  })
})

describe('countByDay', () => {
  const weekStart = '2026-12-14'

  it('inclui os 7 dias, com zero nos dias vazios', () => {
    expect(countByDay([], weekStart)).toEqual({
      '2026-12-14': 0,
      '2026-12-15': 0,
      '2026-12-16': 0,
      '2026-12-17': 0,
      '2026-12-18': 0,
      '2026-12-19': 0,
      '2026-12-20': 0,
    })
  })

  it('consulta às 23h30 de SP conta no dia 18, não no 19 de UTC', () => {
    const counts = countByDay(
      [appointment('a', '2026-12-19T02:30:00.000Z')],
      weekStart,
    )
    expect(counts['2026-12-18']).toBe(1)
    expect(counts['2026-12-19']).toBe(0)
  })

  it('consulta à 00h30 de SP conta no dia 19, não no 18 de UTC', () => {
    const counts = countByDay(
      [appointment('a', '2026-12-19T03:30:00.000Z')],
      weekStart,
    )
    expect(counts['2026-12-18']).toBe(0)
    expect(counts['2026-12-19']).toBe(1)
  })

  it('soma várias consultas do mesmo dia', () => {
    const counts = countByDay(
      [
        appointment('a', '2026-12-16T12:00:00.000Z'),
        appointment('b', '2026-12-16T15:00:00.000Z'),
        appointment('c', '2026-12-17T12:00:00.000Z'),
      ],
      weekStart,
    )
    expect(counts['2026-12-16']).toBe(2)
    expect(counts['2026-12-17']).toBe(1)
    expect(counts['2026-12-15']).toBe(0)
  })

  it('ignora consultas fora da semana', () => {
    const counts = countByDay(
      [
        appointment('antes', '2026-12-14T02:59:00.000Z'),
        appointment('depois', '2026-12-21T03:00:00.000Z'),
      ],
      weekStart,
    )
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(0)
    expect(Object.keys(counts)).toHaveLength(7)
  })
})

describe('formatClinicTime', () => {
  it('formata 17:00Z como 14:00 em São Paulo', () => {
    expect(formatClinicTime(new Date('2026-12-18T17:00:00Z'))).toBe('14:00')
  })

  it('formata 02:30Z como 23:30 do dia anterior', () => {
    expect(formatClinicTime(new Date('2026-12-19T02:30:00Z'))).toBe('23:30')
  })

  it('formata a meia-noite de SP como 00:00, não 24:00', () => {
    expect(formatClinicTime(new Date('2026-12-19T03:00:00Z'))).toBe('00:00')
  })

  it('completa hora e minuto com zero à esquerda', () => {
    expect(formatClinicTime(new Date('2026-12-18T12:05:00Z'))).toBe('09:05')
  })
})

describe('critérios da história (CA-29 a CA-34)', () => {
  it('CA-29: próxima semana de 14/12 começa em 21/12', () => {
    expect(addWeeks('2026-12-14', 1)).toBe('2026-12-21')
  })

  it('CA-31: Hoje (sexta 18/12 14h em SP) leva à semana de 14/12', () => {
    const now = new Date('2026-12-18T17:00:00Z')
    expect(startOfWeek(todayKey(now))).toBe('2026-12-14')
  })

  it('CA-32: domingo 20/12 23h30 em SP ainda é dia 20 e semana de 14/12', () => {
    const day = toDayKey(new Date('2026-12-21T02:30:00Z'))
    expect(day).toBe('2026-12-20')
    expect(startOfWeek(day)).toBe('2026-12-14')
  })

  it('CA-32: segunda 21/12 00h30 em SP cai na semana de 21/12', () => {
    const day = toDayKey(new Date('2026-12-21T03:30:00Z'))
    expect(startOfWeek(day)).toBe('2026-12-21')
  })

  it('CA-33: consulta de domingo 23h30 em SP conta no domingo da semana de 14/12', () => {
    const counts = countByDay(
      [appointment('a', '2026-12-21T02:30:00.000Z')],
      '2026-12-14',
    )
    expect(counts['2026-12-20']).toBe(1)
  })

  it('CA-34: consulta de 2026-12-14T02:59Z conta em 13/12 na semana de 07/12', () => {
    const counts = countByDay(
      [appointment('a', '2026-12-14T02:59:00.000Z')],
      '2026-12-07',
    )
    expect(counts['2026-12-13']).toBe(1)
  })
})

describe('startOfWeek com data inválida', () => {
  it.each(['2026-13-45', '2026-02-30'])('%s lança erro', (day) => {
    expect(() => startOfWeek(day)).toThrow()
  })
})
