// Seed de demonstração em volta de hoje (API-D-31). O contrato está no topo de
// test/adapters/outbound/postgres/demo-seed.test.ts.
//
// Gera consultas fictícias da Ana e do Bruno na semana anterior, na atual e na
// seguinte à data de `now` no fuso da clínica, de segunda a domingo como no
// front. A geração é pura: `now` e a semente chegam por parâmetro, e as regras
// da agenda (expediente, duração, bloqueios) são as do domínio aplicadas aos
// dados do seed fixo. Feriados nacionais ficam sem consulta, como no mock do
// front (API-D-31, item 7). Todos os nomes são inventados.

import { createHash } from 'node:crypto'
import type { AppointmentStatus } from '../../../domain/availability'
import { findBlocks } from '../../../domain/blocks'
import {
  addDays,
  toWallClock,
  weekdayOf,
  type LocalDate,
  type Weekday,
} from '../../../domain/clinic-time'
import type {
  Block,
  Clinic,
  Professional,
  WorkingPeriod,
} from '../../../domain/entities'
import { overlaps, type Interval } from '../../../domain/interval'
import { slotGrid } from '../../../domain/slot-grid'
import { wallBoundaryInstant } from '../../../domain/working-hours'
import type { Database } from './client'
import { weekdayFromNumber } from './repositories/rows'
import { isNationalHoliday } from './national-holidays'
import { appointments } from './schema'
import {
  seedAppointments,
  seedBlocks,
  seedClinic,
  seedProfessionals,
  seedWorkingHours,
  writeSeed,
} from './seed'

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

/**
 * Semente do `db:seed:demo`. Fixa: para o mesmo instante do relógio o script
 * grava sempre a mesma agenda (API-D-31, item 4).
 */
export const DEMO_SEED = 20261218

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS

/** Fração dos horários livres da grade que viram consulta. */
const OCCUPANCY = 0.45

/** Os mesmos nomes fictícios do mock do front (`apps/web/data/seed.ts`). */
const PATIENT_NAMES: readonly string[] = [
  'Alice Teste',
  'Bernardo Exemplo',
  'Cecília Amostra',
  'Davi Fictício',
  'Elisa Modelo',
  'Fábio Simulado',
  'Gabriela Teste',
  'Heitor Exemplo',
  'Isadora Amostra',
  'João Fictício',
  'Laura Modelo',
  'Miguel Simulado',
  'Nina Teste',
  'Otávio Exemplo',
  'Paula Amostra',
  'Rafael Fictício',
  'Sofia Modelo',
  'Tiago Simulado',
  'Valentina Teste',
  'Yuri Exemplo',
]

const CANCELLATION_REASONS: readonly string[] = [
  'Paciente pediu para desmarcar',
  'Paciente pediu para remarcar',
  'Imprevisto no trabalho',
  'Paciente em viagem',
  'Paciente com febre',
]

// Sorteio com repetição: quanto mais vezes o status aparece, mais provável.
// No passado a maioria foi realizada; aguardando e confirmada no passado são
// as que ninguém atualizou. No futuro, só o que ainda pode acontecer (D-10 do
// front): nada realizado e nenhuma falta.
const PAST_WEIGHTED: readonly AppointmentStatus[] = [
  'completed',
  'completed',
  'completed',
  'completed',
  'completed',
  'no_show',
  'cancelled',
  'confirmed',
  'scheduled',
]
const FUTURE_WEIGHTED: readonly AppointmentStatus[] = [
  'scheduled',
  'scheduled',
  'scheduled',
  'confirmed',
  'confirmed',
  'cancelled',
]

/** Pelo menos um de cada, para o menu ⋯ ter todos os casos (API-D-31, item 3). */
const PAST_REQUIRED: readonly AppointmentStatus[] = [
  'scheduled',
  'confirmed',
  'completed',
  'no_show',
  'cancelled',
]
const FUTURE_REQUIRED: readonly AppointmentStatus[] = [
  'scheduled',
  'confirmed',
  'cancelled',
]

/** Quantos dias faltam para voltar à segunda-feira da semana da data. */
const DAYS_SINCE_MONDAY: Record<Weekday, number> = {
  monday: 0,
  tuesday: 1,
  wednesday: 2,
  thursday: 3,
  friday: 4,
  saturday: 5,
  sunday: 6,
}

/** Mulberry32, o mesmo PRNG do mock do front: curto e determinístico. */
function createRandom(seed: number) {
  let state = seed >>> 0
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    /** Inteiro entre `min` e `max`, os dois inclusos. */
    int: (min: number, max: number) =>
      min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T =>
      items[Math.floor(next() * items.length)]!,
  }
}

type Random = ReturnType<typeof createRandom>

/**
 * UUID no formato da versão 4, tirado do hash da semente, do profissional e do
 * início: a mesma consulta tem sempre o mesmo id, sem depender da ordem do
 * sorteio nem do relógio.
 */
function demoId(seed: number, professionalId: string, start: Date): string {
  const hex = createHash('sha256')
    .update(`${seed}:${professionalId}:${start.toISOString()}`)
    .digest('hex')
  const variant = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16)
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-')
}

function blockFromSeed(row: (typeof seedBlocks)[number]): Block {
  const block: Block = {
    from: row.fromDate,
    to: row.toDate,
    reason: row.reason,
  }
  if (row.startTime && row.endTime) {
    block.start = row.startTime
    block.end = row.endTime
  }
  return block
}

/** A clínica e os dois profissionais do seed fixo, no formato do domínio. */
function seedSchedule(): { clinic: Clinic; professionals: Professional[] } {
  const clinic: Clinic = {
    id: seedClinic.id,
    name: seedClinic.name,
    timeZone: seedClinic.timeZone,
    minNoticeMinutes: seedClinic.minNoticeMinutes,
    horizonDays: seedClinic.horizonDays,
    blocks: seedBlocks
      .filter((row) => row.professionalId == null)
      .map(blockFromSeed),
  }
  const professionals = seedProfessionals.map((row): Professional => {
    const workingHours: Partial<Record<Weekday, WorkingPeriod[]>> = {}
    for (const period of seedWorkingHours.filter(
      (hours) => hours.professionalId === row.id,
    ))
      (workingHours[weekdayFromNumber(period.weekday)] ??= []).push({
        start: period.startTime,
        end: period.endTime,
      })
    return {
      id: row.id,
      name: row.name,
      durationMinutes: row.appointmentDurationMinutes,
      workingHours,
      blocks: seedBlocks
        .filter((block) => block.professionalId === row.id)
        .map(blockFromSeed),
    }
  })
  return { clinic, professionals }
}

/** As consultas do seed fixo, que a demonstração não pode cobrir. */
const FIXED_APPOINTMENTS = seedAppointments.map((row) => ({
  professionalId: row.professionalId,
  start: row.startAt,
  end: row.endAt,
}))

/**
 * Os 21 dias da semana anterior, da atual e da seguinte à data de `now` no
 * fuso da clínica, de segunda a domingo.
 */
function demoDays(now: Date, timeZone: string): LocalDate[] {
  const today = toWallClock(now, timeZone).date
  const monday = addDays(today, -DAYS_SINCE_MONDAY[weekdayOf(today)])
  const first = addDays(monday, -7)
  return Array.from({ length: 21 }, (_, index) => addDays(first, index))
}

interface Placement {
  professional: Professional
  slot: Interval
  patientName: string
}

/**
 * Sorteia os horários. Os candidatos são a grade do profissional (que já cabe
 * no expediente e tem a duração dele, sem sobreposição entre si), menos os
 * feriados nacionais, os bloqueios e o horário das consultas do seed fixo,
 * inclusive a cancelada.
 * Não depende de `now`, só dos dias: no mesmo dia, a mesma agenda.
 */
function placeAppointments(
  days: readonly LocalDate[],
  clinic: Clinic,
  professionals: readonly Professional[],
  random: Random,
): Placement[] {
  const placements: Placement[] = []
  for (const date of days)
    for (const professional of professionals)
      for (const slot of slotGrid({
        date,
        workingHours: professional.workingHours,
        durationMinutes: professional.durationMinutes,
        timeZone: clinic.timeZone,
      })) {
        // Um sorteio por candidato, mesmo nos que ficam de fora, para um
        // bloqueio ou um feriado não embaralhar a agenda dos outros dias.
        const occupied = random.next() < OCCUPANCY
        const patientName = random.pick(PATIENT_NAMES)
        if (!occupied) continue
        // O front fecha nos feriados (D-12): a consulta não apareceria lá.
        if (isNationalHoliday(date)) continue
        const blocks = findBlocks(slot, clinic, professional)
        if (blocks.clinic || blocks.professional) continue
        if (
          FIXED_APPOINTMENTS.some(
            (fixed) =>
              fixed.professionalId === professional.id && overlaps(fixed, slot),
          )
        )
          continue
        placements.push({ professional, slot, patientName })
      }
  return placements.sort(
    (a, b) => a.slot.start.getTime() - b.slot.start.getTime(),
  )
}

/**
 * Sorteia o status de cada consulta e depois garante os obrigatórios em
 * posições espalhadas da lista, como o `assignStatuses` do front.
 */
function assignStatuses(
  count: number,
  weighted: readonly AppointmentStatus[],
  required: readonly AppointmentStatus[],
  random: Random,
): AppointmentStatus[] {
  const statuses = Array.from({ length: count }, () => random.pick(weighted))
  if (count >= required.length)
    required.forEach((status, index) => {
      statuses[Math.floor((index * count) / required.length)] = status
    })
  return statuses
}

/** Geração pura: o mesmo instante e a mesma semente dão a mesma lista. */
export function generateDemoAppointments({
  now,
  seed,
}: {
  now: Date
  seed: number
}): DemoAppointment[] {
  const { clinic, professionals } = seedSchedule()
  const { timeZone } = clinic
  const days = demoDays(now, timeZone)
  const placements = placeAppointments(
    days,
    clinic,
    professionals,
    createRandom(seed),
  )

  // Passado é início <= now (D-04 do front: começar agora já é passado).
  const past = placements.filter(({ slot }) => slot.start <= now)
  const future = placements.filter(({ slot }) => slot.start > now)
  // Outra sequência para os status: a divisão entre passado e futuro, que
  // muda com a hora, não mexe nos horários nem nos pacientes.
  const statusRandom = createRandom(seed ^ 0x9e3779b9)
  const statuses = [
    ...assignStatuses(past.length, PAST_WEIGHTED, PAST_REQUIRED, statusRandom),
    ...assignStatuses(
      future.length,
      FUTURE_WEIGHTED,
      FUTURE_REQUIRED,
      statusRandom,
    ),
  ]
  // O cancelamento de uma consulta futura foi antes de hoje começar, para o
  // instante não depender da hora em que o script roda.
  const startOfToday = wallBoundaryInstant(
    toWallClock(now, timeZone).date,
    '00:00',
    timeZone,
  )

  return [...past, ...future].map(
    ({ professional, slot, patientName }, index): DemoAppointment => {
      const status = statuses[index]!
      const cancelled = status === 'cancelled'
      const cancelledBefore = slot.start <= now ? slot.start : startOfToday
      return {
        id: demoId(seed, professional.id, slot.start),
        professionalId: professional.id,
        patientName,
        start: slot.start,
        end: slot.end,
        durationMinutes: professional.durationMinutes,
        serviceId: null,
        status,
        cancelledAt: cancelled
          ? new Date(
              cancelledBefore.getTime() - statusRandom.int(2, 72) * HOUR_MS,
            )
          : null,
        cancellationReason: cancelled
          ? statusRandom.pick(CANCELLATION_REASONS)
          : null,
      }
    },
  )
}

/**
 * Roda o seed fixo e depois grava as consultas de demonstração, numa
 * transação só: se algo falhar, o banco fica como estava. Como o seed fixo
 * apaga todas as consultas da Ana e do Bruno, rodar de novo apaga e recria
 * (API-D-31, item 5). As canceladas saem sem status anterior guardado, como a
 * do seed fixo: o desfazer não vale para elas. Não fecha a conexão.
 */
export async function seedDemoDatabase(
  db: Database,
  { now }: { now: Date },
): Promise<void> {
  const demo = generateDemoAppointments({ now, seed: DEMO_SEED })
  await db.transaction(async (tx) => {
    await writeSeed(tx)
    if (demo.length === 0) return
    await tx.insert(appointments).values(
      demo.map((appointment) => ({
        id: appointment.id,
        professionalId: appointment.professionalId,
        patientName: appointment.patientName,
        startAt: appointment.start,
        endAt: appointment.end,
        durationMinutes: appointment.durationMinutes,
        serviceId: appointment.serviceId,
        status: appointment.status,
        cancelledAt: appointment.cancelledAt,
        cancellationReason: appointment.cancellationReason,
      })),
    )
  })
}
