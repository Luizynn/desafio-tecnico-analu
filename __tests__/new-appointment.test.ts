/**
 * Contrato proposto para `@/lib/new-appointment` (extras, issue #32; história
 * 05, seção 4; D-42 a D-45). Funções puras, usadas pelo modal e pela API fake.
 *
 * - normalizePatientName(name: string): string
 *     tira os espaços das pontas e junta espaços seguidos (D-43, item 2).
 * - validateNewAppointment(input, context): NewAppointmentResult
 *     input = { patientName, professionalId, date, time }  // como saem do
 *       modal: "" quando vazio, date "YYYY-MM-DD" e time "HH:mm" (São Paulo)
 *     context = { now: Date, professionals, others?: readonly Appointment[] }
 *     NewAppointmentResult =
 *       | { ok: true; patientName: string; start: Date }  // nome normalizado
 *       | { ok: false; field: 'patient' | 'professional' | 'date' | 'time';
 *           message: string }                             // só o primeiro erro
 *   Profissional fora de `professionals` vale como não escolhido.
 * - initialNewAppointmentValues(selectedDay, professionalFilter, now):
 *     { professionalId: string; date: string; time: string }  // D-44
 */
import { describe, expect, it } from 'vitest'
import {
  initialNewAppointmentValues,
  normalizePatientName,
  validateNewAppointment,
} from '@/lib/new-appointment'
import type { Appointment, Professional, Status } from '@/lib/types'

const NOW = new Date('2026-12-18T14:00:00-03:00')

const PROFESSIONALS: readonly Professional[] = [
  { id: 'prof-1', name: 'Dra. Ana Exemplo', specialty: 'Clínica geral' },
  { id: 'prof-2', name: 'Dr. Bruno Fictício', specialty: 'Dermatologia' },
]

function appt(
  id: string,
  startInSaoPaulo: string,
  professionalId: string,
  status: Status,
  durationMinutes = 30,
): Appointment {
  return {
    id,
    patientName: `Paciente ${id}`,
    patientPhone: '',
    professionalId,
    start: new Date(`${startInSaoPaulo}:00-03:00`).toISOString(),
    durationMinutes,
    status,
  }
}

const PAULA = appt('a6', '2026-12-18T15:00', 'prof-1', 'awaiting_confirmation')
const RUI = appt('a7', '2026-12-18T16:00', 'prof-2', 'cancelled')
const OTHERS = [PAULA, RUI]

const VALID = {
  patientName: 'Lia Exemplo',
  professionalId: 'prof-1',
  date: '2026-12-18',
  time: '16:30',
}

function validate(
  input: Partial<typeof VALID> = {},
  context: { now?: Date; others?: readonly Appointment[] } = {},
) {
  return validateNewAppointment(
    { ...VALID, ...input },
    {
      now: context.now ?? NOW,
      professionals: PROFESSIONALS,
      others: context.others ?? OTHERS,
    },
  )
}

const error = (field: string, message: string) => ({
  ok: false,
  field,
  message,
})

const NO_NAME = 'Informe o nome do paciente.'
const LONG_NAME = 'O nome do paciente pode ter no máximo 80 caracteres.'
const PAST = 'Escolha uma data e um horário no futuro.'
const SUNDAY = 'A clínica não atende aos domingos. Escolha outro dia.'
const OUTSIDE = 'Horário fora do atendimento da clínica.'
const conflict = (from: string, to: string) =>
  `Dra. Ana Exemplo já tem uma consulta das ${from} às ${to} neste dia. Escolha outro horário.`

describe('normalizePatientName (D-43)', () => {
  it.each([
    ['  Lia Exemplo  ', 'Lia Exemplo'],
    ['Lia    Exemplo', 'Lia Exemplo'],
    ['lia da SILVA 2º', 'lia da SILVA 2º'],
    ['   ', ''],
  ])('%j vira %j', (raw, expected) => {
    expect(normalizePatientName(raw)).toBe(expected)
  })
})

describe('validateNewAppointment: caso válido', () => {
  it('devolve o nome normalizado e o instante do início em São Paulo', () => {
    expect(validate({ patientName: '  Lia   Exemplo ' })).toEqual({
      ok: true,
      patientName: 'Lia Exemplo',
      start: new Date('2026-12-18T19:30:00.000Z'),
    })
  })
})

describe('validateNewAppointment: nome (CA-204)', () => {
  it.each(['', '    '])('%j pede o nome', (patientName) => {
    expect(validate({ patientName })).toEqual(error('patient', NO_NAME))
  })

  it('81 caracteres passam do limite', () => {
    expect(validate({ patientName: 'a'.repeat(81) })).toEqual(
      error('patient', LONG_NAME),
    )
  })

  it('80 caracteres são aceitos', () => {
    expect(validate({ patientName: 'a'.repeat(80) })).toMatchObject({
      ok: true,
    })
  })

  it('o limite conta depois de normalizar', () => {
    const patientName = `  ${'a'.repeat(40)}     ${'b'.repeat(39)}  `
    expect(validate({ patientName })).toMatchObject({ ok: true })
  })

  it('conta caracteres, e não unidades de código', () => {
    expect(validate({ patientName: '𝔸'.repeat(80) })).toMatchObject({
      ok: true,
    })
  })
})

describe('validateNewAppointment: campos vazios e ordem (CA-205)', () => {
  const empty = { patientName: '', professionalId: '', date: '', time: '' }

  it.each([
    [empty, 'patient', NO_NAME],
    [
      { ...empty, patientName: 'Lia' },
      'professional',
      'Escolha o profissional.',
    ],
    [
      { ...empty, patientName: 'Lia', professionalId: 'prof-1' },
      'date',
      'Escolha a data.',
    ],
    [{ ...VALID, time: '' }, 'time', 'Escolha o horário.'],
  ])('só o primeiro erro: %j', (input, field, message) => {
    expect(validate(input)).toEqual(error(field, message))
  })

  it('profissional que não existe', () => {
    expect(validate({ professionalId: 'prof-9' })).toEqual(
      error('professional', 'Escolha o profissional.'),
    )
  })

  it('data que não existe no calendário', () => {
    expect(validate({ date: '2026-02-30' })).toEqual(
      error('date', 'Escolha a data.'),
    )
  })
})

describe('validateNewAppointment: passado, dia fechado e horário (CA-206, CA-207, CA-222)', () => {
  it.each([
    ['2026-12-17', '10:00', 'date', PAST],
    ['2026-12-18', '14:00', 'time', PAST],
    ['2026-12-18', '13:30', 'time', PAST],
    ['2026-12-20', '10:00', 'date', SUNDAY],
    [
      '2026-12-25',
      '10:00',
      'date',
      '25/12 é feriado (Natal). Escolha outro dia.',
    ],
    [
      '2027-01-01',
      '10:00',
      'date',
      '01/01 é feriado (Confraternização Universal). Escolha outro dia.',
    ],
    ['2026-12-19', '08:15', 'time', OUTSIDE],
    ['2026-12-19', '07:30', 'time', OUTSIDE],
    ['2026-12-19', '18:00', 'time', OUTSIDE],
  ])('%s %s é recusado', (date, time, field, message) => {
    expect(validate({ date, time })).toEqual(error(field, message))
  })

  it.each([
    ['2026-12-18', '14:30'],
    ['2026-12-19', '10:00'],
    ['2026-12-19', '08:00'],
    ['2026-12-19', '17:30'],
  ])('%s %s é aceito', (date, time) => {
    expect(validate({ date, time })).toMatchObject({ ok: true })
  })
})

describe('validateNewAppointment: conflito (CA-208, CA-209; D-26)', () => {
  it('mesmo profissional no mesmo horário', () => {
    expect(validate({ time: '15:00' })).toEqual(
      error('time', conflict('15:00', '15:30')),
    )
  })

  it('sobreposição com o meio de uma consulta mais longa', () => {
    const long = appt('x', '2026-12-19T09:00', 'prof-1', 'confirmed', 60)
    expect(
      validate({ date: '2026-12-19', time: '09:30' }, { others: [long] }),
    ).toEqual(error('time', conflict('09:00', '10:00')))
  })

  it.each([
    ['cancelada não conta', { professionalId: 'prof-2', time: '16:00' }],
    [
      'outro profissional não conta',
      { professionalId: 'prof-2', time: '15:00' },
    ],
    ['terminar quando a outra começa não conta', { time: '14:30' }],
    ['começar quando a outra termina não conta', { time: '15:30' }],
  ])('%s', (_name, input) => {
    expect(validate(input)).toMatchObject({ ok: true })
  })

  it('sem as outras consultas, não confere conflito', () => {
    expect(validate({ time: '15:00' }, { others: [] })).toMatchObject({
      ok: true,
    })
  })
})

describe('outro fuso no processo (D-01)', () => {
  it.each(['Asia/Tokyo', 'America/New_York'])(
    '%s: mesmo resultado perto da meia-noite de São Paulo',
    (zone) => {
      const original = process.env.TZ
      process.env.TZ = zone
      try {
        const now = new Date('2026-12-18T23:30:00-03:00')
        expect(
          validate({ date: '2026-12-18', time: '17:30' }, { now }),
        ).toEqual(error('time', PAST))
        expect(
          validate({ date: '2026-12-19', time: '08:00' }, { now }),
        ).toEqual({
          ok: true,
          patientName: 'Lia Exemplo',
          start: new Date('2026-12-19T11:00:00.000Z'),
        })
        expect(initialNewAppointmentValues('2026-12-18', 'all', now).date).toBe(
          '2026-12-19',
        )
      } finally {
        if (original === undefined) delete process.env.TZ
        else process.env.TZ = original
      }
    },
  )
})

describe('initialNewAppointmentValues (CA-201, CA-202; D-44)', () => {
  it.each([
    ['2026-12-16', NOW, '2026-12-18'],
    ['2026-12-18', NOW, '2026-12-18'],
    ['2026-12-19', NOW, '2026-12-19'],
    ['2026-12-20', NOW, '2026-12-21'],
    ['2026-12-25', NOW, '2026-12-26'],
    ['2026-12-18', new Date('2026-12-18T17:45:00-03:00'), '2026-12-19'],
    ['2026-12-18', new Date('2026-12-18T17:30:00-03:00'), '2026-12-19'],
    ['2026-12-18', new Date('2026-12-18T17:29:00-03:00'), '2026-12-18'],
  ])('dia %s com agora %s: data %s, sem horário', (day, now, date) => {
    expect(initialNewAppointmentValues(day, 'all', now)).toEqual({
      professionalId: '',
      date,
      time: '',
    })
  })

  it('o profissional vem do filtro', () => {
    expect(
      initialNewAppointmentValues('2026-12-18', 'prof-2', NOW).professionalId,
    ).toBe('prof-2')
  })
})
