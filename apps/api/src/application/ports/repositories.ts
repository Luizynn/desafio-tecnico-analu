/**
 * Portas de persistência (API-D-02). O comportamento de cada método está no
 * topo de test/adapters/outbound/repository-contract.ts.
 */
import type {
  AppointmentStatus,
  BookedAppointment,
} from '../../domain/availability'
import type { Clinic, Professional, Service } from '../../domain/entities'
import type { Interval } from '../../domain/interval'
import type { RejectionCode } from '../../domain/rejection'
import type { TargetStatus } from '../../domain/transitions'

/** O profissional do domínio e a clínica a que ele pertence. */
export interface ProfessionalRecord extends Professional {
  clinicId: string
}

/** O serviço do domínio e a clínica a que ele pertence. */
export interface ServiceRecord extends Service {
  clinicId: string
}

/** O profissional como aparece na leitura da clínica (API-D-29). */
export interface ProfessionalProfile {
  id: string
  clinicId: string
  name: string
  specialty: string
  durationMinutes: number
}

/**
 * Regras que o encaixe pode ignorar (API-D-22). Passado e horário ocupado
 * nunca: são os únicos motivos que o encaixe continua a respeitar.
 */
export type OverridableRejectionCode = Exclude<
  RejectionCode,
  'IN_THE_PAST' | 'SLOT_TAKEN'
>

// `Record` sobre os códigos: um código novo que o encaixe possa ignorar não
// compila enquanto não entrar aqui. A ordem é a da API-D-16.
const OVERRIDABLE: Record<OverridableRejectionCode, true> = {
  TOO_SOON: true,
  BEYOND_HORIZON: true,
  CLINIC_BLOCKED: true,
  PROFESSIONAL_BLOCKED: true,
  OUTSIDE_WORKING_HOURS: true,
}

/**
 * Os mesmos códigos em tempo de execução: o que `overriddenRules` pode conter
 * no banco e na resposta HTTP.
 */
export const OVERRIDABLE_REJECTION_CODES = Object.keys(
  OVERRIDABLE,
) as readonly OverridableRejectionCode[]

export function isOverridableRejectionCode(
  code: string,
): code is OverridableRejectionCode {
  return Object.hasOwn(OVERRIDABLE, code)
}

/** O registro do encaixe (API-D-22). Sem login, não guarda quem fez. */
export interface AppointmentOverride {
  reason: string
  /** Na ordem da API-D-16; vazia se nenhuma regra falhou. */
  overriddenRules: OverridableRejectionCode[]
  /** Instante do relógio na marcação. */
  at: Date
}

export interface Appointment extends BookedAppointment {
  id: string
  patientName: string
  durationMinutes: number
  serviceId: string | null
  override: AppointmentOverride | null
  cancelledAt: Date | null
  cancellationReason: string | null
}

/** O que se informa ao gravar; `id` e a situação são do repositório. */
export type NewAppointment = Omit<
  Appointment,
  'id' | 'status' | 'cancelledAt' | 'cancellationReason'
>

export interface Cancellation {
  cancelledAt: Date
  reason: string
}

export interface ClinicRepository {
  findById(id: string): Promise<Clinic | null>
}

export interface ProfessionalRepository {
  findById(id: string): Promise<ProfessionalRecord | null>
  /** Os profissionais da clínica, por nome. */
  listByClinic(clinicId: string): Promise<ProfessionalProfile[]>
}

export interface ServiceRepository {
  findById(id: string): Promise<ServiceRecord | null>
  /** Os serviços da clínica, por nome. */
  listByClinic(clinicId: string): Promise<ServiceRecord[]>
}

export interface AppointmentRepository {
  findById(id: string): Promise<Appointment | null>
  listByProfessional(
    professionalId: string,
    period: Interval,
  ): Promise<Appointment[]>
  /**
   * As consultas dos profissionais da clínica com início em
   * [period.start, period.end), por início e id.
   */
  listByClinic(clinicId: string, period: Interval): Promise<Appointment[]>
  /** Lança `AppointmentConflictError` se sobrepuser uma consulta ativa. */
  create(appointment: NewAppointment): Promise<Appointment>
  cancel(id: string, cancellation: Cancellation): Promise<Appointment | null>
  /**
   * Muda o status só se ele ainda for `from` e o início ainda for o instante
   * `start`, os dois que a regra conferiu; senão, `null` e nada muda
   * (API-D-25, item 6).
   */
  updateStatus(
    id: string,
    change: { from: AppointmentStatus; to: TargetStatus; start: Date },
  ): Promise<Appointment | null>
  /**
   * Muda o horário só de consulta `scheduled`, `confirmed` ou `no_show` cujo
   * início ainda é o instante `fromStart`, o que as conferências leram. A
   * consulta volta a `scheduled` sem encaixe; senão, `null` e nada muda. Lança
   * `AppointmentConflictError` se sobrepuser outra consulta ativa (API-D-27).
   */
  reschedule(
    id: string,
    change: Interval & { fromStart: Date },
  ): Promise<Appointment | null>
  /**
   * Volta a consulta cancelada ao status anterior guardado (API-D-28); sem ele,
   * ou não estando cancelada, `null` e nada muda. Lança
   * `AppointmentConflictError` se o horário foi ocupado.
   */
  undoCancellation(id: string): Promise<Appointment | null>
}

export interface Repositories {
  clinics: ClinicRepository
  professionals: ProfessionalRepository
  appointments: AppointmentRepository
  services: ServiceRepository
}
