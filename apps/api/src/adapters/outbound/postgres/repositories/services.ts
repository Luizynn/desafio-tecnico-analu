import { eq } from 'drizzle-orm'
import type { ServiceRepository } from '../../../../application/ports/repositories'
import type { Database } from '../client'
import { services } from '../schema'
import { parseUuid } from './rows'

export function createServiceRepository(db: Database): ServiceRepository {
  return {
    // De qualquer clínica: quem confere se o serviço é da clínica do
    // profissional é o caso de uso.
    async findById(rawId) {
      const id = parseUuid(rawId)
      if (!id) return null

      const [service] = await db
        .select({
          id: services.id,
          clinicId: services.clinicId,
          name: services.name,
          durationMinutes: services.durationMinutes,
        })
        .from(services)
        .where(eq(services.id, id))
      return service ?? null
    },
    async listByClinic() {
      throw new Error('Não implementado (I1-T2).')
    },
  }
}
