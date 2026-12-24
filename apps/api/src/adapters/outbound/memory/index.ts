/** Repositórios em memória (B3-T2). Ainda sem implementação. */
import type {
  ProfessionalRecord,
  Repositories,
} from '../../../application/ports/repositories'
import type { Clinic } from '../../../domain/entities'

export interface MemorySeed {
  clinics: readonly Clinic[]
  professionals: readonly ProfessionalRecord[]
}

async function notImplemented(): Promise<never> {
  throw new Error('não implementado')
}

export function createMemoryRepositories(_seed: MemorySeed): Repositories {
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
