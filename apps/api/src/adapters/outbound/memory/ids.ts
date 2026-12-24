/**
 * Ids no formato que o Postgres devolve para `uuid`: 8-4-4-4-12, minúsculo.
 * O Postgres aceitaria também sem hífens ou entre chaves, mas o contrato trata
 * esses formatos como "não encontrado" (API-D-15, item 3), então a regra é mais
 * estreita que a do banco de propósito.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** O id em minúsculas, ou `null` se não estiver no formato aceito. */
export function normalizeId(id: string): string | null {
  return UUID.test(id) ? id.toLowerCase() : null
}

/** Como `normalizeId`, para dados que precisam ser válidos (seed e gravação). */
export function requireId(id: string, field: string): string {
  const normalized = normalizeId(id)
  if (normalized === null)
    throw new Error(`${field} não é um UUID válido: "${id}"`)
  return normalized
}
