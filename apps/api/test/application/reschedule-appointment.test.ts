/**
 * Caso de uso de remarcar (I3-T1). API-CA-60 e 61; API-D-27.
 *
 * CONTRATO, em src/application/reschedule-appointment.ts
 *
 *   createRescheduleAppointment({ repositories, clock })
 *   ({ appointmentId, start }) => Promise<
 *     | { ok: true, appointment, timeZone }
 *     | { ok: false, error: { code: 'APPOINTMENT_NOT_FOUND' } }
 *     | { ok: false, error: { code, message } }>
 *
 *   Ordem: existe; status (`TRANSITION_NOT_ALLOWED` para cancelled e
 *   completed); início diferente (`SAME_START`); regras da API-D-16 como no
 *   POST, com a duração gravada e sem contar a própria consulta. Grava com
 *   `appointments.reschedule(id, { start, end, fromStart })`, `fromStart`
 *   sendo o início que as conferências leram (API-D-27, item 5); `null` é
 *   reler e conferir de novo (recusa ou, se ainda puder, grava);
 *   `AppointmentConflictError` é `SLOT_TAKEN`.
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import { createBookAppointment } from '../../src/application/book-appointment'
import type {
  Appointment,
  Repositories,
} from '../../src/application/ports/repositories'
import { createRescheduleAppointment } from '../../src/application/reschedule-appointment'
import {
  ANA_ID,
  UNKNOWN_ID,
  countingClock,
  instant,
  storeAppointment,
  testRepositories,
} from '../support/application'
import { NOW, PROCEDIMENTO, TIME_ZONE, ana, at } from '../support/fixtures'

let repositories: Repositories
/** Consulta da Ana em 2027-03-02 às 09:00, de 30 minutos. */
let stored: Appointment

beforeEach(async () => {
  repositories = testRepositories()
  stored = await storeAppointment(repositories, '2027-03-02', '09:00')
})

function reschedule(
  date: string,
  time: string,
  { id = stored.id, now = NOW, using = repositories } = {},
) {
  return createRescheduleAppointment({
    repositories: using,
    clock: countingClock(now),
  })({ appointmentId: id, start: instant(date, time) })
}

const current = (id = stored.id) => repositories.appointments.findById(id)

const refused = (code: string, message: string) => ({
  ok: false,
  error: { code, message },
})

const cancel = (id = stored.id) =>
  repositories.appointments.cancel(id, {
    cancelledAt: new Date(NOW),
    reason: 'Paciente pediu para desmarcar',
  })

const setStatus = (to: 'confirmed' | 'completed' | 'no_show') =>
  repositories.appointments.updateStatus(stored.id, {
    from: 'scheduled',
    to,
    start: stored.start,
  })

const CANCELLED = refused(
  'TRANSITION_NOT_ALLOWED',
  'Consultas canceladas não podem ser alteradas.',
)
const COMPLETED = refused(
  'TRANSITION_NOT_ALLOWED',
  'Consultas realizadas não podem ser alteradas.',
)
const SAME_START = refused(
  'SAME_START',
  'Escolha uma data ou um horário diferente do atual.',
)

describe('remarcar com sucesso (API-CA-60)', () => {
  it('muda o horário, mantém id e duração e volta a scheduled', async () => {
    await setStatus('confirmed')

    const result = await reschedule('2027-03-03', '10:00')

    const expected = { ...stored, ...at('2027-03-03', '10:00', 30) }
    expect<unknown>(result).toEqual({
      ok: true,
      appointment: expected,
      timeZone: TIME_ZONE,
    })
    expect(await current()).toEqual(expected)
  })

  it('mantém o serviço e a duração dele', async () => {
    const long = await repositories.appointments.create({
      professionalId: ANA_ID,
      patientName: 'Rui Alves',
      ...at('2027-03-02', '14:00', 60),
      durationMinutes: 60,
      serviceId: PROCEDIMENTO.id,
      override: null,
    })

    await reschedule('2027-03-03', '10:00', { id: long.id })

    expect(await current(long.id)).toMatchObject({
      ...at('2027-03-03', '10:00', 60),
      durationMinutes: 60,
      serviceId: PROCEDIMENTO.id,
    })
  })

  it('remarca para um horário que só se sobrepõe ao dela', async () => {
    const result = await reschedule('2027-03-02', '09:15')

    expect(result).toMatchObject({ ok: true })
    expect(await current()).toMatchObject(at('2027-03-02', '09:15', 30))
  })

  it('remarca uma falta que já passou para o futuro', async () => {
    await setStatus('no_show')

    const result = await reschedule('2027-03-03', '10:00', {
      now: '2027-03-02T12:00:00-03:00',
    })

    expect(result).toMatchObject({
      ok: true,
      appointment: { status: 'scheduled' },
    })
  })

  it('apaga o encaixe da consulta remarcada', async () => {
    const override = await repositories.appointments.create({
      professionalId: ANA_ID,
      patientName: 'Rui Alves',
      ...at('2027-03-02', '19:00', 30),
      durationMinutes: 30,
      serviceId: null,
      override: {
        reason: 'Paciente com dor',
        overriddenRules: ['OUTSIDE_WORKING_HOURS'],
        at: new Date(NOW),
      },
    })

    await reschedule('2027-03-03', '10:00', { id: override.id })

    expect((await current(override.id))?.override).toBeNull()
  })

  it('o encaixe não vale: fora do expediente continua recusado', async () => {
    expect<unknown>(await reschedule('2027-03-02', '19:00')).toEqual(
      refused('OUTSIDE_WORKING_HOURS', 'Fora do horário de atendimento.'),
    )
  })
})

describe('ordem das conferências (API-CA-61)', () => {
  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['um id mal formado', 'abc'],
  ])(
    '%s é não encontrada antes de qualquer outra conferência',
    async (_case, id) => {
      expect<unknown>(await reschedule('2027-02-01', '09:00', { id })).toEqual({
        ok: false,
        error: { code: 'APPOINTMENT_NOT_FOUND' },
      })
    },
  )

  it.each([
    ['o mesmo horário', '2027-03-02', '09:00'],
    ['um horário no passado', '2027-02-01', '09:00'],
  ])(
    'cancelada com %s recusa pelo status e não muda',
    async (_case, date, time) => {
      await cancel()
      const before = await current()

      expect<unknown>(await reschedule(date, time)).toEqual(CANCELLED)
      expect(await current()).toEqual(before)
    },
  )

  it('realizada recusa pelo status antes das regras de horário', async () => {
    await setStatus('completed')

    expect<unknown>(await reschedule('2027-02-01', '09:00')).toEqual(COMPLETED)
    expect(await current()).toMatchObject({ start: stored.start })
  })

  it('o mesmo instante é SAME_START', async () => {
    expect<unknown>(await reschedule('2027-03-02', '09:00')).toEqual(SAME_START)
  })

  it('o mesmo instante de uma falta passada é SAME_START, não passado', async () => {
    await setStatus('no_show')

    const result = await reschedule('2027-03-02', '09:00', {
      now: '2027-03-03T09:00:00-03:00',
    })

    expect<unknown>(result).toEqual(SAME_START)
  })
})

describe('recusas iguais às do POST (API-CA-61)', () => {
  // Agora é 2027-03-01 07:00; o horizonte é de 60 dias; 08/03 é Recesso e
  // 11/03 é o Congresso da Ana.
  it.each([
    ['IN_THE_PAST', '2027-02-26', '09:00'],
    ['TOO_SOON', '2027-03-01', '08:00'],
    ['BEYOND_HORIZON', '2027-05-03', '09:00'],
    ['CLINIC_BLOCKED', '2027-03-08', '09:00'],
    ['PROFESSIONAL_BLOCKED', '2027-03-11', '09:00'],
    ['OUTSIDE_WORKING_HOURS', '2027-03-02', '12:00'],
    ['SLOT_TAKEN', '2027-03-03', '09:00'],
  ])('%s com o mesmo texto, sem mudar a consulta', async (code, date, time) => {
    await storeAppointment(repositories, '2027-03-03', '09:00')
    const booking = await createBookAppointment({
      repositories,
      clock: countingClock(),
    })({
      professionalId: ana().id,
      start: instant(date, time),
      patientName: 'Rui Alves',
    })
    expect(booking).toMatchObject({ ok: false, error: { code } })

    const result = await reschedule(date, time)

    expect<unknown>(result).toEqual(booking)
    expect(await current()).toEqual(stored)
  })
})

describe('mudança entre a leitura e a gravação (API-D-27)', () => {
  /** Faz `meanwhile` acontecer logo depois da primeira leitura da consulta. */
  function changedAfterReading(
    meanwhile: () => Promise<unknown>,
  ): Repositories {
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

  it('cancelada no meio: recusa como cancelada e não muda o horário', async () => {
    const using = changedAfterReading(() => cancel())

    expect<unknown>(await reschedule('2027-03-03', '10:00', { using })).toEqual(
      CANCELLED,
    )
    expect(await current()).toMatchObject({
      status: 'cancelled',
      start: stored.start,
    })
  })

  it('realizada no meio: recusa como realizada e não muda o horário', async () => {
    const using = changedAfterReading(() => setStatus('completed'))

    expect<unknown>(await reschedule('2027-03-03', '10:00', { using })).toEqual(
      COMPLETED,
    )
    expect(await current()).toMatchObject({
      status: 'completed',
      start: stored.start,
    })
  })

  /** Outra remarcação, direto no repositório, da consulta lida às 09:00. */
  const movedTo = (date: string, time: string) =>
    repositories.appointments.reschedule(stored.id, {
      ...at(date, time, 30),
      fromStart: stored.start,
    })

  it('remarcada no meio para o mesmo horário: SAME_START', async () => {
    const using = changedAfterReading(() => movedTo('2027-03-03', '10:00'))

    expect<unknown>(await reschedule('2027-03-03', '10:00', { using })).toEqual(
      SAME_START,
    )
    expect(await current()).toMatchObject(at('2027-03-03', '10:00', 30))
  })

  it('remarcada no meio para outro horário: confere de novo e grava', async () => {
    const using = changedAfterReading(() => movedTo('2027-03-04', '11:00'))

    const result = await reschedule('2027-03-03', '10:00', { using })

    expect(result).toMatchObject({ ok: true })
    expect(await current()).toMatchObject(at('2027-03-03', '10:00', 30))
  })

  it('horário ocupado no meio: SLOT_TAKEN e não muda', async () => {
    const using: Repositories = {
      ...repositories,
      appointments: {
        ...repositories.appointments,
        async listByProfessional(professionalId, period) {
          const found = await repositories.appointments.listByProfessional(
            professionalId,
            period,
          )
          await storeAppointment(repositories, '2027-03-03', '10:00')
          return found
        },
      },
    }

    expect<unknown>(await reschedule('2027-03-03', '10:00', { using })).toEqual(
      refused('SLOT_TAKEN', 'Horário já ocupado.'),
    )
    expect(await current()).toEqual(stored)
  })
})
