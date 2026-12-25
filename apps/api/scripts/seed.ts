/**
 * `npm run db:seed`: grava os dados fictícios da API-D-19 no banco de
 * `DATABASE_URL`, que já precisa estar migrado (`npm run db:migrate`). Rodar
 * de novo devolve tudo ao original. ATENÇÃO: apaga todas as consultas da
 * Dra. Ana e do Dr. Bruno, inclusive as marcadas à mão.
 */
import { drizzle } from 'drizzle-orm/postgres-js'
import * as schema from '../src/adapters/outbound/postgres/schema'
import { seedDatabase } from '../src/adapters/outbound/postgres/seed'
import {
  createScriptClient,
  reportDatabaseError,
  requireDatabaseUrl,
  withoutPassword,
} from './database'

const url = requireDatabaseUrl()
const client = createScriptClient(url)
try {
  await seedDatabase(drizzle(client, { schema }))
  console.log(
    `Seed aplicado em ${withoutPassword(url)}: Clínica Exemplo, Dra. Ana Exemplo, Dr. Bruno Fictício e os serviços Consulta, Retorno e Procedimento.`,
  )
  console.log(
    'Aviso: todas as consultas da Dra. Ana e do Dr. Bruno foram apagadas e recriadas; ficaram só as duas do seed.',
  )
} catch (error) {
  reportDatabaseError(
    error,
    url,
    'O seed falhou (o banco já foi migrado com npm run db:migrate?)',
  )
  process.exitCode = 1
} finally {
  await client.end()
}
