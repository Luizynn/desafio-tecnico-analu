/**
 * Passos comuns dos E2E da grade de horários (história 07). O seed (relógio
 * fixo em ./fixtures) não tem os dados dos critérios, então as consultas, os
 * dias e os horários livres são escolhidos em tempo de execução, a partir dos
 * nomes acessíveis dos blocos (D-70, item 6).
 */
import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { expect } from './fixtures'

/** Começo do nome de um bloco: "15:00 · Paula Reis, ...". */
export const BLOCK_NAME = /^\d{2}:\d{2} · /
/** Meia faixa de 48 px: o meio da primeira meia hora (CA, "Arrasto X para"). */
export const HALF_SLOT = 24

/** Semana do relógio fixo: segunda 14 a domingo 20 de dezembro de 2026. */
export const WEEK = '2026-12-14'

const SHORT_DAY: Readonly<Record<number, string>> = {
  14: 'seg',
  15: 'ter',
  16: 'qua',
  17: 'qui',
  18: 'sex',
  19: 'sáb',
  20: 'dom',
}

/** "sáb, 19 dez", como nos avisos. */
export const shortDay = (day: number) => `${SHORT_DAY[day]}, ${day} dez`

export interface Point {
  readonly x: number
  readonly y: number
}

export interface Block {
  /** Nome acessível inteiro. */
  readonly name: string
  readonly time: string
  readonly end: string
  readonly patient: string
  readonly status: string
  readonly professional: string
  /** Dia do mês (14 a 20). */
  readonly day: number
}

const BLOCK_PARTS =
  /^(\d{2}:\d{2}) · (.+?), ([^,]+), ([^,]+), [^,]+, (\d+) de [a-zç]+, das \d{2}:\d{2} às (\d{2}:\d{2})/

export const blockButtons = (scope: Page | Locator) =>
  scope.getByRole('button', { name: BLOCK_NAME })

async function accessibleName(button: Locator): Promise<string> {
  const snapshot = await button.ariaSnapshot()
  return /button "((?:[^"\\]|\\.)*)"/.exec(snapshot)?.[1] ?? ''
}

export async function blockNames(scope: Page | Locator): Promise<string[]> {
  const buttons = await blockButtons(scope).all()
  return Promise.all(buttons.map(accessibleName))
}

export async function readBlocks(page: Page): Promise<Block[]> {
  return (await blockNames(page)).map((name) => {
    const parts = BLOCK_PARTS.exec(name)
    expect(parts, `nome de bloco fora do padrão: ${name}`).not.toBeNull()
    const [, time, patient, status, professional, day, end] = parts!
    return {
      name,
      time,
      end,
      patient,
      status,
      professional,
      day: Number(day),
    }
  })
}

export const minutesOf = (time: string) => {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

export const durationOf = (block: Block) =>
  minutesOf(block.end) - minutesOf(block.time)

export const canBeDragged = (block: Block) =>
  block.status === 'Aguardando confirmação' || block.status === 'Confirmada'

/** A primeira consulta arrastável com a duração pedida. */
export function draggable(blocks: readonly Block[], minutes: number): Block {
  const found = blocks.find(
    (b) => canBeDragged(b) && durationOf(b) === minutes && b.time >= '08:00',
  )
  expect(
    found,
    `o seed precisa de uma consulta arrastável de ${minutes} min`,
  ).toBeDefined()
  return found!
}

/**
 * Um horário de `preferred` em que o profissional da consulta está livre no
 * dia, considerando a duração dela (a própria consulta não conta).
 */
export function freeTime(
  blocks: readonly Block[],
  moved: Block,
  day: number,
  preferred: readonly string[],
): string {
  const free = preferred.find((time) => {
    if (day === moved.day && time === moved.time) return false
    const start = minutesOf(time)
    const end = start + durationOf(moved)
    return !blocks.some(
      (other) =>
        other.name !== moved.name &&
        other.day === day &&
        other.professional === moved.professional &&
        other.status !== 'Cancelada' &&
        minutesOf(other.time) < end &&
        start < minutesOf(other.end),
    )
  })
  expect(free, `sem horário livre no dia ${day}`).toBeDefined()
  return free!
}

/** A coluna de um dia: a `section` cujo nome é o do `h3` (D-78). */
export const column = (page: Page, day: number) =>
  page.getByRole('region', { name: new RegExp(`, ${day} de dezembro,`) })

export const columns = (page: Page) =>
  page.getByRole('region', { name: / de dezembro,/ })

/** O bloco de uma consulta num dia e horário, com qualquer status. */
export const blockAt = (
  page: Page,
  block: Block,
  day: number,
  time: string,
) => {
  const escaped = block.patient.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return column(page, day).getByRole('button', {
    name: new RegExp(`^${time} · ${escaped},`),
  })
}

/** Rótulo da coluna de horas: o topo dele é o topo da faixa. */
export const hourLabel = (page: Page, time: string) =>
  page.getByText(time, { exact: true })

export async function box(locator: Locator) {
  const result = await locator.boundingBox()
  expect(result).not.toBeNull()
  return result!
}

/** O bloco começa no topo da faixa do horário. */
export async function expectTopAt(page: Page, block: Locator, time: string) {
  await expect
    .poll(async () =>
      Math.abs((await box(block)).y - (await box(hourLabel(page, time))).y),
    )
    .toBeLessThanOrEqual(2)
}

/** Ponto a `offsetY` px abaixo do topo da faixa {dia} {hora}. */
export async function slotPoint(
  page: Page,
  day: number,
  time: string,
  offsetY = HALF_SLOT,
): Promise<Point> {
  const col = await box(column(page, day))
  const hour = await box(hourLabel(page, time))
  return { x: col.x + col.width / 2, y: hour.y + offsetY }
}

/** Ponto sobre um bloco, a `offsetY` px do topo dele. */
export async function grabPoint(
  block: Locator,
  offsetY = HALF_SLOT,
): Promise<Point> {
  const rect = await box(block)
  return { x: rect.x + rect.width / 2, y: rect.y + offsetY }
}

export async function moveTo(page: Page, point: Point) {
  await page.mouse.move(point.x, point.y, { steps: 12 })
}

/** Aperta o bloco e anda mais de 5 px, para o arraste começar. */
export async function startDrag(
  page: Page,
  block: Locator,
  offsetY = HALF_SLOT,
) {
  const from = await grabPoint(block, offsetY)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 12, from.y + 4, { steps: 4 })
}

export async function openWeekGrid(page: Page) {
  await page.goto(`/?semana=${WEEK}&dia=2026-12-18&visao=horarios`)
  await expect(
    page.getByRole('heading', { level: 2, name: /^Horários · / }),
  ).toBeVisible()
  await expect(blockButtons(page).first()).toBeVisible()
}

/** Nomes de blocos e de colunas, para provar que nada mudou. */
export async function gridSnapshot(page: Page) {
  return {
    url: page.url(),
    blocks: await blockNames(page),
    columns: await page.getByRole('heading', { level: 3 }).allInnerTexts(),
  }
}

export async function expectGridUnchanged(
  page: Page,
  before: Awaited<ReturnType<typeof gridSnapshot>>,
) {
  expect(await gridSnapshot(page)).toEqual(before)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(
    page.getByRole('status').filter({ hasText: 'remarcada' }),
  ).toHaveCount(0)
}

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

export async function expectNoSeriousViolations(page: Page) {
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
