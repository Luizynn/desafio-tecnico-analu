'use client'

/**
 * Gesto de arrastar uma consulta (D-64, D-67), com Pointer Events e sem
 * biblioteca: da lista até um dia da faixa, na visão da semana, ou de um
 * bloco da grade até uma faixa de 30 minutos, na visão de horários (D-74). O
 * hook só cuida do gesto: quando começa, qual alvo está sob o ponteiro,
 * quando termina e quando cancela. Quem decide se a consulta arrasta, o
 * estado de cada alvo e o que acontece ao soltar é a tela, com as regras
 * puras de `lib/drag-target.ts`. O que muda entre a faixa e a grade é só como
 * achar o alvo sob o ponteiro: `useDayStripTargets` e `useScheduleTargets`.
 *
 * Ciclo de um arraste com o mouse (ou a caneta):
 * 1. `pointerdown` na linha (ou no bloco), com o botão principal e fora do
 *    ⋯: ela fica "apertada" (ainda não é arraste). O `mousedown` que vem em
 *    seguida tem o `preventDefault`, para o foco não sair de onde está nem
 *    começar uma seleção de texto (CA-263).
 * 2. `pointermove` a 5 px ou mais do ponto inicial: o arraste começa. A tela
 *    calcula o estado dos alvos uma vez, com o `now` desse momento (D-63,
 *    item 3), e o fantasma (ou a prévia, na grade) aparece.
 * 3. `pointerup` sobre um alvo que não é a origem: a tela recebe `onDrop`.
 *    Em qualquer outro lugar, o arraste acaba sem fazer nada.
 *
 * Na grade o bloco é ao mesmo tempo o botão do menu ⋯ e o que se arrasta
 * (D-73, item 2): soltar sem passar do limiar é um clique e abre o menu, e o
 * `click` que o navegador manda depois de um arraste (mesmo cancelado com
 * Esc) é descartado antes de chegar ao botão.
 *
 * No toque (D-64, item 3) muda só o passo 2: o arraste começa depois de
 * segurar parado por 400 ms. Mexer 8 px ou mais antes disso é rolagem e a
 * linha deixa de estar apertada; o navegador rola como sempre (e costuma
 * mandar `pointercancel`, que também solta a linha). Com o arraste começado,
 * a página não rola com o dedo: um `touchmove` não passivo dá
 * `preventDefault`, só enquanto o arraste está ativo (D-67, item 1).
 *
 * Durante o arraste, com o ponteiro perto da borda de cima ou de baixo da
 * janela, ou das laterais da faixa, a página ou a faixa rolam sozinhas (D-64,
 * item 7), num laço de `requestAnimationFrame` que para ao sair da borda.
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
import { dismissOpenMenu } from '@/components/menu/useMenuButton'
import {
  slotAtPoint,
  type DragDayState,
  type DragSlotState,
  type ScheduleSlotTarget,
} from '@/lib/drag-target'
import {
  TOUCH_HOLD_MS,
  autoScrollDirection,
  cancelsTouchHold,
  dayAtPoint,
  ghostPosition,
  startsMouseDrag,
  type Point,
  type ScrollStep,
} from '@/lib/drag-gesture'
import type { HourRange } from '@/lib/schedule-layout'
import type { Appointment } from '@/lib/types'
import type { DayKey } from '@/lib/week'

/**
 * O que a tela desenha durante o arraste. `Target` é o alvo (um dia da faixa
 * ou uma faixa da grade) e `States`, o estado de todos os alvos.
 */
export interface AppointmentDrag<Target, States> {
  readonly appointment: Appointment
  /** Estado dos alvos, calculado no começo do arraste (D-65, D-75). */
  readonly states: States
  /** Alvo sob o ponteiro, ou `null`. */
  readonly over: Target | null
}

/** Onde o elemento apertado foi pego. */
export interface GrabPoint {
  /** Do topo do elemento apertado até o ponto pego, em px (D-74, item 3). */
  readonly offsetY: number
}

/** Como achar o alvo sob o ponteiro e o estado dele. */
export interface DragTargets<Target, States> {
  /** O alvo sob o ponteiro, pelos retângulos do DOM (D-67), ou `null`. */
  readonly targetAt: (point: Point, grab: GrabPoint) => Target | null
  /** O estado do alvo; `undefined` quando ele não é alvo desta semana. */
  readonly stateOf: (states: States, target: Target) => DragDayState | undefined
  /** O mesmo alvo? A tela só desenha de novo quando o alvo muda. */
  readonly sameTarget: (a: Target, b: Target) => boolean
}

/** Ouvintes que a linha arrastável recebe (nenhum atributo novo, D-66). */
export interface RowPressHandlers {
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onMouseDown: (event: ReactMouseEvent<HTMLElement>) => void
}

export interface UseAppointmentDragOptions<Target, States> extends DragTargets<
  Target,
  States
> {
  /**
   * Faixa dos dias, que rola na horizontal durante o arraste (D-64, item 7).
   * Sem ela (a grade), só a página rola, na vertical (D-76, item 4).
   */
  readonly dayStripRef?: RefObject<HTMLElement | null>
  /** A consulta pode começar a ser arrastada agora? (D-61, item 2) */
  readonly canStart: (appointment: Appointment) => boolean
  /** Estado dos alvos para esta consulta, com o `now` do começo. */
  readonly statesFor: (appointment: Appointment) => States
  /** A linha ainda está na tela? Se sumir, o arraste é cancelado (D-64, item 5). */
  readonly isListed: (appointmentId: Appointment['id']) => boolean
  /** Soltou num alvo que não é a origem. */
  readonly onDrop: (appointment: Appointment, target: Target) => void
}

/** Estado de cada dia da faixa (D-65). */
export type DayStripStates = Readonly<Record<DayKey, DragDayState>>

/**
 * Alvos da visão da semana: os botões da faixa com `data-day` (D-62, item 1).
 * O dia sob o ponteiro, sem olhar onde a linha foi pega.
 */
export function useDayStripTargets(
  dayStripRef: RefObject<HTMLElement | null>,
): DragTargets<DayKey, DayStripStates> {
  return {
    // A ref só é lida durante o gesto, nunca ao desenhar.
    targetAt(point) {
      const strip = dayStripRef.current
      if (!strip) return null
      const days = Array.from(
        strip.querySelectorAll<HTMLElement>('[data-day]'),
        (button) => ({
          day: button.dataset.day ?? '',
          rect: button.getBoundingClientRect(),
        }),
      )
      return dayAtPoint(point, days)
    },
    stateOf: (states, day) => states[day],
    sameTarget: (a, b) => a === b,
  }
}

/** Estado de cada faixa ("HH:mm") de cada dia da grade (D-75). */
export type ScheduleSlotStates = Readonly<
  Record<DayKey, Readonly<Record<string, DragSlotState>>>
>

/**
 * Alvos da grade de horários (D-74, item 2): as faixas de 30 minutos dos
 * corpos das colunas (`data-schedule-day`) dentro de `gridRef`. A faixa é a
 * do topo do bloco, e não a do ponteiro: o ponto pego conta (item 3).
 */
export function useScheduleTargets(
  gridRef: RefObject<HTMLElement | null>,
  range: HourRange,
  slotHeight: number,
): DragTargets<ScheduleSlotTarget, ScheduleSlotStates> {
  return {
    // A ref só é lida durante o gesto, nunca ao desenhar.
    targetAt(point, grab) {
      const grid = gridRef.current
      if (!grid) return null
      const columns = Array.from(
        grid.querySelectorAll<HTMLElement>('[data-schedule-day]'),
        (body) => ({
          day: body.dataset.scheduleDay ?? '',
          rect: body.getBoundingClientRect(),
        }),
      )
      return slotAtPoint({
        point,
        columns,
        grabOffsetY: grab.offsetY,
        range,
        slotHeight,
      })
    },
    stateOf: (states, slot) => states[slot.day]?.[slot.time],
    sameTarget: (a, b) => a.day === b.day && a.time === b.time,
  }
}

/** Uma linha apertada (antes do limiar ou do segurar) ou sendo arrastada. */
interface Session<Target, States> {
  readonly appointment: Appointment
  readonly pointerId: number
  readonly pointerType: string
  readonly origin: Point
  /** A linha (ou o bloco), que recebe a captura do ponteiro. */
  readonly row: HTMLElement
  readonly grab: GrabPoint
  point: Point
  /** Passou do limiar (ou do segurar, no toque): o arraste começou. */
  active: boolean
  states: States | null
  over: Target | null
  /** Largura da janela no começo: mudar a largura cancela (D-64, item 5). */
  viewportWidth: number
  /** Toque: o temporizador dos 400 ms, enquanto o dedo segura. */
  holdTimer: ReturnType<typeof setTimeout> | null
  /**
   * Borda de cima (-1) ou de baixo (1) da janela onde o arraste começou, que
   * só passa a rolar a página depois que o ponteiro sai dela uma vez; 0
   * quando não há. Pegar uma linha colada na base da tela (comum com o
   * polegar) não deve sair rolando a lista para longe da faixa antes de o
   * dedo se mexer.
   */
  startEdge: ScrollStep
}

/**
 * Elementos da linha que têm ação própria e não começam arraste (o ⋯). O
 * próprio elemento que arrasta não conta: na grade, o bloco é um botão.
 */
const INTERACTIVE_SELECTOR = 'button, a[href], input, select, textarea'

/** O alvo do evento está num controle dentro de `row`, e não em `row`? */
function isInsideControl(target: EventTarget | null, row: Element): boolean {
  if (!(target instanceof Element)) return false
  const control = target.closest(INTERACTIVE_SELECTOR)
  return control !== null && control !== row && row.contains(control)
}

/**
 * Quanto a página ou a faixa andam a cada quadro da rolagem automática
 * (cerca de 720 px por segundo a 60 quadros): rápido para cruzar uma lista
 * longa, devagar para ainda dar tempo de parar sobre o dia certo.
 */
const AUTO_SCROLL_STEP_PX = 12

export function useAppointmentDrag<Target, States>(
  options: UseAppointmentDragOptions<Target, States>,
): {
  readonly drag: AppointmentDrag<Target, States> | null
  readonly pressHandlers: (appointment: Appointment) => RowPressHandlers
  readonly ghostRef: (node: HTMLElement | null) => void
} {
  // As funções da tela mudam a cada renderização; os ouvintes, registrados
  // uma vez, leem sempre as de agora.
  const latest = useRef(options)
  useEffect(() => {
    latest.current = options
  })

  const session = useRef<Session<Target, States> | null>(null)
  const ghost = useRef<HTMLElement | null>(null)
  /** Quadro agendado da rolagem automática, ou `null` com ela parada. */
  const scrollFrame = useRef<number | null>(null)
  /**
   * Linha arrastável tocada por último com o dedo. Enquanto o último
   * ponteiro a descer foi um dedo nela, o menu de contexto e a seleção de
   * texto do toque segurado ficam bloqueados (D-64, item 3).
   */
  const touchedRow = useRef<HTMLElement | null>(null)
  /**
   * Elemento cujo próximo `click` é descartado: o que foi arrastado. Depois
   * de um arraste o navegador manda um `click` nele (pela captura, ou porque
   * se soltou de volta sobre ele); no bloco da grade, esse clique abriria o
   * menu ⋯ (D-73, item 2).
   */
  const swallowClickOn = useRef<HTMLElement | null>(null)
  const [drag, setDrag] = useState<AppointmentDrag<Target, States> | null>(null)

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
    if (scrollFrame.current !== null) {
      cancelAnimationFrame(scrollFrame.current)
      scrollFrame.current = null
    }
    if (current?.holdTimer != null) clearTimeout(current.holdTimer)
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
    type Current = Session<Target, States>

    /** Alvo sob o ponteiro, pelos retângulos do DOM (D-67). */
    function targetUnder(current: Current, point: Point): Target | null {
      return latest.current.targetAt(point, current.grab)
    }

    /** Recalcula o alvo sob o ponteiro e só renderiza se ele mudou. */
    function updateOver(current: Current) {
      const over = targetUnder(current, current.point)
      const previous = current.over
      const same =
        over === null || previous === null
          ? over === previous
          : latest.current.sameTarget(over, previous)
      if (same) return
      current.over = over
      setDrag((drawn) => drawn && { ...drawn, over })
    }

    /** Para onde a página e a faixa devem rolar com o ponteiro onde está. */
    function edgeDirection(current: Current) {
      const strip = latest.current.dayStripRef?.current
      const direction = autoScrollDirection({
        point: current.point,
        viewportHeight: document.documentElement.clientHeight,
        strip: strip?.getBoundingClientRect() ?? null,
      })
      if (current.startEdge === 0) return direction
      // Ainda na borda onde o arraste começou: ela não rola a página.
      if (direction.page === current.startEdge) {
        return { ...direction, page: 0 as const }
      }
      current.startEdge = 0
      return direction
    }

    /**
     * Um quadro da rolagem automática (D-64, item 7). Rola a página e a faixa
     * um passo na direção da borda e agenda o próximo quadro. Para sozinho
     * quando nada mais anda: o ponteiro saiu da borda ou a rolagem chegou ao
     * fim. O próximo `pointermove` na borda liga de novo.
     */
    function autoScrollFrame() {
      scrollFrame.current = null
      const current = session.current
      if (!current?.active) return
      const direction = edgeDirection(current)
      let moved = false
      if (direction.page !== 0) {
        // `scrollTop` em vez de `scrollBy`: o jsdom dos testes não tem
        // `scrollBy`, e atribuir uma posição fora do limite só para no limite.
        const page = document.scrollingElement ?? document.documentElement
        const before = page.scrollTop
        page.scrollTop = before + direction.page * AUTO_SCROLL_STEP_PX
        moved = page.scrollTop !== before
      }
      const strip = latest.current.dayStripRef?.current
      if (direction.strip !== 0 && strip) {
        const before = strip.scrollLeft
        strip.scrollLeft = before + direction.strip * AUTO_SCROLL_STEP_PX
        moved = moved || strip.scrollLeft !== before
      }
      if (!moved) return
      // Rolou: os alvos mudaram de lugar debaixo do ponteiro parado.
      updateOver(current)
      scrollFrame.current = requestAnimationFrame(autoScrollFrame)
    }

    /** Liga a rolagem automática se o ponteiro está numa borda. */
    function autoScrollIfAtEdge(current: Current) {
      if (scrollFrame.current !== null) return
      const direction = edgeDirection(current)
      if (direction.page === 0 && direction.strip === 0) return
      scrollFrame.current = requestAnimationFrame(autoScrollFrame)
    }

    function begin(current: Current) {
      const states = latest.current.statesFor(current.appointment)
      current.active = true
      current.holdTimer = null
      current.states = states
      current.over = targetUnder(current, current.point)
      current.viewportWidth = window.innerWidth
      current.startEdge = edgeDirection(current).page
      // Um menu ⋯ aberto fecha ao começar o arraste (D-64, item 6). Com o
      // mouse ele já fechou no `mousedown` (clique fora); o toque segurado
      // não gera `mousedown`, então quem fecha é o arraste.
      dismissOpenMenu()
      // Com a captura, o `pointerup` e o `click` vão para a linha, e soltar
      // sobre um dia não "clica" nele (o que trocaria o dia selecionado).
      // Esse `click` na linha é descartado (ver `swallowClickOn`).
      swallowClickOn.current = current.row
      try {
        current.row.setPointerCapture(current.pointerId)
      } catch {
        // Sem captura, os ouvintes na janela continuam recebendo os eventos.
      }
      setDrag({
        appointment: current.appointment,
        states,
        over: current.over,
      })
      autoScrollIfAtEdge(current)
    }

    /**
     * Toque: depois de 400 ms com o dedo parado, o arraste começa. Mexer
     * antes disso cancela a espera (`handlePointerMove`).
     */
    function waitForHold(current: Current) {
      current.holdTimer = setTimeout(() => {
        if (session.current === current && !current.active) begin(current)
      }, TOUCH_HOLD_MS)
    }

    /** Um ponteiro desceu em qualquer lugar da página. */
    function handlePointerDown(event: PointerEvent) {
      if (event.pointerType !== 'touch') touchedRow.current = null
      const current = session.current
      // A linha acabou de ser apertada por este mesmo ponteiro.
      if (!current || event.pointerId === current.pointerId) {
        // Um gesto novo: o clique que sobrou do arraste anterior já não vem.
        swallowClickOn.current = null
        if (current?.pointerType === 'touch' && !current.holdTimer) {
          waitForHold(current)
        }
        return
      }
      // Um segundo dedo (ou outro ponteiro) cancela (D-64, item 3): pinça e
      // zoom não viram arraste.
      stop()
    }

    function handlePointerMove(event: PointerEvent) {
      const current = session.current
      if (!current || event.pointerId !== current.pointerId) return
      current.point = { x: event.clientX, y: event.clientY }
      if (!current.active) {
        if (current.pointerType === 'touch') {
          // O dedo andou antes do segurar: é rolagem, não arraste.
          if (cancelsTouchHold(current.origin, current.point)) stop()
        } else if (startsMouseDrag(current.origin, current.point)) {
          begin(current)
        }
        return
      }
      placeGhost()
      updateOver(current)
      autoScrollIfAtEdge(current)
    }

    function handlePointerUp(event: PointerEvent) {
      // O `click` de depois do arraste sai logo em seguida, na mesma volta
      // do navegador; passado isso, nada mais é descartado (um Enter no
      // bloco também vira `click` e precisa abrir o menu).
      if (swallowClickOn.current) {
        setTimeout(() => {
          swallowClickOn.current = null
        }, 0)
      }
      const current = session.current
      if (!current || event.pointerId !== current.pointerId) return
      if (!current.active) {
        // Clique, toque curto ou movimento curto: não era arraste (CA-264).
        stop()
        return
      }
      const target = targetUnder(current, {
        x: event.clientX,
        y: event.clientY,
      })
      const { appointment, states } = current
      stop()
      // Fora dos alvos (lista, ‹ ›, topo das colunas, fora da janela) ou na
      // origem: nada (D-62; D-74, itens 2 e 5).
      const state =
        target !== null && states !== null
          ? latest.current.stateOf(states, target)
          : undefined
      if (target !== null && state && state.kind !== 'origin') {
        latest.current.onDrop(appointment, target)
      }
    }

    // Fase de captura na janela: o descarte acontece antes de o `click`
    // chegar aos ouvintes do React, que ficam na raiz da página.
    function handleClick(event: MouseEvent) {
      const row = swallowClickOn.current
      if (!row) return
      swallowClickOn.current = null
      if (event.target instanceof Node && row.contains(event.target)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }

    function handlePointerCancel(event: PointerEvent) {
      if (session.current?.pointerId === event.pointerId) stop()
    }

    // Não passivo de propósito: só assim o `preventDefault` impede a página
    // de rolar com o dedo durante o arraste (D-67, item 1). Fica registrado
    // desde o começo porque o Chrome decide no `touchstart` se os
    // `touchmove` daquele toque podem ser cancelados; fora do arraste ele não
    // faz nada e o dedo rola a página como sempre.
    function handleTouchMove(event: TouchEvent) {
      const current = session.current
      if (current?.active && current.pointerType === 'touch') {
        if (event.cancelable) event.preventDefault()
      }
    }

    /** O alvo está numa linha segurada com o dedo, fora do ⋯? */
    function inTouchedRow(target: EventTarget | null): boolean {
      const row = touchedRow.current
      return (
        row !== null &&
        target instanceof Node &&
        row.contains(target) &&
        !isInsideControl(target, row)
      )
    }

    // Segurar o dedo numa linha que arrasta não abre o menu de contexto do
    // sistema (Android) nem começa a selecionar o texto (D-64, item 3). O
    // menu de contexto do botão direito do mouse continua como sempre.
    function handleContextMenu(event: MouseEvent) {
      if (inTouchedRow(event.target)) event.preventDefault()
    }

    function handleSelectStart(event: Event) {
      if (inTouchedRow(event.target)) event.preventDefault()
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

    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerCancel)
    window.addEventListener('click', handleClick, true)
    window.addEventListener('blur', handleWindowBlur)
    window.addEventListener('resize', handleResize)
    document.addEventListener('touchmove', handleTouchMove, { passive: false })
    document.addEventListener('contextmenu', handleContextMenu)
    document.addEventListener('selectstart', handleSelectStart)
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerCancel)
      window.removeEventListener('click', handleClick, true)
      window.removeEventListener('blur', handleWindowBlur)
      window.removeEventListener('resize', handleResize)
      document.removeEventListener('touchmove', handleTouchMove)
      document.removeEventListener('contextmenu', handleContextMenu)
      document.removeEventListener('selectstart', handleSelectStart)
      document.removeEventListener('keydown', handleKeyDown, true)
      stop()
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
    drag !== null &&
    drag.over !== null &&
    options.stateOf(drag.states, drag.over)?.kind === 'invalid'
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
        if (session.current?.active) return
        // Uma linha apertada que não chegou a arrastar e cujo `pointerup` se
        // perdeu não pode prender o próximo aperto: ela é descartada.
        if (session.current) stop()
        // Só o botão principal (D-64, item 2): o direito e o do meio têm
        // outros usos. No toque, só o primeiro dedo.
        if (!event.isPrimary || event.button !== 0) return
        const { pointerType } = event
        if (
          pointerType !== 'mouse' &&
          pointerType !== 'pen' &&
          pointerType !== 'touch'
        ) {
          return
        }
        if (pointerType === 'touch') touchedRow.current = event.currentTarget
        // Apertar no ⋯ nunca começa arraste: o menu não disputa o gesto. O
        // bloco da grade é um botão e arrasta (D-73, item 2).
        if (isInsideControl(event.target, event.currentTarget)) return
        if (!latest.current.canStart(appointment)) return
        const point = { x: event.clientX, y: event.clientY }
        const box = event.currentTarget.getBoundingClientRect()
        // No toque, a espera dos 400 ms começa quando o `pointerdown` chega
        // à janela (`handlePointerDown`), onde o hook tem o temporizador.
        session.current = {
          appointment,
          pointerId: event.pointerId,
          pointerType,
          origin: point,
          row: event.currentTarget,
          grab: { offsetY: point.y - box.top },
          point,
          active: false,
          states: null,
          over: null,
          viewportWidth: window.innerWidth,
          holdTimer: null,
          startEdge: 0,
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
    [stop],
  )

  return { drag, pressHandlers, ghostRef }
}
