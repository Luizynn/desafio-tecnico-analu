/*
 * Contrato do relógio (API-D-02 e API-D-20), a implementar no B1-T3.
 *
 * src/application/ports/clock.ts
 *   export interface Clock {
 *     now(): Date;
 *   }
 *
 * src/adapters/outbound/clock/index.ts
 *   createSystemClock(): Clock
 *     Relógio real: cada now() devolve o instante atual.
 *   createFixedClock(instant: Date): Clock
 *     Cada now() devolve um Date novo com o mesmo instante. Alterar o Date
 *     recebido ou devolvido não muda o relógio.
 *   createClockFromEnv(env: Record<string, string | undefined>): Clock
 *     Lê env.API_NOW (quem passa process.env é o main.ts).
 *     - ausente ou vazio: relógio real;
 *     - ISO 8601 com data, hora (segundos e fração opcionais) e offset
 *       (`Z` ou `±HH:MM`): relógio fixo nesse instante;
 *     - qualquer outro valor, inclusive data que não existe no calendário:
 *       lança Error. A mensagem cita `API_NOW`, o valor recebido e o formato
 *       esperado (`ISO 8601` com `offset`).
 */
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test'
import {
  createClockFromEnv,
  createFixedClock,
  createSystemClock,
} from '../../../src/adapters/outbound/clock'

// O relógio do processo é simulado: nenhum teste depende da data de hoje.
const PROCESS_NOW = new Date('2027-01-15T12:00:00.000Z')
const LATER = new Date('2027-01-15T12:05:00.000Z')
const FIXED = new Date('2027-02-26T12:00:00.000Z')

afterEach(() => {
  setSystemTime()
})

describe('relógio fixo', () => {
  it('devolve o instante informado mesmo com o tempo passando', () => {
    setSystemTime(PROCESS_NOW)
    const clock = createFixedClock(FIXED)
    setSystemTime(LATER)

    expect(clock.now()).toEqual(FIXED)
  })

  it('não muda quando alteram a data usada para criá-lo', () => {
    const instant = new Date(FIXED)
    const clock = createFixedClock(instant)

    instant.setUTCFullYear(1999)

    expect(clock.now()).toEqual(FIXED)
  })

  it('não muda quando alteram a data devolvida', () => {
    const clock = createFixedClock(FIXED)

    clock.now().setUTCFullYear(1999)

    expect(clock.now()).toEqual(FIXED)
  })
})

describe('relógio real', () => {
  it('devolve o instante atual a cada chamada', () => {
    const clock = createSystemClock()

    setSystemTime(PROCESS_NOW)
    expect(clock.now()).toEqual(PROCESS_NOW)

    setSystemTime(LATER)
    expect(clock.now()).toEqual(LATER)
  })
})

describe('leitura de API_NOW', () => {
  it.each([
    ['ausente', {}],
    ['indefinida', { API_NOW: undefined }],
    ['vazia', { API_NOW: '' }],
  ])('com a variável %s, usa o relógio real', (_case, env) => {
    const clock = createClockFromEnv(env)

    setSystemTime(PROCESS_NOW)
    expect(clock.now()).toEqual(PROCESS_NOW)

    setSystemTime(LATER)
    expect(clock.now()).toEqual(LATER)
  })

  it.each([
    ['2027-02-26T09:00:00-03:00', '2027-02-26T12:00:00.000Z'],
    ['2027-02-26T09:00-03:00', '2027-02-26T12:00:00.000Z'],
    ['2027-02-26T12:00:00Z', '2027-02-26T12:00:00.000Z'],
    ['2027-02-26T12:00:00.500Z', '2027-02-26T12:00:00.500Z'],
    ['2027-02-26T21:00:00+09:00', '2027-02-26T12:00:00.000Z'],
    ['2028-02-29T09:00:00-03:00', '2028-02-29T12:00:00.000Z'],
  ])('com %s, fixa o relógio em %s', (value, expected) => {
    setSystemTime(PROCESS_NOW)
    const clock = createClockFromEnv({ API_NOW: value })
    setSystemTime(LATER)

    expect(clock.now().toISOString()).toBe(expected)
  })

  it.each([
    ['texto que não é data', 'amanhã'],
    ['só a data', '2027-02-26'],
    ['data sem offset', '2026-12-23T10:00'],
    ['data com segundos e sem offset', '2027-02-26T09:00:00'],
    ['formato que não é ISO 8601', '26/02/2027 09:00 -03:00'],
    ['dia que não existe', '2027-02-30T09:00:00-03:00'],
    ['mês que não existe', '2027-13-01T09:00:00-03:00'],
    ['hora que não existe', '2027-02-26T25:00:00-03:00'],
    ['offset que não existe', '2027-02-26T09:00:00-99:00'],
    ['texto sobrando no fim', '2027-02-26T09:00:00-03:00 abc'],
    ['só espaços', '   '],
  ])('recusa %s', (_case, value) => {
    expect(() => createClockFromEnv({ API_NOW: value })).toThrow('API_NOW')
  })

  it('o erro mostra o valor recebido e pede ISO 8601 com offset', () => {
    const read = () => createClockFromEnv({ API_NOW: '2026-12-23T10:00' })

    expect(read).toThrow('2026-12-23T10:00')
    expect(read).toThrow(/ISO 8601/)
    expect(read).toThrow(/offset/i)
  })
})
