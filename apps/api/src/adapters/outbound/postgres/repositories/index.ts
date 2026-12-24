/**
 * Repositórios Postgres com Drizzle (B3-T3). O comportamento é o do contrato no
 * topo de test/adapters/outbound/repository-contract.ts, o mesmo do adaptador
 * em memória.
 */
import type { Repositories } from '../../../../application/ports/repositories'
import type { Database } from '../client'
import { createAppointmentRepository } from './appointments'
import { createClinicRepository } from './clinics'
import { createProfessionalRepository } from './professionals'

export function createPostgresRepositories(db: Database): Repositories {
  return {
    clinics: createClinicRepository(db),
    professionals: createProfessionalRepository(db),
    appointments: createAppointmentRepository(db),
    services: {
      async findById() {
        throw new Error('não implementado')
      },
    },
  }
}
