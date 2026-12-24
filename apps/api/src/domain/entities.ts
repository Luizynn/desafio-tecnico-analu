// Entidades do domínio. O contrato está no topo de test/domain/working-hours.test.ts
// (Clinic, Professional, WorkingHours) e de test/domain/blocks.test.ts (Block).

import type { LocalDate, WallTime, Weekday } from './clinic-time'

/** Intervalo de trabalho em relógio de parede, [start, end). */
export interface WorkingPeriod {
  start: WallTime
  end: WallTime
}

/** Dia da semana ausente (ou com lista vazia) é dia sem atendimento. */
export type WorkingHours = Partial<Record<Weekday, readonly WorkingPeriod[]>>

/** Datas inclusivas. Sem `start` e `end`, pega o dia inteiro (API-D-10). */
export interface Block {
  from: LocalDate
  to: LocalDate
  start?: WallTime
  end?: WallTime
  reason: string
}

export interface Clinic {
  id: string
  name: string
  timeZone: string
  minNoticeMinutes: number
  horizonDays: number
  blocks: readonly Block[]
}

/** Serviço da clínica, com duração própria (API-D-21). */
export interface Service {
  id: string
  name: string
  durationMinutes: number
}

export interface Professional {
  id: string
  name: string
  durationMinutes: number
  workingHours: WorkingHours
  blocks: readonly Block[]
}
