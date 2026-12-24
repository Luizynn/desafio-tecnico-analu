/** Repositórios Postgres com Drizzle (B3-T3). Ainda sem implementação. */
import type { Repositories } from '../../../../application/ports/repositories'
import type { Database } from '../client'

async function notImplemented(): Promise<never> {
  throw new Error('não implementado')
}

export function createPostgresRepositories(_db: Database): Repositories {
  return {
    clinics: { findById: notImplemented },
    professionals: { findById: notImplemented },
    appointments: {
      findById: notImplemented,
      listByProfessional: notImplemented,
      create: notImplemented,
      cancel: notImplemented,
    },
  }
}
