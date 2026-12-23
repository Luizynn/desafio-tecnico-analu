/**
 * Configuração do drizzle-kit (API-D-01): `db:generate` lê o schema e escreve
 * a migração SQL; `db:migrate` aplica as pendentes no banco de `DATABASE_URL`.
 * O schema chega na B1-T6; até lá a pasta de migrações só tem o diário vazio.
 */
import { defineConfig } from 'drizzle-kit'

const url = process.env.DATABASE_URL

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/adapters/outbound/postgres/schema.ts',
  out: './src/adapters/outbound/postgres/migrations',
  // Só `db:migrate` precisa de banco. Sem a variável, o `db:generate` ainda
  // funciona e o `db:migrate` para dizendo que falta a URL.
  ...(url ? { dbCredentials: { url } } : {}),
})
