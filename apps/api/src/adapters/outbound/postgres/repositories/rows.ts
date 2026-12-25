/**
 * Tradução entre o formato do banco e o do domínio. Fica num lugar só para os
 * repositórios lerem ids, horas, dias da semana e bloqueios do mesmo jeito.
 */
import {
  isOverridableRejectionCode,
  type OverridableRejectionCode,
} from '../../../../application/ports/repositories'
import type { Weekday } from '../../../../domain/clinic-time'
import type { Block } from '../../../../domain/entities'
import type { blocks } from '../schema'

// Exatamente 8-4-4-4-12 em hexadecimal. O Postgres também aceitaria o UUID sem
// hífens ou entre chaves, mas o contrato trata essas formas como "não
// encontrado" (API-D-15, item 3).
const UUID_FORMAT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * O id em minúsculas, como o Postgres devolve, ou `null` se não tem o formato
 * de UUID. Com `null` o repositório responde "não encontrado" sem ir ao banco:
 * um id mal formado faria o Postgres lançar `invalid input syntax for type uuid`.
 */
export function parseUuid(id: string): string | null {
  return UUID_FORMAT.test(id) ? id.toLowerCase() : null
}

// Na numeração da coluna `weekday`: 0 = domingo ... 6 = sábado.
const WEEKDAY_BY_NUMBER: readonly Weekday[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]

export function weekdayFromNumber(weekday: number): Weekday {
  const name = WEEKDAY_BY_NUMBER[weekday]
  if (!name) throw new Error(`Dia da semana fora de 0 a 6 no banco: ${weekday}`)
  return name
}

/**
 * `time` do banco (`HH:MM:SS`) para a hora do domínio (`HH:MM`). O domínio só
 * conhece minuto cheio: segundos diferentes de zero são dado inválido, e cortar
 * em silêncio mudaria o expediente ou o bloqueio sem ninguém saber.
 */
export function wallTimeFromDatabase(time: string): string {
  const match = /^(\d{2}:\d{2}):00(?:\.0+)?$/.exec(time)
  if (!match) throw new Error(`Hora fora do minuto cheio no banco: ${time}`)
  return match[1]!
}

/** Sem `start_time` e `end_time` o bloqueio é de dia inteiro: sem as chaves. */
export function blockFromRow(row: typeof blocks.$inferSelect): Block {
  const block: Block = {
    from: row.fromDate,
    to: row.toDate,
    reason: row.reason,
  }
  if (row.startTime !== null && row.endTime !== null) {
    block.start = wallTimeFromDatabase(row.startTime)
    block.end = wallTimeFromDatabase(row.endTime)
  }
  return block
}

/**
 * Código de `overridden_rules` para o domínio. A coluna é `text[]` livre: um
 * código que o encaixe não pode ignorar é dado inválido e não passa calado.
 */
export function overriddenRuleFromDatabase(
  code: string,
): OverridableRejectionCode {
  if (!isOverridableRejectionCode(code))
    throw new Error(`Regra de encaixe desconhecida no banco: ${code}`)
  return code
}
