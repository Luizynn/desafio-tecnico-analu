/**
 * Serviços nos casos de uso (B5-T3). API-CA-45; API-D-19 (item 5) e API-D-21.
 *
 * CONTRATO (para a B5-T4)
 *
 * src/application/ports/repositories.ts
 *   ServiceRecord = Service + clinicId
 *   ServiceRepository.findById(id): Promise<ServiceRecord | null>
 *   Repositories.services
 *
 * get-availability.ts e book-appointment.ts
 *   - A entrada ganha `serviceId?: string`.
 *   - Serviço que não existe, com id mal formado ou de outra clínica que não a
 *     do profissional: { ok: false, error: { code: 'SERVICE_NOT_FOUND' } }.
 *     Entra nas uniões de erro dos dois resultados (e em errors.ts no HTTP).
 *   - A ordem é: validação da entrada, profissional, serviço, regras.
 *     Sem profissional não há clínica para conferir o serviço.
 *   - GET: `durationMinutes` do resultado é a duração usada (a do serviço, ou a
 *     do profissional sem `serviceId`).
 *   - POST: end = start + duração do serviço; a consulta grava `serviceId` e
 *     `durationMinutes`. Sem `serviceId`, grava null e a duração padrão.
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import { createBookAppointment } from '../../src/application/book-appointment'
import { createGetAvailability } from '../../src/application/get-availability'
import type { Repositories } from '../../src/application/ports/repositories'
import {
  ANA_FULL_DAY,
  ANA_ID,
  UNKNOWN_ID,
  countingClock,
  instant,
  slotTimes,
  storedAppointments,
  testRepositories,
} from '../support/application'
import {
  CONSULTA,
  OTHER_CLINIC_SERVICE,
  PROCEDIMENTO,
  RETORNO,
} from '../support/fixtures'

const TUESDAY = '2027-03-02'

const MISSING_SERVICES: [string, string][] = [
  ['não existe', UNKNOWN_ID],
  ['está mal formado', 'abc'],
  ['é de outra clínica', OTHER_CLINIC_SERVICE.id],
]

const SERVICE_NOT_FOUND = {
  ok: false,
  error: { code: 'SERVICE_NOT_FOUND' },
}

let repositories: Repositories

beforeEach(() => {
  repositories = testRepositories()
})

function availability(serviceId?: string, professionalId = ANA_ID) {
  return createGetAvailability({ repositories, clock: countingClock() })({
    professionalId,
    from: TUESDAY,
    to: TUESDAY,
    serviceId,
  })
}

function book(time: string, serviceId?: string, professionalId = ANA_ID) {
  return createBookAppointment({ repositories, clock: countingClock() })({
    professionalId,
    start: instant(TUESDAY, time),
    patientName: 'Paula Reis',
    serviceId,
  })
}

async function daySlots(serviceId?: string) {
  const result = await availability(serviceId)
  if (!result.ok) throw new Error(`Falhou: ${result.error.code}`)
  return slotTimes(result.days[0]!)
}

describe('consultar disponibilidade com serviço', () => {
  it('lista o Procedimento só onde cabem 60 minutos', async () => {
    expect(await daySlots(PROCEDIMENTO.id)).toEqual(
      ANA_FULL_DAY.filter((time) => time !== '11:30' && time !== '17:30'),
    )
  })

  it.each([
    ['do Procedimento', PROCEDIMENTO.id, 60],
    ['do Retorno', RETORNO.id, 15],
    ['padrão do profissional, sem serviço', undefined, 30],
  ])('informa a duração %s', async (_case, serviceId, minutes) => {
    expect(await availability(serviceId)).toMatchObject({
      ok: true,
      durationMinutes: minutes,
    })
  })

  it.each(MISSING_SERVICES)(
    'recusa o serviço que %s',
    async (_case, serviceId) => {
      expect<unknown>(await availability(serviceId)).toEqual(SERVICE_NOT_FOUND)
    },
  )

  it('aponta o profissional quando ele e o serviço não existem', async () => {
    expect(await availability(UNKNOWN_ID, UNKNOWN_ID)).toEqual({
      ok: false,
      error: { code: 'PROFESSIONAL_NOT_FOUND' },
    })
  })
})

describe('marcar com serviço', () => {
  it.each([
    ['Procedimento', PROCEDIMENTO, '10:00'],
    ['Retorno', RETORNO, '09:15'],
    ['Consulta', CONSULTA, '09:30'],
  ])(
    'grava o %s com o serviceId, a duração e o fim dele',
    async (_case, service, end) => {
      const result = await book('09:00', service.id)

      expect(result.ok).toBe(true)
      expect(await storedAppointments(repositories)).toEqual([
        expect.objectContaining({
          serviceId: service.id,
          durationMinutes: service.durationMinutes,
          end: instant(TUESDAY, end),
        }),
      ])
    },
  )

  it('sem serviço, grava serviceId nulo e a duração padrão', async () => {
    await book('09:00')

    expect(await storedAppointments(repositories)).toEqual([
      expect.objectContaining({
        serviceId: null,
        durationMinutes: 30,
        end: instant(TUESDAY, '09:30'),
      }),
    ])
  })

  it('recusa o Procedimento às 11:30 por passar do expediente, sem gravar', async () => {
    expect(await book('11:30', PROCEDIMENTO.id)).toEqual({
      ok: false,
      error: {
        code: 'OUTSIDE_WORKING_HOURS',
        message: 'Fora do horário de atendimento.',
      },
    })
    expect(await storedAppointments(repositories)).toEqual([])
  })

  it('aceita o Retorno às 11:45, que termina junto com a manhã', async () => {
    expect(await book('11:45', RETORNO.id)).toMatchObject({ ok: true })
  })

  it('recusa o Procedimento que alcançaria uma consulta já marcada', async () => {
    await book('09:30')

    expect(await book('09:00', PROCEDIMENTO.id)).toMatchObject({
      ok: false,
      error: { code: 'SLOT_TAKEN' },
    })
  })

  it('o Procedimento marcado tira 09:00 e 09:30 da consulta padrão', async () => {
    await book('09:00', PROCEDIMENTO.id)

    expect(await daySlots()).toEqual(
      ANA_FULL_DAY.filter((time) => !['09:00', '09:30'].includes(time)),
    )
  })

  it.each(MISSING_SERVICES)(
    'recusa o serviço que %s, sem gravar',
    async (_case, serviceId) => {
      expect<unknown>(await book('09:00', serviceId)).toEqual(SERVICE_NOT_FOUND)
      expect(await storedAppointments(repositories)).toEqual([])
    },
  )

  it('aceita todo horário que a consulta de disponibilidade lista para o serviço', async () => {
    const listed = await availability(PROCEDIMENTO.id)
    if (!listed.ok) throw new Error(`Falhou: ${listed.error.code}`)

    for (const slot of listed.days[0]!.slots) {
      // Um armazenamento novo por slot: eles se sobrepõem entre si.
      repositories = testRepositories()
      const result = await createBookAppointment({
        repositories,
        clock: countingClock(),
      })({
        professionalId: ANA_ID,
        start: slot.start,
        patientName: 'Paula Reis',
        serviceId: PROCEDIMENTO.id,
      })

      expect(result).toMatchObject({
        ok: true,
        appointment: { end: slot.end },
      })
    }
  })
})
