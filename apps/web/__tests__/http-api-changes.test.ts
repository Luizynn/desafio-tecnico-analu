/**
 * Alterações pelo adaptador HTTP (R-T6). CA-406 (envio) e CA-410 a CA-415;
 * D-82, D-85, D-86 e D-87. Recusas e falhas: http-api-errors.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActionRefusedError } from '@/lib/api'
import { createHttpApi } from '@/lib/http-api'
import type { Action } from '@/lib/types'
import {
  apiRoutes,
  appointmentBody,
  BASE_URL,
  BRUNO_ID,
  CLINIC_ID,
  clinicBody,
  createFakeFetch,
  json,
  PAULA_ID,
  readRoutes,
  sentChanges,
  type Handler,
  type SentRequest,
} from './helpers/fake-fetch'

const NOW = new Date('2027-02-26T09:00:00-03:00')
const APPOINTMENT_URL = `${BASE_URL}/appointments/${PAULA_ID}`
const NEW_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001'
const SERVICE_30 = '77777777-7777-4777-8777-000000000001'
const NO_SERVICE = 'A clínica não tem um serviço de 30 minutos.'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

function setup(changes: Handler, reads?: Handler) {
  const server = createFakeFetch(apiRoutes(changes, reads))
  const api = createHttpApi({
    baseUrl: BASE_URL,
    clinicId: CLINIC_ID,
    fetch: server.fetch,
  })
  return { api, server }
}

/** O único pedido de alteração, só com os cabeçalhos que o CORS aceita. */
function onlyChange(server: { readonly requests: SentRequest[] }) {
  const changes = sentChanges(server)
  expect(changes).toHaveLength(1)
  const [request] = changes
  expect(
    [...request!.headers.keys()].filter(
      (name) => name !== 'accept' && name !== 'content-type',
    ),
  ).toEqual([])
  return request!
}

function expectJsonRequest(
  request: SentRequest,
  method: string,
  url: string,
  body: unknown,
) {
  expect(request.method).toBe(method)
  expect(request.url).toBe(url)
  expect(request.headers.get('content-type')).toBe('application/json')
  expect(JSON.parse(request.body ?? 'null')).toEqual(body)
}

/** A Paula Reis no modelo do front, com o que a resposta mudar. */
const paula = (overrides: Record<string, unknown> = {}) => ({
  id: PAULA_ID,
  patientName: 'Paula Reis',
  patientPhone: '',
  professionalId: appointmentBody().professionalId,
  start: '2027-03-01T12:00:00.000Z',
  durationMinutes: 30,
  status: 'confirmed',
  ...overrides,
})

describe('confirmar, realizada e não compareceu (CA-406, CA-410)', () => {
  it.each<[Action, string]>([
    ['confirm', 'confirmed'],
    ['mark_completed', 'completed'],
    ['mark_no_show', 'no_show'],
  ])(
    '%s manda o status %s, sem o "agora" do clique',
    async (action, status) => {
      const { api, server } = setup(() => json(appointmentBody({ status })))

      const result = await api.applyAppointmentAction(PAULA_ID, action, NOW)

      expectJsonRequest(
        onlyChange(server),
        'POST',
        `${APPOINTMENT_URL}/status`,
        { status },
      )
      expect(result).toEqual(paula({ status }))
    },
  )
})

describe('cancelar (CA-411)', () => {
  it('manda DELETE com o motivo fixo', async () => {
    const { api, server } = setup(() =>
      json(appointmentBody({ status: 'cancelled' })),
    )

    const result = await api.applyAppointmentAction(PAULA_ID, 'cancel', NOW)

    expectJsonRequest(onlyChange(server), 'DELETE', APPOINTMENT_URL, {
      reason: 'Cancelada pela recepção na agenda.',
    })
    expect(result).toEqual(paula({ status: 'cancelled' }))
  })
})

describe('desfazer o cancelamento (CA-412)', () => {
  it('manda POST sem corpo e devolve o status que a API restaurou', async () => {
    const { api, server } = setup(() =>
      json(appointmentBody({ status: 'confirmed' })),
    )

    const result = await api.undoCancellation!(PAULA_ID, NOW)

    const request = onlyChange(server)
    expect(request.method).toBe('POST')
    expect(request.url).toBe(`${APPOINTMENT_URL}/undo-cancellation`)
    expect(request.body).toBeNull()
    expect(result).toEqual(paula())
  })
})

describe('remarcar (CA-413)', () => {
  it('manda o instante em ISO UTC e devolve a consulta na data nova', async () => {
    const { api, server } = setup(() =>
      json(appointmentBody({ start: '2027-03-08T10:00:00-03:00' })),
    )

    const result = await api.applyAppointmentAction(
      PAULA_ID,
      'reschedule',
      NOW,
      { start: new Date('2027-03-08T10:00:00-03:00') },
    )

    expectJsonRequest(
      onlyChange(server),
      'POST',
      `${APPOINTMENT_URL}/reschedule`,
      { start: '2027-03-08T13:00:00.000Z' },
    )
    expect(result).toEqual(
      paula({
        start: '2027-03-08T13:00:00.000Z',
        status: 'awaiting_confirmation',
      }),
    )
  })
})

const LIA = {
  patientName: 'Lia Exemplo',
  professionalId: BRUNO_ID,
  date: '2027-03-02',
  time: '10:00',
}

const created = () =>
  json(
    appointmentBody({
      id: NEW_ID,
      professionalId: BRUNO_ID,
      patientName: 'Lia Exemplo',
      start: '2027-03-02T10:00:00-03:00',
      serviceId: SERVICE_30,
    }),
    201,
  )

describe('nova consulta (CA-414)', () => {
  it('manda o nome normalizado, o início em UTC e o serviço de 30 minutos', async () => {
    const { api, server } = setup(created)
    await api.listProfessionals()

    await api.createAppointment!(
      { ...LIA, patientName: '  Lia   Exemplo ' },
      NOW,
    )

    expectJsonRequest(onlyChange(server), 'POST', `${BASE_URL}/appointments`, {
      professionalId: BRUNO_ID,
      start: '2027-03-02T13:00:00.000Z',
      patientName: 'Lia Exemplo',
      serviceId: SERVICE_30,
    })
  })

  it('devolve a consulta com o UUID da API e 30 minutos', async () => {
    const { api } = setup(created)

    expect(await api.createAppointment!(LIA, NOW)).toEqual({
      id: NEW_ID,
      patientName: 'Lia Exemplo',
      patientPhone: '',
      professionalId: BRUNO_ID,
      start: '2027-03-02T13:00:00.000Z',
      durationMinutes: 30,
      status: 'awaiting_confirmation',
    })
  })

  it('com dois serviços de 30 minutos, vale o primeiro na ordem da API', async () => {
    const services = [
      { id: 'servico-60', name: 'Procedimento', durationMinutes: 60 },
      { id: 'servico-a', name: 'Encaixe', durationMinutes: 30 },
      { id: 'servico-b', name: 'Consulta', durationMinutes: 30 },
    ]
    const { api, server } = setup(
      created,
      readRoutes({ clinic: clinicBody({ services }) }),
    )

    await api.createAppointment!(LIA, NOW)

    expect(JSON.parse(onlyChange(server).body ?? '{}').serviceId).toBe(
      'servico-a',
    )
  })

  it('não confere conflito na tela: horário ocupado vai para a API decidir', async () => {
    const { api, server } = setup(created)
    await api.listAppointments('2027-03-01')

    await api.createAppointment!(
      {
        ...LIA,
        professionalId: appointmentBody().professionalId,
        date: '2027-03-01',
        time: '09:00',
      },
      NOW,
    )

    expect(sentChanges(server)).toHaveLength(1)
  })

  it.each([
    ['sem nome', { patientName: '   ' }, 'patient'],
    ['profissional desconhecido', { professionalId: 'x' }, 'professional'],
    ['num domingo', { date: '2027-03-07' }, 'date'],
    [
      'num horário que já passou',
      { date: '2027-02-26', time: '08:00' },
      'time',
    ],
  ])('%s, recusa sem enviar', async (_case, fields, field) => {
    const { api, server } = setup(created)

    const attempt = api.createAppointment!({ ...LIA, ...fields }, NOW)

    await expect(attempt).rejects.toBeInstanceOf(ActionRefusedError)
    await expect(attempt).rejects.toMatchObject({ field })
    expect(sentChanges(server)).toEqual([])
  })
})

describe('clínica sem serviço de 30 minutos (CA-415)', () => {
  it('recusa sem campo e sem nenhum POST', async () => {
    const services = [
      { id: 'servico-15', name: 'Retorno', durationMinutes: 15 },
    ]
    const { api, server } = setup(
      created,
      readRoutes({ clinic: clinicBody({ services }) }),
    )

    const error = await api.createAppointment!(LIA, NOW).catch(
      (e: unknown) => e,
    )

    expect(error).toBeInstanceOf(ActionRefusedError)
    expect(error).toMatchObject({ message: NO_SERVICE })
    expect((error as ActionRefusedError).field).toBeUndefined()
    expect(sentChanges(server)).toEqual([])
  })
})
