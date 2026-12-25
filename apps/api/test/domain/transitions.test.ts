/**
 * Tabela de transições (I2-T3). API-CA-55 e API-D-25: a D-07 do front no
 * backend.
 *
 * CONTRATO de `src/domain/transitions.ts`
 *
 *   TargetStatus = 'confirmed' | 'completed' | 'no_show'
 *   statusChangeRefusal(appointment: { status, start: Date }, to, now: Date):
 *     string | null
 *
 *   - `null`: a mudança é permitida. Senão, o texto de
 *     apps/web/lib/appointment-rules.ts com ponto final.
 *   - Vale o primeiro requisito que falhar: status final, status de origem,
 *     passado ou futuro.
 *   - Já começou quando start <= now (D-04 do front).
 *   - Função pura: não lê o relógio nem depende do TZ do processo.
 */
import { describe, expect, it } from 'bun:test'
import type { AppointmentStatus } from '../../src/domain/availability'
import {
  statusChangeRefusal,
  type TargetStatus,
} from '../../src/domain/transitions'

const NOW = new Date('2027-03-01T07:00:00-03:00')
const FUTURE = new Date('2027-03-01T08:00:00-03:00')
const PAST = new Date('2027-03-01T06:00:00-03:00')

const CANCELLED = 'Consultas canceladas não podem ser alteradas.'
const COMPLETED = 'Consultas realizadas não podem ser alteradas.'
const ALREADY_CONFIRMED = 'A consulta já está confirmada.'
const ONLY_AWAITING =
  'Só consultas aguardando confirmação podem ser confirmadas.'
const STARTED = 'A consulta já começou.'
const NOT_STARTED = 'A consulta ainda não começou.'
const NO_SHOW_REGISTERED = 'A falta já foi registrada.'

type Row = [AppointmentStatus, TargetStatus, string | null, string | null]

// status, destino, recusa no futuro, recusa no passado (null: permitida).
// prettier-ignore
const TABLE: Row[] = [
  ['scheduled', 'confirmed', null,               STARTED],
  ['scheduled', 'completed', NOT_STARTED,        null],
  ['scheduled', 'no_show',   NOT_STARTED,        null],
  ['confirmed', 'confirmed', ALREADY_CONFIRMED,  ALREADY_CONFIRMED],
  ['confirmed', 'completed', NOT_STARTED,        null],
  ['confirmed', 'no_show',   NOT_STARTED,        null],
  ['completed', 'confirmed', COMPLETED,          COMPLETED],
  ['completed', 'completed', COMPLETED,          COMPLETED],
  ['completed', 'no_show',   COMPLETED,          COMPLETED],
  ['no_show',   'confirmed', ONLY_AWAITING,      ONLY_AWAITING],
  ['no_show',   'completed', NO_SHOW_REGISTERED, NO_SHOW_REGISTERED],
  ['no_show',   'no_show',   NO_SHOW_REGISTERED, NO_SHOW_REGISTERED],
  ['cancelled', 'confirmed', CANCELLED,          CANCELLED],
  ['cancelled', 'completed', CANCELLED,          CANCELLED],
  ['cancelled', 'no_show',   CANCELLED,          CANCELLED],
]

const refusal = (status: AppointmentStatus, to: TargetStatus, start: Date) =>
  statusChangeRefusal({ status, start }, to, NOW)

describe('consulta que ainda não começou', () => {
  it.each(TABLE)('de %s para %s', (status, to, expected) => {
    expect(refusal(status, to, FUTURE)).toBe(expected)
  })
})

describe('consulta que já começou', () => {
  it.each(TABLE)('de %s para %s', (status, to, _future, expected) => {
    expect(refusal(status, to, PAST)).toBe(expected)
  })
})

describe('fronteira do agora', () => {
  it.each<[string, number, string | null, string | null]>([
    ['1 ms antes de agora já começou', -1, STARTED, null],
    ['exatamente agora já começou', 0, STARTED, null],
    ['1 ms depois de agora não começou', 1, null, NOT_STARTED],
  ])('início %s', (_case, offset, confirm, complete) => {
    const start = new Date(NOW.getTime() + offset)

    expect(refusal('scheduled', 'confirmed', start)).toBe(confirm)
    expect(refusal('scheduled', 'completed', start)).toBe(complete)
    expect(refusal('confirmed', 'no_show', start)).toBe(complete)
  })
})
