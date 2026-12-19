/**
 * Página inicial = tela da agenda (issue #14; D-14; história 02, CA-40 e CA-74).
 *
 * Não depende da data real: a semana é lida da própria URL depois de navegar,
 * e a comparação usa regex.
 */
import { expect, test } from '@playwright/test'

test('página inicial mostra a agenda da semana', async ({ page }) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Agenda da semana' }),
  ).toBeVisible()
})

test('"Próxima semana" grava a semana na URL e recarregar mantém', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Próxima semana' }).click()
  await expect(page).toHaveURL(/[?&]semana=\d{4}-\d{2}-\d{2}/)

  const week = new URL(page.url()).searchParams.get('semana')
  const day = new URL(page.url()).searchParams.get('dia')
  const range = await page
    .getByText(/^\d{1,2} \p{L}{3} – \d{1,2} \p{L}{3}$/u)
    .textContent()

  await page.reload()

  await expect(page).toHaveURL(new RegExp(`[?&]semana=${week}(&|$)`))
  await expect(
    page.getByRole('heading', { level: 1, name: 'Agenda da semana' }),
  ).toBeVisible()
  await expect(
    page.getByText(/^\d{1,2} \p{L}{3} – \d{1,2} \p{L}{3}$/u),
  ).toHaveText(range ?? '')
  // A semana nova seleciona a segunda (ou hoje), e o dia também persiste.
  expect(day).not.toBeNull()
  await expect(page).toHaveURL(new RegExp(`[?&]dia=${day}(&|$)`))
  await expect(
    page.getByRole('group', { name: 'Dias da semana' }).getByRole('button', {
      pressed: true,
    }),
  ).toHaveCount(1)
})
