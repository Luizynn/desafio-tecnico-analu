// Seed de demonstração em volta de hoje (API-D-31). O contrato está no topo de
// test/adapters/outbound/postgres/demo-seed.test.ts. Assinaturas sem regra
// (I6-T1).

import type { AppointmentStatus } from '../../../domain/availability'
import type { Database } from './client'

export interface DemoAppointment {
  id: string
  professionalId: string
  patientName: string
  start: Date
  end: Date
  durationMinutes: number
  serviceId: string | null
  status: AppointmentStatus
  cancelledAt: Date | null
  cancellationReason: string | null
}

/** Geração pura: o mesmo instante e a mesma semente dão a mesma lista. */
export function generateDemoAppointments(_input: {
  now: Date
  seed: number
}): DemoAppointment[] {
  throw new Error('Não implementado (I6-T2).')
}

/** Roda o seed fixo e depois grava as consultas de demonstração. */
export async function seedDemoDatabase(
  _db: Database,
  _options: { now: Date },
): Promise<void> {
  throw new Error('Não implementado (I6-T2).')
}
