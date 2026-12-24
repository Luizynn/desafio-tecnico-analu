/**
 * Cliente do Postgres: postgres.js como driver e Drizzle por cima, a partir
 * de `DATABASE_URL`. Quem monta os adaptadores reais (o `main.ts`) cria um
 * por processo e chama `close()` ao desligar.
 *
 * ATENÇÃO: `drizzle(client)` altera o cliente postgres.js que recebe. Ele troca
 * os parsers e serializers de data e hora (`timestamptz`, `date`, `time`...)
 * por funções que deixam o texto passar cru, porque o Drizzle faz a conversão
 * ele mesmo. Um SQL cru (`client\`SELECT start_at ...\``) feito nesse mesmo
 * cliente passa a devolver string em vez de `Date`. Por isso o cliente
 * postgres.js fica escondido aqui dentro: quem precisar de SQL cru (testes,
 * scripts) abre um cliente próprio, como faz `test/support/database.ts`.
 */
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

export type Database = PostgresJsDatabase<typeof schema>

export type DatabaseConnection = {
  db: Database
  /** Fecha as conexões do pool; espera as consultas em andamento terminarem. */
  close: () => Promise<void>
}

/** Conecta no banco de `url`. As conexões abrem sob demanda, na 1ª consulta. */
export function createDatabase(url: string): DatabaseConnection {
  // `onnotice` vazio: sem isto o postgres.js imprime no console avisos como
  // "extension already exists, skipping".
  const client = postgres(url, { onnotice: () => {} })
  return {
    db: drizzle(client, { schema }),
    close: () => client.end(),
  }
}

/**
 * Lê `DATABASE_URL` de `env` e conecta. Sem a variável, lança erro com a
 * orientação, para o servidor não subir sem banco.
 */
export function createDatabaseFromEnv(
  env: Record<string, string | undefined>,
): DatabaseConnection {
  const url = env.DATABASE_URL?.trim()
  if (!url)
    throw new Error(
      'DATABASE_URL não está definida. Copie apps/api/.env.example para apps/api/.env ou defina a variável.',
    )
  return createDatabase(url)
}
