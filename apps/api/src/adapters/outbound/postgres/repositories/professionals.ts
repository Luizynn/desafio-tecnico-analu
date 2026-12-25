import { asc, eq } from 'drizzle-orm'
import type { ProfessionalRepository } from '../../../../application/ports/repositories'
import type { Weekday } from '../../../../domain/clinic-time'
import type { WorkingPeriod } from '../../../../domain/entities'
import { compareByName } from '../../../../domain/names'
import type { Database } from '../client'
import { blocks, professionals, workingHours } from '../schema'
import {
  blockFromRow,
  parseUuid,
  wallTimeFromDatabase,
  weekdayFromNumber,
} from './rows'

export function createProfessionalRepository(
  db: Database,
): ProfessionalRepository {
  return {
    async findById(rawId) {
      const id = parseUuid(rawId)
      if (!id) return null

      const [professional] = await db
        .select({
          id: professionals.id,
          clinicId: professionals.clinicId,
          name: professionals.name,
          durationMinutes: professionals.appointmentDurationMinutes,
        })
        .from(professionals)
        .where(eq(professionals.id, id))
      if (!professional) return null

      const [hourRows, blockRows] = await Promise.all([
        // A ordem por início é a que o domínio espera dentro de cada dia.
        db
          .select()
          .from(workingHours)
          .where(eq(workingHours.professionalId, id))
          .orderBy(asc(workingHours.weekday), asc(workingHours.startTime)),
        db.select().from(blocks).where(eq(blocks.professionalId, id)),
      ])

      const hoursByDay: Partial<Record<Weekday, WorkingPeriod[]>> = {}
      for (const row of hourRows) {
        const day = weekdayFromNumber(row.weekday)
        ;(hoursByDay[day] ??= []).push({
          start: wallTimeFromDatabase(row.startTime),
          end: wallTimeFromDatabase(row.endTime),
        })
      }

      return {
        ...professional,
        workingHours: hoursByDay,
        blocks: blockRows.map(blockFromRow),
      }
    },
    async listByClinic(rawClinicId) {
      const clinicId = parseUuid(rawClinicId)
      if (!clinicId) return []

      const rows = await db
        .select({
          id: professionals.id,
          clinicId: professionals.clinicId,
          name: professionals.name,
          specialty: professionals.specialty,
          durationMinutes: professionals.appointmentDurationMinutes,
        })
        .from(professionals)
        .where(eq(professionals.clinicId, clinicId))
      // A ordem por nome sai do código, não do ORDER BY: ver `compareByName`.
      return rows.sort(compareByName)
    },
  }
}
