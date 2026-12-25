import { and, asc, eq, gt, lt, sql } from 'drizzle-orm'
import { AppointmentConflictError } from '../../../../application/errors'
import type {
  Appointment,
  AppointmentRepository,
  NewAppointment,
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
  // Ainda sem colunas de encaixe (B6-T4).
  override: sql<null>`NULL`,
  status: appointments.status,
  cancelledAt: appointments.cancelledAt,
  cancellationReason: appointments.cancellationReason,
}

/** SQLSTATE `exclusion_violation`, disparado pela `appointments_no_overlap`. */
const EXCLUSION_VIOLATION = '23P01'

/** SQLSTATE `deadlock_detected`. */
const DEADLOCK_DETECTED = '40P01'

/** Tentativas de gravar uma consulta quando o banco acusa deadlock. */
const MAX_CREATE_ATTEMPTS = 3

/**
 * O Drizzle embrulha o erro do postgres.js num `DrizzleQueryError` e põe o
 * original em `cause`; por isso o código é procurado na cadeia de causas.
 */
function hasSqlState(error: unknown, sqlState: string): boolean {
  for (let current = error; current instanceof Error; current = current.cause)
    if ((current as { code?: unknown }).code === sqlState) return true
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

  async function insert(appointment: NewAppointment): Promise<Appointment> {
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
      // Duas inserções sobrepostas ao mesmo tempo podem entrar em deadlock na
      // exclusion constraint: cada uma já pôs a sua entrada no índice GiST e,
      // ao procurar conflitos, acha a da outra ainda sem commit e espera por
      // ela. O Postgres derruba uma das duas com `40P01` e desfaz a transação
      // dela (o INSERT é uma instrução só, sem nada gravado antes). Repetir é
      // seguro: a nova tentativa vê o vencedor já gravado e recebe `23P01`,
      // ou grava, se o vencedor não ficou. Deadlock que se repete em todas as
      // tentativas não é tratado como horário ocupado: o erro sobe como veio.
      for (let attempt = 1; ; attempt++) {
        try {
          return await insert(appointment)
        } catch (error) {
          // A constraint é a garantia contra marcação dupla simultânea
          // (API-D-04): o caso de uso traduz este erro em `SLOT_TAKEN`.
          if (hasSqlState(error, EXCLUSION_VIOLATION))
            throw new AppointmentConflictError({ cause: error })
          if (
            hasSqlState(error, DEADLOCK_DETECTED) &&
            attempt < MAX_CREATE_ATTEMPTS
          )
            continue
          throw error
        }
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
