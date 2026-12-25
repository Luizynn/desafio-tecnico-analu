import { AppointmentConflictError } from '../../../application/errors'
import type {
  Appointment,
  AppointmentRepository,
  Cancellation,
  NewAppointment,
} from '../../../application/ports/repositories'
import { overlaps, type Interval } from '../../../domain/interval'
import { normalizeId, requireId } from './ids'

/**
 * O que as chaves estrangeiras de `appointments` conferem no banco, e a
 * clínica de cada profissional, que a leitura por clínica precisa.
 */
export interface MemoryReferences {
  professionalExists: (id: string) => boolean
  serviceExists: (id: string) => boolean
  /** A clínica do profissional, ou `undefined` se ele não existe. */
  clinicOfProfessional: (id: string) => string | undefined
}

/**
 * Consultas guardadas num `Map` por id. Tudo o que entra e sai é copiado com
 * `structuredClone` (que copia também os `Date`), para quem chama não
 * conseguir mudar o gravado mexendo no objeto que tem na mão.
 *
 * Cada método faz a leitura e a escrita sem `await` no meio, então dois
 * pedidos simultâneos nunca se intercalam: é o equivalente em memória da
 * transação do banco.
 */
export function createMemoryAppointments({
  professionalExists,
  serviceExists,
  clinicOfProfessional,
}: MemoryReferences): AppointmentRepository {
  const appointments = new Map<string, Appointment>()

  return {
    async findById(id) {
      const stored = find(id)
      return stored ? structuredClone(stored) : null
    },

    async listByProfessional(professionalId, period: Interval) {
      const id = normalizeId(professionalId)
      if (id === null) return []
      return [...appointments.values()]
        .filter(
          (appointment) =>
            appointment.professionalId === id && overlaps(appointment, period),
        )
        .sort((a, b) => a.start.getTime() - b.start.getTime())
        .map((appointment) => structuredClone(appointment))
    },

    async listByClinic(rawClinicId, period: Interval) {
      const clinicId = normalizeId(rawClinicId)
      if (clinicId === null) return []
      // Só o início conta, em [period.start, period.end): a consulta das 23:30
      // do último dia entra mesmo terminando no dia seguinte.
      return [...appointments.values()]
        .filter(
          (appointment) =>
            clinicOfProfessional(appointment.professionalId) === clinicId &&
            appointment.start >= period.start &&
            appointment.start < period.end,
        )
        .sort(
          (a, b) =>
            a.start.getTime() - b.start.getTime() ||
            (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
        )
        .map((appointment) => structuredClone(appointment))
    },

    async create(data: NewAppointment) {
      const professionalId = requireId(data.professionalId, 'professionalId')
      // Imita a chave estrangeira de appointments.professional_id.
      if (!professionalExists(professionalId))
        throw new Error(`Profissional não encontrado: "${professionalId}"`)
      // E a de appointments.service_id, que aceita nulo (sem serviço).
      const serviceId =
        data.serviceId === null ? null : requireId(data.serviceId, 'serviceId')
      if (serviceId !== null && !serviceExists(serviceId))
        throw new Error(`Serviço não encontrado: "${serviceId}"`)

      // Monta campo a campo para não guardar propriedades a mais que o
      // objeto de entrada traga (o banco só grava as colunas que tem).
      const appointment: Appointment = {
        id: crypto.randomUUID(),
        professionalId,
        patientName: data.patientName,
        start: new Date(data.start.getTime()),
        end: new Date(data.end.getTime()),
        durationMinutes: data.durationMinutes,
        serviceId,
        override: data.override && {
          reason: data.override.reason,
          overriddenRules: [...data.override.overriddenRules],
          at: new Date(data.override.at.getTime()),
        },
        status: 'scheduled',
        cancelledAt: null,
        cancellationReason: null,
      }

      // Imita a exclusion constraint appointments_no_overlap (API-D-04):
      // mesmo profissional, intervalos [start, end) sobrepostos, só entre
      // consultas não canceladas. A regra de sobreposição é a do domínio.
      const conflicts = [...appointments.values()].some(
        (other) =>
          other.status !== 'cancelled' &&
          other.professionalId === professionalId &&
          overlaps(other, appointment),
      )
      if (conflicts) throw new AppointmentConflictError()

      appointments.set(appointment.id, appointment)
      return structuredClone(appointment)
    },

    async updateStatus() {
      throw new Error('não implementado')
    },

    async reschedule() {
      throw new Error('não implementado')
    },

    async cancel(id, cancellation: Cancellation) {
      const stored = find(id)
      if (!stored) return null
      // Só muda se ainda estiver marcada: cancelar de novo devolve a
      // consulta como está, com o primeiro instante e motivo (API-D-17).
      if (stored.status === 'scheduled') {
        stored.status = 'cancelled'
        stored.cancelledAt = new Date(cancellation.cancelledAt.getTime())
        stored.cancellationReason = cancellation.reason
      }
      return structuredClone(stored)
    },
  }

  function find(id: string): Appointment | undefined {
    const normalized = normalizeId(id)
    return normalized === null ? undefined : appointments.get(normalized)
  }
}
