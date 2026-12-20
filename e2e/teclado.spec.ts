/**
 * Fluxo completo só com teclado (issue #27), do carregamento da página até
 * confirmar ou cancelar uma consulta. Nenhum passo usa mouse: nem click, nem
 * hover, nem tap; até o dia da semana é escolhido com Tab + Enter.
 * Relógio fixo em ./fixtures.
 */
import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { MENU_BUTTON, dayNames } from './helpers'

const MAX_TABS = 200

/** Atributo `aria-label` do elemento com foco ('' se não houver). */
function focusedLabel(page: Page) {
  return page.evaluate(
    () => document.activeElement?.getAttribute('aria-label') ?? '',
  )
}

/** Aperta Tab até o foco chegar num elemento cujo rótulo passa em `accept`. */
async function tabUntil(page: Page, accept: (label: string) => boolean) {
  for (let i = 0; i < MAX_TABS; i += 1) {
    await page.keyboard.press('Tab')
    const label = await focusedLabel(page)
    if (accept(label)) return label
  }
  throw new Error('O foco não chegou ao elemento esperado só com Tab')
}

/** Aperta Tab até o foco chegar em `target`. */
async function tabUntilFocused(page: Page, target: Locator) {
  for (let i = 0; i < MAX_TABS; i += 1) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((el) => el === document.activeElement)) return
  }
  throw new Error('O foco não chegou ao elemento esperado só com Tab')
}

/** Carrega a página e escolhe, só com Tab + Enter, o dia com mais consultas. */
async function loadAndPickBusiestDay(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  const days = page.getByRole('group', { name: 'Dias da semana' })
  await expect(days.getByRole('button')).toHaveCount(7)
  await expect(days.getByRole('button', { name: /carregando/ })).toHaveCount(0)
  const names = await dayNames(days)
  let best = { index: -1, count: 0 }
  names.forEach((name, index) => {
    const count = Number(/, (\d+) consultas?/.exec(name)?.[1] ?? 0)
    if (count > best.count) best = { index, count }
  })
  expect(best.count).toBeGreaterThan(0)

  // Vai com Tab até o dia desejado: a faixa tem um Tab por dia.
  const busiest = days.getByRole('button').nth(best.index)
  await tabUntilFocused(page, busiest)
  await page.keyboard.press('Enter')
  await expect(busiest).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByRole('button', { name: MENU_BUTTON }).first(),
  ).toBeVisible()
}

/**
 * Com Tab, procura um ⋯ cujo menu tenha o item `action` habilitado e o deixa
 * aberto (Enter). Devolve o rótulo do ⋯.
 */
async function openMenuWithActionByKeyboard(page: Page, action: RegExp) {
  for (let i = 0; i < MAX_TABS; i += 1) {
    const label = await tabUntil(page, (l) => MENU_BUTTON.test(l))
    await page.keyboard.press('Enter')
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    const item = menu.getByRole('menuitem', { name: action })
    if ((await item.getAttribute('aria-disabled')) !== 'true') return label
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(page.locator(':focus')).toHaveAttribute('aria-label', label)
  }
  throw new Error(`Nenhum ⋯ com "${action}" habilitado`)
}

test('do primeiro Tab até confirmar uma consulta, sem mouse', async ({
  page,
}) => {
  await loadAndPickBusiestDay(page)
  const label = await openMenuWithActionByKeyboard(page, /^Confirmar/)

  const menu = page.getByRole('menu')
  const confirm = menu.getByRole('menuitem', { name: /^Confirmar/ })
  await expect(confirm).toBeFocused()
  const row = page.getByRole('button', { name: label, exact: true })
  await expect(row).toHaveAttribute('aria-expanded', 'true')

  await page.keyboard.press('Enter')
  await expect(menu).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText(/confirmada\.$/)
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', label)
  // O status mudou na linha: Confirmar deixa de estar habilitado nesse menu.
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('menu').getByRole('menuitem', { name: /^Confirmar/ }),
  ).toHaveAttribute('aria-disabled', 'true')
})

test('do primeiro Tab até cancelar uma consulta passando pelo diálogo, sem mouse', async ({
  page,
}) => {
  await loadAndPickBusiestDay(page)
  const label = await openMenuWithActionByKeyboard(page, /^Cancelar/)

  const menu = page.getByRole('menu')
  const cancelItem = menu.getByRole('menuitem', { name: /^Cancelar/ })
  for (let i = 0; i < 5; i += 1) {
    const onCancel = await page.evaluate(
      () =>
        document.activeElement?.textContent?.startsWith('Cancelar') ?? false,
    )
    if (onCancel) break
    await page.keyboard.press('ArrowDown')
  }
  await expect(cancelItem).toBeFocused()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Cancelar a consulta?' })
  await expect(dialog).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Manter consulta' }),
  ).toBeFocused()

  await page.keyboard.press('Tab')
  await expect(
    dialog.getByRole('button', { name: 'Cancelar consulta' }),
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText(/cancelada\.$/)
  await expect(page.locator(':focus')).toHaveAttribute('aria-label', label)
})
