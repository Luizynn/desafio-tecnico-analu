/**
 * "Nova consulta" no navegador (extras, issue #32; história 05, seção 4;
 * CA-199, CA-203, CA-210, CA-212, CA-213, CA-224): fluxo só com teclado,
 * celular (320 e 375 px) e axe. Relógio fixo em ./fixtures (segunda
 * 14/12/2026, 07:00 em São Paulo). As consultas vêm do seed, que só cobre três
 * semanas: 05/01/2027 está sempre livre.
 */
import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { expectNoHorizontalScroll, selectNextOption } from './helpers'

const TOUCH = 44
const MAX_TABS = 200
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const PATIENT = 'Lia Exemplo'
const FREE_DAY = '2027-01-05'

const days = (page: Page) => page.getByRole('group', { name: 'Dias da semana' })
const newButton = (page: Page) =>
  page.getByRole('button', { name: 'Nova consulta' })
const modal = (page: Page) =>
  page.getByRole('dialog', { name: 'Nova consulta' })
const field = (page: Page, name: string) =>
  modal(page).getByLabel(name, { exact: true })
const submit = (page: Page) =>
  modal(page).getByRole('button', { name: 'Criar consulta' })

async function load(page: Page, path = '/') {
  await page.goto(path)
  await expect(days(page).getByRole('button')).toHaveCount(7)
  await expect(
    days(page).getByRole('button', { name: /carregando/ }),
  ).toHaveCount(0)
  await expect(newButton(page)).not.toHaveAttribute('aria-disabled', 'true')
}

async function tabUntilFocused(page: Page, target: Locator) {
  for (let i = 0; i < MAX_TABS; i += 1) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((el) => el === document.activeElement)) return
  }
  throw new Error('O foco não chegou ao elemento esperado só com Tab')
}

/** Abre, preenche (com o mouse) e cria uma consulta no dia sempre livre. */
async function createOnFreeDay(page: Page) {
  await newButton(page).click()
  await field(page, 'Paciente').fill(PATIENT)
  await field(page, 'Profissional').selectOption({ index: 1 })
  await field(page, 'Data').fill(FREE_DAY)
  await field(page, 'Horário').selectOption('10:00')
  await submit(page).click()
  await expect(modal(page)).toHaveCount(0)
}

async function expectTouchTarget(locator: Locator, what: string) {
  const box = await locator.boundingBox()
  expect(box, what).not.toBeNull()
  expect(box!.width, `${what}: largura`).toBeGreaterThanOrEqual(TOUCH)
  expect(box!.height, `${what}: altura`).toBeGreaterThanOrEqual(TOUCH)
}

test('só com teclado: do primeiro Tab até a consulta criada e confirmada', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await load(page)
  await tabUntilFocused(page, newButton(page))
  await page.keyboard.press('Enter')
  await expect(field(page, 'Paciente')).toBeFocused()
  await page.keyboard.type(PATIENT)
  await page.keyboard.press('Tab')
  await expect(field(page, 'Profissional')).toBeFocused()
  await selectNextOption(page, field(page, 'Profissional'))
  await expect(field(page, 'Profissional')).not.toHaveValue('')

  // A data já vem com hoje. O campo de data tem um Tab por segmento.
  const time = field(page, 'Horário')
  await tabUntilFocused(page, time)
  // O seed pode ocupar os primeiros horários: desce até um livre.
  for (let slot = 0; slot < 20; slot += 1) {
    await selectNextOption(page, time)
    await tabUntilFocused(page, submit(page))
    await page.keyboard.press('Enter')
    if ((await modal(page).count()) === 0) break
    await expect(time).toBeFocused()
    await expect(time).toHaveAttribute('aria-invalid', 'true')
  }
  await expect(modal(page)).toHaveCount(0)

  const menuButton = page.getByRole('button', {
    name: new RegExp(`^Ações da consulta de ${PATIENT} às `),
  })
  await expect(menuButton).toBeFocused()
  await expect(page.getByRole('status')).toContainText(
    `Consulta de ${PATIENT} criada para seg, 14 dez, `,
  )
  await expect(menuButton).not.toHaveAttribute('aria-disabled', 'true')

  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('menu').getByRole('menuitem', { name: /^Confirmar/ }),
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toContainText(
    `Consulta de ${PATIENT} confirmada.`,
  )
})

test('o botão tem anel de foco e o modal prende o foco; Esc o devolve (CA-199, CA-203)', async ({
  page,
}) => {
  await load(page)
  await page.getByRole('button', { name: 'Atalhos de teclado' }).focus()
  await page.keyboard.press('Tab')
  await expect(newButton(page)).toBeFocused()
  const outline = await newButton(page).evaluate((el) => {
    const style = getComputedStyle(el)
    return { width: parseFloat(style.outlineWidth), style: style.outlineStyle }
  })
  expect(outline.style).not.toBe('none')
  expect(outline.width).toBeGreaterThan(0)

  await page.keyboard.press('Enter')
  await submit(page).focus()
  await page.keyboard.press('Tab')
  await expect(field(page, 'Paciente')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(submit(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(modal(page)).toHaveCount(0)
  await expect(newButton(page)).toBeFocused()
})

test('"Ver consulta" leva à outra semana e Voltar retorna (CA-213)', async ({
  page,
}) => {
  await load(page, '/?semana=2026-12-14&dia=2026-12-14')
  await createOnFreeDay(page)
  await page.getByRole('button', { name: `Ver consulta de ${PATIENT}` }).click()
  await expect(page).toHaveURL(/dia=2027-01-05/)
  await expect(
    page.getByRole('button', {
      name: new RegExp(`^Ações da consulta de ${PATIENT} às `),
    }),
  ).toBeFocused()
  await page.goBack()
  await expect(page).toHaveURL(/dia=2026-12-14/)
})

for (const width of [320, 375]) {
  test.describe(`celular ${width} px (CA-224)`, () => {
    test.use({ viewport: { width, height: 667 } })

    test('botão à direita do intervalo e modal com alvos de 44 px, sem rolagem horizontal', async ({
      page,
    }) => {
      await load(page)
      await expectNoHorizontalScroll(page)
      await expectTouchTarget(newButton(page), 'Nova consulta')

      // D-58: na mesma linha do intervalo, encostado na borda direita.
      const button = (await newButton(page).boundingBox())!
      const header = (await page
        .getByRole('main')
        .locator('header')
        .boundingBox())!
      const range = (await page.getByText('14 dez – 20 dez').boundingBox())!
      expect(
        Math.abs(button.x + button.width - (header.x + header.width)),
      ).toBeLessThanOrEqual(1)
      expect(
        Math.abs(button.y + button.height / 2 - (range.y + range.height / 2)),
      ).toBeLessThanOrEqual(1)
      expect(button.x).toBeGreaterThanOrEqual(range.x + range.width)

      await newButton(page).click()
      const dialog = modal(page)
      await expect(dialog).toBeVisible()
      await expectNoHorizontalScroll(page)
      const box = (await dialog.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(16)
      expect(box.y).toBeGreaterThanOrEqual(16)
      expect(box.x + box.width).toBeLessThanOrEqual(width - 16)
      expect(box.y + box.height).toBeLessThanOrEqual(667 - 16)

      for (const name of ['Paciente', 'Profissional', 'Data', 'Horário']) {
        await expectTouchTarget(field(page, name), name)
      }
      const back = dialog.getByRole('button', { name: 'Voltar' })
      await expectTouchTarget(back, 'Voltar')
      await expectTouchTarget(submit(page), 'Criar consulta')
      // Em coluna: um botão abaixo do outro.
      const a = (await back.boundingBox())!
      const b = (await submit(page).boundingBox())!
      expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1)
      expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(TOUCH)
    })

    test('aviso com "Ver consulta" cabe e o botão tem 44×44 px', async ({
      page,
    }) => {
      await load(page)
      await createOnFreeDay(page)
      const view = page.getByRole('button', {
        name: `Ver consulta de ${PATIENT}`,
      })
      await expectTouchTarget(view, 'Ver consulta')
      await expectNoHorizontalScroll(page)
    })

    test('alerta com "Revisar" cabe e o botão tem 44×44 px', async ({
      page,
    }) => {
      // Falha forçada: com `falhas=1`, um sorteio 0 sempre falha. O 0 só
      // vale depois de carregar (como em extras.spec.ts): o React tira de
      // Math.random as chaves internas dele ao carregar, e com 0 a página
      // deixa de responder aos cliques. A API guarda a função ao nascer, por
      // isso ela é trocada antes e só o valor muda depois.
      await page.addInitScript(() => {
        const original = Math.random
        Object.assign(window, { __rand: undefined as number | undefined })
        Math.random = () =>
          (window as unknown as { __rand?: number }).__rand ?? original()
      })
      await load(page, '/?falhas=1')
      await page.evaluate(() => {
        ;(window as unknown as { __rand?: number }).__rand = 0
      })
      await createOnFreeDay(page)
      // Dentro do <main>: o anunciador de rota do Next também é role="alert".
      await expect(page.getByRole('main').getByRole('alert')).toContainText(
        `Não foi possível criar a consulta de ${PATIENT}.`,
      )
      const review = page.getByRole('button', {
        name: `Revisar consulta de ${PATIENT}`,
      })
      await expectTouchTarget(review, 'Revisar')
      await expectNoHorizontalScroll(page)
    })
  })
}

for (const [name, width] of [
  ['desktop', 1280],
  ['375 px', 375],
] as const) {
  test(`axe no ${name}: modal aberto e com erro de campo (CA-224)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 })
    await load(page)

    async function expectNoSeriousViolations() {
      const { violations } = await new AxeBuilder({ page })
        .withTags(TAGS)
        .analyze()
      const serious = violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({
          regra: v.id,
          alvos: v.nodes.map((n) => n.target.join(' ')),
        }))
      expect(serious).toEqual([])
    }

    await newButton(page).click()
    await expect(modal(page)).toBeVisible()
    await expectNoSeriousViolations()

    await submit(page).click()
    await expect(field(page, 'Paciente')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    await expectNoSeriousViolations()
  })
}

for (const width of [760, 900, 1280]) {
  test(`desktop ${width} px: ‹, datas, "?" e "Nova consulta" na mesma linha (D-48, item 3)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    await load(page)
    await expectNoHorizontalScroll(page)
    const header = page.getByRole('main').locator('header')
    const controls = [
      header.getByRole('button', { name: 'Semana anterior' }),
      header.getByRole('button', { name: 'Hoje' }),
      header.getByRole('button', { name: 'Próxima semana' }),
      header.getByText(/^\d{1,2} \w{3} – \d{1,2} \w{3}$/),
      header.getByRole('button', { name: 'Atalhos de teclado' }),
      newButton(page),
    ]
    const centers: number[] = []
    for (const control of controls) {
      const box = await control.boundingBox()
      expect(box, 'controle visível no cabeçalho').not.toBeNull()
      centers.push(box!.y + box!.height / 2)
    }
    for (const center of centers) {
      expect(Math.abs(center - centers[0])).toBeLessThanOrEqual(1)
    }
  })
}
