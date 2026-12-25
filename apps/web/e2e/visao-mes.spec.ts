/**
 * Visão do mês no navegador (extra, issue #51; história 05, CA-226 a CA-228,
 * CA-232, CA-248 e CA-250 a CA-255; D-49, D-53, D-57, D-58): só teclado,
 * histórico, URL, calendário e cabeçalho no celular (320 e 375 px), corte de
 * 760 px e axe. Relógio fixo em ./fixtures (segunda 14/12/2026, 07:00 em São
 * Paulo). O seed cobre as semanas de 7, 14 e 21 de dezembro; janeiro fica sem
 * consultas.
 */
import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { expect, FIXED_NOW, test } from './fixtures'
import { expectNoHorizontalScroll } from './helpers'

const TOUCH = 44
const MAX_TABS = 200
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const DECEMBER = 'Consultas · dezembro de 2026'

const viewButton = (page: Page, name: 'Semana' | 'Horários' | 'Mês') =>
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
    // CA-300 (D-68): "Horários" fica entre "Semana" e "Mês".
    await page.keyboard.press('Tab')
    await expect(viewButton(page, 'Horários')).toBeFocused()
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

const WEEKDAY_NAMES = [
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
  'Domingo',
]
// Posições na grade de dezembro (0 é 30 nov): domingos, Natal e 1º de janeiro.
const CLOSED_CELLS = [6, 13, 20, 25, 27, 32, 34]

/** O que se vê em cada elemento, um pedaço de texto por item. */
async function seenTexts(elements: Locator) {
  return (await visiblePieces(elements)).map((pieces) =>
    pieces.map((piece) => piece.text),
  )
}

/** Estilo do elemento que mostra `text` (fora dos `sr-only`) no botão. */
async function textStyle(button: Locator, text: string) {
  return button.evaluate((el, wanted) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement!
      if (node.textContent?.trim() !== wanted) continue
      if (parent.getBoundingClientRect().width <= 1) continue
      const style = getComputedStyle(parent)
      const size = parent.getBoundingClientRect()
      return {
        background: style.backgroundColor,
        color: style.color,
        weight: Number(style.fontWeight),
        decoration: `${style.textDecorationLine} ${style.textDecorationStyle}`,
        radius: parseFloat(style.borderTopLeftRadius),
        width: size.width,
        height: size.height,
      }
    }
    throw new Error(`Texto "${wanted}" não aparece`)
  }, text)
}

const NO_BACKGROUND = 'rgba(0, 0, 0, 0)'

const background = (locator: Locator) =>
  locator.evaluate((el) => getComputedStyle(el).backgroundColor)

async function openMonthOnPhone(page: Page, path = '/?visao=mes') {
  await page.goto(path)
  await monthReady(page)
  await expect(grid(page)).toBeVisible()
}

for (const width of [320, 375]) {
  test.describe(`celular ${width} px: calendário (CA-250, CA-251)`, () => {
    test.use({ viewport: { width, height: 667 } })

    test('grade de 35 dias no lugar da lista, sem rolagem horizontal (CA-250)', async ({
      page,
    }) => {
      await openMonthOnPhone(page)
      await expect(grid(page).getByRole('button')).toHaveCount(35)
      await expect(dayList(page)).toHaveCount(0)
      await expectNoHorizontalScroll(page)
    })

    test('cabeçalho "S T Q Q S S D" com o dia por extenso no nome (CA-250)', async ({
      page,
    }) => {
      await openMonthOnPhone(page)
      const headers = grid(page).getByRole('columnheader')
      await expect(headers).toHaveCount(7)
      for (let i = 0; i < 7; i += 1) {
        await expect(headers.nth(i)).toHaveAccessibleName(WEEKDAY_NAMES[i])
      }
      expect(await seenTexts(headers)).toEqual(
        ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((letter) => [letter]),
      )
    })

    test('cada dia tem o tamanho de toque da D-57 (CA-250)', async ({
      page,
    }) => {
      await openMonthOnPhone(page)
      const buttons = grid(page).getByRole('button')
      await expect(buttons).toHaveCount(35)
      const minWidth = width >= 375 ? TOUCH : 41
      for (let i = 0; i < 35; i += 1) {
        const size = await box(buttons.nth(i))
        expect(size.height).toBeGreaterThanOrEqual(52)
        expect(size.width).toBeGreaterThanOrEqual(minWidth)
      }
    })

    test('a célula mostra o número do dia e a contagem só em algarismo, sem nada cortado (CA-251)', async ({
      page,
    }) => {
      await openMonthOnPhone(page)
      const buttons = grid(page).getByRole('button')
      const cells = await visiblePieces(buttons)
      expect(cells).toHaveLength(35)
      let withCount = 0
      for (let i = 0; i < cells.length; i += 1) {
        const name = await accessibleName(buttons.nth(i))
        const number = /, (\d+) de /.exec(name)![1]
        const count = /, (\d+) consultas?/.exec(name)?.[1]
        if (count) withCount += 1
        expect(
          cells[i].map((piece) => piece.text),
          name,
        ).toEqual(count ? [number, count] : [number])
        expectLabelInName(cells[i], name)
        expect(
          cells[i].filter((piece) => piece.overflows),
          name,
        ).toEqual([])
      }
      // Há dias com e sem consulta.
      expect(withCount).toBeGreaterThan(0)
      expect(withCount).toBeLessThan(35)
    })

    test('os nomes dos dias são os do CA-231 (CA-251)', async ({ page }) => {
      await openMonthOnPhone(page)
      for (const name of [
        /^Segunda, 14 de dezembro, \d+ consultas, hoje$/,
        /^Sexta, 25 de dezembro, nenhuma consulta, feriado: Natal$/,
        /^Domingo, 20 de dezembro, nenhuma consulta$/,
        /^Segunda, 30 de novembro, nenhuma consulta$/,
        /^Sexta, 1 de janeiro, nenhuma consulta, feriado: Confraternização Universal$/,
      ]) {
        await expect(day(page, name)).toHaveCount(1)
      }
    })

    test('o nome do feriado sai da célula e vai para a legenda abaixo da grade (CA-251)', async ({
      page,
    }) => {
      await openMonthOnPhone(page)
      expect(await seenTexts(day(page, /^Sexta, 25 de dezembro/))).toEqual([
        ['25'],
      ])
      const legend = page.getByRole('list', { name: 'Feriados do mês' })
      await expect(legend).toBeVisible()
      // Só os dias do mês: 1º de janeiro, na ponta da grade, não entra.
      await expect(legend.getByRole('listitem')).toHaveText(['25 · Natal'])
      await expect(legend.getByRole('button')).toHaveCount(0)
      const under = await box(legend)
      const above = await box(grid(page))
      expect(under.y).toBeGreaterThanOrEqual(above.y + above.height - 1)
    })
  })
}

test.describe('celular 375 px: marcações da célula (CA-251)', () => {
  test.use({ viewport: { width: 375, height: 667 } })

  test('hoje tem o número num círculo preenchido e a contagem vem num selo', async ({
    page,
  }) => {
    await openMonthOnPhone(page)
    const today = day(page, /^Segunda, 14 de dezembro/)
    await expect(today).toHaveAttribute('aria-current', 'date')
    const circle = await textStyle(today, '14')
    expect(circle.background).not.toBe(NO_BACKGROUND)
    expect(circle.color).toBe('rgb(255, 255, 255)')
    expect(Math.abs(circle.width - circle.height)).toBeLessThanOrEqual(1)
    expect(circle.radius).toBeGreaterThanOrEqual(circle.width / 2)

    const other = day(page, /^Terça, 15 de dezembro/)
    expect((await textStyle(other, '15')).background).toBe(NO_BACKGROUND)
    const count = /, (\d+) consultas?/.exec(await accessibleName(other))![1]
    expect((await textStyle(other, count)).background).not.toBe(NO_BACKGROUND)
  })

  test('domingos e feriados têm o fundo de dia fechado', async ({ page }) => {
    await openMonthOnPhone(page)
    const buttons = grid(page).getByRole('button')
    await expect(buttons).toHaveCount(35)
    const open = await background(buttons.nth(14))
    const closed = await background(buttons.nth(CLOSED_CELLS[0]))
    expect(closed).not.toBe(open)
    expect(closed).not.toBe(NO_BACKGROUND)
    for (const index of CLOSED_CELLS) {
      expect(await background(buttons.nth(index))).toBe(closed)
    }
  })

  test('só o feriado do mês tem o número sublinhado, como na legenda (D-57, item 4)', async ({
    page,
  }) => {
    await openMonthOnPhone(page)
    const christmas = day(page, /^Sexta, 25 de dezembro/)
    expect((await textStyle(christmas, '25')).decoration).toBe(
      'underline dashed',
    )
    expect(
      (await textStyle(day(page, /^Terça, 15 de dezembro/), '15')).decoration,
    ).toMatch(/^none /)
    // 1º de janeiro, na ponta da grade de dezembro: fundo de dia fechado e o
    // feriado no nome, mas sem sublinhado, porque não está na legenda.
    const newYear = day(
      page,
      /^Sexta, 1 de janeiro, nenhuma consulta, feriado: Confraternização Universal$/,
    )
    await expect(newYear).toHaveAttribute('data-outside-month', 'true')
    await expect(newYear).toHaveAttribute('data-closed', 'true')
    expect((await textStyle(newYear, '1')).decoration).toMatch(/^none /)
    expect(await background(newYear)).toBe(await background(christmas))
  })

  test('dia de outro mês fica esmaecido e sem negrito', async ({ page }) => {
    await openMonthOnPhone(page)
    const outside = await textStyle(day(page, /^Segunda, 30 de novembro/), '30')
    const inside = await textStyle(day(page, /^Terça, 15 de dezembro/), '15')
    expect(outside.color).not.toBe(inside.color)
    expect(outside.weight).toBeLessThan(inside.weight)
  })
})

test.describe('celular 375 px: todo dia abre (CA-252)', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true })

  test('tocar na quarta abre a semana com as consultas dela e o foco no título', async ({
    page,
  }) => {
    await openMonthOnPhone(page)
    const wednesday = day(page, /^Quarta, 16 de dezembro/)
    const count = Number(
      /, (\d+) consultas?/.exec(await accessibleName(wednesday))![1],
    )
    await wednesday.tap()
    const title = heading(page, 'Consultas · qua, 16 dez')
    await expect(title).toBeFocused()
    await expect(title).toBeInViewport()
    // A contagem da grade não inclui as canceladas (D-50, item 2), que a
    // lista do dia mostra, cada uma com o seu ⋯ como as outras.
    const rows = page
      .getByRole('region', { name: 'Consultas · qua, 16 dez' })
      .getByRole('listitem')
    await expect(
      rows.filter({ hasNot: page.getByText('Cancelada', { exact: true }) }),
    ).toHaveCount(count)
    await expect(
      page.getByRole('button', { name: /^Ações da consulta de / }),
    ).toHaveCount(await rows.count())
    expect(search(page)).toBe('semana=2026-12-14&dia=2026-12-16')

    await page.goBack()
    await monthReady(page)
    await expect(grid(page)).toBeVisible()
  })

  for (const [what, name, title, url] of [
    [
      'sem consulta',
      /^Quarta, 2 de dezembro, nenhuma consulta/,
      'Consultas · qua, 2 dez',
      'semana=2026-11-30&dia=2026-12-02',
    ],
    [
      'domingo',
      /^Domingo, 20 de dezembro/,
      'Consultas · dom, 20 dez',
      'semana=2026-12-14&dia=2026-12-20',
    ],
    [
      'feriado',
      /^Sexta, 25 de dezembro/,
      'Consultas · sex, 25 dez',
      'semana=2026-12-21&dia=2026-12-25',
    ],
    [
      'de outro mês',
      /^Segunda, 30 de novembro/,
      'Consultas · seg, 30 nov',
      'semana=2026-11-30&dia=2026-11-30',
    ],
  ] as const) {
    test(`tocar num dia ${what} abre a semana com o vazio e o foco no título`, async ({
      page,
    }) => {
      await openMonthOnPhone(page)
      await day(page, name).tap()
      await expect(heading(page, title)).toBeFocused()
      await expect(heading(page, title)).toBeInViewport()
      await expect(
        page
          .getByRole('region', { name: title })
          .getByText(
            /Nenhuma consulta neste dia|A clínica não atende neste dia/,
          )
          .first(),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: /^Ações da consulta de / }),
      ).toHaveCount(0)
      expect(search(page)).toBe(url)
    })
  }
})

test.describe('celular 375 px: teclado, carregando e vazio (CA-253)', () => {
  test.use({ viewport: { width: 375, height: 667 } })

  test('setas, Home, End e PageDown andam como no desktop, com o anel por dentro da célula', async ({
    page,
  }) => {
    await openMonthOnPhone(page)
    await tabUntilFocused(page, day(page, /^Segunda, 14 de dezembro/))
    for (const [key, name] of [
      ['ArrowRight', /^Terça, 15 de dezembro/],
      ['ArrowRight', /^Quarta, 16 de dezembro/],
      ['ArrowDown', /^Quarta, 23 de dezembro/],
      ['ArrowUp', /^Quarta, 16 de dezembro/],
      ['Home', /^Segunda, 14 de dezembro/],
      ['End', /^Domingo, 20 de dezembro/],
      ['ArrowRight', /^Segunda, 21 de dezembro/],
      ['ArrowUp', /^Segunda, 14 de dezembro/],
      ['ArrowUp', /^Segunda, 7 de dezembro/],
      ['ArrowUp', /^Segunda, 30 de novembro/],
      ['ArrowLeft', /^Segunda, 30 de novembro/],
      ['End', /^Domingo, 6 de dezembro/],
    ] as const) {
      await page.keyboard.press(key)
      const focused = day(page, name)
      await expect(focused).toBeFocused()
      await expectFocusRing(focused)
      // Por dentro: as vizinhas, sem vão, não cobrem o anel.
      const inside = await focused.evaluate((el) => {
        const style = getComputedStyle(el)
        return parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)
      })
      expect(inside).toBeLessThanOrEqual(0)
    }
    await page.keyboard.press('PageDown')
    await expect(
      page
        .getByRole('grid', { name: 'Consultas · janeiro de 2027' })
        .getByRole('button', { name: /^Quarta, 6 de janeiro/ }),
    ).toBeFocused()
  })

  for (const key of ['Enter', 'Space']) {
    test(`${key} num dia abre a semana com o foco no título`, async ({
      page,
    }) => {
      await openMonthOnPhone(page)
      await day(page, /^Quarta, 16 de dezembro/).focus()
      await page.keyboard.press(key)
      await expect(heading(page, 'Consultas · qua, 16 dez')).toBeFocused()
    })
  }

  test('carregando, cada dia mostra "…" e a grade fica ocupada', async ({
    page,
  }) => {
    // Relógio parado: a espera da API simulada não termina até o `resume`.
    await page.clock.pauseAt(new Date(FIXED_NOW.getTime() + 1000))
    await page.goto('/?visao=mes')
    await expect(grid(page)).toBeVisible()
    await expect(grid(page)).toHaveAttribute('aria-busy', 'true')
    const buttons = grid(page).getByRole('button')
    await expect(buttons).toHaveCount(35)
    for (const texts of await seenTexts(buttons)) {
      expect(texts).toEqual([expect.stringMatching(/^\d+$/), '…'])
    }
    await expect(dayList(page)).toHaveCount(0)
    await page.clock.resume()
    await monthReady(page)
    await expect(grid(page)).not.toHaveAttribute('aria-busy', 'true')
  })

  test('mês sem consultas: a grade continua e o texto aparece uma vez', async ({
    page,
  }) => {
    await page.goto('/?dia=2027-01-10&visao=mes')
    const january = 'Consultas · janeiro de 2027'
    const card = page.getByRole('region', { name: january })
    const empty = card
      .getByText('Nenhuma consulta em janeiro de 2027.')
      .filter({ visible: true })
    await expect(empty).toHaveCount(1)
    const buttons = page
      .getByRole('grid', { name: january })
      .getByRole('button')
    await expect(buttons).toHaveCount(35)
    for (const texts of await seenTexts(buttons)) {
      expect(texts).toEqual([expect.stringMatching(/^\d+$/)])
    }
    await expect(card.getByText('○')).toBeHidden()
    await expectNoHorizontalScroll(page)
  })
})

test('760 px: cabeçalho "Seg" a "Dom" e a grade do desktop (CA-250)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 800 })
  await openMonthOnPhone(page)
  await expect(dayList(page)).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Feriados do mês' })).toBeHidden()
  const texts = await seenTexts(grid(page).getByRole('columnheader'))
  expect(texts.map(([first]) => first.toLowerCase())).toEqual([
    'seg',
    'ter',
    'qua',
    'qui',
    'sex',
    'sáb',
    'dom',
  ])
  const first = await box(grid(page).getByRole('button').nth(0))
  const second = await box(grid(page).getByRole('button').nth(1))
  expect(first.height).toBeGreaterThanOrEqual(70)
  // `gap-1.5` com a raiz de 14 px: 5,25 px.
  expect(second.x - (first.x + first.width)).toBeCloseTo(5.25, 0)
  await expectNoHorizontalScroll(page)
})

/**
 * Vão entre duas linhas do cabeçalho: os 8 px da D-58, ou os 7 px do `gap-2`
 * que a spec indica (a raiz é de 14 px).
 */
function expectRowGap(gap: number) {
  expect(gap).toBeGreaterThanOrEqual(6.5)
  expect(gap).toBeLessThanOrEqual(8.5)
}

/** Cabeçalho da agenda e os controles dele, no celular (D-58). */
function headerParts(page: Page, range: string) {
  const header = page.getByRole('main').locator('header')
  const button = (name: string) =>
    header.getByRole('button', { name, exact: true })
  return {
    header,
    title: header.getByRole('heading', { level: 1 }),
    eyebrow: header.getByText(/Painel · Agenda/),
    group: header.getByRole('group', { name: 'Visão da agenda' }),
    semana: button('Semana'),
    horarios: button('Horários'),
    mes: button('Mês'),
    previous: header.getByRole('button', { name: /(anterior)$/ }),
    today: button('Hoje'),
    next: header.getByRole('button', { name: /^Próxim/ }),
    help: button('Atalhos de teclado'),
    range: header.getByText(range),
    create: button('Nova consulta'),
  }
}

for (const width of [320, 375]) {
  test.describe(`celular ${width} px: cabeçalho compacto (CA-254)`, () => {
    test.use({ viewport: { width, height: 667 } })

    for (const [what, path, range] of [
      ['semana', '/', '14 dez – 20 dez'],
      ['mês', '/?visao=mes', 'dezembro de 2026'],
      ['mês de nome longo', '/?dia=2027-02-10&visao=mes', 'fevereiro de 2027'],
    ] as const) {
      test(`${what}: título, visão, ‹ Hoje › com "?", intervalo com "Nova consulta"`, async ({
        page,
      }) => {
        await page.goto(path)
        const parts = headerParts(page, range)
        await expect(parts.create).not.toHaveAttribute('aria-disabled', 'true')
        await expect(parts.eyebrow).toBeHidden()
        await expectNoHorizontalScroll(page)

        const header = await box(parts.header)
        const title = await box(parts.title)
        const group = await box(parts.group)
        const previous = await box(parts.previous)
        const today = await box(parts.today)
        const next = await box(parts.next)
        const help = await box(parts.help)
        const interval = await box(parts.range)
        const create = await box(parts.create)
        const right = header.x + header.width
        const center = (b: { y: number; height: number }) => b.y + b.height / 2

        expect(Math.abs(group.width - header.width)).toBeLessThanOrEqual(1)
        expectRowGap(group.y - (title.y + title.height))
        expectRowGap(previous.y - (group.y + group.height))
        expect(Math.abs(previous.x - header.x)).toBeLessThanOrEqual(1)
        expect(today.x).toBeGreaterThan(previous.x)
        expect(next.x).toBeGreaterThan(today.x)
        expect(Math.abs(help.x + help.width - right)).toBeLessThanOrEqual(1)
        expect(Math.abs(center(help) - center(today))).toBeLessThanOrEqual(1)

        expectRowGap(create.y - (today.y + today.height))
        expect(Math.abs(interval.x - header.x)).toBeLessThanOrEqual(1)
        expect(Math.abs(center(interval) - center(create))).toBeLessThanOrEqual(
          1,
        )
        expect(create.x).toBeGreaterThanOrEqual(interval.x + interval.width)
        expect(Math.abs(create.x + create.width - right)).toBeLessThanOrEqual(1)

        // CA-254 e CA-336 (D-68): três botões em partes iguais.
        const views = [
          await box(parts.semana),
          await box(parts.horarios),
          await box(parts.mes),
        ]
        for (const view of views) {
          expect(Math.abs(view.width - views[0].width)).toBeLessThanOrEqual(1.5)
        }

        for (const size of [...views, previous, today, next, help, create]) {
          expect(size.width).toBeGreaterThanOrEqual(TOUCH)
          expect(size.height).toBeGreaterThanOrEqual(TOUCH)
        }
        if (width === 375) expect(header.height).toBeLessThanOrEqual(190)
      })
    }

    test('a ordem do Tab é a do CA-300', async ({ page }) => {
      await loadWeek(page)
      const parts = headerParts(page, '14 dez – 20 dez')
      await expect(parts.create).not.toHaveAttribute('aria-disabled', 'true')
      await tabUntilFocused(page, parts.semana)
      for (const target of [
        parts.horarios,
        parts.mes,
        parts.previous,
        parts.today,
        parts.next,
        parts.help,
        parts.create,
      ]) {
        await page.keyboard.press('Tab')
        await expect(target).toBeFocused()
      }
    })
  })
}

for (const width of [760, 900, 1280]) {
  test(`${width} px: "Painel · Agenda" continua no cabeçalho (CA-255)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    await loadWeek(page)
    await expect(headerParts(page, '14 dez – 20 dez').eyebrow).toBeVisible()
  })
}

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
