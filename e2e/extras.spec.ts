/**
 * Extras (história 05): atalho "Remarcar" no aviso de "Não compareceu"
 * (CA-151 a CA-162; D-31 a D-33). Relógio fixo em ./fixtures; a semana de
 * 07/12/2026 já passou, então "Não compareceu" está habilitado nela.
 */
import { expect, test } from './fixtures'
import {
  expectNoHorizontalScroll,
  markNoShowInPastWeek,
  openNoShowMenuInPastWeek,
} from './helpers'

test('só com teclado: ⋯ → Não compareceu → Tab até "Remarcar" → modal → salvar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const { button, patient } = await openNoShowMenuInPastWeek(page)
  // A partir daqui, nenhum passo usa o mouse: fecha o menu e recomeça pelo ⋯.
  await page.keyboard.press('Escape')
  await expect(button).toBeFocused()
  await page.keyboard.press('Enter')
  const item = page
    .getByRole('menu')
    .getByRole('menuitem', { name: /^Não compareceu/ })
  for (let i = 0; i < 5; i += 1) {
    if (await item.evaluate((el) => el === document.activeElement)) break
    await page.keyboard.press('ArrowDown')
  }
  await expect(item).toBeFocused()
  await page.keyboard.press('Enter')

  const status = page.getByRole('status')
  await expect(status).toContainText(
    `Consulta de ${patient} marcada como não compareceu.`,
  )
  await expect(button).toBeFocused()
  const shortcut = page.getByRole('button', {
    name: `Remarcar consulta de ${patient}`,
  })
  await expect(shortcut).toBeVisible()
  await expect(shortcut).not.toBeFocused()

  // Shift+Tab até a busca e Tab até o atalho (fica entre a busca e o card).
  const search = page.getByRole('searchbox')
  await search.focus()
  await page.keyboard.press('Tab')
  await expect(shortcut).toBeFocused()

  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Remarcar consulta' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Nova data')).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(shortcut).toBeFocused()

  await page.keyboard.press('Space')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Salvar nova data' }).focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(status).toContainText(`Consulta de ${patient} remarcada para `)
  await expect(shortcut).toHaveCount(0)
})

for (const width of [320, 375]) {
  test(`celular ${width} px: aviso sem rolagem horizontal e botão "Remarcar" com 44×44 px (CA-162)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 667 })
    const { shortcut } = await markNoShowInPastWeek(page)
    await expectNoHorizontalScroll(page)

    const status = page.getByRole('status')
    const overflow = await status.evaluate(
      (el) => el.scrollWidth - el.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
    const statusBox = await status.boundingBox()
    expect(statusBox!.x).toBeGreaterThanOrEqual(0)
    expect(statusBox!.x + statusBox!.width).toBeLessThanOrEqual(width)

    // Texto do aviso inteiro (sem corte): cada linha de texto cabe na janela.
    const text = await status.evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getClientRects().length
        ? Array.from(range.getClientRects()).map((r) => [r.left, r.right])
        : []
    })
    expect(text.length).toBeGreaterThan(0)
    for (const [left, right] of text) {
      expect(left).toBeGreaterThanOrEqual(0)
      expect(right).toBeLessThanOrEqual(width)
    }
    await expect(shortcut).toBeInViewport({ ratio: 1 })

    const box = await shortcut.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.width).toBeGreaterThanOrEqual(44)
    expect(box!.height).toBeGreaterThanOrEqual(44)
    expect(box!.x + box!.width).toBeLessThanOrEqual(width)
  })
}
