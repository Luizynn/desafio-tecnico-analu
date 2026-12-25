/**
 * POST /appointments/:id/reschedule (I3-T3). API-CA-60 e 61; API-D-27.
 *
 * CONTRATO para o engenheiro (I3-T4)
 *
 *   - Corpo { start }, no formato do `start` do POST /appointments.
 *   - 200 com a consulta no formato do POST e do DELETE.
 *   - 409 TRANSITION_NOT_ALLOWED e SLOT_TAKEN; 422 SAME_START e as demais
 *     regras da API-D-16.
 *   - `start` inválido ou ausente: 400 VALIDATION_ERROR com field 'start'.
 *   - Id inexistente ou mal formado: 404 APPOINTMENT_NOT_FOUND.
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
import type {
  Appointment,
  Repositories,
} from '../../../../src/application/ports/repositories'
import {
  ANA_ID,
  UNKNOWN_ID,
  storeAppointment,
  testRepositories,
} from '../../../support/application'
import { NOW } from '../../../support/fixtures'

let repositories: Repositories
/** Consulta da Ana em 2027-03-02 às 09:00. */
let stored: Appointment

beforeEach(async () => {
  repositories = testRepositories()
  stored = await storeAppointment(repositories, '2027-03-02', '09:00')
})

const app = () =>
  createApp({ repositories, clock: createFixedClock(new Date(NOW)) })

/** Sem `body`, o pedido vai sem corpo. */
function postReschedule(body: string | undefined, id = stored.id) {
  return app().request(`/appointments/${id}/reschedule`, {
    method: 'POST',
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body }),
  })
}

const reschedule = (start: string, id?: string) =>
  postReschedule(JSON.stringify({ start }), id)

const current = () => repositories.appointments.findById(stored.id)

async function slotTimes(date: string) {
  const response = await app().request(
    `/professionals/${ANA_ID}/availability?from=${date}&to=${date}`,
  )
  expect(response.status).toBe(200)
  const body = (await response.json()) as {
    days: { slots: { time: string }[] }[]
  }
  return body.days[0]!.slots.map((slot) => slot.time)
}

async function refusal(response: Response, status: number) {
  expect(response.status).toBe(status)
  const { error } = (await response.json()) as {
    error: { code: string; message: string }
  }
  expect(await current()).toEqual(stored)
  return error
}

describe('remarcar com sucesso (API-CA-60)', () => {
  it('responde 200 com a consulta completa no novo horário', async () => {
    await repositories.appointments.updateStatus(stored.id, {
      from: 'scheduled',
      to: 'confirmed',
      start: stored.start,
    })

    const response = await reschedule('2027-03-03T10:00:00-03:00')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      id: stored.id,
      professionalId: ANA_ID,
      patientName: 'Paula Reis',
      start: '2027-03-03T10:00:00-03:00',
      end: '2027-03-03T10:30:00-03:00',
      durationMinutes: 30,
      serviceId: null,
      status: 'scheduled',
      cancelledAt: null,
      cancellationReason: null,
      override: null,
    })
  })

  it('devolve o horário antigo à disponibilidade e tira o novo', async () => {
    expect(await slotTimes('2027-03-02')).not.toContain('09:00')
    expect(await slotTimes('2027-03-03')).toContain('10:00')

    expect((await reschedule('2027-03-03T10:00:00-03:00')).status).toBe(200)

    expect(await slotTimes('2027-03-02')).toContain('09:00')
    expect(await slotTimes('2027-03-03')).not.toContain('10:00')
  })

  it('aceita um horário que só se sobrepõe ao antigo dela', async () => {
    const response = await reschedule('2027-03-02T09:15:00-03:00')

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      start: '2027-03-02T09:15:00-03:00',
      end: '2027-03-02T09:45:00-03:00',
    })
  })

  it('aceita start em Z e responde no offset da clínica', async () => {
    const response = await reschedule('2027-03-03T13:00:00Z')

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      start: '2027-03-03T10:00:00-03:00',
    })
  })
})

describe('recusas (API-CA-61)', () => {
  it.each([
    ['em Z', '2027-03-02T12:00:00Z'],
    ['em outro offset', '2027-03-02T21:00:00+09:00'],
  ])('o mesmo instante %s dá 422 SAME_START', async (_case, start) => {
    expect(await refusal(await reschedule(start), 422)).toEqual({
      code: 'SAME_START',
      message: 'Escolha uma data ou um horário diferente do atual.',
    })
  })

  it('o horário de outra consulta dá 409 SLOT_TAKEN', async () => {
    await storeAppointment(repositories, '2027-03-02', '10:00')

    const response = await reschedule('2027-03-02T10:00:00-03:00')

    expect(await refusal(response, 409)).toEqual({
      code: 'SLOT_TAKEN',
      message: 'Horário já ocupado.',
    })
  })

  it('uma regra de horário dá 422 com o código dela', async () => {
    const response = await reschedule('2027-03-02T12:00:00-03:00')

    expect(await refusal(response, 422)).toEqual({
      code: 'OUTSIDE_WORKING_HOURS',
      message: 'Fora do horário de atendimento.',
    })
  })

  it('consulta cancelada dá 409 antes das regras de horário', async () => {
    await repositories.appointments.cancel(stored.id, {
      cancelledAt: new Date(NOW),
      reason: 'Paciente pediu para desmarcar',
    })
    stored = (await current())!

    const response = await reschedule('2027-02-01T09:00:00-03:00')

    expect(await refusal(response, 409)).toEqual({
      code: 'TRANSITION_NOT_ALLOWED',
      message: 'Consultas canceladas não podem ser alteradas.',
    })
  })
})

describe('entrada inválida (API-CA-61)', () => {
  it.each<[string, string | undefined]>([
    ['sem corpo', undefined],
    ['sem start', '{}'],
    ['start nulo', '{"start":null}'],
    ['start sem offset', '{"start":"2027-03-03T10:00:00"}'],
    ['start com segundos', '{"start":"2027-03-03T10:00:30-03:00"}'],
    ['start que não existe', '{"start":"2027-02-30T10:00:00-03:00"}'],
  ])('%s responde 400 apontando start', async (_case, body) => {
    const response = await postReschedule(body)

    expect(response.status).toBe(400)
    const { error } = (await response.json()) as {
      error: { code: string; details?: { field: string }[] }
    }
    expect(error.code).toBe('VALIDATION_ERROR')
    // Sem corpo não há objeto: o `field` sai vazio, como no POST.
    expect(error.details?.map(({ field }) => field)).toEqual([
      body === undefined ? '' : 'start',
    ])
    expect(await current()).toEqual(stored)
  })

  it('corpo que não é JSON responde 400', async () => {
    const error = await refusal(await postReschedule('remarcar'), 400)

    expect(error.code).toBe('VALIDATION_ERROR')
  })

  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['o id abc', 'abc'],
  ])('%s responde 404', async (_case, id) => {
    const response = await reschedule('2027-03-03T10:00:00-03:00', id)

    expect(await refusal(response, 404)).toEqual({
      code: 'APPOINTMENT_NOT_FOUND',
      message: 'Consulta não encontrada.',
    })
  })
})
