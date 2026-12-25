/**
 * Repositórios em memória (B3-T2), para os testes de aplicação rodarem sem
 * Postgres. Seguem o mesmo contrato do adaptador Postgres (topo de
 * test/adapters/outbound/repository-contract.ts), inclusive a constraint de
 * marcação dupla.
 */
import type {
  ProfessionalRecord,
  Repositories,
  ServiceRecord,
} from '../../../application/ports/repositories'
import type { Clinic } from '../../../domain/entities'
import { createMemoryAppointments } from './appointments'
import { normalizeId, requireId } from './ids'

export interface MemorySeed {
  clinics: readonly Clinic[]
  professionals: readonly ProfessionalRecord[]
  services?: readonly ServiceRecord[]
}

/**
 * Cada chamada cria um armazenamento novo e vazio de consultas. O seed é
 * copiado: mudar o objeto passado depois não muda o que os repositórios
 * devolvem.
 */
export function createMemoryRepositories(seed: MemorySeed): Repositories {
  const clinics = new Map<string, Clinic>()
  for (const clinic of seed.clinics) {
    const id = requireId(clinic.id, 'clinic.id')
    clinics.set(id, { ...structuredClone(clinic), id })
  }

  const professionals = new Map<string, ProfessionalRecord>()
  for (const professional of seed.professionals) {
    const id = requireId(professional.id, 'professional.id')
    const clinicId = requireId(professional.clinicId, 'professional.clinicId')
    if (!clinics.has(clinicId))
      throw new Error(`Clínica não encontrada no seed: "${clinicId}"`)
    professionals.set(id, { ...structuredClone(professional), id, clinicId })
  }

  const services = new Map<string, ServiceRecord>()
  for (const service of seed.services ?? []) {
    const id = requireId(service.id, 'service.id')
    const clinicId = requireId(service.clinicId, 'service.clinicId')
    // Imita a chave estrangeira e o CHECK de duração da tabela `services`.
    if (!clinics.has(clinicId))
      throw new Error(`Clínica não encontrada no seed: "${clinicId}"`)
    if (
      !Number.isInteger(service.durationMinutes) ||
      service.durationMinutes <= 0
    )
      throw new Error(
        `Duração inválida no serviço "${id}": ${service.durationMinutes} minutos.`,
      )
    // Campo a campo, como o banco devolve: nada além das colunas da tabela.
    services.set(id, {
      id,
      clinicId,
      name: service.name,
      durationMinutes: service.durationMinutes,
    })
  }

  return {
    clinics: {
      async findById(id) {
        return findCopy(clinics, id)
      },
    },
    professionals: {
      async findById(id) {
        return findCopy(professionals, id)
      },
      async listByClinic() {
        throw new Error('Não implementado (I1-T2).')
      },
    },
    services: {
      async findById(id) {
        return findCopy(services, id)
      },
      async listByClinic() {
        throw new Error('Não implementado (I1-T2).')
      },
    },
    appointments: createMemoryAppointments({
      professionalExists: (id) => professionals.has(id),
      serviceExists: (id) => services.has(id),
    }),
  }
}

function findCopy<T>(items: ReadonlyMap<string, T>, id: string): T | null {
  const normalized = normalizeId(id)
  const item = normalized === null ? undefined : items.get(normalized)
  return item === undefined ? null : structuredClone(item)
}
