/**
 * Contrato esperado de `@/components/agenda/AgendaScreen` (issue #14; decisões
 * D-05, D-12 a D-16; história 02; spec visual `docs/design/agenda.md`).
 *
 * - <AgendaScreen api now params onParamsChange /> é um componente cliente que
 *   NÃO usa o router do Next: quem lê e escreve a URL é a página, que passa
 *   `params` já validados (`parseAgendaParams`) e grava o que vier em
 *   `onParamsChange` (`toAgendaSearch`).
 *     api: AgendaApi (de `@/lib/api`)
 *     now: Date (relógio injetado; nunca `new Date()` dentro do componente)
 *     params: AgendaParams (de `@/lib/url-state`)
 *     onParamsChange(next: AgendaParams, options: { replace: boolean }): void
 *
 * - Busca os dados com TanStack Query (`@tanstack/react-query`): precisa de um
 *   `QueryClientProvider` em volta. `api.listAppointments(params.week)` carrega
 *   a semana; `api.listProfessionals()` alimenta o filtro e o subtítulo.
 *
 * - Histórico (D-14, item 6): trocar semana, dia, profissional, status ou
 *   "Limpar filtros" chama onParamsChange com `{ replace: false }`. Digitar na
 *   busca chama com `{ replace: true }`.
 *   Semana anterior/próxima/Hoje chamam com `changeWeek(params, -1 | 1 |
 *   'today', now)`.
 *
 * - Nomes acessíveis (docs/design/agenda.md):
 *   - <h1> "Agenda da semana"; intervalo "14 dez – 20 dez" (traço "–").
 *   - Botões "Semana anterior", "Hoje", "Próxima semana".
 *   - Faixa: role="group" "Dias da semana" com 7 <button aria-pressed>. Nome de
 *     cada dia em frase, começando pelo texto visível (WCAG 2.5.3): "Qua, 16
 *     de dezembro, 4 consultas", com "hoje, " depois do dia da semana e
 *     ", feriado: Natal" quando couber. Zero = "Nenhuma". Contagem
 *     pela D-13 (profissional sim; status, busca e canceladas não). Hoje tem
 *     aria-current="date". Carregando: contagem "…".
 *   - Filtros: <select> "Profissional" (Todos + profissionais), <select>
 *     "Status" (Todos, Aguardando confirmação, Confirmadas, Realizadas,
 *     Canceladas, Não compareceu), <input type="search"> "Buscar paciente".
 *   - Card: <section aria-labelledby> cujo <h2> é "Consultas · qua, 16 dez",
 *     com uma lista (<ul>/<li>) das consultas do dia, filtradas e ordenadas
 *     (D-15), cada linha com a hora HH:mm em São Paulo, o nome do paciente e a
 *     pílula de status (STATUS_LABEL). Carregando: aria-busy="true".
 *   - Vazios: "Nenhuma consulta neste dia"; "Domingo" / "Feriado: Natal" com
 *     "A clínica não atende neste dia."; "Nenhuma consulta com esses filtros" e
 *     "Nenhuma consulta para “termo”", esses dois com o botão "Limpar filtros".
 *   - Erro: role="alert" com "Não foi possível carregar a agenda" e o botão
 *     "Tentar de novo", que refaz a consulta.
 */
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AgendaScreen } from '@/components/agenda/AgendaScreen'
import { createFakeApi, type AgendaApi } from '@/lib/api'
import { changeWeek, type AgendaParams } from '@/lib/url-state'
import type { Appointment, Professional, Status } from '@/lib/types'

afterEach(() => {
  cleanup()
})

// Sexta-feira em São Paulo; a semana vai de 2026-12-14 a 2026-12-20.
const NOW = new Date('2026-12-18T14:00:00-03:00')

const PROFESSIONALS: readonly Professional[] = [
  { id: 'prof-1', name: 'Dra. Ana Exemplo', specialty: 'Clínica geral' },
  { id: 'prof-2', name: 'Dr. Bruno Fictício', specialty: 'Dermatologia' },
]

function appointment(
  id: string,
  startInSaoPaulo: string,
  patientName: string,
  professionalId: string,
  status: Status,
): Appointment {
  return {
    id,
    patientName,
    patientPhone: '(11) 90000-0001',
    professionalId,
    start: new Date(`${startInSaoPaulo}:00-03:00`).toISOString(),
    durationMinutes: 30,
    status,
  }
}

// Consultas de referência da história 02, entregues fora de ordem.
const APPOINTMENTS: readonly Appointment[] = [
  appointment('a1', '2026-12-16T14:00', 'João Marcelo', 'prof-1', 'no_show'),
  appointment(
    'a2',
    '2026-12-16T08:30',
    'Márcia Conceição',
    'prof-1',
    'confirmed',
  ),
  appointment('a3', '2026-12-16T10:00', 'Marcos Lima', 'prof-1', 'cancelled'),
  appointment(
    'a4',
    '2026-12-16T09:00',
    'José Antônio',
    'prof-2',
    'awaiting_confirmation',
  ),
  appointment(
    'a5',
    '2026-12-16T11:00',
    'Ana Júlia Souza',
    'prof-2',
    'completed',
  ),
  appointment(
    'a6',
    '2026-12-18T15:00',
    'Paula Reis',
    'prof-1',
    'awaiting_confirmation',
  ),
  appointment('a7', '2026-12-18T16:00', 'Rui Teixeira', 'prof-2', 'cancelled'),
]

const BASE_PARAMS: AgendaParams = {
  week: '2026-12-14',
  day: '2026-12-18',
  professionalId: 'all',
  status: 'all',
  query: '',
}

function fakeApi(): AgendaApi {
  return createFakeApi({
    appointments: APPOINTMENTS,
    professionals: PROFESSIONALS,
    latencyMs: 0,
    failureRate: 0,
  })
}

type OnParamsChange = (
  next: AgendaParams,
  options: { replace: boolean },
) => void

/** Guarda os params em estado, como se fosse a URL. */
function Harness({
  api,
  initial,
  onChange,
}: {
  api: AgendaApi
  initial: AgendaParams
  onChange: OnParamsChange
}) {
  const [params, setParams] = useState(initial)
  return (
    <AgendaScreen
      api={api}
      now={NOW}
      params={params}
      onParamsChange={(next, options) => {
        onChange(next, options)
        setParams(next)
      }}
    />
  )
}

function renderScreen(
  overrides: Partial<AgendaParams> = {},
  api: AgendaApi = fakeApi(),
) {
  const onChange = vi.fn<OnParamsChange>()
  const params = { ...BASE_PARAMS, ...overrides }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <Harness api={api} initial={params} onChange={onChange} />
    </QueryClientProvider>,
  )
  return { user, onChange, params }
}

function dayButton(name: RegExp) {
  return within(
    screen.getByRole('group', { name: 'Dias da semana' }),
  ).getByRole('button', { name })
}

function findDayButton(name: RegExp) {
  return within(
    screen.getByRole('group', { name: 'Dias da semana' }),
  ).findByRole('button', { name })
}

/** Card da lista do dia: a <section> nomeada pelo <h2> "Consultas · ...". */
function listCard() {
  return screen.getByRole('region', { name: /^Consultas · / })
}

/** Linhas da lista, depois que os dados chegam. */
async function findRows() {
  const card = listCard()
  await within(card).findByRole('list')
  return within(card).queryAllByRole('listitem')
}

describe('cabeçalho e navegação de semana', () => {
  it('mostra o título "Agenda da semana"', () => {
    renderScreen()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Agenda da semana' }),
    ).toBeInTheDocument()
  })

  it('mostra o intervalo da semana', () => {
    renderScreen()
    expect(screen.getByText('14 dez – 20 dez')).toBeInTheDocument()
  })

  it('"Semana anterior" chama onParamsChange com a semana anterior', async () => {
    const { user, onChange, params } = renderScreen({
      professionalId: 'prof-1',
      status: 'confirmed',
      query: 'marc',
    })
    await user.click(screen.getByRole('button', { name: 'Semana anterior' }))
    expect(onChange).toHaveBeenLastCalledWith(changeWeek(params, -1, NOW), {
      replace: false,
    })
    expect(onChange.mock.lastCall?.[0]).toMatchObject({
      week: '2026-12-07',
      day: '2026-12-07',
      professionalId: 'prof-1',
      status: 'confirmed',
      query: 'marc',
    })
  })

  it('"Próxima semana" chama onParamsChange com a próxima semana', async () => {
    const { user, onChange, params } = renderScreen()
    await user.click(screen.getByRole('button', { name: 'Próxima semana' }))
    expect(onChange).toHaveBeenLastCalledWith(changeWeek(params, 1, NOW), {
      replace: false,
    })
    expect(onChange.mock.lastCall?.[0]).toMatchObject({
      week: '2026-12-21',
      day: '2026-12-21',
    })
  })

  it('"Hoje" volta para a semana atual com hoje selecionado', async () => {
    const { user, onChange, params } = renderScreen({
      week: '2026-12-21',
      day: '2026-12-23',
    })
    await user.click(screen.getByRole('button', { name: 'Hoje' }))
    expect(onChange).toHaveBeenLastCalledWith(
      changeWeek(params, 'today', NOW),
      {
        replace: false,
      },
    )
    expect(onChange.mock.lastCall?.[0]).toMatchObject({
      week: '2026-12-14',
      day: '2026-12-18',
    })
  })

  it('pede à API a semana dos params', async () => {
    const api = fakeApi()
    const spy = vi.spyOn(api, 'listAppointments')
    renderScreen({ week: '2026-12-21', day: '2026-12-21' }, api)
    await waitFor(() => expect(spy).toHaveBeenCalledWith('2026-12-21'))
  })
})

describe('faixa de dias', () => {
  it('mostra os 7 dias de segunda a domingo', () => {
    renderScreen()
    const days = within(
      screen.getByRole('group', { name: 'Dias da semana' }),
    ).getAllByRole('button')
    expect(days).toHaveLength(7)
    expect(days[0]).toHaveAccessibleName(/^Seg, 14 de dezembro/)
    expect(days[6]).toHaveAccessibleName(/^Dom, 20 de dezembro/)
  })

  it('mostra a contagem sem as canceladas (D-13)', async () => {
    renderScreen()
    expect(
      await findDayButton(/^Qua, 16 de dezembro, 4 consultas/),
    ).toBeInTheDocument()
    expect(
      dayButton(/^Sex, hoje, 18 de dezembro, 1 consulta\b/),
    ).toBeInTheDocument()
    expect(dayButton(/^Ter, 15 de dezembro, nenhuma/i)).toBeInTheDocument()
  })

  it('o dia selecionado tem aria-pressed=true e os outros false', async () => {
    renderScreen()
    const days = within(
      screen.getByRole('group', { name: 'Dias da semana' }),
    ).getAllByRole('button')
    const pressed = days.filter(
      (day) => day.getAttribute('aria-pressed') === 'true',
    )
    expect(pressed).toHaveLength(1)
    expect(pressed[0]).toHaveAccessibleName(/^Sex, hoje, 18 de dezembro/)
    for (const day of days) {
      expect(day).toHaveAttribute('aria-pressed')
    }
  })

  it('hoje aparece no nome e com aria-current="date"', () => {
    renderScreen()
    const sexta = dayButton(/^Sex, hoje, 18 de dezembro/)
    expect(sexta).toHaveAccessibleName(/, hoje/)
    expect(sexta).toHaveAttribute('aria-current', 'date')
    expect(dayButton(/^Qua, 16 de dezembro/)).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('o filtro de profissional muda a contagem', async () => {
    renderScreen({ professionalId: 'prof-2' })
    expect(
      await findDayButton(/^Qua, 16 de dezembro, 2 consultas/),
    ).toBeInTheDocument()
    expect(
      dayButton(/^Sex, hoje, 18 de dezembro, nenhuma/i),
    ).toBeInTheDocument()
  })

  it('o filtro de status e a busca não mudam a contagem', async () => {
    renderScreen({ status: 'cancelled', query: 'jose' })
    expect(
      await findDayButton(/^Qua, 16 de dezembro, 4 consultas/),
    ).toBeInTheDocument()
    expect(
      dayButton(/^Sex, hoje, 18 de dezembro, 1 consulta\b/),
    ).toBeInTheDocument()
  })

  it('clicar num dia muda o dia selecionado (replace false)', async () => {
    const { user, onChange, params } = renderScreen({ query: 'marc' })
    await user.click(await findDayButton(/^Qua, 16 de dezembro/))
    expect(onChange).toHaveBeenLastCalledWith(
      { ...params, day: '2026-12-16' },
      { replace: false },
    )
    expect(dayButton(/^Qua, 16 de dezembro/)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(dayButton(/^Sex, hoje, 18 de dezembro/)).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Consultas · qua, 16 dez',
      }),
    ).toBeInTheDocument()
  })

  it('feriado aparece no nome do dia (Natal)', () => {
    renderScreen({ week: '2026-12-21', day: '2026-12-21' })
    expect(
      dayButton(/^Sex, 25 de dezembro.*feriado: Natal/),
    ).toBeInTheDocument()
  })
})

describe('filtros', () => {
  it('o select "Profissional" tem Todos e os profissionais', async () => {
    renderScreen()
    const select = screen.getByRole('combobox', { name: 'Profissional' })
    await within(select).findByRole('option', { name: 'Dra. Ana Exemplo' })
    const options = within(select)
      .getAllByRole('option')
      .map((option) => option.textContent)
    expect(options[0]).toBe('Todos')
    expect(options.slice(1).sort()).toEqual(
      ['Dr. Bruno Fictício', 'Dra. Ana Exemplo'].sort(),
    )
  })

  it('o select "Status" tem as opções na ordem do enunciado', () => {
    renderScreen()
    const select = screen.getByRole('combobox', { name: 'Status' })
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'Todos',
      'Aguardando confirmação',
      'Confirmadas',
      'Realizadas',
      'Canceladas',
      'Não compareceu',
    ])
  })

  it('os filtros mostram os valores dos params', async () => {
    renderScreen({
      professionalId: 'prof-1',
      status: 'confirmed',
      query: 'marc',
    })
    const professional = screen.getByRole('combobox', { name: 'Profissional' })
    await within(professional).findByRole('option', {
      name: 'Dra. Ana Exemplo',
    })
    expect(professional).toHaveDisplayValue('Dra. Ana Exemplo')
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveDisplayValue(
      'Confirmadas',
    )
    expect(
      screen.getByRole('searchbox', { name: 'Buscar paciente' }),
    ).toHaveValue('marc')
  })

  it('escolher profissional muda `professionalId` (replace false)', async () => {
    const { user, onChange, params } = renderScreen({ day: '2026-12-16' })
    const select = screen.getByRole('combobox', { name: 'Profissional' })
    await within(select).findByRole('option', { name: 'Dr. Bruno Fictício' })
    await user.selectOptions(select, 'Dr. Bruno Fictício')
    expect(onChange).toHaveBeenLastCalledWith(
      { ...params, professionalId: 'prof-2' },
      { replace: false },
    )
    const rows = await findRows()
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('José Antônio')
    expect(rows[1]).toHaveTextContent('Ana Júlia Souza')
  })

  it('escolher status muda `status` (replace false)', async () => {
    const { user, onChange, params } = renderScreen({ day: '2026-12-16' })
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Status' }),
      'Confirmadas',
    )
    expect(onChange).toHaveBeenLastCalledWith(
      { ...params, status: 'confirmed' },
      { replace: false },
    )
    const rows = await findRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Márcia Conceição')
  })

  it('digitar na busca muda `query` sempre com replace true', async () => {
    const { user, onChange, params } = renderScreen({ day: '2026-12-16' })
    await user.type(
      screen.getByRole('searchbox', { name: 'Buscar paciente' }),
      'jose',
    )
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        { ...params, query: 'jose' },
        { replace: true },
      ),
    )
    for (const [, options] of onChange.mock.calls) {
      expect(options).toEqual({ replace: true })
    }
    const rows = await findRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('José Antônio')
  })
})

describe('lista do dia', () => {
  it('mostra as consultas do dia ordenadas, com hora em São Paulo', async () => {
    renderScreen({ day: '2026-12-16' })
    const rows = await findRows()
    expect(rows).toHaveLength(5)
    const expected = [
      ['08:30', 'Márcia Conceição'],
      ['09:00', 'José Antônio'],
      ['10:00', 'Marcos Lima'],
      ['11:00', 'Ana Júlia Souza'],
      ['14:00', 'João Marcelo'],
    ]
    expected.forEach(([time, name], index) => {
      expect(rows[index]).toHaveTextContent(time)
      expect(rows[index]).toHaveTextContent(name)
    })
  })

  it('mostra a pílula de status em cada linha', async () => {
    renderScreen({ day: '2026-12-16' })
    const rows = await findRows()
    expect(rows[0]).toHaveTextContent('Confirmada')
    expect(rows[1]).toHaveTextContent('Aguardando confirmação')
    expect(rows[3]).toHaveTextContent('Realizada')
    expect(rows[4]).toHaveTextContent('Não compareceu')
  })

  it('a cancelada aparece com status "Todos"', async () => {
    renderScreen({ day: '2026-12-16' })
    const rows = await findRows()
    const marcos = rows.find((row) => row.textContent?.includes('Marcos Lima'))
    expect(marcos).toBeDefined()
    expect(marcos).toHaveTextContent('Cancelada')
  })

  it('combina profissional, status "Todos" e busca vindos dos params', async () => {
    renderScreen({ day: '2026-12-16', professionalId: 'prof-1', query: 'marc' })
    const rows = await findRows()
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Márcia Conceição'),
      expect.stringContaining('Marcos Lima'),
      expect.stringContaining('João Marcelo'),
    ])
  })

  it('o título do card mostra o dia selecionado', () => {
    renderScreen()
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Consultas · sex, 18 dez',
      }),
    ).toBeInTheDocument()
  })
})

describe('estados vazios', () => {
  it('dia sem consultas mostra texto e não mostra "Limpar filtros"', async () => {
    renderScreen({ day: '2026-12-15' })
    expect(
      await within(listCard()).findByText('Nenhuma consulta neste dia'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Limpar filtros' }),
    ).not.toBeInTheDocument()
  })

  it('domingo sem consultas avisa que a clínica não atende', async () => {
    renderScreen({ day: '2026-12-20' })
    const card = listCard()
    expect(await within(card).findByText('Domingo')).toBeInTheDocument()
    expect(
      within(card).getByText('A clínica não atende neste dia.'),
    ).toBeInTheDocument()
  })

  it('feriado sem consultas mostra o nome do feriado', async () => {
    renderScreen({ week: '2026-12-21', day: '2026-12-25' })
    const card = listCard()
    expect(await within(card).findByText('Feriado: Natal')).toBeInTheDocument()
    expect(
      within(card).getByText('A clínica não atende neste dia.'),
    ).toBeInTheDocument()
  })

  it('filtros sem resultado mostram "Limpar filtros", que zera os filtros', async () => {
    const { user, onChange, params } = renderScreen({
      day: '2026-12-16',
      professionalId: 'prof-2',
      status: 'cancelled',
    })
    expect(
      await within(listCard()).findByText('Nenhuma consulta com esses filtros'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(onChange).toHaveBeenLastCalledWith(
      { ...params, professionalId: 'all', status: 'all', query: '' },
      { replace: false },
    )
    expect(await findRows()).toHaveLength(5)
  })

  it('busca sem resultado mostra o termo', async () => {
    renderScreen({ day: '2026-12-18', query: 'jose' })
    expect(
      await within(listCard()).findByText('Nenhuma consulta para “jose”'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Limpar filtros' }),
    ).toBeInTheDocument()
  })
})

describe('carregando e erro', () => {
  it('enquanto carrega, o card fica com aria-busy e a faixa mostra "…"', async () => {
    const api: AgendaApi = {
      listProfessionals: () => Promise.resolve([...PROFESSIONALS]),
      listAppointments: () => new Promise<Appointment[]>(() => {}),
      applyAppointmentAction: () => new Promise<Appointment>(() => {}),
    }
    const { user, onChange } = renderScreen({}, api)
    const card = listCard()
    expect(card).toHaveAttribute('aria-busy', 'true')
    expect(
      within(card).getByRole('heading', {
        level: 2,
        name: 'Consultas · sex, 18 dez',
      }),
    ).toBeInTheDocument()
    expect(dayButton(/^Qua, 16 de dezembro/)).toHaveTextContent('…')

    // Os botões de semana continuam usáveis.
    await user.click(screen.getByRole('button', { name: 'Próxima semana' }))
    expect(onChange).toHaveBeenCalled()
  })

  it('depois de carregar, o card não fica mais ocupado', async () => {
    renderScreen({ day: '2026-12-16' })
    await findRows()
    expect(listCard()).not.toHaveAttribute('aria-busy', 'true')
  })

  it('erro mostra alerta e "Tentar de novo" refaz a consulta', async () => {
    const working = fakeApi()
    const listAppointments = vi
      .fn<AgendaApi['listAppointments']>()
      .mockRejectedValueOnce(new Error('Não foi possível carregar a agenda.'))
      .mockImplementation((week) => working.listAppointments(week))
    const api: AgendaApi = {
      listProfessionals: () => working.listProfessionals(),
      listAppointments,
      applyAppointmentAction: working.applyAppointmentAction,
    }
    const { user, onChange } = renderScreen({}, api)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Não foi possível carregar a agenda')
    await user.click(
      within(alert).getByRole('button', { name: 'Tentar de novo' }),
    )

    const rows = await findRows()
    // Sexta 18/12: Paula (15:00) e Rui (16:00, cancelada, visível com "Todos").
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Paula Reis')
    expect(rows[1]).toHaveTextContent('Rui Teixeira')
    expect(listAppointments).toHaveBeenCalledTimes(2)
    expect(listAppointments).toHaveBeenLastCalledWith('2026-12-14')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    // Tentar de novo não mexe na URL.
    expect(onChange).not.toHaveBeenCalled()
  })

  it('"Tentar de novo" leva o foco ao título do card, sem cair no corpo da página', async () => {
    const working = fakeApi()
    const api: AgendaApi = {
      ...working,
      listAppointments: vi
        .fn<AgendaApi['listAppointments']>()
        .mockRejectedValueOnce(new Error('Não foi possível carregar a agenda.'))
        .mockImplementation((week) => working.listAppointments(week)),
    }
    const { user } = renderScreen({}, api)

    const alert = await screen.findByRole('alert')
    await user.click(
      within(alert).getByRole('button', { name: 'Tentar de novo' }),
    )

    const title = within(listCard()).getByRole('heading', { level: 2 })
    expect(title).toHaveFocus()
    await findRows()
    expect(title).toHaveFocus()
  })
})
