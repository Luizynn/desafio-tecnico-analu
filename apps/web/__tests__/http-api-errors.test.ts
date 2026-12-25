/**
 * Recusas e falhas da API real no adaptador (R-T8). CA-416 a CA-418; D-84.
 * A tela está em agenda-api-mode.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ActionRefusedError,
  LOAD_ERROR_MESSAGE,
  NOT_FOUND_MESSAGE,
  SAVE_ERROR_MESSAGE,
  UNDO_REFUSED_MESSAGE,
} from '@/lib/api'
import { createHttpApi, type HttpAgendaApi } from '@/lib/http-api'
import {
  apiError,
  apiRoutes,
  appointmentBody,
  BASE_URL,
  BRUNO_ID,
  CLINIC_ID,
  clinicBody,
  createFakeFetch,
  hang,
  json,
  PAULA_ID,
  readRoutes,
  sentChanges,
  type Handler,
} from './helpers/fake-fetch'

const NOW = new Date('2027-02-26T09:00:00-03:00')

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

const confirm = (api: HttpAgendaApi) =>
  api.applyAppointmentAction(PAULA_ID, 'confirm', NOW)
const cancel = (api: HttpAgendaApi) =>
  api.applyAppointmentAction(PAULA_ID, 'cancel', NOW)
const reschedule = (api: HttpAgendaApi, start = '2027-03-02T10:00') =>
  api.applyAppointmentAction(PAULA_ID, 'reschedule', NOW, {
    start: new Date(`${start}:00-03:00`),
  })
const undo = (api: HttpAgendaApi) => api.undoCancellation!(PAULA_ID, NOW)
const create = (api: HttpAgendaApi) =>
  api.createAppointment!(
    {
      patientName: 'Lia Exemplo',
      professionalId: BRUNO_ID,
      date: '2027-03-02',
      time: '10:00',
    },
    NOW,
  )

const CHANGES = [
  ['confirmar', confirm],
  ['cancelar', cancel],
  ['remarcar', reschedule],
  ['desfazer', undo],
  ['criar', create],
] as const

const rejectionOf = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('A promessa deveria ter rejeitado')
    },
    (error: unknown) => error as Error & { field?: string },
  )

/** Recusa: `ActionRefusedError` com o texto da API sem mudança e o campo. */
async function expectRefusal(
  promise: Promise<unknown>,
  message: string,
  field: string | undefined,
) {
  const error = await rejectionOf(promise)
  expect(error).toBeInstanceOf(ActionRefusedError)
  expect(error.message).toBe(message)
  expect(error.field).toBe(field)
}

/** Falha: um `Error` comum, que não é recusa. */
async function expectFailure(promise: Promise<unknown>, message: string) {
  const error = await rejectionOf(promise)
  expect(error).not.toBeInstanceOf(ActionRefusedError)
  expect(error.message).toBe(message)
}

// Sem ponto final, para provar que o texto passa sem mudança.
const API_TEXT = 'Texto que veio da API'

describe('recusas ao remarcar (CA-416)', () => {
  it.each([
    [422, 'TOO_SOON', 'time'],
    [422, 'OUTSIDE_WORKING_HOURS', 'time'],
    [422, 'SAME_START', 'time'],
    [409, 'SLOT_TAKEN', 'time'],
    [422, 'BEYOND_HORIZON', 'date'],
    [422, 'CLINIC_BLOCKED', 'date'],
    [422, 'PROFESSIONAL_BLOCKED', 'date'],
    [409, 'TRANSITION_NOT_ALLOWED', undefined],
    [409, 'CODIGO_NOVO', undefined],
    [422, 'CODIGO_NOVO', undefined],
  ])('%s %s vai para o campo %s', async (status, code, field) => {
    const { api } = setup(() => apiError(status, code, API_TEXT))

    await expectRefusal(reschedule(api), API_TEXT, field)
  })

  it.each([
    ['antes de hoje', '2027-02-25T10:00', 'date'],
    ['hoje', '2027-02-26T08:30', 'time'],
  ])('IN_THE_PAST com a data %s', async (_case, start, field) => {
    const { api } = setup(() => apiError(422, 'IN_THE_PAST', API_TEXT))

    await expectRefusal(reschedule(api, start), API_TEXT, field)
  })
})

describe('recusas ao criar (CA-416)', () => {
  it('VALIDATION_ERROR em patientName vai para o paciente', async () => {
    const { api } = setup(() =>
      apiError(400, 'VALIDATION_ERROR', 'Dados inválidos.', [
        { field: 'patientName', message: 'Informe patientName.' },
      ]),
    )

    await expectRefusal(create(api), 'Dados inválidos.', 'patient')
  })

  it.each([
    [404, 'PROFESSIONAL_NOT_FOUND', 'professional'],
    [409, 'SLOT_TAKEN', 'time'],
    [422, 'OUTSIDE_WORKING_HOURS', 'time'],
    [422, 'PROFESSIONAL_BLOCKED', 'date'],
  ])('%s %s vai para o campo %s', async (status, code, field) => {
    const { api } = setup(() => apiError(status, code, API_TEXT))

    await expectRefusal(create(api), API_TEXT, field)
  })
})

describe('recusas sem campo nas outras ações (CA-416, CA-417, CA-412)', () => {
  it.each([
    ['confirmar', confirm],
    ['cancelar', cancel],
  ])('%s com TRANSITION_NOT_ALLOWED', async (_name, run) => {
    const { api } = setup(() =>
      apiError(409, 'TRANSITION_NOT_ALLOWED', API_TEXT),
    )

    await expectRefusal(run(api), API_TEXT, undefined)
  })

  it.each(['UNDO_NOT_ALLOWED', 'SLOT_TAKEN'])(
    'desfazer com 409 %s é recusa com o texto da API',
    async (code) => {
      const { api } = setup(() => apiError(409, code, API_TEXT))

      const error = await rejectionOf(undo(api))

      expect(error).toBeInstanceOf(ActionRefusedError)
      expect(error.message).toBe(API_TEXT)
    },
  )
})

const notFound = () =>
  apiError(404, 'APPOINTMENT_NOT_FOUND', 'Consulta não encontrada.')

describe('consulta que não existe mais (CA-418, D-84 item 6)', () => {
  it.each([
    ['confirmar', confirm],
    ['cancelar', cancel],
    ['remarcar', reschedule],
  ])('%s falha como a API fake', async (_name, run) => {
    const { api, server } = setup(notFound)

    await expectFailure(run(api), NOT_FOUND_MESSAGE)
    expect(sentChanges(server)).toHaveLength(1)
  })

  it('no desfazer vira a recusa de sempre', async () => {
    const { api } = setup(notFound)

    await expectRefusal(undo(api), UNDO_REFUSED_MESSAGE, undefined)
  })
})

const offline: Handler = () => Promise.reject(new TypeError('Failed to fetch'))
const html = (status: number) => () => new Response('<h1>oi</h1>', { status })

describe('falhas nas alterações (CA-418)', () => {
  it.each<[string, Handler]>([
    ['rede fora', offline],
    ['500', () => apiError(500, 'INTERNAL_ERROR', 'Erro inesperado.')],
    ['502 em HTML', html(502)],
    ['200 que não é JSON', html(200)],
    ['409 que não é JSON', html(409)],
    ['200 fora do formato', () => json({ ok: true })],
    [
      '400 de outro campo',
      () =>
        apiError(400, 'VALIDATION_ERROR', 'Dados inválidos.', [
          { field: 'start', message: 'Informe start.' },
        ]),
    ],
  ])('%s é falha, e não recusa', async (_case, response) => {
    const { api, server } = setup(response)

    await expectFailure(confirm(api), SAVE_ERROR_MESSAGE)
    expect(sentChanges(server)).toHaveLength(1)
  })

  it.each(CHANGES)('%s com a rede fora', async (_name, run) => {
    const { api, server } = setup(offline)

    await expectFailure(run(api), SAVE_ERROR_MESSAGE)
    expect(sentChanges(server)).toHaveLength(1)
  })
})

describe('10 segundos sem resposta (CA-418)', () => {
  /** Anda o relógio e diz se a promessa já terminou aos 9,999 s e aos 10 s. */
  async function waitTenSeconds(run: () => Promise<unknown>) {
    vi.useRealTimers()
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    let settled = false
    let error: unknown
    void run().then(
      () => {
        settled = true
      },
      (reason: unknown) => {
        settled = true
        error = reason
      },
    )
    await vi.advanceTimersByTimeAsync(9_999)
    const before = settled
    await vi.advanceTimersByTimeAsync(1)
    return { before, after: settled, error }
  }

  function expectTimeout(
    outcome: Awaited<ReturnType<typeof waitTenSeconds>>,
    message: string,
  ) {
    expect(outcome).toMatchObject({ before: false, after: true })
    expect(outcome.error).not.toBeInstanceOf(ActionRefusedError)
    expect(outcome.error).toMatchObject({ message })
  }

  it.each(CHANGES)('%s desiste e falha', async (_name, run) => {
    const { api } = setup(hang)
    await api.listProfessionals()

    expectTimeout(await waitTenSeconds(() => run(api)), SAVE_ERROR_MESSAGE)
  })

  it('a leitura da clínica desiste e falha', async () => {
    const { api } = setup(hang, hang)

    expectTimeout(
      await waitTenSeconds(() => api.listProfessionals()),
      LOAD_ERROR_MESSAGE,
    )
  })

  it('a leitura da semana desiste e falha', async () => {
    const reads = readRoutes()
    const { api } = setup(hang, (request) =>
      request.url.includes('/appointments') ? hang(request) : reads(request),
    )
    await api.listProfessionals()

    expectTimeout(
      await waitTenSeconds(() => api.listAppointments('2027-03-01')),
      LOAD_ERROR_MESSAGE,
    )
  })
})

describe('falhas nas leituras (CA-418)', () => {
  const bad: [string, Handler][] = [
    ['rede fora', offline],
    ['corpo que não é JSON', html(200)],
    ['corpo fora do formato', () => json({ ok: true })],
  ]

  it.each(bad)('clínica: %s é erro de carga', async (_case, response) => {
    const { api } = setup(hang, response)

    await expectFailure(api.listProfessionals(), LOAD_ERROR_MESSAGE)
  })

  it.each(bad)('semana: %s é erro de carga', async (_case, response) => {
    const reads = readRoutes()
    const { api, server } = setup(hang, (request) =>
      request.url.includes('/appointments')
        ? response(request)
        : reads(request),
    )

    await expectFailure(api.listAppointments('2027-03-01'), LOAD_ERROR_MESSAGE)
    expect(server.requests.at(-1)?.url).toContain('?from=2027-03-01')
  })
})

describe('ids vão codificados na URL', () => {
  const ODD_ID = 'a/b?c d#e'
  const ENCODED = 'a%2Fb%3Fc%20d%23e'

  it.each<[string, (api: HttpAgendaApi) => Promise<unknown>, string]>([
    [
      'confirmar',
      (api) => api.applyAppointmentAction(ODD_ID, 'confirm', NOW),
      '/status',
    ],
    [
      'cancelar',
      (api) => api.applyAppointmentAction(ODD_ID, 'cancel', NOW),
      '',
    ],
    [
      'remarcar',
      (api) =>
        api.applyAppointmentAction(ODD_ID, 'reschedule', NOW, {
          start: new Date('2027-03-02T10:00:00-03:00'),
        }),
      '/reschedule',
    ],
    [
      'desfazer',
      (api) => api.undoCancellation!(ODD_ID, NOW),
      '/undo-cancellation',
    ],
  ])('id da consulta ao %s', async (_name, run, suffix) => {
    const { api, server } = setup(() => json(appointmentBody()))

    await run(api)

    expect(sentChanges(server).map(({ url }) => url)).toEqual([
      `${BASE_URL}/appointments/${ENCODED}${suffix}`,
    ])
  })

  it('id da clínica nas leituras', async () => {
    const server = createFakeFetch(() => json(clinicBody()))
    const api = createHttpApi({
      baseUrl: BASE_URL,
      clinicId: ODD_ID,
      fetch: server.fetch,
    })

    await api.getClinic()

    expect(server.urls()).toEqual([`${BASE_URL}/clinics/${ENCODED}`])
  })
})
