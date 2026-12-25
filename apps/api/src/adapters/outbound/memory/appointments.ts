import { AppointmentConflictError } from '../../../application/errors'
import type {
  Appointment,
  AppointmentRepository,
  Cancellation,
  NewAppointment,
} from '../../../application/ports/repositories'
import { overlaps, type Interval } from '../../../domain/interval'
import { isOpenStatus, type OpenStatus } from '../../../domain/transitions'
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
  // O status de antes do cancelamento (API-D-26, item 4), fora da consulta
  // porque não faz parte de `Appointment`: é a coluna `status_before_cancel`.
  const statusesBeforeCancel = new Map<string, OpenStatus>()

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

      if (conflictsWithActive(appointment)) throw new AppointmentConflictError()

      appointments.set(appointment.id, appointment)
      return structuredClone(appointment)
    },

    async updateStatus(id, { from, to, start }) {
      const stored = find(id)
      // Condicional como o `UPDATE ... WHERE status = from AND start_at =
      // start` (API-D-25, item 6). Compara instantes, não objetos `Date`.
      if (
        !stored ||
        stored.status !== from ||
        stored.start.getTime() !== start.getTime()
      )
        return null
      stored.status = to
      return structuredClone(stored)
    },

    async reschedule(id, { start, end, fromStart }) {
      const stored = find(id)
      // Condicional como o `UPDATE` do banco: status aberto e o início que as
      // conferências leram (API-D-27, item 5).
      if (
        !stored ||
        !isOpenStatus(stored.status) ||
        stored.start.getTime() !== fromStart.getTime()
      )
        return null

      const moved: Appointment = {
        ...stored,
        start: new Date(start.getTime()),
        end: new Date(end.getTime()),
        // Remarcar volta a aguardando confirmação e passa por todas as
        // regras, então o encaixe deixa de valer (API-D-27, itens 3 e 4).
        status: 'scheduled',
        override: null,
      }
      if (conflictsWithActive(moved)) throw new AppointmentConflictError()

      appointments.set(moved.id, moved)
      return structuredClone(moved)
    },

    async undoCancellation(id) {
      const stored = find(id)
      if (!stored || stored.status !== 'cancelled') return null
      // Cancelada sem status guardado (como a do seed) não se desfaz
      // (API-D-28, item 2).
      const previous = statusesBeforeCancel.get(stored.id)
      if (previous === undefined) return null

      // O resto da consulta (horário, paciente, serviço, encaixe) não muda.
      const restored: Appointment = {
        ...stored,
        status: previous,
        cancelledAt: null,
        cancellationReason: null,
      }
      // Volta a ocupar o horário: a constraint confere como numa marcação, e
      // com conflito nada muda, nem o status guardado (API-D-28, item 4).
      if (conflictsWithActive(restored)) throw new AppointmentConflictError()

      appointments.set(restored.id, restored)
      statusesBeforeCancel.delete(restored.id)
      return structuredClone(restored)
    },

    async cancel(id, cancellation: Cancellation) {
      const stored = find(id)
      if (!stored) return null
      // Só muda status aberto (API-D-26): cancelar de novo devolve a consulta
      // como está, com o primeiro instante, motivo e status anterior
      // (API-D-17), e a realizada volta sem mudar.
      if (isOpenStatus(stored.status)) {
        statusesBeforeCancel.set(stored.id, stored.status)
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

  /**
   * Imita a exclusion constraint appointments_no_overlap (API-D-04): mesmo
   * profissional, intervalos [start, end) sobrepostos, só entre consultas não
   * canceladas. A própria consulta não conta, como no `UPDATE` do banco. A
   * regra de sobreposição é a do domínio.
   */
  function conflictsWithActive(appointment: Appointment): boolean {
    return [...appointments.values()].some(
      (other) =>
        other.id !== appointment.id &&
        other.status !== 'cancelled' &&
        other.professionalId === appointment.professionalId &&
        overlaps(other, appointment),
    )
  }
}
