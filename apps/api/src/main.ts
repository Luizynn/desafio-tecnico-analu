/**
 * Composition root (API-D-02): escolhe os adaptadores reais, monta o app e
 * sobe o servidor HTTP com o Bun. Porta em `PORT` (padrão 3001, ao lado do
 * front na 3000).
 */
import { createApp } from './adapters/inbound/http/app'
import { createClockFromEnv } from './adapters/outbound/clock'
import {
  createDatabaseFromEnv,
  type DatabaseConnection,
} from './adapters/outbound/postgres/client'
import { createPostgresRepositories } from './adapters/outbound/postgres/repositories'
import type { Clock } from './application/ports/clock'

function readConfiguration(env: Record<string, string | undefined>): {
  clock: Clock
  connection: DatabaseConnection
} {
  // O relógio vem antes do banco: um `API_NOW` inválido derruba a partida
  // antes de qualquer conexão e de atender qualquer pedido (API-D-20).
  const clock = createClockFromEnv(env)
  // Só valida a URL; a primeira conexão abre na primeira consulta.
  const connection = createDatabaseFromEnv(env)
  return { clock, connection }
}

let configuration: ReturnType<typeof readConfiguration>
try {
  configuration = readConfiguration(process.env)
} catch (error) {
  // Erro de configuração: a mensagem já explica o que corrigir; a pilha não ajuda.
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
const { clock, connection } = configuration

const app = createApp({
  repositories: createPostgresRepositories(connection.db),
  clock,
})

const port = Number(process.env.PORT ?? 3001)

// Instante em uso na partida, para quem lê o log saber se o relógio é o real.
console.log(
  process.env.API_NOW
    ? `Relógio fixo em ${clock.now().toISOString()} (API_NOW=${process.env.API_NOW})`
    : `Relógio real, agora ${clock.now().toISOString()}`,
)
console.log(`API ouvindo em http://localhost:${port}`)

// Fecha o pool do Postgres ao desligar, esperando as consultas em andamento.
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    void connection.close().finally(() => process.exit(0))
  })

export default { port, fetch: app.fetch }
