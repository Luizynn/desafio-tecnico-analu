/**
 * Arraste com o mouse (e com o toque) no jsdom (história 06).
 *
 * O que o código de produção precisa fazer para estes testes enxergarem o
 * arraste:
 * - os botões da faixa (`DayStrip`) ganham `data-day="YYYY-MM-DD"`;
 * - a posição dos dias é lida com `getBoundingClientRect` desses botões (e não
 *   com `elementFromPoint`);
 * - os eventos são Pointer Events, ouvidos na linha (com captura) ou em
 *   `window`/`document`.
 *
 * O que o helper imita do navegador: `pointermove` e `pointerup` vão para o
 * elemento onde o botão foi apertado (captura); e, se ninguém der
 * `preventDefault` em `pointerdown` ou em `mousedown`, apertar move o foco (para
 * o elemento focável mais próximo, ou para o corpo).
 */
import { act, fireEvent, within } from '@testing-library/react'
import { vi } from 'vitest'
import { rowOf } from './agenda-harness'

export interface Point {
  readonly x: number
  readonly y: number
}

const DAY_WIDTH = 100
const DAY_STEP = 110
const STRIP_LEFT = 20
const STRIP_TOP = 100
const DAY_HEIGHT = 70

const NAV_LEFT: Readonly<Record<string, number>> = {
  'Semana anterior': 500,
  Hoje: 560,
  'Próxima semana': 620,
}

/** Onde o botão é apertado, dentro da lista. */
export const INICIO: Point = { x: 300, y: 300 }
export const SOBRE_A_LISTA: Point = { x: 300, y: 450 }
export const SOBRE_PROXIMA_SEMANA: Point = { x: 640, y: 40 }

/** Segunda = 0. */
function weekdayIndex(day: string): number {
  return (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7
}

/** Centro do botão do dia na faixa. */
export function sobreODia(day: string): Point {
  return {
    x: STRIP_LEFT + weekdayIndex(day) * DAY_STEP + DAY_WIDTH / 2,
    y: STRIP_TOP + DAY_HEIGHT / 2,
  }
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

let viewportWidth = 1024
let viewportHeight = 768

function define(target: object, name: string, value: () => unknown) {
  Object.defineProperty(target, name, { configurable: true, get: value })
}

/** Chamar no `beforeEach`; `vi.restoreAllMocks` desfaz os retângulos. */
export function instalarLayout() {
  if (typeof window.PointerEvent === 'undefined') {
    class PointerEventStub extends MouseEvent {
      readonly pointerId: number
      readonly pointerType: string
      readonly isPrimary: boolean
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init)
        this.pointerId = init.pointerId ?? 0
        this.pointerType = init.pointerType ?? ''
        this.isPrimary = init.isPrimary ?? false
      }
    }
    vi.stubGlobal('PointerEvent', PointerEventStub)
  }
  // O jsdom não tem captura de ponteiro.
  Element.prototype.setPointerCapture ??= () => {}
  Element.prototype.releasePointerCapture ??= () => {}
  Element.prototype.hasPointerCapture ??= () => false

  viewportWidth = 1024
  viewportHeight = 768
  define(window, 'innerWidth', () => viewportWidth)
  define(window, 'innerHeight', () => viewportHeight)
  define(document.documentElement, 'clientWidth', () => viewportWidth)
  define(document.documentElement, 'clientHeight', () => viewportHeight)

  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const day = this.getAttribute('data-day')
      if (day) {
        return rect(
          STRIP_LEFT + weekdayIndex(day) * DAY_STEP,
          STRIP_TOP,
          DAY_WIDTH,
          DAY_HEIGHT,
        )
      }
      if (this.getAttribute('aria-label') === 'Dias da semana') {
        return rect(0, STRIP_TOP - 10, 800, DAY_HEIGHT + 20)
      }
      const name = this.getAttribute('aria-label') ?? this.textContent ?? ''
      if (this.tagName === 'BUTTON' && name in NAV_LEFT) {
        return rect(NAV_LEFT[name], 20, 44, 44)
      }
      return rect(0, 0, 0, 0)
    },
  )
}

export function mudarLargura(width: number) {
  viewportWidth = width
  fireEvent(window, new Event('resize'))
}

export function mudarAltura(height: number) {
  viewportHeight = height
  fireEvent(window, new Event('resize'))
}

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]'

/** O efeito padrão de apertar o mouse sobre o foco. */
function moveFocusOnPress(target: Element) {
  const focusable = target.closest<HTMLElement>(FOCUSABLE)
  act(() => {
    if (focusable) focusable.focus()
    else (document.activeElement as HTMLElement | null)?.blur()
  })
}

export interface Ponteiro {
  mover(to: Point): void
  soltar(at?: Point): void
  cancelar(): void
}

/** Aperta o botão do mouse sobre `target`, sem mover. */
export function apertar(
  target: Element,
  {
    button = 0,
    at = INICIO,
    pointerType = 'mouse',
    pointerId = 1,
  }: {
    button?: number
    at?: Point
    pointerType?: 'mouse' | 'touch'
    pointerId?: number
  } = {},
): Ponteiro {
  const buttons = button === 0 ? 1 : button === 1 ? 4 : 2
  // Só o primeiro dedo (ou o mouse) é o ponteiro primário.
  const base = { pointerId, pointerType, isPrimary: pointerId === 1 }
  let last = at
  const coords = (p: Point) => ({ clientX: p.x, clientY: p.y })
  // A linha pode sair da tela no meio do arraste.
  const receiver = () => (target.isConnected ? target : document.body)

  const allowed = fireEvent.pointerDown(target, {
    ...base,
    ...coords(at),
    button,
    buttons,
  })
  // No toque, o navegador só emite `mousedown` depois de um toque curto.
  if (
    pointerType === 'mouse' &&
    allowed &&
    fireEvent.mouseDown(target, { ...coords(at), button })
  ) {
    moveFocusOnPress(target)
  }

  return {
    mover(to) {
      last = to
      fireEvent.pointerMove(receiver(), {
        ...base,
        ...coords(to),
        button: -1,
        buttons,
      })
    },
    soltar(where = last) {
      fireEvent.pointerUp(receiver(), {
        ...base,
        ...coords(where),
        button,
        buttons: 0,
      })
    },
    cancelar() {
      fireEvent.pointerCancel(receiver(), { ...base, ...coords(last) })
    },
  }
}

/** Aperta o nome do paciente na linha dele. */
export async function pegar(
  patient: string,
  options?: { button?: number; pointerType?: 'mouse' | 'touch' },
): Promise<Ponteiro> {
  const row = await rowOf(patient)
  return apertar(within(row).getByText(patient), options)
}

/** Aperta e move 20 px: o arraste já começou. */
export async function comecarArrasto(patient: string): Promise<Ponteiro> {
  const ponteiro = await pegar(patient)
  ponteiro.mover({ x: INICIO.x + 20, y: INICIO.y })
  return ponteiro
}

/** Arrasta a consulta e solta no dia da faixa ("YYYY-MM-DD"). */
export async function arrastar(patient: string, day: string) {
  const ponteiro = await comecarArrasto(patient)
  ponteiro.mover(sobreODia(day))
  ponteiro.soltar()
}

/**
 * O fantasma: o elemento `aria-hidden="true"` cujo texto é exatamente
 * "{hora} · {paciente}". Sem paciente, qualquer fantasma.
 */
export function fantasma(texto?: string): HTMLElement | null {
  const found = Array.from(
    document.querySelectorAll<HTMLElement>('[aria-hidden="true"]'),
  ).find((element) => {
    const content = element.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    return texto ? content === texto : /^\d{2}:\d{2} · \S/.test(content)
  })
  return found ?? null
}
