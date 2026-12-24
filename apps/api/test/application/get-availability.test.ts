/**
 * Caso de uso de consultar disponibilidade (B3-T4). API-CA-15, 18, 22, 27, 42;
 * API-D-11, 12, 13, 15.
 *
 * CONTRATO (para a B3-T5), em src/application/get-availability.ts
 *
 *   createGetAvailability({ repositories, clock }): GetAvailability
 *   GetAvailability = ({ professionalId, from, to }) =>
 *     Promise<GetAvailabilityResult>          // from e to: 'YYYY-MM-DD'
 *
 *   { ok: true, professionalId, timeZone, durationMinutes, from, to,
 *     days: DayAvailability[] }               // { date, slots: {start,end}[] }
 *   { ok: false, error: { code: 'PROFESSIONAL_NOT_FOUND' } }
 *   { ok: false, error: { code: 'VALIDATION_ERROR',
 *                         details: [{ field: 'from' | 'to', message }] } }
 *
 *   - timeZone é o da clínica do profissional; professionalId e durationMinutes
 *     vêm do cadastro dele.
 *   - days traz todos os dias de from a to, em ordem, mesmo vazios. A rota
 *     (B4) calcula weekday e time e formata com offset.
 *   - Período inválido (API-D-12): from ou to fora do formato ou data que não
 *     existe (field = o parâmetro errado); from > to ou mais de 31 dias
 *     contando os extremos (field = 'from' ou 'to'). O texto é livre.
 *   - Id mal formado é profissional não encontrado. Nunca lança.
 *   - clock.now() é lido exatamente uma vez numa consulta com sucesso (no
 *     máximo uma nas falhas).
 *   - Não grava nada.
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import {
  createGetAvailability,
  type GetAvailabilityResult,
} from '../../src/application/get-availability'
import type { Repositories } from '../../src/application/ports/repositories'
import {
  ANA_FULL_DAY,
  ANA_ID,
  BRUNO_ID,
  UNKNOWN_ID,
  countingClock,
  instant,
  slotTimes,
  storeAppointment,
  testRepositories,
} from '../support/application'
import { TIME_ZONE } from '../support/fixtures'

let repositories: Repositories

beforeEach(() => {
  repositories = testRepositories()
})

function query(from: string, to: string, professionalId = ANA_ID) {
  const getAvailability = createGetAvailability({
    repositories,
    clock: countingClock(),
  })
  return getAvailability({ professionalId, from, to })
}

function daysOf(result: GetAvailabilityResult) {
  if (!result.ok) throw new Error(`Recusado: ${result.error.code}`)
  return result.days
}

describe('consultar disponibilidade', () => {
  it('devolve o profissional, o fuso, a duração, o período e os slots como instantes', async () => {
    const result = await query('2027-03-02', '2027-03-02')

    expect(result).toEqual({
      ok: true,
      professionalId: ANA_ID,
      timeZone: TIME_ZONE,
      durationMinutes: 30,
      from: '2027-03-02',
      to: '2027-03-02',
      days: [{ date: '2027-03-02', slots: expect.any(Array) }],
    })
    expect(daysOf(result)[0].slots[0]).toEqual({
      start: instant('2027-03-02', '08:00'),
      end: instant('2027-03-02', '08:30'),
    })
    expect(slotTimes(daysOf(result)[0])).toEqual(ANA_FULL_DAY)
  })

  it('traz todos os dias em ordem, com o fim de semana vazio', async () => {
    const days = daysOf(await query('2027-03-01', '2027-03-07'))

    expect(days.map((day) => [day.date, day.slots.length > 0])).toEqual([
      ['2027-03-01', true],
      ['2027-03-02', true],
      ['2027-03-03', true],
      ['2027-03-04', true],
      ['2027-03-05', true],
      ['2027-03-06', false],
      ['2027-03-07', false],
    ])
  })

  it.each([
    ['no passado', '2027-02-22', '2027-02-28', 7],
    ['com bloqueio da clínica', '2027-03-08', '2027-03-09', 2],
    ['com bloqueio do profissional', '2027-03-11', '2027-03-11', 1],
    ['além do horizonte', '2027-05-03', '2027-05-07', 5],
  ])('dias %s vêm vazios, sem erro', async (_case, from, to, count) => {
    const days = daysOf(await query(from, to))

    expect(days).toHaveLength(count)
    expect(days.flatMap((day) => day.slots)).toEqual([])
  })

  it('consultas marcadas no primeiro e no último dia do período tiram os slots', async () => {
    await storeAppointment(repositories, '2027-03-02', '08:00')
    await storeAppointment(repositories, '2027-03-04', '17:30')

    const days = daysOf(await query('2027-03-02', '2027-03-04'))

    expect(slotTimes(days[0])).toEqual(ANA_FULL_DAY.slice(1))
    expect(slotTimes(days[2])).toEqual(ANA_FULL_DAY.slice(0, -1))
  })

  it('consulta fora da grade tira todos os slots que ela ocupa', async () => {
    await storeAppointment(repositories, '2027-03-02', '09:10')

    const [day] = daysOf(await query('2027-03-02', '2027-03-02'))

    expect(slotTimes(day)).toEqual(
      ANA_FULL_DAY.filter((time) => !['09:00', '09:30'].includes(time)),
    )
  })

  it('consulta cancelada não ocupa o horário', async () => {
    const { id } = await storeAppointment(repositories, '2027-03-02', '09:00')
    await repositories.appointments.cancel(id, {
      cancelledAt: instant('2027-03-01', '07:00'),
      reason: 'Paciente pediu',
    })

    const [day] = daysOf(await query('2027-03-02', '2027-03-02'))

    expect(slotTimes(day)).toEqual(ANA_FULL_DAY)
  })

  it('consulta de outro profissional não ocupa o horário', async () => {
    await storeAppointment(repositories, '2027-03-02', '09:00', {
      professionalId: BRUNO_ID,
      minutes: 45,
    })

    const [day] = daysOf(await query('2027-03-02', '2027-03-02'))

    expect(slotTimes(day)).toEqual(ANA_FULL_DAY)
  })

  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['um id mal formado', 'abc'],
  ])('recusa %s com PROFESSIONAL_NOT_FOUND', async (_case, professionalId) => {
    const result = await query('2027-03-02', '2027-03-02', professionalId)

    expect(result).toEqual({
      ok: false,
      error: { code: 'PROFESSIONAL_NOT_FOUND' },
    })
  })

  it('aceita um período de 31 dias', async () => {
    const days = daysOf(await query('2027-03-01', '2027-03-31'))

    expect(days).toHaveLength(31)
  })

  it.each([
    ['from em outro formato', '01/03/2027', '2027-03-02', /^from$/],
    ['from que não existe', '2027-02-30', '2027-03-02', /^from$/],
    ['from vazio', '', '2027-03-02', /^from$/],
    ['to em outro formato', '2027-03-01', '07/03/2027', /^to$/],
    ['to que não existe', '2027-03-01', '2027-02-30', /^to$/],
    ['from depois de to', '2027-03-03', '2027-03-02', /^(from|to)$/],
    ['período de 32 dias', '2027-03-01', '2027-04-01', /^(from|to)$/],
  ])('recusa %s com VALIDATION_ERROR', async (_case, from, to, field) => {
    const result = await query(from, to)

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        details: [
          {
            field: expect.stringMatching(field),
            message: expect.any(String),
          },
        ],
      },
    })
  })

  it('lê o relógio uma única vez, mesmo com vários dias', async () => {
    const clock = countingClock()
    const getAvailability = createGetAvailability({ repositories, clock })

    await getAvailability({
      professionalId: ANA_ID,
      from: '2027-03-01',
      to: '2027-03-14',
    })

    expect(clock.reads).toBe(1)
  })
})
