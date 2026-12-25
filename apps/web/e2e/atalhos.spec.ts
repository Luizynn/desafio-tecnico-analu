/**
 * Atalhos de teclado no navegador (extras, issue #41; história 05, seção 3;
 * CA-178, CA-179, CA-182, CA-193, CA-194, CA-195, CA-197; D-37 a D-41): fluxo só com
 * teclado, celular (320 e 375 px) e axe com o painel aberto. Relógio fixo em
 * ./fixtures (segunda 14/12/2026, 07:00 em São Paulo).
 */
import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { expectNoHorizontalScroll } from './helpers'

const TOUCH = 44
const MAX_TABS = 200
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const days = (page: Page) => page.getByRole('group', { name: 'Dias da semana' })
const shortcutsButton = (page: Page) =>
  page.getByRole('button', { name: 'Atalhos de teclado' })
const helpDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Atalhos de teclado' })
const checkbox = (page: Page) =>
  helpDialog(page).getByRole('checkbox', { name: 'Usar atalhos de teclado' })

async function load(page: Page, path = '/') {
  await page.goto(path)
  await expect(days(page).getByRole('button')).toHaveCount(7)
  await expect(
    days(page).getByRole('button', { name: /carregando/ }),
  ).toHaveCount(0)
}

/** Query string atual (sem "?"), para comparar com o que o botão grava. */
const search = (page: Page) => new URL(page.url()).search.replace(/^\?/, '')

async function tabUntilFocused(page: Page, target: Locator) {
  for (let i = 0; i < MAX_TABS; i += 1) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((el) => el === document.activeElement)) return
  }
  throw new Error('O foco não chegou ao elemento esperado só com Tab')
}

async function expectTouchTarget(locator: Locator, what: string) {
  const box = await locator.boundingBox()
  expect(box, what).not.toBeNull()
  expect(box!.width, `${what}: largura`).toBeGreaterThanOrEqual(TOUCH)
  expect(box!.height, `${what}: altura`).toBeGreaterThanOrEqual(TOUCH)
}

test.describe('só com teclado (CA-178 a CA-195)', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  test('semana, hoje, busca, ajuda e desligar, sem mouse', async ({ page }) => {
    await load(page)
    const range = page.getByText(/^\d+ \w{3} – \d+ \w{3}$/)
    await expect(range).toHaveText('14 dez – 20 dez')

    await page.keyboard.press('ArrowRight')
    await expect(range).toHaveText('21 dez – 27 dez')
    expect(search(page)).toContain('semana=2026-12-21')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect(range).toHaveText('7 dez – 13 dez')
    await page.keyboard.press('t')
    await expect(range).toHaveText('14 dez – 20 dez')
    expect(search(page)).toContain('dia=2026-12-14')

    // "/" leva à busca sem escrever a barra; dentro do campo as teclas são do campo.
    await page.keyboard.press('/')
    const box = page.getByRole('searchbox', { name: 'Buscar paciente' })
    await expect(box).toBeFocused()
    await page.keyboard.type('paula')
    await expect(box).toHaveValue('paula')
    await page.keyboard.press('ArrowLeft')
    await expect(range).toHaveText('14 dez – 20 dez')
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type('t/?')
    await expect(box).toHaveValue('t/?')
    await expect(helpDialog(page)).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('Backspace')

    // "?" abre a ajuda com o foco em "Fechar"; o foco não sai do diálogo.
    await page.keyboard.press('Tab')
    await expect(box).not.toBeFocused()
    await page.keyboard.press('?')
    const dialog = helpDialog(page)
    await expect(dialog).toBeVisible()
    const close = dialog.getByRole('button', { name: 'Fechar' })
    await expect(close).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(checkbox(page)).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(close).toBeFocused()

    // Desliga pela caixa, fecha com Esc: as teclas deixam de valer.
    await page.keyboard.press('Shift+Tab')
    await expect(checkbox(page)).toBeFocused()
    await page.keyboard.press('Space')
    await expect(checkbox(page)).not.toBeChecked()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    const before = search(page)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('t')
    await page.keyboard.press('?')
    await page.waitForTimeout(300)
    expect(search(page)).toBe(before)
    await expect(range).toHaveText('14 dez – 20 dez')
    await expect(helpDialog(page)).toHaveCount(0)
    expect(
      await page.evaluate(() => window.localStorage.getItem('agenda:atalhos')),
    ).toBe('desligados')

    // O botão "Atalhos" abre o painel; religa, fecha, e o foco volta ao botão.
    await tabUntilFocused(page, shortcutsButton(page))
    await page.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
    await expect(checkbox(page)).not.toBeChecked()
    await page.keyboard.press('Tab')
    await expect(checkbox(page)).toBeFocused()
    await page.keyboard.press('Space')
    await expect(checkbox(page)).toBeChecked()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(shortcutsButton(page)).toBeFocused()
    expect(
      await page.evaluate(() => window.localStorage.getItem('agenda:atalhos')),
    ).toBeNull()
    await page.keyboard.press('ArrowRight')
    await expect(range).toHaveText('21 dez – 27 dez')
  })

  test('o botão "Atalhos" fica entre "Próxima semana" e "Nova consulta" (CA-194)', async ({
    page,
  }) => {
    await load(page)
    await page.getByRole('button', { name: 'Próxima semana' }).focus()
    await page.keyboard.press('Tab')
    const button = shortcutsButton(page)
    await expect(button).toBeFocused()
    await expect(button).toHaveText('?')
    await expect(button).toHaveAttribute('aria-haspopup', 'dialog')
    const outline = await button.evaluate((el) => {
      const style = getComputedStyle(el)
      return {
        width: parseFloat(style.outlineWidth),
        style: style.outlineStyle,
      }
    })
    expect(outline.style).not.toBe('none')
    expect(outline.width).toBeGreaterThan(0)
    await page.keyboard.press('Tab')
    await expect(
      page.getByRole('button', { name: 'Nova consulta' }),
    ).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(days(page).getByRole('button').first()).toBeFocused()
  })

  test('→ cria entrada no histórico e mantém filtros e falhas; Voltar desfaz (CA-178, CA-179)', async ({
    page,
  }) => {
    const start = 'semana=2026-12-14&dia=2026-12-16&q=marc&falhas=1'
    await load(page, `/?${start}`)
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    await page.keyboard.press('ArrowRight')
    await expect
      .poll(() => search(page))
      .toBe('semana=2026-12-21&dia=2026-12-21&q=marc&falhas=1')
    await page.goBack()
    await expect.poll(() => search(page)).toBe(start)
  })

  test('← e ← de novo a partir da semana seguinte passam pela atual (hoje) e mantêm falhas; Voltar desfaz um passo por vez (CA-179)', async ({
    page,
  }) => {
    // Relógio das fixtures: hoje é segunda, 14/12, então a semana atual é a de 14/12.
    const start = 'semana=2026-12-21&dia=2026-12-21&falhas=1'
    const current = 'semana=2026-12-14&dia=2026-12-14&falhas=1'
    const previous = 'semana=2026-12-07&dia=2026-12-07&falhas=1'
    await load(page, `/?${start}`)
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByText('14 dez – 20 dez')).toBeVisible()
    await expect.poll(() => search(page)).toBe(current)
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByText('7 dez – 13 dez')).toBeVisible()
    await expect.poll(() => search(page)).toBe(previous)
    await page.goBack()
    await expect.poll(() => search(page)).toBe(current)
    await expect(page.getByText('14 dez – 20 dez')).toBeVisible()
    await page.goBack()
    await expect.poll(() => search(page)).toBe(start)
    await expect(page.getByText('21 dez – 27 dez')).toBeVisible()
  })

  test('← ← rápido a partir da semana seguinte anda duas semanas e mantém falhas (CA-179)', async ({
    page,
  }) => {
    await load(page, '/?semana=2026-12-21&dia=2026-12-21&falhas=1')
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByText('7 dez – 13 dez')).toBeVisible()
    await expect
      .poll(() => search(page))
      .toBe('semana=2026-12-07&dia=2026-12-07&falhas=1')
  })

  test('segurar → troca uma semana só (CA-187)', async ({ page }) => {
    await load(page)
    await page.keyboard.down('ArrowRight')
    for (let i = 0; i < 4; i += 1) await page.keyboard.down('ArrowRight')
    await page.keyboard.up('ArrowRight')
    await expect(page.getByText('21 dez – 27 dez')).toBeVisible()
    await page.waitForTimeout(300)
    await expect(page.getByText('21 dez – 27 dez')).toBeVisible()
  })

  test('/ não abre a busca rápida do navegador e não escreve a barra (CA-182)', async ({
    page,
  }) => {
    await load(page, '/?semana=2026-12-14&dia=2026-12-14&q=marc')
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    await page.keyboard.press('/')
    const box = page.getByRole('searchbox', { name: 'Buscar paciente' })
    await expect(box).toBeFocused()
    await expect(box).toHaveValue('marc')
  })
})

for (const width of [320, 375]) {
  test.describe(`celular ${width} px (CA-197)`, () => {
    test.use({ viewport: { width, height: 667 } })

    test('botão e painel cabem, sem rolagem horizontal, com alvos de 44 px', async ({
      page,
    }) => {
      await load(page)
      await expectNoHorizontalScroll(page)
      const button = shortcutsButton(page)
      await expect(button).toBeVisible()
      await expectTouchTarget(button, 'Atalhos de teclado')

      await button.click()
      const dialog = helpDialog(page)
      await expect(dialog).toBeVisible()
      await expectNoHorizontalScroll(page)
      const row = dialog
        .getByText('Usar atalhos de teclado', { exact: true })
        .locator('xpath=ancestor-or-self::label[1]')
      await expectTouchTarget(row, 'linha da caixa')
      await expectTouchTarget(
        dialog.getByRole('button', { name: 'Fechar' }),
        'Fechar',
      )
      const box = await dialog.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.x).toBeGreaterThanOrEqual(8)
      expect(box!.y).toBeGreaterThanOrEqual(8)
      expect(box!.x + box!.width).toBeLessThanOrEqual(width - 8)
      expect(box!.y + box!.height).toBeLessThanOrEqual(667 - 8)
    })
  })
}

test.describe('axe com a ajuda aberta (CA-197)', () => {
  for (const [name, width] of [
    ['desktop', 1280],
    ['375 px', 375],
  ] as const) {
    test(`sem violações sérias ou críticas no ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 720 })
      await load(page)
      await page.keyboard.press('?')
      await expect(helpDialog(page)).toBeVisible()
      const { violations } = await new AxeBuilder({ page })
        .withTags(TAGS)
        .analyze()
      const serious = violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({
          regra: v.id,
          alvos: v.nodes.map((n) => n.target.join(' ')),
        }))
      expect(serious).toEqual([])
    })
  }
})
