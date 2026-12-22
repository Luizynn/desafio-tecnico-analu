/**
 * `createAppointment` da API fake (extras, issue #32; história 05, CA-223;
 * D-42, D-45, D-46, D-29).
 *
 * Contrato proposto (em `AgendaApi`):
 *   createAppointment(
 *     input: { patientName, professionalId, date, time },  // o mesmo de
 *                                                          // validateNewAppointment
 *     now: Date,
 *   ): Promise<Appointment>
 * Recusa: `ActionRefusedError` com `message` e `field`
 * ('patient' | 'professional' | 'date' | 'time').
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ActionRefusedError,
  createFakeApi,
  type FakeApiOptions,
} from '@/lib/api'
import type { Appointment, Professional } from '@/lib/types'

const NOW = new Date('2026-12-18T14:00:00-03:00')
const WEEK = '2026-12-14'
const SAVE = 'Não foi possível salvar a alteração.'

const PROFESSIONALS: readonly Professional[] = [
  { id: 'prof-1', name: 'Dra. Ana Exemplo', specialty: 'Clínica geral' },
  { id: 'prof-2', name: 'Dr. Bruno Fictício', specialty: 'Dermatologia' },
]

const PAULA: Appointment = {
  id: 'a6',
  patientName: 'Paula Reis',
  patientPhone: '(11) 90000-0001',
  professionalId: 'prof-1',
  start: '2026-12-18T18:00:00.000Z',
  durationMinutes: 30,
  status: 'awaiting_confirmation',
}

const LIA = {
  patientName: ' Lia Exemplo ',
  professionalId: 'prof-1',
  date: '2026-12-18',
  time: '16:30',
}

function api(options: Partial<FakeApiOptions> = {}) {
  return createFakeApi({
    appointments: [PAULA],
    professionals: PROFESSIONALS,
    ...options,
  })
}

const CREATED = {
  id: 'nova-001',
  patientName: 'Lia Exemplo',
  patientPhone: '',
  professionalId: 'prof-1',
  start: '2026-12-18T19:30:00.000Z',
  durationMinutes: 30,
  status: 'awaiting_confirmation',
}

afterEach(() => vi.useRealTimers())

describe('createAppointment: criação', () => {
  it('devolve a consulta criada com os campos da D-42', async () => {
    await expect(api().createAppointment(LIA, NOW)).resolves.toEqual(CREATED)
  })

  it('passa a aparecer na lista da semana, sem mudar o array recebido', async () => {
    const appointments = [PAULA]
    const fake = api({ appointments })
    await fake.createAppointment(LIA, NOW)
    await expect(fake.listAppointments(WEEK)).resolves.toEqual([PAULA, CREATED])
    expect(appointments).toEqual([PAULA])
  })

  it('a segunda criação recebe nova-002', async () => {
    const fake = api()
    await fake.createAppointment(LIA, NOW)
    await expect(
      fake.createAppointment({ ...LIA, time: '17:00' }, NOW),
    ).resolves.toMatchObject({ id: 'nova-002' })
  })

  it('pula um id que já existe nos dados', async () => {
    const fake = api({ appointments: [{ ...PAULA, id: 'nova-001' }] })
    await expect(fake.createAppointment(LIA, NOW)).resolves.toMatchObject({
      id: 'nova-002',
    })
  })

  it('devolve uma cópia: mexer nela não muda a base', async () => {
    const fake = api()
    const created = await fake.createAppointment(LIA, NOW)
    ;(created as { patientName: string }).patientName = 'Outro'
    const list = await fake.listAppointments(WEEK)
    expect(list.map((a) => a.patientName)).toEqual([
      'Paula Reis',
      'Lia Exemplo',
    ])
  })

  it('confere conflito também com consultas de semanas que a tela não abriu', async () => {
    const fake = api({
      appointments: [{ ...PAULA, start: '2026-12-22T12:00:00.000Z' }],
    })
    await expect(
      fake.createAppointment(
        { ...LIA, date: '2026-12-22', time: '09:00' },
        NOW,
      ),
    ).rejects.toMatchObject({ field: 'time' })
  })
})

describe('createAppointment: recusas por campo', () => {
  it.each([
    [{ patientName: '  ' }, 'patient', 'Informe o nome do paciente.'],
    [
      { patientName: 'a'.repeat(81) },
      'patient',
      'O nome do paciente pode ter no máximo 80 caracteres.',
    ],
    [{ professionalId: 'prof-9' }, 'professional', 'Escolha o profissional.'],
    [{ date: '' }, 'date', 'Escolha a data.'],
    [{ time: '' }, 'time', 'Escolha o horário.'],
    [{ time: '13:30' }, 'time', 'Escolha uma data e um horário no futuro.'],
    [
      { date: '2026-12-20' },
      'date',
      'A clínica não atende aos domingos. Escolha outro dia.',
    ],
    [
      { date: '2026-12-25' },
      'date',
      '25/12 é feriado (Natal). Escolha outro dia.',
    ],
    [
      { date: '2026-12-19', time: '08:15' },
      'time',
      'Horário fora do atendimento da clínica.',
    ],
    [
      { time: '15:00' },
      'time',
      'Dra. Ana Exemplo já tem uma consulta das 15:00 às 15:30 neste dia. Escolha outro horário.',
    ],
  ])('%j é recusado e nada é criado', async (change, field, message) => {
    const fake = api()
    const failure = await fake
      .createAppointment({ ...LIA, ...change }, NOW)
      .then(
        () => null,
        (reason: unknown) => reason,
      )
    expect(failure).toBeInstanceOf(ActionRefusedError)
    expect(failure).toMatchObject({ field, message })
    await expect(fake.listAppointments(WEEK)).resolves.toEqual([PAULA])
  })
})

describe('createAppointment: latência e falha simulada', () => {
  it('só resolve depois de latencyMs', async () => {
    vi.useFakeTimers()
    const settled = vi.fn()
    api({ latencyMs: 50 }).createAppointment(LIA, NOW).then(settled)
    await vi.advanceTimersByTimeAsync(49)
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(settled).toHaveBeenCalledWith(CREATED)
  })

  it('com falha só nas alterações, rejeita, nada é criado e a lista responde', async () => {
    const fake = api({ failureRate: 1, failOnlyOnChanges: true })
    await expect(fake.createAppointment(LIA, NOW)).rejects.toThrow(SAVE)
    await expect(fake.listAppointments(WEEK)).resolves.toEqual([PAULA])
  })
})

describe('consulta criada (D-35)', () => {
  it('pode ser cancelada e o cancelamento desfeito', async () => {
    const fake = api()
    const { id } = await fake.createAppointment(LIA, NOW)
    await expect(
      fake.applyAppointmentAction(id, 'cancel', NOW),
    ).resolves.toMatchObject({ status: 'cancelled' })
    await expect(fake.undoCancellation(id, NOW)).resolves.toEqual(CREATED)
  })
})
