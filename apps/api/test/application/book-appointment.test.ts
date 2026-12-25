/**
 * Caso de uso de marcar (B3-T4). API-CA-05, 15, 18, 22, 27, 32, 42; API-D-04,
 * 11, 14, 15, 16.
 *
 * CONTRATO (para a B3-T5), em src/application/book-appointment.ts
 *
 *   createBookAppointment({ repositories, clock }): BookAppointment
 *   BookAppointment = ({ professionalId, start: Date, patientName }) =>
 *     Promise<BookAppointmentResult>
 *
 *   { ok: true, appointment: Appointment, timeZone }
 *   { ok: false, error: { code: 'PROFESSIONAL_NOT_FOUND' } }
 *   { ok: false, error: { code: RejectionCode, message } }
 *
 *   - O chamador entrega start já validado (minuto cheio) e patientName já
 *     aparado (B4, API-D-14). O caso de uso não refaz essa validação.
 *   - end = start + duração padrão do profissional; serviceId = null.
 *   - Recusa: só o primeiro motivo de checkAvailability (API-D-16), com o texto
 *     de rejectionMessage, e sem gravar nada.
 *   - AppointmentConflictError do create vira { code: 'SLOT_TAKEN', message:
 *     'Horário já ocupado.' }. Qualquer outro erro continua sendo lançado.
 *   - timeZone é o da clínica (a rota formata a resposta com ele).
 *   - Id mal formado é profissional não encontrado.
 *   - clock.now() é lido exatamente uma vez por marcação aceita ou recusada por
 *     regra (no máximo uma se o profissional não existe).
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import {
  createBookAppointment,
  type BookAppointmentResult,
} from '../../src/application/book-appointment'
import { AppointmentConflictError } from '../../src/application/errors'
import { createGetAvailability } from '../../src/application/get-availability'
import type { Repositories } from '../../src/application/ports/repositories'
import {
  ANA_FULL_DAY,
  ANA_ID,
  BRUNO_ID,
  UNKNOWN_ID,
  countingClock,
  instant,
  slotTimes,
  storeAppointment,
  storedAppointments,
  testRepositories,
} from '../support/application'
import { NOW, TIME_ZONE } from '../support/fixtures'

let repositories: Repositories

beforeEach(() => {
  repositories = testRepositories()
})

function book(
  start: Date,
  { professionalId = ANA_ID, patientName = 'Paula Reis', now = NOW } = {},
) {
  const bookAppointment = createBookAppointment({
    repositories,
    clock: countingClock(now),
  })
  return bookAppointment({ professionalId, start, patientName })
}

const SLOT_TAKEN = {
  ok: false,
  error: { code: 'SLOT_TAKEN', message: 'Horário já ocupado.' },
} as const

function codeOf(result: BookAppointmentResult) {
  return result.ok ? 'ok' : result.error.code
}

async function anaSlots(date: string) {
  const getAvailability = createGetAvailability({
    repositories,
    clock: countingClock(),
  })
  const result = await getAvailability({
    professionalId: ANA_ID,
    from: date,
    to: date,
  })
  if (!result.ok) throw new Error(`Recusado: ${result.error.code}`)
  return slotTimes(result.days[0])
}

describe('marcar com sucesso', () => {
  it('devolve a consulta gravada e o fuso da clínica', async () => {
    const result = await book(instant('2027-03-02', '09:00'))

    expect(result).toEqual({
      ok: true,
      timeZone: TIME_ZONE,
      appointment: {
        id: expect.any(String),
        professionalId: ANA_ID,
        patientName: 'Paula Reis',
        start: instant('2027-03-02', '09:00'),
        end: instant('2027-03-02', '09:30'),
        durationMinutes: 30,
        serviceId: null,
        status: 'scheduled',
        cancelledAt: null,
        cancellationReason: null,
        override: null,
      },
    })
    if (!result.ok) return
    expect(await storedAppointments(repositories)).toEqual([result.appointment])
  })

  it('usa a duração padrão do profissional escolhido', async () => {
    const result = await book(instant('2027-03-02', '09:00'), {
      professionalId: BRUNO_ID,
    })

    expect(result).toMatchObject({
      ok: true,
      appointment: {
        end: instant('2027-03-02', '09:45'),
        durationMinutes: 45,
      },
    })
  })

  it.each([
    ['08:10', ['08:00', '08:30']],
    ['09:10', ['09:00', '09:30']],
  ])(
    'fora da grade, às %s, ocupa a duração inteira e tira os slots sobrepostos',
    async (time, removed) => {
      const result = await book(instant('2027-03-02', time))

      expect(codeOf(result)).toBe('ok')
      // O fim é o início mais a duração da Ana (30 min), não o próximo slot.
      expect(result.ok && result.appointment.end).toEqual(
        new Date(instant('2027-03-02', time).getTime() + 30 * 60_000),
      )
      expect(await anaSlots('2027-03-02')).toEqual(
        ANA_FULL_DAY.filter((slot) => !removed.includes(slot)),
      )
    },
  )

  it('aceita o horário de uma consulta cancelada', async () => {
    const { id } = await storeAppointment(repositories, '2027-03-02', '09:00')
    await repositories.appointments.cancel(id, {
      cancelledAt: instant('2027-03-01', '07:00'),
      reason: 'Paciente pediu',
    })

    const result = await book(instant('2027-03-02', '09:00'))

    expect(codeOf(result)).toBe('ok')
  })

  it('aceita começar exatamente quando outra consulta termina', async () => {
    await storeAppointment(repositories, '2027-03-02', '09:00')

    const result = await book(instant('2027-03-02', '09:30'))

    expect(codeOf(result)).toBe('ok')
  })

  it('aceita todos os slots listados na disponibilidade', async () => {
    const getAvailability = createGetAvailability({
      repositories,
      clock: countingClock(),
    })
    await storeAppointment(repositories, '2027-03-02', '09:15')
    const cancelled = await storeAppointment(
      repositories,
      '2027-03-03',
      '10:00',
    )
    await repositories.appointments.cancel(cancelled.id, {
      cancelledAt: instant('2027-03-01', '07:00'),
      reason: 'Paciente pediu',
    })

    for (const professionalId of [ANA_ID, BRUNO_ID]) {
      const listed = await getAvailability({
        professionalId,
        from: '2027-03-01',
        to: '2027-03-12',
      })
      if (!listed.ok) throw new Error(`Recusado: ${listed.error.code}`)
      const slots = listed.days.flatMap((day) => day.slots)
      expect(slots.length).toBeGreaterThan(0)

      for (const slot of slots) {
        const result = await book(slot.start, { professionalId })
        expect(codeOf(result)).toBe('ok')
      }
    }
  })
})

describe('recusa sem gravar', () => {
  it.each([
    ['2027-02-26', '09:00', 'IN_THE_PAST', 'Horário já passou.'],
    [
      '2027-03-01',
      '08:59',
      'TOO_SOON',
      'Antecedência mínima de 120 minutos não respeitada.',
    ],
    [
      '2027-05-03',
      '08:00',
      'BEYOND_HORIZON',
      'Fora do horizonte de agendamento: só é possível marcar até 30/04/2027.',
    ],
    ['2027-03-09', '10:00', 'CLINIC_BLOCKED', 'Data indisponível: Recesso.'],
    ['2027-03-10', '14:30', 'CLINIC_BLOCKED', 'Horário indisponível: Reunião.'],
    [
      '2027-03-11',
      '09:00',
      'PROFESSIONAL_BLOCKED',
      'Data indisponível: Congresso.',
    ],
    [
      '2027-03-02',
      '11:45',
      'OUTSIDE_WORKING_HOURS',
      'Fora do horário de atendimento.',
    ],
    // Recesso e fora do expediente ao mesmo tempo: só o primeiro motivo.
    ['2027-03-09', '07:00', 'CLINIC_BLOCKED', 'Data indisponível: Recesso.'],
  ])('%s às %s: %s', async (date, time, code, message) => {
    const result = await book(instant(date, time))

    expect(result).toEqual({
      ok: false,
      error: { code, message },
    } as BookAppointmentResult)
    expect(await storedAppointments(repositories)).toEqual([])
  })

  it.each([['09:00'], ['09:15'], ['08:45']])(
    'às %s, sobre uma consulta marcada às 09:00: SLOT_TAKEN',
    async (time) => {
      const stored = await storeAppointment(repositories, '2027-03-02', '09:00')

      const result = await book(instant('2027-03-02', time), {
        patientName: 'Rui Alves',
      })

      expect(result).toEqual(SLOT_TAKEN)
      expect(await storedAppointments(repositories)).toEqual([stored])
    },
  )

  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['um id mal formado', 'abc'],
  ])('%s: PROFESSIONAL_NOT_FOUND', async (_case, professionalId) => {
    const result = await book(instant('2027-03-02', '09:00'), {
      professionalId,
    })

    expect(result).toEqual({
      ok: false,
      error: { code: 'PROFESSIONAL_NOT_FOUND' },
    })
  })
})

describe('disputa pelo mesmo horário', () => {
  function withFailingCreate(error: Error): Repositories {
    return {
      ...repositories,
      appointments: {
        ...repositories.appointments,
        create: async () => {
          throw error
        },
      },
    }
  }

  it('conflito vindo do repositório, com o horário parecendo livre, vira SLOT_TAKEN', async () => {
    repositories = withFailingCreate(new AppointmentConflictError())

    const result = await book(instant('2027-03-02', '09:00'))

    expect(result).toEqual(SLOT_TAKEN)
  })

  it('outro erro do repositório continua sendo lançado', async () => {
    repositories = withFailingCreate(new Error('banco fora do ar'))

    await expect(book(instant('2027-03-02', '09:00'))).rejects.toThrow(
      'banco fora do ar',
    )
  })

  it('duas marcações simultâneas: uma entra e a outra recebe SLOT_TAKEN', async () => {
    const results = await Promise.all([
      book(instant('2027-03-02', '09:00')),
      book(instant('2027-03-02', '09:00'), { patientName: 'Rui Alves' }),
    ])

    expect(results.map(codeOf).sort()).toEqual(['SLOT_TAKEN', 'ok'])
    expect(await storedAppointments(repositories)).toHaveLength(1)
  })
})

describe('relógio', () => {
  it.each([
    ['aceita', '09:00'],
    ['recusada', '19:00'],
  ])('é lido uma única vez numa marcação %s', async (_case, time) => {
    const clock = countingClock()
    const bookAppointment = createBookAppointment({ repositories, clock })

    await bookAppointment({
      professionalId: ANA_ID,
      start: instant('2027-03-02', time),
      patientName: 'Paula Reis',
    })

    expect(clock.reads).toBe(1)
  })
})
