'use client'

/**
 * Gesto de arrastar uma consulta da lista até um dia da faixa (D-64, D-67),
 * com Pointer Events e sem biblioteca. O hook só cuida do gesto: quando
 * começa, qual dia está sob o ponteiro, quando termina e quando cancela. Quem
 * decide se a linha arrasta, o estado de cada dia e o que acontece ao soltar
 * é a tela, com as regras puras de `lib/drag-target.ts`.
 *
 * Ciclo de um arraste com o mouse (ou a caneta):
 * 1. `pointerdown` na linha, com o botão principal e fora do ⋯: a linha fica
 *    "apertada" (ainda não é arraste). O `mousedown` que vem em seguida tem o
 *    `preventDefault`, para o foco não sair de onde está nem começar uma
 *    seleção de texto (CA-263).
 * 2. `pointermove` a 5 px ou mais do ponto inicial: o arraste começa. A tela
 *    calcula o estado dos 7 dias uma vez, com o `now` desse momento (D-63,
 *    item 3), e o fantasma aparece.
 * 3. `pointerup` sobre um dia que não é a origem: a tela recebe `onDrop`. Em
 *    qualquer outro lugar, o arraste acaba sem fazer nada.
 *
 * O toque (segurar 400 ms, D-64, item 3) e a rolagem automática (item 7)
 * ficam para a A-T8: até lá, `pointerType: 'touch'` não começa arraste. O
 * estado guarda `pointerType` e o fantasma já sabe se posicionar acima do
 * dedo, para o toque entrar sem mudar o desenho do hook.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import type { DragDayState } from '@/lib/drag-target'
import {
  dayAtPoint,
  ghostPosition,
  startsMouseDrag,
  type Point,
} from '@/lib/drag-gesture'
import type { Appointment } from '@/lib/types'
import type { DayKey } from '@/lib/week'

/** O que a tela desenha durante o arraste. */
export interface AppointmentDrag {
  readonly appointment: Appointment
  /** Estado de cada dia da faixa, calculado no começo do arraste (D-65). */
  readonly states: Readonly<Record<DayKey, DragDayState>>
  /** Dia da faixa sob o ponteiro, ou `null`. */
  readonly overDay: DayKey | null
}

/** Ouvintes que a linha arrastável recebe (nenhum atributo novo, D-66). */
export interface RowPressHandlers {
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onMouseDown: (event: ReactMouseEvent<HTMLElement>) => void
}

export interface UseAppointmentDragOptions {
  /** Faixa dos dias: os botões com `data-day` são os alvos (D-62, item 1). */
  readonly dayStripRef: RefObject<HTMLElement | null>
  /** A consulta pode começar a ser arrastada agora? (D-61, item 2) */
  readonly canStart: (appointment: Appointment) => boolean
  /** Estado dos 7 dias para esta consulta, com o `now` do começo. */
  readonly dayStatesFor: (
    appointment: Appointment,
  ) => Readonly<Record<DayKey, DragDayState>>
  /** A linha ainda está na lista? Se sumir, o arraste é cancelado (D-64, item 5). */
  readonly isListed: (appointmentId: Appointment['id']) => boolean
  /** Soltou num dia que não é a origem. */
  readonly onDrop: (appointment: Appointment, day: DayKey) => void
}

/** Uma linha apertada (antes do limiar) ou sendo arrastada. */
interface Session {
  readonly appointment: Appointment
  readonly pointerId: number
  readonly pointerType: string
  readonly origin: Point
  /** A linha, que recebe a captura do ponteiro. */
  readonly row: HTMLElement
  point: Point
  /** Passou do limiar: o arraste começou. */
  active: boolean
  states: Readonly<Record<DayKey, DragDayState>> | null
  overDay: DayKey | null
  /** Largura da janela no começo: mudar a largura cancela (D-64, item 5). */
  viewportWidth: number
}

/** Elementos da linha que têm ação própria e não começam arraste (o ⋯). */
const INTERACTIVE_SELECTOR = 'button, a[href], input, select, textarea'

export function useAppointmentDrag(options: UseAppointmentDragOptions): {
  readonly drag: AppointmentDrag | null
  readonly pressHandlers: (appointment: Appointment) => RowPressHandlers
  readonly ghostRef: (node: HTMLElement | null) => void
} {
  // As funções da tela mudam a cada renderização; os ouvintes, registrados
  // uma vez, leem sempre as de agora.
  const latest = useRef(options)
  useEffect(() => {
    latest.current = options
  })

  const session = useRef<Session | null>(null)
  const ghost = useRef<HTMLElement | null>(null)
  const [drag, setDrag] = useState<AppointmentDrag | null>(null)

  /**
   * Põe o fantasma junto do ponteiro. Escreve direto no `style`, sem
   * renderizar a tela a cada movimento do mouse.
   */
  const placeGhost = useCallback(() => {
    const node = ghost.current
    const current = session.current
    if (!node || !current) return
    const { width, height } = node.getBoundingClientRect()
    const root = document.documentElement
    const { x, y } = ghostPosition({
      point: current.point,
      size: { width, height },
      viewport: { width: root.clientWidth, height: root.clientHeight },
      pointerType: current.pointerType,
    })
    node.style.left = `${x}px`
    node.style.top = `${y}px`
  }, [])

  const ghostRef = useCallback(
    (node: HTMLElement | null) => {
      ghost.current = node
      placeGhost()
    },
    [placeGhost],
  )

  /** Acaba o arraste (ou a linha apertada) sem fazer nada. */
  const stop = useCallback(() => {
    const current = session.current
    session.current = null
    if (current?.active) {
      try {
        current.row.releasePointerCapture(current.pointerId)
      } catch {
        // A linha pode já ter saído da tela; a captura acabou junto.
      }
      setDrag(null)
    }
  }, [])

  useEffect(() => {
    /** Dia sob o ponteiro, pelos retângulos dos botões da faixa (D-67). */
    function dayUnder(point: Point): DayKey | null {
      const strip = latest.current.dayStripRef.current
      if (!strip) return null
      const days = Array.from(
        strip.querySelectorAll<HTMLElement>('[data-day]'),
        (button) => ({
          day: button.dataset.day ?? '',
          rect: button.getBoundingClientRect(),
        }),
      )
      return dayAtPoint(point, days)
    }

    function begin(current: Session) {
      const states = latest.current.dayStatesFor(current.appointment)
      current.active = true
      current.states = states
      current.overDay = dayUnder(current.point)
      current.viewportWidth = window.innerWidth
      // Com a captura, o `pointerup` e o `click` vão para a linha, e soltar
      // sobre um dia não "clica" nele (o que trocaria o dia selecionado).
      try {
        current.row.setPointerCapture(current.pointerId)
      } catch {
        // Sem captura, os ouvintes na janela continuam recebendo os eventos.
      }
      setDrag({
        appointment: current.appointment,
        states,
        overDay: current.overDay,
      })
    }

    function handlePointerMove(event: PointerEvent) {
      const current = session.current
      if (!current || event.pointerId !== current.pointerId) return
      current.point = { x: event.clientX, y: event.clientY }
      if (!current.active) {
        if (startsMouseDrag(current.origin, current.point)) begin(current)
        return
      }
      placeGhost()
      const overDay = dayUnder(current.point)
      if (overDay === current.overDay) return
      current.overDay = overDay
      setDrag((previous) => previous && { ...previous, overDay })
    }

    function handlePointerUp(event: PointerEvent) {
      const current = session.current
      if (!current || event.pointerId !== current.pointerId) return
      if (!current.active) {
        // Clique ou movimento curto: não era arraste (CA-264).
        session.current = null
        return
      }
      const day = dayUnder({ x: event.clientX, y: event.clientY })
      const { appointment, states } = current
      stop()
      // Fora dos dias (lista, ‹ ›, fora da janela) ou na origem: nada (D-62).
      if (day && states?.[day] && states[day].kind !== 'origin') {
        latest.current.onDrop(appointment, day)
      }
    }

    function handlePointerCancel(event: PointerEvent) {
      if (session.current?.pointerId === event.pointerId) stop()
    }

    // Fase de captura: o Esc é do arraste e não chega à busca, ao menu nem
    // aos atalhos (D-64, item 6).
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !session.current) return
      if (session.current.active) {
        event.preventDefault()
        event.stopPropagation()
      }
      stop()
    }

    function handleWindowBlur() {
      stop()
    }

    // Só a largura: a altura muda sozinha no celular quando a barra de
    // endereço aparece ou some.
    function handleResize() {
      const current = session.current
      if (current?.active && window.innerWidth !== current.viewportWidth) {
        stop()
      }
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerCancel)
    window.addEventListener('blur', handleWindowBlur)
    window.addEventListener('resize', handleResize)
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerCancel)
      window.removeEventListener('blur', handleWindowBlur)
      window.removeEventListener('resize', handleResize)
      document.removeEventListener('keydown', handleKeyDown, true)
      session.current = null
    }
  }, [placeGhost, stop])

  // A linha arrastada saiu da lista (uma busca da semana sem ela, por
  // exemplo): cancela sem mensagem (D-64, item 5; CA-275).
  const draggedId = drag?.appointment.id
  const draggedIsListed = draggedId === undefined || options.isListed(draggedId)
  useEffect(() => {
    if (!draggedIsListed) stop()
  }, [draggedIsListed, stop])

  // Cursor e seleção da página inteira durante o arraste (spec, "Cursor e
  // seleção"): com o ponteiro capturado, o cursor de cada elemento não vale.
  const dragging = drag !== null
  const overInvalid =
    drag?.overDay != null && drag.states[drag.overDay]?.kind === 'invalid'
  useEffect(() => {
    if (!dragging) return
    const root = document.documentElement
    root.dataset.drag = overInvalid ? 'invalido' : 'ativo'
    return () => {
      delete root.dataset.drag
    }
  }, [dragging, overInvalid])

  const pressHandlers = useCallback(
    (appointment: Appointment): RowPressHandlers => ({
      onPointerDown(event) {
        if (session.current) return
        // Só o botão principal (D-64, item 2): o direito e o do meio têm
        // outros usos.
        if (!event.isPrimary || event.button !== 0) return
        // O toque (segurar 400 ms) entra com a A-T8.
        if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return
        // Apertar no ⋯ nunca começa arraste: o menu não disputa o gesto.
        if (
          event.target instanceof Element &&
          event.target.closest(INTERACTIVE_SELECTOR)
        ) {
          return
        }
        if (!latest.current.canStart(appointment)) return
        const point = { x: event.clientX, y: event.clientY }
        session.current = {
          appointment,
          pointerId: event.pointerId,
          pointerType: event.pointerType,
          origin: point,
          row: event.currentTarget,
          point,
          active: false,
          states: null,
          overDay: null,
          viewportWidth: window.innerWidth,
        }
      },
      onMouseDown(event) {
        // A linha foi apertada para arrastar: sem o `preventDefault` o
        // navegador tiraria o foco de onde está e começaria a selecionar o
        // texto da linha (CA-263, D-64, item 8). O `mousedown` continua
        // subindo, então um menu ⋯ aberto fecha como num clique fora (D-21,
        // item 5).
        if (session.current?.row === event.currentTarget) {
          event.preventDefault()
        }
      },
    }),
    [],
  )

  return { drag, pressHandlers, ghostRef }
}
