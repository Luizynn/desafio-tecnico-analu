/**
 * Caso de uso de desfazer o cancelamento (I5-T1). API-CA-58 e 59; API-D-28.
 *
 * CONTRATO (para a I5-T2), em src/application/undo-cancellation.ts
 *
 *   createUndoCancellation({ repositories }): UndoCancellation
 *   UndoCancellation = ({ appointmentId }) => Promise<UndoCancellationResult>
 *
 *   { ok: true, appointment: Appointment, timeZone }
 *   { ok: false, error: { code: 'APPOINTMENT_NOT_FOUND' } }
 *   { ok: false, error: { code: 'UNDO_NOT_ALLOWED',
 *                         message: 'Este cancelamento não pode mais ser desfeito.' } }
 *   { ok: false, error: { code: 'SLOT_TAKEN', message: 'Horário já ocupado.' } }
 *
 *   - Não recebe relógio: desfazer não confere data nem regra de horário. Quem
 *     protege o horário é a constraint (AppointmentConflictError).
 *   - A porta ganha appointments.undoCancellation(id) (contrato no topo de
 *     test/adapters/outbound/repository-contract.ts). Com `null`, o caso de uso
 *     separa consulta inexistente de cancelamento que não se desfaz.
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import { createCancelAppointment } from '../../src/application/cancel-appointment'
import type { Repositories } from '../../src/application/ports/repositories'
import { createUndoCancellation } from '../../src/application/undo-cancellation'
import {
  UNKNOWN_ID,
  countingClock,
  storeAppointment,
  testRepositories,
} from '../support/application'
import { TIME_ZONE } from '../support/fixtures'

const NOT_ALLOWED = {
  ok: false,
  error: {
    code: 'UNDO_NOT_ALLOWED',
    message: 'Este cancelamento não pode mais ser desfeito.',
  },
}

let repositories: Repositories

beforeEach(() => {
  repositories = testRepositories()
})

const undo = (appointmentId: string, using = repositories) =>
  createUndoCancellation({ repositories: using })({ appointmentId })

const cancel = (appointmentId: string) =>
  createCancelAppointment({ repositories, clock: countingClock() })({
    appointmentId,
    reason: 'Paciente pediu para desmarcar',
  })

const find = (id: string) => repositories.appointments.findById(id)

async function stored(
  status: 'scheduled' | 'confirmed' | 'completed' | 'no_show' = 'scheduled',
  date = '2027-03-02',
) {
  const { id, start } = await storeAppointment(repositories, date, '09:00')
  if (status !== 'scheduled')
    await repositories.appointments.updateStatus(id, {
      from: 'scheduled',
      to: status,
      start,
    })
  return (await find(id))!
}

describe('desfazer o cancelamento (API-CA-58)', () => {
  it.each(['scheduled', 'confirmed', 'no_show'] as const)(
    'devolve a consulta %s como era antes de cancelar, com o fuso',
    async (status) => {
      const before = await stored(status)
      await cancel(before.id)

      const result = await undo(before.id)

      expect<unknown>(result).toEqual({
        ok: true,
        appointment: before,
        timeZone: TIME_ZONE,
      })
      expect(await find(before.id)).toEqual(before)
    },
  )

  it('o segundo cancelamento não troca o status que o desfazer devolve', async () => {
    const before = await stored('confirmed')
    await cancel(before.id)
    await cancel(before.id)

    expect(await undo(before.id)).toMatchObject({
      ok: true,
      appointment: { status: 'confirmed' },
    })
  })

  it('depois de desfazer, um novo cancelamento guarda o status novo', async () => {
    const { id, start } = await stored('scheduled')
    await cancel(id)
    await undo(id)
    await repositories.appointments.updateStatus(id, {
      from: 'scheduled',
      to: 'confirmed',
      start,
    })
    await cancel(id)

    expect(await undo(id)).toMatchObject({
      ok: true,
      appointment: { status: 'confirmed' },
    })
  })

  it('volta uma consulta que as regras de horário recusariam hoje', async () => {
    // Passada em relação ao NOW das fixtures e em dia de bloqueio da Ana.
    const before = await stored('scheduled', '2027-02-10')
    const blocked = await stored('scheduled', '2027-03-11')
    await cancel(before.id)
    await cancel(blocked.id)

    expect(await undo(before.id)).toMatchObject({ ok: true })
    expect(await undo(blocked.id)).toMatchObject({ ok: true })
  })
})

describe('cancelamento que não se desfaz (API-CA-58)', () => {
  it('recusa a segunda vez e não muda a consulta', async () => {
    const before = await stored('confirmed')
    await cancel(before.id)
    await undo(before.id)

    expect<unknown>(await undo(before.id)).toEqual(NOT_ALLOWED)
    expect(await find(before.id)).toEqual(before)
  })

  it.each(['scheduled', 'confirmed', 'completed', 'no_show'] as const)(
    'recusa uma consulta %s, que não está cancelada',
    async (status) => {
      const before = await stored(status)

      expect<unknown>(await undo(before.id)).toEqual(NOT_ALLOWED)
      expect(await find(before.id)).toEqual(before)
    },
  )

  it('recusa uma cancelada sem status anterior guardado', async () => {
    const { id } = await stored()
    await cancel(id)
    // O repositório em memória sempre guarda o status; a cancelada sem ele
    // (como a do seed) é o repositório devolver `null`.
    const withoutPrevious: Repositories = {
      ...repositories,
      appointments: {
        ...repositories.appointments,
        undoCancellation: async () => null,
      },
    }

    expect<unknown>(await undo(id, withoutPrevious)).toEqual(NOT_ALLOWED)
  })

  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['um id mal formado', 'abc'],
  ])('recusa %s com APPOINTMENT_NOT_FOUND', async (_case, id) => {
    expect(await undo(id)).toEqual({
      ok: false,
      error: { code: 'APPOINTMENT_NOT_FOUND' },
    })
  })
})

describe('horário ocupado por outra (API-CA-59)', () => {
  it('recusa com SLOT_TAKEN e mantém a consulta cancelada com o motivo', async () => {
    const before = await stored('confirmed')
    await cancel(before.id)
    const cancelled = await find(before.id)
    await storeAppointment(repositories, '2027-03-02', '09:00')

    expect<unknown>(await undo(before.id)).toEqual({
      ok: false,
      error: { code: 'SLOT_TAKEN', message: 'Horário já ocupado.' },
    })
    expect(await find(before.id)).toEqual(cancelled)
  })

  it('guarda o status anterior para quando o horário liberar', async () => {
    const before = await stored('confirmed')
    await cancel(before.id)
    const other = await storeAppointment(repositories, '2027-03-02', '09:00')
    await undo(before.id)
    await cancel(other.id)

    expect(await undo(before.id)).toMatchObject({
      ok: true,
      appointment: { status: 'confirmed' },
    })
  })
})
