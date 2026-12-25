/**
 * Arraste na grade de horários no jsdom (história 07, G-T11). Reaproveita
 * `drag.ts` (PointerEvent, captura, foco no `mousedown`) e acrescenta a
 * geometria da grade.
 *
 * O que o código de produção precisa fazer para os testes enxergarem:
 * - o corpo de cada coluna continua com `data-schedule-day` e as faixas com
 *   `data-schedule-slot`; a posição é lida com `getBoundingClientRect` do
 *   corpo (e não com `elementFromPoint`);
 * - o bloco (botão) continua com `data-schedule-block`, `data-top`,
 *   `data-height`, `data-lane` e `data-lanes`; o ponto pego sai do
 *   `getBoundingClientRect` dele.
 *
 * O que o helper imita do navegador: depois do `pointerup` vem um `click` no
 * elemento apertado quando há captura nele ou quando se solta sobre ele.
 */
import { fireEvent } from '@testing-library/react'
import { vi } from 'vitest'
import { blockButton } from './time-grid'
import {
  apertar,
  instalarLayout,
  mudarAltura,
  type Point,
  type Ponteiro,
} from './drag'

export type { Point, Ponteiro }

export const SLOT = 48
const HOURS_WIDTH = 48
const COLUMN_WIDTH = 100
export const BODY_TOP = 200

/** Segunda = 0. */
function weekdayIndex(day: string): number {
  return (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7
}

function rect(left: number, top: number, width: number, height: number) {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect
}

const columnLeft = (day: string) =>
  HOURS_WIDTH + weekdayIndex(day) * COLUMN_WIDTH

/** Onde o botão de cada bloco foi parar, pelos `data-*` do layout. */
function blockRect(block: Element): DOMRect {
  const column = block.closest('[data-schedule-day]')
  const day = column?.getAttribute('data-schedule-day') ?? ''
  const read = (name: string) => Number(block.getAttribute(name))
  const width = COLUMN_WIDTH / (read('data-lanes') || 1)
  return rect(
    columnLeft(day) + read('data-lane') * width,
    BODY_TOP + read('data-top') * SLOT,
    width,
    read('data-height') * SLOT,
  )
}

let captured: Element | null = null

function setCaptured(element: Element | null) {
  captured = element
}

const NAV_LEFT: Readonly<Record<string, number>> = {
  'Semana anterior': 500,
  Hoje: 560,
  'Próxima semana': 620,
}

/** Chamar no `beforeEach`; `vi.restoreAllMocks` desfaz. */
export function instalarGrade() {
  instalarLayout()
  // Janela alta: a grade inteira cabe e nada rola sozinho.
  mudarAltura(3000)
  captured = null
  vi.spyOn(Element.prototype, 'setPointerCapture').mockImplementation(function (
    this: Element,
  ) {
    setCaptured(this)
  })
  vi.spyOn(Element.prototype, 'releasePointerCapture').mockImplementation(
    () => {
      captured = null
    },
  )
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const day = this.getAttribute('data-schedule-day')
      if (day) {
        const slots = this.querySelectorAll('[data-schedule-slot]').length
        return rect(columnLeft(day), BODY_TOP, COLUMN_WIDTH, slots * SLOT)
      }
      const block = this.closest('[data-schedule-block]')
      if (block) return blockRect(block)
      const name = this.getAttribute('aria-label') ?? this.textContent ?? ''
      if (this.tagName === 'BUTTON' && name in NAV_LEFT) {
        return rect(NAV_LEFT[name], 20, 44, 44)
      }
      return rect(0, 0, 0, 0)
    },
  )
}

/**
 * Meio da faixa `time` na coluna do dia. `firstSlot` é o início da faixa de
 * horas da grade ("07:00" quando há consulta antes das 08:00).
 */
export function faixa(day: string, time: string, firstSlot = '08:00'): Point {
  const minutes = (value: string) => {
    const [hour, minute] = value.split(':').map(Number)
    return hour * 60 + minute
  }
  return {
    x: columnLeft(day) + COLUMN_WIDTH / 2,
    y: BODY_TOP + ((minutes(time) - minutes(firstSlot)) / 30) * SLOT + SLOT / 2,
  }
}

export const TOPO_DA_COLUNA = (day: string): Point => ({
  x: columnLeft(day) + COLUMN_WIDTH / 2,
  y: BODY_TOP - 20,
})
export const COLUNA_DE_HORAS: Point = { x: 20, y: BODY_TOP + 200 }
export const SOBRE_OS_FILTROS: Point = { x: 300, y: 60 }
export const SOBRE_PROXIMA_SEMANA: Point = { x: 640, y: 40 }

export interface Arraste extends Ponteiro {
  /** Onde o botão foi apertado. */
  readonly inicio: Point
}

/**
 * Aperta o bloco, `offsetY` px abaixo do topo dele (padrão: meio da primeira
 * meia hora).
 */
export function pegarBloco(
  patient: string,
  { offsetY, pointerType }: { offsetY?: number; pointerType?: 'touch' } = {},
): Arraste {
  const target = blockButton(patient)
  const box = target.getBoundingClientRect()
  const inicio = {
    x: box.left + box.width / 2,
    y: box.top + (offsetY ?? Math.min(box.height, SLOT) / 2),
  }
  const pointer = apertar(target, { at: inicio, pointerType })
  let last = inicio
  return {
    inicio,
    mover(to) {
      last = to
      pointer.mover(to)
    },
    soltar(at = last) {
      const hadCapture = captured === target
      const now = target.getBoundingClientRect()
      pointer.soltar(at)
      const overTarget =
        at.x >= now.left &&
        at.x < now.right &&
        at.y >= now.top &&
        at.y < now.bottom
      if ((hadCapture || overTarget) && target.isConnected) {
        fireEvent.click(target, { clientX: at.x, clientY: at.y })
      }
    },
    cancelar: () => pointer.cancelar(),
  }
}

/** Aperta o bloco e move o bastante para o arraste começar. */
export function comecarArrastoNaGrade(patient: string): Arraste {
  const pointer = pegarBloco(patient)
  pointer.mover({ x: pointer.inicio.x + 10, y: pointer.inicio.y })
  return pointer
}

/** "Arrasto X para {dia} {hora}": o topo do bloco cai em {hora}. */
export function arrastarPara(
  patient: string,
  day: string,
  time: string,
  firstSlot?: string,
) {
  const pointer = comecarArrastoNaGrade(patient)
  pointer.mover(faixa(day, time, firstSlot))
  pointer.soltar()
}

export function previa(): HTMLElement | null {
  return document.querySelector('[data-schedule-preview]')
}

/** Faixas listradas de um dia. */
export function listradas(day: string): string[] {
  return Array.from(
    document.querySelectorAll(
      `[data-schedule-day="${day}"] [data-schedule-slot].bg-unavailable`,
    ),
    (slot) => slot.getAttribute('data-schedule-slot') ?? '',
  )
}
