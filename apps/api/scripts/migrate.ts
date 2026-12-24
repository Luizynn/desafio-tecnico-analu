/**
 * `npm run db:migrate`: aplica as migrações pendentes no banco de
 * `DATABASE_URL`. Faz o mesmo que `drizzle-kit migrate`, mas mostra o erro de
 * verdade: o drizzle-kit para sem mensagem quando não alcança o banco.
 */
import { join } from 'node:path'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

const MIGRATIONS_FOLDER = join(
  import.meta.dir,
  '../src/adapters/outbound/postgres/migrations',
)

/** Tira a senha da URL antes de mostrar na tela. */
function withoutPassword(url: string): string {
  try {
    const parsed = new URL(url)
    if (parsed.password) parsed.password = '***'
    return parsed.toString()
  } catch {
    return '(URL inválida)'
  }
}

/** Drizzle embrulha o erro do driver; o código e a mensagem úteis ficam em `cause`. */
function rootCause(error: unknown): { code?: string; message: string } {
  let current = error as { cause?: unknown; code?: string; message?: string }
  while (current?.cause) current = current.cause as typeof current
  return { code: current?.code, message: current?.message ?? String(error) }
}

const CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'CONNECT_TIMEOUT',
  'ECONNRESET',
  'EHOSTUNREACH',
  'EAI_AGAIN',
])

const url = process.env.DATABASE_URL?.trim()
if (!url) {
  console.error(
    'DATABASE_URL não está definida. Copie apps/api/.env.example para apps/api/.env ou defina a variável.',
  )
  process.exit(1)
}

const client = postgres(url, {
  max: 1,
  onnotice: () => {},
  connect_timeout: 10,
})
try {
  await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER })
  console.log(`Migrações aplicadas em ${withoutPassword(url)}.`)
} catch (error) {
  const { code, message } = rootCause(error)
  if (code && CONNECTION_CODES.has(code)) {
    console.error(
      `Não consegui conectar em ${withoutPassword(url)} (${code}). O Postgres está de pé? Rode npm run db:up na raiz e tente de novo.`,
    )
  } else if (code === '28P01' || code === '28000' || code === '3D000') {
    console.error(
      `O Postgres recusou a conexão em ${withoutPassword(url)}: ${message}. Confira usuário, senha, banco e porta no DATABASE_URL (outro Postgres na mesma porta também causa isso).`,
    )
  } else {
    console.error(`A migração falhou${code ? ` (${code})` : ''}: ${message}`)
  }
  process.exitCode = 1
} finally {
  await client.end()
}
