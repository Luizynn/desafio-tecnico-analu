// Ler a clínica para a agenda (API-D-29, item 1). O contrato está no topo de
// test/adapters/inbound/http/clinics.test.ts.

import type { Clinic } from '../domain/entities'
import type { Clock } from './ports/clock'
import type {
  ProfessionalProfile,
  Repositories,
  ServiceRecord,
} from './ports/repositories'

export interface GetClinicInput {
  clinicId: string
}

export type GetClinicResult =
  | {
      ok: true
      clinic: Clinic
      /** O instante do relógio da API, para o front saber o que é passado. */
      now: Date
      /** Por nome, como o repositório devolve. */
      professionals: ProfessionalProfile[]
      /** Por nome, como o repositório devolve. */
      services: ServiceRecord[]
    }
  | { ok: false; error: { code: 'CLINIC_NOT_FOUND' } }

export type GetClinic = (input: GetClinicInput) => Promise<GetClinicResult>

export function createGetClinic({
  repositories,
  clock,
}: {
  repositories: Repositories
  clock: Clock
}): GetClinic {
  return async ({ clinicId }) => {
    // Id mal formado também volta `null`, pelo contrato do repositório.
    const clinic = await repositories.clinics.findById(clinicId)
    if (!clinic) return { ok: false, error: { code: 'CLINIC_NOT_FOUND' } }

    // Pelo id já normalizado da clínica encontrada, não pelo texto recebido.
    const [professionals, services] = await Promise.all([
      repositories.professionals.listByClinic(clinic.id),
      repositories.services.listByClinic(clinic.id),
    ])

    return { ok: true, clinic, now: clock.now(), professionals, services }
  }
}
