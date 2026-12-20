/**
 * Menu de ações ⋯ no navegador (issue #19; história 03): abrir com clique e
 * teclado (CA-86, CA-88), Esc (CA-94), menu dentro da janela (CA-101, CA-102)
 * e confirmar só com teclado (CA-104). O resto do teclado (incluindo Tab,
 * CA-97) está nos testes de unidade do menu.
 *
 * Os dados vêm do seed em volta de "hoje" (relógio fixo em ./fixtures), então os testes escolhem a consulta
 * pela tela (primeiro dia com consultas), nunca por data ou nome fixos.
 */
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

const MENU_BUTTON = /^Ações da consulta de /

/** Seleciona o dia da semana com mais consultas e espera a lista aparecer. */
async function openBusiestDay(page: Page) {
  await page.goto('/')
  const days = page.getByRole('group', { name: 'Dias da semana' })
  // Espera a faixa aparecer e a contagem carregar ("…" na tela, "carregando"
  // no nome acessível).
  await expect(days.getByRole('button')).toHaveCount(7)
  await expect(days.getByRole('button', { name: /carregando/ })).toHaveCount(0)
  const names = await days
    .getByRole('button')
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? ''))
  let best = { index: -1, count: 0 }
  names.forEach((name, index) => {
    const match = /, (\d+) consultas?/.exec(name)
    const count = match ? Number(match[1]) : 0
    if (count > best.count) best = { index, count }
  })
  expect(best.index).toBeGreaterThanOrEqual(0)
  const busiest = days.getByRole('button').nth(best.index)
  await busiest.click()
  // O dia muda pela URL: espera a troca terminar, senão o ⋯ achado abaixo
  // pode ser da lista do dia anterior.
  await expect(busiest).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByRole('button', { name: MENU_BUTTON }).first(),
  ).toBeVisible()
}

test('o menu do último item da lista abre inteiro dentro da janela', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openBusiestDay(page)

  const last = page.getByRole('button', { name: MENU_BUTTON }).last()
  await last.scrollIntoViewIfNeeded()
  // Encosta o botão na borda de baixo da janela.
  await last.evaluate((el) => {
    const bottom = el.getBoundingClientRect().bottom
    window.scrollBy(0, bottom - (window.innerHeight - 12))
  })
  await last.click()

  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  const box = await menu.boundingBox()
  const viewport = page.viewportSize()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width)
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height)
})

test('em tela de celular o menu fica dentro da janela', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await openBusiestDay(page)
  await page.getByRole('button', { name: MENU_BUTTON }).first().click()
  const box = await page.getByRole('menu').boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(375)
  expect(box!.y + box!.height).toBeLessThanOrEqual(667)
})

test('só com teclado: do Tab até confirmar uma consulta', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openBusiestDay(page)

  // Procura, só com Tab, um ⋯ cujo menu tenha "Confirmar" habilitado.
  let confirmed = false
  const buttons = page.getByRole('button', { name: MENU_BUTTON })
  const total = await buttons.count()
  await page.locator('body').click({ position: { x: 1, y: 1 } })
  await page.keyboard.press('Tab')
  for (let guard = 0; guard < 200 && !confirmed; guard += 1) {
    const focusedName = await page.evaluate(
      () => document.activeElement?.getAttribute('aria-label') ?? '',
    )
    if (MENU_BUTTON.test(focusedName)) {
      await page.keyboard.press('Enter')
      const menu = page.getByRole('menu')
      await expect(menu).toBeVisible()
      const confirm = menu.getByRole('menuitem', { name: /^Confirmar/ })
      if ((await confirm.getAttribute('aria-disabled')) !== 'true') {
        await expect(confirm).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(page.getByRole('menu')).toHaveCount(0)
        await expect(page.getByRole('status')).toContainText(/confirmada\.$/)
        confirmed = true
        break
      }
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)
      await expect(page.locator(':focus')).toHaveAttribute(
        'aria-label',
        focusedName,
      )
    }
    await page.keyboard.press('Tab')
  }
  expect(total).toBeGreaterThan(0)
  expect(confirmed).toBe(true)
})

test('Esc fecha o menu e o foco volta ao ⋯', async ({ page }) => {
  await openBusiestDay(page)
  const button = page.getByRole('button', { name: MENU_BUTTON }).first()
  await button.focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(button).toBeFocused()
})
