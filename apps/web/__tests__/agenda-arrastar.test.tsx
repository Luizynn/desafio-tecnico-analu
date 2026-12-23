/**
 * Arrastar uma consulta com o mouse até um dia da faixa (história 06, CA-261 a
 * CA-276; D-61 a D-66; `docs/design/arrastar.md`). Do toque, aqui fica o segurar
 * com relógio falso (CA-279); a rolagem nativa e a automática ficam no E2E.
 *
 * Contrato assumido (além do de `helpers/drag.ts`):
 * - `DayStrip`: botões com `data-day="YYYY-MM-DD"`. Durante o arraste, o texto
 *   "Indisponível" (dia inválido) ou "Soltar aqui" (dia válido sob o ponteiro,
 *   com a classe `bg-accent-soft` no botão), ambos `aria-hidden`; o nome
 *   acessível do dia não muda.
 * - Linha (`<li>`): classe `cursor-grab` quando arrasta e `outline-dashed` (sem esmaecer o texto, CA-278) enquanto
 *   é arrastada; nenhum atributo novo.
 * - Fantasma: `aria-hidden="true"`, texto "{hora} · {paciente}", montado só
 *   durante o arraste, com `left` e `top` em `style` (mouse: x + 12 e
 *   y - altura - 8, preso na janela por `documentElement.client*`).
 * - `<html data-drag="ativo">` durante o arraste, `data-drag="invalido"` sobre
 *   dia inválido, sem o atributo fora do arraste.
 * - Soltar usa a mesma função do modal de remarcar (D-61, item 3).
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
  APPOINTMENTS,
  FRIDAY,
  NOW,
  WEDNESDAY,
  alertText,
  appointment,
  avisoCom,
  card,
  dayButton,
  dialog,
  gatedApi,
  makeBaseApi,
  menuButton,
  renderScreen,
  rowOf,
} from './helpers/agenda-harness'
import {
  INICIO,
  SOBRE_A_LISTA,
  SOBRE_PROXIMA_SEMANA,
  apertar,
  arrastar,
  comecarArrasto,
  fantasma,
  instalarLayout,
  mudarAltura,
  mudarLargura,
  pegar,
  sobreODia,
} from './helpers/drag'

beforeEach(instalarLayout)

afterEach(() => {
  cleanup()
  focusManager.setFocused(undefined)
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  window.localStorage.clear()
})

const MON = '2026-12-14'
const TUE = '2026-12-15'
const WED = '2026-12-16'
const THU = '2026-12-17'
const FRI = '2026-12-18'
const SAT = '2026-12-19'
const SUN = '2026-12-20'

const PAULA = 'Paula Reis'
const MARCIA = 'Márcia Conceição'
const PAULA_SAVED = 'Consulta de Paula Reis remarcada para sáb, 19 dez, 15:00.'
const REVIEW_PAULA = 'Revisar remarcação de Paula Reis'
const PAST_REASON = 'Escolha uma data e um horário no futuro.'

/** Botão do dia na faixa, pelo "19 de dezembro" do nome acessível. */
function dia(key: string) {
  return dayButton(new RegExp(`\\b${Number(key.slice(8))} de dezembro`))
}

const title = () =>
  screen.getByRole('heading', { level: 2, name: /^Consultas · / })
const dateField = () => screen.getByLabelText('Nova data') as HTMLInputElement
const timeField = () => screen.getByLabelText('Horário') as HTMLSelectElement
const save = () => screen.getByRole('button', { name: 'Salvar nova data' })

async function ready(patient = PAULA) {
  await rowOf(patient)
  // A lista de profissionais também chegou (nome na mensagem de conflito).
  await waitFor(() => expect(card()).toHaveTextContent('Dr. Bruno Fictício'))
}

function expectNoDragMarks() {
  expect(fantasma()).not.toBeInTheDocument()
  expect(screen.queryByText('Indisponível')).not.toBeInTheDocument()
  expect(screen.queryByText('Soltar aqui')).not.toBeInTheDocument()
  expect(document.documentElement).not.toHaveAttribute('data-drag')
}

function expectNothingSaved(calls: ReturnType<typeof gatedApi>['calls']) {
  expect(calls).not.toHaveBeenCalled()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('status')).not.toHaveTextContent(/remarcada/)
}

describe('soltar em outro dia remarca na hora (CA-261)', () => {
  it('a consulta sai da lista, a faixa e o foco mudam e a API recebe uma chamada', async () => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    await ready()

    await arrastar(PAULA, SAT)

    await waitFor(() =>
      expect(screen.queryByText(PAULA)).not.toBeInTheDocument(),
    )
    expect(dia(FRI)).toHaveAccessibleName(/nenhuma/i)
    expect(dia(SAT)).toHaveAccessibleName(/1 consulta/)
    expect(dia(FRI)).toHaveAttribute('aria-pressed', 'true')
    expect(menuButton('Rui Teixeira')).toHaveFocus()
    expect(gate.calls).toHaveBeenCalledTimes(1)
    expect(gate.calls).toHaveBeenCalledWith('a6', 'reschedule', NOW, {
      start: new Date('2026-12-19T15:00:00-03:00'),
    })
    expect(screen.getByRole('status')).not.toHaveTextContent(/remarcada/)
  })

  it('o aviso só vem com a resposta, e no sábado ela está às 15:00 aguardando', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    await arrastar(PAULA, SAT)
    expect(gate.calls).toHaveBeenCalledTimes(1)

    await gate.succeed(0)
    await avisoCom(PAULA_SAVED)
    await user.click(dia(SAT))
    const row = await rowOf(PAULA)
    expect(row).toHaveTextContent('15:00')
    expect(row).toHaveTextContent('Aguardando confirmação')
  })
})

describe('enquanto salva (CA-262)', () => {
  it('no dia de destino ela mostra "Salvando…", com o ⋯ desabilitado, e não arrasta', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    await arrastar(PAULA, SAT)
    expect(gate.calls).toHaveBeenCalledTimes(1)
    await user.click(dia(SAT))

    const row = await rowOf(PAULA)
    expect(row).toHaveTextContent('15:00')
    expect(row).toHaveTextContent('Aguardando confirmação')
    expect(row).toHaveTextContent('Salvando…')
    expect(menuButton(PAULA)).toHaveAttribute('aria-disabled', 'true')
    expect(row).not.toHaveClass('cursor-grab')

    const pointer = await comecarArrasto(PAULA)
    expect(fantasma()).not.toBeInTheDocument()
    pointer.mover(sobreODia(FRI))
    pointer.soltar()
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })

  it('a linha provisória de "Nova consulta" não arrasta', async () => {
    const base = makeBaseApi()
    const createAppointment = vi.fn(() => new Promise<Appointment>(() => {}))
    const gate = gatedApi({ ...base, createAppointment })
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    await user.click(screen.getByRole('button', { name: 'Nova consulta' }))
    const form = within(dialog('Nova consulta'))
    await user.type(form.getByLabelText('Paciente'), 'Lia Exemplo')
    await user.selectOptions(form.getByLabelText('Profissional'), 'prof-2')
    await user.selectOptions(form.getByLabelText('Horário'), '17:00')
    await user.click(form.getByRole('button', { name: 'Criar consulta' }))
    expect(await rowOf('Lia Exemplo')).toHaveTextContent('Salvando…')

    const provisional = await comecarArrasto('Lia Exemplo')
    expect(fantasma()).not.toBeInTheDocument()
    provisional.soltar(sobreODia(SAT))

    // Controle: uma consulta salva continua arrastando.
    await comecarArrasto(PAULA)
    expect(fantasma('15:00 · Paula Reis')).toBeInTheDocument()
    expect(gate.calls).not.toHaveBeenCalled()
  })
})

describe('mesmo dia, fora dos dias, ‹ › e Esc não fazem nada (CA-263)', () => {
  it.each([
    ['sobre o dia de origem', sobreODia(FRI)],
    ['sobre a lista', SOBRE_A_LISTA],
    ['fora da janela', { x: -50, y: -50 }],
  ])('soltar %s não muda nada e o foco fica onde estava', async (_n, point) => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    await user.click(screen.getByRole('searchbox'))

    const pointer = await comecarArrasto(PAULA)
    expect(fantasma('15:00 · Paula Reis')).toBeInTheDocument()
    pointer.mover(point)
    pointer.soltar()

    expectNoDragMarks()
    expectNothingSaved(gate.calls)
    expect(await rowOf(PAULA)).toHaveTextContent('15:00')
    expect(dia(FRI)).toHaveAccessibleName(/1 consulta/)
    expect(screen.getByRole('searchbox')).toHaveFocus()
  })

  it('segurar 2 segundos sobre "Próxima semana" não troca de semana', async () => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    await ready()

    const pointer = await comecarArrasto(PAULA)
    expect(fantasma()).toBeInTheDocument()
    vi.useFakeTimers()
    pointer.mover(SOBRE_PROXIMA_SEMANA)
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(title()).toHaveTextContent('sex, 18 dez')
    pointer.soltar()
    vi.useRealTimers()

    expectNoDragMarks()
    expectNothingSaved(gate.calls)
    expect(title()).toHaveTextContent('sex, 18 dez')
  })

  it('Esc com o botão apertado cancela na hora, e soltar depois no sábado não remarca', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    await user.click(screen.getByRole('searchbox'))
    const pointer = await comecarArrasto(PAULA)
    pointer.mover(sobreODia(SAT))
    expect(fantasma()).toBeInTheDocument()

    const notPrevented = fireEvent.keyDown(screen.getByRole('searchbox'), {
      key: 'Escape',
    })

    expect(notPrevented).toBe(false)
    expectNoDragMarks()
    pointer.soltar()
    expectNothingSaved(gate.calls)
    expect(await rowOf(PAULA)).toHaveTextContent('15:00')
    expect(screen.getByRole('searchbox')).toHaveFocus()
  })
})

describe('outros cancelamentos (D-64, item 5)', () => {
  it.each([
    ['pointercancel', (cancel: () => void) => cancel()],
    ['a janela perder o foco', () => fireEvent.blur(window)],
    ['a largura da janela mudar', () => mudarLargura(700)],
  ] as const)('%s cancela sem mensagem', async (_name, interrupt) => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    await ready()
    const pointer = await comecarArrasto(PAULA)
    pointer.mover(sobreODia(SAT))
    expect(fantasma()).toBeInTheDocument()

    interrupt(() => pointer.cancelar())

    expectNoDragMarks()
    pointer.soltar()
    expectNothingSaved(gate.calls)
  })

  it('mudar só a altura da janela não cancela', async () => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    await ready()
    const pointer = await comecarArrasto(PAULA)
    mudarAltura(600)
    expect(fantasma()).toBeInTheDocument()
    pointer.mover(sobreODia(SAT))
    pointer.soltar()
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })
})

describe('clique, movimento curto e o ⋯ não arrastam (CA-264)', () => {
  it('apertar e soltar sem mover não faz nada; depois, arrastar funciona', async () => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    await ready()
    const click = await pegar(PAULA)
    expect(fantasma()).not.toBeInTheDocument()
    click.soltar()
    expectNoDragMarks()
    expectNothingSaved(gate.calls)

    await comecarArrasto(PAULA)
    expect(fantasma()).toBeInTheDocument()
  })

  it('4 px ainda é clique e 5 px já é arraste', async () => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    await ready()
    const pointer = await pegar(PAULA)
    pointer.mover({ x: INICIO.x + 4, y: INICIO.y })
    expect(fantasma()).not.toBeInTheDocument()
    pointer.mover({ x: INICIO.x + 5, y: INICIO.y })
    expect(fantasma()).toBeInTheDocument()
  })

  it('apertar no ⋯ e mover até o sábado não arrasta nem abre o menu', async () => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    await ready()
    const pointer = apertar(menuButton(PAULA))
    pointer.mover(sobreODia(SAT))
    expect(fantasma()).not.toBeInTheDocument()
    pointer.soltar()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expectNothingSaved(gate.calls)

    // Controle: pela linha, arrasta.
    await comecarArrasto(PAULA)
    expect(fantasma()).toBeInTheDocument()
  })

  it('um clique no ⋯ continua abrindo o menu depois de um arraste cancelado', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    const pointer = await comecarArrasto(PAULA)
    expect(fantasma()).toBeInTheDocument()
    pointer.soltar(SOBRE_A_LISTA)
    await user.click(menuButton(PAULA))
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it.each([
    ['direito', 2],
    ['do meio', 1],
  ])('o botão %s não arrasta', async (_name, button) => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    await ready()
    const pointer = await pegar(PAULA, { button })
    pointer.mover(sobreODia(SAT))
    expect(fantasma()).not.toBeInTheDocument()
    pointer.soltar()
    expectNothingSaved(gate.calls)

    await comecarArrasto(PAULA)
    expect(fantasma()).toBeInTheDocument()
  })

  it('um aperto cujo pointerup se perdeu não prende o próximo: arrasta a linha apertada por último', async () => {
    renderScreen(WEDNESDAY, gatedApi().api)
    await ready(MARCIA)
    await pegar(MARCIA)
    await comecarArrasto('José Antônio')
    expect(fantasma()).toHaveTextContent('José Antônio')
    expect(fantasma()).not.toHaveTextContent(MARCIA)
  })
})

describe('só arrasta quem pode ser remarcado (CA-265)', () => {
  it('cursor de pegar só nas linhas com Remarcar habilitado', async () => {
    renderScreen(WEDNESDAY, gatedApi().api)
    await ready(MARCIA)
    for (const patient of [MARCIA, 'José Antônio', 'João Marcelo']) {
      expect(await rowOf(patient)).toHaveClass('cursor-grab')
    }
    for (const patient of ['Marcos Lima', 'Ana Júlia Souza']) {
      expect(await rowOf(patient)).not.toHaveClass('cursor-grab')
    }
  })

  it.each([
    [MARCIA, 'a2', '08:30'],
    ['José Antônio', 'a4', '09:00'],
    ['João Marcelo', 'a1', '14:00'],
  ])(
    '%s é remarcada para o sábado no mesmo horário',
    async (name, id, time) => {
      const gate = gatedApi()
      const { user } = renderScreen(WEDNESDAY, gate.api)
      await ready(name)

      await arrastar(name, SAT)

      expect(gate.calls).toHaveBeenCalledWith(id, 'reschedule', NOW, {
        start: new Date(`2026-12-19T${time}:00-03:00`),
      })
      await gate.succeed(0)
      await user.click(dia(SAT))
      const row = await rowOf(name)
      expect(row).toHaveTextContent(time)
      expect(row).toHaveTextContent('Aguardando confirmação')
    },
  )

  it.each(['Marcos Lima', 'Ana Júlia Souza'])(
    '%s não arrasta',
    async (name) => {
      const gate = gatedApi()
      renderScreen(WEDNESDAY, gate.api)
      await ready(name)
      const pointer = await comecarArrasto(name)
      expect(fantasma()).not.toBeInTheDocument()
      pointer.mover(sobreODia(SAT))
      pointer.soltar()
      expectNothingSaved(gate.calls)

      // Controle: na mesma lista, quem pode arrasta.
      await comecarArrasto(MARCIA)
      expect(fantasma()).toBeInTheDocument()
    },
  )
})

describe('mesmo horário de parede e mesma duração (CA-266)', () => {
  it.each(['UTC', 'Asia/Tokyo'])(
    'com TZ=%s envia 14:00 de São Paulo, avisa e mantém os 60 minutos',
    async (tz) => {
      vi.stubEnv('TZ', tz)
      const gate = gatedApi()
      renderScreen(WEDNESDAY, gate.api)
      await ready('João Marcelo')

      await arrastar('João Marcelo', SAT)

      expect(gate.calls).toHaveBeenCalledWith('a1', 'reschedule', NOW, {
        start: new Date('2026-12-19T14:00:00-03:00'),
      })
      await gate.succeed(0)
      await avisoCom(
        'Consulta de João Marcelo remarcada para sáb, 19 dez, 14:00.',
      )
      const week = await gate.api.listAppointments(MON)
      expect(week.find((a) => a.id === 'a1')?.durationMinutes).toBe(60)
    },
  )
})

describe('recusa antes de mudar a tela (CA-267 a CA-271)', () => {
  it('dia que já passou: nada muda, alerta com "Revisar" fora dele e foco parado', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    await user.click(screen.getByRole('searchbox'))

    await arrastar(PAULA, THU)

    expect(await alertText()).toBe(
      `A consulta de Paula Reis não foi remarcada para qui, 17 dez, 15:00. ${PAST_REASON}`,
    )
    const review = screen.getByRole('button', { name: REVIEW_PAULA })
    expect(review).toHaveTextContent('Revisar')
    expect(screen.getByRole('alert')).not.toContainElement(review)
    expect(await rowOf(PAULA)).toHaveTextContent('15:00')
    expect(dia(FRI)).toHaveAccessibleName(/1 consulta/)
    expect(screen.getByRole('searchbox')).toHaveFocus()
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('"Revisar" abre o modal no dia do alvo, com o erro na data; "Voltar" devolve o foco', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    await arrastar(PAULA, THU)

    await user.click(await screen.findByRole('button', { name: REVIEW_PAULA }))

    dialog('Remarcar consulta')
    expect(dateField().value).toBe(THU)
    expect(timeField().value).toBe('15:00')
    expect(dateField()).toHaveAttribute('aria-invalid', 'true')
    expect(dateField()).toHaveAccessibleDescription(PAST_REASON)
    expect(dateField()).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Voltar' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: REVIEW_PAULA })).toHaveFocus(),
    )
    expect(await alertText()).toMatch(/não foi remarcada para qui, 17 dez/)
  })

  it('hoje, num horário que já começou: erro no campo Horário', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(WEDNESDAY, gate.api)
    await ready('João Marcelo')

    await arrastar('João Marcelo', FRI)

    expect(await alertText()).toBe(
      `A consulta de João Marcelo não foi remarcada para sex, 18 dez, 14:00. ${PAST_REASON}`,
    )
    expect(gate.calls).not.toHaveBeenCalled()
    await user.click(
      screen.getByRole('button', {
        name: 'Revisar remarcação de João Marcelo',
      }),
    )
    expect(dateField().value).toBe(FRI)
    expect(timeField().value).toBe('14:00')
    expect(timeField()).toHaveAccessibleDescription(PAST_REASON)
    expect(timeField()).toHaveFocus()
  })

  it('domingo: recusa e "Revisar" com o erro na data', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    await arrastar(PAULA, SUN)

    const reason = 'A clínica não atende aos domingos. Escolha outro dia.'
    expect(await alertText()).toBe(
      `A consulta de Paula Reis não foi remarcada para dom, 20 dez, 15:00. ${reason}`,
    )
    await user.click(screen.getByRole('button', { name: REVIEW_PAULA }))
    expect(dateField().value).toBe(SUN)
    expect(timeField().value).toBe('15:00')
    expect(dateField()).toHaveAccessibleDescription(reason)
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('feriado: recusa com o nome do feriado', async () => {
    const lia = appointment(
      't1',
      '2026-12-23T10:00',
      'Lia Exemplo',
      'prof-2',
      'awaiting_confirmation',
    )
    const gate = gatedApi(makeBaseApi([...APPOINTMENTS, lia]))
    renderScreen({ ...FRIDAY, week: '2026-12-21', day: '2026-12-23' }, gate.api)
    await rowOf('Lia Exemplo')

    await arrastar('Lia Exemplo', '2026-12-25')

    expect(await alertText()).toBe(
      'A consulta de Lia Exemplo não foi remarcada para sex, 25 dez, 10:00. 25/12 é feriado (Natal). Escolha outro dia.',
    )
    expect(gate.calls).not.toHaveBeenCalled()
  })

  const saturdayBusy = appointment(
    't2',
    '2026-12-19T08:30',
    'Lia Exemplo',
    'prof-1',
    'confirmed',
  )

  it('conflito com o mesmo profissional: recusa e "Revisar" com o erro no Horário', async () => {
    const gate = gatedApi(makeBaseApi([...APPOINTMENTS, saturdayBusy]))
    const { user } = renderScreen(WEDNESDAY, gate.api)
    await ready(MARCIA)

    await arrastar(MARCIA, SAT)

    const reason =
      'Dra. Ana Exemplo já tem uma consulta das 08:30 às 09:00 neste dia. Escolha outro horário.'
    expect(await alertText()).toBe(
      `A consulta de Márcia Conceição não foi remarcada para sáb, 19 dez, 08:30. ${reason}`,
    )
    expect(gate.calls).not.toHaveBeenCalled()
    await user.click(
      screen.getByRole('button', {
        name: 'Revisar remarcação de Márcia Conceição',
      }),
    )
    expect(dateField().value).toBe(SAT)
    expect(timeField().value).toBe('08:30')
    expect(timeField()).toHaveAccessibleDescription(reason)
    expect(timeField()).toHaveFocus()
  })

  it('consulta de outro profissional não conflita', async () => {
    const gate = gatedApi(makeBaseApi([...APPOINTMENTS, saturdayBusy]))
    renderScreen(WEDNESDAY, gate.api)
    await ready('José Antônio')

    await arrastar('José Antônio', SAT)

    expect(gate.calls).toHaveBeenCalledWith('a4', 'reschedule', NOW, {
      start: new Date('2026-12-19T09:00:00-03:00'),
    })
  })

  it('horário fora da lista: recusa e "Revisar" sem horário escolhido', async () => {
    const lia = appointment(
      't3',
      '2026-12-18T16:15',
      'Lia Exemplo',
      'prof-2',
      'awaiting_confirmation',
    )
    const gate = gatedApi(makeBaseApi([...APPOINTMENTS, lia]))
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()

    await arrastar('Lia Exemplo', SAT)

    const reason = 'Horário fora do atendimento da clínica.'
    expect(await alertText()).toBe(
      `A consulta de Lia Exemplo não foi remarcada para sáb, 19 dez, 16:15. ${reason}`,
    )
    expect(gate.calls).not.toHaveBeenCalled()
    await user.click(
      screen.getByRole('button', {
        name: 'Revisar remarcação de Lia Exemplo',
      }),
    )
    expect(dateField().value).toBe(SAT)
    expect(timeField().value).toBe('')
    expect(timeField()).toHaveAccessibleDescription(reason)
    expect(timeField()).toHaveFocus()
  })

  it('a validação usa o relógio de quando solta (D-63, item 3)', async () => {
    let current = NOW
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api, { clock: () => current })
    await ready()
    const pointer = await comecarArrasto(PAULA)
    pointer.mover(sobreODia(SAT))
    expect(within(dia(SAT)).getByText('Soltar aqui')).toBeInTheDocument()

    current = new Date('2026-12-19T15:00:00-03:00')
    pointer.soltar()

    expect(await alertText()).toBe(
      `A consulta de Paula Reis não foi remarcada para sáb, 19 dez, 15:00. ${PAST_REASON}`,
    )
    expect(gate.calls).not.toHaveBeenCalled()
  })
})

describe('falha e recusa da API (CA-272, CA-273)', () => {
  it('falha: volta para a sexta, alerta com "Revisar" e o foco não se move', async () => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    await ready()
    await arrastar(PAULA, SAT)
    expect(gate.calls).toHaveBeenCalledTimes(1)
    await waitFor(() =>
      expect(screen.queryByText(PAULA)).not.toBeInTheDocument(),
    )

    await gate.fail(0)

    expect(await alertText()).toBe(
      'Não foi possível remarcar. A consulta voltou para sex, 18 dez, 15:00.',
    )
    expect(
      screen.getByRole('button', { name: REVIEW_PAULA }),
    ).toBeInTheDocument()
    const row = await rowOf(PAULA)
    expect(row).toHaveTextContent('15:00')
    expect(row).toHaveTextContent('Aguardando confirmação')
    expect(dia(FRI)).toHaveAccessibleName(/1 consulta/)
    expect(dia(SAT)).toHaveAccessibleName(/nenhuma/i)
    expect(menuButton('Rui Teixeira')).toHaveFocus()
  })

  it('"Revisar" depois da falha abre com o alvo, sem erro, e salvar de novo funciona', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    await arrastar(PAULA, SAT)
    expect(gate.calls).toHaveBeenCalledTimes(1)
    await gate.fail(0)

    await user.click(await screen.findByRole('button', { name: REVIEW_PAULA }))
    expect(dateField().value).toBe(SAT)
    expect(timeField().value).toBe('15:00')
    expect(dateField()).not.toHaveAttribute('aria-invalid')
    expect(timeField()).not.toHaveAttribute('aria-invalid')
    expect(save()).toHaveFocus()

    await user.click(save())
    await gate.succeed(1)
    await avisoCom(PAULA_SAVED)
  })

  it('recusa da API com campo: volta, alerta e o motivo no campo do "Revisar"', async () => {
    const reason =
      'Dra. Ana Exemplo já tem uma consulta das 15:00 às 15:30 neste dia. Escolha outro horário.'
    const refusing: AgendaApi = {
      ...makeBaseApi(),
      applyAppointmentAction: () =>
        Promise.reject(new ActionRefusedError(reason, 'time')),
    }
    const gate = gatedApi(refusing)
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    await arrastar(PAULA, SAT)
    expect(gate.calls).toHaveBeenCalledTimes(1)
    await waitFor(() =>
      expect(screen.queryByText(PAULA)).not.toBeInTheDocument(),
    )

    await gate.succeed(0)

    expect(await alertText()).toBe(
      'A consulta de Paula Reis não foi remarcada. Revise a data e o horário.',
    )
    expect(await rowOf(PAULA)).toHaveTextContent('15:00')
    await user.click(screen.getByRole('button', { name: REVIEW_PAULA }))
    expect(dateField().value).toBe(SAT)
    expect(timeField().value).toBe('15:00')
    expect(timeField()).toHaveAccessibleDescription(reason)
    expect(timeField()).toHaveFocus()
  })
})

describe('durante o arraste (CA-274)', () => {
  it('o fantasma "{hora} · {paciente}" segue o ponteiro', async () => {
    renderScreen(FRIDAY, gatedApi().api)
    await ready()
    const pointer = await comecarArrasto(PAULA)

    pointer.mover({ x: 200, y: 300 })
    const ghost = fantasma('15:00 · Paula Reis')!
    expect(ghost).toBeInTheDocument()
    expect(ghost.style.left).toBe('212px')
    expect(ghost.style.top).toBe('292px')
    pointer.mover({ x: 400, y: 500 })
    expect(fantasma('15:00 · Paula Reis')!.style.left).toBe('412px')
    expect(fantasma('15:00 · Paula Reis')!.style.top).toBe('492px')
  })

  it('a linha de origem continua no lugar, com contorno tracejado, e o cursor é de arraste', async () => {
    renderScreen(FRIDAY, gatedApi().api)
    await ready()
    await comecarArrasto(PAULA)

    expect(await rowOf(PAULA)).toHaveClass('outline-dashed')
    expect(await rowOf('Rui Teixeira')).not.toHaveClass('outline-dashed')
    expect(document.documentElement).toHaveAttribute('data-drag', 'ativo')
  })

  it('dias inválidos dizem "Indisponível"; o válido e a origem não', async () => {
    renderScreen(FRIDAY, gatedApi().api)
    await ready()
    await comecarArrasto(PAULA)

    for (const key of [MON, TUE, WED, THU, SUN]) {
      expect(within(dia(key)).getByText('Indisponível')).toHaveAttribute(
        'aria-hidden',
        'true',
      )
    }
    for (const key of [FRI, SAT]) {
      expect(
        within(dia(key)).queryByText('Indisponível'),
      ).not.toBeInTheDocument()
    }
  })

  it('sob o ponteiro, o válido diz "Soltar aqui"', async () => {
    renderScreen(FRIDAY, gatedApi().api)
    await ready()
    const pointer = await comecarArrasto(PAULA)
    expect(screen.queryByText('Soltar aqui')).not.toBeInTheDocument()

    pointer.mover(sobreODia(SAT))

    expect(within(dia(SAT)).getByText('Soltar aqui')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    expect(dia(SAT)).toHaveClass('bg-accent-soft')
    expect(screen.getAllByText('Soltar aqui')).toHaveLength(1)
  })

  it('sobre um inválido, continua "Indisponível" e o cursor é de proibido', async () => {
    renderScreen(FRIDAY, gatedApi().api)
    await ready()
    const pointer = await comecarArrasto(PAULA)

    pointer.mover(sobreODia(SUN))

    expect(within(dia(SUN)).getByText('Indisponível')).toBeInTheDocument()
    expect(screen.queryByText('Soltar aqui')).not.toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('data-drag', 'invalido')
    pointer.mover(sobreODia(SAT))
    expect(document.documentElement).toHaveAttribute('data-drag', 'ativo')
  })

  it('o dia com conflito diz "Indisponível"', async () => {
    const busy = appointment(
      't2',
      '2026-12-19T08:30',
      'Lia Exemplo',
      'prof-1',
      'confirmed',
    )
    renderScreen(WEDNESDAY, gatedApi(makeBaseApi([...APPOINTMENTS, busy])).api)
    await ready(MARCIA)
    await comecarArrasto(MARCIA)
    expect(within(dia(SAT)).getByText('Indisponível')).toBeInTheDocument()
  })

  it('os nomes acessíveis dos dias não mudam', async () => {
    renderScreen(FRIDAY, gatedApi().api)
    await ready()
    const names = [
      [MON, /^Seg,\s*14 de dezembro,\s*nenhuma consulta$/],
      [SAT, /^Sáb,\s*19 de dezembro,\s*nenhuma consulta$/],
      [SUN, /^Dom,\s*20 de dezembro,\s*nenhuma consulta$/],
    ] as const
    const expectSameNames = () => {
      for (const [key, name] of names) {
        expect(dia(key)).toHaveAccessibleName(name)
      }
    }
    expectSameNames()

    const pointer = await comecarArrasto(PAULA)
    pointer.mover(sobreODia(SAT))

    expect(screen.getByText('Soltar aqui')).toBeInTheDocument()
    expectSameNames()
  })

  it.each([
    ['soltar', (p: { soltar(): void }) => p.soltar()],
    [
      'cancelar com Esc',
      () => fireEvent.keyDown(document.body, { key: 'Escape' }),
    ],
  ] as const)('ao %s, fantasma, textos e esmaecido somem', async (_n, end) => {
    renderScreen(FRIDAY, gatedApi().api)
    await ready()
    const pointer = await comecarArrasto(PAULA)
    pointer.mover(SOBRE_A_LISTA)
    expect(fantasma()).toBeInTheDocument()

    end(pointer)

    expectNoDragMarks()
    expect(await rowOf(PAULA)).not.toHaveClass('outline-dashed')
  })
})

describe('atalhos, menu e recarga durante o arraste (CA-275)', () => {
  it.each(['{ArrowRight}', '{ArrowLeft}', 't', '/', '?'])(
    'a tecla %s não faz nada e o arraste segue',
    async (key) => {
      const gate = gatedApi()
      const { user } = renderScreen(WEDNESDAY, gate.api)
      await ready(MARCIA)
      const pointer = await comecarArrasto(MARCIA)
      expect(fantasma()).toBeInTheDocument()

      await user.keyboard(key)

      expect(title()).toHaveTextContent('qua, 16 dez')
      expect(document.body).toHaveFocus()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(fantasma()).toBeInTheDocument()
      pointer.mover(sobreODia(SAT))
      pointer.soltar()
      expect(gate.calls).toHaveBeenCalledTimes(1)
    },
  )

  it('começar a arrastar fecha o menu ⋯ aberto', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await ready()
    await user.click(menuButton('Rui Teixeira'))
    expect(screen.getByRole('menu')).toBeInTheDocument()

    const pointer = await comecarArrasto(PAULA)

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(fantasma()).toBeInTheDocument()
    pointer.mover(sobreODia(SAT))
    pointer.soltar()
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })

  it('se a linha some da lista, o arraste é cancelado sem mensagem', async () => {
    let gone = false
    const base = makeBaseApi()
    const gate = gatedApi({
      ...base,
      listAppointments: async (week) =>
        (await base.listAppointments(week)).filter(
          (a) => !gone || a.id !== 'a6',
        ),
    })
    renderScreen(FRIDAY, gate.api)
    await ready()
    const pointer = await comecarArrasto(PAULA)
    expect(fantasma()).toBeInTheDocument()

    gone = true
    act(() => {
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })

    await waitFor(() =>
      expect(within(card()).queryByText(PAULA)).not.toBeInTheDocument(),
    )
    await waitFor(expectNoDragMarks)
    pointer.mover(sobreODia(SAT))
    pointer.soltar()
    expectNothingSaved(gate.calls)
  })
})

describe('nada novo para teclado e leitor de tela (CA-276)', () => {
  const attributesOf = (row: HTMLElement) =>
    Array.from(row.attributes, (attribute) => attribute.name).sort()

  const tabbable = () =>
    Array.from(
      document.querySelectorAll(
        'a[href], button, input, select, textarea, [tabindex]',
      ),
    )

  const liveRegions = () =>
    Array.from(
      document.querySelectorAll(
        '[aria-live], [role="status"], [role="alert"], [role="log"]',
      ),
    )

  it('as linhas não ganham atributo e a ordem do Tab não muda', async () => {
    renderScreen(FRIDAY, gatedApi().api)
    await ready()
    const before = tabbable()

    await comecarArrasto(PAULA)

    expect(fantasma()).toBeInTheDocument()
    for (const patient of [PAULA, 'Rui Teixeira']) {
      expect(attributesOf(await rowOf(patient))).toEqual(['class'])
    }
    expect(tabbable()).toEqual(before)
  })

  it('começar, passar sobre os dias e cancelar não mexem em região viva', async () => {
    renderScreen(FRIDAY, gatedApi().api)
    await ready()
    const regions = liveRegions()
    const texts = regions.map((region) => region.textContent)
    const same = () => {
      expect(liveRegions()).toEqual(regions)
      expect(regions.map((region) => region.textContent)).toEqual(texts)
    }

    const pointer = await comecarArrasto(PAULA)
    expect(fantasma()).toBeInTheDocument()
    same()
    pointer.mover(sobreODia(SAT))
    same()
    pointer.mover(sobreODia(SUN))
    same()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    same()
  })
})

describe('toque: segurar 400 ms (CA-279, D-64 item 3)', () => {
  /** Encosta o dedo na linha, já com o relógio falso ligado. */
  async function tocar() {
    await ready()
    const row = await rowOf(PAULA)
    vi.useFakeTimers()
    return apertar(within(row).getByText(PAULA), { pointerType: 'touch' })
  }
  const esperar = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms)
    })

  it('o arraste começa aos 400 ms, e não antes', async () => {
    renderScreen(FRIDAY, gatedApi().api)
    await tocar()

    esperar(399)
    expect(fantasma()).not.toBeInTheDocument()
    esperar(1)
    expect(fantasma('15:00 · Paula Reis')).toBeInTheDocument()
  })

  it('mexer 7 px antes dos 400 ms ainda é segurar', async () => {
    renderScreen(FRIDAY, gatedApi().api)
    const dedo = await tocar()

    dedo.mover({ x: INICIO.x + 7, y: INICIO.y })
    esperar(400)

    expect(fantasma()).toBeInTheDocument()
  })

  it('mexer 8 px antes dos 400 ms é rolagem e não arrasta', async () => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    const dedo = await tocar()

    dedo.mover({ x: INICIO.x, y: INICIO.y - 8 })
    esperar(1000)
    expect(fantasma()).not.toBeInTheDocument()
    dedo.soltar(sobreODia(SAT))

    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('segurar, levar ao sábado e soltar remarca', async () => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    const dedo = await tocar()
    esperar(400)

    dedo.mover(sobreODia(SAT))
    dedo.soltar()
    vi.useRealTimers()

    await waitFor(() => expect(gate.calls).toHaveBeenCalledTimes(1))
    expect(gate.calls).toHaveBeenCalledWith('a6', 'reschedule', NOW, {
      start: new Date('2026-12-19T15:00:00-03:00'),
    })
  })

  it('um segundo dedo cancela o arraste', async () => {
    const gate = gatedApi()
    renderScreen(FRIDAY, gate.api)
    const dedo = await tocar()
    esperar(400)
    expect(fantasma()).toBeInTheDocument()

    apertar(document.body, { pointerType: 'touch', pointerId: 2 })
    expect(fantasma()).not.toBeInTheDocument()
    dedo.soltar(sobreODia(SAT))

    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('começar o arraste por toque fecha o menu ⋯ aberto', async () => {
    const { user } = renderScreen(FRIDAY, gatedApi().api)
    await ready()
    await user.click(menuButton('Rui Teixeira'))
    expect(screen.getByRole('menu')).toBeInTheDocument()

    await tocar()
    esperar(400)

    expect(fantasma()).toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})
