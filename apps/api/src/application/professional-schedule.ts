// Leitura comum aos casos de uso: o profissional e a clínica dele, que juntos
// dão as regras da agenda (expediente, bloqueios, antecedência, horizonte e
// fuso).

import type { Clinic } from '../domain/entities'
import type { ProfessionalRecord, Repositories } from './ports/repositories'

export interface ProfessionalSchedule {
  professional: ProfessionalRecord
  clinic: Clinic
}

/**
 * `null` se o profissional não existe (id mal formado também, pelo contrato do
 * repositório). Profissional sem clínica é dado corrompido, não "não
 * encontrado": lança, para não virar um 404 que esconde o problema.
 */
export async function findProfessionalSchedule(
  repositories: Repositories,
  professionalId: string,
): Promise<ProfessionalSchedule | null> {
  const professional = await repositories.professionals.findById(professionalId)
  if (!professional) return null

  const clinic = await repositories.clinics.findById(professional.clinicId)
  if (!clinic)
    throw new Error(
      `Clínica "${professional.clinicId}" do profissional "${professional.id}" não encontrada.`,
    )

  return { professional, clinic }
}

/**
 * A agenda do profissional de uma consulta já gravada. A chave estrangeira
 * garante o profissional de toda consulta, então a falta dele é dado
 * corrompido e lança.
 */
export async function requireAppointmentSchedule(
  repositories: Repositories,
  appointment: { id: string; professionalId: string },
): Promise<ProfessionalSchedule> {
  const schedule = await findProfessionalSchedule(
    repositories,
    appointment.professionalId,
  )
  if (!schedule)
    throw new Error(
      `Profissional "${appointment.professionalId}" da consulta "${appointment.id}" não encontrado.`,
    )
  return schedule
}
