/**
 * Leituras do adaptador HTTP (R-T1). CA-405 a CA-409; D-82 e D-90.
 *
 * CONTRATO (R-T2): `createHttpApi({ baseUrl, clinicId, fetch })` de
 * `lib/http-api` devolve uma `AgendaApi` com `getClinic()`. Só o `fetch`
 * recebido é usado. A clínica é lida uma vez (inclusive com chamadas ao mesmo
 * tempo), antes de qualquer consulta; uma leitura que falhou não fica
 * guardada.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActionRefusedError, LOAD_ERROR_MESSAGE } from '@/lib/api'
import { createHttpApi } from '@/lib/http-api'
import {
  ANA_ID,
  BASE_URL,
  BRUNO_ID,
  CLINIC_ID,
  MARCOS_ID,
  PAULA_ID,
  appointmentBody,
  clinicBody,
  createFakeFetch,
  expectPlainGet,
  json,
  readRoutes,
  type Handler,
} from './helpers/fake-fetch'

afterEach(() => vi.unstubAllEnvs())

const CLINIC_URL = `${BASE_URL}/clinics/${CLINIC_ID}`
const weekUrl = (from: string, to: string) =>
  `${CLINIC_URL}/appointments?from=${from}&to=${to}`
const WEEK_URL = weekUrl('2027-03-01', '2027-03-07')

const PAULA = {
  id: PAULA_ID,
  patientName: 'Paula Reis',
  patientPhone: '',
  professionalId: ANA_ID,
  start: '2027-03-01T12:00:00.000Z',
  durationMinutes: 30,
  status: 'awaiting_confirmation',
}

function setup(handler: Handler = readRoutes(), baseUrl = BASE_URL) {
  const server = createFakeFetch(handler)
  const api = createHttpApi({
    baseUrl,
    clinicId: CLINIC_ID,
    fetch: server.fetch,
  })
  return { api, server }
}

describe('consultas da semana (CA-405)', () => {
  it('pede a clínica e depois os sete dias da semana, só com GET', async () => {
    const { api, server } = setup()

    await api.listAppointments('2027-03-01')

    expect(server.urls()).toEqual([CLINIC_URL, WEEK_URL])
    server.requests.forEach(expectPlainGet)
  })

  it('o fim da semana atravessa a virada do mês', async () => {
    const { api, server } = setup()

    await api.listAppointments('2027-03-29')

    expect(server.urls().at(-1)).toBe(weekUrl('2027-03-29', '2027-04-04'))
  })

  it('converte a Paula Reis para o modelo do front, sem campos a mais', async () => {
    const { api } = setup()

    const [paula, marcos] = await api.listAppointments('2027-03-01')

    expect(paula).toStrictEqual(PAULA)
    expect(marcos).toMatchObject({ id: MARCOS_ID, status: 'cancelled' })
  })

  it('usa a duração e o profissional que vêm da API', async () => {
    const { api } = setup(
      readRoutes({
        appointments: [
          appointmentBody({ professionalId: BRUNO_ID, durationMinutes: 45 }),
        ],
      }),
    )

    expect(await api.listAppointments('2027-03-01')).toStrictEqual([
      { ...PAULA, professionalId: BRUNO_ID, durationMinutes: 45 },
    ])
  })

  it.each(['UTC', 'Asia/Tokyo'])(
    'o resultado é o mesmo com o processo em TZ=%s',
    async (timeZone) => {
      vi.stubEnv('TZ', timeZone)
      const { api, server } = setup(
        readRoutes({
          appointments: [
            appointmentBody({ start: '2027-03-07T23:30:00-03:00' }),
          ],
        }),
      )

      const result = await api.listAppointments('2027-03-01')

      expect(server.urls().at(-1)).toBe(WEEK_URL)
      expect(result).toStrictEqual([
        { ...PAULA, start: '2027-03-08T02:30:00.000Z' },
      ])
    },
  )
})

describe('status e consultas que o front não entende (CA-406, CA-407)', () => {
  it('traduz os cinco status, na ordem em que vieram', async () => {
    const statuses = [
      'scheduled',
      'confirmed',
      'completed',
      'cancelled',
      'no_show',
    ]
    const { api } = setup(
      readRoutes({
        appointments: statuses.map((status, index) =>
          appointmentBody({ id: `id-${index}`, status }),
        ),
      }),
    )

    const result = await api.listAppointments('2027-03-01')

    expect(result.map((appointment) => appointment.status)).toEqual([
      'awaiting_confirmation',
      'confirmed',
      'completed',
      'cancelled',
      'no_show',
    ])
  })

  it.each([
    ['status desconhecido', { status: 'arquivada' }],
    ['start que não é data', { start: 'abc' }],
  ])('consulta com %s fica de fora e as outras voltam', async (_case, bad) => {
    const { api } = setup(
      readRoutes({
        appointments: [
          appointmentBody({ id: 'estranha', ...bad }),
          appointmentBody(),
        ],
      }),
    )

    expect(await api.listAppointments('2027-03-01')).toStrictEqual([PAULA])
  })
})

describe('start precisa dizer o fuso: ISO 8601 com Z ou offset (D-82)', () => {
  const read = (start: string) =>
    setup(
      readRoutes({
        appointments: [
          appointmentBody({ id: 'outra', start }),
          appointmentBody(),
        ],
      }),
    ).api.listAppointments('2027-03-01')

  describe.each(['America/Sao_Paulo', 'Asia/Tokyo'])('TZ=%s', (timeZone) => {
    beforeEach(() => {
      vi.stubEnv('TZ', timeZone)
    })

    it.each([
      '2027-03-01T09:00:00',
      '2027-03-01T09:00',
      '2027-03-01T09:00:00.000',
      '2027-03-01',
      'March 1, 2027 09:00:00',
    ])('%s fica de fora e as outras voltam', async (start) => {
      expect(await read(start)).toStrictEqual([PAULA])
    })

    it.each([
      '2027-03-01T12:00:00Z',
      '2027-03-01T12:00:00.000Z',
      '2027-03-01T09:00:00-03:00',
      '2027-03-01T12:00:00+00:00',
      '2027-03-01T21:00:00+09:00',
    ])('%s é aceito como o mesmo instante', async (start) => {
      expect(await read(start)).toStrictEqual([
        { ...PAULA, id: 'outra' },
        PAULA,
      ])
    })
  })
})

describe('profissionais e clínica (CA-402, D-82)', () => {
  it('profissionais vêm na ordem da API, só com id, nome e especialidade', async () => {
    const reversed = clinicBody().professionals.toReversed()
    const { api, server } = setup(
      readRoutes({ clinic: clinicBody({ professionals: reversed }) }),
    )

    expect(await api.listProfessionals()).toStrictEqual([
      { id: BRUNO_ID, name: 'Dr. Bruno Fictício', specialty: 'Dermatologia' },
      { id: ANA_ID, name: 'Dra. Ana Exemplo', specialty: 'Clínica geral' },
    ])
    expect(server.urls()).toEqual([CLINIC_URL])
    expectPlainGet(server.requests[0]!)
  })

  it('getClinic devolve o fuso e o relógio da API', async () => {
    const { api } = setup()

    expect(await api.getClinic()).toMatchObject({
      id: CLINIC_ID,
      timeZone: 'America/Sao_Paulo',
      now: '2027-02-26T09:00:00-03:00',
    })
  })

  it('a clínica é lida uma vez para várias semanas', async () => {
    const { api, server } = setup()

    await api.listProfessionals()
    await api.listAppointments('2027-03-01')
    await api.listAppointments('2027-03-08')

    expect(server.urls()).toEqual([
      CLINIC_URL,
      WEEK_URL,
      weekUrl('2027-03-08', '2027-03-14'),
    ])
  })

  it('chamadas ao mesmo tempo dividem a mesma leitura da clínica', async () => {
    const { api, server } = setup()

    await Promise.all([
      api.listProfessionals(),
      api.listAppointments('2027-03-01'),
      api.listAppointments('2027-03-08'),
    ])

    expect(server.urls().filter((url) => url === CLINIC_URL)).toHaveLength(1)
  })

  it('depois de uma falha na clínica, a chamada seguinte tenta de novo', async () => {
    let calls = 0
    const routes = readRoutes()
    const { api, server } = setup((request) => {
      calls += 1
      return calls === 1 ? json({}, 500) : routes(request)
    })

    await expect(api.listProfessionals()).rejects.toThrow(LOAD_ERROR_MESSAGE)

    expect(await api.listProfessionals()).toHaveLength(2)
    expect(server.urls()).toEqual([CLINIC_URL, CLINIC_URL])
  })

  it('barra final na URL não gera barra dupla nos pedidos', async () => {
    const { api, server } = setup(readRoutes(), `${BASE_URL}/`)

    await api.listAppointments('2027-03-01')

    expect(server.urls()).toEqual([CLINIC_URL, WEEK_URL])
  })
})

describe('clínica fora do fuso de São Paulo (CA-408)', () => {
  const manaus = () =>
    setup(readRoutes({ clinic: clinicBody({ timeZone: 'America/Manaus' }) }))

  it.each([
    [
      'listProfessionals',
      (api: ReturnType<typeof manaus>['api']) => api.listProfessionals(),
    ],
    [
      'listAppointments',
      (api: ReturnType<typeof manaus>['api']) =>
        api.listAppointments('2027-03-01'),
    ],
  ])('%s falha como carga, sem pedir consulta', async (_name, read) => {
    const { api, server } = manaus()

    const error = await read(api).then(
      () => null,
      (reason: unknown) => reason,
    )

    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(ActionRefusedError)
    expect((error as Error).message).toBe(LOAD_ERROR_MESSAGE)
    expect(server.urls()).toEqual([CLINIC_URL])
  })

  it('getClinic ainda devolve o fuso, para o aviso dizer o motivo', async () => {
    const { api } = manaus()

    expect(await api.getClinic()).toMatchObject({
      timeZone: 'America/Manaus',
    })
  })
})
