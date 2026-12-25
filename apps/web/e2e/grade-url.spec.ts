/**
 * Grade de horários na URL, no navegador (história 07, CA-302; D-68):
 * recarregar, link direto e valor inválido, como o CA-228 da visão do mês em
 * visao-mes.spec.ts. Relógio fixo em ./fixtures (segunda 14/12/2026).
 */
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { blockButtons, gridSnapshot, openWeekGrid } from './grade-helpers'

const search = (page: Page) => new URL(page.url()).search.replace(/^\?/, '')
const historyLength = (page: Page) => page.evaluate(() => history.length)
const viewButton = (page: Page, name: 'Semana' | 'Horários') =>
  page
    .getByRole('group', { name: 'Visão da agenda' })
    .getByRole('button', { name, exact: true })
const title = (page: Page) =>
  page.getByRole('heading', { level: 2, name: 'Horários · 14 dez – 20 dez' })

async function gridReady(page: Page) {
  await expect(title(page)).toBeVisible()
  await expect(blockButtons(page).first()).toBeVisible()
  await expect(
    page.getByRole('region', { name: /^Horários · / }),
  ).not.toHaveAttribute('aria-busy', 'true')
}

test('recarregar a página mostra a mesma grade (CA-302)', async ({ page }) => {
  await openWeekGrid(page)
  await gridReady(page)
  const before = await gridSnapshot(page)
  expect(before.blocks.length).toBeGreaterThan(0)

  await page.reload()
  await gridReady(page)

  await expect.poll(() => gridSnapshot(page)).toEqual(before)
  await expect(viewButton(page, 'Horários')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('link direto ?visao=horarios completa a URL sem entrada nova (CA-302)', async ({
  page,
}) => {
  await page.goto('/?falhas=0')
  const before = await historyLength(page)

  await page.goto('/?visao=horarios')
  await gridReady(page)

  await expect
    .poll(() => search(page))
    .toBe('semana=2026-12-14&dia=2026-12-14&visao=horarios')
  // Só o `goto` entrou no histórico; a correção substituiu.
  expect(await historyLength(page)).toBe(before + 1)
})

for (const value of ['Horarios', 'horários', 'abc']) {
  test(`visao=${value} cai para a semana sem entrada nova (CA-302)`, async ({
    page,
  }) => {
    await page.goto('/?falhas=0')
    const before = await historyLength(page)

    await page.goto(`/?semana=2026-12-14&dia=2026-12-18&visao=${value}`)

    await expect
      .poll(() => search(page))
      .toBe('semana=2026-12-14&dia=2026-12-18')
    await expect(viewButton(page, 'Semana')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(
      page.getByRole('group', { name: 'Dias da semana' }),
    ).toBeVisible()
    expect(await historyLength(page)).toBe(before + 1)
  })
}
