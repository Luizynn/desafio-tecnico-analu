/**
 * Caso de uso de cancelar (B3-T4). API-CA-15, 34, 35, 36, 37, 42; API-D-17.
 *
 * CONTRATO (para a B3-T5), em src/application/cancel-appointment.ts
 *
 *   createCancelAppointment({ repositories, clock }): CancelAppointment
 *   CancelAppointment = ({ appointmentId, reason }) =>
 *     Promise<CancelAppointmentResult>
 *
 *   { ok: true, appointment: Appointment, timeZone }
 *   { ok: false, error: { code: 'APPOINTMENT_NOT_FOUND' } }
 *   { ok: false, error: { code: 'TRANSITION_NOT_ALLOWED', message } } para
 *     consulta 'completed', que não muda (API-D-26)
 *
 *   - reason chega já aparado e com 3 a 200 caracteres (a B4 valida). O caso de
 *     uso grava como recebeu, em cancellationReason.
 *   - cancelledAt = instante do relógio.
 *   - Já cancelada: ok, com a consulta como estava (primeiro instante e motivo).
 *   - Consulta passada ou em andamento pode ser cancelada.
 *   - timeZone é o da clínica do profissional da consulta.
 *   - Id mal formado é consulta não encontrada.
 *   - clock.now() é lido exatamente uma vez num cancelamento que muda o estado
 *     (no máximo uma no repetido e no não encontrado).
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import { createBookAppointment } from '../../src/application/book-appointment'
import { createCancelAppointment } from '../../src/application/cancel-appointment'
import { createGetAvailability } from '../../src/application/get-availability'
import type { Repositories } from '../../src/application/ports/repositories'
import {
  ANA_FULL_DAY,
  ANA_ID,
  UNKNOWN_ID,
  countingClock,
  instant,
  slotTimes,
  storeAppointment,
  storedAppointments,
  testRepositories,
} from '../support/application'
import { NOW, TIME_ZONE } from '../support/fixtures'

const REASON = 'Paciente pediu para desmarcar'

let repositories: Repositories

beforeEach(() => {
  repositories = testRepositories()
})

function cancel(appointmentId: string, { reason = REASON, now = NOW } = {}) {
  const cancelAppointment = createCancelAppointment({
    repositories,
    clock: countingClock(now),
  })
  return cancelAppointment({ appointmentId, reason })
}

describe('cancelar', () => {
  it('devolve a consulta cancelada com o instante do relógio, o motivo e o fuso', async () => {
    const stored = await storeAppointment(repositories, '2027-03-02', '09:00')

    const result = await cancel(stored.id)

    const cancelled = {
      ...stored,
      status: 'cancelled' as const,
      cancelledAt: new Date(NOW),
      cancellationReason: REASON,
    }
    expect(result).toEqual({
      ok: true,
      appointment: cancelled,
      timeZone: TIME_ZONE,
    })
    expect(await storedAppointments(repositories)).toEqual([cancelled])
  })

  it('não mexe nas outras consultas', async () => {
    const first = await storeAppointment(repositories, '2027-03-02', '09:00')
    const second = await storeAppointment(repositories, '2027-03-02', '10:00')

    await cancel(first.id)

    expect((await storedAppointments(repositories))[1]).toEqual(second)
  })

  it('libera o horário na consulta de disponibilidade e para outra marcação', async () => {
    const stored = await storeAppointment(repositories, '2027-03-02', '09:00')
    const dependencies = { repositories, clock: countingClock() }

    await cancel(stored.id)

    const listed = await createGetAvailability(dependencies)({
      professionalId: ANA_ID,
      from: '2027-03-02',
      to: '2027-03-02',
    })
    if (!listed.ok) throw new Error(`Recusado: ${listed.error.code}`)
    expect(slotTimes(listed.days[0])).toEqual(ANA_FULL_DAY)

    const booked = await createBookAppointment(dependencies)({
      professionalId: ANA_ID,
      start: instant('2027-03-02', '09:00'),
      patientName: 'Rui Alves',
    })
    expect(booked.ok).toBe(true)
  })

  it('cancelar de novo devolve o mesmo resultado, com o primeiro instante e motivo', async () => {
    const stored = await storeAppointment(repositories, '2027-03-02', '09:00')
    const first = await cancel(stored.id)

    const second = await cancel(stored.id, {
      reason: 'Outro motivo',
      now: '2027-03-01T12:00:00-03:00',
    })

    expect(second).toEqual(first)
    expect(second).toMatchObject({
      ok: true,
      appointment: {
        cancelledAt: new Date(NOW),
        cancellationReason: REASON,
      },
    })
  })

  it('cancelar de novo não afeta quem remarcou o horário', async () => {
    const old = await storeAppointment(repositories, '2027-03-02', '09:00')
    await cancel(old.id)
    const current = await storeAppointment(
      repositories,
      '2027-03-02',
      '09:00',
      {
        patientName: 'Rui Alves',
      },
    )

    await cancel(old.id)

    expect(await repositories.appointments.findById(current.id)).toEqual(
      current,
    )
  })

  it.each([
    ['que já terminou', '2027-03-01T10:00:00-03:00'],
    ['em andamento', '2027-03-01T09:10:00-03:00'],
    ['de meses atrás', '2027-08-01T09:00:00-03:00'],
  ])('permite cancelar uma consulta %s', async (_case, now) => {
    const stored = await storeAppointment(repositories, '2027-03-01', '09:00')

    const result = await cancel(stored.id, { now })

    expect(result).toMatchObject({
      ok: true,
      appointment: { status: 'cancelled', cancelledAt: new Date(now) },
    })
  })

  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['um id mal formado', 'abc'],
  ])('recusa %s com APPOINTMENT_NOT_FOUND', async (_case, appointmentId) => {
    const result = await cancel(appointmentId)

    expect(result).toEqual({
      ok: false,
      error: { code: 'APPOINTMENT_NOT_FOUND' },
    })
  })

  it('lê o relógio uma única vez', async () => {
    const stored = await storeAppointment(repositories, '2027-03-02', '09:00')
    const clock = countingClock()
    const cancelAppointment = createCancelAppointment({ repositories, clock })

    await cancelAppointment({ appointmentId: stored.id, reason: REASON })

    expect(clock.reads).toBe(1)
  })
})

describe('cancelar com os status novos (API-CA-57, API-D-26)', () => {
  async function storedWith(status: 'confirmed' | 'completed' | 'no_show') {
    const { id, start } = await storeAppointment(
      repositories,
      '2027-03-02',
      '09:00',
    )
    await repositories.appointments.updateStatus(id, {
      from: 'scheduled',
      to: status,
      start,
    })
    return id
  }

  const MOMENTS = [
    ['no futuro', NOW],
    ['no passado', '2027-03-03T09:00:00-03:00'],
  ]

  it.each(
    (['confirmed', 'no_show'] as const).flatMap((status) =>
      MOMENTS.map(([when, now]) => [status, when!, now!] as const),
    ),
  )('cancela uma consulta %s %s', async (status, _when, now) => {
    const id = await storedWith(status)

    const result = await cancel(id, { now })

    expect(result).toMatchObject({
      ok: true,
      appointment: { status: 'cancelled' },
    })
  })

  it.each(MOMENTS)(
    'recusa uma consulta realizada %s e não muda nada',
    async (_when, now) => {
      const id = await storedWith('completed')
      const before = await repositories.appointments.findById(id)

      const result = await cancel(id, { now })

      expect<unknown>(result).toEqual({
        ok: false,
        error: {
          code: 'TRANSITION_NOT_ALLOWED',
          message: 'Consultas realizadas não podem ser alteradas.',
        },
      })
      expect(await repositories.appointments.findById(id)).toEqual(before)
    },
  )
})
