/**
 * Caso de uso de marcar com encaixe (B6-T3). API-CA-50; API-D-04 e 22.
 *
 * CONTRATO (para a B6-T4)
 *
 * src/application/ports/repositories.ts (tipos já criados)
 *   OverridableRejectionCode = RejectionCode sem 'IN_THE_PAST' e 'SLOT_TAKEN'
 *   AppointmentOverride = { reason: string,
 *                           overriddenRules: OverridableRejectionCode[],
 *                           at: Date }
 *   Appointment.override e NewAppointment.override:
 *     AppointmentOverride | null
 *
 * src/application/book-appointment.ts
 *   BookAppointmentInput.override?: { reason: string }
 *   - O chamador entrega reason já aparado e validado (3 a 200).
 *   - Sem override: nada muda, e a consulta grava override null.
 *   - Com override: TOO_SOON, BEYOND_HORIZON, CLINIC_BLOCKED,
 *     PROFESSIONAL_BLOCKED e OUTSIDE_WORKING_HOURS não recusam. Entram em
 *     overriddenRules, todas, na ordem de checkAvailability (API-D-16).
 *   - IN_THE_PAST e SLOT_TAKEN recusam como sem encaixe, sem gravar; o
 *     AppointmentConflictError do create também vira SLOT_TAKEN.
 *   - at é o mesmo `now` usado na conferência (clock.now() lido uma vez).
 *
 * Adaptadores de saída: ver o topo de
 * test/adapters/outbound/repository-contract.ts (copiam e persistem override;
 * no Postgres, migração 0004 com override_reason text, overridden_rules text[]
 * e overridden_at timestamptz, as três nulas sem encaixe).
 *
 * HTTP
 *   - schemas.ts, no corpo do POST:
 *       override: objeto { reason } opcional; reason como o do DELETE
 *       (aparado, 3 a 200). Os erros saem com field 'override.reason', ou
 *       'override' quando ele não é objeto. Campos desconhecidos dentro dele
 *       são ignorados.
 *   - responses.ts: override é
 *       { reason: string, overriddenRules: string[], at: string } | null,
 *       com at no offset da clínica, sem milissegundos (formatInstant).
 *   - O documento OpenAPI sai desses dois schemas.
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import { createBookAppointment } from '../../src/application/book-appointment'
import { AppointmentConflictError } from '../../src/application/errors'
import type { Repositories } from '../../src/application/ports/repositories'
import type { Block } from '../../src/domain/entities'
import {
  ANA_ID,
  countingClock,
  instant,
  storeAppointment,
  storedAppointments,
  testRepositories,
} from '../support/application'
import { NOW, PROCEDIMENTO } from '../support/fixtures'

const REASON = 'Paciente com dor, atendimento após o expediente'

let repositories: Repositories

beforeEach(() => {
  repositories = testRepositories()
})

function book(
  start: Date,
  options: {
    override?: { reason: string } | undefined
    serviceId?: string | undefined
    clock?: ReturnType<typeof countingClock>
  } = {},
) {
  // `'override' in options`: com valor padrão na desestruturação, passar
  // `override: undefined` voltaria a mandar o encaixe.
  const override = 'override' in options ? options.override : { reason: REASON }
  const { serviceId, clock = countingClock() } = options
  const bookAppointment = createBookAppointment({ repositories, clock })
  return bookAppointment({
    professionalId: ANA_ID,
    start,
    patientName: 'Paula Reis',
    serviceId,
    override,
  })
}

/** A consulta de um encaixe que precisa ter sido aceito. */
async function accepted(start: Date, options?: Parameters<typeof book>[1]) {
  const result = await book(start, options)
  if (!result.ok) throw new Error(`Recusado: ${result.error.code}`)
  return result.appointment
}

describe('encaixe aceito e registrado', () => {
  it('marca às 19:00 e registra motivo, regra ignorada e instante', async () => {
    const appointment = await accepted(instant('2027-03-02', '19:00'))

    expect(appointment.override).toEqual({
      reason: REASON,
      overriddenRules: ['OUTSIDE_WORKING_HOURS'],
      at: new Date(NOW),
    })
  })

  it('grava o encaixe no repositório', async () => {
    const appointment = await accepted(instant('2027-03-02', '19:00'))

    expect(await storedAppointments(repositories)).toEqual([appointment])
    expect(appointment.override).not.toBeNull()
  })

  it('lê o relógio uma única vez, e at é essa leitura', async () => {
    const clock = countingClock('2027-03-01T08:15:00-03:00')

    const appointment = await accepted(instant('2027-03-02', '19:00'), {
      clock,
    })

    expect(clock.reads).toBe(1)
    expect(appointment.override?.at).toEqual(
      new Date('2027-03-01T08:15:00-03:00'),
    )
  })

  it('num horário livre, registra overriddenRules vazia', async () => {
    const appointment = await accepted(instant('2027-03-02', '09:00'))

    expect(appointment.override).toEqual({
      reason: REASON,
      overriddenRules: [],
      at: new Date(NOW),
    })
  })

  it.each<[string, string, string, string]>([
    ['antecedência mínima', '2027-03-01', '08:00', 'TOO_SOON'],
    ['início igual a agora', '2027-03-01', '07:00', 'TOO_SOON'],
    ['horizonte', '2027-05-03', '08:00', 'BEYOND_HORIZON'],
    ['Recesso da clínica', '2027-03-09', '10:00', 'CLINIC_BLOCKED'],
    ['Congresso da Ana', '2027-03-11', '09:00', 'PROFESSIONAL_BLOCKED'],
  ])('ignora e registra a regra de %s', async (_case, date, time, code) => {
    // Início igual a agora também está fora do expediente (07:00).
    const expected = time === '07:00' ? [code, 'OUTSIDE_WORKING_HOURS'] : [code]

    const appointment = await accepted(instant(date, time))

    expect(appointment.override?.overriddenRules as string[]).toEqual(expected)
  })

  const onDate = (date: string): Block => ({
    from: date,
    to: date,
    reason: 'Exame',
  })

  it.each<[string, Block, string, string, string[]]>([
    [
      'bloqueios e expediente',
      onDate('2027-03-09'),
      '2027-03-09',
      '19:00',
      ['CLINIC_BLOCKED', 'PROFESSIONAL_BLOCKED', 'OUTSIDE_WORKING_HOURS'],
    ],
    [
      'antecedência, bloqueio e expediente',
      onDate('2027-03-01'),
      '2027-03-01',
      '07:30',
      ['TOO_SOON', 'PROFESSIONAL_BLOCKED', 'OUTSIDE_WORKING_HOURS'],
    ],
    [
      'horizonte, bloqueio e expediente',
      onDate('2027-05-03'),
      '2027-05-03',
      '19:00',
      ['BEYOND_HORIZON', 'PROFESSIONAL_BLOCKED', 'OUTSIDE_WORKING_HOURS'],
    ],
  ])(
    'registra todas as regras na ordem da API-D-16: %s',
    async (_case, block, date, time, codes) => {
      repositories = testRepositories(block)

      const appointment = await accepted(instant(date, time))

      expect(appointment.override?.overriddenRules as string[]).toEqual(codes)
    },
  )

  it('mantém a duração do serviço pedido', async () => {
    const appointment = await accepted(instant('2027-03-02', '17:30'), {
      serviceId: PROCEDIMENTO.id,
    })

    expect(appointment).toMatchObject({
      end: instant('2027-03-02', '18:30'),
      durationMinutes: 60,
      override: { overriddenRules: ['OUTSIDE_WORKING_HOURS'] },
    })
  })
})

describe('sem encaixe', () => {
  it('às 19:00 é recusado com OUTSIDE_WORKING_HOURS e não grava', async () => {
    const result = await book(instant('2027-03-02', '19:00'), {
      override: undefined,
    })

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'OUTSIDE_WORKING_HOURS',
        message: 'Fora do horário de atendimento.',
      },
    })
    expect(await storedAppointments(repositories)).toEqual([])
  })

  it('a consulta comum grava override null', async () => {
    const appointment = await accepted(instant('2027-03-02', '09:00'), {
      override: undefined,
    })

    expect(appointment.override).toBeNull()
  })
})

describe('o que o encaixe nunca ignora', () => {
  const SLOT_TAKEN = {
    ok: false,
    error: { code: 'SLOT_TAKEN', message: 'Horário já ocupado.' },
  } as const

  it.each([
    ['dentro do expediente', '09:00'],
    ['fora do expediente', '19:00'],
  ])('horário ocupado %s é SLOT_TAKEN', async (_case, time) => {
    const first = await storeAppointment(repositories, '2027-03-02', time)

    const result = await book(instant('2027-03-02', time))

    expect(result).toEqual(SLOT_TAKEN)
    expect(await storedAppointments(repositories)).toEqual([first])
  })

  it('o conflito vindo do repositório vira SLOT_TAKEN', async () => {
    repositories.appointments.create = async () => {
      throw new AppointmentConflictError()
    }

    const result = await book(instant('2027-03-02', '19:00'))

    expect(result).toEqual(SLOT_TAKEN)
  })

  it.each([
    ['um minuto no passado', '2027-03-01', '06:59'],
    ['dias no passado, num horário de expediente', '2027-02-26', '09:00'],
  ])('%s é IN_THE_PAST e não grava', async (_case, date, time) => {
    const result = await book(instant(date, time))

    expect(result).toEqual({
      ok: false,
      error: { code: 'IN_THE_PAST', message: 'Horário já passou.' },
    })
    expect(await storedAppointments(repositories)).toEqual([])
  })

  it('no passado e ocupado, o motivo é IN_THE_PAST', async () => {
    await storeAppointment(repositories, '2027-02-26', '09:00')

    const result = await book(instant('2027-02-26', '09:00'))

    expect(result).toMatchObject({ error: { code: 'IN_THE_PAST' } })
  })
})
