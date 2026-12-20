/**
 * Celular (história 04, CA-146 a CA-150; D-30), além do que bonus.spec.ts já
 * cobre: faixa de dias rolável com o dia escolhido à vista, alvos de toque de
 * 44px, diálogo e modal sem rolagem horizontal nas larguras do critério, e o
 * corte de 760px entre celular e desktop.
 */
import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  MENU_BUTTON,
  expectNoHorizontalScroll,
  openBusiestDay,
  openMenuWithEnabled,
} from './helpers'

const TOUCH = 44

async function expectTouchTarget(locator: Locator, what: string) {
  const box = await locator.boundingBox()
  expect(box, what).not.toBeNull()
  expect(box!.width, `${what}: largura`).toBeGreaterThanOrEqual(TOUCH)
  expect(box!.height, `${what}: altura`).toBeGreaterThanOrEqual(TOUCH)
}

/** O diálogo cabe inteiro na janela, com 8px de folga em cada lado (D-30). */
async function expectInsideWindow(
  dialog: Locator,
  width: number,
  height: number,
) {
  const box = await dialog.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(8)
  expect(box!.y).toBeGreaterThanOrEqual(8)
  expect(box!.x + box!.width).toBeLessThanOrEqual(width - 8)
  expect(box!.y + box!.height).toBeLessThanOrEqual(height - 8)
}

function dayStrip(page: Page) {
  return page.getByRole('group', { name: 'Dias da semana' })
}

/** O elemento está inteiro dentro da área visível da faixa. */
async function expectVisibleInStrip(page: Page, day: Locator) {
  const strip = await dayStrip(page).boundingBox()
  const box = await day.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(strip!.x - 1)
  expect(box!.x + box!.width).toBeLessThanOrEqual(strip!.x + strip!.width + 1)
}

test.describe('faixa de dias no celular (CA-147)', () => {
  test.use({ viewport: { width: 375, height: 667 } })

  test('rola dentro dela mesma e alcança os 7 dias', async ({ page }) => {
    await page.goto('/?semana=2026-12-14&dia=2026-12-14')
    const strip = dayStrip(page)
    await expect(strip.getByRole('button')).toHaveCount(7)
    const overflow = await strip.evaluate(
      (el) => el.scrollWidth - el.clientWidth,
    )
    expect(overflow).toBeGreaterThan(0)
    await expectNoHorizontalScroll(page)
    const sunday = strip.getByRole('button').last()
    await sunday.scrollIntoViewIfNeeded()
    await sunday.click()
    await expect(sunday).toHaveAttribute('aria-pressed', 'true')
    await expectNoHorizontalScroll(page)
  })

  test('o domingo da URL e o dia da nova semana ficam à vista', async ({
    page,
  }) => {
    await page.goto('/?semana=2026-12-14&dia=2026-12-20')
    const selected = dayStrip(page).locator('[aria-pressed="true"]')
    await expect(selected).toHaveAccessibleName(/^Dom\b.*\b20 de dezembro/)
    await expect
      .poll(async () => {
        const strip = await dayStrip(page).boundingBox()
        const box = await selected.boundingBox()
        return box!.x + box!.width <= strip!.x + strip!.width + 1
      })
      .toBe(true)
    await expectVisibleInStrip(page, selected)

    await page.getByRole('button', { name: 'Próxima semana' }).click()
    await expect(selected).toHaveAccessibleName(/^Seg\b.*\b21 de dezembro/)
    await expect
      .poll(async () => {
        const strip = await dayStrip(page).boundingBox()
        const box = await selected.boundingBox()
        return box!.x >= strip!.x - 1
      })
      .toBe(true)
    await expectVisibleInStrip(page, selected)
  })
})

test.describe('alvos de toque (CA-148)', () => {
  test.use({ viewport: { width: 375, height: 667 } })

  test('controles da tela, do menu, do diálogo e do modal têm 44×44 px', async ({
    page,
  }) => {
    await openBusiestDay(page)
    for (const name of ['Semana anterior', 'Hoje', 'Próxima semana']) {
      await expectTouchTarget(
        page.getByRole('button', { name, exact: true }),
        name,
      )
    }
    const days = dayStrip(page).getByRole('button')
    for (let i = 0; i < 7; i += 1) {
      await expectTouchTarget(days.nth(i), `dia ${i + 1}`)
    }
    for (const label of ['Profissional', 'Status', 'Buscar paciente']) {
      await expectTouchTarget(page.getByLabel(label), label)
    }
    const menuButtons = page.getByRole('button', { name: MENU_BUTTON })
    const total = await menuButtons.count()
    for (let i = 0; i < total; i += 1) {
      await expectTouchTarget(menuButtons.nth(i), `⋯ ${i + 1}`)
    }

    await openMenuWithEnabled(page, /^Cancelar/)
    const items = page.getByRole('menuitem')
    for (let i = 0; i < (await items.count()); i += 1) {
      await expectTouchTarget(items.nth(i), `item ${i + 1}`)
    }
    await page.getByRole('menuitem', { name: /^Cancelar/ }).click()
    for (const name of ['Manter consulta', 'Cancelar consulta']) {
      await expectTouchTarget(page.getByRole('button', { name }), name)
    }
    await page.getByRole('button', { name: 'Manter consulta' }).click()

    await openMenuWithEnabled(page, /^Remarcar/)
    await page.getByRole('menuitem', { name: /^Remarcar/ }).click()
    for (const label of ['Nova data', 'Horário']) {
      await expectTouchTarget(page.getByLabel(label), label)
    }
    for (const name of ['Voltar', 'Salvar nova data']) {
      await expectTouchTarget(page.getByRole('button', { name }), name)
    }
    await page.getByRole('button', { name: 'Voltar' }).click()

    // "Limpar filtros" aparece no vazio por filtro.
    await page.getByLabel('Buscar paciente').fill('zzzz')
    await expectTouchTarget(
      page.getByRole('button', { name: 'Limpar filtros' }),
      'Limpar filtros',
    )
  })
})

for (const [width, height] of [
  [320, 568],
  [375, 667],
  [639, 800],
  [759, 800],
] as const) {
  test(`${width}px: sem rolagem horizontal com filtros, diálogo e modal (CA-146)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    await openBusiestDay(page)
    await page.getByLabel('Status').selectOption('all')
    await page.getByLabel('Buscar paciente').fill('a')
    await expectNoHorizontalScroll(page)
    await page.getByLabel('Buscar paciente').fill('')

    await openMenuWithEnabled(page, /^Cancelar/)
    await page.getByRole('menuitem', { name: /^Cancelar/ }).click()
    const cancelDialog = page.getByRole('dialog', {
      name: 'Cancelar a consulta?',
    })
    await expect(cancelDialog).toBeVisible()
    await expectNoHorizontalScroll(page)
    await expectInsideWindow(cancelDialog, width, height)
    await page.keyboard.press('Escape')

    await openMenuWithEnabled(page, /^Remarcar/)
    await page.getByRole('menuitem', { name: /^Remarcar/ }).click()
    const modal = page.getByRole('dialog', { name: 'Remarcar consulta' })
    await expect(modal).toBeVisible()
    await expectNoHorizontalScroll(page)
    await expectInsideWindow(modal, width, height)
  })
}

test('320×568: o modal de remarcar cabe e rola por dentro (CA-149)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openBusiestDay(page)
  await openMenuWithEnabled(page, /^Remarcar/)
  await page.getByRole('menuitem', { name: /^Remarcar/ }).click()
  const modal = page.getByRole('dialog', { name: 'Remarcar consulta' })
  const box = await modal.boundingBox()
  expect(box!.y).toBeGreaterThanOrEqual(8)
  expect(box!.y + box!.height).toBeLessThanOrEqual(568 - 8)
  const save = page.getByRole('button', { name: 'Salvar nova data' })
  await save.scrollIntoViewIfNeeded()
  await expect(save).toBeInViewport()
  await expectNoHorizontalScroll(page)
})

test.describe('corte de 760 px (CA-150)', () => {
  test('760 px: barra lateral visível e os 7 dias sem rolagem', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 760, height: 800 })
    await page.goto('/')
    await expect(
      page.getByRole('navigation', { name: 'Principal' }),
    ).toBeVisible()
    const strip = dayStrip(page)
    await expect(strip.getByRole('button')).toHaveCount(7)
    expect(
      await strip.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(0)
    await expectNoHorizontalScroll(page)
  })

  test('759 px: sem barra lateral e com a faixa em modo rolável', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 759, height: 800 })
    await page.goto('/')
    await expect(dayStrip(page).getByRole('button')).toHaveCount(7)
    await expect(
      page.getByRole('navigation', { name: 'Principal' }),
    ).toBeHidden()
    // Layout de celular: a faixa é um contêiner rolável (com 759 px os 7
    // dias ainda cabem, então não precisa haver rolagem de fato).
    expect(
      await dayStrip(page).evaluate((el) => getComputedStyle(el).overflowX),
    ).toBe('auto')
  })
})
