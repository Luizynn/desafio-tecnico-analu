/**
 * Schema do Postgres em Drizzle (B1-T6). O `db:generate` lê este arquivo e
 * escreve a migração SQL em `./migrations`.
 *
 * Fica de fora daqui, porque o Drizzle não sabe declarar: a extensão
 * `btree_gist` e a exclusion constraint `appointments_no_overlap` contra
 * marcação dupla (API-D-04). As duas estão na migração SQL própria
 * `migrations/0001_appointments_no_overlap.sql`.
 *
 * Convenções:
 * - Instantes (`start_at`, `end_at`, `cancelled_at`, `overridden_at`) em
 *   `timestamptz`: o banco guarda UTC e não depende do fuso do servidor nem
 *   da sessão (API-D-03).
 * - Datas e horas de parede da clínica (`from_date`, `start_time`...) ficam em
 *   `date` e `time` sem fuso, lidas como texto (`YYYY-MM-DD`, `HH:MM:SS`). O
 *   domínio é quem as converte em instantes no fuso da clínica.
 * - Todo intervalo é semiaberto, `[início, fim)` (API-D-06), por isso os
 *   CHECKs pedem `início < fim`, nunca `<=`.
 */
import { sql } from 'drizzle-orm'
import {
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'
import { OVERRIDABLE_REJECTION_CODES } from '../../../application/ports/repositories'
import type { AppointmentStatus } from '../../../domain/availability'
import { OPEN_STATUSES } from '../../../domain/transitions'

/** Os cinco status da consulta (API-D-24). */
export const appointmentStatuses = [
  'scheduled',
  'confirmed',
  'completed',
  'no_show',
  'cancelled',
] as const satisfies readonly AppointmentStatus[]

/**
 * Lista de textos como literal SQL (`'a', 'b'`), para os CHECKs que o
 * drizzle-kit escreve na migração e que não levam parâmetros. Só aceita
 * códigos em letras minúsculas ou maiúsculas e `_`, então ir cru não abre
 * brecha.
 */
function sqlTextList(values: readonly string[]): string {
  for (const value of values) {
    if (!/^[A-Za-z_]+$/.test(value))
      throw new Error(`Valor inválido para o SQL: ${value}`)
  }
  return values.map((value) => `'${value}'`).join(', ')
}

/**
 * Os códigos que o encaixe pode ignorar como literal SQL
 * (`ARRAY['TOO_SOON', ...]::text[]`), gerado da mesma lista que a API usa.
 */
const overridableCodesArray = sql.raw(
  `ARRAY[${sqlTextList(OVERRIDABLE_REJECTION_CODES)}]::text[]`,
)

export const clinics = pgTable('clinics', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  /** Fuso IANA da clínica, como `America/Sao_Paulo`. */
  timeZone: text('time_zone').notNull(),
  /** Antecedência mínima para marcar, em minutos. */
  minNoticeMinutes: integer('min_notice_minutes').notNull(),
  /** Até quantos dias à frente a agenda aceita marcação. */
  horizonDays: integer('horizon_days').notNull(),
})

export const professionals = pgTable(
  'professionals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clinicId: uuid('clinic_id')
      .notNull()
      .references(() => clinics.id),
    name: text('name').notNull(),
    specialty: text('specialty').notNull(),
    appointmentDurationMinutes: integer(
      'appointment_duration_minutes',
    ).notNull(),
  },
  (table) => [index('professionals_clinic_id_idx').on(table.clinicId)],
)

/**
 * Serviço da clínica, com duração própria (API-D-21). Qualquer profissional
 * da clínica atende qualquer serviço dela.
 */
export const services = pgTable(
  'services',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clinicId: uuid('clinic_id')
      .notNull()
      .references(() => clinics.id),
    name: text('name').notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
  },
  (table) => [
    index('services_clinic_id_idx').on(table.clinicId),
    // Duração zero daria consulta vazia, que nunca conflita com nada.
    check('services_duration_minutes_check', sql`${table.durationMinutes} > 0`),
  ],
)

/** Uma linha por intervalo de trabalho: manhã e tarde são duas linhas. */
export const workingHours = pgTable(
  'working_hours',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    professionalId: uuid('professional_id')
      .notNull()
      .references(() => professionals.id),
    /** 0 = domingo ... 6 = sábado, como `Date.prototype.getUTCDay`. */
    weekday: smallint('weekday').notNull(),
    startTime: time('start_time').notNull(),
    endTime: time('end_time').notNull(),
  },
  (table) => [
    index('working_hours_professional_id_weekday_idx').on(
      table.professionalId,
      table.weekday,
    ),
    check('working_hours_weekday_check', sql`${table.weekday} BETWEEN 0 AND 6`),
    check(
      'working_hours_time_order_check',
      sql`${table.startTime} < ${table.endTime}`,
    ),
  ],
)

/**
 * Bloqueio de agenda (API-D-10): `from_date` e `to_date` inclusivas; sem
 * `start_time`/`end_time` pega o dia inteiro, com os dois pega o trecho em
 * cada dia. `professional_id` nulo vale para a clínica toda.
 */
export const blocks = pgTable(
  'blocks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clinicId: uuid('clinic_id')
      .notNull()
      .references(() => clinics.id),
    professionalId: uuid('professional_id').references(() => professionals.id),
    fromDate: date('from_date', { mode: 'string' }).notNull(),
    toDate: date('to_date', { mode: 'string' }).notNull(),
    startTime: time('start_time'),
    endTime: time('end_time'),
    reason: text('reason').notNull(),
  },
  (table) => [
    index('blocks_clinic_id_dates_idx').on(
      table.clinicId,
      table.fromDate,
      table.toDate,
    ),
    index('blocks_professional_id_idx').on(table.professionalId),
    check('blocks_date_range_check', sql`${table.fromDate} <= ${table.toDate}`),
    // Os dois ou nenhum: só um deles não diz qual trecho bloquear.
    check(
      'blocks_time_pair_check',
      sql`(${table.startTime} IS NULL) = (${table.endTime} IS NULL)`,
    ),
    // Com os dois nulos a comparação dá NULL, e CHECK com NULL passa: o
    // bloqueio de dia inteiro não cai aqui.
    check(
      'blocks_time_order_check',
      sql`${table.startTime} < ${table.endTime}`,
    ),
  ],
)

export const appointments = pgTable(
  'appointments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    professionalId: uuid('professional_id')
      .notNull()
      .references(() => professionals.id),
    patientName: text('patient_name').notNull(),
    startAt: timestamp('start_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true, mode: 'date' }).notNull(),
    /** Duração gravada na marcação; não muda se o profissional mudar a dele. */
    durationMinutes: integer('duration_minutes').notNull(),
    /**
     * Serviço opcional (API-D-21); nulo é a duração padrão do profissional.
     * A duração e o fim ficam gravados na consulta, então mudar o serviço
     * depois não mexe nas consultas já marcadas.
     */
    serviceId: uuid('service_id').references(() => services.id),
    status: text('status', { enum: appointmentStatuses })
      .notNull()
      .default('scheduled'),
    cancelledAt: timestamp('cancelled_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** Motivo do cancelamento, obrigatório no `DELETE` (API-D-17, item 6). */
    cancellationReason: text('cancellation_reason'),
    /**
     * O status que a consulta tinha ao ser cancelada (API-D-26, item 4), para
     * o desfazer voltar a ele (API-D-28). Nulo em consulta não cancelada e
     * na cancelada sem status anterior conhecido (de antes desta coluna ou
     * gravada direto, como a do seed). Nunca sai na resposta.
     */
    statusBeforeCancel: text('status_before_cancel', {
      enum: appointmentStatuses,
    }),
    /**
     * Encaixe (API-D-22): as três colunas são nulas juntas na consulta comum
     * e preenchidas juntas no encaixe. `overridden_rules` guarda os códigos
     * das regras ignoradas na ordem da API-D-16, e pode ser lista vazia.
     */
    overrideReason: text('override_reason'),
    overriddenRules: text('overridden_rules').array(),
    overriddenAt: timestamp('overridden_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    // Para "consultas do profissional num intervalo". A exclusion constraint
    // cria um índice GiST próprio, mas este serve a ordenação por início.
    index('appointments_professional_id_start_at_idx').on(
      table.professionalId,
      table.startAt,
    ),
    check(
      'appointments_status_check',
      sql`${table.status} IN (${sql.raw(sqlTextList(appointmentStatuses))})`,
    ),
    // O status de antes do cancelamento só existe na cancelada e só pode ser
    // um status aberto, o único que se cancela (API-D-26, item 4): é para ele
    // que o desfazer volta (API-D-28). Nulo continua valendo, inclusive na
    // cancelada, que então não se desfaz.
    check(
      'appointments_status_before_cancel_check',
      sql`${table.statusBeforeCancel} IS NULL OR (${table.status} = 'cancelled' AND ${table.statusBeforeCancel} IN (${sql.raw(sqlTextList(OPEN_STATUSES))}))`,
    ),
    // `tstzrange` recusaria fim antes do início com um erro genérico, e com
    // início igual ao fim criaria um intervalo vazio que nunca conflita.
    check(
      'appointments_time_order_check',
      sql`${table.startAt} < ${table.endAt}`,
    ),
    // O encaixe é o trio inteiro ou nada: o repositório lê `override` como
    // `null` só quando as três colunas são nulas.
    check(
      'appointments_override_columns_check',
      sql`(${table.overrideReason} IS NULL) = (${table.overriddenRules} IS NULL) AND (${table.overrideReason} IS NULL) = (${table.overriddenAt} IS NULL)`,
    ),
    // Só os códigos ignoráveis, e a lista vazia vale (`'{}' <@ x` é sempre
    // verdadeiro). O `<@` dá falso para elemento NULL, então `{NULL}` cai
    // aqui; a coluna nula dá NULL e passa, quem a cobre é o CHECK acima.
    check(
      'appointments_overridden_rules_check',
      sql`${table.overriddenRules} <@ ${overridableCodesArray}`,
    ),
    // Mesmo tamanho que a API confere depois do `.trim()`. O `btrim` apara os
    // brancos ASCII que o `.trim()` apara (espaço, tab, \n, \v, \f, \r);
    // `char_length` conta caracteres, não bytes, então acento conta um.
    check(
      'appointments_override_reason_check',
      sql`char_length(btrim(${table.overrideReason}, E' \\t\\n\\x0B\\f\\r')) BETWEEN 3 AND 200`,
    ),
  ],
)
