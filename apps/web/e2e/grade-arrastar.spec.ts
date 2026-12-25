/**
 * Grade de horários no desktop, no navegador (história 07, G-T16): arrastar
 * com o mouse (CA-322 a CA-333), estrutura e anúncios (CA-339, CA-340) e axe
 * (CA-341). Relógio fixo em ./fixtures (segunda 14/12/2026, 07:00 em São
 * Paulo), então a semana inteira está no futuro. O toque (CA-337) fica em
 * grade-celular.spec.ts.
 *
 * Os 1600 px de altura deixam a grade inteira (960 px) na janela, longe das
 * bordas que ligam a rolagem automática.
 */
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  BLOCK_NAME,
  HALF_SLOT,
  blockAt,
  blockButtons,
  box,
  canBeDragged,
  column,
  columns,
  draggable,
  expectGridUnchanged,
  expectNoSeriousViolations,
  expectTopAt,
  freeTime,
  gridSnapshot,
  hourLabel,
  moveTo,
  openWeekGrid,
  readBlocks,
  shortDay,
  slotPoint,
  startDrag,
  type Block,
} from './grade-helpers'
import { expectNoHorizontalScroll } from './helpers'

test.use({ viewport: { width: 1280, height: 1600 } })

const SATURDAY = 19
const SUNDAY = 20
const TIMES = ['10:00', '11:00', '09:00', '16:00', '13:00']

test.beforeEach(async ({ page }) => {
  await openWeekGrid(page)
})

const rescheduledNotice = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'remarcada' })
const refusal = (page: Page) =>
  page.getByRole('alert').filter({ hasText: 'remarcada' })
const preview = (page: Page, time: string, block: Block) =>
  page.getByText(`${time} · ${block.patient}`, { exact: true })
const selectedText = (page: Page) =>
  page.evaluate(() => window.getSelection()?.toString() ?? '')

const sourceOf = (page: Page, block: Block) =>
  blockAt(page, block, block.day, block.time)

/** Uma consulta de 30 min e um horário livre no sábado. */
async function pickForSaturday(page: Page) {
  const blocks = await readBlocks(page)
  const moved = draggable(
    blocks.filter((b) => b.day !== SATURDAY),
    30,
  )
  return { blocks, moved, time: freeTime(blocks, moved, SATURDAY, TIMES) }
}

async function dragTo(page: Page, block: Block, day: number, time: string) {
  await startDrag(page, sourceOf(page, block))
  await moveTo(page, await slotPoint(page, day, time))
  await page.mouse.up()
}

test.describe('arrastar com o mouse (CA-322 a CA-332, CA-341)', () => {
  test('arrastar para o sábado muda o dia e o horário na hora, salva e continua lá depois de buscar a semana de novo', async ({
    page,
  }) => {
    const { blocks, moved, time } = await pickForSaturday(page)
    const url = page.url()
    const onSource = blocks.filter((b) => b.day === moved.day).length
    const onTarget = blocks.filter((b) => b.day === SATURDAY).length

    await dragTo(page, moved, SATURDAY, time)

    const target = blockAt(page, moved, SATURDAY, time)
    await expect(target).toContainText('Salvando…')
    await expectTopAt(page, target, time)
    await expect(target).toBeFocused()
    await expect(sourceOf(page, moved)).toHaveCount(0)
    await expect(blockButtons(column(page, moved.day))).toHaveCount(
      onSource - 1,
    )
    await expect(blockButtons(column(page, SATURDAY))).toHaveCount(onTarget + 1)
    expect(page.url()).toBe(url)

    await expect(rescheduledNotice(page)).toContainText(
      `Consulta de ${moved.patient} remarcada para ${shortDay(SATURDAY)}, ${time}.`,
    )
    await expect(target).toContainText(`Aguardando · ${moved.professional}`)
    await expect(page.getByRole('menu')).toHaveCount(0)

    await page.getByRole('button', { name: 'Próxima semana' }).click()
    await expect(
      page.getByRole('heading', { name: 'Horários · 21 dez – 27 dez' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Semana anterior' }).click()
    await expect(target).toBeVisible()
    await expectTopAt(page, target, time)
    await expect(sourceOf(page, moved)).toHaveCount(0)
  })

  test('arrastar dentro do mesmo dia muda só o horário', async ({ page }) => {
    const blocks = await readBlocks(page)
    const moved = draggable(blocks, 30)
    const time = freeTime(blocks, moved, moved.day, [
      '16:30',
      '11:30',
      '09:30',
      '13:00',
    ])
    const count = blocks.filter((b) => b.day === moved.day).length

    await dragTo(page, moved, moved.day, time)

    await expectTopAt(page, blockAt(page, moved, moved.day, time), time)
    await expect(blockButtons(column(page, moved.day))).toHaveCount(count)
    await expect(rescheduledNotice(page)).toContainText(
      `${shortDay(moved.day)}, ${time}.`,
    )
  })

  test('o ponto pego se mantém: pego na segunda meia hora, o topo cai meia hora acima do ponteiro', async ({
    page,
  }) => {
    const blocks = await readBlocks(page)
    const moved = draggable(blocks, 60)
    const time = freeTime(blocks, moved, SATURDAY, ['08:30', '13:30', '15:30'])
    const pointer = { '08:30': '09:00', '13:30': '14:00', '15:30': '16:00' }[
      time
    ]!

    await startDrag(page, sourceOf(page, moved), 48 + HALF_SLOT)
    await moveTo(page, await slotPoint(page, SATURDAY, pointer))
    await page.mouse.up()

    await expectTopAt(page, blockAt(page, moved, SATURDAY, time), time)
    await expect(rescheduledNotice(page)).toContainText(
      `${shortDay(SATURDAY)}, ${time}.`,
    )
  })

  test('durante o arraste, a prévia mostra o novo horário ou "Indisponível", e some ao soltar', async ({
    page,
  }) => {
    const { moved, time } = await pickForSaturday(page)
    const before = await gridSnapshot(page)

    await startDrag(page, sourceOf(page, moved))
    await moveTo(page, await slotPoint(page, SATURDAY, time))
    await expect(preview(page, time, moved)).toBeVisible()
    const shown = await box(preview(page, time, moved))
    const label = await box(hourLabel(page, time))
    expect(Math.abs(shown.y - label.y)).toBeLessThanOrEqual(6)

    await moveTo(page, await slotPoint(page, SUNDAY, '10:00'))
    await expect(page.getByText('Indisponível', { exact: true })).toBeVisible()
    await expect(preview(page, time, moved)).toHaveCount(0)
    // Durante o arraste os nomes dos blocos e das colunas não mudam.
    expect(await gridSnapshot(page)).toEqual(before)

    await page.keyboard.press('Escape')
    await expect(page.getByText('Indisponível', { exact: true })).toHaveCount(0)
    await page.mouse.up()
  })

  test('soltar no domingo não muda nada e mostra o alerta com "Revisar"', async ({
    page,
  }) => {
    const moved = draggable(await readBlocks(page), 30)
    const before = await gridSnapshot(page)

    await dragTo(page, moved, SUNDAY, '10:00')

    await expect(refusal(page)).toHaveText(
      `A consulta de ${moved.patient} não foi remarcada para ${shortDay(SUNDAY)}, 10:00. A clínica não atende aos domingos. Escolha outro dia.`,
    )
    await expect(
      page.getByRole('button', {
        name: `Revisar remarcação de ${moved.patient}`,
      }),
    ).toBeVisible()
    await expectGridUnchanged(page, before)
  })

  test('soltar sobre outra consulta do mesmo profissional recusa por conflito', async ({
    page,
  }) => {
    const blocks = await readBlocks(page)
    const moved = draggable(blocks, 30)
    const other = blocks.find(
      (b) =>
        b.name !== moved.name &&
        b.professional === moved.professional &&
        b.status !== 'Cancelada' &&
        /:(00|30)$/.test(b.time) &&
        b.time <= '17:30',
    )!
    expect(other, 'outra consulta do mesmo profissional').toBeDefined()
    const before = await gridSnapshot(page)

    await dragTo(page, moved, other.day, other.time)

    await expect(refusal(page)).toContainText(
      `${moved.professional} já tem uma consulta das ${other.time} às ${other.end} neste dia.`,
    )
    await expectGridUnchanged(page, before)
  })

  test('Esc antes de soltar não muda nada nem abre o menu', async ({
    page,
  }) => {
    const { moved, time } = await pickForSaturday(page)
    const before = await gridSnapshot(page)

    await startDrag(page, sourceOf(page, moved))
    await moveTo(page, await slotPoint(page, SATURDAY, time))
    await expect(preview(page, time, moved)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(preview(page, time, moved)).toHaveCount(0)
    await page.mouse.up()

    await expect(refusal(page)).toHaveCount(0)
    await expectGridUnchanged(page, before)
  })

  test('soltar sobre os filtros não muda nada', async ({ page }) => {
    const moved = draggable(await readBlocks(page), 30)
    const before = await gridSnapshot(page)
    const filter = await box(page.getByLabel('Buscar paciente'))

    await startDrag(page, sourceOf(page, moved))
    await moveTo(page, { x: filter.x + 10, y: filter.y + 10 })
    await page.mouse.up()

    await expect(refusal(page)).toHaveCount(0)
    await expectGridUnchanged(page, before)
  })

  test('consulta cancelada não se arrasta', async ({ page }) => {
    const cancelled = (await readBlocks(page)).find(
      (b) => b.status === 'Cancelada',
    )!
    expect(cancelled, 'o seed precisa de uma cancelada').toBeDefined()
    // Um horário diferente do dela: o título da prévia não se confunde.
    const time = cancelled.time === '10:00' ? '11:00' : '10:00'
    const before = await gridSnapshot(page)

    await startDrag(page, sourceOf(page, cancelled))
    await moveTo(page, await slotPoint(page, SATURDAY, time))
    await expect(preview(page, time, cancelled)).toHaveCount(0)
    await page.mouse.up()

    await expectGridUnchanged(page, before)
  })

  test('clique sem arrastar abre o menu do bloco', async ({ page }) => {
    const moved = draggable(await readBlocks(page), 30)

    await sourceOf(page, moved).click()

    await expect(page.getByRole('menu')).toBeVisible()
    await expect(sourceOf(page, moved)).toHaveAttribute('aria-expanded', 'true')
  })

  test('o arraste não seleciona texto nem alarga a página', async ({
    page,
  }) => {
    const { moved, time } = await pickForSaturday(page)

    await startDrag(page, sourceOf(page, moved))
    await page.mouse.move(1275, 700, { steps: 20 })
    expect(await selectedText(page)).toBe('')
    await expectNoHorizontalScroll(page)
    await moveTo(page, await slotPoint(page, SATURDAY, time))
    await page.mouse.up()

    await expect(rescheduledNotice(page)).toBeVisible()
    expect(await selectedText(page)).toBe('')
  })
})

test.describe('estrutura e anúncios (CA-339, CA-340)', () => {
  test('a grade não é role="grid": são 7 dias com título e uma lista só nos dias com consulta', async ({
    page,
  }) => {
    const blocks = await readBlocks(page)

    await expect(page.getByRole('grid')).toHaveCount(0)
    await expect(columns(page)).toHaveCount(7)
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(7)
    for (let day = 14; day <= 20; day += 1) {
      const count = blocks.filter((b) => b.day === day).length
      await expect(column(page, day).getByRole('list')).toHaveCount(
        count > 0 ? 1 : 0,
      )
      await expect(column(page, day).getByRole('listitem')).toHaveCount(count)
    }
    // Horas fora da leitura.
    const tree = await page.getByRole('main').ariaSnapshot()
    expect(tree).not.toMatch(/(text|paragraph): "?08:00/)
  })

  test('o total anunciado é o da semana', async ({ page }) => {
    const total = (await readBlocks(page)).length

    await expect(
      page.getByText(`${total} consultas na semana de 14 a 20 de dezembro`, {
        exact: true,
      }),
    ).toHaveCount(1)
  })
})

test.describe('axe (CA-341)', () => {
  test('sem violação séria na grade', async ({ page }) => {
    await expectNoSeriousViolations(page)
  })

  test('sem violação séria com o menu de um bloco aberto', async ({ page }) => {
    const block = (await readBlocks(page)).find(canBeDragged)!
    await sourceOf(page, block).click()
    await expect(page.getByRole('menu')).toBeVisible()

    await expectNoSeriousViolations(page)
  })

  test('sem violação séria durante o arraste, sobre horário válido e inválido', async ({
    page,
  }) => {
    const { moved, time } = await pickForSaturday(page)

    await startDrag(page, sourceOf(page, moved))
    await moveTo(page, await slotPoint(page, SATURDAY, time))
    await expect(preview(page, time, moved)).toBeVisible()
    await expectNoSeriousViolations(page)

    await moveTo(page, await slotPoint(page, SUNDAY, '10:00'))
    await expect(page.getByText('Indisponível', { exact: true })).toBeVisible()
    await expectNoSeriousViolations(page)

    await page.keyboard.press('Escape')
    await page.mouse.up()
  })

  test('sem violação séria depois do arraste, com o aviso de sucesso', async ({
    page,
  }) => {
    const { moved, time } = await pickForSaturday(page)
    await dragTo(page, moved, SATURDAY, time)
    await expect(rescheduledNotice(page)).toBeVisible()
    await expect(
      page.getByRole('button', { name: BLOCK_NAME }).first(),
    ).toBeVisible()

    await expectNoSeriousViolations(page)
  })
})
