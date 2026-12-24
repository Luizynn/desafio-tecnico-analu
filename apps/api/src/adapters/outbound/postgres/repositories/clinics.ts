import { and, eq, isNull } from 'drizzle-orm'
import type { ClinicRepository } from '../../../../application/ports/repositories'
import type { Database } from '../client'
import { blocks, clinics } from '../schema'
import { blockFromRow, parseUuid } from './rows'

export function createClinicRepository(db: Database): ClinicRepository {
  return {
    async findById(rawId) {
      const id = parseUuid(rawId)
      if (!id) return null

      const [clinic] = await db.select().from(clinics).where(eq(clinics.id, id))
      if (!clinic) return null

      // Só os bloqueios da clínica toda: os de profissional vêm com ele.
      const blockRows = await db
        .select()
        .from(blocks)
        .where(and(eq(blocks.clinicId, id), isNull(blocks.professionalId)))

      return { ...clinic, blocks: blockRows.map(blockFromRow) }
    },
  }
}
