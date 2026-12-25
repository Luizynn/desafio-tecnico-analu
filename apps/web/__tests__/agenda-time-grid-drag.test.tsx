/**
 * Arrastar na grade de horários (história 07, G-T11; CA-320, CA-322 a CA-335,
 * CA-339 e CA-342; D-74, D-75, D-77; `docs/design/grade-de-horarios.md`).
 *
 * Contrato além do de `helpers/time-grid-drag.ts`:
 * - prévia: um elemento `data-schedule-preview`, `aria-hidden="true"`, dentro
 *   do corpo (`data-schedule-day`) da coluna do encaixe, com `top` e `height`
 *   em px no `style`; texto "{hora} · {paciente}" ou "Indisponível";
 * - faixa indisponível: classe `bg-unavailable` no `data-schedule-slot`;
 * - origem: `outline-dashed` no bloco ou dentro dele;
 * - bloco que arrasta: classe `cursor-grab`;
 * - `<html data-drag="ativo|invalido">`, como no arraste da história 06.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { focusManager } from '@tanstack/react-query'
import { ActionRefusedError, type AgendaApi } from '@/lib/api'
import type { Appointment } from '@/lib/types'
import {
  NOW,
  SCHEDULE,
  STORY_APPOINTMENTS,
  alertText,
  appointment,
  avisoCom,
  blockItem,
  dialog,
  gatedApi,
  makeBaseApi,
  scheduleBlock,
  scheduleCard,
} from './helpers/agenda-harness'
import {
  PAULA,
  blockButton,
  cardTitle,
  column,
  openTimeGrid,
} from './helpers/time-grid'
import {
  BODY_TOP,
  COLUNA_DE_HORAS,
  SLOT,
  SOBRE_OS_FILTROS,
  SOBRE_PROXIMA_SEMANA,
  TOPO_DA_COLUNA,
  arrastarPara,
  comecarArrastoNaGrade,
  faixa,
  instalarGrade,
  listradas,
  pegarBloco,
  previa,
} from './helpers/time-grid-drag'
import { mudarLargura } from './helpers/drag'

beforeEach(instalarGrade)

afterEach(() => {
  cleanup()
  focusManager.setFocused(undefined)
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  window.localStorage.clear()
})

const MON = '2026-12-14'
const WED = '2026-12-16'
const THU = '2026-12-17'
const FRI = '2026-12-18'
const SAT = '2026-12-19'
const SUN = '2026-12-20'

const MARCIA = 'Márcia Conceição'
const JOAO = 'João Marcelo'
const JOSE = 'José Antônio'
const LIA = 'Lia Exemplo'
const REVIEW_PAULA = 'Revisar remarcação de Paula Reis'
const SAVED = 'Consulta de Paula Reis remarcada para sáb, 19 dez, 10:00.'

const at = (local: string) => new Date(`${local}:00-03:00`)

async function open(
  extra: readonly Appointment[] = [],
  overrides: Partial<AgendaApi> = {},
  patient = PAULA,
  params = SCHEDULE,
) {
  const base = makeBaseApi([...STORY_APPOINTMENTS, ...extra])
  const gate = gatedApi({ ...base, ...overrides })
  const view = await openTimeGrid(gate.api, params, { patient })
  return { ...view, gate }
}

const dateField = () => screen.getByLabelText('Nova data') as HTMLInputElement
const timeField = () => screen.getByLabelText('Horário') as HTMLSelectElement

function expectNoDragMarks() {
  expect(previa()).not.toBeInTheDocument()
  expect(listradas(SUN)).toEqual([])
  expect(scheduleCard().querySelector('.outline-dashed')).toBeNull()
  expect(document.documentElement).not.toHaveAttribute('data-drag')
}

function expectNothingSaved(calls: ReturnType<typeof gatedApi>['calls']) {
  expect(calls).not.toHaveBeenCalled()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
}

/** O início da única chamada `reschedule`. */
function sentStart(calls: ReturnType<typeof gatedApi>['calls']) {
  expect(calls).toHaveBeenCalledTimes(1)
  expect(calls.mock.calls[0][1]).toBe('reschedule')
  return calls.mock.calls[0][3]!.start!.toISOString()
}

/** A consulta está na coluna, com o topo no horário. */
function expectBlockAt(patient: string, day: 'sex' | 'sab', top: number) {
  expect(column(day)).toHaveTextContent(patient)
  expect(scheduleBlock(patient)).toHaveAttribute('data-top', String(top))
}

describe('arrastar para outro dia e horário (CA-322)', () => {
  it('o bloco muda na hora, salvando, e a API recebe uma chamada', async () => {
    const { gate, changes } = await open()

    arrastarPara(PAULA, SAT, '10:00')

    await waitFor(() => expectBlockAt(PAULA, 'sab', 4))
    expect(blockItem(PAULA)).toHaveTextContent('Salvando…')
    expect(column('sex')).toHaveAccessibleName(/nenhuma consulta/)
    expect(column('sab')).toHaveAccessibleName(/1 consulta/)
    expect(changes).toEqual([])
    expect(sentStart(gate.calls)).toBe(at('2026-12-19T10:00').toISOString())
    expect(screen.getByRole('status')).not.toHaveTextContent(/remarcada/)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('o foco vai para o bloco sem rolar a página', async () => {
    await open()
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')

    arrastarPara(PAULA, SAT, '10:00')

    await waitFor(() => expect(blockButton(PAULA)).toHaveFocus())
    const index = focus.mock.contexts.lastIndexOf(blockButton(PAULA))
    expect(focus.mock.calls[index][0]).toEqual({ preventScroll: true })
  })

  it.each(['UTC', 'Asia/Tokyo'])(
    'com TZ=%s envia o mesmo início e avisa com a resposta',
    async (tz) => {
      vi.stubEnv('TZ', tz)
      const { gate } = await open()

      arrastarPara(PAULA, SAT, '10:00')

      expect(sentStart(gate.calls)).toBe(at('2026-12-19T10:00').toISOString())
      await gate.succeed(0)
      await avisoCom(SAVED)
      expect(blockItem(PAULA)).toHaveTextContent(
        'Aguardando · Dra. Ana Exemplo',
      )
    },
  )
})

describe('mesmo dia, outro horário (CA-323)', () => {
  it.each([
    ['16:30', 17],
    ['16:00', 16],
  ])('solta às %s e o bloco muda de lugar', async (time, top) => {
    const { gate } = await open()

    arrastarPara(PAULA, FRI, time)

    await waitFor(() => expectBlockAt(PAULA, 'sex', top))
    expect(column('sex')).toHaveAccessibleName(/(1|2) consultas?/)
    expect(sentStart(gate.calls)).toBe(at(`2026-12-18T${time}`).toISOString())
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})

describe('encaixe e ponto pego (CA-324, CA-332)', () => {
  it('pego na segunda meia hora, o topo cai meia hora antes', async () => {
    const { gate } = await open()

    const pointer = pegarBloco(JOAO, { offsetY: SLOT * 1.5 })
    pointer.mover(faixa(SAT, '11:00'))
    pointer.soltar()

    expect(sentStart(gate.calls)).toBe(at('2026-12-19T10:30').toISOString())
    await gate.succeed(0)
    await avisoCom(
      'Consulta de João Marcelo remarcada para sáb, 19 dez, 10:30.',
    )
  })

  it('consulta das 08:15 solta no meio das 09:00 passa a começar às 09:00', async () => {
    const lia = appointment(
      't1',
      '2026-12-19T08:15',
      LIA,
      'prof-2',
      'awaiting_confirmation',
    )
    const { gate } = await open([lia])

    const pointer = pegarBloco(LIA, { offsetY: SLOT / 2 })
    pointer.mover(faixa(SAT, '09:00'))
    pointer.soltar()

    expect(sentStart(gate.calls)).toBe(at('2026-12-19T09:00').toISOString())
    await waitFor(() => expectBlockAt(LIA, 'sab', 2))
  })
})

describe('origem, fora da grade e Esc não fazem nada (CA-325)', () => {
  it.each([
    ['na origem', faixa(FRI, '15:00')],
    ['no topo da coluna do sábado', TOPO_DA_COLUNA(SAT)],
    ['na coluna de horas', COLUNA_DE_HORAS],
    ['nos filtros', SOBRE_OS_FILTROS],
  ])('soltar %s não muda nada', async (_name, point) => {
    const { gate, changes } = await open()
    screen.getByRole('searchbox').focus()

    const pointer = comecarArrastoNaGrade(PAULA)
    expect(document.documentElement).toHaveAttribute('data-drag')
    pointer.mover(point)
    pointer.soltar()

    expectNoDragMarks()
    expectNothingSaved(gate.calls)
    expect(changes).toEqual([])
    expectBlockAt(PAULA, 'sex', 14)
    expect(screen.getByRole('searchbox')).toHaveFocus()
  })

  it('segurar 2 segundos sobre "Próxima semana" não troca de semana', async () => {
    const { gate } = await open()
    const pointer = comecarArrastoNaGrade(PAULA)
    expect(document.documentElement).toHaveAttribute('data-drag')

    vi.useFakeTimers()
    pointer.mover(SOBRE_PROXIMA_SEMANA)
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    pointer.soltar()
    vi.useRealTimers()

    expect(cardTitle()).toHaveTextContent('14 dez – 20 dez')
    expectNoDragMarks()
    expectNothingSaved(gate.calls)
  })

  it('Esc cancela na hora, e soltar depois no sábado não remarca', async () => {
    const { gate } = await open()
    const pointer = comecarArrastoNaGrade(PAULA)
    pointer.mover(faixa(SAT, '10:00'))
    expect(previa()).toBeInTheDocument()

    fireEvent.keyDown(document.body, { key: 'Escape' })

    expectNoDragMarks()
    pointer.soltar()
    expectNothingSaved(gate.calls)
  })

  it('Esc e soltar de volta sobre o bloco não abre o menu', async () => {
    const { gate } = await open()
    const pointer = comecarArrastoNaGrade(PAULA)
    expect(document.documentElement).toHaveAttribute('data-drag')

    fireEvent.keyDown(document.body, { key: 'Escape' })
    pointer.mover(pointer.inicio)
    pointer.soltar()

    expectNothingSaved(gate.calls)
  })

  it.each([
    ['pointercancel', (cancel: () => void) => cancel()],
    ['a janela perder o foco', () => fireEvent.blur(window)],
    ['a largura da janela mudar', () => mudarLargura(900)],
  ] as const)('%s cancela sem mensagem', async (_name, interrupt) => {
    const { gate } = await open()
    const pointer = comecarArrastoNaGrade(PAULA)
    pointer.mover(faixa(SAT, '10:00'))
    expect(previa()).toBeInTheDocument()

    interrupt(() => pointer.cancelar())

    expectNoDragMarks()
    pointer.soltar()
    expectNothingSaved(gate.calls)
  })
})

describe('clique e arraste no mesmo bloco (D-73, item 2)', () => {
  it('mover 4 px é clique: abre o menu', async () => {
    const { gate } = await open()
    const pointer = pegarBloco(PAULA)

    pointer.mover({ x: pointer.inicio.x + 4, y: pointer.inicio.y })
    expect(document.documentElement).not.toHaveAttribute('data-drag')
    pointer.soltar()

    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('mover 5 px é arraste: não abre o menu ao soltar', async () => {
    await open()
    const pointer = pegarBloco(PAULA)

    pointer.mover({ x: pointer.inicio.x + 5, y: pointer.inicio.y })
    expect(document.documentElement).toHaveAttribute('data-drag', 'ativo')
    pointer.soltar()

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('depois de um arraste cancelado, um clique volta a abrir o menu', async () => {
    const { user } = await open()
    const pointer = comecarArrastoNaGrade(PAULA)
    expect(document.documentElement).toHaveAttribute('data-drag')
    pointer.mover(COLUNA_DE_HORAS)
    pointer.soltar()

    await user.click(blockButton(PAULA))

    expect(screen.getByRole('menu')).toBeInTheDocument()
  })
})

// Toque na grade é a G-T17 (cortável). Se for cortada, sai o primeiro teste.
describe('toque (D-73, item 2)', () => {
  it('segurar parado por 400 ms começa o arraste', async () => {
    const { gate } = await open()
    vi.useFakeTimers()

    const pointer = pegarBloco(PAULA, { pointerType: 'touch' })
    act(() => {
      vi.advanceTimersByTime(399)
    })
    expect(document.documentElement).not.toHaveAttribute('data-drag')
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(document.documentElement).toHaveAttribute('data-drag', 'ativo')
    pointer.mover(faixa(SAT, '10:00'))
    pointer.soltar()
    vi.useRealTimers()

    expect(sentStart(gate.calls)).toBe(at('2026-12-19T10:00').toISOString())
  })
})

describe('recusas: nada muda e aparece o "Revisar" (CA-326 a CA-329)', () => {
  const lunchBusy = appointment(
    't1',
    '2026-12-19T10:00',
    LIA,
    'prof-1',
    'confirmed',
  )

  it.each([
    [
      PAULA,
      FRI,
      '13:30',
      'sex, 18 dez, 13:30',
      'Escolha uma data e um horário no futuro.',
    ],
    [
      PAULA,
      FRI,
      '14:00',
      'sex, 18 dez, 14:00',
      'Escolha uma data e um horário no futuro.',
    ],
    [
      PAULA,
      SUN,
      '10:00',
      'dom, 20 dez, 10:00',
      'A clínica não atende aos domingos. Escolha outro dia.',
    ],
    [
      PAULA,
      SAT,
      '10:00',
      'sáb, 19 dez, 10:00',
      'Dra. Ana Exemplo já tem uma consulta das 10:00 às 10:30 neste dia. Escolha outro horário.',
    ],
    [
      JOAO,
      SAT,
      '09:30',
      'sáb, 19 dez, 09:30',
      'Dra. Ana Exemplo já tem uma consulta das 10:00 às 10:30 neste dia. Escolha outro horário.',
    ],
    [
      JOAO,
      SAT,
      '17:30',
      'sáb, 19 dez, 17:30',
      'Horário fora do atendimento da clínica.',
    ],
  ])('%s solto em %s %s', async (patient, day, time, when, reason) => {
    const { gate } = await open([lunchBusy])

    arrastarPara(patient, day, time)

    expect(await alertText()).toBe(
      `A consulta de ${patient} não foi remarcada para ${when}. ${reason}`,
    )
    const review = screen.getByRole('button', {
      name: `Revisar remarcação de ${patient}`,
    })
    expect(screen.getByRole('alert')).not.toContainElement(review)
    expect(gate.calls).not.toHaveBeenCalled()
    expect(scheduleBlock(patient)).not.toHaveTextContent('Salvando…')
  })

  it('o foco não se move e "Revisar" abre com o dia e o horário do alvo', async () => {
    const { user } = await open()
    screen.getByRole('searchbox').focus()
    arrastarPara(PAULA, FRI, '13:30')
    expect(screen.getByRole('searchbox')).toHaveFocus()

    await user.click(await screen.findByRole('button', { name: REVIEW_PAULA }))

    dialog('Remarcar consulta')
    expect(dateField().value).toBe(FRI)
    expect(timeField().value).toBe('13:30')
    expect(timeField()).toHaveAccessibleDescription(
      'Escolha uma data e um horário no futuro.',
    )
    expect(timeField()).toHaveFocus()
  })

  it('dia que já passou: "Revisar" mostra o erro na data', async () => {
    const { user } = await open()
    arrastarPara(PAULA, THU, '10:00')

    await user.click(await screen.findByRole('button', { name: REVIEW_PAULA }))

    expect(dateField()).toHaveAccessibleDescription(
      'Escolha uma data e um horário no futuro.',
    )
  })

  it('60 minutos às 17:30: "Revisar" vem sem horário escolhido', async () => {
    const { user } = await open()
    arrastarPara(JOAO, SAT, '17:30')

    await user.click(
      await screen.findByRole('button', {
        name: 'Revisar remarcação de João Marcelo',
      }),
    )

    expect(dateField().value).toBe(SAT)
    expect(timeField().value).toBe('')
    expect(timeField()).toHaveFocus()
  })

  it('feriado', async () => {
    const lia = appointment(
      't2',
      '2026-12-23T10:00',
      LIA,
      'prof-2',
      'awaiting_confirmation',
    )
    await open([lia], {}, LIA, {
      ...SCHEDULE,
      week: '2026-12-21',
      day: '2026-12-21',
    })

    arrastarPara(LIA, '2026-12-25', '09:00')

    expect(await alertText()).toBe(
      'A consulta de Lia Exemplo não foi remarcada para sex, 25 dez, 09:00. 25/12 é feriado (Natal). Escolha outro dia.',
    )
  })

  it.each(['07:30', '18:00'])(
    'faixa esticada: soltar às %s é fora do atendimento (CA-313)',
    async (time) => {
      const early = appointment(
        't3',
        '2026-12-17T07:15',
        LIA,
        'prof-2',
        'completed',
      )
      const late = appointment(
        't4',
        '2026-12-19T17:45',
        'Caio Exemplo',
        'prof-2',
        'awaiting_confirmation',
      )
      const { gate } = await open([early, late])

      arrastarPara(PAULA, SAT, time, '07:00')

      expect(await alertText()).toBe(
        `A consulta de Paula Reis não foi remarcada para sáb, 19 dez, ${time}. Horário fora do atendimento da clínica.`,
      )
      expect(gate.calls).not.toHaveBeenCalled()
    },
  )

  it.each([
    [PAULA, '09:30'],
    [PAULA, '10:30'],
    [PAULA, '17:30'],
    [JOAO, '09:00'],
    [JOSE, '10:00'],
  ])('%s às %s do sábado só encosta ou não conflita', async (patient, time) => {
    const { gate } = await open([lunchBusy])

    arrastarPara(patient, SAT, time)

    expect(sentStart(gate.calls)).toBe(at(`2026-12-19T${time}`).toISOString())
  })

  it('a validação usa o relógio de quando solta', async () => {
    let current = NOW
    const gate = gatedApi(makeBaseApi(STORY_APPOINTMENTS))
    await openTimeGrid(gate.api, SCHEDULE, { clock: () => current })
    const pointer = comecarArrastoNaGrade(PAULA)
    pointer.mover(faixa(FRI, '14:30'))

    current = at('2026-12-18T14:45')
    pointer.soltar()

    expect(await alertText()).toMatch(/no futuro\.$/)
    expect(gate.calls).not.toHaveBeenCalled()
  })
})

describe('falha e recusa da API (CA-330, CA-342)', () => {
  it('falha: o bloco volta, o alerta aparece e o foco fica nele', async () => {
    const { gate, user } = await open()
    arrastarPara(PAULA, SAT, '10:00')
    await waitFor(() => expectBlockAt(PAULA, 'sab', 4))

    await gate.fail(0)

    expect(await alertText()).toBe(
      'Não foi possível remarcar. A consulta voltou para sex, 18 dez, 15:00.',
    )
    expectBlockAt(PAULA, 'sex', 14)
    expect(column('sab')).toHaveAccessibleName(/nenhuma consulta/)
    expect(blockButton(PAULA)).toHaveAccessibleName(/Aguardando confirmação/)
    await waitFor(() => expect(blockButton(PAULA)).toHaveFocus())

    await user.click(screen.getByRole('button', { name: REVIEW_PAULA }))
    expect(dateField().value).toBe(SAT)
    expect(timeField().value).toBe('10:00')
    expect(timeField()).not.toHaveAttribute('aria-invalid')
    expect(
      screen.getByRole('button', { name: 'Salvar nova data' }),
    ).toHaveFocus()
  })

  it('recusa com campo (horário de almoço): a mensagem vai para o "Revisar"', async () => {
    const reason = 'Dra. Ana Exemplo não atende neste horário.'
    const { gate, user } = await open([], {
      applyAppointmentAction: () =>
        Promise.reject(new ActionRefusedError(reason, 'time')),
    })
    arrastarPara(PAULA, SAT, '12:30')
    expect(sentStart(gate.calls)).toBe(at('2026-12-19T12:30').toISOString())

    await gate.succeed(0)

    expect(await alertText()).toBe(
      'A consulta de Paula Reis não foi remarcada. Revise a data e o horário.',
    )
    expectBlockAt(PAULA, 'sex', 14)
    await user.click(screen.getByRole('button', { name: REVIEW_PAULA }))
    expect(timeField()).toHaveAccessibleDescription(reason)
  })
})

describe('só arrasta quem pode ser remarcado (CA-320, CA-331)', () => {
  it.each([
    [MARCIA, true],
    [JOSE, true],
    [JOAO, true],
    ['Marcos Lima', false],
    ['Ana Júlia Souza', false],
  ])('cursor de mão em %s: %s', async (patient, draggable) => {
    await open()

    expect(blockButton(patient).classList.contains('cursor-grab')).toBe(
      draggable,
    )
  })

  it.each(['Marcos Lima', 'Ana Júlia Souza'])(
    '%s não arrasta: sem prévia, sem menu e sem chamada',
    async (patient) => {
      const { gate } = await open()

      const pointer = comecarArrastoNaGrade(patient)
      pointer.mover(faixa(SAT, '10:00'))
      expect(previa()).not.toBeInTheDocument()
      expect(document.documentElement).not.toHaveAttribute('data-drag')
      pointer.soltar()

      expectNothingSaved(gate.calls)
    },
  )

  it('confirmada que já passou é remarcada como aguardando', async () => {
    const { gate } = await open()

    arrastarPara(MARCIA, SAT, '08:30')

    expect(sentStart(gate.calls)).toBe(at('2026-12-19T08:30').toISOString())
    await gate.succeed(0)
    await waitFor(() =>
      expect(blockItem(MARCIA)).toHaveTextContent(
        'Aguardando · Dra. Ana Exemplo',
      ),
    )
  })

  it('bloco salvando não arrasta', async () => {
    const { gate } = await open()
    arrastarPara(PAULA, SAT, '10:00')
    await waitFor(() => expectBlockAt(PAULA, 'sab', 4))
    expect(blockButton(PAULA)).not.toHaveClass('cursor-grab')

    const pointer = comecarArrastoNaGrade(PAULA)
    expect(previa()).not.toBeInTheDocument()
    pointer.mover(faixa(SAT, '11:00'))
    pointer.soltar()

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })
})

describe('prévia, origem e indisponíveis (CA-333, CA-334, CA-342)', () => {
  it('a origem fica no lugar, tracejada, desde o começo', async () => {
    await open()

    comecarArrastoNaGrade(PAULA)

    expectBlockAt(PAULA, 'sex', 14)
    expect(
      blockItem(PAULA).querySelector('.outline-dashed'),
    ).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('data-drag', 'ativo')
  })

  it('lista as faixas indisponíveis da semana inteira', async () => {
    await open()

    comecarArrastoNaGrade(PAULA)

    for (const day of [MON, '2026-12-15', WED, THU, SUN]) {
      expect(listradas(day)).toHaveLength(20)
    }
    expect(listradas(FRI)).toHaveLength(13)
    expect(listradas(FRI).at(-1)).toBe('14:00')
    expect(listradas(SAT)).toEqual([])
  })

  it.each([
    [PAULA, ['10:00']],
    [JOAO, ['09:30', '10:00', '17:30']],
    [JOSE, []],
  ])('no sábado, arrastando %s, ficam listradas %j', async (patient, times) => {
    await open([
      appointment('t1', '2026-12-19T10:00', LIA, 'prof-1', 'confirmed'),
    ])

    comecarArrastoNaGrade(patient)

    expect(document.documentElement).toHaveAttribute('data-drag')
    expect(listradas(SAT)).toEqual(times)
  })

  it('a prévia aparece no encaixe, com hora e paciente', async () => {
    await open()
    const pointer = comecarArrastoNaGrade(PAULA)

    pointer.mover(faixa(SAT, '10:00'))

    const preview = previa()!
    expect(preview).toHaveTextContent('10:00 · Paula Reis')
    expect(preview).toHaveAttribute('aria-hidden', 'true')
    expect(preview.closest('[data-schedule-day]')).toHaveAttribute(
      'data-schedule-day',
      SAT,
    )
    expect(preview.style.top).toBe(`${4 * SLOT}px`)
    expect(preview.style.height).toBe(`${SLOT}px`)
  })

  it('a prévia tem a altura da duração', async () => {
    await open()
    const pointer = comecarArrastoNaGrade(JOAO)

    pointer.mover(faixa(SAT, '10:00'))

    expect(previa()!.style.height).toBe(`${2 * SLOT}px`)
  })

  it('sobre alvo inválido diz "Indisponível" e o cursor muda', async () => {
    await open()
    const pointer = comecarArrastoNaGrade(PAULA)

    pointer.mover(faixa(SUN, '10:00'))

    expect(previa()).toHaveTextContent('Indisponível')
    expect(previa()).toHaveAttribute('aria-hidden', 'true')
    expect(document.documentElement).toHaveAttribute('data-drag', 'invalido')
  })

  it.each([
    ['na origem', faixa(FRI, '15:00')],
    ['fora das colunas', { x: 300, y: BODY_TOP - 100 }],
  ])('não há prévia %s', async (_name, point) => {
    await open()
    const pointer = comecarArrastoNaGrade(PAULA)
    pointer.mover(faixa(SAT, '10:00'))
    expect(previa()).toBeInTheDocument()

    pointer.mover(point)

    expect(previa()).not.toBeInTheDocument()
  })

  it('nomes acessíveis e regiões vivas não mudam durante o arraste', async () => {
    await open()
    const snapshot = () => [
      ...within(scheduleCard())
        .getAllByRole('button')
        .map((button) => button.textContent),
      ...within(scheduleCard())
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
      ...Array.from(
        document.querySelectorAll('[aria-live], [role="status"]'),
        (region) => region.textContent,
      ),
    ]
    const name = blockButton(PAULA).textContent
    const before = snapshot()

    const pointer = comecarArrastoNaGrade(PAULA)
    expect(document.documentElement).toHaveAttribute('data-drag')
    pointer.mover(faixa(SAT, '10:00'))
    expect(blockButton(PAULA).textContent).toBe(name)
    expect(snapshot()).toEqual(before)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(snapshot()).toEqual(before)
  })
})

describe('atalhos, menu e recarga durante o arraste (CA-335)', () => {
  it.each(['{ArrowRight}', '{ArrowLeft}', 't', '/', '?'])(
    'a tecla %s não faz nada e soltar ainda remarca',
    async (key) => {
      const { gate, user, changes } = await open()
      const pointer = comecarArrastoNaGrade(PAULA)
      expect(document.documentElement).toHaveAttribute('data-drag')

      await user.keyboard(key)

      expect(changes).toEqual([])
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(document.body).toHaveFocus()
      pointer.mover(faixa(SAT, '10:00'))
      pointer.soltar()
      expect(gate.calls).toHaveBeenCalledTimes(1)
    },
  )

  it('um menu aberto fecha quando o arraste começa', async () => {
    const { user } = await open()
    await user.click(blockButton('Rui Teixeira'))
    expect(screen.getByRole('menu')).toBeInTheDocument()

    comecarArrastoNaGrade(PAULA)

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('data-drag')
  })

  it('se o bloco some da grade, o arraste é cancelado sem mensagem', async () => {
    let gone = false
    const base = makeBaseApi(STORY_APPOINTMENTS)
    const { gate } = await open([], {
      listAppointments: async (week) =>
        (await base.listAppointments(week)).filter(
          (a) => !gone || a.id !== 'a6',
        ),
    })
    const pointer = comecarArrastoNaGrade(PAULA)
    expect(document.documentElement).toHaveAttribute('data-drag')

    gone = true
    act(() => {
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })

    await waitFor(() => expect(() => blockItem(PAULA)).toThrow())
    await waitFor(expectNoDragMarks)
    pointer.soltar(faixa(SAT, '10:00'))
    expectNothingSaved(gate.calls)
  })
})
