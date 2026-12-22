/**
 * Visão do mês no navegador (extra, issue #51; história 05, CA-226 a CA-228,
 * CA-232, CA-246 e CA-248; D-49, D-53, D-55): só teclado, histórico, URL,
 * celular (320 e 375 px), corte de 760 px e axe. Relógio fixo em ./fixtures
 * (segunda 14/12/2026, 07:00 em São Paulo). O seed cobre as semanas de 7, 14 e
 * 21 de dezembro; janeiro fica sem consultas.
 */
import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { expectNoHorizontalScroll } from './helpers'

const TOUCH = 44
const MAX_TABS = 200
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const DECEMBER = 'Consultas · dezembro de 2026'

const viewButton = (page: Page, name: 'Semana' | 'Mês') =>
  page
    .getByRole('group', { name: 'Visão da agenda' })
    .getByRole('button', { name, exact: true })
const grid = (page: Page) => page.getByRole('grid', { name: DECEMBER })
const day = (page: Page, name: RegExp) =>
  grid(page).getByRole('button', { name })
const dayList = (page: Page) => page.getByRole('list', { name: DECEMBER })
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true })
const search = (page: Page) => new URL(page.url()).search.replace(/^\?/, '')
const historyLength = (page: Page) => page.evaluate(() => history.length)

async function loadWeek(page: Page, path = '/') {
  await page.goto(path)
  const days = page.getByRole('group', { name: 'Dias da semana' })
  await expect(days.getByRole('button')).toHaveCount(7)
  await expect(days.getByRole('button', { name: /carregando/ })).toHaveCount(0)
}

/** Espera o card do mês com todas as semanas (o total ou o vazio). */
async function monthReady(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Agenda do mês',
  )
  await expect(page.getByText(/\d+ consultas? no mês/)).toBeVisible()
}

async function tabUntilFocused(page: Page, target: Locator) {
  for (let i = 0; i < MAX_TABS; i += 1) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((el) => el === document.activeElement)) return
  }
  throw new Error('O foco não chegou ao elemento esperado só com Tab')
}

async function expectFocusRing(locator: Locator) {
  const outline = await locator.evaluate((el) => {
    const style = getComputedStyle(el)
    return {
      style: style.outlineStyle,
      width: parseFloat(style.outlineWidth),
    }
  })
  expect(outline.style).not.toBe('none')
  expect(outline.width).toBeGreaterThanOrEqual(2)
}

async function box(locator: Locator) {
  const result = await locator.boundingBox()
  expect(result).not.toBeNull()
  return result!
}

/** Um pedaço de texto que se vê num botão (um nó de texto). */
interface VisiblePiece {
  readonly text: string
  /** Dentro de um elemento cortado com reticências de propósito (feriado). */
  readonly truncated: boolean
  /** Passa da área de conteúdo do botão, ou da caixa que o contém. */
  readonly overflows: boolean
}

/**
 * Os pedaços de texto que se veem em cada botão, na ordem do DOM: sem os
 * `sr-only` (absolutos, recortados em 1 px) e sem o que está escondido. Cada
 * um diz se passa da área de conteúdo do botão (a caixa sem borda e sem
 * padding) ou se a caixa de bloco que o contém rola (`scrollWidth`).
 */
async function visiblePieces(buttons: Locator): Promise<VisiblePiece[][]> {
  return buttons.evaluateAll((elements) =>
    elements.map((button) => {
      const hidden = (element: Element) => {
        for (
          let node: Element | null = element;
          node && node !== button.parentElement;
          node = node.parentElement
        ) {
          const style = getComputedStyle(node)
          if (style.display === 'none' || style.visibility === 'hidden') {
            return true
          }
          if (
            style.position === 'absolute' &&
            node.getBoundingClientRect().width <= 1
          ) {
            return true
          }
        }
        return false
      }
      const truncated = (element: Element) => {
        for (
          let node: Element | null = element;
          node && node !== button;
          node = node.parentElement
        ) {
          if (getComputedStyle(node).textOverflow === 'ellipsis') return true
        }
        return false
      }
      const blockOf = (element: Element) => {
        let node: Element = element
        while (
          node !== button &&
          getComputedStyle(node).display.startsWith('inline')
        ) {
          node = node.parentElement!
        }
        return node
      }
      const style = getComputedStyle(button)
      const outer = button.getBoundingClientRect()
      const left =
        outer.left +
        parseFloat(style.borderLeftWidth) +
        parseFloat(style.paddingLeft)
      const right =
        outer.right -
        parseFloat(style.borderRightWidth) -
        parseFloat(style.paddingRight)
      const pieces: VisiblePiece[] = []
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement!
        const text = node.textContent?.trim() ?? ''
        if (!text || hidden(parent)) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        const rects = [...range.getClientRects()]
        const block = blockOf(parent)
        pieces.push({
          text,
          truncated: truncated(parent),
          overflows:
            rects.some((r) => r.left < left - 0.5 || r.right > right + 0.5) ||
            block.scrollWidth > block.clientWidth,
        })
      }
      return pieces
    }),
  )
}

/** Nome acessível do botão, como o Playwright o vê na árvore. */
async function accessibleName(button: Locator) {
  const match = /button "(.*)"/.exec(await button.ariaSnapshot())
  expect(match).not.toBeNull()
  return match![1]
}

/** Cada pedaço visível aparece no nome, na mesma ordem (WCAG 2.5.3). */
function expectLabelInName(pieces: readonly VisiblePiece[], name: string) {
  const lower = name.toLowerCase()
  let from = 0
  for (const piece of pieces) {
    const at = lower.indexOf(piece.text.toLowerCase(), from)
    expect(at, `"${piece.text}" no nome "${name}"`).toBeGreaterThanOrEqual(0)
    from = at + piece.text.length
  }
}

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  test('só com teclado: "Mês", grade, setas e Enter abrem a quarta (CA-248)', async ({
    page,
  }) => {
    await loadWeek(page)
    await tabUntilFocused(page, viewButton(page, 'Semana'))
    await expectFocusRing(viewButton(page, 'Semana'))
    await page.keyboard.press('Tab')
    await expect(viewButton(page, 'Mês')).toBeFocused()
    await expectFocusRing(viewButton(page, 'Mês'))
    await page.keyboard.press('Enter')
    await monthReady(page)
    await expect(viewButton(page, 'Mês')).toBeFocused()

    await tabUntilFocused(page, day(page, /^Segunda, 14 de dezembro/))
    await expectFocusRing(day(page, /^Segunda, 14 de dezembro/))
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(day(page, /^Quarta, 16 de dezembro/)).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(heading(page, 'Consultas · qua, 16 dez')).toBeFocused()
    await expect(
      page.getByRole('button', { name: /^Ações da consulta de / }).first(),
    ).toBeVisible()
    expect(search(page)).toBe('semana=2026-12-14&dia=2026-12-16')

    await page.goBack()
    await monthReady(page)
    await expect(grid(page)).toBeVisible()
  })

  test('Voltar e Avançar entre semana e mês, sem entrada repetida (CA-227)', async ({
    page,
  }) => {
    const filters = 'prof=prof-1&status=confirmed&q=marc'
    await loadWeek(page, `/?semana=2026-12-14&dia=2026-12-18&${filters}`)
    await viewButton(page, 'Mês').click()
    await monthReady(page)
    const month = `semana=2026-12-14&dia=2026-12-18&visao=mes&${filters}`
    expect(search(page)).toBe(month)

    const length = await historyLength(page)
    await viewButton(page, 'Mês').click()
    expect(await historyLength(page)).toBe(length)

    await page.goBack()
    await expect(viewButton(page, 'Semana')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.getByLabel('Status')).toHaveValue('confirmed')
    await expect(page.getByLabel('Buscar paciente')).toHaveValue('marc')
    await page.goForward()
    await monthReady(page)
    expect(search(page)).toBe(month)
  })

  test('recarregar e link direto abrem o mês certo (CA-228)', async ({
    page,
  }) => {
    await page.goto('/?visao=mes')
    await monthReady(page)
    await expect
      .poll(() => search(page))
      .toBe('semana=2026-12-14&dia=2026-12-14&visao=mes')
    await page.reload()
    await monthReady(page)
    await expect(grid(page)).toBeVisible()

    await page.goto('/?dia=2027-02-10&visao=mes')
    await expect(
      page.getByRole('grid', { name: 'Consultas · fevereiro de 2027' }),
    ).toBeVisible()
    await expect
      .poll(() => search(page))
      .toBe('semana=2027-02-08&dia=2027-02-10&visao=mes')
  })

  for (const value of ['semana', 'abc', '']) {
    test(`visao=${value || '(vazio)'} cai para a semana sem entrada nova (CA-228)`, async ({
      page,
    }) => {
      await page.goto('/?falhas=0')
      const before = await historyLength(page)
      await loadWeek(page, `/?semana=2026-12-14&dia=2026-12-18&visao=${value}`)
      await expect
        .poll(() => search(page))
        .toBe('semana=2026-12-14&dia=2026-12-18')
      await expect(viewButton(page, 'Semana')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      // Só o `goto` entrou no histórico; a correção substituiu.
      expect(await historyLength(page)).toBe(before + 1)
    })
  }

  test('falhas=1 fica no fim ao trocar de visão e de mês (CA-228)', async ({
    page,
  }) => {
    await loadWeek(page, '/?falhas=1')
    await viewButton(page, 'Mês').click()
    await monthReady(page)
    expect(search(page)).toBe(
      'semana=2026-12-14&dia=2026-12-14&visao=mes&falhas=1',
    )
    await page.getByRole('button', { name: 'Próximo mês' }).click()
    await expect
      .poll(() => search(page))
      .toBe('semana=2026-12-28&dia=2027-01-01&visao=mes&falhas=1')
  })
})

for (const width of [320, 375]) {
  test.describe(`celular ${width} px (CA-246)`, () => {
    test.use({ viewport: { width, height: 667 } })

    test('lista dos dias com consultas no lugar da grade', async ({ page }) => {
      await page.goto('/?visao=mes')
      await monthReady(page)
      await expectNoHorizontalScroll(page)
      await expect(page.getByRole('grid')).toHaveCount(0)

      const items = dayList(page).getByRole('button')
      const total = await items.count()
      expect(total).toBeGreaterThan(0)
      const card = await box(page.getByRole('region', { name: DECEMBER }))
      let sum = 0
      let previous = 0
      for (let i = 0; i < total; i += 1) {
        const item = items.nth(i)
        const snapshot = await item.ariaSnapshot()
        const match =
          /button "(?:Segunda|Terça|Quarta|Quinta|Sexta|Sábado|Domingo), (\d+) de dezembro, (\d+) consultas?(?:, hoje)?/.exec(
            snapshot,
          )
        expect(match, snapshot).not.toBeNull()
        expect(Number(match![1])).toBeGreaterThan(previous)
        previous = Number(match![1])
        sum += Number(match![2])
        // Vê-se "Quarta, 16"; o nome começa por esse texto e o completa
        // com o mês (D-55, item 2; WCAG 2.5.3).
        const [pieces] = await visiblePieces(item)
        expect(pieces[0].text).toMatch(
          /^(Segunda|Terça|Quarta|Quinta|Sexta|Sábado), \d+$/,
        )
        const name = await accessibleName(item)
        expect(name.startsWith(`${pieces[0].text} de dezembro, `)).toBe(true)
        expectLabelInName(pieces, name)
        expect(pieces.filter((piece) => piece.overflows)).toEqual([])
        const size = await box(item)
        expect(size.height).toBeGreaterThanOrEqual(TOUCH)
        // A largura do card menos as duas bordas.
        expect(size.width).toBeGreaterThanOrEqual(card.width - 2)
      }
      await expect(
        page.getByText(new RegExp(`^${sum} consultas? no mês$`)),
      ).toBeVisible()
    })

    test('cabeçalho em linhas, com "Semana | Mês" na largura toda', async ({
      page,
    }) => {
      await page.goto('/?visao=mes')
      await monthReady(page)
      const header = page.getByRole('main').locator('header')
      const title = await box(header.getByRole('heading', { level: 1 }))
      const group = await box(
        header.getByRole('group', { name: 'Visão da agenda' }),
      )
      const semana = await box(viewButton(page, 'Semana'))
      const mes = await box(viewButton(page, 'Mês'))
      const today = await box(header.getByRole('button', { name: 'Hoje' }))
      const help = await box(
        header.getByRole('button', { name: 'Atalhos de teclado' }),
      )
      const range = await box(header.getByText('dezembro de 2026'))
      const create = await box(
        header.getByRole('button', { name: 'Nova consulta' }),
      )

      for (const size of [semana, mes]) {
        expect(size.width).toBeGreaterThanOrEqual(TOUCH)
        expect(size.height).toBeGreaterThanOrEqual(TOUCH)
      }
      expect(Math.abs(semana.width - mes.width)).toBeLessThanOrEqual(1)
      expect(Math.abs(group.width - create.width)).toBeLessThanOrEqual(1)
      expect(group.y).toBeGreaterThanOrEqual(title.y + title.height)
      expect(today.y).toBeGreaterThanOrEqual(semana.y + semana.height)
      expect(Math.abs(today.y - help.y)).toBeLessThanOrEqual(1)
      expect(range.y).toBeGreaterThanOrEqual(today.y + today.height)
      expect(create.y).toBeGreaterThanOrEqual(range.y + range.height)
    })

    test('tocar num dia abre a semana; → num item leva o foco ao título', async ({
      page,
    }) => {
      await page.goto('/?visao=mes')
      await monthReady(page)
      const wednesday = dayList(page).getByRole('button', {
        name: /^Quarta, 16 de dezembro/,
      })
      await wednesday.click()
      await expect(heading(page, 'Consultas · qua, 16 dez')).toBeFocused()
      expect(search(page)).toBe('semana=2026-12-14&dia=2026-12-16')

      await page.goBack()
      await monthReady(page)
      await wednesday.focus()
      await page.keyboard.press('ArrowRight')
      await expect(heading(page, 'Consultas · janeiro de 2027')).toBeFocused()
      // Dentro do card: a região viva (sr-only, 1×1 px, que o Playwright
      // conta como visível) também diz essa frase (CA-234, D-56, item 4).
      await expect(
        page
          .getByRole('region', { name: 'Consultas · janeiro de 2027' })
          .getByText('Nenhuma consulta em janeiro de 2027')
          .filter({ visible: true }),
      ).toHaveCount(1)
      await expect(
        page.getByRole('list', { name: 'Consultas · janeiro de 2027' }),
      ).toHaveCount(0)
      await expectNoHorizontalScroll(page)
    })
  })
}

test('760 px: grade no lugar da lista, sem rolagem horizontal (CA-246)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 800 })
  await page.goto('/?visao=mes')
  await monthReady(page)
  await expect(grid(page)).toBeVisible()
  await expect(dayList(page)).toHaveCount(0)
  await expectNoHorizontalScroll(page)
})

for (const width of [760, 800, 900]) {
  test(`${width} px: nenhum texto de contagem passa da borda da célula (D-50, item 3)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/?visao=mes')
    await monthReady(page)
    const buttons = grid(page).getByRole('button')
    const cells = await visiblePieces(buttons)
    expect(cells).toHaveLength(35)
    // O nome do feriado é cortado com reticências de propósito (spec).
    const measured = cells.map((pieces) => pieces.filter((p) => !p.truncated))
    const counts = measured
      .flat()
      .filter((piece) => /^\d+$|consultas?$/.test(piece.text))
    // A grade tem número do dia e contagem: há o que medir.
    expect(counts.length).toBeGreaterThan(35)
    expect(
      measured.flatMap((pieces, index) =>
        pieces
          .filter((piece) => piece.overflows)
          .map((piece) => `célula ${index + 1}: "${piece.text}"`),
      ),
    ).toEqual([])
    // O que se vê (só o número, na célula estreita) continua no nome.
    for (let i = 0; i < cells.length; i += 1) {
      expectLabelInName(cells[i], await accessibleName(buttons.nth(i)))
    }
  })
}

for (const width of [760, 900, 1280]) {
  test(`mês a ${width} px: ‹ Hoje ›, intervalo, "?" e "Nova consulta" na mesma linha (D-53)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/?visao=mes')
    await monthReady(page)
    await expectNoHorizontalScroll(page)
    const header = page.getByRole('main').locator('header')
    const controls = [
      header.getByRole('button', { name: 'Mês anterior' }),
      header.getByRole('button', { name: 'Hoje' }),
      header.getByRole('button', { name: 'Próximo mês' }),
      header.getByText('dezembro de 2026'),
      header.getByRole('button', { name: 'Atalhos de teclado' }),
      header.getByRole('button', { name: 'Nova consulta' }),
    ]
    const centers: number[] = []
    for (const control of controls) {
      const size = await box(control)
      centers.push(size.y + size.height / 2)
    }
    for (const center of centers) {
      expect(Math.abs(center - centers[0])).toBeLessThanOrEqual(1)
    }
  })
}

test.describe('axe na visão do mês (CA-248)', () => {
  for (const [name, width] of [
    ['desktop', 1280],
    ['375 px', 375],
  ] as const) {
    test(`sem violações sérias ou críticas no ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 720 })
      await page.goto('/?visao=mes')
      await monthReady(page)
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
    })
  }
})
