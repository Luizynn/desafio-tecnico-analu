/**
 * Contrato esperado de `@/lib/reschedule` (fase 5; D-23 a D-26): validação pura
 * da nova data do modal de remarcar. Usada pelo modal e pela API fake.
 *
 * - validateReschedule(input): RescheduleError | null
 *     input = {
 *       appointment: Appointment      // a consulta que está sendo remarcada
 *       professionalName: string      // para a mensagem de conflito
 *       date: string                  // "" ou DayKey "YYYY-MM-DD" (São Paulo)
 *       time: string                  // "" ou "HH:mm" (São Paulo)
 *       now: Date
 *       others?: readonly Appointment[]  // pode trazer qualquer consulta; a
 *                                        // função ignora a própria, as
 *                                        // canceladas e as de outro profissional
 *     }
 *     RescheduleError = { field: 'date' | 'time'; message: string }
 *   Ordem (D-23 item 4): data vazia, horário vazio, passado, domingo/feriado,
 *   horário fora da lista (D-24), mesmo instante atual, conflito (D-26).
 *   Devolve só o primeiro erro, ou `null`.
 * - rescheduleStart(date: string, time: string): Date
 *     o instante da data e do horário de parede de São Paulo, qualquer que
 *     seja o fuso do processo (D-23).
 */
import { describe, expect, it } from 'vitest'
import { rescheduleStart, validateReschedule } from '@/lib/reschedule'
import type { Appointment } from '@/lib/types'

const NOW = new Date('2026-12-18T14:00:00-03:00')

function appt(
  id: string,
  startInSaoPaulo: string,
  overrides: Partial<Appointment> = {},
): Appointment {
  return {
    id,
    patientName: `Paciente ${id}`,
    patientPhone: '(11) 90000-0001',
    professionalId: 'prof-1',
    start: new Date(`${startInSaoPaulo}:00-03:00`).toISOString(),
    durationMinutes: 30,
    status: 'awaiting_confirmation',
    ...overrides,
  }
}

const PAULA = appt('a6', '2026-12-18T15:00')
const NAME = 'Dra. Ana Exemplo'

function validate(
  date: string,
  time: string,
  extra: { others?: readonly Appointment[]; appointment?: Appointment } = {},
) {
  return validateReschedule({
    appointment: extra.appointment ?? PAULA,
    professionalName: NAME,
    date,
    time,
    now: NOW,
    others: extra.others,
  })
}

describe('rescheduleStart', () => {
  it('converte a hora de parede de São Paulo para o instante', () => {
    expect(rescheduleStart('2026-12-22', '11:00').toISOString()).toBe(
      '2026-12-22T14:00:00.000Z',
    )
  })
})

describe('validateReschedule: campos', () => {
  it('data vazia', () => {
    expect(validate('', '11:00')).toEqual({
      field: 'date',
      message: 'Escolha a nova data.',
    })
  })

  it('horário vazio', () => {
    expect(validate('2026-12-22', '')).toEqual({
      field: 'time',
      message: 'Escolha o horário.',
    })
  })

  it('data e horário válidos não dão erro', () => {
    expect(validate('2026-12-22', '11:00')).toBeNull()
  })

  it('data vazia vem antes de horário vazio', () => {
    expect(validate('', '')?.field).toBe('date')
  })
})

describe('validateReschedule: passado (D-09, D-04)', () => {
  it('dia anterior a hoje: erro na data', () => {
    expect(validate('2026-12-17', '11:00')).toEqual({
      field: 'date',
      message: 'Escolha uma data e um horário no futuro.',
    })
  })

  it.each(['13:00', '14:00'])(
    'hoje às %s (antes de agora ou igual a agora): erro no horário',
    (time) => {
      expect(validate('2026-12-18', time)).toEqual({
        field: 'time',
        message: 'Escolha uma data e um horário no futuro.',
      })
    },
  )

  it('hoje depois de agora é válido', () => {
    expect(validate('2026-12-18', '17:00')).toBeNull()
  })

  it('"hoje" é o dia de São Paulo mesmo perto da meia-noite', () => {
    // 23:30 de sexta em SP já é sábado em UTC.
    const lateNow = new Date('2026-12-18T23:30:00-03:00')
    const error = validateReschedule({
      appointment: PAULA,
      professionalName: NAME,
      date: '2026-12-18',
      time: '17:00',
      now: lateNow,
    })
    expect(error).toEqual({
      field: 'time',
      message: 'Escolha uma data e um horário no futuro.',
    })
  })
})

describe('validateReschedule: domingo e feriado (D-25)', () => {
  it('domingo', () => {
    expect(validate('2026-12-27', '11:00')).toEqual({
      field: 'date',
      message: 'A clínica não atende aos domingos. Escolha outro dia.',
    })
  })

  it('feriado com o nome', () => {
    expect(validate('2026-12-25', '11:00')).toEqual({
      field: 'date',
      message: '25/12 é feriado (Natal). Escolha outro dia.',
    })
    expect(validate('2027-01-01', '11:00')).toEqual({
      field: 'date',
      message:
        '01/01 é feriado (Confraternização Universal). Escolha outro dia.',
    })
  })

  it('feriado que cai num domingo usa o texto do feriado', () => {
    // 01/05/2033 é domingo e Dia do Trabalho.
    expect(validate('2033-05-01', '11:00')).toEqual({
      field: 'date',
      message: '01/05 é feriado (Dia do Trabalho). Escolha outro dia.',
    })
  })

  it('sábado é dia de atendimento', () => {
    expect(validate('2026-12-26', '11:00')).toBeNull()
  })
})

describe('validateReschedule: horário fora da lista (D-24)', () => {
  it.each(['07:30', '08:15', '17:45', '18:00'])('%s é recusado', (time) => {
    expect(validate('2026-12-22', time)).toEqual({
      field: 'time',
      message: 'Horário fora do atendimento da clínica.',
    })
  })

  it('consulta de 60 min não pode começar às 17:30', () => {
    const long = appt('x', '2026-12-18T15:00', { durationMinutes: 60 })
    expect(validate('2026-12-22', '17:30', { appointment: long })?.field).toBe(
      'time',
    )
    expect(validate('2026-12-22', '17:00', { appointment: long })).toBeNull()
  })
})

describe('validateReschedule: mesmo horário atual', () => {
  it('mesma data e mesmo horário', () => {
    expect(validate('2026-12-18', '15:00')).toEqual({
      field: 'time',
      message: 'Escolha uma data ou um horário diferente do atual.',
    })
  })

  it('mesma data com outro horário é válido', () => {
    expect(validate('2026-12-18', '17:00')).toBeNull()
  })
})

describe('validateReschedule: conflito (D-26)', () => {
  const LUCAS = appt('b2', '2026-12-22T10:00', {
    durationMinutes: 60,
    status: 'confirmed',
  })

  it('sobreposição parcial: mensagem com o intervalo do outro', () => {
    expect(validate('2026-12-22', '10:30', { others: [LUCAS] })).toEqual({
      field: 'time',
      message:
        'Dra. Ana Exemplo já tem uma consulta das 10:00 às 11:00 neste dia. Escolha outro horário.',
    })
  })

  it('nova consulta cobrindo a outra', () => {
    const long = appt('x', '2026-12-18T15:00', { durationMinutes: 120 })
    expect(
      validate('2026-12-22', '09:30', { appointment: long, others: [LUCAS] })
        ?.field,
    ).toBe('time')
  })

  it('nova consulta dentro da outra', () => {
    expect(validate('2026-12-22', '10:00', { others: [LUCAS] })?.field).toBe(
      'time',
    )
  })

  it.each(['09:30', '11:00'])('encostado (%s) não conflita', (time) => {
    expect(validate('2026-12-22', time, { others: [LUCAS] })).toBeNull()
  })

  it('consulta cancelada não conta', () => {
    const caio = appt('b3', '2026-12-22T14:00', { status: 'cancelled' })
    expect(validate('2026-12-22', '14:00', { others: [caio] })).toBeNull()
  })

  it('consulta de outro profissional não conta', () => {
    const bia = appt('b1', '2026-12-22T09:00', { professionalId: 'prof-2' })
    expect(validate('2026-12-22', '09:00', { others: [bia] })).toBeNull()
  })

  it('a própria consulta não conta (remarcar para o mesmo dia, horário vizinho)', () => {
    expect(validate('2026-12-18', '15:30', { others: [PAULA] })).toBeNull()
  })

  it('outros status ocupam a agenda', () => {
    for (const status of [
      'awaiting_confirmation',
      'confirmed',
      'completed',
      'no_show',
    ] as const) {
      const other = appt('o', '2026-12-22T11:00', { status })
      expect(validate('2026-12-22', '11:00', { others: [other] })?.field).toBe(
        'time',
      )
    }
  })

  it('erro de data vem antes do conflito', () => {
    const sunday = appt('s', '2026-12-27T11:00')
    expect(validate('2026-12-27', '11:00', { others: [sunday] })?.field).toBe(
      'date',
    )
  })
})
