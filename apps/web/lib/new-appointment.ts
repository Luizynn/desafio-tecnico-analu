/**
 * Nova consulta (D-42 a D-45): nome do paciente, validação e valores iniciais
 * do modal. Funções puras, usadas pelo modal "Nova consulta" e pela API fake.
 *
 * Data e horário chegam como texto de parede de São Paulo ("YYYY-MM-DD" e
 * "HH:mm"), como saem dos campos; a regra de horário válido é a mesma do
 * remarcar (`appointment-slot`, D-45, item 5).
 */
import {
  slotStart,
  validateSlotConflict,
  validateSlotTiming,
} from './appointment-slot'
import {
  availableStartTimes,
  DEFAULT_APPOINTMENT_MINUTES,
} from './clinic-hours'
import { toMillis, type Instant } from './clinic-time'
import { isClinicClosed } from './holidays'
import type { Appointment, Professional } from './types'
import { addDays, todayKey, type DayKey } from './week'

/** Campo do modal em que um erro aparece (D-45, item 2). */
export type NewAppointmentField = 'patient' | 'professional' | 'date' | 'time'

/** Os quatro campos do modal, como saem dele ("" quando vazio). */
export interface NewAppointmentInput {
  readonly patientName: string
  readonly professionalId: string
  /** "" ou "YYYY-MM-DD" (São Paulo). */
  readonly date: string
  /** "" ou "HH:mm" (São Paulo). */
  readonly time: string
}

export interface NewAppointmentContext {
  /** O "agora" do clique em "Criar consulta" (D-44, item 5). */
  readonly now: Instant
  /** Profissional fora desta lista vale como não escolhido. */
  readonly professionals: readonly Professional[]
  /**
   * Consultas para conferir conflito. A tela passa as da semana em cache, e
   * a API fake passa todas (D-45, item 4). Sem elas, o conflito não é conferido.
   */
  readonly others?: readonly Appointment[]
}

export type NewAppointmentResult =
  | {
      readonly ok: true
      /** Nome já normalizado (D-43, item 2). */
      readonly patientName: string
      readonly start: Date
    }
  | {
      readonly ok: false
      readonly field: NewAppointmentField
      readonly message: string
    }

/** Limite do nome, contado em caracteres depois de normalizar (D-43, item 3). */
export const PATIENT_NAME_MAX_LENGTH = 80

export const NEW_APPOINTMENT_MESSAGES = {
  emptyPatient: 'Informe o nome do paciente.',
  longPatient: `O nome do paciente pode ter no máximo ${PATIENT_NAME_MAX_LENGTH} caracteres.`,
  emptyProfessional: 'Escolha o profissional.',
  emptyDate: 'Escolha a data.',
} as const

/** Tira os espaços das pontas e junta espaços seguidos num só (D-43, item 2). */
export function normalizePatientName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

/**
 * Primeiro erro, na ordem da D-45 (item 2): paciente, profissional e depois a
 * regra comum de horário válido (data, horário, passado, dia fechado,
 * atendimento e conflito). Sem erro, devolve o nome normalizado e o início.
 */
export function validateNewAppointment(
  input: NewAppointmentInput,
  { now, professionals, others = [] }: NewAppointmentContext,
): NewAppointmentResult {
  const patientName = normalizePatientName(input.patientName)
  if (patientName === '') {
    return fail('patient', NEW_APPOINTMENT_MESSAGES.emptyPatient)
  }
  // O spread conta caracteres (pontos de código), e não unidades UTF-16.
  if ([...patientName].length > PATIENT_NAME_MAX_LENGTH) {
    return fail('patient', NEW_APPOINTMENT_MESSAGES.longPatient)
  }

  const professional = professionals.find((p) => p.id === input.professionalId)
  if (!professional) {
    return fail('professional', NEW_APPOINTMENT_MESSAGES.emptyProfessional)
  }

  const slotError =
    validateSlotTiming({
      date: input.date,
      time: input.time,
      durationMinutes: DEFAULT_APPOINTMENT_MINUTES,
      now,
      emptyDateMessage: NEW_APPOINTMENT_MESSAGES.emptyDate,
    }) ??
    validateSlotConflict({
      start: slotStart(input.date, input.time),
      durationMinutes: DEFAULT_APPOINTMENT_MINUTES,
      professionalId: professional.id,
      professionalName: professional.name,
      others,
    })
  if (slotError) return fail(slotError.field, slotError.message)

  return { ok: true, patientName, start: slotStart(input.date, input.time) }
}

function fail(
  field: NewAppointmentField,
  message: string,
): NewAppointmentResult {
  return { ok: false, field, message }
}

/**
 * A consulta como ela nasce (D-42): Aguardando confirmação, 30 minutos e sem
 * telefone. A API fake usa com o id definitivo; a tela, com o provisório.
 */
export function buildNewAppointment({
  id,
  patientName,
  professionalId,
  start,
}: {
  readonly id: Appointment['id']
  readonly patientName: string
  readonly professionalId: Professional['id']
  readonly start: Date
}): Appointment {
  return {
    id,
    patientName,
    patientPhone: '',
    professionalId,
    start: start.toISOString(),
    durationMinutes: DEFAULT_APPOINTMENT_MINUTES,
    status: 'awaiting_confirmation',
  }
}

/** Valores iniciais do modal (D-44); o paciente sempre começa vazio. */
export interface NewAppointmentInitialValues {
  readonly professionalId: string
  readonly date: DayKey
  readonly time: string
}

/**
 * D-44: o profissional vem do filtro (vazio com "Todos"); a data parte do dia
 * selecionado, sobe para hoje se ele já passou, pula para amanhã se hoje não
 * tem mais nenhum horário depois de `now` (D-04) e avança enquanto a clínica
 * estiver fechada (D-12). O horário vem sem escolha.
 */
export function initialNewAppointmentValues(
  selectedDay: DayKey,
  professionalFilter: 'all' | Professional['id'],
  now: Instant,
): NewAppointmentInitialValues {
  const today = todayKey(now)
  let date = selectedDay < today ? today : selectedDay
  if (date === today) {
    const lastStart = availableStartTimes(DEFAULT_APPOINTMENT_MINUTES).at(-1)
    const hasSlotLeft =
      lastStart !== undefined &&
      slotStart(today, lastStart).getTime() > toMillis(now)
    if (!hasSlotLeft) date = addDays(today, 1)
  }
  while (isClinicClosed(date)) date = addDays(date, 1)

  return {
    professionalId: professionalFilter === 'all' ? '' : professionalFilter,
    date,
    time: '',
  }
}
