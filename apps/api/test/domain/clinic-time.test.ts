/*
 * Contrato de `src/domain/clinic-time.ts` (API-D-03, API-D-12, API-D-13, API-D-18).
 *
 * Tipos:
 *   LocalDate = string   // 'YYYY-MM-DD', dia do calendário da clínica
 *   WallTime  = string   // 'HH:MM', 24 horas, de '00:00' a '23:59'
 *   Weekday   = 'monday' | 'tuesday' | 'wednesday' | 'thursday'
 *             | 'friday' | 'saturday' | 'sunday'
 *   WallClock = { date: LocalDate; time: WallTime }
 *
 * `timeZone` é um nome IANA ('America/Sao_Paulo'). O resultado nunca depende do
 * fuso do processo. Só `Intl`, sem biblioteca de datas.
 *
 *   toWallClock(instant: Date, timeZone: string): WallClock
 *     Relógio de parede no fuso. Segundos são descartados (não arredonda).
 *
 *   fromWallClock(date: LocalDate, time: WallTime, timeZone: string): Date | null
 *     Instante daquele relógio de parede. `null` quando a hora não existe (o
 *     relógio pulou). Hora repetida: a primeira ocorrência (testada na B6).
 *
 *   formatInstant(instant: Date, timeZone: string): string
 *     'YYYY-MM-DDTHH:MM:SS±HH:MM' com o offset do fuso naquele instante.
 *     Nunca 'Z' (offset zero sai '+00:00') e sem milissegundos.
 *
 *   addDays(date: LocalDate, days: number): LocalDate
 *     Soma dias no calendário; `days` pode ser zero ou negativo.
 *
 *   weekdayOf(date: LocalDate): Weekday
 *
 *   isRealDate(value: string): boolean
 *     `true` só para 'YYYY-MM-DD' que existe no calendário. Aceita qualquer
 *     texto e não lança.
 *
 *   inclusiveDayCount(from: LocalDate, to: LocalDate): number
 *     Dias de `from` a `to` contando os dois extremos (mesmo dia = 1).
 *     Pré-condição: from <= to.
 *
 * As demais funções supõem datas e horas já válidas; quem valida é o chamador.
 */
import { describe, expect, it } from 'bun:test'

import {
  addDays,
  formatInstant,
  fromWallClock,
  inclusiveDayCount,
  isRealDate,
  toWallClock,
  weekdayOf,
} from '../../src/domain/clinic-time'

const SAO_PAULO = 'America/Sao_Paulo'
const NEW_YORK = 'America/New_York'

// instante, fuso, data e hora de parede (servem nos dois sentidos)
const CONVERSIONS: [string, string, string, string][] = [
  ['2027-03-02T12:00:00Z', SAO_PAULO, '2027-03-02', '09:00'],
  // perto da meia-noite: o dia em São Paulo não é o dia em UTC
  ['2027-03-01T02:59:00Z', SAO_PAULO, '2027-02-28', '23:59'],
  ['2027-03-01T03:00:00Z', SAO_PAULO, '2027-03-01', '00:00'],
  ['2028-01-01T01:30:00Z', SAO_PAULO, '2027-12-31', '22:30'],
  // New York antes e depois do começo do horário de verão de 2027
  ['2027-03-13T14:00:00Z', NEW_YORK, '2027-03-13', '09:00'],
  ['2027-03-15T13:00:00Z', NEW_YORK, '2027-03-15', '09:00'],
  // no próprio dia da mudança, antes e depois do pulo
  ['2027-03-14T06:30:00Z', NEW_YORK, '2027-03-14', '01:30'],
  ['2027-03-14T07:00:00Z', NEW_YORK, '2027-03-14', '03:00'],
]

describe('instante para relógio de parede', () => {
  it.each(CONVERSIONS)(
    '%s em %s é o dia %s às %s',
    (instant, timeZone, date, time) => {
      expect(toWallClock(new Date(instant), timeZone)).toEqual({ date, time })
    },
  )

  it('descarta os segundos sem arredondar para o minuto seguinte', () => {
    const instant = new Date('2027-03-02T02:59:59.999Z')

    expect(toWallClock(instant, SAO_PAULO)).toEqual({
      date: '2027-03-01',
      time: '23:59',
    })
  })
})

describe('relógio de parede para instante', () => {
  it.each(CONVERSIONS)(
    'devolve %s para o relógio de %s no dia %s às %s',
    (instant, timeZone, date, time) => {
      expect(fromWallClock(date, time, timeZone)).toEqual(new Date(instant))
    },
  )

  it('devolve null para a hora que o relógio pula', () => {
    expect(fromWallClock('2027-03-14', '02:30', NEW_YORK)).toBeNull()
  })
})

describe('formatação ISO com o offset do fuso', () => {
  it.each([
    ['2027-03-02T11:00:00Z', SAO_PAULO, '2027-03-02T08:00:00-03:00'],
    ['2027-03-01T02:00:00Z', SAO_PAULO, '2027-02-28T23:00:00-03:00'],
    ['2027-03-01T03:00:00Z', SAO_PAULO, '2027-03-01T00:00:00-03:00'],
    ['2027-03-13T14:00:00Z', NEW_YORK, '2027-03-13T09:00:00-05:00'],
    ['2027-03-15T13:00:00Z', NEW_YORK, '2027-03-15T09:00:00-04:00'],
    ['2027-03-02T12:00:00Z', 'Asia/Kolkata', '2027-03-02T17:30:00+05:30'],
    ['2027-03-02T12:00:00Z', 'UTC', '2027-03-02T12:00:00+00:00'],
  ])('%s em %s vira %s', (instant, timeZone, expected) => {
    expect(formatInstant(new Date(instant), timeZone)).toBe(expected)
  })

  it('mantém os segundos e omite os milissegundos', () => {
    const instant = new Date('2027-03-02T11:00:07.500Z')

    expect(formatInstant(instant, SAO_PAULO)).toBe('2027-03-02T08:00:07-03:00')
  })
})

describe('soma de dias de calendário', () => {
  it.each([
    ['2027-03-02', 0, '2027-03-02'],
    ['2027-03-02', 1, '2027-03-03'],
    ['2027-03-31', 1, '2027-04-01'],
    ['2027-12-31', 1, '2028-01-01'],
    ['2027-02-28', 1, '2027-03-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2027-03-01', -1, '2027-02-28'],
    // horizonte de 60 dias (API-D-09)
    ['2027-03-01', 60, '2027-04-30'],
    // dias em que New York muda o relógio
    ['2027-03-13', 1, '2027-03-14'],
    ['2027-11-07', 1, '2027-11-08'],
  ])('%s mais %i dias é %s', (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected)
  })
})

describe('dia da semana', () => {
  it.each([
    ['2027-03-01', 'monday'],
    ['2027-03-02', 'tuesday'],
    ['2027-03-03', 'wednesday'],
    ['2027-03-04', 'thursday'],
    ['2027-03-05', 'friday'],
    ['2027-03-06', 'saturday'],
    ['2027-03-07', 'sunday'],
    ['2028-02-29', 'tuesday'],
  ] as const)('%s é %s', (date, weekday) => {
    expect(weekdayOf(date)).toBe(weekday)
  })
})

describe('data real', () => {
  it.each(['2027-03-02', '2027-12-31', '2028-02-29', '2000-02-29'])(
    'aceita %s',
    (value) => {
      expect(isRealDate(value)).toBe(true)
    },
  )

  it.each([
    '2027-02-30',
    '2027-02-29',
    '2100-02-29',
    '2027-04-31',
    '2027-13-01',
    '2027-00-10',
    '2027-01-00',
  ])('recusa o dia inexistente %s', (value) => {
    expect(isRealDate(value)).toBe(false)
  })

  it.each([
    '',
    '01/03/2027',
    '2027-3-1',
    '2027-03-01T00:00:00Z',
    ' 2027-03-01',
    'amanhã',
  ])('recusa "%s", fora do formato YYYY-MM-DD', (value) => {
    expect(isRealDate(value)).toBe(false)
  })
})

describe('tamanho do período, contando os dois extremos', () => {
  it.each([
    ['2027-03-01', '2027-03-01', 1],
    ['2027-03-01', '2027-03-07', 7],
    // limite da API-D-12: 31 passa, 32 não
    ['2027-03-01', '2027-03-31', 31],
    ['2027-03-01', '2027-04-01', 32],
    ['2027-12-31', '2028-01-01', 2],
    ['2028-02-28', '2028-03-01', 3],
    // período com dia de 23 horas em New York
    ['2027-03-13', '2027-03-15', 3],
  ])('de %s a %s são %i dias', (from, to, expected) => {
    expect(inclusiveDayCount(from, to)).toBe(expected)
  })
})
