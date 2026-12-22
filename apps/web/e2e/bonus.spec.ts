/**
 * Bônus da fase 5 no navegador (história 04): celular (CA-146, CA-148 a
 * CA-150), cancelar só com teclado passando pelo diálogo (CA-117 a CA-121) e
 * o foco preso no modal de remarcar (CA-122), inclusive pelos segmentos do
 * campo de data.
 * O foco preso e o resto da página inerte (CA-118) só se verificam aqui, com o
 * `<dialog>` de verdade.
 *
 * Contrato assumido: os mesmos nomes acessíveis da história 04 ("Cancelar a
 * consulta?", "Manter consulta", "Cancelar consulta", "Remarcar consulta",
 * "Nova data", "Horário", "Salvar nova data", "Voltar").
 */
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  MENU_BUTTON,
  expectNoHorizontalScroll,
  openBusiestDay,
  openMenuWithEnabled,
} from './helpers'

const MARGIN = 8

async function expectInsideWindow(page: Page, name: string | RegExp | 'menu') {
  const target =
    name === 'menu'
      ? page.getByRole('menu')
      : page.getByRole('dialog', { name })
  await expect(target).toBeVisible()
  const box = await target.boundingBox()
  const viewport = page.viewportSize()!
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(MARGIN)
  expect(box!.y).toBeGreaterThanOrEqual(MARGIN)
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width - MARGIN)
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height - MARGIN)
}

test.describe('celular', () => {
  test('375×667: a página não rola na horizontal e o diálogo de cancelar cabe na tela', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await openBusiestDay(page)
    await expectNoHorizontalScroll(page)

    await openMenuWithEnabled(page, /^Cancelar/)
    await expectNoHorizontalScroll(page)
    await page.getByRole('menuitem', { name: /^Cancelar/ }).click()

    await expectInsideWindow(page, 'Cancelar a consulta?')
    await expectNoHorizontalScroll(page)
    for (const name of ['Manter consulta', 'Cancelar consulta']) {
      const box = await page.getByRole('button', { name }).boundingBox()
      expect(box!.height).toBeGreaterThanOrEqual(44)
      expect(box!.y + box!.height).toBeLessThanOrEqual(667 - MARGIN)
    }
  })

  test('375×667: o modal de remarcar cabe na tela e a página não rola na horizontal', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await openBusiestDay(page)
    await openMenuWithEnabled(page, /^Remarcar/)
    await page.getByRole('menuitem', { name: /^Remarcar/ }).click()

    await expectInsideWindow(page, 'Remarcar consulta')
    await expectNoHorizontalScroll(page)
    for (const name of ['Salvar nova data', 'Voltar']) {
      await expect(page.getByRole('button', { name })).toBeVisible()
    }
    for (const label of ['Nova data', 'Horário']) {
      const box = await page.getByLabel(label).boundingBox()
      expect(box!.height).toBeGreaterThanOrEqual(44)
    }
  })

  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [759, 800],
  ] as const) {
    test(`${width}px: sem rolagem horizontal com o menu aberto`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await openBusiestDay(page)
      await expectNoHorizontalScroll(page)
      await page.getByRole('button', { name: MENU_BUTTON }).first().click()
      await expect(page.getByRole('menu')).toBeVisible()
      await expectNoHorizontalScroll(page)
    })
  }

  test('320×568: o menu da última consulta cabe na tela', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await openBusiestDay(page)
    const last = page.getByRole('button', { name: MENU_BUTTON }).last()
    await last.scrollIntoViewIfNeeded()
    await last.click()
    await expectInsideWindow(page, 'menu')
  })
})

test.describe('cancelar só com teclado', () => {
  test('Tab até o ⋯, menu, diálogo (foco preso, Esc) e confirmar', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await openBusiestDay(page)
    const dialog = page.getByRole('dialog', { name: 'Cancelar a consulta?' })
    const keep = dialog.getByRole('button', { name: 'Manter consulta' })
    const confirm = dialog.getByRole('button', { name: 'Cancelar consulta' })

    /** Só com Tab chega a um ⋯ cujo "Cancelar" está habilitado e o abre com Enter. */
    async function openCancelDialogByKeyboard(): Promise<string> {
      await page.locator('body').click({ position: { x: 1, y: 1 } })
      await page.keyboard.press('Tab')
      for (let guard = 0; guard < 200; guard += 1) {
        const label = await page.evaluate(
          () => document.activeElement?.getAttribute('aria-label') ?? '',
        )
        if (MENU_BUTTON.test(label)) {
          await page.keyboard.press('Enter')
          const menu = page.getByRole('menu')
          await expect(menu).toBeVisible()
          const cancel = menu.getByRole('menuitem', { name: /^Cancelar/ })
          if ((await cancel.getAttribute('aria-disabled')) !== 'true') {
            for (let i = 0; i < 5; i += 1) {
              const onCancel = await page.evaluate(
                () =>
                  document.activeElement?.textContent?.startsWith('Cancelar') ??
                  false,
              )
              if (onCancel) break
              await page.keyboard.press('ArrowDown')
            }
            await expect(cancel).toBeFocused()
            await page.keyboard.press('Enter')
            await expect(dialog).toBeVisible()
            return label
          }
          await page.keyboard.press('Escape')
          await expect(menu).toHaveCount(0)
        }
        await page.keyboard.press('Tab')
      }
      throw new Error(
        'Nenhum ⋯ com "Cancelar" habilitado foi alcançado com Tab',
      )
    }

    const label = await openCancelDialogByKeyboard()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(keep).toBeFocused()

    // Foco preso (CA-118): Tab e Shift+Tab dão a volta dentro do diálogo.
    await page.keyboard.press('Tab')
    await expect(confirm).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(keep).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(confirm).toBeFocused()

    // Esc fecha sem cancelar e devolve o foco ao ⋯ (CA-119).
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.locator(':focus')).toHaveAttribute('aria-label', label)
    await expect(page.getByRole('status')).toBeEmpty()

    // Repete e confirma com Enter em "Cancelar consulta" (CA-121).
    const again = await openCancelDialogByKeyboard()
    await page.keyboard.press('Tab')
    await expect(confirm).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('status')).toContainText(/cancelada\.$/)
    await expect(page.locator(':focus')).toHaveAttribute('aria-label', again)
  })

  test('o resto da página fica inerte com o diálogo aberto (CA-118)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await openBusiestDay(page)
    await openMenuWithEnabled(page, /^Cancelar/)
    await page.getByRole('menuitem', { name: /^Cancelar/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Cancelar a consulta?' })
    await expect(dialog).toBeVisible()
    await expect(
      dialog.getByRole('button', { name: 'Manter consulta' }),
    ).toBeFocused()
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab')
      expect(
        await page.evaluate(() => !!document.activeElement?.closest('dialog')),
      ).toBe(true)
    }
  })
})

test.describe('remarcar só com teclado', () => {
  /** Abre o modal de remarcar (com clique) e espera o foco inicial. */
  async function openRescheduleDialog(page: Page) {
    await page.setViewportSize({ width: 1280, height: 720 })
    await openBusiestDay(page)
    await openMenuWithEnabled(page, /^Remarcar/)
    await page.getByRole('menuitem', { name: /^Remarcar/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Remarcar consulta' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByLabel('Nova data')).toBeFocused()
    return dialog
  }

  /**
   * Aperta Tab até `target` ficar com o foco. O campo de data do Chrome tem
   * um passo de Tab por segmento (dia, mês, ano), então o número de Tabs
   * varia de navegador para navegador.
   */
  async function tabUntilFocused(
    page: Page,
    target: ReturnType<Page['getByRole']>,
  ) {
    for (let guard = 0; guard < 10; guard += 1) {
      if (await target.evaluate((el) => el === document.activeElement)) return
      await page.keyboard.press('Tab')
    }
    await expect(target).toBeFocused()
  }

  test('Shift+Tab volta pelos segmentos do campo de data sem pular para Salvar', async ({
    page,
  }) => {
    const dialog = await openRescheduleDialog(page)
    const date = dialog.getByLabel('Nova data')
    const time = dialog.getByRole('combobox', { name: 'Horário' })

    await tabUntilFocused(page, time)
    await page.keyboard.press('Shift+Tab')
    await expect(date).toBeFocused()
    // Ainda há segmentos antes (dia/mês): o foco continua no campo de data.
    await page.keyboard.press('Shift+Tab')
    await expect(date).toBeFocused()
    await expect(
      dialog.getByRole('button', { name: 'Salvar nova data' }),
    ).not.toBeFocused()
  })

  test('foco preso: Tab e Shift+Tab dão a volta e não saem do modal (CA-122)', async ({
    page,
  }) => {
    const dialog = await openRescheduleDialog(page)
    const date = dialog.getByLabel('Nova data')
    const back = dialog.getByRole('button', { name: 'Voltar' })
    const save = dialog.getByRole('button', { name: 'Salvar nova data' })

    // Para a frente: data (segmentos), horário, Voltar, Salvar e volta à data.
    await tabUntilFocused(page, save)
    await page.keyboard.press('Tab')
    await expect(date).toBeFocused()

    // Para trás: do começo da data volta para Salvar, depois Voltar.
    await page.keyboard.press('Shift+Tab')
    await expect(save).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(back).toBeFocused()

    // Nenhum Tab ou Shift+Tab leva o foco para fora do modal.
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let i = 0; i < 12; i += 1) {
        await page.keyboard.press(key)
        expect(
          await page.evaluate(
            () => !!document.activeElement?.closest('dialog[open]'),
          ),
        ).toBe(true)
      }
    }
  })
})
