/**
 * Atalho "Remarcar" no aviso de "Não compareceu" (extras, issue #45;
 * história 05, CA-151 a CA-161; D-31 a D-33).
 *
 * Contrato assumido:
 * - O aviso de sucesso de `mark_no_show` ganha, fora da região `role="status"`
 *   e na mesma caixa, um `<button>` com texto visível "Remarcar" e
 *   `aria-label="Remarcar consulta de {paciente}"`. Só aparece depois da API
 *   confirmar; nunca nos avisos de falha nem das outras ações.
 * - O botão não recebe foco sozinho; fica entre a busca e o card do dia.
 * - Clicar (ou Enter/Espaço) abre o mesmo modal "Remarcar consulta" (D-23),
 *   com a consulta do cache pelo id (mesmo se fora do filtro, D-33).
 * - Fechar sem salvar devolve o foco ao botão do aviso (D-32, item 6).
 * - Consulta salvando outra ação: `aria-disabled="true"`, focável, não abre.
 * - Chamadas à API (gatedApi): 0 = não compareceu, 1 = cancelar/remarcar.
 * - CA-160/161 como mudaram na seção 2: o aviso de Cancelar traz só "Desfazer".
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { ActionRefusedError } from '@/lib/api'
import {
  WEDNESDAY,
  FRIDAY,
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

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const MARCIA = 'Márcia Conceição'
const NO_SHOW_MESSAGE =
  'Consulta de Márcia Conceição marcada como não compareceu.'
const NAME = 'Remarcar consulta de Márcia Conceição'

function shortcut(name: string = NAME) {
  return screen.queryByRole('button', { name })
}

function anyShortcut() {
  return screen.queryAllByRole('button', { name: /^Remarcar consulta de / })
}

/** Marca a Márcia como não compareceu e espera a API confirmar. */
async function withNoShowNotice(
  params = WEDNESDAY,
  gate = gatedApi(),
): Promise<{ gate: typeof gate; user: User; button: HTMLElement }> {
  const { user } = renderScreen(params, gate.api)
  await choose(user, MARCIA, 'Não compareceu')
  await gate.succeed(0)
  await avisoCom(NO_SHOW_MESSAGE)
  return { gate, user, button: screen.getByRole('button', { name: NAME }) }
}

describe('quando o botão aparece (CA-151, CA-157, CA-160)', () => {
  it('não existe antes da resposta e aparece junto com o aviso, fora da região de status', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(WEDNESDAY, gate.api)
    await choose(user, MARCIA, 'Não compareceu')
    expect(
      within(await rowOf(MARCIA)).getByText('Salvando…'),
    ).toBeInTheDocument()
    expect(shortcut()).not.toBeInTheDocument()

    await gate.succeed(0)
    await avisoCom(NO_SHOW_MESSAGE)
    const button = screen.getByRole('button', { name: NAME })
    expect(button).toHaveTextContent('Remarcar')
    expect(button).toBeVisible()
    expect(screen.getByRole('status')).not.toContainElement(button)
    expect(screen.getByRole('status')).toHaveTextContent(NO_SHOW_MESSAGE)
    expect(screen.getByRole('status')).not.toHaveTextContent('Remarcar')
  })

  it('não rouba o foco: continua no ⋯ da consulta', async () => {
    const { button } = await withNoShowNotice()
    expect(menuButton(MARCIA)).toHaveFocus()
    expect(button).not.toHaveFocus()
  })

  it('volta atrás: alerta sem botão', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(WEDNESDAY, gate.api)
    await choose(user, MARCIA, 'Não compareceu')
    expect(shortcut()).not.toBeInTheDocument()
    await gate.fail(0)
    expect(await alertText()).toBe(
      'Não foi possível marcar como não compareceu. A consulta voltou para Confirmada.',
    )
    expect(anyShortcut()).toHaveLength(0)
  })

  it('recusa pela regra: alerta com o motivo e sem botão', async () => {
    const base = makeBaseApi()
    const api = {
      ...base,
      applyAppointmentAction: () =>
        Promise.reject(new ActionRefusedError('A consulta já foi alterada.')),
    }
    const { user } = renderScreen(WEDNESDAY, api)
    await choose(user, MARCIA, 'Não compareceu')
    expect(await alertText()).toContain('A consulta já foi alterada.')
    expect(anyShortcut()).toHaveLength(0)
  })

  it.each([
    ['Paula Reis', 'Confirmar', FRIDAY, /^Consulta de Paula Reis confirmada/],
    [MARCIA, 'Realizada', WEDNESDAY, /^Consulta de Márcia .* realizada/],
  ])(
    'outra ação (%s, %s): aviso de sucesso sem botão',
    async (patient, action, params, message) => {
      const gate = gatedApi()
      const { user } = renderScreen(params, gate.api)
      await choose(user, patient, action)
      await gate.succeed(0)
      await avisoCom(message)
      expect(anyShortcut()).toHaveLength(0)
    },
  )

  it('cancelar pelo diálogo: aviso só com "Desfazer", sem "Remarcar" (CA-160, seção 2)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await choose(user, 'Paula Reis', 'Cancelar')
    await user.click(
      within(dialog('Cancelar a consulta?')).getByRole('button', {
        name: 'Cancelar consulta',
      }),
    )
    await gate.succeed(0)
    await avisoCom('Consulta de Paula Reis cancelada.')
    expect(anyShortcut()).toHaveLength(0)
    expect(
      screen.getAllByRole('button', { name: /^Desfazer cancelamento de / }),
    ).toHaveLength(1)
    expect(
      screen.getByRole('button', {
        name: 'Desfazer cancelamento de Paula Reis',
      }),
    ).toBeInTheDocument()
  })
})

describe('remarcar pelo menu (CA-160)', () => {
  it('remarcar o João Marcelo pelo menu: aviso de sucesso sem botão', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(WEDNESDAY, gate.api)
    await choose(user, 'João Marcelo', 'Remarcar')
    await user.click(screen.getByRole('button', { name: 'Salvar nova data' }))
    await gate.succeed(0)
    await avisoCom(/^Consulta de João Marcelo remarcada para /)
    expect(anyShortcut()).toHaveLength(0)
  })
})

describe('teclado e abertura do modal (CA-152, CA-153)', () => {
  it('Tab da busca vai ao botão e o próximo Tab sai para o card do dia', async () => {
    const { user, button } = await withNoShowNotice()
    await user.click(screen.getByRole('searchbox'))
    await user.tab()
    expect(button).toHaveFocus()
    await user.tab()
    expect(button).not.toHaveFocus()
    expect(card().contains(document.activeElement)).toBe(true)
  })

  it('clique abre o modal com a descrição, data sugerida, foco em "Nova data" e sem nova chamada', async () => {
    const { gate, user, button } = await withNoShowNotice()
    await user.click(button)
    const d = dialog('Remarcar consulta')
    expect(d).toHaveAccessibleDescription(
      'Consulta de Márcia Conceição com Dra. Ana Exemplo, marcada para qua, 16 dez, 08:30.',
    )
    expect((screen.getByLabelText('Nova data') as HTMLInputElement).value).toBe(
      '2026-12-23',
    )
    expect((screen.getByLabelText('Horário') as HTMLSelectElement).value).toBe(
      '08:30',
    )
    expect(screen.getByLabelText('Nova data')).toHaveFocus()
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })

  it.each(['{Enter}', ' '])(
    'tecla %j com o foco no botão abre o modal',
    async (key) => {
      const { user, button } = await withNoShowNotice()
      button.focus()
      await user.keyboard(key)
      expect(dialog('Remarcar consulta')).toBeInTheDocument()
    },
  )
})

describe('fechar sem salvar (CA-154)', () => {
  it.each(['Voltar', 'Esc', 'fundo'])(
    '"%s" devolve o foco ao botão, mantém o aviso e reabre com a sugestão',
    async (how) => {
      const { gate, user, button } = await withNoShowNotice()
      await user.click(button)
      const d = dialog('Remarcar consulta')
      if (how === 'Voltar') {
        await user.click(within(d).getByRole('button', { name: 'Voltar' }))
      } else if (how === 'Esc') {
        await user.keyboard('{Escape}')
      } else {
        await user.click(d)
      }
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await waitFor(() =>
        expect(screen.getByRole('button', { name: NAME })).toHaveFocus(),
      )
      expect(screen.getByRole('status')).toHaveTextContent(NO_SHOW_MESSAGE)
      expect(
        within(await rowOf(MARCIA)).getByText('Não compareceu'),
      ).toBeInTheDocument()
      expect(gate.calls).toHaveBeenCalledTimes(1)

      await user.click(screen.getByRole('button', { name: NAME }))
      expect(
        (screen.getByLabelText('Nova data') as HTMLInputElement).value,
      ).toBe('2026-12-23')
    },
  )
})

describe('salvar pelo atalho (CA-155, CA-156)', () => {
  it('move a consulta, volta para Aguardando, atualiza a contagem e leva o foco ao ⋯ da seguinte', async () => {
    const { gate, user, button } = await withNoShowNotice()
    expect(dayButton(/^Qua,.*4 consultas/)).toBeInTheDocument()
    await user.click(button)
    await user.click(screen.getByRole('button', { name: 'Salvar nova data' }))
    expect(gate.calls).toHaveBeenCalledTimes(2)
    expect(gate.calls).toHaveBeenLastCalledWith(
      'a2',
      'reschedule',
      expect.any(Date),
      { start: expect.any(Date) },
    )
    await gate.succeed(1)
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    await avisoCom(
      'Consulta de Márcia Conceição remarcada para qua, 23 dez, 08:30.',
    )
    expect(anyShortcut()).toHaveLength(0)
    expect(screen.queryByText(MARCIA)).not.toBeInTheDocument()
    expect(dayButton(/^Qua,.*3 consultas/)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await waitFor(() => expect(menuButton('José Antônio')).toHaveFocus())

    await user.click(screen.getByRole('button', { name: 'Próxima semana' }))
    await user.click(await screen.findByRole('button', { name: /^Qua, 23/ }))
    expect(
      within(await rowOf(MARCIA)).getByText('Aguardando confirmação'),
    ).toBeInTheDocument()
    expect(within(await rowOf(MARCIA)).getByText('08:30')).toBeInTheDocument()
  })

  it('falha ao salvar: a consulta volta para Não compareceu e o alerta oferece "Revisar" (D-60, item 4)', async () => {
    const { gate, user, button } = await withNoShowNotice()
    await user.click(button)
    await user.click(screen.getByRole('button', { name: 'Salvar nova data' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    await gate.fail(1)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível remarcar. A consulta voltou para qua, 16 dez, 08:30.',
    )
    expect(
      within(await rowOf(MARCIA)).getByText('Não compareceu'),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', {
        name: 'Revisar remarcação de Márcia Conceição',
      }),
    )
    expect(dialog('Remarcar consulta')).toBeInTheDocument()
  })
})

describe('consulta fora da lista pelo filtro (CA-158, D-33)', () => {
  it('o botão abre o modal; fechar volta ao botão; salvar leva o foco ao título do card', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(
      { ...WEDNESDAY, status: 'confirmed' },
      gate.api,
    )
    await choose(user, MARCIA, 'Não compareceu')
    expect(
      await screen.findByText('Nenhuma consulta com esses filtros'),
    ).toBeVisible()
    await gate.succeed(0)
    await avisoCom(NO_SHOW_MESSAGE)

    await user.click(screen.getByRole('button', { name: NAME }))
    expect((screen.getByLabelText('Nova data') as HTMLInputElement).value).toBe(
      '2026-12-23',
    )
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: NAME })).toHaveFocus(),
    )

    await user.click(screen.getByRole('button', { name: NAME }))
    await user.click(screen.getByRole('button', { name: 'Salvar nova data' }))
    await gate.succeed(1)
    await avisoCom(
      'Consulta de Márcia Conceição remarcada para qua, 23 dez, 08:30.',
    )
    expect(screen.getByRole('heading', { name: /^Consultas · / })).toHaveFocus()
    expect(screen.getByLabelText('Status')).toHaveValue('confirmed')
    expect(dayButton(/^Qua,/)).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('quando o botão some (CA-159)', () => {
  it.each([
    ['trocar de dia', async (user: User) => user.click(dayButton(/^Sex,/))],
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
      async (user: User) => user.type(screen.getByRole('searchbox'), 'jo'),
    ],
    [
      'mudar de semana',
      async (user: User) =>
        user.click(screen.getByRole('button', { name: 'Próxima semana' })),
    ],
  ])('some ao %s', async (_nome, act) => {
    const { user } = await withNoShowNotice()
    await act(user)
    await waitFor(() => expect(anyShortcut()).toHaveLength(0))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('outra ação que dá certo substitui o aviso e o botão', async () => {
    const { gate, user } = await withNoShowNotice()
    await choose(user, 'José Antônio', 'Realizada')
    await gate.succeed(1)
    await avisoCom(/^Consulta de José Antônio .* realizada/)
    expect(anyShortcut()).toHaveLength(0)
  })

  it('depois de 30 minutos (relógio falso) o aviso e o botão continuam', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { button } = await withNoShowNotice()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30 * 60 * 1000)
    })
    expect(button).toBeInTheDocument()
    expect(screen.getByRole('button', { name: NAME })).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent(NO_SHOW_MESSAGE)
  })

  it('outra ação que falha substitui o aviso e o botão some', async () => {
    const { gate, user } = await withNoShowNotice()
    await choose(user, 'José Antônio', 'Realizada')
    await gate.fail(1)
    expect(await alertText()).toContain(
      'Não foi possível marcar como realizada',
    )
    expect(anyShortcut()).toHaveLength(0)
  })

  it('novo "Não compareceu" traz só o botão da nova consulta', async () => {
    const { gate, user } = await withNoShowNotice()
    await choose(user, 'José Antônio', 'Não compareceu')
    await gate.succeed(1)
    await avisoCom('Consulta de José Antônio marcada como não compareceu.')
    expect(
      screen.getAllByRole('button', { name: /^Remarcar consulta de / }),
    ).toHaveLength(1)
    expect(shortcut('Remarcar consulta de José Antônio')).toBeInTheDocument()
  })
})

describe('consulta salvando outra ação (CA-161)', () => {
  async function cancelling() {
    const ctx = await withNoShowNotice()
    await choose(ctx.user, MARCIA, 'Cancelar')
    await ctx.user.click(
      within(dialog('Cancelar a consulta?')).getByRole('button', {
        name: 'Cancelar consulta',
      }),
    )
    return ctx
  }

  it('clique: aria-disabled, focável, não abre o modal; ao responder o aviso troca e o botão some', async () => {
    const { gate, user } = await cancelling()
    const button = screen.getByRole('button', { name: NAME })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    await user.click(button)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    button.focus()
    expect(button).toHaveFocus()
    await gate.succeed(1)
    await avisoCom('Consulta de Márcia Conceição cancelada.')
    expect(anyShortcut()).toHaveLength(0)
    // Seção 2 (CA-161): o aviso final traz só o "Desfazer".
    expect(
      screen.getByRole('button', {
        name: 'Desfazer cancelamento de Márcia Conceição',
      }),
    ).toBeInTheDocument()
  })

  it('Enter com o foco no botão também não abre o modal', async () => {
    const { user } = await cancelling()
    screen.getByRole('button', { name: NAME }).focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
