/**
 * Grade de horários no celular, abaixo de 760 px (história 07, G-T14): um dia
 * por vez escolhido na faixa de dias (CA-336), arraste só dentro do dia, por
 * toque e por mouse (CA-337, D-76), e busca e vazio do dia (CA-338). Relógio
 * fixo em ./fixtures; consultas e horários escolhidos em tempo de execução.
 *
 * O toque usa eventos do Chromium (CDP `Input.dispatchTouchEvent`), como em
 * arrastar.spec.ts.
 */
import type { CDPSession, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  HALF_SLOT,
  WEEK,
  blockAt,
  blockButtons,
  blockNames,
  box,
  column,
  columns,
  draggable,
  expectGridUnchanged,
  expectTopAt,
  freeTime,
  grabPoint,
  gridSnapshot,
  hourLabel,
  moveTo,
  readBlocks,
  shortDay,
  slotPoint,
  startDrag,
  type Block,
  type Point,
} from './grade-helpers'
import { dayNames, expectNoHorizontalScroll } from './helpers'

const TOUCH = 44
/** Segurar do toque é de 400 ms (D-76, item 3), com folga. */
const HOLD_MS = 550
const FRIDAY = 18
const SUNDAY = 20
const FREE_TIMES = ['16:30', '11:30', '09:30', '12:30', '17:00']

const strip = (page: Page) =>
  page.getByRole('group', { name: 'Dias da semana' })
const stripDay = (page: Page, day: number) =>
  strip(page).getByRole('button', {
    name: new RegExp(`\\b${day} de dezembro`),
  })
const dayTitle = (page: Page, day: number) =>
  page.getByRole('heading', {
    level: 2,
    name: `Horários · ${shortDay(day)}`,
    exact: true,
  })
const urlDay = (page: Page) => new URL(page.url()).searchParams.get('dia')

/** Abre a grade num dia e espera o layout de um dia só. */
async function openDayGrid(page: Page, day = FRIDAY) {
  await page.goto(`/?semana=${WEEK}&dia=2026-12-${day}&visao=horarios`)
  await expect(dayTitle(page, day)).toBeVisible()
  await expect(
    strip(page).getByRole('button', { name: /carregando/ }),
  ).toHaveCount(0)
}

/** Quantas consultas a faixa diz que o dia tem (sem as canceladas, D-13). */
async function stripCount(page: Page, day: number): Promise<number> {
  const names = await dayNames(strip(page))
  const name = names[day - 14]
  return Number(/, (\d+) consultas?/.exec(name)?.[1] ?? 0)
}

for (const width of [320, 375]) {
  test.describe(`${width} px: um dia por vez (CA-336)`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('a página não rola na horizontal', async ({ page }) => {
      await openDayGrid(page)

      await expectNoHorizontalScroll(page)
    })

    test('os três botões de visão têm a mesma largura e 44 px de altura', async ({
      page,
    }) => {
      await openDayGrid(page)
      const group = page.getByRole('group', { name: 'Visão da agenda' })
      const boxes = []
      for (const name of ['Semana', 'Horários', 'Mês']) {
        boxes.push(await box(group.getByRole('button', { name, exact: true })))
      }

      for (const each of boxes) {
        expect(Math.abs(each.width - boxes[0].width)).toBeLessThanOrEqual(1.5)
        expect(each.height).toBeGreaterThanOrEqual(TOUCH)
      }
    })

    test('a faixa de dias fica acima da grade, com a sexta selecionada', async ({
      page,
    }) => {
      await openDayGrid(page)

      await expect(strip(page).getByRole('button')).toHaveCount(7)
      await expect(stripDay(page, FRIDAY)).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect((await box(strip(page))).y).toBeLessThan(
        (await box(dayTitle(page, FRIDAY))).y,
      )
    })

    test('há uma coluna só, a da sexta, com os blocos da sexta', async ({
      page,
    }) => {
      await openDayGrid(page)

      await expect(columns(page)).toHaveCount(1)
      await expect(column(page, FRIDAY)).toBeVisible()
      const blocks = await readBlocks(page)
      expect(blocks.length).toBeGreaterThan(0)
      expect(blocks.filter((b) => b.day !== FRIDAY)).toEqual([])
    })

    test('faixas e blocos de 30 minutos têm 48 px de altura', async ({
      page,
    }) => {
      await openDayGrid(page)
      const first = await box(hourLabel(page, '08:00'))
      const second = await box(hourLabel(page, '08:30'))
      const short = draggable(await readBlocks(page), 30)

      expect(second.y - first.y).toBeGreaterThanOrEqual(48)
      expect(
        (await box(blockAt(page, short, FRIDAY, short.time))).height,
      ).toBeGreaterThanOrEqual(48)
    })
  })
}

test.describe('trocar de dia no celular (CA-336)', () => {
  test.use({ viewport: { width: 375, height: 800 } })

  test('a linha de "agora" aparece na coluna de hoje', async ({ page }) => {
    // O relógio do fixture é 07:00, antes da primeira faixa.
    await page.clock.setSystemTime(new Date('2026-12-14T13:00:00.000Z'))
    await openDayGrid(page, 14)

    // A linha é `aria-hidden`: só o atributo de dados a identifica.
    await expect(page.locator('[data-schedule-now]')).toBeVisible()
  })

  test('tocar noutro dia da faixa muda a URL e a coluna', async ({ page }) => {
    await openDayGrid(page)
    const onWednesday = await stripCount(page, 16)

    await stripDay(page, 16).click()

    await expect(dayTitle(page, 16)).toBeVisible()
    expect(urlDay(page)).toBe('2026-12-16')
    await expect(columns(page)).toHaveCount(1)
    const blocks = await readBlocks(page)
    expect(blocks.filter((b) => b.day !== 16)).toEqual([])
    expect(blocks.filter((b) => b.status !== 'Cancelada')).toHaveLength(
      onWednesday,
    )
  })

  test('a região viva anuncia o total do dia', async ({ page }) => {
    await openDayGrid(page)
    await stripDay(page, 16).click()
    await expect(dayTitle(page, 16)).toBeVisible()
    const total = await blockButtons(page).count()

    await expect(
      page.getByText(`${total} consultas em quarta, 16 de dezembro`, {
        exact: true,
      }),
    ).toHaveCount(1)
  })

  test('Voltar do navegador volta para o dia anterior', async ({ page }) => {
    await openDayGrid(page)
    await stripDay(page, 16).click()
    await expect(dayTitle(page, 16)).toBeVisible()

    await page.goBack()

    await expect(dayTitle(page, FRIDAY)).toBeVisible()
    await expect(stripDay(page, FRIDAY)).toHaveAttribute('aria-pressed', 'true')
  })
})

test.describe('corte de 760 px (D-76)', () => {
  test('759 px mostra um dia, e 760 px mostra os sete', async ({ page }) => {
    await page.setViewportSize({ width: 759, height: 800 })
    await openDayGrid(page)
    await expect(columns(page)).toHaveCount(1)

    await page.setViewportSize({ width: 760, height: 800 })

    await expect(columns(page)).toHaveCount(7)
    await expect(strip(page)).toHaveCount(0)
    await expectNoHorizontalScroll(page)
  })
})

test.describe('busca e vazio do dia (CA-338)', () => {
  test.use({ viewport: { width: 375, height: 800 } })

  /** Uma consulta da sexta cujo paciente não aparece na quarta. */
  async function fridayOnlyPatient(page: Page) {
    await openDayGrid(page)
    const friday = await readBlocks(page)
    await stripDay(page, 16).click()
    await expect(dayTitle(page, 16)).toBeVisible()
    const wednesday = new Set((await readBlocks(page)).map((b) => b.patient))
    const found = friday.find((b) => !wednesday.has(b.patient))!
    expect(found, 'paciente só da sexta').toBeDefined()
    return found
  }

  test('buscar um paciente de outro dia mostra o vazio do dia, com "Limpar filtros"', async ({
    page,
  }) => {
    const other = await fridayOnlyPatient(page)

    await page.getByLabel('Buscar paciente').fill(other.patient)

    await expect(blockButtons(page)).toHaveCount(0)
    await expect(
      page.getByText(`Nenhuma consulta para “${other.patient}”`, {
        exact: true,
      }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Limpar filtros' }),
    ).toBeVisible()
  })

  test('com a busca ativa, tocar no dia do paciente mostra o bloco dele', async ({
    page,
  }) => {
    const other = await fridayOnlyPatient(page)
    await page.getByLabel('Buscar paciente').fill(other.patient)

    await stripDay(page, FRIDAY).click()

    await expect(blockAt(page, other, FRIDAY, other.time)).toBeVisible()
  })

  test('o domingo vazio diz que a clínica não atende, como na lista', async ({
    page,
  }) => {
    await openDayGrid(page, SUNDAY)

    await expect(
      page.getByText('A clínica não atende neste dia.', { exact: true }),
    ).toBeVisible()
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

/** Uma consulta de 30 min da sexta e um horário livre no mesmo dia. */
async function pickInDay(page: Page) {
  const blocks = await readBlocks(page)
  const moved = draggable(blocks, 30)
  return { moved, time: freeTime(blocks, moved, FRIDAY, FREE_TIMES) }
}

const preview = (page: Page, time: string, block: Block) =>
  page.getByText(`${time} · ${block.patient}`, { exact: true })

async function expectMovedInDay(page: Page, moved: Block, time: string) {
  const target = blockAt(page, moved, FRIDAY, time)
  await expect(target).toContainText('Salvando…')
  await expectTopAt(page, target, time)
  await expect(
    page.getByRole('status').filter({ hasText: 'remarcada' }),
  ).toContainText(
    `Consulta de ${moved.patient} remarcada para ${shortDay(FRIDAY)}, ${time}.`,
  )
  expect(urlDay(page)).toBe('2026-12-18')
}

test.describe('arraste por toque, 375 px (CA-337)', () => {
  // Altos o bastante para o dia inteiro caber sem ligar a rolagem automática.
  test.use({
    viewport: { width: 375, height: 1600 },
    hasTouch: true,
    isMobile: true,
  })

  test.beforeEach(async ({ page }) => {
    await openDayGrid(page)
  })

  test('segurar 400 ms e deslizar para baixo muda só o horário', async ({
    page,
  }) => {
    const { moved, time } = await pickInDay(page)
    const source = blockAt(page, moved, FRIDAY, moved.time)

    const touch = await finger(page)
    await touch.down(await grabPoint(source))
    await page.waitForTimeout(HOLD_MS)
    await touch.move(await slotPoint(page, FRIDAY, time))
    await expect(preview(page, time, moved)).toBeVisible()
    await touch.up()

    await expectMovedInDay(page, moved, time)
  })

  test('soltar sobre a faixa de dias não muda nada', async ({ page }) => {
    const { moved } = await pickInDay(page)
    const before = await gridSnapshot(page)
    const source = blockAt(page, moved, FRIDAY, moved.time)
    const stripButton = await box(stripDay(page, FRIDAY))

    const touch = await finger(page)
    const from = await grabPoint(source)
    await touch.down(from)
    await page.waitForTimeout(HOLD_MS)
    // De lado, até a faixa de dias.
    await touch.move({ x: from.x - 100, y: from.y })
    await touch.move({ x: stripButton.x - 20, y: stripButton.y + 20 })
    await expect(strip(page).getByText('Soltar aqui')).toHaveCount(0)
    await touch.up()

    await expectGridUnchanged(page, before)
  })

  test('toque curto abre o menu, com itens de 44 px', async ({ page }) => {
    const { moved } = await pickInDay(page)

    await blockAt(page, moved, FRIDAY, moved.time).tap()

    await expect(page.getByRole('menu')).toBeVisible()
    for (const item of await page.getByRole('menuitem').all()) {
      expect((await box(item)).height).toBeGreaterThanOrEqual(TOUCH)
    }
  })
})

test.describe('toque e rolagem, 375×600 px (CA-337)', () => {
  test.use({
    viewport: { width: 375, height: 600 },
    hasTouch: true,
    isMobile: true,
  })

  /** Deixa o bloco no meio da janela. */
  async function centerBlock(page: Page) {
    await openDayGrid(page)
    const { moved } = await pickInDay(page)
    const source = blockAt(page, moved, FRIDAY, moved.time)
    await source.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    return { moved, source }
  }

  const scrollY = (page: Page) => page.evaluate(() => window.scrollY)

  test('deslizar sem segurar rola a página e não remarca', async ({ page }) => {
    const { source } = await centerBlock(page)
    const before = await gridSnapshot(page)
    const start = await scrollY(page)

    const touch = await finger(page)
    const from = await grabPoint(source)
    await touch.down(from)
    await touch.move({ x: from.x, y: from.y - 200 }, 10)
    await touch.up()

    await expect.poll(() => scrollY(page)).toBeGreaterThan(start)
    await expectGridUnchanged(page, before)
  })

  test('perto da borda de baixo a página rola, e para quando o dedo sai dela', async ({
    page,
  }) => {
    const { source } = await centerBlock(page)
    const maximum = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    )
    // Bloco no meio da janela e ao menos 80 px de página ainda por rolar.
    const top = (await box(source)).y + (await scrollY(page))
    await page.evaluate(
      (y) => window.scrollTo(0, y),
      Math.max(0, Math.min(top - 300, maximum - 80)),
    )
    const start = await scrollY(page)
    expect(maximum - start, 'precisa sobrar página para rolar').toBeGreaterThan(
      50,
    )
    expect((await box(source)).y, 'bloco fora da borda de baixo').toBeLessThan(
      500,
    )

    const touch = await finger(page)
    await touch.down(await grabPoint(source))
    await page.waitForTimeout(HOLD_MS)
    await touch.move({ x: 200, y: 590 })
    await expect.poll(() => scrollY(page)).toBeGreaterThan(start + 30)

    await touch.move({ x: 200, y: 300 })
    const stopped = await scrollY(page)
    await page.waitForTimeout(300)
    expect(await scrollY(page)).toBe(stopped)
    await touch.up()
  })
})

test.describe('arraste com o mouse na janela estreita (D-76)', () => {
  test.use({ viewport: { width: 375, height: 1600 } })

  test.beforeEach(async ({ page }) => {
    await openDayGrid(page)
  })

  test('muda o horário dentro do dia mostrado', async ({ page }) => {
    const { moved, time } = await pickInDay(page)

    await startDrag(page, blockAt(page, moved, FRIDAY, moved.time))
    await moveTo(page, await slotPoint(page, FRIDAY, time, HALF_SLOT))
    await page.mouse.up()

    await expectMovedInDay(page, moved, time)
  })

  test('a faixa de dias não é alvo: soltar noutro dia dela não remarca', async ({
    page,
  }) => {
    const { moved } = await pickInDay(page)
    const names = await blockNames(page)
    const stripButton = await box(stripDay(page, 17))

    await startDrag(page, blockAt(page, moved, FRIDAY, moved.time))
    await moveTo(page, {
      x: stripButton.x + stripButton.width / 2,
      y: stripButton.y + stripButton.height / 2,
    })
    await expect(strip(page).getByText('Soltar aqui')).toHaveCount(0)
    await expect(strip(page).getByText('Indisponível')).toHaveCount(0)
    await page.mouse.up()

    await expect(stripDay(page, FRIDAY)).toHaveAttribute('aria-pressed', 'true')
    expect(await blockNames(page)).toEqual(names)
  })
})
