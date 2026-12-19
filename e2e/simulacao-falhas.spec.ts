/**
 * Simulação de falha na página (história 04, CA-143 a CA-145; D-29): o aviso
 * no topo, o parâmetro `falhas=1` mantido ao navegar e ao recarregar, e o link
 * "Desligar simulação". A taxa de 0,2 é testada na unidade (api.test.ts),
 * sem depender de sorte.
 */
import { expect, test } from './fixtures'

const BANNER =
  'Simulação de falhas ligada: cerca de 1 em cada 5 alterações falha de propósito.'

test('sem o parâmetro não há aviso (CA-143)', async ({ page }) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Agenda da semana' }),
  ).toBeVisible()
  await expect(page.getByText(/Simulação de falhas/)).toHaveCount(0)
})

for (const value of ['0', 'abc']) {
  test(`falhas=${value} deixa desligado e sem aviso (CA-145)`, async ({
    page,
  }) => {
    await page.goto(`/?falhas=${value}`)
    await expect(
      page.getByRole('heading', { name: 'Agenda da semana' }),
    ).toBeVisible()
    await expect(page.getByText(/Simulação de falhas/)).toHaveCount(0)
  })
}

test('falhas=1: aviso, parâmetro mantido ao navegar e recarregar, e link para desligar (CA-144)', async ({
  page,
}) => {
  await page.goto('/?falhas=1')
  await expect(page.getByText(BANNER)).toBeVisible()

  await page.getByRole('button', { name: 'Próxima semana' }).click()
  await expect(page).toHaveURL(/falhas=1/)
  await page
    .getByRole('group', { name: 'Dias da semana' })
    .getByRole('button')
    .nth(2)
    .click()
  await expect(page).toHaveURL(/falhas=1/)
  await page.getByLabel('Status').selectOption('confirmed')
  await expect(page).toHaveURL(/status=confirmed/)
  await expect(page).toHaveURL(/falhas=1/)

  await page.reload()
  await expect(page.getByText(BANNER)).toBeVisible()
  const before = new URL(page.url()).searchParams

  await page.getByRole('link', { name: 'Desligar simulação' }).click()
  await expect(page).not.toHaveURL(/falhas=/)
  await expect(page.getByText(/Simulação de falhas/)).toHaveCount(0)
  const after = new URL(page.url()).searchParams
  for (const name of ['semana', 'dia', 'status']) {
    expect(after.get(name)).toBe(before.get(name))
  }
})
