/**
 * Visão do mês na tela (extra, issue #51; história 05, seção 5, CA-226 a
 * CA-245; D-49 a D-56; docs/design/visao-do-mes.md). Regras puras em
 * month-view.test.ts e month-url.test.ts. Histórico real, recarregar, celular,
 * anel de foco e axe ficam no E2E (e2e/visao-mes.spec.ts).
 *
 * Contrato assumido:
 * - Grupo "Visão da agenda" com os botões "Semana" e "Mês" (`aria-pressed`).
 * - Card `<section>` e `role="grid"` com o nome do título "Consultas · {mês}".
 *   Cada dia é um botão dentro de um `gridcell`, com o nome da D-50, item 7.
 * - Dia de outro mês: botão com `data-outside-month`. Dia sem atendimento
 *   (domingo ou feriado): botão com `data-closed`.
 * - A grade é uma só nas duas larguras; não há lista de dias (D-57). A
 *   legenda `<ul aria-label="Feriados do mês">` é só do celular, mas no jsdom,
 *   sem CSS, aparece sempre.
 */
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AgendaScreen } from '@/components/agenda/AgendaScreen'
import type { AgendaApi } from '@/lib/api'
import type { Appointment } from '@/lib/types'
import { toAgendaSearch, type AgendaParams } from '@/lib/url-state'
import {
  APPOINTMENTS,
  FRIDAY,
  NOW,
  avisoCom,
  card,
  choose,
  dayButton,
  dialog,
  gatedApi,
  makeBaseApi,
  menuButton,
  rowOf,
  type User,
} from './helpers/agenda-harness'

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.restoreAllMocks()
})

// Só as consultas de referência: dezembro tem 5 (sem canceladas).
const REFERENCE = APPOINTMENTS.filter((a) => a.id.startsWith('a'))
const DECEMBER_WEEKS = [
  '2026-11-30',
  '2026-12-07',
  '2026-12-14',
  '2026-12-21',
  '2026-12-28',
]
const MONTH: AgendaParams = { ...FRIDAY, view: 'month' }
const FEBRUARY: AgendaParams = {
  ...MONTH,
  week: '2027-02-01',
  day: '2027-02-01',
}
const JANUARY: AgendaParams = {
  ...MONTH,
  week: '2026-12-28',
  day: '2027-01-01',
}

const WED16 = 'Quarta, 16 de dezembro, 4 consultas'
const FRI18 = 'Sexta, 18 de dezembro, 1 consulta, hoje'
const SAVE_ERROR = 'Não foi possível salvar a alteração.'

const baseApi = () => makeBaseApi(REFERENCE)

function setup(initial: AgendaParams, api: AgendaApi = baseApi()) {
  const changes: Array<{ params: AgendaParams; replace: boolean }> = []
  function Harness() {
    const [params, setParams] = useState(initial)
    return (
      <AgendaScreen
        api={api}
        now={NOW}
        params={params}
        onParamsChange={(next, { replace }) => {
          changes.push({ params: next, replace })
          setParams(next)
        }}
      />
    )
  }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  )
  return {
    user,
    changes,
    lastUrl: () => toAgendaSearch(changes.at(-1)?.params ?? initial, NOW),
  }
}

/** API que segura as semanas escolhidas até o teste liberar. */
function gatedWeeks(hold: (week: string) => boolean = () => true) {
  const base = baseApi()
  const held = new Map<string, () => Promise<void>>()
  const api: AgendaApi = {
    ...base,
    listAppointments: (week) => {
      if (!hold(week)) return base.listAppointments(week)
      return new Promise<Appointment[]>((resolve, reject) => {
        held.set(week, () => base.listAppointments(week).then(resolve, reject))
      })
    },
  }
  return {
    api,
    async release(...weeks: string[]) {
      const targets = weeks.length > 0 ? weeks : [...held.keys()]
      await act(async () => {
        await Promise.all(targets.map((week) => held.get(week)?.()))
      })
      targets.forEach((week) => held.delete(week))
    },
  }
}

const viewGroup = () => screen.getByRole('group', { name: 'Visão da agenda' })
const viewButton = (name: 'Semana' | 'Horários' | 'Mês') =>
  within(viewGroup()).getByRole('button', { name })
const button = (name: string) => screen.getByRole('button', { name })
const h1 = () => screen.getByRole('heading', { level: 1 })
const grid = (month = 'dezembro de 2026') =>
  screen.getByRole('grid', { name: `Consultas · ${month}` })
const queryGrid = () => screen.queryByRole('grid')
const cell = (name: string | RegExp) =>
  within(screen.getByRole('grid')).getByRole('button', { name })
const cells = () => within(screen.getByRole('grid')).getAllByRole('button')
const title = () => within(card()).getByRole('heading', { level: 2 })
const liveRegion = () =>
  document.querySelector<HTMLElement>('[aria-live="polite"]')!
const professionalSelect = () =>
  screen.getByRole('combobox', { name: 'Profissional' })

/** O que se vê no elemento: o texto sem os pedaços só para leitor de tela. */
function visibleText(element: Element): string {
  const copy = element.cloneNode(true) as Element
  copy.querySelectorAll('.sr-only').forEach((hidden) => hidden.remove())
  return copy.textContent ?? ''
}

/** Os dias da grade que mostram alguma contagem. */
const daysWithVisibleCount = () =>
  cells().filter((c) => /consulta|…|—/.test(visibleText(c)))

/** Espera a grade do mês pedido com todas as semanas. */
async function monthReady(month = 'dezembro de 2026') {
  await waitFor(() =>
    expect(grid(month)).not.toHaveAttribute('aria-busy', 'true'),
  )
}

async function weekReady() {
  await waitFor(() => expect(card()).not.toHaveAttribute('aria-busy', 'true'))
}

/** Da visão da semana para a do mês. */
async function openMonth(user: User) {
  await user.click(viewButton('Mês'))
  await monthReady()
}

/** `keydown` no elemento com foco; `true` se ninguém chamou `preventDefault`. */
function press(key: string, init: KeyboardEventInit = {}) {
  const target = document.activeElement ?? document.body
  return fireEvent.keyDown(target, { key, ...init })
}

function focusDay(name: string | RegExp) {
  const target = cell(name)
  act(() => target.focus())
  return target
}

async function cancelPaula(user: User) {
  await choose(user, 'Paula Reis', 'Cancelar')
  await user.click(
    within(dialog('Cancelar a consulta?')).getByRole('button', {
      name: 'Cancelar consulta',
    }),
  )
}

async function createLia(user: User, date = '2026-12-19', time = '10:00') {
  await waitFor(() =>
    expect(button('Nova consulta')).not.toHaveAttribute('aria-disabled'),
  )
  await user.click(button('Nova consulta'))
  const form = within(dialog('Nova consulta'))
  await user.type(form.getByLabelText('Paciente'), 'Lia Exemplo')
  fireEvent.change(form.getByLabelText('Profissional'), {
    target: { value: 'prof-1' },
  })
  fireEvent.change(form.getByLabelText('Data'), { target: { value: date } })
  fireEvent.change(form.getByLabelText('Horário'), { target: { value: time } })
  await user.click(form.getByRole('button', { name: 'Criar consulta' }))
}

const viewCreated = () =>
  screen.queryByRole('button', { name: 'Ver consulta de Lia Exemplo' })

// CA-300 (D-68) substitui o CA-226 na lista de botões e na ordem do Tab.
describe('controle "Semana | Horários | Mês" (CA-226, CA-300)', () => {
  it('é um grupo com três botões e só "Semana" pressionado', async () => {
    setup(FRIDAY)
    await weekReady()
    expect(within(viewGroup()).getAllByRole('button')).toEqual([
      viewButton('Semana'),
      viewButton('Horários'),
      viewButton('Mês'),
    ])
    expect(viewButton('Semana')).toHaveTextContent(/^Semana$/)
    expect(viewButton('Horários')).toHaveTextContent(/^Horários$/)
    expect(viewButton('Horários')).toHaveAttribute('aria-pressed', 'false')
    expect(viewButton('Mês')).toHaveTextContent(/^Mês$/)
    expect(viewButton('Semana')).toHaveAttribute('aria-pressed', 'true')
    expect(viewButton('Mês')).toHaveAttribute('aria-pressed', 'false')
  })

  it('vem primeiro na ordem do Tab do cabeçalho', async () => {
    const { user } = setup(FRIDAY)
    await weekReady()
    await waitFor(() =>
      expect(button('Nova consulta')).not.toHaveAttribute('aria-disabled'),
    )
    const order = [
      () => viewButton('Semana'),
      () => viewButton('Horários'),
      () => viewButton('Mês'),
      () => button('Semana anterior'),
      () => button('Hoje'),
      () => button('Próxima semana'),
      () => button('Atalhos de teclado'),
      () => button('Nova consulta'),
      () => dayButton(/^Seg, 14 de dezembro/),
    ]
    for (const next of order) {
      await user.tab()
      expect(next()).toHaveFocus()
    }
  })
})

describe('trocar de visão (CA-227)', () => {
  const FILTERED: AgendaParams = {
    ...FRIDAY,
    professionalId: 'prof-1',
    status: 'confirmed',
    query: 'marc',
  }
  const SEARCH =
    'semana=2026-12-14&dia=2026-12-18&visao=mes&prof=prof-1&status=confirmed&q=marc'

  it.each(['clique', 'Enter', 'Espaço'])(
    '%s em "Mês" abre o mês, com o foco no botão e uma entrada no histórico',
    async (how) => {
      const { user, changes, lastUrl } = setup(FILTERED)
      await weekReady()
      if (how === 'clique') await user.click(viewButton('Mês'))
      else {
        act(() => viewButton('Mês').focus())
        await user.keyboard(how === 'Enter' ? '{Enter}' : ' ')
      }
      await monthReady()
      expect(h1()).toHaveTextContent('Agenda do mês')
      expect(screen.getByText('dezembro de 2026')).toBeInTheDocument()
      expect(viewButton('Mês')).toHaveAttribute('aria-pressed', 'true')
      expect(viewButton('Semana')).toHaveAttribute('aria-pressed', 'false')
      expect(viewButton('Mês')).toHaveFocus()
      expect(lastUrl()).toBe(SEARCH)
      expect(changes.map((c) => c.replace)).toEqual([false])
    },
  )

  it('a faixa de dias e o card do dia saem', async () => {
    const { user } = setup(FRIDAY)
    await weekReady()
    await openMonth(user)
    expect(
      screen.queryByRole('group', { name: 'Dias da semana' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('region', { name: 'Consultas · sex, 18 dez' }),
    ).not.toBeInTheDocument()
    expect(title()).toHaveTextContent('Consultas · dezembro de 2026')
    expect(title()).toHaveAttribute('tabindex', '-1')
  })

  it('"Mês" de novo não muda nada e "Semana" volta ao mesmo dia', async () => {
    const { user, changes, lastUrl } = setup(FILTERED)
    await weekReady()
    await openMonth(user)
    await user.click(viewButton('Mês'))
    expect(changes).toHaveLength(1)
    await user.click(viewButton('Semana'))
    expect(lastUrl()).toBe(SEARCH.replace('&visao=mes', ''))
    expect(viewButton('Semana')).toHaveFocus()
    expect(h1()).toHaveTextContent('Agenda da semana')
    expect(dayButton(/^Sex, (hoje, )?18 de dezembro/)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})

describe('grade do mês (CA-229)', () => {
  it('tem o cabeçalho de "Seg" a "Dom", 5 semanas e 35 dias', async () => {
    setup(MONTH)
    await monthReady()
    const rows = within(grid()).getAllByRole('row')
    expect(rows).toHaveLength(6)
    const headers = within(rows[0]).getAllByRole('columnheader')
    const names = 'Segunda Terça Quarta Quinta Sexta Sábado Domingo'.split(' ')
    expect(headers).toHaveLength(7)
    headers.forEach((header, index) => {
      expect(header).toHaveAccessibleName(names[index])
      expect(header).toHaveTextContent(names[index].slice(0, 3))
    })
    expect(within(grid()).getAllByRole('gridcell')).toHaveLength(35)
    expect(cells()).toHaveLength(35)
    expect(cells()[0]).toHaveAccessibleName(/^Segunda, 30 de novembro,/)
    expect(cells()[34]).toHaveAccessibleName(/^Domingo, 3 de janeiro,/)
  })

  it.each([
    ['dezembro de 2026', MONTH, DECEMBER_WEEKS],
    [
      'fevereiro de 2027',
      FEBRUARY,
      ['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22'],
    ],
    [
      'novembro de 2026',
      { ...MONTH, week: '2026-10-26', day: '2026-11-01' },
      [
        '2026-10-26',
        '2026-11-02',
        '2026-11-09',
        '2026-11-16',
        '2026-11-23',
        '2026-11-30',
      ],
    ],
  ])(
    '%s busca uma vez cada semana e nada mais',
    async (month, params, weeks) => {
      const base = baseApi()
      const api = {
        ...base,
        listAppointments: vi.fn(base.listAppointments),
        applyAppointmentAction: vi.fn(base.applyAppointmentAction),
        createAppointment: vi.fn(base.createAppointment!),
        undoCancellation: vi.fn(base.undoCancellation!),
      }
      setup(params, api)
      await monthReady(month)
      expect(
        api.listAppointments.mock.calls.map((call) => call[0]).sort(),
      ).toEqual(weeks)
      expect(within(grid(month)).getAllByRole('row')).toHaveLength(
        weeks.length + 1,
      )
      expect(api.applyAppointmentAction).not.toHaveBeenCalled()
      expect(api.createAppointment).not.toHaveBeenCalled()
      expect(api.undoCancellation).not.toHaveBeenCalled()
    },
  )
})

describe('contagem de cada dia e total (CA-230)', () => {
  it.each([
    ['all', '4 consultas', '1 consulta', '5 consultas no mês'],
    ['prof-1', '2 consultas', '1 consulta', '3 consultas no mês'],
    ['prof-2', '2 consultas', null, '2 consultas no mês'],
  ])(
    'profissional %s: quarta %s, sexta %s, %s',
    async (professionalId, wed, fri, total) => {
      setup({ ...MONTH, professionalId })
      await monthReady()
      expect(visibleText(cell(/^Quarta, 16 de dezembro/))).toContain(wed)
      if (fri) {
        expect(visibleText(cell(/^Sexta, 18 de dezembro/))).toContain(fri)
      }
      expect(daysWithVisibleCount()).toHaveLength(fri ? 2 : 1)
      expect(within(card()).getByText(total)).toBeInTheDocument()
    },
  )

  it('status e busca não mudam os números', async () => {
    setup({ ...MONTH, status: 'confirmed', query: 'marc' })
    await monthReady()
    expect(cell(WED16)).toBeInTheDocument()
    expect(cell(FRI18)).toBeInTheDocument()
    expect(within(card()).getByText('5 consultas no mês')).toBeInTheDocument()
  })

  it('a faixa mostra na quarta o mesmo número', async () => {
    const { user } = setup(MONTH)
    await monthReady()
    await user.click(cell(WED16))
    await weekReady()
    expect(dayButton(/^Qua, 16 de dezembro, 4 consultas/)).toBeInTheDocument()
  })
})

describe('hoje, domingo, feriado e outro mês (CA-231)', () => {
  it('só hoje tem aria-current="date" e "HOJE"', async () => {
    setup(MONTH)
    await monthReady()
    expect(cell(FRI18)).toHaveAttribute('aria-current', 'date')
    expect(visibleText(cell(FRI18))).toMatch(/hoje/i)
    expect(cells().filter((c) => c.hasAttribute('aria-current'))).toHaveLength(
      1,
    )
  })

  it.each([
    'Sexta, 25 de dezembro, nenhuma consulta, feriado: Natal',
    'Domingo, 20 de dezembro, nenhuma consulta',
    'Segunda, 30 de novembro, nenhuma consulta',
    'Sexta, 1 de janeiro, nenhuma consulta, feriado: Confraternização Universal',
  ])('tem o dia "%s"', async (name) => {
    setup(MONTH)
    await monthReady()
    expect(cell(name)).toBeInTheDocument()
  })

  it('o feriado mostra o nome', async () => {
    setup(MONTH)
    await monthReady()
    expect(visibleText(cell(/^Sexta, 25 de dezembro/))).toContain('Natal')
  })

  it('marca os dias de outro mês e os sem atendimento', async () => {
    setup(MONTH)
    await monthReady()
    const marked = (attribute: string) =>
      cells()
        .map((c, index) => (c.hasAttribute(attribute) ? index : -1))
        .filter((index) => index >= 0)
    // 30 nov (0) e 1 a 3 jan (32 a 34).
    expect(marked('data-outside-month')).toEqual([0, 32, 33, 34])
    // Domingos, Natal (25) e Confraternização (32).
    expect(marked('data-closed')).toEqual([6, 13, 20, 25, 27, 32, 34])
  })
})

describe('abrir um dia (CA-232)', () => {
  it.each(['clique', 'Enter', 'Espaço'])(
    '%s na quarta abre a semana com ela, foco no título e anúncio',
    async (how) => {
      const { user, changes, lastUrl } = setup(MONTH)
      await monthReady()
      if (how === 'clique') await user.click(cell(WED16))
      else {
        focusDay(WED16)
        await user.keyboard(how === 'Enter' ? '{Enter}' : ' ')
      }
      await weekReady()
      expect(queryGrid()).not.toBeInTheDocument()
      expect(viewButton('Semana')).toHaveAttribute('aria-pressed', 'true')
      expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-16')
      expect(changes.map((c) => c.replace)).toEqual([false])
      expect(title()).toHaveTextContent('Consultas · qua, 16 dez')
      await waitFor(() => expect(title()).toHaveFocus())
      await waitFor(() =>
        expect(liveRegion()).toHaveTextContent(
          '5 consultas em quarta, 16 de dezembro',
        ),
      )
    },
  )

  it('um dia de outro mês abre a semana dele', async () => {
    const { user, lastUrl } = setup(MONTH)
    await monthReady()
    await user.click(cell(/^Sábado, 2 de janeiro/))
    expect(lastUrl()).toBe('semana=2026-12-28&dia=2027-01-02')
  })

  it('mantém profissional e status', async () => {
    const { user, lastUrl } = setup({
      ...MONTH,
      professionalId: 'prof-1',
      status: 'confirmed',
    })
    await monthReady()
    await user.click(cell(/^Quarta, 16 de dezembro/))
    expect(lastUrl()).toBe(
      'semana=2026-12-14&dia=2026-12-16&prof=prof-1&status=confirmed',
    )
  })
})

describe('‹ Hoje › trocam de mês (CA-233)', () => {
  it('os botões passam a se chamar "Mês anterior" e "Próximo mês"', async () => {
    setup(MONTH)
    await monthReady()
    expect(button('Mês anterior')).toBeInTheDocument()
    expect(button('Próximo mês')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /semana (anterior)?$/i }),
    ).not.toBeInTheDocument()
  })

  it('anda para janeiro, novembro e volta a dezembro com hoje', async () => {
    const { user, changes, lastUrl } = setup({
      ...MONTH,
      professionalId: 'prof-1',
      status: 'confirmed',
      query: 'marc',
    })
    await monthReady()
    const filters = '&prof=prof-1&status=confirmed&q=marc'

    await user.click(button('Próximo mês'))
    await monthReady('janeiro de 2027')
    expect(screen.getByText('janeiro de 2027')).toBeInTheDocument()
    expect(within(grid('janeiro de 2027')).getAllByRole('row')).toHaveLength(6)
    expect(lastUrl()).toBe(
      `semana=2026-12-28&dia=2027-01-01&visao=mes${filters}`,
    )
    expect(button('Próximo mês')).toHaveFocus()

    await user.click(button('Mês anterior'))
    await user.click(button('Mês anterior'))
    await monthReady('novembro de 2026')
    expect(within(grid('novembro de 2026')).getAllByRole('row')).toHaveLength(7)
    expect(lastUrl()).toBe(
      `semana=2026-10-26&dia=2026-11-01&visao=mes${filters}`,
    )

    await user.click(button('Próximo mês'))
    expect(lastUrl()).toBe(
      `semana=2026-12-14&dia=2026-12-18&visao=mes${filters}`,
    )
    expect(changes.map((c) => c.replace)).toEqual([false, false, false, false])
  })

  it('"Hoje" em fevereiro volta a dezembro, ainda no mês', async () => {
    const { user, lastUrl } = setup(FEBRUARY)
    await monthReady('fevereiro de 2027')
    await user.click(button('Hoje'))
    await monthReady()
    expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-18&visao=mes')
  })
})

describe('anúncio do mês (CA-234)', () => {
  it('anuncia o mês, o carregando, o filtro e a volta à semana', async () => {
    // Só as semanas que dezembro não tem ficam seguras.
    const gate = gatedWeeks((week) => week >= '2027-01-04')
    const { user } = setup(FRIDAY, gate.api)
    await weekReady()
    const regions = document.querySelectorAll('[aria-live]').length
    await openMonth(user)
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent('5 consultas em dezembro de 2026'),
    )

    await user.click(button('Próximo mês'))
    expect(liveRegion()).toHaveTextContent('Carregando consultas…')
    await gate.release()
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent(
        'Nenhuma consulta em janeiro de 2027',
      ),
    )

    await user.click(button('Mês anterior'))
    await monthReady()
    await user.selectOptions(professionalSelect(), 'prof-1')
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent('3 consultas em dezembro de 2026'),
    )

    act(() => cell(/^Sexta, 18 de dezembro/).focus())
    press('ArrowLeft')
    expect(liveRegion()).toHaveTextContent('3 consultas em dezembro de 2026')
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(regions)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.selectOptions(professionalSelect(), 'all')
    await user.click(viewButton('Semana'))
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent(
        '2 consultas em sexta, 18 de dezembro',
      ),
    )
  })
})

describe('grade pelo teclado (CA-235, CA-236)', () => {
  it('Tab entra no dia da URL, o único com tabindex 0', async () => {
    const { user } = setup(MONTH)
    await monthReady()
    act(() => professionalSelect().focus())
    await user.tab()
    expect(cell(FRI18)).toHaveFocus()
    expect(cells().filter((c) => c.getAttribute('tabindex') === '0')).toEqual([
      cell(FRI18),
    ])
    expect(
      cells().filter((c) => c.getAttribute('tabindex') === '-1'),
    ).toHaveLength(34)
  })

  it('as setas andam pela data sem mudar a URL', async () => {
    const { changes } = setup(MONTH)
    await monthReady()
    focusDay(FRI18)
    const steps: Array<[string, RegExp]> = [
      ['ArrowRight', /^Sábado, 19 de dezembro/],
      ['ArrowRight', /^Domingo, 20 de dezembro/],
      ['ArrowRight', /^Segunda, 21 de dezembro/],
      ['ArrowUp', /^Segunda, 14 de dezembro/],
      ['ArrowLeft', /^Domingo, 13 de dezembro/],
      ['ArrowDown', /^Domingo, 20 de dezembro/],
    ]
    for (const [key, name] of steps) {
      expect(press(key)).toBe(false)
      expect(cell(name)).toHaveFocus()
    }
    expect(changes).toHaveLength(0)
  })

  it.each([
    [/^Segunda, 30 de novembro/, ['ArrowLeft', 'ArrowUp']],
    [/^Domingo, 3 de janeiro/, ['ArrowRight', 'ArrowDown']],
  ])('na borda %s as setas %j não movem o foco', async (name, keys) => {
    const { changes } = setup(MONTH)
    await monthReady()
    focusDay(name)
    for (const key of keys) {
      expect(press(key)).toBe(false)
      expect(cell(name)).toHaveFocus()
    }
    expect(changes).toHaveLength(0)
  })

  it('Tab sai da grade e Shift+Tab volta ao último dia focado', async () => {
    const { user } = setup(MONTH)
    await monthReady()
    const friday = focusDay(FRI18)
    press('ArrowLeft')
    const thursday = cell(/^Quinta, 17 de dezembro/)
    expect(thursday).toHaveAttribute('tabindex', '0')
    expect(friday).toHaveAttribute('tabindex', '-1')
    await user.tab()
    expect(grid()).not.toContainElement(document.activeElement as HTMLElement)
    await user.tab({ shift: true })
    expect(thursday).toHaveFocus()
  })

  it('Home vai para a segunda e End para o domingo da linha', async () => {
    setup(MONTH)
    await monthReady()
    focusDay(WED16)
    expect(press('Home')).toBe(false)
    expect(cell(/^Segunda, 14 de dezembro/)).toHaveFocus()
    expect(press('End')).toBe(false)
    expect(cell(/^Domingo, 20 de dezembro/)).toHaveFocus()
  })

  it('PageDown vai para janeiro com o foco no mesmo número', async () => {
    const { changes, lastUrl } = setup(MONTH)
    await monthReady()
    focusDay(FRI18)
    expect(press('PageDown')).toBe(false)
    await monthReady('janeiro de 2027')
    expect(lastUrl()).toBe('semana=2026-12-28&dia=2027-01-01&visao=mes')
    expect(changes.map((c) => c.replace)).toEqual([false])
    await waitFor(() => expect(cell(/^Segunda, 18 de janeiro/)).toHaveFocus())
  })

  it('PageUp duas vezes vai para 18 de novembro', async () => {
    setup(JANUARY)
    await monthReady('janeiro de 2027')
    focusDay(/^Segunda, 18 de janeiro/)
    press('PageUp')
    await monthReady()
    press('PageUp')
    await monthReady('novembro de 2026')
    await waitFor(() => expect(cell(/^Quarta, 18 de novembro/)).toHaveFocus())
  })

  it('PageDown em 31 de janeiro foca 28 de fevereiro', async () => {
    setup(JANUARY)
    await monthReady('janeiro de 2027')
    focusDay(/^Domingo, 31 de janeiro/)
    press('PageDown')
    await monthReady('fevereiro de 2027')
    await waitFor(() => expect(cell(/^Domingo, 28 de fevereiro/)).toHaveFocus())
  })

  it.each([{ ctrlKey: true }, { altKey: true }])(
    'PageDown com %j não troca de mês nem chama preventDefault',
    async (modifier) => {
      const { changes } = setup(MONTH)
      await monthReady()
      focusDay(FRI18)
      expect(press('PageDown', modifier)).toBe(true)
      expect(changes).toHaveLength(0)
    },
  )
})

describe('atalhos na visão do mês (CA-237)', () => {
  it('→ e ← trocam de mês como os botões', async () => {
    const { changes, lastUrl } = setup(MONTH)
    await monthReady()
    expect(press('ArrowRight')).toBe(false)
    await monthReady('janeiro de 2027')
    expect(lastUrl()).toBe('semana=2026-12-28&dia=2027-01-01&visao=mes')
    expect(press('ArrowLeft')).toBe(false)
    await monthReady()
    expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-18&visao=mes')
    expect(changes.map((c) => c.replace)).toEqual([false, false])
  })

  it('T volta a dezembro, ainda na visão do mês', async () => {
    const { lastUrl } = setup(FEBRUARY)
    await monthReady('fevereiro de 2027')
    expect(press('t')).toBe(false)
    await monthReady()
    expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-18&visao=mes')
  })

  it('/ não faz nada e não chama preventDefault', async () => {
    const { changes } = setup(MONTH)
    await monthReady()
    expect(press('/')).toBe(true)
    expect(document.body).toHaveFocus()
    expect(changes).toHaveLength(0)
  })

  it('? abre a ajuda com os textos da visão do mês', async () => {
    setup(MONTH)
    await monthReady()
    press('?', { shiftKey: true })
    const definitions = dialog('Atalhos de teclado').querySelectorAll('dl dd')
    expect([...definitions].map((dd) => dd.textContent)).toEqual([
      'Mês anterior',
      'Próximo mês',
      'Ir para hoje',
      'Buscar paciente, na visão da semana',
      'Abrir esta ajuda',
    ])
  })
})

describe('grade e atalhos juntos (CA-238)', () => {
  it('com o foco na grade, ← e → andam entre os dias e o mês não muda', async () => {
    const { changes } = setup(MONTH)
    await monthReady()
    focusDay(FRI18)
    press('ArrowLeft')
    press('ArrowRight')
    expect(cell(FRI18)).toHaveFocus()
    expect(changes).toHaveLength(0)
  })

  it('T com o foco na grade leva o foco para hoje', async () => {
    setup(FEBRUARY)
    await monthReady('fevereiro de 2027')
    focusDay(/^Segunda, 1 de fevereiro/)
    press('t')
    await monthReady()
    await waitFor(() => expect(cell(FRI18)).toHaveFocus())
  })

  it('? com o foco num dia abre a ajuda e fechar devolve o foco a ele', async () => {
    const { user } = setup(MONTH)
    await monthReady()
    focusDay(WED16)
    press('?', { shiftKey: true })
    await user.click(
      within(dialog('Atalhos de teclado')).getByRole('button', {
        name: 'Fechar',
      }),
    )
    await waitFor(() => expect(cell(WED16)).toHaveFocus())
  })

  describe('com os atalhos desligados', () => {
    const disable = () =>
      window.localStorage.setItem('agenda:atalhos', 'desligados')

    it('com o foco no corpo, ←, →, T e ? não fazem nada', async () => {
      disable()
      const { changes } = setup(FEBRUARY)
      await monthReady('fevereiro de 2027')
      for (const key of ['ArrowLeft', 'ArrowRight', 't', '?']) {
        expect(press(key)).toBe(true)
      }
      expect(changes).toHaveLength(0)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('as teclas da grade continuam funcionando', async () => {
      disable()
      const { user, lastUrl } = setup(MONTH)
      await monthReady()
      focusDay(FRI18)
      press('ArrowLeft')
      expect(cell(/^Quinta, 17 de dezembro/)).toHaveFocus()
      press('Home')
      expect(cell(/^Segunda, 14 de dezembro/)).toHaveFocus()
      press('PageDown')
      await monthReady('janeiro de 2027')
      press('PageUp')
      await monthReady()
      await waitFor(() =>
        expect(cell(/^Segunda, 14 de dezembro/)).toHaveFocus(),
      )
      await user.keyboard('{Enter}')
      expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-14')
    })
  })
})

describe('filtros na visão do mês (CA-239)', () => {
  it('só existe "Profissional"', async () => {
    setup({ ...MONTH, status: 'confirmed', query: 'marc' })
    await monthReady()
    expect(professionalSelect()).toBeInTheDocument()
    expect(
      screen.queryByRole('combobox', { name: 'Status' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Limpar filtros' }),
    ).not.toBeInTheDocument()
  })

  it('escolher o profissional muda as contagens e cria uma entrada', async () => {
    const { user, changes, lastUrl } = setup(MONTH)
    await monthReady()
    await user.selectOptions(professionalSelect(), 'prof-2')
    expect(cell('Quarta, 16 de dezembro, 2 consultas')).toBeInTheDocument()
    expect(within(card()).getByText('2 consultas no mês')).toBeInTheDocument()
    expect(lastUrl()).toBe(
      'semana=2026-12-14&dia=2026-12-18&visao=mes&prof=prof-2',
    )
    expect(changes.map((c) => c.replace)).toEqual([false])
  })

  it('status e busca continuam na URL e voltam na semana', async () => {
    const { user, lastUrl } = setup({
      ...MONTH,
      status: 'confirmed',
      query: 'marc',
    })
    await monthReady()
    await user.click(button('Próximo mês'))
    await monthReady('janeiro de 2027')
    await user.click(cell(/^Segunda, 4 de janeiro/))
    expect(lastUrl()).toBe(
      'semana=2027-01-04&dia=2027-01-04&status=confirmed&q=marc',
    )
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue(
      'confirmed',
    )
    expect(screen.getByRole('searchbox')).toHaveValue('marc')
  })
})

describe('Nova consulta na visão do mês (CA-240)', () => {
  const CREATED = 'Consulta de Lia Exemplo criada para sáb, 19 dez, 10:00.'

  function gatedCreate() {
    const base = baseApi()
    let finish: () => Promise<void> = async () => {}
    let drop: () => void = () => {}
    const api: AgendaApi = {
      ...base,
      createAppointment: (...args) =>
        new Promise<Appointment>((resolve, reject) => {
          finish = () => base.createAppointment!(...args).then(resolve, reject)
          drop = () => reject(new Error(SAVE_ERROR))
        }),
    }
    return {
      api,
      succeed: () => act(() => finish()),
      fail: () => act(async () => drop()),
    }
  }

  it.each([
    ['dezembro', MONTH, 'dezembro de 2026'],
    [
      'novembro, dia no passado',
      { ...MONTH, week: '2026-10-26', day: '2026-11-01' },
      'novembro de 2026',
    ],
  ])('em %s o modal abre com a data de hoje', async (_n, params, month) => {
    const { user } = setup(params)
    await monthReady(month)
    await user.click(button('Nova consulta'))
    expect(within(dialog('Nova consulta')).getByLabelText('Data')).toHaveValue(
      '2026-12-18',
    )
  })

  it('a consulta entra na grade antes da resposta e o aviso leva à semana', async () => {
    const gate = gatedCreate()
    const { user, lastUrl } = setup(MONTH, gate.api)
    await monthReady()
    await createLia(user)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(cell('Sábado, 19 de dezembro, 1 consulta')).toBeInTheDocument()
    expect(within(card()).getByText('6 consultas no mês')).toBeInTheDocument()
    await waitFor(() => expect(button('Nova consulta')).toHaveFocus())

    await gate.succeed()
    await avisoCom(CREATED)
    expect(viewCreated()).toBeInTheDocument()
    expect(button('Nova consulta')).toHaveFocus()

    await user.click(viewCreated()!)
    expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-19')
    await rowOf('Lia Exemplo')
    await waitFor(() => expect(menuButton('Lia Exemplo')).toHaveFocus())
  })

  it('o conflito aparece no modal antes de fechar', async () => {
    const { user } = setup(MONTH)
    await monthReady()
    await createLia(user, '2026-12-18', '15:00')
    expect(
      within(dialog('Nova consulta')).getByText(
        'Dra. Ana Exemplo já tem uma consulta das 15:00 às 15:30 neste dia. Escolha outro horário.',
      ),
    ).toBeInTheDocument()
  })

  it('a falha tira a contagem e mostra o alerta com "Revisar"', async () => {
    const gate = gatedCreate()
    const { user } = setup(MONTH, gate.api)
    await monthReady()
    await createLia(user)
    await gate.fail()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível criar a consulta de Lia Exemplo. Nada foi salvo.',
    )
    expect(button('Revisar consulta de Lia Exemplo')).toBeInTheDocument()
    expect(cell('Sábado, 19 de dezembro, nenhuma consulta')).toBeInTheDocument()
  })
})

describe('trocar de visão, mês ou profissional tira o aviso (CA-241)', () => {
  it('"Mês" tira o aviso do cancelamento e a consulta continua Cancelada', async () => {
    const { user } = setup(FRIDAY)
    await weekReady()
    await cancelPaula(user)
    await avisoCom('Consulta de Paula Reis cancelada.')
    await openMonth(user)
    expect(screen.getByRole('status')).not.toHaveTextContent('cancelada')
    expect(
      screen.queryByRole('button', { name: /^Desfazer cancelamento/ }),
    ).not.toBeInTheDocument()
    await user.click(viewButton('Semana'))
    expect(await rowOf('Paula Reis')).toHaveTextContent('Cancelada')
  })

  it.each(['Próximo mês', 'Semana', 'outro profissional'])(
    '%s tira o aviso com "Ver consulta"',
    async (how) => {
      const { user } = setup(MONTH)
      await monthReady()
      await createLia(user)
      await avisoCom(/Consulta de Lia Exemplo criada/)
      expect(viewCreated()).toBeInTheDocument()
      if (how === 'Semana') await user.click(viewButton('Semana'))
      else if (how === 'Próximo mês') await user.click(button(how))
      else await user.selectOptions(professionalSelect(), 'prof-2')
      expect(screen.getByRole('status')).not.toHaveTextContent('Lia Exemplo')
      expect(viewCreated()).not.toBeInTheDocument()
    },
  )
})

describe('o que muda na semana aparece no mês (CA-242)', () => {
  it('cancelamento confirmado sai da contagem', async () => {
    const { user } = setup(FRIDAY)
    await weekReady()
    await cancelPaula(user)
    await avisoCom('Consulta de Paula Reis cancelada.')
    await openMonth(user)
    expect(
      cell('Sexta, 18 de dezembro, nenhuma consulta, hoje'),
    ).toBeInTheDocument()
    expect(within(card()).getByText('4 consultas no mês')).toBeInTheDocument()
  })

  it('remarcação muda os dois dias', async () => {
    const { user } = setup({ ...FRIDAY, day: '2026-12-16' })
    await weekReady()
    await choose(user, 'Márcia Conceição', 'Remarcar')
    await user.click(button('Salvar nova data'))
    await avisoCom(/Márcia Conceição/)
    await openMonth(user)
    expect(cell('Quarta, 16 de dezembro, 3 consultas')).toBeInTheDocument()
    expect(cell('Quarta, 23 de dezembro, 1 consulta')).toBeInTheDocument()
  })

  it('falha que chega no mês devolve a contagem e mostra o alerta', async () => {
    const gate = gatedApi(baseApi())
    const { user } = setup(FRIDAY, gate.api)
    await weekReady()
    await cancelPaula(user)
    await openMonth(user)
    expect(
      cell('Sexta, 18 de dezembro, nenhuma consulta, hoje'),
    ).toBeInTheDocument()
    await gate.fail(0)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível cancelar. A consulta voltou para Aguardando.',
    )
    expect(cell(FRI18)).toBeInTheDocument()
  })
})

describe('carregando (CA-243)', () => {
  it('antes das respostas, todos os dias carregando e sem total', async () => {
    const gate = gatedWeeks()
    setup(MONTH, gate.api)
    expect(
      await screen.findByRole('grid', {
        name: 'Consultas · dezembro de 2026',
      }),
    ).toHaveAttribute('aria-busy', 'true')
    expect(cell('Quarta, 16 de dezembro, carregando')).toBeInTheDocument()
    expect(cells().filter((c) => visibleText(c).includes('…'))).toHaveLength(35)
    expect(screen.queryByText(/no mês/)).not.toBeInTheDocument()
    expect(liveRegion()).toHaveTextContent('Carregando consultas…')
  })

  it('cada semana que chega já mostra a contagem', async () => {
    const gate = gatedWeeks()
    setup(MONTH, gate.api)
    await screen.findByRole('grid')
    await gate.release('2026-12-14')
    await waitFor(() => expect(cell(WED16)).toBeInTheDocument())
    expect(cell('Quarta, 23 de dezembro, carregando')).toBeInTheDocument()
    expect(grid()).toHaveAttribute('aria-busy', 'true')

    await gate.release()
    await monthReady()
    expect(within(card()).getByText('5 consultas no mês')).toBeInTheDocument()
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent('5 consultas em dezembro de 2026'),
    )
  })
})

describe('erro numa semana (CA-244)', () => {
  function failingWeek() {
    const base = baseApi()
    const state = { failing: true }
    const listAppointments = vi.fn((week: string) =>
      state.failing && week === '2026-12-21'
        ? Promise.reject(new Error('falhou'))
        : base.listAppointments(week),
    )
    return { api: { ...base, listAppointments }, state, listAppointments }
  }

  it('marca só os dias da semana que falhou e avisa', async () => {
    const { api } = failingWeek()
    setup(MONTH, api)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(
      'Não foi possível carregar todas as consultas do mês',
    )
    expect(alert).toHaveTextContent('Verifique a conexão e tente de novo.')
    expect(
      within(alert).getByRole('button', { name: 'Tentar de novo' }),
    ).toBeInTheDocument()
    await waitFor(() => expect(cell(WED16)).toBeInTheDocument())
    expect(
      cell('Sexta, 25 de dezembro, contagem indisponível, feriado: Natal'),
    ).toBeInTheDocument()
    expect(cells().filter((c) => visibleText(c).includes('—'))).toHaveLength(7)
    expect(screen.queryByText(/no mês/)).not.toBeInTheDocument()
    expect(liveRegion()).not.toHaveTextContent(/consultas? em /)
  })

  it('"Tentar de novo" busca só a semana que falhou', async () => {
    const { api, state, listAppointments } = failingWeek()
    const { user } = setup(MONTH, api)
    await screen.findByRole('alert')
    await waitFor(() => expect(cell(WED16)).toBeInTheDocument())
    listAppointments.mockClear()
    state.failing = false
    await user.click(button('Tentar de novo'))
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    )
    expect(listAppointments.mock.calls).toEqual([['2026-12-21']])
    expect(
      await within(card()).findByText('5 consultas no mês'),
    ).toBeInTheDocument()
  })

  it('"Tentar de novo" que dá certo leva o foco ao título do card (D-52, item 5)', async () => {
    const { api, state } = failingWeek()
    const { user } = setup(MONTH, api)
    const retry = within(await screen.findByRole('alert')).getByRole('button', {
      name: 'Tentar de novo',
    })
    state.failing = false
    await user.click(retry)
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    )
    expect(title()).toHaveTextContent('Consultas · dezembro de 2026')
    expect(title()).toHaveFocus()
  })

  it('"Tentar de novo" que falha de novo deixa o foco no botão', async () => {
    const { api, listAppointments } = failingWeek()
    const { user } = setup(MONTH, api)
    const retry = within(await screen.findByRole('alert')).getByRole('button', {
      name: 'Tentar de novo',
    })
    listAppointments.mockClear()
    await user.click(retry)
    await waitFor(() =>
      expect(listAppointments).toHaveBeenCalledWith('2026-12-21'),
    )
    // Espera a nova falha chegar à tela: o alerta e o botão continuam.
    await act(async () => {
      await listAppointments.mock.results[0].value.catch(() => undefined)
    })
    expect(screen.getByRole('alert')).toContainElement(retry)
    expect(retry).toHaveFocus()
  })

  it('um dia da semana com erro ainda abre e tenta de novo', async () => {
    const { api, listAppointments } = failingWeek()
    const { user, lastUrl } = setup(MONTH, api)
    await screen.findByRole('alert')
    listAppointments.mockClear()
    await user.click(cell(/^Terça, 22 de dezembro/))
    expect(lastUrl()).toBe('semana=2026-12-21&dia=2026-12-22')
    await waitFor(() =>
      expect(listAppointments).toHaveBeenCalledWith('2026-12-21'),
    )
  })
})

describe('mês sem consultas (CA-245)', () => {
  it.each([
    ['all', 'Nenhuma consulta em janeiro de 2027.'],
    ['prof-2', 'Nenhuma consulta de Dr. Bruno Fictício em janeiro de 2027.'],
  ])(
    'profissional %s: "%s", sem contagens nem botão',
    async (professionalId, text) => {
      setup({ ...JANUARY, professionalId })
      await monthReady('janeiro de 2027')
      await waitFor(() =>
        // Uma vez só: não há mais um bloco à parte para o celular (D-57).
        expect(within(card()).getAllByText(text)).toHaveLength(1),
      )
      expect(daysWithVisibleCount()).toHaveLength(0)
      expect(within(card()).getAllByRole('button')).toHaveLength(cells().length)
    },
  )

  it('os dias continuam podendo ser abertos', async () => {
    const { user, lastUrl } = setup(JANUARY)
    await monthReady('janeiro de 2027')
    await user.click(cell(/^Quarta, 6 de janeiro/))
    expect(lastUrl()).toBe('semana=2027-01-04&dia=2027-01-06')
  })
})

describe('grade única e legenda de feriados (CA-250, CA-251; D-57)', () => {
  const legend = () => screen.queryByRole('list', { name: 'Feriados do mês' })

  it('não há lista de dias ao lado da grade', async () => {
    setup(MONTH)
    await monthReady()
    expect(
      screen.queryByRole('list', { name: 'Consultas · dezembro de 2026' }),
    ).not.toBeInTheDocument()
    // Cada dia existe uma vez só na tela.
    expect(screen.getAllByRole('button', { name: WED16 })).toHaveLength(1)
  })

  it('a legenda traz só os feriados dos dias do mês', async () => {
    setup(MONTH)
    await monthReady()
    expect(legend()).toBeInTheDocument()
    const items = within(legend()!).getAllByRole('listitem')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent(/^25 · Natal$/)
  })

  it('mês sem feriado não tem legenda', async () => {
    setup(FEBRUARY)
    await monthReady('fevereiro de 2027')
    expect(legend()).not.toBeInTheDocument()
    expect(within(card()).queryByRole('list')).not.toBeInTheDocument()
  })

  it('o bloco de erro vem antes da grade (CA-253)', async () => {
    const base = baseApi()
    setup(MONTH, {
      ...base,
      listAppointments: (week) =>
        week === '2026-12-14'
          ? Promise.reject(new Error('falhou'))
          : base.listAppointments(week),
    })
    const alert = await screen.findByRole('alert')
    expect(
      alert.compareDocumentPosition(grid()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
})
