/**
 * Composition root (API-D-02): escolhe os adaptadores reais, monta o app e
 * sobe o servidor HTTP com o Bun. Porta em `PORT` (padrão 3001, ao lado do
 * front na 3000). Origens do CORS em `CORS_ORIGINS` (API-D-30).
 */
import { createApp, DEFAULT_CORS_ORIGINS } from './adapters/inbound/http/app'
import { createClockFromEnv } from './adapters/outbound/clock'
import {
  createDatabaseFromEnv,
  type DatabaseConnection,
} from './adapters/outbound/postgres/client'
import { createPostgresRepositories } from './adapters/outbound/postgres/repositories'
import type { Clock } from './application/ports/clock'

/**
 * `CORS_ORIGINS`: origens separadas por vírgula, com espaços nas pontas
 * ignorados. Sem valor, ou só com vírgulas e espaços, devolve `undefined` e o
 * app usa a origem padrão (API-D-30, item 1). Um `*` na lista, sozinho ou
 * dentro de uma origem (`https://*.exemplo.com`), lança erro: a API nunca
 * libera qualquer origem (API-D-30, item 2), compara as origens por
 * igualdade, e ignorar o `*` em silêncio esconderia a configuração errada.
 */
function parseCorsOrigins(value: string | undefined): string[] | undefined {
  const origins = (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '')
  if (origins.some((origin) => origin.includes('*')))
    throw new Error(
      `CORS_ORIGINS não aceita "*" (valor recebido: "${value}"). Liste as origens do front separadas por vírgula, como http://localhost:3000,http://127.0.0.1:3000 (API-D-30).`,
    )
  return origins.length > 0 ? origins : undefined
}

function readConfiguration(env: Record<string, string | undefined>): {
  clock: Clock
  connection: DatabaseConnection
  corsOrigins: string[] | undefined
} {
  // O relógio vem antes do banco: um `API_NOW` inválido derruba a partida
  // antes de qualquer conexão e de atender qualquer pedido (API-D-20).
  const clock = createClockFromEnv(env)
  // As origens também antes do banco: um `*` derruba a partida sem abrir o
  // pool de conexões.
  const corsOrigins = parseCorsOrigins(env.CORS_ORIGINS)
  // Só valida a URL; a primeira conexão abre na primeira consulta.
  const connection = createDatabaseFromEnv(env)
  return { clock, connection, corsOrigins }
}

let configuration: ReturnType<typeof readConfiguration>
try {
  configuration = readConfiguration(process.env)
} catch (error) {
  // Erro de configuração: a mensagem já explica o que corrigir; a pilha não ajuda.
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
const { clock, connection, corsOrigins } = configuration

const app = createApp({
  repositories: createPostgresRepositories(connection.db),
  clock,
  corsOrigins,
})

const port = Number(process.env.PORT ?? 3001)

// Instante em uso na partida, para quem lê o log saber se o relógio é o real.
console.log(
  process.env.API_NOW
    ? `Relógio fixo em ${clock.now().toISOString()} (API_NOW=${process.env.API_NOW})`
    : `Relógio real, agora ${clock.now().toISOString()}`,
)
console.log(`API ouvindo em http://localhost:${port}`)
console.log(
  `CORS liberado para ${(corsOrigins ?? DEFAULT_CORS_ORIGINS).join(', ')}`,
)

// Fecha o pool do Postgres ao desligar, esperando as consultas em andamento.
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    void connection.close().finally(() => process.exit(0))
  })

export default { port, fetch: app.fetch }
