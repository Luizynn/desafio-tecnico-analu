/**
 * Passos comuns dos E2E da fase 5. Os dados vêm do seed em volta de "hoje"
 * (relógio fixo em ./fixtures), então nunca se usam nomes ou datas fixas.
 */
import type { Locator, Page } from '@playwright/test'
import { expect } from './fixtures'

/**
 * Passa para a próxima opção de um `<select>` com o foco, só com teclado.
 * No Linux e no Windows, ↓ troca a opção. No macOS, ↓ abre a lista nativa do
 * sistema, que o Playwright não controla; lá a troca é feita pelo
 * `selectOption`, com o foco no mesmo campo. O CI roda no Linux, então o
 * caminho só com teclado continua coberto.
 */
export async function selectNextOption(page: Page, select: Locator) {
  await expect(select).toBeFocused()
  if (process.platform !== 'darwin') {
    await page.keyboard.press('ArrowDown')
    return
  }
  const index = await select.evaluate(
    (el) => (el as HTMLSelectElement).selectedIndex,
  )
  await select.selectOption({ index: index + 1 })
}

export const MENU_BUTTON = /^Ações da consulta de /

/**
 * Nome acessível de cada botão da faixa de dias, na ordem. O nome vem do
 * conteúdo (texto visível + `sr-only`), sem `aria-label`, então é lido da
 * árvore de acessibilidade: `- button "Qua, 16 de dezembro, 4 consultas"`.
 */
export async function dayNames(days: Locator): Promise<string[]> {
  const buttons = await days.getByRole('button').all()
  return Promise.all(
    buttons.map(async (button) => {
      const snapshot = await button.ariaSnapshot()
      return /button "((?:[^"\\]|\\.)*)"/.exec(snapshot)?.[1] ?? ''
    }),
  )
}

/** Seleciona o dia da semana com mais consultas e espera a lista aparecer. */
export async function openBusiestDay(page: Page, path = '/') {
  await page.goto(path)
  const days = page.getByRole('group', { name: 'Dias da semana' })
  await expect(days.getByRole('button')).toHaveCount(7)
  await expect(days.getByRole('button', { name: /carregando/ })).toHaveCount(0)
  const names = await dayNames(days)
  let best = { index: -1, count: 0 }
  names.forEach((name, index) => {
    const match = /, (\d+) consultas?/.exec(name)
    const count = match ? Number(match[1]) : 0
    if (count > best.count) best = { index, count }
  })
  expect(best.index).toBeGreaterThanOrEqual(0)
  const busiest = days.getByRole('button').nth(best.index)
  await busiest.click()
  await expect(busiest).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByRole('button', { name: MENU_BUTTON }).first(),
  ).toBeVisible()
}

/** Largura do conteúdo não passa da janela: a página não rola na horizontal. */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

/**
 * Abre (com clique) o menu da primeira consulta em que o item `label` está
 * habilitado e deixa o menu aberto. Devolve o botão ⋯ dela.
 */
export async function openMenuWithEnabled(page: Page, label: RegExp) {
  const buttons = page.getByRole('button', { name: MENU_BUTTON })
  const total = await buttons.count()
  for (let i = 0; i < total; i += 1) {
    const button = buttons.nth(i)
    await button.scrollIntoViewIfNeeded()
    await button.click()
    const item = page.getByRole('menu').getByRole('menuitem', { name: label })
    if ((await item.getAttribute('aria-disabled')) !== 'true') return button
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
  throw new Error(`Nenhuma consulta com "${label}" habilitado`)
}

/**
 * Vai para a semana anterior ao relógio fixo (07/12/2026, já passou) e procura,
 * dia a dia, uma consulta em que "Não compareceu" esteja habilitado. Deixa o
 * menu dela aberto e devolve o ⋯ e o nome do paciente.
 */
export async function openNoShowMenuInPastWeek(page: Page) {
  await page.goto('/?semana=2026-12-07&dia=2026-12-07')
  const days = page.getByRole('group', { name: 'Dias da semana' })
  await expect(days.getByRole('button')).toHaveCount(7)
  await expect(days.getByRole('button', { name: /carregando/ })).toHaveCount(0)
  for (let i = 0; i < 5; i += 1) {
    await days.getByRole('button').nth(i).click()
    const buttons = page.getByRole('button', { name: MENU_BUTTON })
    if ((await buttons.count()) === 0) continue
    try {
      const button = await openMenuWithEnabled(page, /^Não compareceu/)
      const label = (await button.getAttribute('aria-label')) ?? ''
      const patient = /^Ações da consulta de (.+) às /.exec(label)?.[1] ?? ''
      return { button, patient }
    } catch {
      // Nenhuma consulta desse dia serve; tenta o próximo.
    }
  }
  throw new Error('Nenhuma consulta passada com "Não compareceu" habilitado')
}

/** Marca "Não compareceu" (com o mouse) e espera o aviso com o atalho. */
export async function markNoShowInPastWeek(page: Page) {
  const { button, patient } = await openNoShowMenuInPastWeek(page)
  await page
    .getByRole('menu')
    .getByRole('menuitem', { name: /^Não compareceu/ })
    .click()
  await expect(page.getByRole('status')).toContainText(
    `Consulta de ${patient} marcada como não compareceu.`,
  )
  const shortcut = page.getByRole('button', {
    name: `Remarcar consulta de ${patient}`,
  })
  await expect(shortcut).toBeVisible()
  return { button, patient, shortcut }
}

/** Nome do paciente a partir do aria-label do ⋯ ("Ações da consulta de X às ..."). */
export async function patientOf(menuButton: Locator): Promise<string> {
  const label = (await menuButton.getAttribute('aria-label')) ?? ''
  return /^Ações da consulta de (.+) às /.exec(label)?.[1] ?? ''
}

/**
 * Cancela (com o mouse) a primeira consulta do dia mais cheio em que Cancelar
 * está habilitado e espera o aviso com o botão "Desfazer" (extras, seção 2).
 * `path` permite abrir com `?falhas=1`.
 */
export async function cancelInBusiestDay(page: Page, path = '/') {
  await openBusiestDay(page, path)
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
  const undo = page.getByRole('button', {
    name: `Desfazer cancelamento de ${patient}`,
  })
  await expect(undo).toBeVisible()
  return { button, patient, undo }
}
