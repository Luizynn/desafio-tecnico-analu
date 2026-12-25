/**
 * `npm run db:seed:demo`: roda o seed fixo (`db:seed`) e cria consultas
 * fictícias da Dra. Ana e do Dr. Bruno na semana anterior, na atual e na
 * seguinte à data de hoje (API-D-31). "Hoje" é a do relógio da API: com
 * `API_NOW`, a data dele, como no servidor. O banco de `DATABASE_URL` já
 * precisa estar migrado (`npm run db:migrate`). ATENÇÃO: apaga todas as
 * consultas da Dra. Ana e do Dr. Bruno, inclusive as marcadas à mão.
 */
import { drizzle } from 'drizzle-orm/postgres-js'
import { createClockFromEnv } from '../src/adapters/outbound/clock'
import {
  DEMO_SEED,
  generateDemoAppointments,
  seedDemoDatabase,
} from '../src/adapters/outbound/postgres/demo-seed'
import * as schema from '../src/adapters/outbound/postgres/schema'
import { seedClinic } from '../src/adapters/outbound/postgres/seed'
import { formatInstant, toWallClock } from '../src/domain/clinic-time'
import {
  createScriptClient,
  reportDatabaseError,
  requireDatabaseUrl,
  withoutPassword,
} from './database'

const url = requireDatabaseUrl()

let now: Date
try {
  now = createClockFromEnv(process.env).now()
} catch (error) {
  // `API_NOW` inválida: a mensagem já diz o formato certo.
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}

const client = createScriptClient(url)
try {
  await seedDemoDatabase(drizzle(client, { schema }), { now })

  // A mesma geração que acabou de ser gravada, só para o resumo.
  const demo = generateDemoAppointments({ now, seed: DEMO_SEED })
  const { timeZone } = seedClinic
  const dates = demo.map(({ start }) => toWallClock(start, timeZone).date)
  const period =
    dates.length > 0 ? ` de ${dates[0]} a ${dates[dates.length - 1]}` : ''
  console.log(
    `Seed de demonstração aplicado em ${withoutPassword(url)} com o relógio em ${formatInstant(now, timeZone)}${process.env.API_NOW ? ' (API_NOW)' : ''}: ${demo.length} consultas da Dra. Ana e do Dr. Bruno${period}, além das duas do seed fixo.`,
  )
  console.log(
    'Aviso: todas as consultas da Dra. Ana e do Dr. Bruno foram apagadas e recriadas, inclusive as marcadas à mão.',
  )
} catch (error) {
  reportDatabaseError(
    error,
    url,
    'O seed de demonstração falhou (o banco já foi migrado com npm run db:migrate?)',
  )
  process.exitCode = 1
} finally {
  await client.end()
}
