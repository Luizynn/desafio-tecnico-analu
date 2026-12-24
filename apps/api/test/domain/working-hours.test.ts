/*
 * Contrato de `src/domain/entities.ts` (só tipos; LocalDate, WallTime e Weekday
 * vêm de clinic-time).
 *
 *   WorkingPeriod = { start: WallTime; end: WallTime }      // [start, end), start < end
 *   WorkingHours  = Partial<Record<Weekday, readonly WorkingPeriod[]>>
 *                   // dia ausente ou com [] é dia sem atendimento
 *   Block         = { from: LocalDate; to: LocalDate; start?: WallTime;
 *                     end?: WallTime; reason: string }
 *   Clinic        = { id: string; name: string; timeZone: string;
 *                     minNoticeMinutes: number; horizonDays: number;
 *                     blocks: readonly Block[] }           // valem para todos
 *   Professional  = { id: string; name: string; durationMinutes: number;
 *                     workingHours: WorkingHours;
 *                     blocks: readonly Block[] }           // só dele
 *
 * Contrato de `src/domain/working-hours.ts` (API-D-06, API-D-18).
 *
 *   periodsOn(workingHours: WorkingHours, date: LocalDate): WorkingPeriod[]
 *     Intervalos do dia da semana de `date`, em ordem de início, sem alterar a
 *     entrada. Dia sem atendimento: [].
 *
 *   fitsWorkingHours(interval: Interval, workingHours: WorkingHours,
 *                    timeZone: string): boolean
 *     `true` quando o intervalo inteiro cabe em UM intervalo de trabalho do dia
 *     em que começa (data de parede da clínica): início >= início do intervalo
 *     e fim <= fim do intervalo, comparando instantes. Não olha a grade, os
 *     bloqueios, o `now` nem consultas.
 *     Início/fim do expediente em hora que não existe: primeiro instante válido
 *     depois do pulo. Em hora repetida: primeira ocorrência (API-D-18, item 2).
 */
import { describe, expect, it } from 'bun:test'

import type { WorkingHours } from '../../src/domain/entities'
import { fitsWorkingHours, periodsOn } from '../../src/domain/working-hours'
import { TIME_ZONE, ana, at, bruno } from '../support/fixtures'

describe('intervalos de trabalho de um dia', () => {
  it('um dia útil traz manhã e tarde, separadas pelo almoço', () => {
    expect(periodsOn(ana().workingHours, '2027-03-02')).toEqual([
      { start: '08:00', end: '12:00' },
      { start: '14:00', end: '18:00' },
    ])
  })

  it.each([
    ['Ana no sábado', ana, '2027-03-06'],
    ['Ana no domingo', ana, '2027-03-07'],
    ['Bruno na segunda', bruno, '2027-03-01'],
    ['Bruno no domingo', bruno, '2027-03-07'],
  ])('dia sem atendimento não tem intervalos: %s', (_case, who, date) => {
    expect(periodsOn(who().workingHours, date)).toEqual([])
  })

  it('devolve os intervalos em ordem de início sem alterar a entrada', () => {
    const afternoon = { start: '14:00', end: '18:00' }
    const morning = { start: '08:00', end: '12:00' }
    const hours: WorkingHours = { tuesday: [afternoon, morning] }

    expect(periodsOn(hours, '2027-03-02')).toEqual([morning, afternoon])
    expect(hours.tuesday).toEqual([afternoon, morning])
  })
})

describe('consulta cabe no expediente', () => {
  const fits = (date: string, time: string, minutes = 30) =>
    fitsWorkingHours(at(date, time, minutes), ana().workingHours, TIME_ZONE)

  it.each([
    ['começa na abertura', '08:00'],
    ['fora da grade, dentro da manhã', '08:10'],
    ['termina exatamente no almoço', '11:30'],
    ['começa na volta do almoço', '14:00'],
    ['termina exatamente no fim do dia', '17:30'],
  ])('cabe quando %s (%s)', (_case, time) => {
    expect(fits('2027-03-02', time)).toBe(true)
  })

  it.each([
    ['começa antes da abertura', '07:45'],
    ['começa na manhã e termina no almoço', '11:45'],
    ['começa no almoço', '12:00'],
    ['começa no almoço e termina na tarde', '13:45'],
    ['começa no expediente e termina depois dele', '17:45'],
    ['começa no fim do expediente', '18:00'],
  ])('não cabe quando %s (%s)', (_case, time) => {
    expect(fits('2027-03-02', time)).toBe(false)
  })

  it('consulta que atravessa o almoço inteiro não cabe', () => {
    expect(fits('2027-03-02', '11:00', 240)).toBe(false)
  })

  it('não cabe em dia sem atendimento', () => {
    expect(fits('2027-03-06', '09:00')).toBe(false)
  })

  it('o dia da semana é o da clínica, mesmo quando em UTC já é o dia seguinte', () => {
    const lateShift: WorkingHours = {
      friday: [{ start: '21:00', end: '23:00' }],
    }

    // Sexta 22:00 em São Paulo é sábado 01:00 em UTC.
    expect(
      fitsWorkingHours(at('2027-03-05', '22:00', 30), lateShift, TIME_ZONE),
    ).toBe(true)
  })
})

describe('expediente na mudança de horário de verão (America/New_York)', () => {
  const NEW_YORK = 'America/New_York'
  const fits = (start: string, end: string, period: [string, string]) =>
    fitsWorkingHours(
      { start: new Date(start), end: new Date(end) },
      { sunday: [{ start: period[0], end: period[1] }] },
      NEW_YORK,
    )

  // 2027-03-14: o relógio pula de 02:00 para 03:00.
  it('abertura em hora que não existe vai para o primeiro instante depois do pulo', () => {
    const period: [string, string] = ['02:30', '05:00']

    expect(
      fits('2027-03-14T03:00:00-04:00', '2027-03-14T03:30:00-04:00', period),
    ).toBe(true)
    expect(
      fits('2027-03-14T01:30:00-05:00', '2027-03-14T03:00:00-04:00', period),
    ).toBe(false)
  })

  it('fechamento em hora que não existe vai para o primeiro instante depois do pulo', () => {
    const period: [string, string] = ['00:00', '02:30']

    expect(
      fits('2027-03-14T01:30:00-05:00', '2027-03-14T03:00:00-04:00', period),
    ).toBe(true)
    expect(
      fits('2027-03-14T03:00:00-04:00', '2027-03-14T03:30:00-04:00', period),
    ).toBe(false)
  })

  // 2027-11-07: o relógio volta de 02:00 para 01:00.
  it('fechamento em hora repetida vale na primeira ocorrência', () => {
    const period: [string, string] = ['00:00', '01:30']

    expect(
      fits('2027-11-07T01:00:00-04:00', '2027-11-07T01:30:00-04:00', period),
    ).toBe(true)
    expect(
      fits('2027-11-07T01:00:00-05:00', '2027-11-07T01:30:00-05:00', period),
    ).toBe(false)
  })

  it('abertura em hora repetida vale na primeira ocorrência', () => {
    expect(
      fits('2027-11-07T01:00:00-04:00', '2027-11-07T01:30:00-04:00', [
        '01:00',
        '03:00',
      ]),
    ).toBe(true)
  })
})
