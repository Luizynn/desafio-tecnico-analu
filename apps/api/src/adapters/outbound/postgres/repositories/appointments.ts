import { and, asc, eq, gt, lt } from 'drizzle-orm'
import { AppointmentConflictError } from '../../../../application/errors'
import type {
  Appointment,
  AppointmentRepository,
} from '../../../../application/ports/repositories'
import type { Database } from '../client'
import { appointments } from '../schema'
import { parseUuid } from './rows'

// Colunas do banco com os nomes da porta. Os instantes são `timestamptz` em
// modo `date` (API-D-03): o Drizzle grava `toISOString()` e lê o texto com o
// offset da sessão, então o resultado não depende do `TimeZone` do banco nem
// do `TZ` do processo.
const appointmentColumns = {
  id: appointments.id,
  professionalId: appointments.professionalId,
  patientName: appointments.patientName,
  start: appointments.startAt,
  end: appointments.endAt,
  durationMinutes: appointments.durationMinutes,
  serviceId: appointments.serviceId,
  status: appointments.status,
  cancelledAt: appointments.cancelledAt,
  cancellationReason: appointments.cancellationReason,
}

/** SQLSTATE `exclusion_violation`, disparado pela `appointments_no_overlap`. */
const EXCLUSION_VIOLATION = '23P01'

/**
 * O Drizzle embrulha o erro do postgres.js num `DrizzleQueryError` e põe o
 * original em `cause`; por isso o código é procurado na cadeia de causas.
 */
function isExclusionViolation(error: unknown): boolean {
  for (let current = error; current instanceof Error; current = current.cause)
    if ((current as { code?: unknown }).code === EXCLUSION_VIOLATION)
      return true
  return false
}

export function createAppointmentRepository(
  db: Database,
): AppointmentRepository {
  async function findById(rawId: string): Promise<Appointment | null> {
    const id = parseUuid(rawId)
    if (!id) return null

    const [found] = await db
      .select(appointmentColumns)
      .from(appointments)
      .where(eq(appointments.id, id))
    return found ?? null
  }

  return {
    findById,

    async listByProfessional(rawProfessionalId, period) {
      const professionalId = parseUuid(rawProfessionalId)
      if (!professionalId) return []

      // Sobreposição com [period.start, period.end) (API-D-06): encostar nas
      // pontas fica de fora. Canceladas entram.
      return (
        db
          .select(appointmentColumns)
          .from(appointments)
          .where(
            and(
              eq(appointments.professionalId, professionalId),
              lt(appointments.startAt, period.end),
              gt(appointments.endAt, period.start),
            ),
          )
          // O id só desempata, para a ordem não variar entre chamadas.
          .orderBy(asc(appointments.startAt), asc(appointments.id))
      )
    },

    async create(appointment) {
      try {
        const [created] = await db
          .insert(appointments)
          .values({
            professionalId: appointment.professionalId,
            patientName: appointment.patientName,
            startAt: appointment.start,
            endAt: appointment.end,
            durationMinutes: appointment.durationMinutes,
            serviceId: appointment.serviceId,
          })
          .returning(appointmentColumns)
        return created!
      } catch (error) {
        // A constraint é a garantia contra marcação dupla simultânea (API-D-04):
        // o caso de uso traduz este erro em `SLOT_TAKEN`.
        if (isExclusionViolation(error))
          throw new AppointmentConflictError({ cause: error })
        throw error
      }
    },

    async cancel(rawId, cancellation) {
      const id = parseUuid(rawId)
      if (!id) return null

      // Uma instrução só, condicionada a 'scheduled' (API-D-17). Com dois
      // cancelamentos simultâneos, o segundo espera a trava da linha, relê a
      // condição já com 'cancelled' e não atualiza nada: o instante e o motivo
      // do primeiro ficam.
      const [cancelled] = await db
        .update(appointments)
        .set({
          status: 'cancelled',
          cancelledAt: cancellation.cancelledAt,
          cancellationReason: cancellation.reason,
        })
        .where(
          and(eq(appointments.id, id), eq(appointments.status, 'scheduled')),
        )
        .returning(appointmentColumns)
      if (cancelled) return cancelled

      // Nada mudou: ou já estava cancelada (devolve como está) ou não existe.
      return findById(id)
    },
  }
}
