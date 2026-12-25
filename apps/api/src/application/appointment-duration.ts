// Leitura comum aos casos de uso de consultar e de marcar: qual duração vale
// para a consulta pedida (API-D-21). O contrato está no topo de
// test/application/services.test.ts.

import type { ProfessionalRecord, Repositories } from './ports/repositories'

export interface AppointmentDuration {
  /** O id do serviço como está gravado, ou `null` sem serviço. */
  serviceId: string | null
  durationMinutes: number
}

/**
 * Sem `serviceId`, a duração padrão do profissional. Com ele, a do serviço.
 *
 * `null` quando o serviço não existe para a clínica do profissional: id que
 * não existe, mal formado (o repositório já devolve `null`) ou de outra
 * clínica. Os três são o mesmo "não encontrado" para quem chama, para não
 * revelar que um serviço de outra clínica existe (API-D-15, item 3).
 */
export async function findAppointmentDuration(
  repositories: Repositories,
  professional: ProfessionalRecord,
  serviceId: string | undefined,
): Promise<AppointmentDuration | null> {
  if (serviceId === undefined)
    return {
      serviceId: null,
      durationMinutes: professional.durationMinutes,
    }

  const service = await repositories.services.findById(serviceId)
  if (!service || service.clinicId !== professional.clinicId) return null

  return { serviceId: service.id, durationMinutes: service.durationMinutes }
}
