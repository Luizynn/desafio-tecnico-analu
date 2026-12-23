/**
 * Arrastar uma consulta até um dia da faixa no navegador (história 06, CA-278
 * a CA-280; D-64, D-66, D-67): mouse em 1280 px, toque em 375 px e rolagem
 * automática em 375×560 px.
 *
 * O seed (relógio fixo em ./fixtures) não tem os dados dos critérios, então a
 * consulta e o dia alvo são escolhidos em tempo de execução: a primeira linha
 * com cursor de pegar e um dia que, durante o arraste, não diz "Indisponível".
 *
 * O toque usa eventos do Chromium (CDP `Input.dispatchTouchEvent`), que passam
 * pela rolagem nativa e geram Pointer Events como um dedo de verdade.
 */
import AxeBuilder from '@axe-core/playwright'
import type { CDPSession, Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  MENU_BUTTON,
  dayNames,
  expectNoHorizontalScroll,
  openBusiestDay,
} from './helpers'

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
/** Segurar do toque é de 400 ms (D-64, item 3), com folga. */
const HOLD_MS = 550
const SATURDAY = 5
const SUNDAY = 6

interface Point {
  readonly x: number
  readonly y: number
}

interface Chosen {
  readonly patient: string
  readonly time: string
  /** Nome acessível do ⋯, que identifica a consulta em qualquer dia. */
  readonly label: string
  /** Posições (0 = segunda) do dia de origem e do dia alvo na faixa. */
  readonly source: number
  readonly target: number
}

const strip = (page: Page) =>
  page.getByRole('group', { name: 'Dias da semana' })
const day = (page: Page, index: number) =>
  strip(page).getByRole('button').nth(index)
const rows = (page: Page) =>
  page
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: MENU_BUTTON }) })
const menuButtons = (page: Page) =>
  page.getByRole('button', { name: MENU_BUTTON })
const ghost = (page: Page, { time, patient }: Chosen) =>
  page.getByText(`${time} · ${patient}`, { exact: true })
/** O alerta da remarcação (o Next tem outro `role="alert"`, das rotas). */
const rescheduleAlert = (page: Page) =>
  page.getByRole('alert').filter({ hasText: 'remarcada' })

function menuLabels(page: Page): Promise<string[]> {
  return menuButtons(page).evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute('aria-label') ?? ''),
  )
}

async function center(locator: Locator): Promise<Point> {
  const box = await locator.boundingBox()
  expect(box).not.toBeNull()
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }
}

async function selectDay(page: Page, index: number) {
  await day(page, index).click()
  await expect(day(page, index)).toHaveAttribute('aria-pressed', 'true')
}

async function openWeek(page: Page, dayKey: string) {
  await page.goto(`/?semana=2026-12-14&dia=${dayKey}`)
  await expect(strip(page).getByRole('button')).toHaveCount(7)
  await expect(
    strip(page).getByRole('button', { name: /carregando/ }),
  ).toHaveCount(0)
  await expect(menuButtons(page).first()).toBeVisible()
}

/** Primeira linha, a partir de `from`, com o cursor de pegar. */
async function grabbableRow(page: Page, from = 0) {
  const total = await rows(page).count()
  for (let index = from; index < total; index += 1) {
    const row = rows(page).nth(index)
    const cursor = await row.evaluate((el) => getComputedStyle(el).cursor)
    if (cursor === 'grab') return { row, index }
  }
  return null
}

/** Onde pegar a linha: sobre o nome do paciente, longe do ⋯. */
async function handleOf(page: Page, chosen: Chosen): Promise<Locator> {
  const row = rows(page).filter({
    has: page.getByRole('button', { name: chosen.label, exact: true }),
  })
  return row.getByText(chosen.patient, { exact: true })
}

/** `start` casa com o encaixe da faixa, que desfaria um `nearest`. */
async function scrollStripTo(page: Page, index: number) {
  await day(page, index).evaluate((el) =>
    el.scrollIntoView({ inline: 'start', block: 'nearest' }),
  )
}

/** Aperta a linha com o mouse e anda o bastante para o arraste começar. */
async function startMouseDrag(page: Page, handle: Locator) {
  await handle.scrollIntoViewIfNeeded()
  const from = await center(handle)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 20, from.y - 10, { steps: 5 })
}

/**
 * Escolhe a consulta e o dia alvo: arrasta (com o mouse) cada linha que pode
 * ser pega, lê quais dias não dizem "Indisponível" e cancela com Esc. `wanted`
 * fixa o dia alvo.
 */
async function chooseDrag(page: Page, wanted?: number): Promise<Chosen> {
  const source = await strip(page)
    .getByRole('button')
    .evaluateAll((buttons) =>
      buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true'),
    )
  let found = await grabbableRow(page)
  while (found) {
    const button = found.row.getByRole('button', { name: MENU_BUTTON })
    const label = (await button.getAttribute('aria-label')) ?? ''
    const [, patient, time] =
      /^Ações da consulta de (.+) às (\d{2}:\d{2})/.exec(label) ?? []
    expect(patient, label).toBeTruthy()
    const chosen = { patient, time, label, source, target: -1 }

    await startMouseDrag(
      page,
      found.row.getByText(patient, { exact: true }).first(),
    )
    await expect(ghost(page, chosen)).toBeVisible()
    // O vizinho primeiro: no celular é o que aparece junto do dia de origem.
    const candidates = (
      wanted === undefined ? [source + 1, source - 1, 0, 1, 2, 3, 4] : [wanted]
    ).filter((i) => i >= 0 && i < SUNDAY && i !== source)
    let target: number | undefined
    for (const index of candidates) {
      if ((await day(page, index).getByText('Indisponível').count()) === 0) {
        target = index
        break
      }
    }
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(ghost(page, chosen)).toHaveCount(0)
    if (target !== undefined) return { ...chosen, target }
    found = await grabbableRow(page, found.index + 1)
  }
  throw new Error('Nenhuma consulta remarcável com dia alvo válido')
}

/** Quantas consultas com o mesmo ⋯ há num dia; volta ao dia de origem. */
async function countOn(page: Page, chosen: Chosen, index: number) {
  await selectDay(page, index)
  await expect(day(page, index)).not.toHaveAccessibleName(/carregando/)
  const count = (await menuLabels(page)).filter(
    (l) => l === chosen.label,
  ).length
  await selectDay(page, chosen.source)
  return count
}

/** O foco da D-19: o ⋯ que ficou no lugar, o anterior ou o título do card. */
async function expectFocusAfterLeaving(
  page: Page,
  before: readonly string[],
  chosen: Chosen,
) {
  const position = before.indexOf(chosen.label)
  const remaining = before.filter((_, i) => i !== position)
  if (remaining.length === 0) {
    await expect(
      page.getByRole('heading', { level: 2, name: /^Consultas · / }),
    ).toBeFocused()
    return
  }
  const next = Math.min(position, remaining.length - 1)
  await expect(menuButtons(page).nth(next)).toBeFocused()
}

/** Depois de soltar num dia válido (CA-261): sai da origem e chega ao alvo. */
async function expectRescheduled(
  page: Page,
  chosen: Chosen,
  before: readonly string[],
  countOnTarget: number,
) {
  await expect(menuButtons(page)).toHaveCount(before.length - 1)
  await expect(day(page, chosen.source)).toHaveAttribute('aria-pressed', 'true')
  await expectFocusAfterLeaving(page, before, chosen)
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: `Consulta de ${chosen.patient} remarcada para ` }),
  ).toContainText(`, ${chosen.time}.`)

  await selectDay(page, chosen.target)
  await expect(
    page.getByRole('button', { name: chosen.label, exact: true }),
  ).toHaveCount(countOnTarget + 1)
  await expect(
    rows(page)
      .filter({
        has: page.getByRole('button', { name: chosen.label, exact: true }),
      })
      .last(),
  ).toContainText('Aguardando confirmação')
}

async function expectNothingChanged(
  page: Page,
  before: { labels: string[]; days: string[] },
) {
  expect(await menuLabels(page)).toEqual(before.labels)
  expect(await dayNames(strip(page))).toEqual(before.days)
  await expect(
    page.getByRole('status').filter({ hasText: 'remarcada' }),
  ).toHaveCount(0)
}

async function snapshot(page: Page) {
  return {
    labels: await menuLabels(page),
    days: await dayNames(strip(page)),
  }
}

const selectedText = (page: Page) =>
  page.evaluate(() => window.getSelection()?.toString() ?? '')

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .analyze()
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({
      regra: v.id,
      impacto: v.impact,
      alvos: v.nodes.map((n) => n.target.join(' ')),
    }))
  expect(serious).toEqual([])
}

test.describe('mouse, 1280 px (CA-278)', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  test.beforeEach(async ({ page }) => {
    await openBusiestDay(page)
  })

  test('arrastar para outro dia remarca no mesmo horário, e o foco segue a D-19', async ({
    page,
  }) => {
    const chosen = await chooseDrag(page)
    const countOnTarget = await countOn(page, chosen, chosen.target)
    const before = await menuLabels(page)

    await startMouseDrag(page, await handleOf(page, chosen))
    const to = await center(day(page, chosen.target))
    await page.mouse.move(to.x, to.y, { steps: 12 })
    await expect(day(page, chosen.target)).toContainText('Soltar aqui')
    await page.mouse.up()

    await expectRescheduled(page, chosen, before, countOnTarget)
    await expect(ghost(page, chosen)).toHaveCount(0)
  })

  test('soltar num dia "Indisponível" mostra o alerta com "Revisar" e nada muda', async ({
    page,
  }) => {
    const chosen = await chooseDrag(page)
    const before = await snapshot(page)

    await startMouseDrag(page, await handleOf(page, chosen))
    const to = await center(day(page, SUNDAY))
    await page.mouse.move(to.x, to.y, { steps: 12 })
    await expect(day(page, SUNDAY)).toContainText('Indisponível')
    await page.mouse.up()

    await expect(rescheduleAlert(page)).toHaveText(
      `A consulta de ${chosen.patient} não foi remarcada para dom, 20 dez, ${chosen.time}. A clínica não atende aos domingos. Escolha outro dia.`,
    )
    await expect(
      page.getByRole('button', {
        name: `Revisar remarcação de ${chosen.patient}`,
      }),
    ).toBeVisible()
    await expectNothingChanged(page, before)
  })

  test('Esc no meio do arraste cancela, mesmo soltando depois num dia válido', async ({
    page,
  }) => {
    const chosen = await chooseDrag(page)
    const before = await snapshot(page)

    await startMouseDrag(page, await handleOf(page, chosen))
    const to = await center(day(page, chosen.target))
    await page.mouse.move(to.x, to.y, { steps: 12 })
    await page.keyboard.press('Escape')
    await expect(ghost(page, chosen)).toHaveCount(0)
    await expect(strip(page).getByText('Soltar aqui')).toHaveCount(0)
    await expect(strip(page).getByText('Indisponível')).toHaveCount(0)
    await page.mouse.up()

    await expect(rescheduleAlert(page)).toHaveCount(0)
    await expectNothingChanged(page, before)
  })

  test('o arraste não seleciona texto nem alarga a página', async ({
    page,
  }) => {
    const chosen = await chooseDrag(page)

    await startMouseDrag(page, await handleOf(page, chosen))
    await page.mouse.move(1275, 400, { steps: 20 })
    expect(await selectedText(page)).toBe('')
    await expectNoHorizontalScroll(page)
    await page.mouse.up()

    expect(await selectedText(page)).toBe('')
  })

  test('o axe não acha violação séria durante o arraste nem depois', async ({
    page,
  }) => {
    const chosen = await chooseDrag(page)

    await startMouseDrag(page, await handleOf(page, chosen))
    const to = await center(day(page, chosen.target))
    await page.mouse.move(to.x, to.y, { steps: 12 })
    await expect(day(page, chosen.target)).toContainText('Soltar aqui')
    await expectNoSeriousViolations(page)
    await page.mouse.up()

    await expect(
      page.getByRole('status').filter({ hasText: 'remarcada' }),
    ).toBeVisible()
    await expectNoSeriousViolations(page)
  })
})

/** Um dedo, por eventos de toque do Chromium. */
async function finger(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page)
  let at: Point = { x: 0, y: 0 }
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd') =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: at.x, y: at.y, id: 0 }],
    })
  return {
    async down(point: Point) {
      at = point
      await send('touchStart')
    },
    async move(to: Point, steps = 8) {
      const from = at
      for (let step = 1; step <= steps; step += 1) {
        at = {
          x: from.x + ((to.x - from.x) * step) / steps,
          y: from.y + ((to.y - from.y) * step) / steps,
        }
        await send('touchMove')
      }
    },
    async up() {
      await send('touchEnd')
    },
  }
}

/** Toca na linha e segura parado até o arraste começar. */
async function holdRow(page: Page, chosen: Chosen) {
  const touch = await finger(page)
  await touch.down(await center(await handleOf(page, chosen)))
  await page.waitForTimeout(HOLD_MS)
  return touch
}

/** Deixa a faixa no alto da janela, com o dia alvo à vista e a lista logo abaixo. */
async function showStripAndList(page: Page, chosen: Chosen) {
  await strip(page).evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await scrollStripTo(page, chosen.target)
  await expect(day(page, chosen.target)).toBeInViewport({ ratio: 0.9 })
  await expect(await handleOf(page, chosen)).toBeInViewport()
}

test.describe('toque, 375 px (CA-279)', () => {
  test.use({
    viewport: { width: 375, height: 667 },
    hasTouch: true,
    isMobile: true,
  })

  test.beforeEach(async ({ page }) => {
    await openBusiestDay(page)
  })

  test('segurar 400 ms, deslizar até outro dia e soltar remarca', async ({
    page,
  }) => {
    const chosen = await chooseDrag(page)
    const countOnTarget = await countOn(page, chosen, chosen.target)
    const before = await menuLabels(page)
    await showStripAndList(page, chosen)
    const scrollY = await page.evaluate(() => window.scrollY)

    const touch = await holdRow(page, chosen)
    await expect(
      ghost(page, chosen),
      'fantasma depois de segurar 400 ms',
    ).toBeVisible()
    await touch.move(await center(day(page, chosen.target)))
    await expect(day(page, chosen.target)).toContainText('Soltar aqui')
    await expectNoHorizontalScroll(page)
    await touch.up()

    await expect(menuButtons(page)).toHaveCount(before.length - 1)
    // O foco vai para o ⋯ sem a página pular (D-66, item 4).
    // A linha sai da lista ao soltar e o documento pode encolher: o navegador
    // limita o scrollY ao novo máximo. O que importa é a página não ter pulado.
    const maxScrollY = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    )
    expect(await page.evaluate(() => window.scrollY)).toBe(
      Math.min(scrollY, maxScrollY),
    )
    await expectRescheduled(page, chosen, before, countOnTarget)
  })

  test('deslizar sem segurar rola a página e não remarca', async ({ page }) => {
    const chosen = await chooseDrag(page)
    await showStripAndList(page, chosen)
    await page.evaluate(() => window.scrollTo(0, 0))
    const before = await snapshot(page)
    const from = await center(await handleOf(page, chosen))

    const touch = await finger(page)
    await touch.down(from)
    await touch.move({ x: from.x, y: from.y - 200 }, 10)
    await expect(ghost(page, chosen)).toHaveCount(0)
    await touch.up()

    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(0)
    await expect(rescheduleAlert(page)).toHaveCount(0)
    await expectNothingChanged(page, before)
  })

  test('deslizar na horizontal sobre a faixa continua rolando a faixa', async ({
    page,
  }) => {
    await strip(page).evaluate((el) => {
      el.scrollLeft = 0
    })
    const box = (await strip(page).boundingBox())!
    const y = box.y + box.height / 2

    const touch = await finger(page)
    await touch.down({ x: 320, y })
    await touch.move({ x: 60, y }, 10)
    await touch.up()

    await expect
      .poll(() => strip(page).evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(0)
  })

  test('segurar e soltar sem mover não muda nada, não seleciona texto nem abre menu do sistema', async ({
    page,
  }) => {
    const chosen = await chooseDrag(page)
    await showStripAndList(page, chosen)
    const before = await snapshot(page)
    // Conta só o menu de contexto que a tela deixou passar.
    await page.evaluate(() => {
      document.documentElement.dataset.menus = '0'
      window.addEventListener('contextmenu', (event) => {
        if (event.defaultPrevented) return
        const root = document.documentElement
        root.dataset.menus = String(Number(root.dataset.menus) + 1)
      })
    })

    const touch = await holdRow(page, chosen)
    await expect(
      ghost(page, chosen),
      'fantasma depois de segurar 400 ms',
    ).toBeVisible()
    // Além do tempo do toque longo do sistema.
    await page.waitForTimeout(500)
    await touch.up()

    await expect(ghost(page, chosen)).toHaveCount(0)
    expect(await selectedText(page)).toBe('')
    await expect(page.locator('html')).toHaveAttribute('data-menus', '0')
    await expect(rescheduleAlert(page)).toHaveCount(0)
    await expectNothingChanged(page, before)
  })

  test('com o arraste começado, o dedo não rola a página', async ({ page }) => {
    const chosen = await chooseDrag(page)
    await showStripAndList(page, chosen)
    const scrollY = await page.evaluate(() => window.scrollY)
    const from = await center(await handleOf(page, chosen))

    const touch = await holdRow(page, chosen)
    await expect(
      ghost(page, chosen),
      'fantasma depois de segurar 400 ms',
    ).toBeVisible()
    // Longe das bordas, para não ligar a rolagem automática.
    await touch.move({ x: from.x, y: Math.max(from.y - 150, 100) }, 10)
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollY)
    await touch.up()
  })
})

test.describe('rolagem automática, 375×560 px (CA-280)', () => {
  test.use({
    viewport: { width: 375, height: 560 },
    hasTouch: true,
    isMobile: true,
  })

  test('perto da borda de cima a página rola até a faixa e para ao sair da borda', async ({
    page,
  }) => {
    await openBusiestDay(page)
    const chosen = await chooseDrag(page)
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    )
    const start = await page.evaluate(() => window.scrollY)
    const top = (await strip(page).boundingBox())!.y
    expect(top, 'a faixa começa fora da vista, ao menos em parte').toBeLessThan(
      0,
    )

    const touch = await holdRow(page, chosen)
    await expect(
      ghost(page, chosen),
      'fantasma depois de segurar 400 ms',
    ).toBeVisible()
    await touch.move({ x: 180, y: 20 })

    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeLessThan(start)
    await expect(strip(page)).toBeInViewport({ ratio: 1 })

    await touch.move({ x: 180, y: 300 })
    const stopped = await page.evaluate(() => window.scrollY)
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => window.scrollY)).toBe(stopped)
    await touch.up()
  })

  test('perto da borda direita a faixa rola até o sábado, e soltar nele remarca', async ({
    page,
  }) => {
    await openWeek(page, '2026-12-16')
    const chosen = await chooseDrag(page, SATURDAY)
    const countOnTarget = await countOn(page, chosen, SATURDAY)
    const before = await menuLabels(page)
    await strip(page).evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await strip(page).evaluate((el) => {
      el.scrollLeft = 0
    })
    await expect(day(page, SATURDAY)).not.toBeInViewport()

    const touch = await holdRow(page, chosen)
    await expect(
      ghost(page, chosen),
      'fantasma depois de segurar 400 ms',
    ).toBeVisible()
    const box = (await strip(page).boundingBox())!
    await touch.move({ x: box.x + box.width - 20, y: box.y + box.height / 2 })
    await expect(day(page, SATURDAY)).toBeInViewport({ ratio: 0.9 })
    // Com o dedo ainda na borda a faixa segue andando depois de o sábado
    // aparecer: o dedo volta ao centro atual do sábado até ele virar o alvo.
    await expect
      .poll(async () => {
        await touch.move(await center(day(page, SATURDAY)))
        return day(page, SATURDAY).innerText()
      })
      .toContain('Soltar aqui')
    await touch.up()

    await expectRescheduled(page, chosen, before, countOnTarget)
  })
})
