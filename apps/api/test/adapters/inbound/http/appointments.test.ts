/**
 * POST /appointments (B4-T3). API-CA-05, 16, 18, 19, 21, 29 a 33; API-D-11, 14,
 * 15 e 16. O DELETE e o fluxo com Postgres estão em cancel.test.ts.
 *
 * CONTRATO para o engenheiro (B4-T4)
 *
 * `routes/appointments.ts`
 *   - `appointmentRoutes(bookAppointment, cancelAppointment): Hono`, com
 *     `POST /appointments` e `DELETE /appointments/:id`. A rota valida, chama o
 *     caso de uso e formata a saída; regra nenhuma mora aqui.
 *   - Corpo que não é JSON é 400 `VALIDATION_ERROR`, nunca 500. Cada detalhe
 *     desse caso tem `field` vazio (problema no corpo inteiro), assim como o de
 *     um JSON que não é objeto.
 *   - POST aceito: 201, `Location: /appointments/{id}` e a consulta no formato
 *     abaixo.
 *   - DELETE aceito: 200 com a consulta no MESMO formato.
 *
 * Formato da consulta (um só, para POST e DELETE), sem campos a mais:
 *   { id, professionalId, patientName, start, end, durationMinutes, serviceId,
 *     status, cancelledAt, cancellationReason, override }
 *   - `start`, `end` e `cancelledAt`: ISO 8601 com o offset da clínica, sem
 *     milissegundos e nunca `Z` (API-D-14, item 6).
 *   - `serviceId` e `override` são `null` até as fases B5 e B6.
 *
 * `schemas.ts`
 *   - Corpo do POST: `professionalId` (texto; id mal formado é 404, não 400),
 *     `start` (ISO 8601 com offset ou `Z`, data real, segundos e milissegundos
 *     zerados; entregue ao caso de uso como `Date`) e `patientName` (aparado,
 *     de 1 a 120 caracteres). Campos desconhecidos são ignorados.
 *   - Corpo do DELETE: `reason` (aparado, de 3 a 200 caracteres). Sem corpo,
 *     o erro aponta `reason`, como em `{}`.
 *   - Params do DELETE: `id` é qualquer texto.
 *
 * `errors.ts`
 *   - O tradutor central já cobre os status, os textos e o 500. Só muda se a
 *     rota precisar de ajuda para o 400 do corpo que não é JSON; o envelope
 *     continua montado só lá.
 *
 * `app.ts`
 *   - `createApp` monta `createBookAppointment` e `createCancelAppointment` com
 *     as mesmas portas e registra `appointmentRoutes` com `app.route`.
 */
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
import { createMemoryRepositories } from '../../../../src/adapters/outbound/memory'
import { AppointmentConflictError } from '../../../../src/application/errors'
import type { Repositories } from '../../../../src/application/ports/repositories'
import {
  ANA_FULL_DAY,
  ANA_ID,
  BRUNO_ID,
  UNKNOWN_ID,
  instant,
  storeAppointment,
  storedAppointments,
  testRepositories,
} from '../../../support/application'
import { NOW, ana, testClinic } from '../../../support/fixtures'

interface AppointmentBody {
  id: string
  professionalId: string
  patientName: string
  start: string
  end: string
  durationMinutes: number
  serviceId: string | null
  status: string
  cancelledAt: string | null
  cancellationReason: string | null
  override: null
}

interface ErrorBody {
  error: {
    code: string
    message: string
    details?: { field: string; message: string }[]
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const VALID_BODY = {
  professionalId: ANA_ID,
  start: '2027-03-02T09:00:00-03:00',
  patientName: 'Paula Reis',
}

let repositories: Repositories

beforeEach(() => {
  repositories = testRepositories()
})

function testApp(now = NOW) {
  return createApp({ repositories, clock: createFixedClock(new Date(now)) })
}

/** Envia o texto como corpo, sem passar por `JSON.stringify`. */
function postText(text: string, now = NOW) {
  return testApp(now).request('/appointments', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: text,
  })
}

/** `changes` troca campos do corpo válido; `undefined` retira o campo. */
function post(changes: Record<string, unknown> = {}, now = NOW) {
  return postText(JSON.stringify({ ...VALID_BODY, ...changes }), now)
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
  expect(response.headers.get('content-type')).toContain('application/json')
  return ((await response.json()) as ErrorBody).error
}

/** 400 `VALIDATION_ERROR`; devolve os campos apontados em `details`. */
async function invalidFields(response: Response): Promise<string[]> {
  const error = await errorOf(response, 400)
  expect(error.code).toBe('VALIDATION_ERROR')
  expect(error.message).toBe('Dados inválidos.')
  expect(error.details).toBeArray()
  return [...new Set(error.details?.map((detail) => detail.field))].sort()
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

describe('marcar com sucesso (API-CA-29)', () => {
  it('responde 201 com o corpo completo da consulta', async () => {
    const response = await post()

    expect(response.status).toBe(201)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(await response.json()).toEqual({
      id: expect.stringMatching(UUID),
      professionalId: ANA_ID,
      patientName: 'Paula Reis',
      start: '2027-03-02T09:00:00-03:00',
      end: '2027-03-02T09:30:00-03:00',
      durationMinutes: 30,
      serviceId: null,
      status: 'scheduled',
      cancelledAt: null,
      cancellationReason: null,
      override: null,
    })
  })

  it('aponta a consulta criada no cabeçalho Location', async () => {
    const response = await post()

    expect(response.status).toBe(201)
    const { id } = (await response.json()) as AppointmentBody
    expect(response.headers.get('location')).toBe(`/appointments/${id}`)
  })

  it('grava a consulta com o id devolvido', async () => {
    const { id } = await created()

    expect(await storedAppointments(repositories)).toEqual([
      expect.objectContaining({
        id,
        patientName: 'Paula Reis',
        start: instant('2027-03-02', '09:00'),
        end: instant('2027-03-02', '09:30'),
        status: 'scheduled',
      }),
    ])
  })

  it('tira o horário marcado da disponibilidade', async () => {
    await created()

    expect(await anaTimes('2027-03-02')).toEqual(
      ANA_FULL_DAY.filter((time) => time !== '09:00'),
    )
  })

  it('usa a duração do profissional escolhido', async () => {
    const body = await created({ professionalId: BRUNO_ID })

    expect(body).toMatchObject({
      professionalId: BRUNO_ID,
      end: '2027-03-02T09:45:00-03:00',
      durationMinutes: 45,
    })
  })

  it('aceita início fora da grade e tira os slots sobrepostos (API-CA-05)', async () => {
    const body = await created({ start: '2027-03-02T08:10:00-03:00' })

    expect(body.end).toBe('2027-03-02T08:40:00-03:00')
    expect(await anaTimes('2027-03-02')).toEqual(
      ANA_FULL_DAY.filter((time) => !['08:00', '08:30'].includes(time)),
    )
  })

  it.each([
    ['exatamente agora + 120 minutos', '2027-03-01T09:00:00-03:00'],
    ['no último dia do horizonte', '2027-04-30T17:30:00-03:00'],
    ['logo depois do bloqueio de meio período', '2027-03-10T16:00:00-03:00'],
    ['terminando no começo do almoço', '2027-03-02T11:30:00-03:00'],
  ])('aceita um horário %s', async (_case, start) => {
    const body = await created({ start })

    expect(body.start).toBe(start)
  })

  it('ignora campos desconhecidos do corpo', async () => {
    const body = await created({
      id: UNKNOWN_ID,
      status: 'cancelled',
      end: '2027-03-02T18:00:00-03:00',
      durationMinutes: 90,
      cpf: '000.000.000-00',
    })

    expect(body.id).not.toBe(UNKNOWN_ID)
    expect(body).toMatchObject({
      status: 'scheduled',
      end: '2027-03-02T09:30:00-03:00',
      durationMinutes: 30,
    })
    expect(body).not.toHaveProperty('cpf')
  })

  it('tira os espaços das pontas do nome do paciente', async () => {
    const body = await created({ patientName: '  Paula Reis  ' })

    expect(body.patientName).toBe('Paula Reis')
    expect((await storedAppointments(repositories))[0]?.patientName).toBe(
      'Paula Reis',
    )
  })

  it.each([
    ['1 caractere', 'P'],
    ['120 caracteres', 'a'.repeat(120)],
    ['120 caracteres mais espaços nas pontas', `  ${'a'.repeat(120)}  `],
  ])('aceita um nome de %s', async (_case, patientName) => {
    const body = await created({ patientName })

    expect(body.patientName).toBe(patientName.trim())
  })
})

describe('o mesmo instante com offsets diferentes (API-CA-33)', () => {
  it.each([
    ['-03:00', '2027-03-02T09:00:00-03:00'],
    ['Z', '2027-03-02T12:00:00Z'],
    ['+09:00', '2027-03-02T21:00:00+09:00'],
    ['milissegundos zerados', '2027-03-02T09:00:00.000-03:00'],
  ])(
    'start com %s marca às 09:00 da clínica e responde em -03:00',
    async (_case, start) => {
      const body = await created({ start })

      expect(body.start).toBe('2027-03-02T09:00:00-03:00')
      expect(body.end).toBe('2027-03-02T09:30:00-03:00')
      expect((await storedAppointments(repositories))[0]?.start).toEqual(
        instant('2027-03-02', '09:00'),
      )
    },
  )

  it.each([
    ['-03:00', '2027-03-02T09:00:00-03:00'],
    ['+09:00', '2027-03-02T21:00:00+09:00'],
  ])(
    'marcado em Z, repetir o instante com %s é SLOT_TAKEN',
    async (_case, start) => {
      await created({ start: '2027-03-02T12:00:00Z' })

      const response = await post({ start })

      expect((await errorOf(response, 409)).code).toBe('SLOT_TAKEN')
      expect(await storedAppointments(repositories)).toHaveLength(1)
    },
  )
})

describe('fuso do processo', () => {
  const originalTimeZone = process.env.TZ

  afterAll(() => {
    // O `bun test` roda em UTC quando `TZ` não vem definida.
    process.env.TZ = originalTimeZone ?? 'Etc/UTC'
  })

  it.each([
    ['UTC', 0],
    ['Asia/Tokyo', -540],
    ['America/New_York', 300],
  ])(
    'responde no offset da clínica com o processo em %s',
    async (timeZone, offset) => {
      process.env.TZ = timeZone
      // Garante que a troca de fuso valeu, para o teste não passar em branco.
      expect(new Date('2027-03-01T12:00:00Z').getTimezoneOffset()).toBe(offset)

      const body = await created({ start: '2027-03-02T12:00:00Z' })

      expect(body.start).toBe('2027-03-02T09:00:00-03:00')
      expect(body.end).toBe('2027-03-02T09:30:00-03:00')
    },
  )
})

describe('recusa de regra sem gravar (API-CA-30)', () => {
  const EXAM = {
    from: '2027-03-12',
    to: '2027-03-12',
    start: '10:15',
    end: '11:00',
    reason: 'Exame',
  }

  const OUTSIDE = [
    'OUTSIDE_WORKING_HOURS',
    'Fora do horário de atendimento.',
  ] as const
  const PAST = ['IN_THE_PAST', 'Horário já passou.'] as const
  const TOO_SOON = [
    'TOO_SOON',
    'Antecedência mínima de 120 minutos não respeitada.',
  ] as const

  it.each<[string, string, string, string]>([
    ['termina no almoço', '2027-03-02T11:45:00-03:00', ...OUTSIDE],
    ['termina após o expediente', '2027-03-02T17:45:00-03:00', ...OUTSIDE],
    ['dia sem atendimento', '2027-03-06T09:00:00-03:00', ...OUTSIDE],
    [
      'bloqueio de dia inteiro da clínica',
      '2027-03-09T10:00:00-03:00',
      'CLINIC_BLOCKED',
      'Data indisponível: Recesso.',
    ],
    [
      'bloqueio de trecho da clínica',
      '2027-03-10T14:30:00-03:00',
      'CLINIC_BLOCKED',
      'Horário indisponível: Reunião.',
    ],
    [
      'termina dentro do trecho bloqueado',
      '2027-03-10T15:30:00-03:00',
      'CLINIC_BLOCKED',
      'Horário indisponível: Reunião.',
    ],
    [
      'bloqueio de trecho do profissional',
      '2027-03-12T10:00:00-03:00',
      'PROFESSIONAL_BLOCKED',
      'Horário indisponível: Exame.',
    ],
    [
      'bloqueio de dia inteiro do profissional',
      '2027-03-11T09:00:00-03:00',
      'PROFESSIONAL_BLOCKED',
      'Data indisponível: Congresso.',
    ],
    [
      'um minuto antes da antecedência',
      '2027-03-01T08:59:00-03:00',
      ...TOO_SOON,
    ],
    ['igual a agora', '2027-03-01T07:00:00-03:00', ...TOO_SOON],
    ['um minuto no passado', '2027-03-01T06:59:00-03:00', ...PAST],
    ['dias no passado', '2027-02-26T09:00:00-03:00', ...PAST],
    [
      'depois do horizonte',
      '2027-05-03T08:00:00-03:00',
      'BEYOND_HORIZON',
      'Fora do horizonte de agendamento: só é possível marcar até 30/04/2027.',
    ],
  ])('%s (%s): 422 %s', async (_case, start, code, message) => {
    repositories = testRepositories(EXAM)

    const response = await post({ start })

    expect(await errorOf(response, 422)).toEqual({ code, message })
    expect(response.headers.get('location')).toBeNull()
    expect(await storedAppointments(repositories)).toEqual([])
  })

  it.each([['09:00'], ['09:15'], ['08:45']])(
    'às %s, sobre uma consulta marcada às 09:00: 409 SLOT_TAKEN',
    async (time) => {
      const stored = await storeAppointment(repositories, '2027-03-02', '09:00')

      const response = await post({
        start: `2027-03-02T${time}:00-03:00`,
        patientName: 'Rui Alves',
      })

      expect(await errorOf(response, 409)).toEqual({
        code: 'SLOT_TAKEN',
        message: 'Horário já ocupado.',
      })
      expect(await storedAppointments(repositories)).toEqual([stored])
    },
  )

  it('conflito vindo do repositório, com o horário parecendo livre, responde 409', async () => {
    repositories = {
      ...repositories,
      appointments: {
        ...repositories.appointments,
        create: async () => {
          throw new AppointmentConflictError()
        },
      },
    }

    const response = await post()

    expect(await errorOf(response, 409)).toEqual({
      code: 'SLOT_TAKEN',
      message: 'Horário já ocupado.',
    })
  })

  it('erro inesperado ao gravar responde 500 sem detalhe interno', async () => {
    repositories = {
      ...repositories,
      appointments: {
        ...repositories.appointments,
        create: async () => {
          throw new Error('falha-interna-de-teste em tabela_secreta')
        },
      },
    }

    const response = await post()

    expect(await errorOf(response, 500)).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'Erro inesperado. Tente de novo.',
    })
  })
})

describe('só o primeiro motivo (API-CA-21)', () => {
  it('bloqueio e fora do expediente: responde o bloqueio', async () => {
    const response = await post({ start: '2027-03-09T07:00:00-03:00' })

    expect(await errorOf(response, 422)).toEqual({
      code: 'CLINIC_BLOCKED',
      message: 'Data indisponível: Recesso.',
    })
  })

  it('em cima da hora e ocupado: responde a antecedência', async () => {
    await storeAppointment(repositories, '2027-03-01', '08:00')

    const response = await post({ start: '2027-03-01T08:00:00-03:00' })

    expect((await errorOf(response, 422)).code).toBe('TOO_SOON')
  })

  it('no passado e ocupado: responde que já passou', async () => {
    await storeAppointment(repositories, '2027-02-26', '09:00')

    const response = await post({ start: '2027-02-26T09:00:00-03:00' })

    expect((await errorOf(response, 422)).code).toBe('IN_THE_PAST')
  })

  it('bloqueio da clínica e do profissional no mesmo dia: responde o da clínica', async () => {
    const clinic = testClinic({
      from: '2027-03-11',
      to: '2027-03-11',
      reason: 'Dedetização',
    })
    repositories = createMemoryRepositories({
      clinics: [clinic],
      professionals: [{ ...ana(), clinicId: clinic.id }],
    })

    const response = await post({ start: '2027-03-11T09:00:00-03:00' })

    expect(await errorOf(response, 422)).toEqual({
      code: 'CLINIC_BLOCKED',
      message: 'Data indisponível: Dedetização.',
    })
  })
})

describe('validação do corpo (API-CA-31)', () => {
  it.each<[string, Record<string, unknown>, string]>([
    ['sem professionalId', { professionalId: undefined }, 'professionalId'],
    ['com professionalId numérico', { professionalId: 1 }, 'professionalId'],
    ['com professionalId nulo', { professionalId: null }, 'professionalId'],
    ['sem start', { start: undefined }, 'start'],
    ['com start numérico', { start: 1803988800000 }, 'start'],
    ['com start vazio', { start: '' }, 'start'],
    ['com start só com a data', { start: '2027-03-02' }, 'start'],
    ['com start sem offset', { start: '2027-03-02T09:00:00' }, 'start'],
    ['com start por extenso', { start: 'amanhã às nove' }, 'start'],
    [
      'com start em data que não existe',
      { start: '2027-02-30T09:00:00-03:00' },
      'start',
    ],
    [
      'com start em hora que não existe',
      { start: '2027-03-02T25:00:00-03:00' },
      'start',
    ],
    ['com segundos no start', { start: '2027-03-02T09:00:30-03:00' }, 'start'],
    [
      'com milissegundos no start',
      { start: '2027-03-02T09:00:00.500-03:00' },
      'start',
    ],
    ['sem patientName', { patientName: undefined }, 'patientName'],
    ['com patientName numérico', { patientName: 123 }, 'patientName'],
    ['com patientName nulo', { patientName: null }, 'patientName'],
    ['com patientName vazio', { patientName: '' }, 'patientName'],
    ['com patientName só com espaços', { patientName: '   ' }, 'patientName'],
    [
      'com patientName de 121 caracteres',
      { patientName: 'a'.repeat(121) },
      'patientName',
    ],
  ])(
    'corpo %s responde 400 apontando o campo, sem gravar',
    async (_case, changes, field) => {
      const response = await post(changes)

      expect(await invalidFields(response)).toEqual([field])
      expect(await storedAppointments(repositories)).toEqual([])
    },
  )

  it.each([
    ['sem offset', '2027-03-02T09:00:00'],
    ['por extenso', 'amanhã às nove'],
    ['com segundos', '2027-03-02T09:00:30-03:00'],
  ])(
    'start %s traz um só detalhe, com a mensagem certa',
    async (_case, start) => {
      const response = await post({ start })

      const error = await errorOf(response, 400)
      expect(error.details).toHaveLength(1)
      expect(error.details?.[0]?.message).toBe(
        start.endsWith('-03:00')
          ? 'start precisa ter segundos e milissegundos zerados.'
          : 'Informe start em ISO 8601 com offset, como 2027-03-02T09:00:00-03:00.',
      )
    },
  )

  it('corpo sem nenhum campo aponta os três obrigatórios', async () => {
    const response = await postText('{}')

    expect(await invalidFields(response)).toEqual([
      'patientName',
      'professionalId',
      'start',
    ])
  })

  it.each([
    ['que não é JSON', 'isto não é JSON'],
    ['com JSON pela metade', '{"professionalId":'],
    ['vazio', ''],
    ['que é null', 'null'],
    ['que é uma lista', '[]'],
    ['que é um texto', '"Paula Reis"'],
  ])('corpo %s responde 400 sem apontar campo', async (_case, text) => {
    const response = await postText(text)

    const fields = await invalidFields(response)
    expect(fields.filter((field) => field !== '')).toEqual([])
    expect(await storedAppointments(repositories)).toEqual([])
  })
})

describe('profissional do corpo não encontrado (API-CA-32)', () => {
  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['um id mal formado', 'abc'],
  ])('%s responde 404 PROFESSIONAL_NOT_FOUND', async (_case, id) => {
    const response = await post({ professionalId: id })

    expect(await errorOf(response, 404)).toEqual({
      code: 'PROFESSIONAL_NOT_FOUND',
      message: 'Profissional não encontrado.',
    })
  })
})
