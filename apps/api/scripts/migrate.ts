/**
 * `npm run db:migrate`: aplica as migrações pendentes no banco de
 * `DATABASE_URL`. Faz o mesmo que `drizzle-kit migrate`, mas mostra o erro de
 * verdade: o drizzle-kit para sem mensagem quando não alcança o banco.
 */
import { join } from 'node:path'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import {
  createScriptClient,
  reportDatabaseError,
  requireDatabaseUrl,
  withoutPassword,
} from './database'

const MIGRATIONS_FOLDER = join(
  import.meta.dir,
  '../src/adapters/outbound/postgres/migrations',
)

const url = requireDatabaseUrl()
const client = createScriptClient(url)
try {
  await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER })
  console.log(`Migrações aplicadas em ${withoutPassword(url)}.`)
} catch (error) {
  reportDatabaseError(error, url, 'A migração falhou')
  process.exitCode = 1
} finally {
  await client.end()
}
