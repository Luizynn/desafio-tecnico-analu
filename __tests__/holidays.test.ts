/**
 * Contrato de `@/lib/holidays` (D-12):
 * - nationalHolidays(year): Map<DayKey, string> — feriados nacionais do ano, com nome
 * - holidayName(day): string | undefined — nome do feriado, se o dia for um
 * - isHoliday(day): boolean
 * - isClinicClosed(day): boolean — domingo ou feriado nacional
 */
import { describe, expect, it } from 'vitest'
import {
  holidayName,
  isClinicClosed,
  isHoliday,
  nationalHolidays,
} from '@/lib/holidays'

describe('nationalHolidays', () => {
  it('tem os 10 feriados nacionais de 2026', () => {
    expect([...nationalHolidays(2026).keys()]).toEqual([
      '2026-01-01',
      '2026-04-03',
      '2026-04-21',
      '2026-05-01',
      '2026-09-07',
      '2026-10-12',
      '2026-11-02',
      '2026-11-15',
      '2026-11-20',
      '2026-12-25',
    ])
  })

  it.each([
    [2025, '2025-04-18'],
    [2026, '2026-04-03'],
    [2027, '2027-03-26'],
    [2028, '2028-04-14'],
  ])('Sexta-feira Santa de %i é %s (calculada pela Páscoa)', (year, day) => {
    expect(nationalHolidays(year).get(day)).toBe('Sexta-feira Santa')
  })

  it('não inclui Carnaval nem Corpus Christi (ponto facultativo)', () => {
    // Em 2026: Carnaval 17/02 e Corpus Christi 04/06.
    expect(isHoliday('2026-02-17')).toBe(false)
    expect(isHoliday('2026-06-04')).toBe(false)
  })
})

describe('holidayName e isHoliday', () => {
  it('reconhece feriado fixo', () => {
    expect(holidayName('2026-12-25')).toBe('Natal')
    expect(isHoliday('2026-12-25')).toBe(true)
  })

  it('reconhece Consciência Negra', () => {
    expect(isHoliday('2026-11-20')).toBe(true)
  })

  it('dia comum não é feriado', () => {
    expect(holidayName('2026-12-18')).toBeUndefined()
    expect(isHoliday('2026-12-18')).toBe(false)
  })
})

describe('isClinicClosed', () => {
  it('fecha aos domingos', () => {
    expect(isClinicClosed('2026-12-20')).toBe(true)
  })

  it('abre no sábado', () => {
    expect(isClinicClosed('2026-12-19')).toBe(false)
  })

  it('fecha em feriado num dia útil', () => {
    expect(isClinicClosed('2026-12-25')).toBe(true)
  })

  it('abre em dia útil comum', () => {
    expect(isClinicClosed('2026-12-18')).toBe(false)
  })
})
