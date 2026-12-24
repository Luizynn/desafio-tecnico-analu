/**
 * Configuração do drizzle-kit (API-D-01): `db:generate` lê o schema e escreve
 * a migração SQL. As migrações são aplicadas por `scripts/migrate.ts`
 * (`db:migrate`), que mostra o erro quando não alcança o banco.
 * O que o Drizzle não sabe declarar (extensão, exclusion constraint) vai numa
 * migração escrita à mão, criada com `db:generate -- --custom --name=<nome>`.
 */
import { defineConfig } from 'drizzle-kit'

const url = process.env.DATABASE_URL

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/adapters/outbound/postgres/schema.ts',
  out: './src/adapters/outbound/postgres/migrations',
  // O `db:generate` não precisa de banco: sem a variável ele ainda funciona.
  ...(url ? { dbCredentials: { url } } : {}),
})
