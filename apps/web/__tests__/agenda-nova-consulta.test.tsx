/**
 * "Nova consulta" na tela (extras, issue #32; história 05, seção 4, CA-199 a
 * CA-221; D-42 a D-48). Regra e API: new-appointment.test.ts e
 * new-appointment-api.test.ts. Anel de foco, inert, celular e axe ficam no E2E
 * (e2e/nova-consulta.spec.ts).
 *
 * Contrato assumido:
 * - Botão "Nova consulta" no cabeçalho (`aria-haspopup="dialog"`), depois do
 *   "?". `aria-disabled` até a lista de profissionais chegar.
 * - Diálogo "Nova consulta" com os campos de rótulo "Paciente",
 *   "Profissional", "Data" e "Horário" e os botões "Voltar" e "Criar consulta".
 * - A tela chama `api.createAppointment(input, now)`.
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
import { ActionRefusedError, createFakeApi, type AgendaApi } from '@/lib/api'
import type { Appointment, Professional } from '@/lib/types'
import type { AgendaParams } from '@/lib/url-state'
import {
  APPOINTMENTS,
  FRIDAY,
  NOW,
  PROFESSIONALS,
  WEDNESDAY,
  alertText,
  appointment,
  avisoCom,
  card,
  choose,
  dayButton,
  dialog,
  menuButton,
  renderScreen,
  rowOf,
  type User,
} from './helpers/agenda-harness'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  window.localStorage.clear()
})

// Só as consultas de referência: a semana de 2026-12-21 não tem nenhuma.
const REFERENCE = APPOINTMENTS.filter((a) => a.id.startsWith('a'))

const LIA = 'Lia Exemplo'
const NINA = 'Nina Amostra'
const ANA = 'prof-1'
const BRUNO = 'prof-2'
const DESCRIPTION =
  'A consulta nasce como Aguardando confirmação e dura 30 minutos.'
const CREATED = 'Consulta de Lia Exemplo criada para sex, 18 dez, 16:30.'
const FAILURE =
  'Não foi possível criar a consulta de Lia Exemplo. Nada foi salvo.'
const REFUSAL = 'A consulta de Lia Exemplo não foi criada. Revise os dados.'
const CONFLICT =
  'Dra. Ana Exemplo já tem uma consulta das 15:00 às 15:30 neste dia. Escolha outro horário.'
const SAVE_ERROR = new Error('Não foi possível salvar a alteração.')

function baseApi(appointments: readonly Appointment[] = REFERENCE) {
  return createFakeApi({ appointments, professionals: PROFESSIONALS })
}

type CreateArgs = Parameters<NonNullable<AgendaApi['createAppointment']>>

/**
 * Segura cada `createAppointment` até o teste liberar (`succeed`) ou derrubar
 * (`fail`): faz o papel de `latencyMs: 1000` e de `failureRate: 1`.
 */
function gatedCreate(base = baseApi()) {
  const held: Array<{
    run: () => Promise<Appointment>
    resolve: (a: Appointment) => void
    reject: (e: unknown) => void
  }> = []
  const calls = vi.fn(
    (...args: CreateArgs) =>
      new Promise<Appointment>((resolve, reject) => {
        held.push({
          run: () => base.createAppointment(...args),
          resolve,
          reject,
        })
      }),
  )
  const api: AgendaApi = { ...base, createAppointment: calls }
  return {
    api,
    base,
    calls,
    async succeed(index = 0) {
      const entry = held[index]
      await act(async () => {
        await entry.run().then(entry.resolve, entry.reject)
      })
    },
    async fail(index = 0, error: unknown = SAVE_ERROR) {
      await act(async () => held[index].reject(error))
    },
  }
}

/** Como `renderScreen`, guardando as mudanças de URL pedidas pela tela. */
function setup(initial: AgendaParams, api: AgendaApi) {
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
  return { user, changes }
}

const newButton = () => screen.getByRole('button', { name: 'Nova consulta' })
const form = () => within(dialog('Nova consulta'))
const patient = () => form().getByLabelText('Paciente') as HTMLInputElement
const professional = () =>
  form().getByLabelText('Profissional') as HTMLSelectElement
const date = () => form().getByLabelText('Data') as HTMLInputElement
const time = () => form().getByLabelText('Horário') as HTMLSelectElement
const submit = () => form().getByRole('button', { name: 'Criar consulta' })
const back = () => form().getByRole('button', { name: 'Voltar' })

const viewButton = (name = LIA) =>
  screen.getByRole('button', { name: `Ver consulta de ${name}` })
const reviewButton = (name = LIA) =>
  screen.getByRole('button', { name: `Revisar consulta de ${name}` })
const anyReview = () =>
  screen.queryAllByRole('button', { name: /^Revisar consulta de/ })
const anyView = () =>
  screen.queryAllByRole('button', { name: /^Ver consulta de/ })
const noDialog = () =>
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

/** Espera a tela carregar consultas e profissionais. */
async function ready() {
  await waitFor(() => expect(newButton()).not.toHaveAttribute('aria-disabled'))
  await waitFor(() =>
    expect(dayButton(/^Qua,/)).not.toHaveAccessibleName(/carregando/),
  )
}

async function open(user: User) {
  await ready()
  await user.click(newButton())
}

interface Fields {
  name?: string
  professionalId?: string
  date?: string
  time?: string
}

async function fill(
  user: User,
  {
    name = LIA,
    professionalId = ANA,
    date: day = '2026-12-18',
    time: hour = '16:30',
  }: Fields = {},
) {
  await user.clear(patient())
  if (name) await user.type(patient(), name)
  fireEvent.change(professional(), { target: { value: professionalId } })
  fireEvent.change(date(), { target: { value: day } })
  fireEvent.change(time(), { target: { value: hour } })
}

async function create(user: User, fields: Fields = {}) {
  await open(user)
  await fill(user, fields)
  await user.click(submit())
}

/** Nomes dos pacientes na lista, na ordem. */
function patientsShown() {
  return within(card())
    .queryAllByRole('button', { name: /^Ações da consulta de / })
    .map(
      (b) =>
        /^Ações da consulta de (.+) às /.exec(
          b.getAttribute('aria-label') ?? '',
        )?.[1],
    )
}

function expectFieldError(field: HTMLElement, message: string) {
  expect(field).toHaveAttribute('aria-invalid', 'true')
  expect(field).toHaveAccessibleDescription(message)
  expect(field).toHaveFocus()
  expect(form().getByText(message)).toBeInTheDocument()
}

describe('botão no cabeçalho (CA-199, CA-221)', () => {
  it('tem texto visível "Nova consulta" e aria-haspopup="dialog"', async () => {
    renderScreen(FRIDAY, baseApi())
    await ready()
    expect(newButton()).toHaveTextContent(/^Nova consulta$/)
    expect(newButton()).toHaveAttribute('aria-haspopup', 'dialog')
  })

  it('na ordem do Tab vem depois do "?" e antes do primeiro dia', async () => {
    const { user } = renderScreen(FRIDAY, baseApi())
    await ready()
    screen.getByRole('button', { name: 'Atalhos de teclado' }).focus()
    await user.tab()
    expect(newButton()).toHaveFocus()
    await user.tab()
    expect(dayButton(/^Seg, 14 de dezembro/)).toHaveFocus()
  })

  it.each(['clique', 'Enter'])(
    'antes de os profissionais chegarem fica aria-disabled e %s não abre',
    async (how) => {
      let arrive: (list: Professional[]) => void = () => {}
      const api: AgendaApi = {
        ...baseApi(),
        listProfessionals: () =>
          new Promise<Professional[]>((resolve) => {
            arrive = resolve
          }),
      }
      const { user } = renderScreen(FRIDAY, api)
      await within(card()).findByRole('list')
      expect(newButton()).toHaveAttribute('aria-disabled', 'true')
      expect(newButton()).not.toBeDisabled()
      newButton().focus()
      expect(newButton()).toHaveFocus()
      if (how === 'clique') await user.click(newButton())
      else await user.keyboard('{Enter}')
      noDialog()

      await act(async () => arrive([...PROFESSIONALS]))
      await waitFor(() =>
        expect(newButton()).not.toHaveAttribute('aria-disabled'),
      )
      await user.click(newButton())
      expect(within(professional()).getAllByRole('option')).toHaveLength(3)
    },
  )
})

describe('abrir o modal (CA-200 a CA-202)', () => {
  it.each(['clique', 'Enter', 'Espaço'])(
    '%s abre o diálogo "Nova consulta" com o foco em "Paciente"',
    async (how) => {
      const gate = gatedCreate()
      const { user } = renderScreen(FRIDAY, gate.api)
      await ready()
      if (how === 'clique') await user.click(newButton())
      else {
        newButton().focus()
        await user.keyboard(how === 'Enter' ? '{Enter}' : ' ')
      }
      const d = dialog('Nova consulta')
      expect(d).toHaveAttribute('aria-modal', 'true')
      expect(d).toHaveAccessibleDescription(DESCRIPTION)
      expect(patient()).toHaveFocus()
      expect(gate.calls).not.toHaveBeenCalled()
    },
  )

  it('campos com os valores iniciais', async () => {
    const { user } = renderScreen(FRIDAY, baseApi())
    await open(user)
    expect(patient().value).toBe('')
    expect(patient()).toHaveAttribute('autocomplete', 'off')
    expect(patient()).not.toHaveAttribute('maxlength')
    expect(professional().value).toBe('')
    expect(
      within(professional())
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([
      'Escolha o profissional',
      'Dra. Ana Exemplo',
      'Dr. Bruno Fictício',
    ])
    expect(date().value).toBe('2026-12-18')
    expect(date()).toHaveAttribute('min', '2026-12-18')
    expect(time().value).toBe('')
    const options = within(time())
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(options).toHaveLength(21)
    expect(options[0]).toBe('Escolha o horário')
    expect(options[1]).toBe('08:00')
    expect(options.at(-1)).toBe('17:30')
  })

  it('os campos e botões estão na ordem da história', async () => {
    const { user } = renderScreen(FRIDAY, baseApi())
    await open(user)
    for (const next of [professional, date, time, back, submit]) {
      await user.tab()
      expect(next()).toHaveFocus()
    }
  })

  it('o profissional vem do filtro e pode ser trocado', async () => {
    const { user } = renderScreen(
      { ...FRIDAY, professionalId: BRUNO },
      baseApi(),
    )
    await open(user)
    expect(professional().value).toBe(BRUNO)
    await user.selectOptions(professional(), ANA)
    expect(professional().value).toBe(ANA)
  })

  it.each([
    ['quarta passada', '2026-12-16', '2026-12-18'],
    ['sábado', '2026-12-19', '2026-12-19'],
    ['domingo', '2026-12-20', '2026-12-21'],
  ])('dia selecionado %s: data inicial certa', async (_n, day, expected) => {
    const { user } = renderScreen({ ...FRIDAY, day }, baseApi())
    await open(user)
    expect(date().value).toBe(expected)
  })

  it('com o Natal selecionado, a data inicial é o dia 26', async () => {
    const { user } = renderScreen(
      { ...FRIDAY, week: '2026-12-21', day: '2026-12-25' },
      baseApi(),
    )
    await ready()
    await user.click(newButton())
    expect(date().value).toBe('2026-12-26')
  })
})

describe('fechar sem criar e foco preso (CA-203)', () => {
  it('Tab em "Criar consulta" volta a "Paciente" e Shift+Tab faz o inverso', async () => {
    const { user } = renderScreen(FRIDAY, baseApi())
    await open(user)
    submit().focus()
    await user.tab()
    expect(patient()).toHaveFocus()
    await user.tab({ shift: true })
    expect(submit()).toHaveFocus()
  })

  it.each(['Voltar', 'Esc', 'fundo'])(
    '"%s" fecha, devolve o foco ao botão e a próxima abertura vem limpa',
    async (how) => {
      const gate = gatedCreate()
      const { user } = renderScreen(FRIDAY, gate.api)
      await open(user)
      await fill(user)
      if (how === 'Voltar') await user.click(back())
      else if (how === 'Esc') await user.keyboard('{Escape}')
      else await user.click(dialog('Nova consulta'))
      noDialog()
      await waitFor(() => expect(newButton()).toHaveFocus())
      expect(gate.calls).not.toHaveBeenCalled()
      expect(patientsShown()).toEqual(['Paula Reis', 'Rui Teixeira'])

      await user.click(newButton())
      expect(patient().value).toBe('')
      expect(professional().value).toBe('')
      expect(date().value).toBe('2026-12-18')
      expect(time().value).toBe('')
    },
  )
})

describe('validação no modal (CA-204 a CA-209)', () => {
  it.each(['', '   '])(
    'nome %j: erro no campo, anunciado e sem chamar a API',
    async (name) => {
      const gate = gatedCreate()
      const { user } = renderScreen(FRIDAY, gate.api)
      await create(user, { name })
      expectFieldError(patient(), 'Informe o nome do paciente.')
      expect(gate.calls).not.toHaveBeenCalled()
    },
  )

  it('a mensagem some quando o campo muda', async () => {
    const { user } = renderScreen(FRIDAY, baseApi())
    await create(user, { name: '' })
    await user.type(patient(), 'L')
    expect(patient()).not.toHaveAttribute('aria-invalid')
    expect(
      form().queryByText('Informe o nome do paciente.'),
    ).not.toBeInTheDocument()
  })

  it('nome colado com 81 caracteres não é cortado e é recusado', async () => {
    const { user } = renderScreen(FRIDAY, baseApi())
    await open(user)
    await fill(user, { name: '' })
    await user.click(patient())
    await user.paste('a'.repeat(81))
    expect(patient().value).toHaveLength(81)
    await user.click(submit())
    expectFieldError(
      patient(),
      'O nome do paciente pode ter no máximo 80 caracteres.',
    )
  })

  it('o nome é criado sem os espaços das pontas', async () => {
    const { user } = renderScreen(FRIDAY, baseApi())
    await create(user, { name: ' Lia Exemplo ' })
    await avisoCom(CREATED)
    expect(patientsShown()).toContain(LIA)
  })

  it('campos vazios: um erro por vez, na ordem, com o foco no campo', async () => {
    const { user } = renderScreen(FRIDAY, baseApi())
    await open(user)
    fireEvent.change(date(), { target: { value: '' } })
    await user.click(submit())
    expectFieldError(patient(), 'Informe o nome do paciente.')
    expect(professional()).not.toHaveAttribute('aria-invalid')
    expect(time()).not.toHaveAttribute('aria-invalid')

    await user.type(patient(), LIA)
    await user.click(submit())
    expectFieldError(professional(), 'Escolha o profissional.')

    await user.selectOptions(professional(), ANA)
    await user.click(submit())
    expectFieldError(date(), 'Escolha a data.')

    fireEvent.change(date(), { target: { value: '2026-12-18' } })
    await user.click(submit())
    expectFieldError(time(), 'Escolha o horário.')
  })

  it('Enter no campo Paciente confere como o botão', async () => {
    const { user } = renderScreen(FRIDAY, baseApi())
    await open(user)
    await user.keyboard('{Enter}')
    expectFieldError(patient(), 'Informe o nome do paciente.')
  })

  const PAST = 'Escolha uma data e um horário no futuro.'
  it.each([
    ['2026-12-17', '10:00', date, PAST],
    ['2026-12-18', '14:00', time, PAST],
    ['2026-12-18', '13:30', time, PAST],
    [
      '2026-12-20',
      '10:00',
      date,
      'A clínica não atende aos domingos. Escolha outro dia.',
    ],
    [
      '2026-12-25',
      '10:00',
      date,
      '25/12 é feriado (Natal). Escolha outro dia.',
    ],
    [
      '2027-01-01',
      '10:00',
      date,
      '01/01 é feriado (Confraternização Universal). Escolha outro dia.',
    ],
  ])('%s %s: erro no campo certo', async (day, hour, field, message) => {
    const gate = gatedCreate()
    const { user } = renderScreen(FRIDAY, gate.api)
    await create(user, { date: day, time: hour })
    expectFieldError(field(), message)
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('conflito na semana aberta é pego antes de fechar, e some ao trocar o horário', async () => {
    const gate = gatedCreate()
    const { user } = renderScreen(FRIDAY, gate.api)
    await create(user, { time: '15:00' })
    expectFieldError(time(), CONFLICT)
    expect(gate.calls).not.toHaveBeenCalled()

    await user.selectOptions(time(), '15:30')
    expect(form().queryByText(CONFLICT)).not.toBeInTheDocument()
    await user.click(submit())
    noDialog()
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['2026-12-19', '10:00', ANA, 'sábado'],
    ['2026-12-18', '14:30', ANA, 'só encosta na Paula'],
    ['2026-12-18', '16:00', BRUNO, 'cancelada não conta'],
    ['2026-12-18', '15:00', BRUNO, 'outro profissional'],
  ])('%s %s (%s, %s) é aceito', async (day, hour, professionalId) => {
    const gate = gatedCreate()
    const { user } = renderScreen(FRIDAY, gate.api)
    await create(user, { date: day, time: hour, professionalId })
    noDialog()
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })
})

describe('criação otimista (CA-210, CA-211)', () => {
  it('antes da resposta: modal fechado, linha salvando com o foco e contagem nova', async () => {
    const gate = gatedCreate()
    const { user } = renderScreen(FRIDAY, gate.api)
    await create(user)
    noDialog()
    expect(patientsShown()).toEqual(['Paula Reis', 'Rui Teixeira', LIA])
    const row = within(await rowOf(LIA))
    expect(row.getByText('Aguardando confirmação')).toBeInTheDocument()
    expect(row.getByText('Salvando…')).toBeInTheDocument()
    expect(menuButton(LIA)).toHaveAttribute('aria-disabled', 'true')
    expect(menuButton(LIA)).toHaveFocus()
    expect(dayButton(/18 de dezembro/)).toHaveAccessibleName(/2 consultas/)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('com a resposta: aviso sem botão, foco na linha e uma única chamada', async () => {
    const gate = gatedCreate()
    const { user } = renderScreen(FRIDAY, gate.api)
    await create(user)
    await gate.succeed()
    await avisoCom(CREATED)
    expect(
      within(await rowOf(LIA)).queryByText('Salvando…'),
    ).not.toBeInTheDocument()
    await waitFor(() => expect(menuButton(LIA)).toHaveFocus())
    expect(anyView()).toHaveLength(0)
    expect(gate.calls).toHaveBeenCalledTimes(1)
    const list = await gate.base.listAppointments('2026-12-14')
    expect(list.find((a) => a.id === 'nova-001')).toMatchObject({
      patientName: LIA,
      professionalId: ANA,
      durationMinutes: 30,
      status: 'awaiting_confirmation',
      patientPhone: '',
    })
  })

  async function created() {
    const { user } = renderScreen(FRIDAY, baseApi())
    await create(user)
    await avisoCom(CREATED)
    return user
  }

  it('o menu dela segue as regras de uma consulta futura Aguardando', async () => {
    const user = await created()
    await user.click(menuButton(LIA))
    const item = (name: RegExp) => screen.getByRole('menuitem', { name })
    for (const name of [/^Confirmar/, /^Remarcar/, /^Cancelar/]) {
      expect(item(name)).not.toHaveAttribute('aria-disabled', 'true')
    }
    for (const name of [/^Realizada/, /^Não compareceu/]) {
      expect(item(name)).toHaveAttribute('aria-disabled', 'true')
    }
  })

  it('pode ser confirmada', async () => {
    const user = await created()
    await choose(user, LIA, 'Confirmar')
    await avisoCom('Consulta de Lia Exemplo confirmada.')
    expect(within(await rowOf(LIA)).getByText('Confirmada')).toBeInTheDocument()
  })

  it('pode ser cancelada e o cancelamento desfeito', async () => {
    const user = await created()
    await choose(user, LIA, 'Cancelar')
    await user.click(
      within(dialog('Cancelar a consulta?')).getByRole('button', {
        name: 'Cancelar consulta',
      }),
    )
    await avisoCom('Consulta de Lia Exemplo cancelada.')
    await user.click(
      screen.getByRole('button', {
        name: 'Desfazer cancelamento de Lia Exemplo',
      }),
    )
    await avisoCom(
      'Cancelamento desfeito. A consulta de Lia Exemplo voltou para Aguardando.',
    )
  })

  it('pode ser remarcada pelo mesmo modal', async () => {
    const user = await created()
    await choose(user, LIA, 'Remarcar')
    expect(dialog('Remarcar consulta')).toHaveAccessibleDescription(
      'Consulta de Lia Exemplo com Dra. Ana Exemplo, marcada para sex, 18 dez, 16:30.',
    )
  })
})

describe('"Ver consulta" (CA-212 a CA-214)', () => {
  it('outro dia: a tela não muda, a contagem sobe e o foco vai para "Nova consulta"', async () => {
    const gate = gatedCreate()
    const { user } = renderScreen(FRIDAY, gate.api)
    await create(user, { date: '2026-12-19', time: '10:00' })
    expect(patientsShown()).toEqual(['Paula Reis', 'Rui Teixeira'])
    expect(dayButton(/19 de dezembro/)).toHaveAccessibleName(/1 consulta/)
    expect(dayButton(/18 de dezembro/)).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(newButton()).toHaveFocus())
    expect(anyView()).toHaveLength(0)

    await gate.succeed()
    await avisoCom('Consulta de Lia Exemplo criada para sáb, 19 dez, 10:00.')
    const button = viewButton()
    expect(button).toHaveTextContent('Ver consulta')
    const status = screen.getByRole('status')
    expect(status).not.toContainElement(button)
    expect(status.parentElement).toContainElement(button)
    expect(newButton()).toHaveFocus()
  })

  it('leva ao dia, com entrada no histórico, some o aviso e foca o ⋯', async () => {
    const { user, changes } = setup(FRIDAY, baseApi())
    await create(user, { date: '2026-12-19', time: '10:00' })
    await avisoCom(/criada para sáb/)
    await user.click(viewButton())
    await waitFor(() => expect(menuButton(LIA)).toHaveFocus())
    expect(changes.at(-1)).toEqual({
      params: { ...FRIDAY, day: '2026-12-19' },
      replace: false,
    })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(anyView()).toHaveLength(0)
  })

  it('outra semana: a faixa atual não muda e "Ver consulta" leva até lá', async () => {
    const { user, changes } = setup(FRIDAY, baseApi())
    await create(user, { date: '2026-12-21', time: '09:00' })
    await avisoCom('Consulta de Lia Exemplo criada para seg, 21 dez, 09:00.')
    expect(dayButton(/18 de dezembro/)).toHaveAccessibleName(/1 consulta/)
    await user.click(viewButton())
    await waitFor(() => expect(menuButton(LIA)).toHaveFocus())
    expect(changes.at(-1)).toEqual({
      params: { ...FRIDAY, week: '2026-12-21', day: '2026-12-21' },
      replace: false,
    })
    expect(dayButton(/21 de dezembro/)).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByText('1 consulta em segunda, 21 de dezembro'),
    ).toBeInTheDocument()
  })

  it('escondida pelo status: o filtro fica, a contagem sobe, e "Ver consulta" volta para "Todos"', async () => {
    const { user, changes } = setup(
      { ...FRIDAY, status: 'confirmed' },
      baseApi(),
    )
    await create(user)
    await avisoCom(CREATED)
    expect(
      within(card()).getByText('Nenhuma consulta com esses filtros'),
    ).toBeInTheDocument()
    expect(dayButton(/18 de dezembro/)).toHaveAccessibleName(/2 consultas/)
    expect(newButton()).toHaveFocus()
    await user.click(viewButton())
    await waitFor(() => expect(menuButton(LIA)).toHaveFocus())
    expect(changes.at(-1)?.params).toEqual(FRIDAY)
  })

  it('escondida por profissional e busca: "Ver consulta" limpa só o que a esconde', async () => {
    const initial: AgendaParams = {
      ...FRIDAY,
      professionalId: BRUNO,
      status: 'awaiting_confirmation',
      query: 'paula',
    }
    const { user, changes } = setup(initial, baseApi())
    await create(user)
    await avisoCom(CREATED)
    expect(dayButton(/18 de dezembro/)).toHaveAccessibleName(/nenhuma/i)
    await user.click(viewButton())
    await waitFor(() => expect(menuButton(LIA)).toHaveFocus())
    expect(changes.at(-1)?.params).toEqual({
      ...FRIDAY,
      status: 'awaiting_confirmation',
    })
  })
})

describe('falha e "Revisar" (CA-215, CA-216, CA-218)', () => {
  async function failed(initial: AgendaParams = FRIDAY) {
    const gate = gatedCreate()
    const { user } = renderScreen(initial, gate.api)
    await create(user)
    await gate.fail()
    await screen.findByRole('alert')
    return { gate, user }
  }

  it('a linha sai, a contagem volta e o alerta traz "Revisar" fora dele, com o foco', async () => {
    await failed()
    expect(await alertText()).toBe(FAILURE)
    expect(patientsShown()).toEqual(['Paula Reis', 'Rui Teixeira'])
    expect(dayButton(/18 de dezembro/)).toHaveAccessibleName(/1 consulta/)
    const button = reviewButton()
    const alert = screen.getByRole('alert')
    expect(button).toHaveTextContent('Revisar')
    expect(alert).not.toContainElement(button)
    expect(alert.parentElement).toContainElement(button)
    await waitFor(() => expect(button).toHaveFocus())
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('quem estava na busca continua nela', async () => {
    const gate = gatedCreate()
    const { user } = renderScreen(FRIDAY, gate.api)
    await create(user)
    await user.click(screen.getByRole('searchbox'))
    await gate.fail()
    await screen.findByRole('alert')
    expect(screen.getByRole('searchbox')).toHaveFocus()
  })

  it('"Revisar" reabre com os dados, sem erro, com o foco em "Criar consulta"', async () => {
    const { gate, user } = await failed()
    await user.click(reviewButton())
    expect(patient().value).toBe(LIA)
    expect(professional().value).toBe(ANA)
    expect(date().value).toBe('2026-12-18')
    expect(time().value).toBe('16:30')
    for (const field of [patient(), professional(), date(), time()]) {
      expect(field).not.toHaveAttribute('aria-invalid')
    }
    expect(submit()).toHaveFocus()
    expect(gate.calls).toHaveBeenCalledTimes(1)

    await user.click(back())
    await waitFor(() => expect(reviewButton()).toHaveFocus())
    expect(screen.getByRole('alert')).toHaveTextContent(FAILURE)
  })

  it('criar de novo tira o alerta na hora e termina como uma criação normal', async () => {
    const { gate, user } = await failed()
    await user.click(reviewButton())
    await user.click(submit())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(anyReview()).toHaveLength(0)
    expect(within(await rowOf(LIA)).getByText('Salvando…')).toBeInTheDocument()
    await gate.succeed(1)
    await avisoCom(CREATED)
    await waitFor(() => expect(menuButton(LIA)).toHaveFocus())
  })

  it('criação pelo "Revisar" escondida por filtro: foco em "Nova consulta"', async () => {
    const { gate, user } = await failed({ ...FRIDAY, status: 'confirmed' })
    await user.click(reviewButton())
    await user.click(submit())
    await waitFor(() => expect(newButton()).toHaveFocus())
    await gate.succeed(1)
    await avisoCom(CREATED)
    expect(viewButton()).toBeInTheDocument()
  })

  it('depois de 30 minutos o alerta e o botão continuam', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await failed()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30 * 60 * 1000)
    })
    expect(screen.getByRole('alert')).toHaveTextContent(FAILURE)
    expect(reviewButton()).toBeInTheDocument()
  })

  it.each([
    ['dia', (user: User) => user.click(dayButton(/^Qua,/))],
    [
      'semana',
      (user: User) =>
        user.click(screen.getByRole('button', { name: 'Próxima semana' })),
    ],
    [
      'profissional',
      (user: User) =>
        user.selectOptions(screen.getByLabelText('Profissional'), ANA),
    ],
    [
      'status',
      (user: User) =>
        user.selectOptions(screen.getByLabelText('Status'), 'confirmed'),
    ],
    ['busca', (user: User) => user.type(screen.getByRole('searchbox'), 'p')],
  ])('trocar de %s tira o alerta e o botão', async (_n, act_) => {
    const { user } = await failed()
    await act_(user)
    await waitFor(() => expect(anyReview()).toHaveLength(0))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('outra ação que dá certo substitui o alerta', async () => {
    const { user } = await failed()
    await choose(user, 'Paula Reis', 'Confirmar')
    await avisoCom('Consulta de Paula Reis confirmada.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(anyReview()).toHaveLength(0)
  })
})

describe('recusa da API (CA-217; D-46)', () => {
  const HIDDEN = appointment(
    'x1',
    '2026-12-22T09:00',
    'Bia Nunes',
    ANA,
    'confirmed',
  )
  const FIELD_CONFLICT =
    'Dra. Ana Exemplo já tem uma consulta das 09:00 às 09:30 neste dia. Escolha outro horário.'

  it('conflito fora do cache: alerta, e "Revisar" abre com o erro no campo', async () => {
    const { user } = renderScreen(FRIDAY, baseApi([...REFERENCE, HIDDEN]))
    await create(user, { date: '2026-12-22', time: '09:00' })
    noDialog()
    await waitFor(async () => expect(await alertText()).toBe(REFUSAL))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(newButton()).toHaveFocus()

    await user.click(reviewButton())
    expect(date().value).toBe('2026-12-22')
    expect(time().value).toBe('09:00')
    expectFieldError(time(), FIELD_CONFLICT)

    await user.selectOptions(time(), '09:30')
    await user.click(submit())
    await avisoCom(/criada para ter, 22 dez, 09:30/)
    expect(viewButton()).toBeInTheDocument()
  })

  it('recusa sem campo: o motivo no topo do modal, com o foco em "Criar consulta"', async () => {
    const gate = gatedCreate()
    const { user } = renderScreen(FRIDAY, gate.api)
    await create(user)
    await gate.fail(0, new ActionRefusedError('Agenda fechada.'))
    await screen.findByRole('alert')
    await user.click(reviewButton())
    expect(form().getByRole('alert')).toHaveTextContent('Agenda fechada.')
    expect(submit()).toHaveFocus()
  })
})

describe('duas criações ao mesmo tempo (CA-219)', () => {
  it('só a que falhou sai da lista', async () => {
    const gate = gatedCreate()
    const { user } = renderScreen(FRIDAY, gate.api)
    await create(user)
    await create(user, { name: NINA, professionalId: BRUNO, time: '17:00' })
    expect(patientsShown()).toEqual(['Paula Reis', 'Rui Teixeira', LIA, NINA])
    for (const name of [LIA, NINA]) {
      expect(
        within(await rowOf(name)).getByText('Salvando…'),
      ).toBeInTheDocument()
    }
    await gate.succeed(0)
    await gate.fail(1)
    await waitFor(() =>
      expect(patientsShown()).toEqual(['Paula Reis', 'Rui Teixeira', LIA]),
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Não foi possível criar a consulta de Nina Amostra. Nada foi salvo.',
    )
    expect(reviewButton(NINA)).toBeInTheDocument()
  })
})

describe('atalhos com o modal aberto (CA-220)', () => {
  it('em "Paciente" as teclas são texto: nada muda e a ajuda não abre', async () => {
    const { user, changes } = setup(WEDNESDAY, baseApi())
    await open(user)
    await user.keyboard('t/?{ArrowLeft}{ArrowRight}')
    expect(patient().value).toBe('t/?')
    expect(changes).toHaveLength(0)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })

  it('com o foco em "Voltar" os atalhos não valem', async () => {
    const { user, changes } = setup(WEDNESDAY, baseApi())
    await open(user)
    back().focus()
    await user.keyboard('{ArrowLeft}{ArrowRight}t/?')
    expect(changes).toHaveLength(0)
    expect(back()).toHaveFocus()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })

  it('a ajuda continua com 5 atalhos', async () => {
    const { user } = renderScreen(FRIDAY, baseApi())
    await ready()
    await user.click(screen.getByRole('button', { name: 'Atalhos de teclado' }))
    const help = dialog('Atalhos de teclado')
    expect(within(help).getAllByRole('term')).toHaveLength(5)
  })
})
