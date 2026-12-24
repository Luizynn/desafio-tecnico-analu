/*
 * Contrato de `src/domain/interval.ts` (API-D-06).
 *
 *   Interval = { start: Date; end: Date }   // instantes, [start, end), start < end
 *
 *   overlaps(a: Interval, b: Interval): boolean
 *     `true` quando a.start < b.end e b.start < a.end. Encostar não sobrepõe.
 *     Simétrica e sem alterar os argumentos. É a única função de sobreposição
 *     do domínio (bloqueios e consultas).
 */
import { describe, expect, it } from 'bun:test'

import { overlaps, type Interval } from '../../src/domain/interval'

/** Intervalo em 2027-03-02, no relógio de São Paulo. */
function interval(start: string, end: string): Interval {
  return {
    start: new Date(`2027-03-02T${start}:00-03:00`),
    end: new Date(`2027-03-02T${end}:00-03:00`),
  }
}

const base = () => interval('09:00', '10:00')

describe('sobreposição de intervalos [início, fim)', () => {
  it.each([
    ['encostado antes', '08:00', '09:00'],
    ['encostado depois', '10:00', '11:00'],
    ['separado antes', '07:00', '08:00'],
    ['separado depois', '11:00', '12:00'],
  ])('não sobrepõe: %s (%s a %s)', (_case, start, end) => {
    expect(overlaps(base(), interval(start, end))).toBe(false)
    expect(overlaps(interval(start, end), base())).toBe(false)
  })

  it.each([
    ['parcial no começo', '08:30', '09:30'],
    ['parcial no fim', '09:30', '10:30'],
    ['por um minuto no começo', '08:00', '09:01'],
    ['por um minuto no fim', '09:59', '11:00'],
    ['contido no meio', '09:15', '09:45'],
    ['contido com o mesmo início', '09:00', '09:30'],
    ['contido com o mesmo fim', '09:30', '10:00'],
    ['contendo', '08:00', '11:00'],
    ['igual', '09:00', '10:00'],
  ])('sobrepõe: %s (%s a %s)', (_case, start, end) => {
    expect(overlaps(base(), interval(start, end))).toBe(true)
    expect(overlaps(interval(start, end), base())).toBe(true)
  })

  it('compara instantes, mesmo quando escritos com offsets diferentes', () => {
    const inUtc = {
      start: new Date('2027-03-02T12:30:00Z'),
      end: new Date('2027-03-02T13:30:00Z'),
    }

    expect(overlaps(base(), inUtc)).toBe(true)
  })
})
