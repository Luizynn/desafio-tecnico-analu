/**
 * Apoio dos scripts `db:*` (`migrate.ts`, `seed.ts`): ler `DATABASE_URL`,
 * abrir o cliente e explicar em português por que o banco falhou.
 */
import postgres from 'postgres'

/** Tira a senha da URL antes de mostrar na tela. */
export function withoutPassword(url: string): string {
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

/** `DATABASE_URL` sem espaços; sem ela, explica o que fazer e encerra com 1. */
export function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim()
  if (!url) {
    console.error(
      'DATABASE_URL não está definida. Copie apps/api/.env.example para apps/api/.env ou defina a variável.',
    )
    process.exit(1)
  }
  return url
}

/** Uma conexão só, sem avisos do Postgres no console e desistindo em 10 s. */
export function createScriptClient(url: string): postgres.Sql {
  return postgres(url, {
    max: 1,
    onnotice: () => {},
    connect_timeout: 10,
  })
}

/**
 * Mostra o erro de um jeito útil: conexão recusada, credencial errada ou, no
 * resto, `failure` (ex.: "A migração falhou") com o código e a mensagem.
 */
export function reportDatabaseError(
  error: unknown,
  url: string,
  failure: string,
): void {
  const { code, message } = rootCause(error)
  if (code && CONNECTION_CODES.has(code)) {
    console.error(
      `Não consegui conectar em ${withoutPassword(url)} (${code}). O Postgres está de pé? Rode npm run db:up na raiz e tente de novo.`,
    )
  } else if (code === '28P01' || code === '28000' || code === '3D000') {
    console.error(
      `O Postgres recusou a conexão em ${withoutPassword(url)}: ${message}. Confira usuário, senha, banco e porta no DATABASE_URL (outro Postgres na mesma porta também causa isso).`,
    )
  } else if (code === '42P01') {
    console.error(
      `O banco em ${withoutPassword(url)} ainda não tem as tabelas. Rode npm run db:migrate na raiz e tente de novo.`,
    )
  } else {
    console.error(`${failure}${code ? ` (${code})` : ''}: ${message}`)
  }
}
