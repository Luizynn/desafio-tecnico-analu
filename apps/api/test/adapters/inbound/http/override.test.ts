/**
 * Encaixe no HTTP (B6-T3). API-CA-50; API-D-14, 16 e 22.
 *
 * CONTRATO para o engenheiro (B6-T4): no topo de
 * test/application/override.test.ts. Aqui:
 *   - POST com `override: { reason }` aceito: 201 e a consulta com
 *     `override: { reason, overriddenRules, at }`, sem campos a mais; `at` é o
 *     instante do relógio no offset da clínica.
 *   - `override.reason` inválido: 400 com `field: 'override.reason'`;
 *     `override` que não é objeto: 400 com `field: 'override'`.
 *   - O DELETE devolve o mesmo `override`.
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
import type { Repositories } from '../../../../src/application/ports/repositories'
import {
  ANA_FULL_DAY,
  ANA_ID,
  storeAppointment,
  storedAppointments,
  testRepositories,
} from '../../../support/application'
import { NOW } from '../../../support/fixtures'

interface AppointmentBody {
  id: string
  override: {
    reason: string
    overriddenRules: string[]
    at: string
  } | null
}

interface ErrorBody {
  error: {
    code: string
    message: string
    details?: { field: string; message: string }[]
  }
}

const REASON = 'Paciente com dor, atendimento após o expediente'
const AT_19H = '2027-03-02T19:00:00-03:00'

let repositories: Repositories

beforeEach(() => {
  repositories = testRepositories()
})

function testApp(now = NOW) {
  return createApp({ repositories, clock: createFixedClock(new Date(now)) })
}

/** Por padrão, um encaixe da Ana às 19:00; `undefined` retira o campo. */
function post(changes: Record<string, unknown> = {}, now = NOW) {
  return testApp(now).request('/appointments', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      professionalId: ANA_ID,
      start: AT_19H,
      patientName: 'Paula Reis',
      override: { reason: REASON },
      ...changes,
    }),
  })
}

/** Corpo de uma resposta que precisa ser 201. */
async function created(
  changes: Record<string, unknown> = {},
  now = NOW,
): Promise<AppointmentBody> {
  const response = await post(changes, now)
  expect(response.status).toBe(201)
  return (await response.json()) as AppointmentBody
}

async function errorOf(response: Response, status: number) {
  expect(response.status).toBe(status)
  return ((await response.json()) as ErrorBody).error
}

async function anaTimes(date: string) {
  const response = await testApp().request(
    `/professionals/${ANA_ID}/availability?from=${date}&to=${date}`,
  )
  expect(response.status).toBe(200)
  const body = (await response.json()) as {
    days: { slots: { time: string }[] }[]
  }
  return body.days[0]?.slots.map((slot) => slot.time)
}

describe('encaixe aceito (API-CA-50)', () => {
  it('responde 201 com o encaixe registrado', async () => {
    const response = await post()

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({
      start: AT_19H,
      end: '2027-03-02T19:30:00-03:00',
      status: 'scheduled',
      override: {
        reason: REASON,
        overriddenRules: ['OUTSIDE_WORKING_HOURS'],
        at: NOW,
      },
    })
  })

  it('devolve at no offset da clínica, sem milissegundos', async () => {
    const body = await created({}, '2027-03-01T11:15:42.500Z')

    expect(body.override?.at).toBe('2027-03-01T08:15:42-03:00')
  })

  it('no Recesso às 10:00, registra CLINIC_BLOCKED', async () => {
    const body = await created({ start: '2027-03-09T10:00:00-03:00' })

    expect(body.override?.overriddenRules).toEqual(['CLINIC_BLOCKED'])
  })

  it('devolve várias regras na ordem da API-D-16', async () => {
    repositories = testRepositories({
      from: '2027-03-09',
      to: '2027-03-09',
      reason: 'Exame',
    })

    const body = await created({ start: '2027-03-09T19:00:00-03:00' })

    expect(body.override?.overriddenRules).toEqual([
      'CLINIC_BLOCKED',
      'PROFESSIONAL_BLOCKED',
      'OUTSIDE_WORKING_HOURS',
    ])
  })

  it('num horário livre, devolve overriddenRules vazia', async () => {
    const body = await created({ start: '2027-03-02T09:00:00-03:00' })

    expect(body.override).toEqual({
      reason: REASON,
      overriddenRules: [],
      at: NOW,
    })
  })

  it('não deixa o cliente escolher as regras nem o instante', async () => {
    const body = await created({
      override: {
        reason: REASON,
        overriddenRules: [],
        at: '2020-01-01T00:00:00-03:00',
        by: 'Alguém',
      },
    })

    expect(body.override).toEqual({
      reason: REASON,
      overriddenRules: ['OUTSIDE_WORKING_HOURS'],
      at: NOW,
    })
  })

  it.each([
    ['3 caracteres', 'dor'],
    ['200 caracteres', 'a'.repeat(200)],
    ['200 caracteres mais espaços nas pontas', `  ${'a'.repeat(200)}  `],
  ])('aceita reason de %s, já aparado', async (_case, reason) => {
    const body = await created({ override: { reason } })

    expect(body.override?.reason).toBe(reason.trim())
  })

  it('o DELETE devolve o mesmo encaixe', async () => {
    const { id, override } = await created()

    const response = await testApp('2027-03-01T09:00:00-03:00').request(
      `/appointments/${id}`,
      {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: 'Paciente desmarcou' }),
      },
    )

    expect(response.status).toBe(200)
    expect(override).not.toBeNull()
    expect(((await response.json()) as AppointmentBody).override).toEqual(
      override,
    )
  })

  it('ocupa o horário na disponibilidade', async () => {
    // 11:45 termina no almoço: só entra por encaixe e cobre o slot das 11:30.
    await created({ start: '2027-03-02T11:45:00-03:00' })

    expect(await anaTimes('2027-03-02')).toEqual(
      ANA_FULL_DAY.filter((time) => time !== '11:30'),
    )
  })
})

describe('sem override', () => {
  it('às 19:00 é recusado com 422 OUTSIDE_WORKING_HOURS', async () => {
    const response = await post({ override: undefined })

    expect(await errorOf(response, 422)).toEqual({
      code: 'OUTSIDE_WORKING_HOURS',
      message: 'Fora do horário de atendimento.',
    })
    expect(await storedAppointments(repositories)).toEqual([])
  })

  it('a consulta comum continua com override null', async () => {
    const body = await created({
      start: '2027-03-02T09:00:00-03:00',
      override: undefined,
    })

    expect(body.override).toBeNull()
  })
})

describe('override inválido é 400 e não grava', () => {
  it.each<[string, unknown, string]>([
    ['sem reason', {}, 'override.reason'],
    ['com reason null', { reason: null }, 'override.reason'],
    ['com reason numérico', { reason: 12345 }, 'override.reason'],
    ['com reason vazio', { reason: '' }, 'override.reason'],
    ['com reason só de espaços', { reason: '     ' }, 'override.reason'],
    ['com reason de 2 caracteres', { reason: 'ab' }, 'override.reason'],
    [
      'com 2 caracteres depois de aparar',
      { reason: '  ab  ' },
      'override.reason',
    ],
    [
      'com reason de 201 caracteres',
      { reason: 'a'.repeat(201) },
      'override.reason',
    ],
    ['texto', 'Paciente com dor', 'override'],
    ['número', 1, 'override'],
    ['booleano', true, 'override'],
    ['lista', [], 'override'],
  ])('override %s', async (_case, override, expectedField) => {
    // Horário livre: só o override pode causar a recusa.
    const response = await post({
      start: '2027-03-02T09:00:00-03:00',
      override,
    })

    const error = await errorOf(response, 400)
    expect(error.code).toBe('VALIDATION_ERROR')
    expect(error.details?.map((detail) => detail.field)).toEqual([
      expectedField,
    ])
    expect(await storedAppointments(repositories)).toEqual([])
  })
})

describe('o que o encaixe nunca ignora', () => {
  it('horário ocupado é 409 SLOT_TAKEN', async () => {
    await storeAppointment(repositories, '2027-03-02', '19:00')

    const response = await post()

    expect(await errorOf(response, 409)).toEqual({
      code: 'SLOT_TAKEN',
      message: 'Horário já ocupado.',
    })
    expect(await storedAppointments(repositories)).toHaveLength(1)
  })

  it('um segundo encaixe no mesmo horário é 409 SLOT_TAKEN', async () => {
    await created()

    const response = await post()

    expect((await errorOf(response, 409)).code).toBe('SLOT_TAKEN')
    expect(await storedAppointments(repositories)).toHaveLength(1)
  })

  it('no passado é 422 IN_THE_PAST', async () => {
    const response = await post({ start: '2027-02-26T19:00:00-03:00' })

    expect(await errorOf(response, 422)).toEqual({
      code: 'IN_THE_PAST',
      message: 'Horário já passou.',
    })
    expect(await storedAppointments(repositories)).toEqual([])
  })
})
