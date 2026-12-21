/**
 * Passos comuns dos E2E da fase 5. Os dados vêm do seed em volta de "hoje"
 * (relógio fixo em ./fixtures), então nunca se usam nomes ou datas fixas.
 */
import type { Locator, Page } from '@playwright/test'
import { expect } from './fixtures'

export const MENU_BUTTON = /^Ações da consulta de /

/**
 * Nome acessível de cada botão da faixa de dias, na ordem. O nome vem do
 * conteúdo (texto visível + `sr-only`), sem `aria-label`, então é lido da
 * árvore de acessibilidade: `- button "Qua, 16 de dezembro, 4 consultas"`.
 */
export async function dayNames(days: Locator): Promise<string[]> {
  const buttons = await days.getByRole('button').all()
  return Promise.all(
    buttons.map(async (button) => {
      const snapshot = await button.ariaSnapshot()
      return /button "((?:[^"\\]|\\.)*)"/.exec(snapshot)?.[1] ?? ''
    }),
  )
}

/** Seleciona o dia da semana com mais consultas e espera a lista aparecer. */
export async function openBusiestDay(page: Page) {
  await page.goto('/')
  const days = page.getByRole('group', { name: 'Dias da semana' })
  await expect(days.getByRole('button')).toHaveCount(7)
  await expect(days.getByRole('button', { name: /carregando/ })).toHaveCount(0)
  const names = await dayNames(days)
  let best = { index: -1, count: 0 }
  names.forEach((name, index) => {
    const match = /, (\d+) consultas?/.exec(name)
    const count = match ? Number(match[1]) : 0
    if (count > best.count) best = { index, count }
  })
  expect(best.index).toBeGreaterThanOrEqual(0)
  const busiest = days.getByRole('button').nth(best.index)
  await busiest.click()
  await expect(busiest).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByRole('button', { name: MENU_BUTTON }).first(),
  ).toBeVisible()
}

/** Largura do conteúdo não passa da janela: a página não rola na horizontal. */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

/**
 * Abre (com clique) o menu da primeira consulta em que o item `label` está
 * habilitado e deixa o menu aberto. Devolve o botão ⋯ dela.
 */
export async function openMenuWithEnabled(page: Page, label: RegExp) {
  const buttons = page.getByRole('button', { name: MENU_BUTTON })
  const total = await buttons.count()
  for (let i = 0; i < total; i += 1) {
    const button = buttons.nth(i)
    await button.scrollIntoViewIfNeeded()
    await button.click()
    const item = page.getByRole('menu').getByRole('menuitem', { name: label })
    if ((await item.getAttribute('aria-disabled')) !== 'true') return button
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
  throw new Error(`Nenhuma consulta com "${label}" habilitado`)
}
