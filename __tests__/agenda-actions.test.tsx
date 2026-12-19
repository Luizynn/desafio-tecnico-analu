/**
 * Integração do menu de ações na tela da agenda (issue #19; história 03,
 * CA-84 a CA-116; D-17 a D-20).
 *
 * Contrato assumido (além de `AgendaScreen` com as mesmas props de hoje):
 * - Cada linha tem o botão ⋯ de `ActionMenu` ("Ações da consulta de {paciente}
 *   às {HH:mm}").
 * - Escolher um item chama `api.applyAppointmentAction(id, action, now)` (now é
 *   uma Date). A tela espera a resposta (sem atualização otimista).
 * - Enquanto espera: a linha mostra "Salvando…" e o ⋯ fica aria-disabled.
 * - Sucesso: status/lista/contagem mudam na hora; o aviso fica numa região
 *   role="status"; foco volta ao ⋯ da consulta (ou à vizinha/título, D-19).
 * - Falha: role="alert" "Não foi possível {infinitivo} a consulta de {paciente}.
 *   Tente de novo." e o foco volta ao ⋯. Se o erro tiver name
 *   'ActionRefusedError', a mensagem é o `message` do erro com um ponto final.
 */
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  act,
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
import type { AgendaParams } from '@/lib/url-state'
import type { Appointment, Professional, Status } from '@/lib/types'

afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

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

const FRIDAY: AgendaParams = {
  week: '2026-12-14',
  day: '2026-12-18',
  professionalId: 'all',
  status: 'all',
  query: '',
}
const WEDNESDAY: AgendaParams = { ...FRIDAY, day: '2026-12-16' }

/** API de verdade, com a falha controlada por `control.failing` (via `random`). */
function makeApi() {
  const control = { failing: false }
  const base = createFakeApi({
    appointments: APPOINTMENTS,
    professionals: PROFESSIONALS,
    latencyMs: 0,
    failureRate: 0.5,
    random: () => (control.failing ? 0 : 0.9),
  })
  return { control, base }
}

function Harness({ api, initial }: { api: AgendaApi; initial: AgendaParams }) {
  const [params, setParams] = useState(initial)
  return (
    <AgendaScreen
      api={api}
      now={NOW}
      params={params}
      onParamsChange={(next) => setParams(next)}
    />
  )
}

function renderScreen(initial: AgendaParams, api: AgendaApi) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <Harness api={api} initial={initial} />
    </QueryClientProvider>,
  )
  return { user }
}

function card() {
  return screen.getByRole('region', { name: /^Consultas · / })
}

async function rowOf(patient: string) {
  await within(card()).findByRole('list')
  const row = within(card())
    .getAllByRole('listitem')
    .find((li) => li.textContent?.includes(patient))
  if (!row) throw new Error(`Linha de ${patient} não encontrada`)
  return row
}

function menuButton(patient: string) {
  return screen.getByRole('button', {
    name: new RegExp(`^Ações da consulta de ${patient} às `),
  })
}

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  patient: string,
  label: string,
) {
  await rowOf(patient)
  await user.click(menuButton(patient))
  await user.click(
    screen.getByRole('menuitem', { name: new RegExp(`^${label}`) }),
  )
}

/** Espera o texto do aviso: a região de status está sempre montada. */
async function avisoCom(message: string | RegExp) {
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(message),
  )
}

function dayButton(name: RegExp) {
  return within(
    screen.getByRole('group', { name: 'Dias da semana' }),
  ).getByRole('button', { name })
}

describe('botão ⋯ nas linhas', () => {
  it('cada linha tem um ⋯ com o nome da consulta (CA-84)', async () => {
    renderScreen(FRIDAY, makeApi().base)
    await rowOf('Paula Reis')
    expect(
      screen.getByRole('button', {
        name: 'Ações da consulta de Paula Reis às 15:00',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'Ações da consulta de Rui Teixeira às 16:00',
      }),
    ).toBeInTheDocument()
  })

  it('o menu segue a tabela da D-07 para consultas da quarta (CA-98)', async () => {
    const { user } = renderScreen(WEDNESDAY, makeApi().base)
    await rowOf('João Marcelo')
    await user.click(menuButton('João Marcelo'))
    const enabled = screen
      .getAllByRole('menuitem')
      .filter((i) => i.getAttribute('aria-disabled') !== 'true')
      .map((i) => i.textContent?.trim())
    expect(enabled).toEqual(['Remarcar', 'Cancelar'])
  })

  it('item desabilitado não chama a API e não mostra mensagem (CA-100)', async () => {
    const { base } = makeApi()
    const spy = vi.spyOn(base, 'applyAppointmentAction')
    const { user } = renderScreen(FRIDAY, base)
    await choose(user, 'Paula Reis', 'Realizada')
    expect(spy).not.toHaveBeenCalled()
    expect(screen.getByRole('menu')).toBeInTheDocument()
    // A região de aviso fica sempre montada; sem mensagem, ela está vazia.
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(
      within(await rowOf('Paula Reis')).getByText('Aguardando confirmação'),
    ).toBeInTheDocument()
  })
})

describe('a ação muda a tela (D-19)', () => {
  it('Confirmar: pílula, menu fechado, foco, aviso e contagem (CA-104)', async () => {
    const { base } = makeApi()
    const spy = vi.spyOn(base, 'applyAppointmentAction')
    const { user } = renderScreen(FRIDAY, base)
    await choose(user, 'Paula Reis', 'Confirmar')

    const row = await rowOf('Paula Reis')
    await waitFor(() =>
      expect(within(row).getByText('Confirmada')).toBeInTheDocument(),
    )
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('a6', 'confirm', expect.any(Date))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(menuButton('Paula Reis')).toHaveFocus()
    await avisoCom('Consulta de Paula Reis confirmada.')
    expect(dayButton(/^Sexta.*1 consulta/)).toBeInTheDocument()

    await user.click(menuButton('Paula Reis'))
    const confirm = screen.getByRole('menuitem', { name: /^Confirmar/ })
    expect(confirm).toHaveAttribute('aria-disabled', 'true')
    expect(confirm).toHaveTextContent('A consulta já está confirmada')
  })

  it.each([
    [
      'José Antônio',
      'Não compareceu',
      'Não compareceu',
      'Consulta de José Antônio marcada como não compareceu.',
    ],
    [
      'Márcia Conceição',
      'Realizada',
      'Realizada',
      'Consulta de Márcia Conceição marcada como realizada.',
    ],
  ])(
    'quarta: %s com "%s" vira "%s" e avisa (CA-105)',
    async (patient, label, pill, message) => {
      const { user } = renderScreen(WEDNESDAY, makeApi().base)
      await choose(user, patient, label)
      const row = await rowOf(patient)
      await waitFor(() =>
        expect(within(row).getByText(pill)).toBeInTheDocument(),
      )
      await avisoCom(message)
    },
  )

  it('Realizada deixa as 5 ações desabilitadas (CA-105)', async () => {
    const { user } = renderScreen(WEDNESDAY, makeApi().base)
    await choose(user, 'Márcia Conceição', 'Realizada')
    await avisoCom('Consulta de Márcia Conceição marcada como realizada.')
    await user.click(menuButton('Márcia Conceição'))
    for (const i of screen.getAllByRole('menuitem')) {
      expect(i).toHaveAttribute('aria-disabled', 'true')
    }
  })

  it('Cancelar é direto, sem diálogo, e a linha fica riscada (CA-106, CA-110)', async () => {
    const { user } = renderScreen(FRIDAY, makeApi().base)
    await choose(user, 'Paula Reis', 'Cancelar')
    const row = await rowOf('Paula Reis')
    await waitFor(() =>
      expect(within(row).getByText('Cancelada')).toBeInTheDocument(),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await avisoCom('Consulta de Paula Reis cancelada.')
    expect(dayButton(/^Sexta.*nenhuma/i)).toBeInTheDocument()
    await user.click(menuButton('Paula Reis'))
    for (const i of screen.getAllByRole('menuitem')) {
      expect(i).toHaveAttribute('aria-disabled', 'true')
    }
  })

  it('Remarcar aplica a data sugerida: sai da lista e avisa a nova data (CA-111)', async () => {
    const { user } = renderScreen(FRIDAY, makeApi().base)
    await choose(user, 'Paula Reis', 'Remarcar')
    await avisoCom('Consulta de Paula Reis remarcada para sáb, 26 dez, 15:00.')
    expect(within(card()).queryByText('Paula Reis')).not.toBeInTheDocument()
    expect(dayButton(/^Sexta.*nenhuma/i)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('a consulta remarcada aparece no sábado da semana seguinte (CA-111)', async () => {
    const { user } = renderScreen(FRIDAY, makeApi().base)
    await choose(user, 'Paula Reis', 'Remarcar')
    await avisoCom('Consulta de Paula Reis remarcada para sáb, 26 dez, 15:00.')
    await user.click(screen.getByRole('button', { name: 'Próxima semana' }))
    await user.click(await screen.findByRole('button', { name: /^Sábado, 26/ }))
    const row = await rowOf('Paula Reis')
    expect(row).toHaveTextContent('15:00')
    expect(within(row).getByText('Aguardando confirmação')).toBeInTheDocument()
    expect(dayButton(/^Sábado, 26.*1 consulta/)).toBeInTheDocument()
  })

  it('remarcar o João: quarta vai de 4 para 3 consultas e ele reaparece em 23 dez (CA-112)', async () => {
    const { user } = renderScreen(WEDNESDAY, makeApi().base)
    await rowOf('João Marcelo')
    expect(dayButton(/^Quarta.*4 consultas/)).toBeInTheDocument()
    await choose(user, 'João Marcelo', 'Remarcar')
    await avisoCom(
      'Consulta de João Marcelo remarcada para qua, 23 dez, 14:00.',
    )
    expect(dayButton(/^Quarta.*3 consultas/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Próxima semana' }))
    await user.click(await screen.findByRole('button', { name: /^Quarta, 23/ }))
    const row = await rowOf('João Marcelo')
    expect(within(row).getByText('Aguardando confirmação')).toBeInTheDocument()
    expect(dayButton(/^Quarta, 23.*1 consulta/)).toBeInTheDocument()
  })
})

describe('filtro e foco depois da ação (D-19)', () => {
  it('sai da lista ao deixar de passar pelo filtro; foco no título do card (CA-107)', async () => {
    const { user } = renderScreen(
      { ...FRIDAY, status: 'awaiting_confirmation' },
      makeApi().base,
    )
    await choose(user, 'Paula Reis', 'Confirmar')
    expect(
      await screen.findByText('Nenhuma consulta com esses filtros'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Status')).toHaveValue('awaiting_confirmation')
    expect(screen.getByRole('status')).toHaveTextContent(
      'Consulta de Paula Reis confirmada.',
    )
    expect(
      screen.getByRole('heading', { level: 2, name: /^Consultas · / }),
    ).toHaveFocus()

    await user.selectOptions(screen.getByLabelText('Status'), 'confirmed')
    const row = await rowOf('Paula Reis')
    expect(within(row).getByText('Confirmada')).toBeInTheDocument()
  })

  it('primeira da lista sai: foco vai para o ⋯ da seguinte (CA-108)', async () => {
    const { user } = renderScreen(WEDNESDAY, makeApi().base)
    await choose(user, 'Márcia Conceição', 'Remarcar')
    await avisoCom(/Consulta de Márcia Conceição remarcada/)
    await waitFor(() => expect(menuButton('José Antônio')).toHaveFocus())
  })

  it('última da lista sai: foco vai para o ⋯ da anterior (CA-108)', async () => {
    const { user } = renderScreen(WEDNESDAY, makeApi().base)
    await choose(user, 'João Marcelo', 'Remarcar')
    await avisoCom(/Consulta de João Marcelo remarcada/)
    await waitFor(() => expect(menuButton('Ana Júlia Souza')).toHaveFocus())
  })
})

describe('aviso (CA-109)', () => {
  it('some ao trocar de dia', async () => {
    const { user } = renderScreen(FRIDAY, makeApi().base)
    await choose(user, 'Paula Reis', 'Confirmar')
    await avisoCom('Consulta de Paula Reis confirmada.')
    await user.click(dayButton(/^Quarta/))
    await waitFor(() =>
      expect(
        screen.queryByText(/Consulta de Paula Reis confirmada/),
      ).not.toBeInTheDocument(),
    )
  })

  it('some ao trocar de semana', async () => {
    const { user } = renderScreen(FRIDAY, makeApi().base)
    await choose(user, 'Paula Reis', 'Confirmar')
    await screen.findByText('Consulta de Paula Reis confirmada.')
    await user.click(screen.getByRole('button', { name: 'Próxima semana' }))
    await waitFor(() =>
      expect(
        screen.queryByText(/Consulta de Paula Reis confirmada/),
      ).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('some ao trocar o filtro de status', async () => {
    const { user } = renderScreen(FRIDAY, makeApi().base)
    await choose(user, 'Paula Reis', 'Confirmar')
    await screen.findByText('Consulta de Paula Reis confirmada.')
    await user.selectOptions(screen.getByLabelText('Status'), 'confirmed')
    await waitFor(() =>
      expect(
        screen.queryByText(/Consulta de Paula Reis confirmada/),
      ).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('some ao digitar na busca', async () => {
    const { user } = renderScreen(FRIDAY, makeApi().base)
    await choose(user, 'Paula Reis', 'Confirmar')
    await screen.findByText('Consulta de Paula Reis confirmada.')
    await user.type(screen.getByRole('searchbox'), 'Paula')
    await waitFor(() =>
      expect(
        screen.queryByText(/Consulta de Paula Reis confirmada/),
      ).not.toBeInTheDocument(),
    )
  })

  it('continua na tela depois de 30 segundos', async () => {
    // Relógio falso desde o começo, para controlar qualquer timer que a tela
    // crie; `shouldAdvanceTime` deixa ele andar sozinho para o resto do teste.
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { user } = renderScreen(FRIDAY, makeApi().base)
    await choose(user, 'Paula Reis', 'Confirmar')
    await screen.findByText('Consulta de Paula Reis confirmada.')
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Consulta de Paula Reis confirmada.',
    )
  })

  it('é substituído pelo aviso da próxima ação', async () => {
    const { user } = renderScreen(WEDNESDAY, makeApi().base)
    await choose(user, 'José Antônio', 'Realizada')
    await screen.findByText(/Consulta de José Antônio marcada como realizada/)
    await choose(user, 'Márcia Conceição', 'Realizada')
    await screen.findByText(
      /Consulta de Márcia Conceição marcada como realizada/,
    )
    expect(screen.queryByText(/José Antônio marcada/)).not.toBeInTheDocument()
  })
})

describe('salvando e falha (D-20)', () => {
  it('enquanto salva: "Salvando…", ⋯ desabilitado, outros ⋯ funcionam (CA-113)', async () => {
    const { base } = makeApi()
    let release: (a: Appointment) => void = () => {}
    const api: AgendaApi = {
      ...base,
      applyAppointmentAction: vi.fn(
        () => new Promise<Appointment>((resolve) => (release = resolve)),
      ),
    }
    const { user } = renderScreen(FRIDAY, api)
    await choose(user, 'Paula Reis', 'Confirmar')

    const row = await rowOf('Paula Reis')
    expect(within(row).getByText('Salvando…')).toBeInTheDocument()
    expect(within(row).getByText('Aguardando confirmação')).toBeInTheDocument()
    expect(menuButton('Paula Reis')).toHaveAttribute('aria-disabled', 'true')
    await user.click(menuButton('Paula Reis'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await user.click(menuButton('Rui Teixeira'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.keyboard('{Escape}')

    release({ ...APPOINTMENTS[5], status: 'confirmed' })
    await waitFor(() =>
      expect(within(row).getByText('Confirmada')).toBeInTheDocument(),
    )
    expect(within(row).queryByText('Salvando…')).not.toBeInTheDocument()
    expect(api.applyAppointmentAction).toHaveBeenCalledTimes(1)
  })

  it('a API falha: status não muda, alerta aparece, ⋯ volta e recebe o foco (CA-114)', async () => {
    const { control, base } = makeApi()
    const { user } = renderScreen(FRIDAY, base)
    await rowOf('Paula Reis')
    control.failing = true
    await choose(user, 'Paula Reis', 'Confirmar')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível confirmar a consulta de Paula Reis. Tente de novo.',
    )
    const row = await rowOf('Paula Reis')
    expect(within(row).getByText('Aguardando confirmação')).toBeInTheDocument()
    expect(dayButton(/^Sexta.*1 consulta/)).toBeInTheDocument()
    expect(menuButton('Paula Reis')).not.toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await waitFor(() => expect(menuButton('Paula Reis')).toHaveFocus())

    control.failing = false
    await choose(user, 'Paula Reis', 'Confirmar')
    await waitFor(() =>
      expect(within(row).getByText('Confirmada')).toBeInTheDocument(),
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('a regra recusa na API: mostra o motivo no alerta (CA-115)', async () => {
    const { base } = makeApi()
    const refused = Object.assign(new Error('A consulta já começou'), {
      name: 'ActionRefusedError',
    })
    const api: AgendaApi = {
      ...base,
      applyAppointmentAction: vi.fn(() => Promise.reject(refused)),
    }
    const { user } = renderScreen(FRIDAY, api)
    await choose(user, 'Paula Reis', 'Confirmar')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A consulta já começou.',
    )
    const row = await rowOf('Paula Reis')
    expect(within(row).getByText('Aguardando confirmação')).toBeInTheDocument()
  })

  it('falha numa consulta não afeta as outras (CA-116)', async () => {
    const { control, base } = makeApi()
    const { user } = renderScreen(WEDNESDAY, base)
    await rowOf('José Antônio')
    control.failing = true
    await choose(user, 'José Antônio', 'Realizada')
    await screen.findByRole('alert')

    control.failing = false
    await choose(user, 'Márcia Conceição', 'Realizada')
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    )
    await avisoCom('Consulta de Márcia Conceição marcada como realizada.')
    const marcia = await rowOf('Márcia Conceição')
    expect(within(marcia).getByText('Realizada')).toBeInTheDocument()
    const jose = await rowOf('José Antônio')
    expect(within(jose).getByText('Aguardando confirmação')).toBeInTheDocument()
  })
})
