/**
 * "Desfazer" no aviso de Cancelar (extras, issue #39; história 05, CA-163 a
 * CA-174; D-34 a D-36). Unidades da regra e da API: undo-cancellation.test.ts.
 * Inert, anel de foco e celular (CA-175) ficam no E2E.
 *
 * Contrato assumido:
 * - O aviso de sucesso de `cancel` ganha, fora da região `role="status"` e na
 *   mesma caixa, um `<button>` com texto "Desfazer" e
 *   `aria-label="Desfazer cancelamento de {paciente}"`. Só depois de a API
 *   confirmar; nunca nos avisos de falha do cancelamento nem de outras ações.
 * - Clicar chama `api.undoCancellation(id, now)` (uma vez só), sem diálogo e
 *   sem otimismo: a pílula fica "Cancelada", a linha mostra "Salvando…", o ⋯
 *   fica `aria-disabled`, e o botão vira "Desfazendo…" (nome "Desfazendo
 *   cancelamento de {paciente}") com `aria-disabled`, focável.
 * - Sucesso: aviso "Cancelamento desfeito. A consulta de {paciente} voltou para
 *   {status}." sem botão; foco no ⋯ da consulta (ou título se fora da lista).
 * - Falha: alerta com o texto da D-35 e o MESMO botão "Desfazer" na caixa do
 *   alerta (fora da região `role="alert"`), foco nele. Recusa: alerta com o
 *   `reason`, sem botão, foco pela D-36 item 5.
 * - Chamadas ao `apply` (gatedApi): 0 = cancelar; chamadas de desfazer: gate
 *   próprio (`undoGate`), que repassa à API fake de verdade ao liberar.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { ActionRefusedError, type AgendaApi } from '@/lib/api'
import type { Appointment } from '@/lib/types'
import {
  FRIDAY,
  WEDNESDAY,
  alertText,
  avisoCom,
  card,
  choose,
  dayButton,
  dialog,
  gatedApi,
  makeBaseApi,
  menuButton,
  renderScreen,
  rowOf,
  type User,
} from './helpers/agenda-harness'
import type { AgendaParams } from '@/lib/url-state'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const PAULA = 'Paula Reis'
const MARCIA = 'Márcia Conceição'
const CANCELLED = 'Consulta de Paula Reis cancelada.'
const UNDONE =
  'Cancelamento desfeito. A consulta de Paula Reis voltou para Aguardando.'
const FAILURE =
  'Não foi possível desfazer o cancelamento. A consulta continua Cancelada.'
const REFUSAL = 'Este cancelamento não pode mais ser desfeito.'
const SAVE_ERROR = new Error('Não foi possível salvar a alteração.')

type UndoArgs = [Appointment['id'], Date]
type UndoApi = AgendaApi & {
  undoCancellation(...args: UndoArgs): Promise<Appointment>
}

/** Gate do cancelar (gatedApi) + gate do desfazer, sobre a mesma API fake. */
function undoGate(base: AgendaApi = makeBaseApi()) {
  const apply = gatedApi(base)
  const held: Array<{
    run: () => Promise<Appointment>
    resolve: (a: Appointment) => void
    reject: (e: unknown) => void
  }> = []
  const undoCalls = vi.fn(
    (...args: UndoArgs) =>
      new Promise<Appointment>((resolve, reject) => {
        held.push({
          run: () => (base as UndoApi).undoCancellation(...args),
          resolve,
          reject,
        })
      }),
  )
  const api = { ...apply.api, undoCancellation: undoCalls } as UndoApi
  return {
    api,
    apply,
    undoCalls,
    async succeed(index = 0) {
      const entry = held[index]
      await act(async () => {
        await entry.run().then(entry.resolve, entry.reject)
      })
    },
    async fail(index = 0) {
      await act(async () => held[index].reject(SAVE_ERROR))
    },
    async refuse(index = 0) {
      await act(async () => held[index].reject(new ActionRefusedError(REFUSAL)))
    },
  }
}

const undoButton = (patient = PAULA) =>
  screen.getByRole('button', { name: `Desfazer cancelamento de ${patient}` })
const busyButton = (patient = PAULA) =>
  screen.getByRole('button', { name: `Desfazendo cancelamento de ${patient}` })
const anyUndo = () =>
  screen.queryAllByRole('button', { name: /^Desfaz(er|endo) cancelamento/ })

async function confirmCancel(user: User, patient: string) {
  await choose(user, patient, 'Cancelar')
  await user.click(
    within(dialog('Cancelar a consulta?')).getByRole('button', {
      name: 'Cancelar consulta',
    }),
  )
}

/** Cancela e espera o aviso com o botão. */
async function withUndoNotice(
  params: AgendaParams = FRIDAY,
  patient = PAULA,
  gate = undoGate(),
) {
  const { user } = renderScreen(params, gate.api)
  await confirmCancel(user, patient)
  await gate.apply.succeed(0)
  await avisoCom(`Consulta de ${patient} cancelada.`)
  return {
    gate,
    user,
    button: screen.getByRole('button', {
      name: `Desfazer cancelamento de ${patient}`,
    }),
  }
}

async function pillOf(patient: string) {
  return within(await rowOf(patient))
}

describe('quando o botão aparece (CA-163)', () => {
  it('não existe antes da resposta; depois aparece fora da região de status, na mesma caixa', async () => {
    const gate = undoGate()
    const { user } = renderScreen(FRIDAY, gate.api)
    await confirmCancel(user, PAULA)
    expect((await pillOf(PAULA)).getByText('Cancelada')).toBeInTheDocument()
    expect((await pillOf(PAULA)).getByText('Salvando…')).toBeInTheDocument()
    expect(anyUndo()).toHaveLength(0)

    await gate.apply.succeed(0)
    await avisoCom(CANCELLED)
    const button = undoButton()
    expect(button).toHaveTextContent('Desfazer')
    expect(button).toBeVisible()
    const status = screen.getByRole('status')
    expect(status).not.toContainElement(button)
    expect(status).not.toHaveTextContent('Desfazer')
    expect(status.parentElement).toContainElement(button)
  })

  it('não rouba o foco: continua no ⋯ da consulta', async () => {
    const { button } = await withUndoNotice()
    expect(menuButton(PAULA)).toHaveFocus()
    expect(button).not.toHaveFocus()
  })
})

describe('teclado (CA-164)', () => {
  it('Tab da busca vai ao botão e o próximo Tab segue para o card do dia', async () => {
    const { user, button } = await withUndoNotice()
    await user.click(screen.getByRole('searchbox'))
    await user.tab()
    expect(button).toHaveFocus()
    await user.tab()
    expect(button).not.toHaveFocus()
    expect(card().contains(document.activeElement)).toBe(true)
  })
})

describe('desfazer devolve o status anterior (CA-165, CA-166)', () => {
  it.each([
    ['clique', async (user: User) => user.click(undoButton())],
    [
      'Enter',
      async (user: User) => {
        undoButton().focus()
        await user.keyboard('{Enter}')
      },
    ],
    [
      'Espaço',
      async (user: User) => {
        undoButton().focus()
        await user.keyboard(' ')
      },
    ],
  ])(
    '%s: não é otimista, mostra "Desfazendo…" e uma única chamada',
    async (_n, activate) => {
      const { gate, user } = await withUndoNotice()
      expect(dayButton(/^Sex,.*nenhuma/i)).toBeInTheDocument()
      await activate(user)

      expect(gate.undoCalls).toHaveBeenCalledTimes(1)
      expect(gate.undoCalls).toHaveBeenCalledWith('a6', expect.any(Date))
      const row = await pillOf(PAULA)
      expect(row.getByText('Cancelada')).toBeInTheDocument()
      expect(row.getByText('Salvando…')).toBeInTheDocument()
      expect(menuButton(PAULA)).toHaveAttribute('aria-disabled', 'true')
      const busy = busyButton()
      expect(busy).toHaveTextContent('Desfazendo…')
      expect(busy).toHaveAttribute('aria-disabled', 'true')
      busy.focus()
      expect(busy).toHaveFocus()

      await user.click(busy)
      await user.keyboard('{Enter}')
      expect(gate.undoCalls).toHaveBeenCalledTimes(1)
    },
  )

  it('ao responder: volta Aguardando, conta 1 consulta, aviso sem botão e foco no ⋯', async () => {
    const { gate, user } = await withUndoNotice()
    await user.click(undoButton())
    await gate.succeed(0)
    await avisoCom(UNDONE)
    expect(screen.getByRole('status')).toHaveTextContent(UNDONE)
    expect(anyUndo()).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
    const row = await pillOf(PAULA)
    expect(row.getByText('Aguardando confirmação')).toBeInTheDocument()
    expect(row.queryByText('Salvando…')).not.toBeInTheDocument()
    expect(dayButton(/^Sex,.*1 consulta/)).toBeInTheDocument()
    await waitFor(() => expect(menuButton(PAULA)).toHaveFocus())

    await user.click(menuButton(PAULA))
    const enabled = (name: RegExp) =>
      screen.getByRole('menuitem', { name }).getAttribute('aria-disabled')
    expect(enabled(/^Confirmar/)).not.toBe('true')
    expect(enabled(/^Remarcar/)).not.toBe('true')
    expect(enabled(/^Cancelar/)).not.toBe('true')
    expect(enabled(/^Realizada/)).toBe('true')
    expect(enabled(/^Não compareceu/)).toBe('true')
  })

  it('Márcia Conceição volta para Confirmada e a quarta passa de 3 para 4 consultas', async () => {
    const { gate, user } = await withUndoNotice(WEDNESDAY, MARCIA)
    expect(dayButton(/^Qua,.*3 consultas/)).toBeInTheDocument()
    await user.click(undoButton(MARCIA))
    await gate.succeed(0)
    await avisoCom(
      'Cancelamento desfeito. A consulta de Márcia Conceição voltou para Confirmada.',
    )
    expect((await pillOf(MARCIA)).getByText('Confirmada')).toBeInTheDocument()
    expect(dayButton(/^Qua,.*4 consultas/)).toBeInTheDocument()
  })

  it('João Marcelo volta para Não compareceu', async () => {
    const { gate, user } = await withUndoNotice(WEDNESDAY, 'João Marcelo')
    await user.click(undoButton('João Marcelo'))
    await gate.succeed(0)
    await avisoCom(
      'Cancelamento desfeito. A consulta de João Marcelo voltou para Não compareceu.',
    )
    expect(
      (await pillOf('João Marcelo')).getByText('Não compareceu'),
    ).toBeInTheDocument()
  })
})

describe('o horário passou entre cancelar e desfazer (CA-167)', () => {
  it('volta Aguardando com o mesmo início; Confirmar fica desabilitado com o motivo', async () => {
    let current = new Date('2026-12-18T14:00:00-03:00')
    const gate = undoGate()
    const { user } = renderScreen(FRIDAY, gate.api, { clock: () => current })
    await confirmCancel(user, PAULA)
    await gate.apply.succeed(0)
    await avisoCom(CANCELLED)

    current = new Date('2026-12-18T15:00:00-03:00')
    await user.click(undoButton())
    await gate.succeed(0)
    await avisoCom(UNDONE)
    const row = await pillOf(PAULA)
    expect(row.getByText('Aguardando confirmação')).toBeInTheDocument()
    expect(row.getByText('15:00')).toBeInTheDocument()

    await user.click(menuButton(PAULA))
    const confirm = screen.getByRole('menuitem', { name: /^Confirmar/ })
    expect(confirm).toHaveAttribute('aria-disabled', 'true')
    expect(confirm).toHaveTextContent('A consulta já começou')
    for (const name of [
      /^Remarcar/,
      /^Cancelar/,
      /^Realizada/,
      /^Não compareceu/,
    ]) {
      expect(screen.getByRole('menuitem', { name })).not.toHaveAttribute(
        'aria-disabled',
        'true',
      )
    }
  })
})

describe('quando o botão some (CA-168)', () => {
  it.each([
    ['trocar de dia', async (user: User) => user.click(dayButton(/^Qui,/))],
    [
      'trocar de status',
      async (user: User) =>
        user.selectOptions(screen.getByLabelText('Status'), 'confirmed'),
    ],
    [
      'trocar de profissional',
      async (user: User) =>
        user.selectOptions(screen.getByLabelText('Profissional'), 'prof-2'),
    ],
    [
      'digitar na busca',
      async (user: User) => user.type(screen.getByRole('searchbox'), 'pa'),
    ],
    [
      'mudar de semana',
      async (user: User) =>
        user.click(screen.getByRole('button', { name: 'Próxima semana' })),
    ],
  ])('some ao %s', async (_n, act) => {
    const { user } = await withUndoNotice()
    await act(user)
    await waitFor(() => expect(anyUndo()).toHaveLength(0))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('depois de 30 minutos, com mouse por cima e fora, ou foco dentro e fora: continua', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { user, button } = await withUndoNotice()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30 * 60 * 1000)
    })
    await user.hover(button)
    await user.unhover(button)
    button.focus()
    button.blur()
    expect(undoButton()).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent(CANCELLED)
  })

  it('outra ação que dá certo substitui o aviso, sem Desfazer', async () => {
    const { gate, user } = await withUndoNotice()
    await user.click(dayButton(/^Qua,/))
    // Quarta já passou (NOW é sexta): Confirmar fica desabilitado e
    // Realizada é a ação que dá certo para o José Antônio.
    await choose(user, 'José Antônio', 'Realizada')
    await gate.apply.succeed(1)
    await avisoCom('Consulta de José Antônio marcada como realizada.')
    expect(anyUndo()).toHaveLength(0)
  })

  it('outra ação que falha substitui o aviso, sem Desfazer', async () => {
    const { gate, user } = await withUndoNotice()
    await user.click(dayButton(/^Qua,/))
    await choose(user, 'José Antônio', 'Realizada')
    await gate.apply.fail(1)
    expect(await alertText()).toBe(
      'Não foi possível marcar como realizada. A consulta voltou para Aguardando.',
    )
    expect(anyUndo()).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
  })
})

describe('um Desfazer por vez (CA-169)', () => {
  it('"Manter consulta" no diálogo do José Antônio mantém o botão da Márcia', async () => {
    const { user } = await withUndoNotice(WEDNESDAY, MARCIA)
    await choose(user, 'José Antônio', 'Cancelar')
    const d = dialog('Cancelar a consulta?')
    await user.click(within(d).getByRole('button', { name: 'Manter consulta' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Consulta de Márcia Conceição cancelada.',
    )
    expect(undoButton(MARCIA)).toBeInTheDocument()
  })

  it('cancelar o José Antônio troca o botão; a Márcia continua cancelada; nunca abre diálogo', async () => {
    const { gate, user } = await withUndoNotice(WEDNESDAY, MARCIA)
    await confirmCancel(user, 'José Antônio')
    await gate.apply.succeed(1)
    await avisoCom('Consulta de José Antônio cancelada.')
    expect(anyUndo().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Desfazer cancelamento de José Antônio',
    ])
    expect((await pillOf(MARCIA)).getByText('Cancelada')).toBeInTheDocument()

    await user.click(undoButton('José Antônio'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(gate.undoCalls).toHaveBeenCalledTimes(1)
  })
})

describe('consulta fora da lista pelo filtro (CA-170)', () => {
  it('volta para a lista, foco no ⋯ e o filtro continua', async () => {
    const gate = undoGate()
    const { user } = renderScreen(
      { ...WEDNESDAY, status: 'confirmed' },
      gate.api,
    )
    await confirmCancel(user, MARCIA)
    expect(
      await screen.findByText('Nenhuma consulta com esses filtros'),
    ).toBeVisible()
    expect(screen.getByRole('heading', { name: /^Consultas · / })).toHaveFocus()
    await gate.apply.succeed(0)
    await avisoCom('Consulta de Márcia Conceição cancelada.')

    await user.click(undoButton(MARCIA))
    await gate.succeed(0)
    await avisoCom(/^Cancelamento desfeito/)
    expect((await pillOf(MARCIA)).getByText('Confirmada')).toBeInTheDocument()
    await waitFor(() => expect(menuButton(MARCIA)).toHaveFocus())
    expect(screen.getByLabelText('Status')).toHaveValue('confirmed')
    expect(dayButton(/^Qua,/)).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('falha ao desfazer (CA-171)', () => {
  it('alerta com o botão ao lado, pílula intacta, foco no botão; tentar de novo funciona', async () => {
    const { gate, user } = await withUndoNotice()
    await user.click(undoButton())
    await gate.fail(0)

    expect(await alertText()).toBe(FAILURE)
    expect((await pillOf(PAULA)).getByText('Cancelada')).toBeInTheDocument()
    const alert = screen.getByRole('alert')
    const button = undoButton()
    expect(alert).not.toContainElement(button)
    expect(alert.parentElement).toContainElement(button)
    expect(button).not.toHaveAttribute('aria-disabled')
    expect(button).toHaveTextContent('Desfazer')
    expect(button).toHaveFocus()

    await user.click(button)
    expect(gate.undoCalls).toHaveBeenCalledTimes(2)
    await gate.succeed(1)
    await avisoCom(UNDONE)
    expect(anyUndo()).toHaveLength(0)
    expect(
      (await pillOf(PAULA)).getByText('Aguardando confirmação'),
    ).toBeInTheDocument()
  })
})

describe('foco que já saiu do botão antes da resposta (D-36, item 4)', () => {
  it('sucesso: o foco continua onde o usuário o deixou', async () => {
    const { gate, user } = await withUndoNotice()
    await user.click(undoButton())
    const search = screen.getByRole('searchbox')
    await user.click(search)
    await gate.succeed(0)
    await avisoCom(/^Cancelamento desfeito/)
    expect(search).toHaveFocus()
    expect(menuButton(PAULA)).not.toHaveFocus()
  })

  it('falha: o foco continua onde o usuário o deixou, não volta ao botão', async () => {
    const { gate, user } = await withUndoNotice()
    await user.click(undoButton())
    const search = screen.getByRole('searchbox')
    await user.click(search)
    await gate.fail(0)
    expect(await alertText()).toBe(FAILURE)
    expect(search).toHaveFocus()
    expect(undoButton()).not.toHaveFocus()
  })

  it('recusa: o foco continua onde o usuário o deixou, não vai ao ⋯', async () => {
    const { gate, user } = await withUndoNotice()
    await user.click(undoButton())
    const search = screen.getByRole('searchbox')
    await user.click(search)
    await gate.refuse(0)
    expect(await alertText()).toBe(REFUSAL)
    expect(search).toHaveFocus()
    expect(menuButton(PAULA)).not.toHaveFocus()
  })
})

describe('recusa da API ao desfazer (CA-172)', () => {
  it('com a consulta fora da lista pelo filtro, o foco vai para o título do card', async () => {
    const gate = undoGate()
    const { user } = renderScreen(
      { ...WEDNESDAY, status: 'confirmed' },
      gate.api,
    )
    await confirmCancel(user, MARCIA)
    await gate.apply.succeed(0)
    await avisoCom('Consulta de Márcia Conceição cancelada.')
    await user.click(undoButton(MARCIA))
    await gate.refuse(0)
    expect(await alertText()).toBe(REFUSAL)
    expect(anyUndo()).toHaveLength(0)
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: /^Consultas · / }),
      ).toHaveFocus(),
    )
  })

  it('mostra o motivo, sem botão, pílula intacta e foco no ⋯', async () => {
    const { gate, user } = await withUndoNotice()
    await user.click(undoButton())
    await gate.refuse(0)
    expect(await alertText()).toBe(REFUSAL)
    expect(anyUndo()).toHaveLength(0)
    expect((await pillOf(PAULA)).getByText('Cancelada')).toBeInTheDocument()
    await waitFor(() => expect(menuButton(PAULA)).toHaveFocus())
  })
})

describe('desfazer com ID inexistente na API', () => {
  it('cai no caminho de recusa: motivo, sem botão de tentar de novo', async () => {
    const base = makeBaseApi()
    const api = {
      ...base,
      undoCancellation: (_id: string, now: Date) =>
        (base as UndoApi).undoCancellation('id-que-nao-existe', now),
    } as UndoApi
    const { user } = renderScreen(FRIDAY, api)
    await confirmCancel(user, PAULA)
    await avisoCom(CANCELLED)
    await user.click(undoButton())
    expect(await alertText()).toBe(REFUSAL)
    expect(anyUndo()).toHaveLength(0)
    expect((await pillOf(PAULA)).getByText('Cancelada')).toBeInTheDocument()
  })
})

describe('o cancelamento não se confirmou (CA-173)', () => {
  it('volta atrás: alerta sem botão', async () => {
    const gate = undoGate()
    const { user } = renderScreen(FRIDAY, gate.api)
    await confirmCancel(user, PAULA)
    expect((await pillOf(PAULA)).getByText('Cancelada')).toBeInTheDocument()
    expect(anyUndo()).toHaveLength(0)
    await gate.apply.fail(0)
    expect(await alertText()).toBe(
      'Não foi possível cancelar. A consulta voltou para Aguardando.',
    )
    expect(
      (await pillOf(PAULA)).getByText('Aguardando confirmação'),
    ).toBeInTheDocument()
    expect(anyUndo()).toHaveLength(0)
  })

  it('recusa pela regra: motivo sem botão', async () => {
    const base = makeBaseApi()
    const api = {
      ...base,
      applyAppointmentAction: () =>
        Promise.reject(new ActionRefusedError('A consulta já foi alterada.')),
    }
    const { user } = renderScreen(FRIDAY, api)
    await confirmCancel(user, PAULA)
    expect(await alertText()).toContain('A consulta já foi alterada.')
    expect(anyUndo()).toHaveLength(0)
  })
})

describe('só Cancelar ganha o botão (CA-174)', () => {
  it.each([
    [PAULA, 'Confirmar', FRIDAY, /^Consulta de Paula Reis confirmada/],
    [MARCIA, 'Realizada', WEDNESDAY, /^Consulta de Márcia .* realizada/],
    [
      MARCIA,
      'Não compareceu',
      WEDNESDAY,
      'Consulta de Márcia Conceição marcada como não compareceu.',
    ],
  ])('%s, %s: sem Desfazer', async (patient, action, params, message) => {
    const gate = undoGate()
    const { user } = renderScreen(params, gate.api)
    await choose(user, patient, action)
    await gate.apply.succeed(0)
    await avisoCom(message)
    expect(anyUndo()).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
  })

  it('remarcar o João Marcelo: sem Desfazer', async () => {
    const gate = undoGate()
    const { user } = renderScreen(WEDNESDAY, gate.api)
    await choose(user, 'João Marcelo', 'Remarcar')
    await user.click(screen.getByRole('button', { name: 'Salvar nova data' }))
    await gate.apply.succeed(0)
    await avisoCom(/^Consulta de João Marcelo remarcada para /)
    expect(anyUndo()).toHaveLength(0)
  })
})
