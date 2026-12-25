/**
 * Extras (história 05): atalho "Remarcar" no aviso de "Não compareceu"
 * (CA-151 a CA-162; D-31 a D-33) e "Desfazer" depois de Cancelar (CA-163 a
 * CA-175; D-34 a D-36). Relógio fixo em ./fixtures; a semana de
 * 07/12/2026 já passou, então "Não compareceu" está habilitado nela.
 */
import { expect, test } from './fixtures'
import {
  MENU_BUTTON,
  cancelInBusiestDay,
  expectNoHorizontalScroll,
  markNoShowInPastWeek,
  openBusiestDay,
  openMenuWithEnabled,
  openNoShowMenuInPastWeek,
  patientOf,
  selectNextOption,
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
  // O horário sugerido (o mesmo de antes, no dia sugerido) já está ocupado
  // pelo mesmo profissional no seed. A semana de destino não está no cache,
  // então quem recusa é a API: o modal já fechou (D-60), a consulta volta e o
  // alerta oferece "Revisar", que reabre o modal com a mensagem de conflito e
  // o foco em "Horário" (D-60, itens 5 e 6). Com o relógio fixo e o seed
  // determinístico, o caminho é sempre o mesmo: 08:00 e 08:30 dão conflito,
  // ↓ passa para o próximo horário da lista, e 09:00 salva.
  const time = dialog.getByLabel('Horário')
  const save = dialog.getByRole('button', { name: 'Salvar nova data' })
  const conflict = dialog.getByText(
    /já tem uma consulta das .+ neste dia\. Escolha outro horário\./,
  )
  const alert = page.getByRole('alert').filter({ hasText: patient })
  const review = page.getByRole('button', {
    name: `Revisar remarcação de ${patient}`,
  })
  await expect(time).toHaveValue('08:00')
  for (const next of ['08:30', '09:00']) {
    await save.focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toHaveCount(0)
    await expect(alert).toHaveText(
      `A consulta de ${patient} não foi remarcada. Revise a data e o horário.`,
    )
    // O "Revisar" fica entre a busca e o card, como o atalho.
    await search.focus()
    await page.keyboard.press('Tab')
    await expect(review).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(conflict).toBeVisible()
    await expect(time).toBeFocused()
    await selectNextOption(page, time)
    await expect(time).toHaveValue(next)
    await expect(conflict).toHaveCount(0)
  }
  await save.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(status).toContainText(
    new RegExp(`Consulta de ${patient} remarcada para .+, 09:00\\.`),
  )
  await expect(alert).toHaveCount(0)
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

test.describe('Desfazer depois de cancelar (seção 2)', () => {
  test('só com teclado: ⋯ → Cancelar → diálogo → Tab até "Desfazer" → Enter → volta ao status', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await openBusiestDay(page)
    const button = await openMenuWithEnabled(page, /^Cancelar/)
    const patient = await patientOf(button)
    const before = await button
      .locator('xpath=ancestor::li[1]')
      .getByText(/^(Aguardando confirmação|Confirmada|Não compareceu)$/)
      .innerText()
    // A partir daqui, nenhum passo usa o mouse.
    await page.keyboard.press('Escape')
    await expect(button).toBeFocused()
    await page.keyboard.press('Enter')
    const cancel = page.getByRole('menu').getByRole('menuitem', {
      name: /^Cancelar/,
    })
    for (let i = 0; i < 5; i += 1) {
      if (await cancel.evaluate((el) => el === document.activeElement)) break
      await page.keyboard.press('ArrowDown')
    }
    await expect(cancel).toBeFocused()
    await page.keyboard.press('Enter')

    const dialog = page.getByRole('dialog', { name: 'Cancelar a consulta?' })
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(
      dialog.getByRole('button', { name: 'Cancelar consulta' }),
    ).toBeFocused()
    await page.keyboard.press('Enter')

    const status = page.getByRole('status')
    await expect(status).toContainText(`Consulta de ${patient} cancelada.`)
    await expect(button).toBeFocused()
    const undo = page.getByRole('button', {
      name: `Desfazer cancelamento de ${patient}`,
    })
    await expect(undo).toBeVisible()
    await expect(undo).not.toBeFocused()

    await page.getByRole('searchbox').focus()
    await page.keyboard.press('Tab')
    await expect(undo).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(status).toContainText(
      `Cancelamento desfeito. A consulta de ${patient} voltou para `,
    )
    await expect(undo).toHaveCount(0)
    await expect(button).toBeFocused()
    await expect(
      button
        .locator('xpath=ancestor::li[1]')
        .getByText(before, { exact: true }),
    ).toBeVisible()
  })

  test('com um diálogo aberto o botão "Desfazer" fica inerte (CA-169)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const { undo } = await cancelInBusiestDay(page)
    const other = await openMenuWithEnabled(page, /^Cancelar/)
    expect(await patientOf(other)).not.toBe('')
    await page.getByRole('menuitem', { name: /^Cancelar/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Cancelar a consulta?' })
    await expect(dialog).toBeVisible()
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('Tab')
      await expect(undo).not.toBeFocused()
      expect(
        await dialog.evaluate((el) => el.contains(document.activeElement)),
      ).toBe(true)
    }
    await dialog.getByRole('button', { name: 'Manter consulta' }).click()
    await expect(undo).toBeVisible()
  })

  test('o botão tem anel de foco visível (CA-164)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const { undo } = await cancelInBusiestDay(page)
    await page.getByRole('searchbox').focus()
    await page.keyboard.press('Tab')
    await expect(undo).toBeFocused()
    const outline = await undo.evaluate((el) => {
      const style = getComputedStyle(el)
      return {
        width: parseFloat(style.outlineWidth),
        style: style.outlineStyle,
      }
    })
    expect(outline.style).not.toBe('none')
    expect(outline.width).toBeGreaterThan(0)
  })

  test('o último item da lista continua alcançável depois do aviso com botão', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await cancelInBusiestDay(page)
    const last = page.getByRole('button', { name: MENU_BUTTON }).last()
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeVisible()
  })

  for (const width of [320, 375]) {
    test(`celular ${width} px: sem rolagem horizontal e botão com 44×44 px, no aviso, no "Desfazendo…" e no alerta (CA-175)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 667 })
      await page.addInitScript(() => {
        const original = Math.random
        Object.assign(window, { __rand: undefined as number | undefined })
        Math.random = () =>
          (window as unknown as { __rand?: number }).__rand ?? original()
      })
      const setRand = (value: number | undefined) =>
        page.evaluate((v) => {
          ;(window as unknown as { __rand?: number }).__rand = v
        }, value)

      async function expectFits(name: RegExp) {
        await expectNoHorizontalScroll(page)
        const target = page.getByRole('button', { name })
        await expect(target).toBeInViewport({ ratio: 1 })
        const box = await target.boundingBox()
        expect(box!.width).toBeGreaterThanOrEqual(44)
        expect(box!.height).toBeGreaterThanOrEqual(44)
        expect(box!.x + box!.width).toBeLessThanOrEqual(width)
        // O alerta fica dentro do <main>: o anunciador de rota do Next também
        // é role="alert". Na fase do alerta, o status está vazio.
        const alertRegion = page.getByRole('main').getByRole('alert')
        const regions = [page.getByRole('status')]
        if ((await alertRegion.count()) > 0) regions.push(alertRegion)
        for (const region of regions) {
          const overflow = await region.evaluate(
            (el) => el.scrollWidth - el.clientWidth,
          )
          expect(overflow).toBeLessThanOrEqual(0)
        }
      }

      await openBusiestDay(page, '/?falhas=1')
      await setRand(0.9) // cancelar passa
      const button = await openMenuWithEnabled(page, /^Cancelar/)
      const patient = await patientOf(button)
      await page.getByRole('menuitem', { name: /^Cancelar/ }).click()
      await page
        .getByRole('dialog', { name: 'Cancelar a consulta?' })
        .getByRole('button', { name: 'Cancelar consulta' })
        .click()
      await expect(page.getByRole('status')).toContainText(
        `Consulta de ${patient} cancelada.`,
      )
      await expectFits(new RegExp(`^Desfazer cancelamento de ${patient}$`))

      // Falha simulada: o alerta mantém o botão.
      await setRand(0)
      await page
        .getByRole('button', { name: `Desfazer cancelamento de ${patient}` })
        .click()
      // Dentro do <main>: o anunciador de rota do Next também é role="alert".
      await expect(page.getByRole('main').getByRole('alert')).toContainText(
        'Não foi possível desfazer o cancelamento.',
      )
      const alertBox = page.getByRole('main').getByRole('alert')
      await expect(alertBox).toHaveText(
        'Não foi possível desfazer o cancelamento. A consulta continua Cancelada.',
      )
      await expect(alertBox).toBeInViewport({ ratio: 1 })
      await expectFits(new RegExp(`^Desfazer cancelamento de ${patient}$`))

      // Tentar de novo com sucesso, olhando o "Desfazendo…" (latência da API).
      await setRand(0.9)
      await page
        .getByRole('button', { name: `Desfazer cancelamento de ${patient}` })
        .click()
      await expectFits(new RegExp(`^Desfazendo cancelamento de ${patient}$`))
      await expect(page.getByRole('status')).toContainText(
        'Cancelamento desfeito.',
      )
    })
  }
})
