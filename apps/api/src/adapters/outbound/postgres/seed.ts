/**
 * Seed fictício (API-D-19). O contrato está no topo de
 * test/adapters/outbound/postgres/seed.test.ts.
 *
 * Todos os nomes são inventados, sem pessoa ou clínica real. Todos os ids são
 * fixos, para rodar de novo dar exatamente as mesmas linhas.
 *
 * O que rodar de novo faz, numa transação só:
 * - A clínica, os dois profissionais e os três serviços (API-D-19, item 5)
 *   são sobrescritos (upsert), não apagados: linhas de fora do seed podem
 *   apontar para eles por chave estrangeira.
 * - Os expedientes da Ana e do Bruno, os bloqueios da clínica toda e os dos
 *   dois são apagados e recriados, voltando exatamente aos daqui.
 * - TODAS as consultas da Ana e do Bruno são apagadas, não só as do seed
 *   (ponto em aberto 1 das tarefas, adotado no B3-T7): assim a semana de
 *   demonstração volta sempre ao mesmo estado e recriar Paula Reis nunca
 *   esbarra na `appointments_no_overlap` com outro paciente no horário dela.
 * - Outra clínica, os profissionais dela e o que é deles não são tocados.
 *
 * Os instantes têm offset explícito, então o resultado não depende do relógio
 * nem do `TZ` do processo.
 */
import { and, eq, inArray, isNull, or } from 'drizzle-orm'
import type { Database } from './client'
import {
  appointments,
  blocks,
  clinics,
  professionals,
  services,
  workingHours,
} from './schema'

export const SEED_CLINIC_ID = '11111111-1111-4111-8111-111111111111'
export const SEED_ANA_ID = '22222222-2222-4222-8222-222222222222'
export const SEED_BRUNO_ID = '33333333-3333-4333-8333-333333333333'

const SEED_PROFESSIONAL_IDS = [SEED_ANA_ID, SEED_BRUNO_ID]

/** Serviços da Clínica Exemplo (API-D-21), com id fixo por número. */
const serviceId = (n: number) =>
  `77777777-7777-4777-8777-${String(n).padStart(12, '0')}`
export const SEED_CONSULTA_ID = serviceId(1)
export const SEED_RETORNO_ID = serviceId(2)
export const SEED_PROCEDIMENTO_ID = serviceId(3)

/** Linha a inserir com o id obrigatório: no seed nenhum id é gerado pelo banco. */
type SeedRow<Table extends { $inferInsert: object }> = Table['$inferInsert'] & {
  id: string
}

/** Ids fixos dos demais registros: um prefixo por tabela e um número no fim. */
const workingHoursId = (n: number) =>
  `44444444-4444-4444-8444-${String(n).padStart(12, '0')}`
const blockId = (n: number) =>
  `55555555-5555-4555-8555-${String(n).padStart(12, '0')}`
const appointmentId = (n: number) =>
  `66666666-6666-4666-8666-${String(n).padStart(12, '0')}`

export const seedClinic: SeedRow<typeof clinics> = {
  id: SEED_CLINIC_ID,
  name: 'Clínica Exemplo',
  timeZone: 'America/Sao_Paulo',
  minNoticeMinutes: 120,
  horizonDays: 90,
}

export const seedProfessionals: SeedRow<typeof professionals>[] = [
  {
    id: SEED_ANA_ID,
    clinicId: SEED_CLINIC_ID,
    name: 'Dra. Ana Exemplo',
    specialty: 'Clínica geral',
    appointmentDurationMinutes: 30,
  },
  {
    id: SEED_BRUNO_ID,
    clinicId: SEED_CLINIC_ID,
    name: 'Dr. Bruno Fictício',
    specialty: 'Dermatologia',
    appointmentDurationMinutes: 45,
  },
]

const seedServices: SeedRow<typeof services>[] = [
  {
    id: SEED_CONSULTA_ID,
    clinicId: SEED_CLINIC_ID,
    name: 'Consulta',
    durationMinutes: 30,
  },
  {
    id: SEED_RETORNO_ID,
    clinicId: SEED_CLINIC_ID,
    name: 'Retorno',
    durationMinutes: 15,
  },
  {
    id: SEED_PROCEDIMENTO_ID,
    clinicId: SEED_CLINIC_ID,
    name: 'Procedimento',
    durationMinutes: 60,
  },
]

// Dias da semana na numeração da coluna `weekday`: 0 = domingo ... 6 = sábado.
const MONDAY_TO_FRIDAY = [1, 2, 3, 4, 5]
const TUESDAY_TO_SATURDAY = [2, 3, 4, 5, 6]

export const seedWorkingHours: SeedRow<typeof workingHours>[] = [
  // Ana: segunda a sexta, com almoço das 12:00 às 14:00 (duas linhas por dia).
  ...MONDAY_TO_FRIDAY.flatMap((weekday) => [
    {
      professionalId: SEED_ANA_ID,
      weekday,
      startTime: '08:00',
      endTime: '12:00',
    },
    {
      professionalId: SEED_ANA_ID,
      weekday,
      startTime: '14:00',
      endTime: '18:00',
    },
  ]),
  // Bruno: terça a sábado, sem intervalo.
  ...TUESDAY_TO_SATURDAY.map((weekday) => ({
    professionalId: SEED_BRUNO_ID,
    weekday,
    startTime: '09:00',
    endTime: '15:00',
  })),
].map((row, index) => ({ id: workingHoursId(index + 1), ...row }))

// Sem `startTime`/`endTime` o bloqueio pega o dia inteiro; datas inclusivas.
// Um período (Carnaval, Férias) é uma linha só, não uma por dia.
export const seedBlocks: SeedRow<typeof blocks>[] = [
  // Da clínica toda (`professionalId` nulo).
  { fromDate: '2027-02-08', toDate: '2027-02-10', reason: 'Carnaval' },
  {
    fromDate: '2027-03-10',
    toDate: '2027-03-10',
    startTime: '14:00',
    endTime: '16:00',
    reason: 'Reunião geral',
  },
  { fromDate: '2027-03-26', toDate: '2027-03-26', reason: 'Sexta-feira Santa' },
  { fromDate: '2027-04-21', toDate: '2027-04-21', reason: 'Tiradentes' },
  // Da Ana.
  {
    professionalId: SEED_ANA_ID,
    fromDate: '2027-03-03',
    toDate: '2027-03-03',
    reason: 'Congresso',
  },
  {
    professionalId: SEED_ANA_ID,
    fromDate: '2027-03-04',
    toDate: '2027-03-04',
    startTime: '14:00',
    endTime: '16:00',
    reason: 'Reunião de equipe',
  },
  // Do Bruno.
  {
    professionalId: SEED_BRUNO_ID,
    fromDate: '2027-03-15',
    toDate: '2027-03-19',
    reason: 'Férias',
  },
].map((row, index) => ({
  id: blockId(index + 1),
  clinicId: SEED_CLINIC_ID,
  professionalId: null,
  startTime: null,
  endTime: null,
  ...row,
}))

// Consultas de 30 minutos, sem serviço. A cancelada libera o horário dela na
// demonstração (API-D-17: `cancelledAt` e motivo preenchidos).
export const seedAppointments: SeedRow<typeof appointments>[] = [
  {
    id: appointmentId(1),
    professionalId: SEED_ANA_ID,
    patientName: 'Paula Reis',
    startAt: new Date('2027-03-01T09:00:00-03:00'),
    endAt: new Date('2027-03-01T09:30:00-03:00'),
    durationMinutes: 30,
    serviceId: null,
    status: 'scheduled',
    cancelledAt: null,
    cancellationReason: null,
  },
  {
    id: appointmentId(2),
    professionalId: SEED_ANA_ID,
    patientName: 'Marcos Exemplo',
    startAt: new Date('2027-03-01T10:00:00-03:00'),
    endAt: new Date('2027-03-01T10:30:00-03:00'),
    durationMinutes: 30,
    serviceId: null,
    status: 'cancelled',
    cancelledAt: new Date('2027-02-25T16:00:00-03:00'),
    cancellationReason: 'Paciente pediu para remarcar (exemplo fictício)',
  },
]

/** A transação que o Drizzle passa para `db.transaction`. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

/** Grava (ou devolve ao original) os dados fictícios. Não fecha a conexão. */
export async function seedDatabase(db: Database): Promise<void> {
  await db.transaction(writeSeed)
}

/**
 * O que o `seedDatabase` faz, dentro de uma transação já aberta: o seed de
 * demonstração (`demo-seed.ts`) grava as consultas dele na mesma transação.
 */
export async function writeSeed(tx: Transaction): Promise<void> {
  // Primeiro o que aponta para a clínica e os profissionais. O `id` entra
  // no filtro para o insert não colidir com uma linha do seed que alguém
  // tenha mudado de dono.
  await tx.delete(appointments).where(
    or(
      inArray(appointments.professionalId, SEED_PROFESSIONAL_IDS),
      inArray(
        appointments.id,
        seedAppointments.map((row) => row.id),
      ),
    ),
  )
  await tx.delete(workingHours).where(
    or(
      inArray(workingHours.professionalId, SEED_PROFESSIONAL_IDS),
      inArray(
        workingHours.id,
        seedWorkingHours.map((row) => row.id),
      ),
    ),
  )
  // Bloqueios da clínica toda e os da Ana e do Bruno. Os de outro
  // profissional que alguém tenha cadastrado na Clínica Exemplo ficam.
  await tx.delete(blocks).where(
    or(
      and(eq(blocks.clinicId, SEED_CLINIC_ID), isNull(blocks.professionalId)),
      inArray(blocks.professionalId, SEED_PROFESSIONAL_IDS),
      inArray(
        blocks.id,
        seedBlocks.map((row) => row.id),
      ),
    ),
  )

  await tx
    .insert(clinics)
    .values(seedClinic)
    .onConflictDoUpdate({
      target: clinics.id,
      set: {
        name: seedClinic.name,
        timeZone: seedClinic.timeZone,
        minNoticeMinutes: seedClinic.minNoticeMinutes,
        horizonDays: seedClinic.horizonDays,
      },
    })
  for (const professional of seedProfessionals)
    await tx
      .insert(professionals)
      .values(professional)
      .onConflictDoUpdate({
        target: professionals.id,
        set: {
          clinicId: professional.clinicId,
          name: professional.name,
          specialty: professional.specialty,
          appointmentDurationMinutes: professional.appointmentDurationMinutes,
        },
      })
  for (const service of seedServices)
    await tx
      .insert(services)
      .values(service)
      .onConflictDoUpdate({
        target: services.id,
        set: {
          clinicId: service.clinicId,
          name: service.name,
          durationMinutes: service.durationMinutes,
        },
      })

  await tx.insert(workingHours).values(seedWorkingHours)
  await tx.insert(blocks).values(seedBlocks)
  await tx.insert(appointments).values(seedAppointments)
}
