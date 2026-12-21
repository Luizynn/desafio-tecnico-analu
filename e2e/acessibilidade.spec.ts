/**
 * Acessibilidade automática com axe (issue #28): nenhuma violação séria ou
 * crítica (WCAG 2.0/2.1/2.2 A e AA) nas telas principais, também em 375 px.
 * Relógio fixo em ./fixtures.
 */
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  MENU_BUTTON,
  cancelInBusiestDay,
  markNoShowInPastWeek,
  openBusiestDay,
  openMenuWithEnabled,
} from './helpers'

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** Falha com a lista legível (regra, alvo, ajuda) se houver violação séria/crítica. */
async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze()
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({
      regra: v.id,
      impacto: v.impact,
      alvos: v.nodes.map((n) => n.target.join(' ')),
    }))
  expect(serious).toEqual([])
}

async function openCancelDialog(page: Page) {
  await openMenuWithEnabled(page, /^Cancelar/)
  await page.getByRole('menuitem', { name: /^Cancelar/ }).click()
  await expect(
    page.getByRole('dialog', { name: 'Cancelar a consulta?' }),
  ).toBeVisible()
}

async function openRescheduleDialog(page: Page) {
  await openMenuWithEnabled(page, /^Remarcar/)
  await page.getByRole('menuitem', { name: /^Remarcar/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Remarcar consulta' })
  await expect(dialog).toBeVisible()
  return dialog
}

/** Deixa a data vazia e salva, para o modal mostrar o erro do campo. */
async function triggerRescheduleError(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Remarcar consulta' })
  await dialog.getByLabel('Nova data').fill('')
  await dialog.getByRole('button', { name: 'Salvar nova data' }).click()
  await expect(dialog.getByLabel('Nova data')).toHaveAttribute(
    'aria-invalid',
    'true',
  )
}

for (const [nome, width, height] of [
  ['desktop', 1280, 720],
  ['375 px', 375, 667],
] as const) {
  test.describe(nome, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height })
    })

    test('tela inicial sem violações sérias', async ({ page }) => {
      await openBusiestDay(page)
      await expectNoSeriousViolations(page)
    })

    test('menu aberto sem violações sérias', async ({ page }) => {
      await openBusiestDay(page)
      await page.getByRole('button', { name: MENU_BUTTON }).first().click()
      await expect(page.getByRole('menu')).toBeVisible()
      await expectNoSeriousViolations(page)
    })

    test('diálogo de cancelar sem violações sérias', async ({ page }) => {
      await openBusiestDay(page)
      await openCancelDialog(page)
      await expectNoSeriousViolations(page)
    })

    test('modal de remarcar sem violações sérias', async ({ page }) => {
      await openBusiestDay(page)
      await openRescheduleDialog(page)
      await expectNoSeriousViolations(page)
    })

    test('modal de remarcar com erro sem violações sérias', async ({
      page,
    }) => {
      await openBusiestDay(page)
      await openRescheduleDialog(page)
      await triggerRescheduleError(page)
      await expectNoSeriousViolations(page)
    })

    test('aviso com o botão Remarcar sem violações sérias', async ({
      page,
    }) => {
      await markNoShowInPastWeek(page)
      await expectNoSeriousViolations(page)
    })

    test('aviso de cancelada com o botão Desfazer sem violações sérias', async ({
      page,
    }) => {
      await cancelInBusiestDay(page)
      await expectNoSeriousViolations(page)
    })

    test('banner de falhas=1 sem violações sérias', async ({ page }) => {
      await page.goto('/?falhas=1')
      await expect(page.getByText(/Simulação de falhas/)).toBeVisible()
      await expect(
        page.getByRole('button', { name: MENU_BUTTON }).first(),
      ).toBeVisible()
      await expectNoSeriousViolations(page)
    })
  })
}
