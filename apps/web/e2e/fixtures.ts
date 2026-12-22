/**
 * Fixture compartilhada dos E2E: fixa o relógio do navegador.
 *
 * O seed (`data/seed.ts`) gera as consultas em volta de "hoje" (semana anterior,
 * atual e seguinte), então o resultado dependia do dia em que o teste rodava
 * (ex.: num sábado não há consulta futura "Aguardando" para confirmar).
 *
 * Instante escolhido: segunda-feira 14/12/2026, 07:00 em São Paulo (10:00 UTC).
 * É o começo de uma semana (D-05) e antes do horário comercial (08h-18h), então
 * a semana atual tem consultas futuras em todos os status.
 *
 * Usamos `clock.install`, que fixa o "agora" inicial mas deixa o tempo correr,
 * para os timers da API simulada (latência com setTimeout) continuarem
 * funcionando.
 */
import { test as base } from '@playwright/test'

export const FIXED_NOW = new Date('2026-12-14T10:00:00.000Z')

export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.clock.install({ time: FIXED_NOW })
    await provide(page)
  },
})

export { expect } from '@playwright/test'
