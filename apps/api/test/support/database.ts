/**
 * Apoio dos testes que precisam de um Postgres de verdade.
 *
 * - Sem `DATABASE_URL` na máquina local: a suíte é pulada, com aviso.
 * - Sem `DATABASE_URL` com `CI=true` (ou `CI=1`): a suíte FALHA, para não passar em branco.
 * - Com `DATABASE_URL`: cada suíte ganha um banco novo, criado vazio, e o apaga
 *   no fim. O banco apontado pela URL só serve para criar e apagar os outros.
 *
 * O isolamento é por banco, não por schema, porque o SQL do drizzle-kit cita
 * `"public"` nas chaves estrangeiras. O usuário da URL precisa de `CREATEDB`.
 */
import { describe, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

export const MIGRATIONS_FOLDER = join(
  import.meta.dir,
  '../../src/adapters/outbound/postgres/migrations',
)

const databaseUrl = process.env.DATABASE_URL?.trim() || undefined
const isCI = process.env.CI === 'true' || process.env.CI === '1'

export type TestDatabase = {
  /** Conexão com o banco isolado, para SQL cru. */
  sql: postgres.Sql
  /** URL do banco isolado, para quem precisar abrir outro cliente. */
  url: string
  /** Fecha as conexões e apaga o banco. */
  drop: () => Promise<void>
}

/** `describe` para suítes de banco: decide entre rodar, pular ou falhar. */
export function describeWithDatabase(name: string, body: () => void): void {
  if (databaseUrl) {
    describe(name, body)
    return
  }

  if (isCI) {
    describe(name, () => {
      it('exige DATABASE_URL na CI', () => {
        throw new Error(
          'DATABASE_URL não está definida com CI=true: os testes de banco não podem ser pulados na CI.',
        )
      })
    })
    return
  }

  console.warn(
    `[testes de banco] PULADOS: "${name}". Defina DATABASE_URL (veja apps/api/.env.example) e suba o Postgres para rodá-los.`,
  )
  describe.skip(name, body)
}

/**
 * Usa um cliente só para migrar: o `drizzle()` troca os conversores de data do
 * cliente postgres.js, e o `sql` entregue aos testes precisa continuar cru.
 */
export async function applyMigrations(
  url: string,
  migrationsFolder = MIGRATIONS_FOLDER,
): Promise<void> {
  const client = postgres(url, { max: 1, onnotice: () => {} })
  try {
    await migrate(drizzle(client), { migrationsFolder })
  } finally {
    await client.end()
  }
}

/**
 * Cria um banco vazio e aplica nele as migrações do projeto. Com outra pasta,
 * aplica só as dela (para testar a subida de um banco que já tem dados).
 */
export async function createTestDatabase(
  migrationsFolder = MIGRATIONS_FOLDER,
): Promise<TestDatabase> {
  if (!databaseUrl) throw new Error('DATABASE_URL não está definida.')

  // O nome é gerado aqui (só letras, números e `_`), por isso vai sem escape.
  const name = `agenda_test_${randomUUID().replaceAll('-', '')}`
  const target = new URL(databaseUrl)
  target.pathname = `/${name}`
  const url = target.toString()

  const admin = postgres(databaseUrl, { max: 1, onnotice: () => {} })
  await admin.unsafe(`CREATE DATABASE ${name} TEMPLATE template0`)
  const sql = postgres(url, { max: 2, onnotice: () => {} })

  const drop = async () => {
    await sql.end()
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
    await admin.end()
  }

  try {
    await applyMigrations(url, migrationsFolder)
  } catch (error) {
    await drop()
    throw error
  }

  return { sql, url, drop }
}
