/**
 * Repositórios em memória (B3-T2), para os testes de aplicação rodarem sem
 * Postgres. Seguem o mesmo contrato do adaptador Postgres (topo de
 * test/adapters/outbound/repository-contract.ts), inclusive a constraint de
 * marcação dupla.
 */
import type {
  ProfessionalProfile,
  ProfessionalRecord,
  Repositories,
  ServiceRecord,
} from '../../../application/ports/repositories'
import type { Clinic } from '../../../domain/entities'
import { compareByName } from '../../../domain/names'
import { createMemoryAppointments } from './appointments'
import { normalizeId, requireId } from './ids'

/**
 * `specialty` só aparece na leitura da clínica (API-D-29). É opcional para os
 * testes que montam um profissional do domínio, sem especialidade, e nunca
 * leem a clínica; ler a lista sem ela é erro (ver `listByClinic`).
 */
export type MemoryProfessional = ProfessionalRecord & { specialty?: string }

export interface MemorySeed {
  clinics: readonly Clinic[]
  professionals: readonly MemoryProfessional[]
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

  // A especialidade fica à parte para o `findById` devolver o mesmo que o
  // Postgres: o profissional do domínio e a clínica, sem ela.
  const professionals = new Map<string, ProfessionalRecord>()
  const specialties = new Map<string, string | undefined>()
  for (const { specialty, ...professional } of seed.professionals) {
    const id = requireId(professional.id, 'professional.id')
    const clinicId = requireId(professional.clinicId, 'professional.clinicId')
    if (!clinics.has(clinicId))
      throw new Error(`Clínica não encontrada no seed: "${clinicId}"`)
    professionals.set(id, { ...structuredClone(professional), id, clinicId })
    specialties.set(id, specialty)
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
      async listByClinic(rawClinicId) {
        return inClinic(professionals, rawClinicId).map(profileOf)
      },
    },
    services: {
      async findById(id) {
        return findCopy(services, id)
      },
      async listByClinic(rawClinicId) {
        // Os guardados já têm só as colunas da tabela; a cópia protege o mapa.
        return inClinic(services, rawClinicId).map((service) => ({
          ...service,
        }))
      },
    },
    appointments: createMemoryAppointments({
      professionalExists: (id) => professionals.has(id),
      serviceExists: (id) => services.has(id),
      clinicOfProfessional: (id) => professionals.get(id)?.clinicId,
    }),
  }

  /** Campo a campo, como o `SELECT` do Postgres: nada além do perfil. */
  function profileOf(professional: ProfessionalRecord): ProfessionalProfile {
    const specialty = specialties.get(professional.id)
    // No banco a coluna é NOT NULL: sem ela o seed em memória está incompleto.
    if (specialty === undefined)
      throw new Error(
        `Profissional "${professional.id}" sem specialty no seed em memória.`,
      )
    return {
      id: professional.id,
      clinicId: professional.clinicId,
      name: professional.name,
      specialty,
      durationMinutes: professional.durationMinutes,
    }
  }
}

/** Os itens da clínica, por nome; id mal formado ou sem itens dá []. */
function inClinic<T extends { id: string; clinicId: string; name: string }>(
  items: ReadonlyMap<string, T>,
  rawClinicId: string,
): T[] {
  const clinicId = normalizeId(rawClinicId)
  if (clinicId === null) return []
  return [...items.values()]
    .filter((item) => item.clinicId === clinicId)
    .sort(compareByName)
}

function findCopy<T>(items: ReadonlyMap<string, T>, id: string): T | null {
  const normalized = normalizeId(id)
  const item = normalized === null ? undefined : items.get(normalized)
  return item === undefined ? null : structuredClone(item)
}
