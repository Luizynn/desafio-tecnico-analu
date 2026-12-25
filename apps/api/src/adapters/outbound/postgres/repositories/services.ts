import { eq } from 'drizzle-orm'
import type { ServiceRepository } from '../../../../application/ports/repositories'
import { compareByName } from '../../../../domain/names'
import type { Database } from '../client'
import { services } from '../schema'
import { parseUuid } from './rows'

/** As colunas da tabela com os nomes da porta (`ServiceRecord`). */
const serviceColumns = {
  id: services.id,
  clinicId: services.clinicId,
  name: services.name,
  durationMinutes: services.durationMinutes,
}

export function createServiceRepository(db: Database): ServiceRepository {
  return {
    // De qualquer clínica: quem confere se o serviço é da clínica do
    // profissional é o caso de uso.
    async findById(rawId) {
      const id = parseUuid(rawId)
      if (!id) return null

      const [service] = await db
        .select(serviceColumns)
        .from(services)
        .where(eq(services.id, id))
      return service ?? null
    },
    async listByClinic(rawClinicId) {
      const clinicId = parseUuid(rawClinicId)
      if (!clinicId) return []

      const rows = await db
        .select(serviceColumns)
        .from(services)
        .where(eq(services.clinicId, clinicId))
      // A ordem por nome sai do código, não do ORDER BY: ver `compareByName`.
      return rows.sort(compareByName)
    },
  }
}
