/**
 * Visão "Horários" sem ações (história 07, CA-300, CA-301, CA-303 a CA-309,
 * CA-311 a CA-316, CA-339 e CA-340; D-68 a D-72 e D-78;
 * `docs/design/grade-de-horarios.md`). Menu e foco no bloco ficam em G-T7; o
 * arraste, em G-T11.
 *
 * O jsdom não calcula layout, então o contrato com o componente é:
 * - card: `<section>` rotulada pelo `h2`; cada dia: `<section>` rotulada pelo
 *   `h3`, com os blocos em `ul > li`;
 * - corpo de cada coluna: `data-schedule-day="YYYY-MM-DD"`; faixas dentro dele:
 *   `data-schedule-slot="HH:MM"`, com a classe `h-[48px]` e, fora do
 *   atendimento, `bg-unavailable`;
 * - rótulos de hora: `data-schedule-hour="HH:MM"`;
 * - linha de "agora": `data-schedule-now`, com `data-top` (em faixas) e `top`;
 * - bloco: dentro do `li`, `data-schedule-block` com `data-top`, `data-height`
 *   (em faixas), `data-lane`, `data-lanes` e `top`, `height`, `left`, `width`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import type { AgendaApi } from '@/lib/api'
import type { AgendaParams } from '@/lib/url-state'
import type { Appointment } from '@/lib/types'
import {
  FRIDAY,
  NOW,
  SCHEDULE,
  STORY_APPOINTMENTS,
  appointment,
  blockItem,
  card,
  dayColumn,
  dialog,
  makeBaseApi,
  renderScreen,
  scheduleBlock,
  scheduleCard,
  type User,
} from './helpers/agenda-harness'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  window.localStorage.clear()
})

const NEXT_WEEK: AgendaParams = {
  ...SCHEDULE,
  week: '2026-12-21',
  day: '2026-12-21',
}
const WEEK_DAYS = [14, 15, 16, 17, 18, 19, 20].map((d) => `2026-12-${d}`)
const EVERY_PATIENT = [
  'Márcia Conceição',
  'José Antônio',
  'Marcos Lima',
  'Ana Júlia Souza',
  'João Marcelo',
  'Paula Reis',
  'Rui Teixeira',
]

const apiWith = (...extra: Appointment[]) =>
  makeBaseApi([...STORY_APPOINTMENTS, ...extra])

const viewButton = (name: 'Semana' | 'Horários' | 'Mês') =>
  within(screen.getByRole('group', { name: 'Visão da agenda' })).getByRole(
    'button',
    { name },
  )
const button = (name: string) => screen.getByRole('button', { name })
const select = (name: 'Profissional' | 'Status') =>
  screen.getByRole('combobox', { name })
const search = () => screen.getByRole('searchbox', { name: 'Buscar paciente' })
const cardTitle = () =>
  within(scheduleCard()).getByRole('heading', { level: 2 })
const liveRegion = () =>
  document.querySelector<HTMLElement>('[aria-live="polite"]')!

/** O que se vê: o texto sem os pedaços só para leitor de tela. */
function visibleText(element: Element): string {
  const copy = element.cloneNode(true) as Element
  copy.querySelectorAll('.sr-only').forEach((hidden) => hidden.remove())
  return copy.textContent ?? ''
}

const columnTop = (name: RegExp) =>
  visibleText(within(dayColumn(name)).getByRole('heading', { level: 3 }))

/** Pacientes com bloco na grade, na ordem do documento. */
function patientsShown() {
  return within(scheduleCard())
    .queryAllByRole('listitem')
    .map(
      (li) =>
        EVERY_PATIENT.concat('Lia Exemplo', 'Caio Exemplo').find((name) =>
          li.textContent?.includes(name),
        ) ?? li.textContent,
    )
}

function columnBody(day: string) {
  const body = scheduleCard().querySelector<HTMLElement>(
    `[data-schedule-day="${day}"]`,
  )
  if (!body) throw new Error(`Coluna ${day} não encontrada`)
  return body
}

const slot = (day: string, time: string) =>
  columnBody(day).querySelector<HTMLElement>(`[data-schedule-slot="${time}"]`)

const hourLabels = () =>
  [...scheduleCard().querySelectorAll('[data-schedule-hour]')].map(
    (label) => label.textContent,
  )

const nowLines = () => [
  ...scheduleCard().querySelectorAll<HTMLElement>('[data-schedule-now]'),
]

function position(patient: string) {
  const { top, height, lane, lanes } = scheduleBlock(patient).dataset
  return { top, height, lane, lanes }
}

/** Espera os blocos e os nomes dos profissionais. */
async function ready() {
  await waitFor(() => {
    expect(
      within(scheduleCard()).getAllByRole('listitem').length,
    ).toBeGreaterThan(0)
    expect(scheduleCard()).toHaveTextContent('Dra. Ana Exemplo')
  })
}

/** Espera uma grade que pode não ter nenhum bloco. */
async function loaded() {
  await waitFor(() =>
    expect(scheduleCard()).not.toHaveAttribute('aria-busy', 'true'),
  )
}

async function openGrid(
  params: AgendaParams = SCHEDULE,
  api: AgendaApi = apiWith(),
  options: Parameters<typeof renderScreen>[2] = {},
) {
  const view = renderScreen(params, api, options)
  await loaded()
  return view
}

async function weekReady() {
  await waitFor(() => expect(card()).not.toHaveAttribute('aria-busy', 'true'))
  await waitFor(() =>
    expect(button('Nova consulta')).not.toHaveAttribute('aria-disabled'),
  )
}

describe('controle com três visões (CA-300)', () => {
  it('o Tab passa por "Horários" entre "Semana" e "Mês"', async () => {
    const { user } = renderScreen(FRIDAY, apiWith())
    await weekReady()
    for (const name of [
      'Semana',
      'Horários',
      'Mês',
      'Semana anterior',
      'Hoje',
      'Próxima semana',
      'Atalhos de teclado',
      'Nova consulta',
    ]) {
      await user.tab()
      expect(button(name)).toHaveFocus()
    }
  })
})

describe('trocar para Horários e voltar (CA-301)', () => {
  const FILTERED: AgendaParams = {
    ...FRIDAY,
    professionalId: 'prof-1',
    status: 'awaiting_confirmation',
    query: 'paula',
  }
  const FILTERS = 'prof=prof-1&status=awaiting_confirmation&q=paula'

  async function activate(user: User, how: string) {
    if (how === 'clique') await user.click(viewButton('Horários'))
    else {
      act(() => viewButton('Horários').focus())
      await user.keyboard(how === 'Enter' ? '{Enter}' : ' ')
    }
  }

  it.each(['clique', 'Enter', 'Espaço'])(
    '%s em "Horários" abre a grade, com os filtros e o foco no botão',
    async (how) => {
      const { user, lastUrl, changes } = renderScreen(FILTERED, apiWith())
      await weekReady()
      await activate(user, how)

      expect(lastUrl()).toBe(
        `semana=2026-12-14&dia=2026-12-18&visao=horarios&${FILTERS}`,
      )
      expect(changes).toHaveLength(1)
      expect(changes[0].replace).toBe(false)
      expect(viewButton('Horários')).toHaveAttribute('aria-pressed', 'true')
      expect(viewButton('Semana')).toHaveAttribute('aria-pressed', 'false')
      expect(viewButton('Horários')).toHaveFocus()
      expect(cardTitle()).toHaveTextContent('Horários · 14 dez – 20 dez')
      expect(
        screen.queryByRole('group', { name: 'Dias da semana' }),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole('region', { name: /^Consultas · / }),
      ).not.toBeInTheDocument()
      expect(select('Profissional')).toHaveValue('prof-1')
      expect(select('Status')).toHaveValue('awaiting_confirmation')
      expect(search()).toHaveValue('paula')
    },
  )

  it('"Semana" volta à URL de antes', async () => {
    const { user, lastUrl } = renderScreen(FILTERED, apiWith())
    await weekReady()
    await user.click(viewButton('Horários'))
    await user.click(viewButton('Semana'))
    expect(lastUrl()).toBe(`semana=2026-12-14&dia=2026-12-18&${FILTERS}`)
    expect(card()).toBeInTheDocument()
  })

  it('clicar em "Horários" com a grade na tela não muda nada', async () => {
    const { user, changes } = await openGrid()
    await user.click(viewButton('Horários'))
    expect(changes).toHaveLength(0)
    expect(scheduleCard()).toBeInTheDocument()
  })
})

describe('navegar na grade (CA-303)', () => {
  const NEXT_URL = 'semana=2026-12-21&dia=2026-12-21&visao=horarios'

  it.each(['botão', 'seta'])(
    'a próxima semana por %s mantém a grade e cria entrada no histórico',
    async (how) => {
      const { user, lastUrl, changes } = await openGrid()
      if (how === 'botão') await user.click(button('Próxima semana'))
      else await user.keyboard('{ArrowRight}')
      expect(cardTitle()).toHaveTextContent('Horários · 21 dez – 27 dez')
      expect(lastUrl()).toBe(NEXT_URL)
      expect(changes.at(-1)?.replace).toBe(false)
    },
  )

  it('T volta para a grade da semana de hoje', async () => {
    const { user, lastUrl } = await openGrid(NEXT_WEEK)
    await user.keyboard('t')
    expect(cardTitle()).toHaveTextContent('Horários · 14 dez – 20 dez')
    expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-18&visao=horarios')
  })

  it('a ajuda mostra os textos da semana', async () => {
    const { user } = await openGrid()
    await user.keyboard('?')
    const help = within(dialog('Atalhos de teclado'))
    expect(help.getByText('Semana anterior')).toBeInTheDocument()
    expect(help.getByText('Próxima semana')).toBeInTheDocument()
  })
})

describe('grade, mês e "Ver consulta" (CA-304)', () => {
  it('ir ao mês e voltar leva à mesma grade', async () => {
    const { user, lastUrl } = await openGrid()
    await user.click(viewButton('Mês'))
    expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-18&visao=mes')
    await user.click(viewButton('Horários'))
    expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-18&visao=horarios')
    expect(cardTitle()).toHaveTextContent('Horários · 14 dez – 20 dez')
  })

  it('abrir um dia no mês leva à visão da semana', async () => {
    const { user, lastUrl } = await openGrid()
    await user.click(viewButton('Mês'))
    const month = await screen.findByRole('grid')
    await user.click(
      within(month).getByRole('button', {
        name: /^Quarta, 16 de dezembro, \d/,
      }),
    )
    expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-16')
    expect(card()).toBeInTheDocument()
  })

  it('"Ver consulta" mantém a grade e vai para a semana da consulta', async () => {
    const { user, lastUrl } = await openGrid(NEXT_WEEK)
    await waitFor(() =>
      expect(button('Nova consulta')).not.toHaveAttribute('aria-disabled'),
    )
    await user.click(button('Nova consulta'))
    const form = within(dialog('Nova consulta'))
    await user.type(form.getByLabelText('Paciente'), 'Lia Exemplo')
    fireEvent.change(form.getByLabelText('Profissional'), {
      target: { value: 'prof-2' },
    })
    fireEvent.change(form.getByLabelText('Data'), {
      target: { value: '2026-12-19' },
    })
    fireEvent.change(form.getByLabelText('Horário'), {
      target: { value: '16:30' },
    })
    await user.click(form.getByRole('button', { name: 'Criar consulta' }))
    await user.click(
      await screen.findByRole('button', {
        name: 'Ver consulta de Lia Exemplo',
      }),
    )
    expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-19&visao=horarios')
    await ready()
    expect(blockItem('Lia Exemplo')).toHaveTextContent('16:30 · Lia Exemplo')
  })
})

describe('colunas, linhas e topo (CA-305)', () => {
  it('há 7 colunas, de segunda 14 a domingo 20', async () => {
    await openGrid()
    await ready()
    const tops = within(scheduleCard())
      .getAllByRole('heading', { level: 3 })
      .map(visibleText)
    const expected = [
      /Seg\s*14/i,
      /Ter\s*15/i,
      /Qua\s*16/i,
      /Qui\s*17/i,
      /Sex\s*18/i,
      /Sáb\s*19/i,
      /Dom\s*20/i,
    ]
    expect(tops).toHaveLength(7)
    expected.forEach((pattern, i) => expect(tops[i]).toMatch(pattern))
  })

  it('o topo mostra a contagem do dia e "HOJE" só hoje', async () => {
    await openGrid()
    await ready()
    expect(columnTop(/^Quarta, 16/)).toMatch(/4\s*consultas/)
    expect(columnTop(/^Sexta, 18/)).toMatch(/1\s*consulta/)
    expect(columnTop(/^Sexta, 18/)).toMatch(/hoje/i)
    expect(columnTop(/^Quarta, 16/)).not.toMatch(/hoje/i)
    expect(columnTop(/^Segunda, 14/)).toContain('Nenhuma')
  })

  it('a coluna de horas tem 20 rótulos, das 08:00 às 17:30', async () => {
    await openGrid()
    await ready()
    const labels = hourLabels()
    expect(labels).toHaveLength(20)
    expect(labels.slice(0, 3)).toEqual(['08:00', '08:30', '09:00'])
    expect(labels.at(-1)).toBe('17:30')
  })

  it('cada coluna tem 20 faixas de 48 px', async () => {
    await openGrid()
    await ready()
    for (const day of WEEK_DAYS) {
      const slots = columnBody(day).querySelectorAll('[data-schedule-slot]')
      expect(slots).toHaveLength(20)
      slots.forEach((s) => expect(s).toHaveClass('h-[48px]'))
    }
  })

  it('o filtro de status não muda os números do topo', async () => {
    const { user } = await openGrid()
    await ready()
    await user.selectOptions(select('Status'), 'confirmed')
    expect(columnTop(/^Quarta, 16/)).toMatch(/4\s*consultas/)
    expect(columnTop(/^Sexta, 18/)).toMatch(/1\s*consulta/)
  })
})

describe('domingo e feriado (CA-306)', () => {
  it('o domingo tem fundo de dia fechado e "Sem atendimento"', async () => {
    await openGrid()
    await ready()
    expect(columnBody('2026-12-20')).toHaveClass('bg-line-2')
    expect(columnBody('2026-12-19')).not.toHaveClass('bg-line-2')
    expect(columnTop(/^Domingo, 20/)).toContain('Sem atendimento')
  })

  it('o feriado tem o fundo de dia fechado e o nome no topo', async () => {
    await openGrid(NEXT_WEEK)
    expect(columnBody('2026-12-25')).toHaveClass('bg-line-2')
    expect(columnTop(/^Sexta, 25/)).toContain('Natal')
    expect(columnTop(/^Domingo, 27/)).toContain('Sem atendimento')
  })

  it('consulta marcada no domingo aparece no horário dela', async () => {
    await openGrid(
      SCHEDULE,
      apiWith(
        appointment(
          'x1',
          '2026-12-20T10:00',
          'Lia Exemplo',
          'prof-2',
          'confirmed',
        ),
      ),
    )
    await ready()
    expect(dayColumn(/^Domingo, 20/)).toContainElement(blockItem('Lia Exemplo'))
    expect(position('Lia Exemplo').top).toBe('4')
  })
})

describe('linha de "agora" (CA-307)', () => {
  it('só há uma, na sexta, no topo das 14:00, escondida do leitor', async () => {
    await openGrid()
    await ready()
    const lines = nowLines()
    expect(lines).toHaveLength(1)
    expect(columnBody('2026-12-18')).toContainElement(lines[0])
    expect(lines[0]).toHaveAttribute('data-top', '12')
    expect(lines[0].style.top).toBe('576px')
    expect(lines[0]).toHaveAttribute('aria-hidden', 'true')
  })

  it('anda com o relógio da tela', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(NOW)
    await openGrid(SCHEDULE, apiWith(), { clock: () => new Date() })
    await ready()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15 * 60_000)
    })
    expect(Number(nowLines()[0].dataset.top)).toBeCloseTo(12.5, 1)
  })

  it('não aparece em outra semana', async () => {
    await openGrid(NEXT_WEEK)
    expect(nowLines()).toHaveLength(0)
  })

  it.each(['07:30', '18:00'])(
    'não aparece com agora fora da faixa de horas (%s)',
    async (time) => {
      await openGrid(SCHEDULE, apiWith(), {
        now: new Date(`2026-12-18T${time}:00-03:00`),
      })
      await ready()
      expect(nowLines()).toHaveLength(0)
    },
  )
})

describe('bloco: posição, altura e texto (CA-308)', () => {
  it('Paula começa às 15:00 de sexta e ocupa uma faixa', async () => {
    await openGrid()
    await ready()
    expect(dayColumn(/^Sexta, 18/)).toContainElement(blockItem('Paula Reis'))
    expect(position('Paula Reis')).toMatchObject({ top: '14', height: '1' })
    expect(scheduleBlock('Paula Reis').style.top).toBe('672px')
    expect(scheduleBlock('Paula Reis').style.height).toBe('48px')
  })

  it('a consulta de 60 minutos ocupa duas faixas', async () => {
    await openGrid()
    await ready()
    expect(position('João Marcelo')).toMatchObject({ top: '12', height: '2' })
    expect(scheduleBlock('João Marcelo').style.height).toBe('96px')
  })

  it.each([
    ['Paula Reis', '15:00 · Paula Reis', 'Aguardando · Dra. Ana Exemplo'],
    [
      'João Marcelo',
      '14:00 · João Marcelo',
      'Não compareceu · Dra. Ana Exemplo',
    ],
    ['Marcos Lima', '10:00 · Marcos Lima', 'Cancelada · Dra. Ana Exemplo'],
  ])('o bloco de %s mostra as duas linhas', async (patient, first, second) => {
    await openGrid()
    await ready()
    const block = within(blockItem(patient))
    expect(block.getByText(first)).toBeInTheDocument()
    expect(block.getByText(second)).toBeInTheDocument()
  })

  it('o texto da cancelada é riscado', async () => {
    await openGrid()
    await ready()
    const block = within(blockItem('Marcos Lima'))
    for (const text of [
      '10:00 · Marcos Lima',
      'Cancelada · Dra. Ana Exemplo',
    ]) {
      expect(block.getByText(text).closest('.line-through')).not.toBeNull()
    }
  })

  it.each([
    ['Paula Reis', 'awaiting-confirmation'],
    ['Márcia Conceição', 'confirmed'],
    ['Ana Júlia Souza', 'completed'],
    ['Marcos Lima', 'cancelled'],
    ['João Marcelo', 'no-show'],
  ])('o bloco de %s tem a cor do status', async (patient, token) => {
    await openGrid()
    await ready()
    expect(
      blockItem(patient).querySelector(`.bg-status-${token}-soft`),
    ).not.toBeNull()
  })

  it('o ⋯ é só visual', async () => {
    await openGrid()
    await ready()
    expect(
      within(blockItem('Paula Reis'))
        .getByText('⋯')
        .closest('[aria-hidden="true"]'),
    ).not.toBeNull()
  })
})

describe('duração e início fora do passo (CA-309)', () => {
  const extra = () =>
    apiWith(
      appointment(
        'x1',
        '2026-12-19T09:00',
        'Lia Exemplo',
        'prof-2',
        'awaiting_confirmation',
        45,
      ),
      appointment(
        'x2',
        '2026-12-19T11:00',
        'Caio Exemplo',
        'prof-1',
        'confirmed',
        15,
      ),
      appointment(
        'x3',
        '2026-12-19T08:15',
        'Bia Exemplo',
        'prof-2',
        'awaiting_confirmation',
      ),
    )

  it.each([
    ['Lia Exemplo', '2', '1.5'],
    ['Caio Exemplo', '6', '0.5'],
    ['Bia Exemplo', '0.5', '1'],
  ])('%s fica no minuto exato', async (patient, top, height) => {
    await openGrid(SCHEDULE, extra())
    await ready()
    expect(position(patient)).toMatchObject({ top, height })
  })

  it('o bloco de 15 minutos mostra só a primeira linha', async () => {
    await openGrid(SCHEDULE, extra())
    await ready()
    const text = visibleText(blockItem('Caio Exemplo'))
    expect(text).toContain('11:00 · Caio Exemplo')
    expect(text).not.toContain('Confirmada')
    expect(blockItem('Lia Exemplo')).toHaveTextContent(
      'Aguardando · Dr. Bruno Fictício',
    )
  })
})

describe('blocos no mesmo horário (CA-311, CA-312)', () => {
  it('dividem a coluna, e quem só encosta fica com a largura toda', async () => {
    await openGrid(
      SCHEDULE,
      apiWith(
        appointment(
          'x1',
          '2026-12-16T08:30',
          'Lia Exemplo',
          'prof-2',
          'awaiting_confirmation',
        ),
      ),
    )
    await ready()
    expect(position('Lia Exemplo')).toMatchObject({ lane: '0', lanes: '2' })
    expect(position('Márcia Conceição')).toMatchObject({
      lane: '1',
      lanes: '2',
    })
    expect(position('José Antônio')).toMatchObject({ lane: '0', lanes: '1' })
    const [lia, marcia, jose] = [
      'Lia Exemplo',
      'Márcia Conceição',
      'José Antônio',
    ].map((p) => scheduleBlock(p).style)
    expect(lia.width).toBe(marcia.width)
    expect(lia.width).not.toBe(jose.width)
    expect(lia.left).not.toBe(marcia.left)
  })

  it('o filtro tira a trilha de quem sumiu', async () => {
    const { user } = await openGrid(
      SCHEDULE,
      apiWith(
        appointment(
          'x1',
          '2026-12-18T16:00',
          'Lia Exemplo',
          'prof-1',
          'awaiting_confirmation',
        ),
      ),
    )
    await ready()
    expect(position('Lia Exemplo')).toMatchObject({ lane: '0', lanes: '2' })
    expect(position('Rui Teixeira')).toMatchObject({ lane: '1', lanes: '2' })
    await user.selectOptions(select('Status'), 'awaiting_confirmation')
    expect(patientsShown()).not.toContain('Rui Teixeira')
    expect(position('Lia Exemplo')).toMatchObject({ lane: '0', lanes: '1' })
  })

  it('sobreposição em cadeia forma um grupo de duas trilhas', async () => {
    const { user } = await openGrid(
      SCHEDULE,
      apiWith(
        appointment(
          'x1',
          '2026-12-16T14:30',
          'Lia Exemplo',
          'prof-2',
          'confirmed',
          60,
        ),
        appointment(
          'x2',
          '2026-12-16T15:00',
          'Caio Exemplo',
          'prof-1',
          'confirmed',
        ),
      ),
    )
    await ready()
    expect(position('João Marcelo')).toMatchObject({ lane: '0', lanes: '2' })
    expect(position('Lia Exemplo')).toMatchObject({ lane: '1', lanes: '2' })
    expect(position('Caio Exemplo')).toMatchObject({ lane: '0', lanes: '2' })
    await user.selectOptions(select('Profissional'), 'prof-1')
    expect(position('João Marcelo')).toMatchObject({ lanes: '1' })
    expect(position('Caio Exemplo')).toMatchObject({ lanes: '1' })
  })
})

describe('consulta fora das 08:00 às 18:00 (CA-313)', () => {
  const extra = () =>
    apiWith(
      appointment(
        'x1',
        '2026-12-17T07:15',
        'Lia Exemplo',
        'prof-2',
        'completed',
      ),
      appointment(
        'x2',
        '2026-12-19T17:45',
        'Caio Exemplo',
        'prof-2',
        'awaiting_confirmation',
      ),
    )

  async function open() {
    const view = await openGrid(SCHEDULE, extra())
    await ready()
    return view
  }

  it('a grade estica de 07:00 até a faixa das 18:00', async () => {
    await open()
    expect(hourLabels()).toHaveLength(23)
    expect(hourLabels()[0]).toBe('07:00')
    expect(hourLabels().at(-1)).toBe('18:00')
    expect(position('Lia Exemplo').top).toBe('0.5')
    expect(position('Caio Exemplo')).toMatchObject({
      top: '21.5',
      height: '1',
    })
  })

  it('as faixas fora do atendimento são listradas em todas as colunas', async () => {
    await open()
    for (const day of WEEK_DAYS) {
      for (const time of ['07:00', '07:30', '18:00']) {
        expect(slot(day, time)).toHaveClass('bg-unavailable')
      }
      for (const time of ['08:00', '17:30']) {
        expect(slot(day, time)).not.toHaveClass('bg-unavailable')
      }
    }
  })

  it('filtrar não muda a altura da grade', async () => {
    const { user } = await open()
    await user.selectOptions(select('Profissional'), 'prof-1')
    expect(patientsShown()).not.toContain('Lia Exemplo')
    expect(patientsShown()).not.toContain('Caio Exemplo')
    expect(hourLabels()).toHaveLength(23)
  })

  it('a semana sem consultas fora volta às 08:00 às 17:30', async () => {
    const { user } = await open()
    await user.click(button('Próxima semana'))
    await loaded()
    expect(hourLabels()).toHaveLength(20)
    expect(hourLabels()[0]).toBe('08:00')
  })
})

describe('filtros na grade (CA-314)', () => {
  it.each([
    [
      'profissional',
      (user: User) => user.selectOptions(select('Profissional'), 'prof-1'),
      ['Márcia Conceição', 'Marcos Lima', 'João Marcelo', 'Paula Reis'],
    ],
    [
      'status',
      (user: User) => user.selectOptions(select('Status'), 'confirmed'),
      ['Márcia Conceição'],
    ],
    [
      'busca',
      (user: User) => user.type(search(), 'jo'),
      ['José Antônio', 'João Marcelo'],
    ],
  ])('o filtro de %s vale na semana toda', async (_name, apply, expected) => {
    const { user } = await openGrid()
    await ready()
    expect(patientsShown()).toEqual(EVERY_PATIENT)
    await apply(user)
    expect(patientsShown()).toEqual(expected)
  })

  it('a busca acha uma consulta fora do dia da URL', async () => {
    const { user } = await openGrid({ ...SCHEDULE, day: '2026-12-16' })
    await ready()
    await user.type(search(), 'paula')
    expect(patientsShown()).toEqual(['Paula Reis'])
    expect(columnTop(/^Quarta, 16/)).toMatch(/4\s*consultas/)
  })

  it('só o profissional muda os números do topo', async () => {
    const { user } = await openGrid()
    await ready()
    await user.selectOptions(select('Profissional'), 'prof-1')
    expect(columnTop(/^Quarta, 16/)).toMatch(/2\s*consultas/)
    expect(columnTop(/^Sexta, 18/)).toMatch(/1\s*consulta/)
  })
})

describe('semana sem blocos (CA-315)', () => {
  const clear = () =>
    within(scheduleCard()).queryByRole('button', { name: 'Limpar filtros' })

  it('com busca, a grade continua e "Limpar filtros" traz os blocos', async () => {
    const { user } = await openGrid()
    await ready()
    await user.type(search(), 'zz')
    expect(scheduleCard()).toHaveTextContent(
      'Nenhuma consulta para “zz” nesta semana.',
    )
    expect(patientsShown()).toEqual([])
    expect(hourLabels()).toHaveLength(20)
    expect(
      within(scheduleCard()).getAllByRole('heading', { level: 3 }),
    ).toHaveLength(7)
    await user.click(clear()!)
    expect(search()).toHaveValue('')
    expect(patientsShown()).toEqual(EVERY_PATIENT)
  })

  it('com filtros, diz "com esses filtros"', async () => {
    const { user } = await openGrid()
    await ready()
    await user.selectOptions(select('Status'), 'no_show')
    await user.selectOptions(select('Profissional'), 'prof-2')
    expect(scheduleCard()).toHaveTextContent(
      'Nenhuma consulta com esses filtros nesta semana.',
    )
    expect(clear()).toBeInTheDocument()
  })

  it('sem filtros, não há botão', async () => {
    await openGrid(NEXT_WEEK)
    expect(scheduleCard()).toHaveTextContent('Nenhuma consulta nesta semana.')
    expect(clear()).not.toBeInTheDocument()
  })
})

describe('carregando e erro (CA-316)', () => {
  it('carregando, a grade fica sem blocos, ocupada e com "…"', async () => {
    renderScreen(SCHEDULE, {
      ...apiWith(),
      listAppointments: () => new Promise<Appointment[]>(() => {}),
    })
    expect(scheduleCard()).toHaveAttribute('aria-busy', 'true')
    expect(within(scheduleCard()).queryByRole('listitem')).toBeNull()
    expect(columnTop(/^Quarta, 16/)).toContain('…')
    expect(scheduleCard()).not.toHaveTextContent('Nenhuma consulta')
  })

  it('no erro, mostra o alerta e "—"; "Tentar de novo" recupera', async () => {
    const base = apiWith()
    let failing = true
    const { user } = renderScreen(SCHEDULE, {
      ...base,
      listAppointments: (week) =>
        failing
          ? Promise.reject(new Error('falhou'))
          : base.listAppointments(week),
    })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Não foi possível carregar a agenda')
    expect(columnTop(/^Quarta, 16/)).toContain('—')
    failing = false
    await user.click(button('Tentar de novo'))
    await ready()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(cardTitle()).toHaveFocus()
  })
})

describe('estrutura acessível (CA-339)', () => {
  it('há 7 títulos h3 com o dia, a contagem e a situação', async () => {
    await openGrid()
    await ready()
    expect(screen.queryByRole('grid')).not.toBeInTheDocument()
    const headings = within(scheduleCard()).getAllByRole('heading', {
      level: 3,
    })
    const names = [
      'Segunda, 14 de dezembro, nenhuma consulta',
      'Terça, 15 de dezembro, nenhuma consulta',
      'Quarta, 16 de dezembro, 4 consultas',
      'Quinta, 17 de dezembro, nenhuma consulta',
      'Sexta, 18 de dezembro, 1 consulta, hoje',
      'Sábado, 19 de dezembro, nenhuma consulta',
      'Domingo, 20 de dezembro, nenhuma consulta, sem atendimento',
    ]
    expect(headings).toHaveLength(7)
    headings.forEach((heading, i) =>
      expect(heading).toHaveAccessibleName(names[i]),
    )
  })

  it('a quarta tem uma lista de 5 blocos, na ordem de início', async () => {
    await openGrid()
    await ready()
    const items = within(
      within(dayColumn(/^Quarta, 16/)).getByRole('list'),
    ).getAllByRole('listitem')
    const order = [
      'Márcia Conceição',
      'José Antônio',
      'Marcos Lima',
      'Ana Júlia Souza',
      'João Marcelo',
    ]
    expect(items).toHaveLength(5)
    items.forEach((item, i) => expect(item).toHaveTextContent(order[i]))
  })

  it.each([/^Segunda/, /^Terça/, /^Quinta/, /^Sábado/, /^Domingo/])(
    'o dia sem blocos (%s) não tem lista',
    async (name) => {
      await openGrid()
      await ready()
      expect(within(dayColumn(name)).queryByRole('list')).toBeNull()
    },
  )

  it('horas, faixas e a linha de "agora" ficam fora da árvore', async () => {
    await openGrid()
    await ready()
    const hidden = scheduleCard().querySelectorAll(
      '[data-schedule-hour], [data-schedule-slot], [data-schedule-now]',
    )
    expect(hidden.length).toBeGreaterThan(20)
    hidden.forEach((element) =>
      expect(element.closest('[aria-hidden="true"]')).not.toBeNull(),
    )
    expect(blockItem('Paula Reis').closest('[aria-hidden="true"]')).toBeNull()
    expect(
      document.querySelector('[aria-roledescription], [aria-grabbed]'),
    ).toBeNull()
  })
})

describe('anúncios (CA-340)', () => {
  const LIVE = '[aria-live], [role="status"], [role="alert"], [role="log"]'

  it('ao abrir a grade anuncia a semana, sem região viva nova', async () => {
    const { user } = renderScreen(FRIDAY, apiWith())
    await weekReady()
    const before = document.querySelectorAll(LIVE).length
    await user.click(viewButton('Horários'))
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent(
        '7 consultas na semana de 14 a 20 de dezembro',
      ),
    )
    expect(document.querySelectorAll(LIVE)).toHaveLength(before)
  })

  it('anuncia de novo ao filtrar e ao trocar de semana', async () => {
    const { user } = await openGrid()
    await ready()
    await user.selectOptions(select('Profissional'), 'prof-1')
    expect(liveRegion()).toHaveTextContent(
      '4 consultas na semana de 14 a 20 de dezembro',
    )
    await user.click(button('Próxima semana'))
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent(
        'Nenhuma consulta na semana de 21 a 27 de dezembro',
      ),
    )
  })

  it('com busca sem resultado, diz o termo', async () => {
    const { user } = await openGrid()
    await ready()
    await user.type(search(), 'zz')
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent(
        'Nenhuma consulta para “zz” na semana de 14 a 20 de dezembro',
      ),
    )
  })
})
