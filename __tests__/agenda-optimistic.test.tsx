/**
 * Atualização otimista e volta atrás na tela da agenda (fase 5; história 04,
 * CA-136 a CA-142; D-27, D-28).
 *
 * Contrato assumido:
 * - Confirmar, Cancelar (depois do diálogo), Realizada e Não compareceu mudam a
 *   pílula, a lista e a contagem antes de a API responder; a linha mostra
 *   "Salvando…" e o ⋯ dela fica aria-disabled (continua focável).
 * - O aviso de sucesso (role="status") só aparece depois da resposta.
 * - Falha: só aquela consulta volta ao status anterior; alerta (role="alert")
 *   com o texto exato "Não foi possível {verbo}. A consulta voltou para
 *   {status}." O foco não se move (exceto se o elemento focado sumiu).
 * - Antes de mudar a tela, a tela confere a regra com o relógio do clique
 *   (`clock`, D-08); recusa = alerta com o motivo, sem pílula nova e sem
 *   chamada à API.
 * - A API é a de helpers/agenda-harness.tsx: `gatedApi` segura/derruba a
 *   resposta no lugar de `latencyMs: 1000` / `failureRate: 1`.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import {
  FRIDAY,
  WEDNESDAY,
  alertText,
  avisoCom,
  choose,
  dayButton,
  dialog,
  gatedApi,
  menuButton,
  renderScreen,
  rowOf,
} from './helpers/agenda-harness'

afterEach(cleanup)

async function pill(patient: string) {
  const row = await rowOf(patient)
  return within(row)
}

describe('a mudança aparece na hora (CA-136)', () => {
  it('pílula, "Salvando…" e ⋯ desabilitado antes da resposta; aviso só depois', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await choose(user, 'Paula Reis', 'Confirmar')

    const row = await pill('Paula Reis')
    expect(row.getByText('Confirmada')).toBeInTheDocument()
    expect(row.getByText('Salvando…')).toBeInTheDocument()
    expect(menuButton('Paula Reis')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('status')).not.toHaveTextContent(/confirmada/)

    await gate.succeed(0)
    await avisoCom('Consulta de Paula Reis confirmada.')
    expect(row.queryByText('Salvando…')).not.toBeInTheDocument()
    expect(menuButton('Paula Reis')).not.toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })

  it('cancelar também é imediato e a contagem da faixa cai na hora (CA-121, CA-139)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await choose(user, 'Paula Reis', 'Cancelar')
    await user.click(screen.getByRole('button', { name: 'Cancelar consulta' }))
    expect(dayButton(/^Sexta.*nenhuma/i)).toBeInTheDocument()
    expect(
      (await pill('Paula Reis')).getByText('Cancelada'),
    ).toBeInTheDocument()
  })
})

describe('falha: volta atrás com aviso (CA-137)', () => {
  it('a pílula volta, "Salvando…" some, o ⋯ volta e o alerta tem o texto exato', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await choose(user, 'Paula Reis', 'Confirmar')
    const row = await pill('Paula Reis')
    expect(row.getByText('Confirmada')).toBeInTheDocument()

    await gate.fail(0)
    expect(await alertText()).toBe(
      'Não foi possível confirmar. A consulta voltou para Aguardando.',
    )
    expect(row.getByText('Aguardando confirmação')).toBeInTheDocument()
    expect(row.queryByText('Salvando…')).not.toBeInTheDocument()
    expect(menuButton('Paula Reis')).not.toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(screen.getByRole('status')).not.toHaveTextContent(/confirmada/)
  })

  it('o foco que estava no ⋯ continua nele', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await choose(user, 'Paula Reis', 'Confirmar')
    await waitFor(() => expect(menuButton('Paula Reis')).toHaveFocus())
    await gate.fail(0)
    await alertText()
    expect(menuButton('Paula Reis')).toHaveFocus()
  })

  it('se o foco foi para a busca enquanto salvava, continua na busca', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await choose(user, 'Paula Reis', 'Confirmar')
    await user.click(screen.getByRole('searchbox'))
    await gate.fail(0)
    await alertText()
    expect(screen.getByRole('searchbox')).toHaveFocus()
  })
})

describe('volta atrás com filtro (CA-138)', () => {
  it('sai da lista na hora, foco no título do card, e volta com a falha sem mexer no foco', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(
      { ...FRIDAY, status: 'awaiting_confirmation' },
      gate.api,
    )
    await choose(user, 'Paula Reis', 'Confirmar')
    expect(
      await screen.findByText('Nenhuma consulta com esses filtros'),
    ).toBeInTheDocument()
    const heading = screen.getByRole('heading', {
      level: 2,
      name: /^Consultas · /,
    })
    expect(heading).toHaveFocus()

    await gate.fail(0)
    expect(await alertText()).toBe(
      'Não foi possível confirmar. A consulta voltou para Aguardando.',
    )
    expect(
      (await pill('Paula Reis')).getByText('Aguardando confirmação'),
    ).toBeInTheDocument()
    expect(heading).toHaveFocus()
  })
})

describe('texto da volta atrás em cada ação (CA-139, D-28)', () => {
  it.each([
    [
      'Paula Reis',
      'Cancelar',
      'Não foi possível cancelar. A consulta voltou para Aguardando.',
      'Aguardando confirmação',
      FRIDAY,
    ],
    [
      'Márcia Conceição',
      'Cancelar',
      'Não foi possível cancelar. A consulta voltou para Confirmada.',
      'Confirmada',
      WEDNESDAY,
    ],
    [
      'João Marcelo',
      'Cancelar',
      'Não foi possível cancelar. A consulta voltou para Não compareceu.',
      'Não compareceu',
      WEDNESDAY,
    ],
    [
      'José Antônio',
      'Realizada',
      'Não foi possível marcar como realizada. A consulta voltou para Aguardando.',
      'Aguardando confirmação',
      WEDNESDAY,
    ],
    [
      'Márcia Conceição',
      'Não compareceu',
      'Não foi possível marcar como não compareceu. A consulta voltou para Confirmada.',
      'Confirmada',
      WEDNESDAY,
    ],
  ])(
    '%s com "%s": volta atrás com o texto da D-28',
    async (patient, action, message, previousPill, params) => {
      const gate = gatedApi(undefined, 'fail')
      const { user } = renderScreen(params, gate.api)
      await rowOf(patient)
      const dayName = params === FRIDAY ? /^Sexta/ : /^Quarta/
      const before = dayButton(dayName).getAttribute('aria-label')
      await choose(user, patient, action)
      if (action === 'Cancelar') {
        await user.click(
          within(dialog('Cancelar a consulta?')).getByRole('button', {
            name: 'Cancelar consulta',
          }),
        )
      }
      expect(await alertText()).toBe(message)
      expect((await pill(patient)).getByText(previousPill)).toBeInTheDocument()
      await waitFor(() =>
        expect(dayButton(dayName).getAttribute('aria-label')).toBe(before),
      )
    },
  )

  it('cancelar a Paula: de "1 consulta" a "Nenhuma" na hora, de volta com a falha, sem riscado', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    expect(
      await screen.findByRole('button', { name: /^Sexta.*1 consulta/ }),
    ).toBeInTheDocument()
    await choose(user, 'Paula Reis', 'Cancelar')
    await user.click(screen.getByRole('button', { name: 'Cancelar consulta' }))
    expect(dayButton(/^Sexta.*nenhuma/i)).toBeInTheDocument()
    const row = await pill('Paula Reis')
    expect(row.getByText('Paula Reis')).toHaveClass('line-through')

    await gate.fail(0)
    await alertText()
    expect(dayButton(/^Sexta.*1 consulta/)).toBeInTheDocument()
    expect(row.getByText('Paula Reis')).not.toHaveClass('line-through')
    expect(row.getByText('15:00')).not.toHaveClass('line-through')
  })
})

describe('duas ações na mesma consulta (CA-140)', () => {
  it('⋯ não abre com clique nem com Enter enquanto salva, e o foco fica nele', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await choose(user, 'Paula Reis', 'Confirmar')
    await user.click(menuButton('Paula Reis'))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    menuButton('Paula Reis').focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(menuButton('Paula Reis')).toHaveFocus()
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })

  it('clique duplo em "Confirmar" faz uma única chamada', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await rowOf('Paula Reis')
    await user.click(menuButton('Paula Reis'))
    await user.dblClick(screen.getByRole('menuitem', { name: /^Confirmar/ }))
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })

  it('outra linha continua livre enquanto uma salva', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(WEDNESDAY, gate.api)
    await choose(user, 'José Antônio', 'Realizada')
    await choose(user, 'Márcia Conceição', 'Realizada')
    expect(gate.calls).toHaveBeenCalledTimes(2)
  })
})

describe('a volta atrás desfaz só a consulta que falhou (CA-141)', () => {
  it('Márcia dá certo, José falha: Márcia fica Realizada, José volta', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(WEDNESDAY, gate.api)
    await choose(user, 'Márcia Conceição', 'Realizada')
    await choose(user, 'José Antônio', 'Não compareceu')
    expect(
      (await pill('Márcia Conceição')).getByText('Realizada'),
    ).toBeInTheDocument()
    expect(
      (await pill('José Antônio')).getByText('Não compareceu'),
    ).toBeInTheDocument()

    await gate.succeed(0)
    await gate.fail(1)
    expect(await alertText()).toBe(
      'Não foi possível marcar como não compareceu. A consulta voltou para Aguardando.',
    )
    expect(
      (await pill('Márcia Conceição')).getByText('Realizada'),
    ).toBeInTheDocument()
    expect(
      (await pill('José Antônio')).getByText('Aguardando confirmação'),
    ).toBeInTheDocument()
  })
})

describe('ação recusada pela regra não pisca (CA-142, D-08)', () => {
  it('relógio passa das 15:00 com o menu aberto: alerta, sem pílula nova e sem API', async () => {
    const gate = gatedApi()
    let current = new Date('2026-12-18T14:59:59-03:00')
    const { user } = renderScreen(FRIDAY, gate.api, { clock: () => current })
    await rowOf('Paula Reis')
    await user.click(menuButton('Paula Reis'))
    const confirm = screen.getByRole('menuitem', { name: /^Confirmar/ })
    expect(confirm).not.toHaveAttribute('aria-disabled', 'true')

    current = new Date('2026-12-18T15:00:01-03:00')
    await user.click(confirm)

    expect(await alertText()).toBe('A consulta já começou.')
    expect(
      (await pill('Paula Reis')).getByText('Aguardando confirmação'),
    ).toBeInTheDocument()
    expect((await pill('Paula Reis')).queryByText('Confirmada')).toBeNull()
    expect(gate.calls).not.toHaveBeenCalled()
  })
})
