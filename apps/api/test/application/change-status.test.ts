/**
 * Caso de uso de mudar o status (I2-T3). API-CA-55, API-CA-56 e API-D-25.
 *
 * CONTRATO, em src/application/change-status.ts
 *
 *   createChangeStatus({ repositories, clock }): ChangeStatus
 *   ChangeStatus = ({ appointmentId, status }) => Promise<
 *     | { ok: true, appointment, timeZone }
 *     | { ok: false, error: { code: 'APPOINTMENT_NOT_FOUND' } }
 *     | { ok: false, error: { code: 'TRANSITION_NOT_ALLOWED', message } }>
 *
 *   - A regra é `statusChangeRefusal` com `clock.now()`.
 *   - Grava com `appointments.updateStatus(id, { from, to })`, `from` sendo o
 *     status que a regra conferiu. Se vier `null`, lê de novo e aplica a regra
 *     ao que achou: recusa com o motivo certo ou, se ainda for permitido,
 *     tenta outra vez.
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import { createChangeStatus } from '../../src/application/change-status'
import type {
  Appointment,
  Repositories,
} from '../../src/application/ports/repositories'
import type { TargetStatus } from '../../src/domain/transitions'
import {
  UNKNOWN_ID,
  countingClock,
  storeAppointment,
  testRepositories,
} from '../support/application'
import { TIME_ZONE } from '../support/fixtures'

const BEFORE = '2027-03-02T07:00:00-03:00'
const AFTER = '2027-03-02T10:00:00-03:00'

let repositories: Repositories
/** Consulta da Ana em 2027-03-02 às 09:00, aguardando confirmação. */
let stored: Appointment

beforeEach(async () => {
  repositories = testRepositories()
  stored = await storeAppointment(repositories, '2027-03-02', '09:00')
})

function change(
  status: TargetStatus,
  { now = BEFORE, id = stored.id, using = repositories } = {},
) {
  return createChangeStatus({
    repositories: using,
    clock: countingClock(now),
  })({ appointmentId: id, status })
}

const current = () => repositories.appointments.findById(stored.id)

const refused = (message: string) => ({
  ok: false as const,
  error: { code: 'TRANSITION_NOT_ALLOWED' as const, message },
})

/** Faz `meanwhile` acontecer logo depois da primeira leitura da consulta. */
function changedAfterReading(meanwhile: () => Promise<unknown>): Repositories {
  let reads = 0
  return {
    ...repositories,
    appointments: {
      ...repositories.appointments,
      async findById(id) {
        const found = await repositories.appointments.findById(id)
        if (++reads === 1) await meanwhile()
        return found
      },
    },
  }
}

describe('mudar o status', () => {
  it.each<[TargetStatus, string]>([
    ['confirmed', BEFORE],
    ['completed', AFTER],
    ['no_show', AFTER],
  ])('grava %s e devolve a consulta com o fuso', async (status, now) => {
    const result = await change(status, { now })

    const expected = { ...stored, status }
    expect(result).toEqual({
      ok: true,
      appointment: expected,
      timeZone: TIME_ZONE,
    })
    expect(await current()).toEqual(expected)
  })

  it('recusa pela regra com o relógio da API e não muda nada', async () => {
    expect(await change('completed', { now: BEFORE })).toEqual(
      refused('A consulta ainda não começou.'),
    )
    expect(await current()).toEqual(stored)
  })

  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['um id mal formado', 'abc'],
  ])('%s é consulta não encontrada', async (_case, id) => {
    expect(await change('confirmed', { id })).toEqual({
      ok: false,
      error: { code: 'APPOINTMENT_NOT_FOUND' },
    })
  })
})

describe('outra mudança entre a leitura e a gravação (API-D-25, item 6)', () => {
  it('cancelada no meio: recusa como cancelada e continua cancelada', async () => {
    const using = changedAfterReading(() =>
      repositories.appointments.cancel(stored.id, {
        cancelledAt: new Date(BEFORE),
        reason: 'Paciente pediu para desmarcar',
      }),
    )

    expect(await change('confirmed', { using })).toEqual(
      refused('Consultas canceladas não podem ser alteradas.'),
    )
    expect(await current()).toMatchObject({ status: 'cancelled' })
  })

  it('falta registrada no meio: recusa realizada com o motivo da falta', async () => {
    const using = changedAfterReading(() =>
      repositories.appointments.updateStatus(stored.id, {
        from: 'scheduled',
        to: 'no_show',
      }),
    )

    expect(await change('completed', { now: AFTER, using })).toEqual(
      refused('A falta já foi registrada.'),
    )
    expect(await current()).toMatchObject({ status: 'no_show' })
  })

  it('confirmada no meio: realizada ainda vale e é gravada', async () => {
    const using = changedAfterReading(() =>
      repositories.appointments.updateStatus(stored.id, {
        from: 'scheduled',
        to: 'confirmed',
      }),
    )

    const result = await change('completed', { now: AFTER, using })

    expect(result).toMatchObject({ ok: true })
    expect(await current()).toMatchObject({ status: 'completed' })
  })
})
