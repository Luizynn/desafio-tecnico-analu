/**
 * Contrato esperado de `@/components/menu/ActionMenu` e `useMenuButton` (issue
 * #17; história 03, CA-84 a CA-103; D-21; docs/design/menu-acoes.md).
 *
 * <ActionMenu appointment getNow onAction pending? />
 *   appointment: Appointment
 *   getNow: () => Date    // lido a cada abertura do menu (D-08, CA-103)
 *   onAction(action: Action): void  // chamado só para item habilitado
 *   pending?: boolean     // true: botão com aria-disabled="true", não abre
 *
 * O componente renderiza o botão ⋯ (nome "Ações da consulta de {paciente} às
 * {HH:mm}", hora de São Paulo) e, quando aberto, o menu em portal (role="menu").
 * Itens: role="menuitem" na ordem de ACTIONS, com o texto de ACTION_LABEL. Item
 * desabilitado: aria-disabled="true" e o motivo (`reason` da regra) escrito
 * dentro do item e ligado por aria-describedby. Escolher um item habilitado
 * chama onAction(action), fecha o menu e devolve o foco ao botão. A ação em si
 * (API, aviso) NÃO é feita aqui.
 *
 * Só um menu aberto por vez na página (CA-87), mesmo entre instâncias.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ActionMenu } from '@/components/menu/ActionMenu'
import { ACTIONS, type Appointment, type Status } from '@/lib/types'

afterEach(() => {
  cleanup()
})

// Sexta 18 dez 2026, 14:00 em São Paulo.
const NOW = new Date('2026-12-18T14:00:00-03:00')

function make(
  id: string,
  patientName: string,
  startInSaoPaulo: string,
  status: Status,
): Appointment {
  return {
    id,
    patientName,
    patientPhone: '(11) 90000-0001',
    professionalId: 'prof-1',
    start: new Date(`${startInSaoPaulo}:00-03:00`).toISOString(),
    durationMinutes: 30,
    status,
  }
}

const PAULA = make(
  'a6',
  'Paula Reis',
  '2026-12-18T15:00',
  'awaiting_confirmation',
)
const JOAO = make('a1', 'João Marcelo', '2026-12-16T14:00', 'no_show')
const MARCOS = make('a3', 'Marcos Lima', '2026-12-16T10:00', 'cancelled')
const JOSE = make(
  'a4',
  'José Antônio',
  '2026-12-16T09:00',
  'awaiting_confirmation',
)
const MARCIA = make('a2', 'Márcia Conceição', '2026-12-16T08:30', 'confirmed')

interface FixtureProps {
  appointments?: readonly Appointment[]
  getNow?: () => Date
  onAction?: (action: string) => void
  pending?: boolean
}

function Fixture({
  appointments = [PAULA],
  getNow = () => NOW,
  onAction = () => {},
  pending,
}: FixtureProps) {
  return (
    <>
      <button type="button">Antes</button>
      {appointments.map((appointment) => (
        <ActionMenu
          key={appointment.id}
          appointment={appointment}
          getNow={getNow}
          onAction={onAction}
          pending={pending}
        />
      ))}
      <button type="button">Depois</button>
      <input aria-label="Buscar" />
    </>
  )
}

function setup(props: FixtureProps = {}) {
  const user = userEvent.setup()
  const onAction = props.onAction ?? vi.fn()
  render(<Fixture {...props} onAction={onAction} />)
  return { user, onAction }
}

function trigger(appointment: Appointment) {
  const hour = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(appointment.start))
  return screen.getByRole('button', {
    name: `Ações da consulta de ${appointment.patientName} às ${hour}`,
  })
}

/** Item pelo nome da ação (o nome acessível pode incluir o motivo). */
function item(label: string) {
  return screen.getByRole('menuitem', { name: new RegExp(`^${label}`) })
}

const LABELS = [
  'Confirmar',
  'Remarcar',
  'Cancelar',
  'Realizada',
  'Não compareceu',
]

describe('botão ⋯ e ARIA', () => {
  it('tem o nome "Ações da consulta de Paula Reis às 15:00"', () => {
    setup()
    expect(
      screen.getByRole('button', {
        name: 'Ações da consulta de Paula Reis às 15:00',
      }),
    ).toBeInTheDocument()
  })

  it('fechado: aria-haspopup="menu", aria-expanded="false" e nenhum menu', () => {
    setup()
    const button = trigger(PAULA)
    expect(button).toHaveAttribute('aria-haspopup', 'menu')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('aberto: aria-expanded e aria-controls apontam para o menu', async () => {
    const { user } = setup()
    const button = trigger(PAULA)
    await user.click(button)
    const menu = screen.getByRole('menu')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(menu.id).not.toBe('')
    expect(button).toHaveAttribute('aria-controls', menu.id)
  })

  it('o menu tem o nome do botão (aria-labelledby)', async () => {
    const { user } = setup()
    await user.click(trigger(PAULA))
    expect(
      screen.getByRole('menu', {
        name: 'Ações da consulta de Paula Reis às 15:00',
      }),
    ).toBeInTheDocument()
  })

  it('tem 5 itens na ordem de ACTIONS e só os desabilitados têm aria-disabled', async () => {
    const { user } = setup()
    await user.click(trigger(PAULA))
    const items = screen.getAllByRole('menuitem')
    expect(items).toHaveLength(ACTIONS.length)
    expect(
      items.map((i) => LABELS.find((l) => i.textContent?.startsWith(l))),
    ).toEqual(LABELS)
    const disabled = items.map(
      (i) => i.getAttribute('aria-disabled') === 'true',
    )
    expect(disabled).toEqual([false, false, false, true, true])
    expect(items[0]).not.toHaveAttribute('aria-disabled', 'true')
  })
})

describe('abrir e fechar com o mouse', () => {
  it('clique abre e foca o primeiro item habilitado', async () => {
    const { user } = setup()
    await user.click(trigger(PAULA))
    expect(item('Confirmar')).toHaveFocus()
  })

  it('segundo clique no botão fecha e deixa o foco nele', async () => {
    const { user } = setup()
    const button = trigger(PAULA)
    await user.click(button)
    await user.click(button)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveFocus()
  })

  it('abrir outro ⋯ fecha o primeiro: um só menu na página', async () => {
    const { user } = setup({ appointments: [MARCIA, JOSE] })
    await user.click(trigger(MARCIA))
    await user.click(trigger(JOSE))
    expect(screen.getAllByRole('menu')).toHaveLength(1)
    expect(trigger(MARCIA)).toHaveAttribute('aria-expanded', 'false')
    expect(trigger(JOSE)).toHaveAttribute('aria-expanded', 'true')
  })

  it('clique em área sem foco fecha e devolve o foco ao ⋯', async () => {
    const { user } = setup()
    await user.click(trigger(PAULA))
    await user.click(document.body)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await waitFor(() => expect(trigger(PAULA)).toHaveFocus())
  })

  it('clique num controle fecha e deixa o foco nele', async () => {
    const { user } = setup()
    await user.click(trigger(PAULA))
    await user.click(screen.getByRole('textbox', { name: 'Buscar' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Buscar' })).toHaveFocus()
  })
})

describe('abrir com o teclado (D-21)', () => {
  async function focusTrigger(
    user: ReturnType<typeof userEvent.setup>,
    appointment: Appointment,
  ) {
    trigger(appointment).focus()
    expect(trigger(appointment)).toHaveFocus()
    return user
  }

  it.each([
    ['Enter', '{Enter}'],
    ['Espaço', ' '],
    ['seta para baixo', '{ArrowDown}'],
  ])('%s abre e foca "Confirmar"', async (_name, keys) => {
    const { user } = setup()
    await focusTrigger(user, PAULA)
    await user.keyboard(keys)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(item('Confirmar')).toHaveFocus()
  })

  it('Enter com Confirmar desabilitado foca "Remarcar"', async () => {
    const { user } = setup({ appointments: [JOAO] })
    await focusTrigger(user, JOAO)
    await user.keyboard('{Enter}')
    expect(item('Remarcar')).toHaveFocus()
  })

  it('seta para cima abre e foca o último habilitado ("Cancelar")', async () => {
    const { user } = setup()
    await focusTrigger(user, PAULA)
    await user.keyboard('{ArrowUp}')
    expect(item('Cancelar')).toHaveFocus()
  })
})

describe('navegação dentro do menu', () => {
  async function openOn(appointment: Appointment) {
    const ctx = setup({ appointments: [appointment] })
    trigger(appointment).focus()
    await ctx.user.keyboard('{Enter}')
    return ctx
  }

  it('seta para baixo pula desabilitados e dá a volta', async () => {
    const { user } = await openOn(PAULA)
    await user.keyboard('{ArrowDown}')
    expect(item('Remarcar')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(item('Cancelar')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(item('Confirmar')).toHaveFocus()
  })

  it('seta para cima no primeiro vai para o último habilitado', async () => {
    const { user } = await openOn(PAULA)
    await user.keyboard('{ArrowUp}')
    expect(item('Cancelar')).toHaveFocus()
  })

  it('seta para cima no primeiro habilitado pula os desabilitados do começo', async () => {
    const { user } = await openOn(JOAO)
    expect(item('Remarcar')).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(item('Cancelar')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(item('Remarcar')).toHaveFocus()
  })

  it('End vai para o último habilitado e Home para o primeiro', async () => {
    const { user } = await openOn(PAULA)
    await user.keyboard('{ArrowDown}')
    expect(item('Remarcar')).toHaveFocus()
    await user.keyboard('{End}')
    expect(item('Cancelar')).toHaveFocus()
    await user.keyboard('{Home}')
    expect(item('Confirmar')).toHaveFocus()
  })

  it('Home e End no menu do João vão para Remarcar e Cancelar', async () => {
    const { user } = await openOn(JOAO)
    await user.keyboard('{End}')
    expect(item('Cancelar')).toHaveFocus()
    await user.keyboard('{Home}')
    expect(item('Remarcar')).toHaveFocus()
  })

  it('itens desabilitados nunca recebem foco ao percorrer', async () => {
    const { user } = await openOn(PAULA)
    for (let i = 0; i < 6; i += 1) {
      await user.keyboard('{ArrowDown}')
      expect(document.activeElement).not.toHaveAttribute(
        'aria-disabled',
        'true',
      )
    }
  })
})

describe('menu com todos os itens desabilitados (D-21, item 2)', () => {
  async function openMarcos() {
    const ctx = setup({ appointments: [MARCOS] })
    trigger(MARCOS).focus()
    await ctx.user.keyboard('{Enter}')
    return ctx
  }

  it('abre e foca o primeiro item', async () => {
    await openMarcos()
    expect(screen.getAllByRole('menuitem')).toHaveLength(5)
    expect(item('Confirmar')).toHaveFocus()
    for (const i of screen.getAllByRole('menuitem')) {
      expect(i).toHaveAttribute('aria-disabled', 'true')
    }
  })

  it('setas, Home e End percorrem os 5 itens', async () => {
    const { user } = await openMarcos()
    const seen: string[] = []
    for (let i = 0; i < 5; i += 1) {
      seen.push(document.activeElement?.textContent ?? '')
      await user.keyboard('{ArrowDown}')
    }
    expect(seen.map((t) => LABELS.find((l) => t.startsWith(l)))).toEqual(LABELS)
    expect(item('Confirmar')).toHaveFocus()
    await user.keyboard('{End}')
    expect(item('Não compareceu')).toHaveFocus()
    await user.keyboard('{Home}')
    expect(item('Confirmar')).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(item('Não compareceu')).toHaveFocus()
  })

  it('Enter e Espaço não fazem nada e o menu continua aberto', async () => {
    const { user, onAction } = await openMarcos()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')
    expect(onAction).not.toHaveBeenCalled()
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })
})

describe('fechar com o teclado', () => {
  async function open() {
    const ctx = setup({ appointments: [PAULA] })
    trigger(PAULA).focus()
    await ctx.user.keyboard('{Enter}{ArrowDown}')
    return ctx
  }

  it('Esc fecha e devolve o foco ao ⋯', async () => {
    const { user } = await open()
    expect(item('Remarcar')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger(PAULA)).toHaveAttribute('aria-expanded', 'false')
    expect(trigger(PAULA)).toHaveFocus()
  })

  it('Tab fecha e o foco vai para o próximo elemento depois do ⋯', async () => {
    const { user } = await open()
    await user.tab()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Depois' })).toHaveFocus()
  })

  it('Shift+Tab fecha e o foco vai para o elemento anterior ao ⋯', async () => {
    const { user } = await open()
    await user.tab({ shift: true })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Antes' })).toHaveFocus()
  })
})

describe('itens desabilitados e motivo (CA-98 a CA-100)', () => {
  it.each([
    [PAULA, 'Realizada', 'A consulta ainda não começou'],
    [PAULA, 'Não compareceu', 'A consulta ainda não começou'],
    [JOSE, 'Confirmar', 'A consulta já começou'],
    [MARCIA, 'Confirmar', 'A consulta já está confirmada'],
    [JOAO, 'Realizada', 'A falta já foi registrada'],
    [MARCOS, 'Cancelar', 'Consultas canceladas não podem ser alteradas'],
    [MARCOS, 'Não compareceu', 'Consultas canceladas não podem ser alteradas'],
  ])(
    'menu de %#: "%s" mostra "%s" ligado por aria-describedby',
    async (appointment, label, reason) => {
      const { user } = setup({ appointments: [appointment] })
      await user.click(trigger(appointment))
      const target = item(label)
      expect(target).toHaveAttribute('aria-disabled', 'true')
      expect(target).toHaveTextContent(reason)
      expect(target).toHaveAccessibleDescription(reason)
      const describedBy = target.getAttribute('aria-describedby')
      expect(describedBy).toBeTruthy()
      expect(document.getElementById(describedBy ?? '')).toHaveTextContent(
        reason,
      )
    },
  )

  it('itens habilitados não têm motivo nem aria-describedby', async () => {
    const { user } = setup()
    await user.click(trigger(PAULA))
    expect(item('Confirmar')).not.toHaveAttribute('aria-describedby')
  })

  it('clicar num item desabilitado não chama onAction e não fecha o menu', async () => {
    const { user, onAction } = setup()
    await user.click(trigger(PAULA))
    await user.click(item('Realizada'))
    expect(onAction).not.toHaveBeenCalled()
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('o menu usa o "agora" de quando abre (CA-103)', async () => {
    let clock = NOW
    const { user } = setup({ getNow: () => clock })
    const button = trigger(PAULA)
    await user.click(button)
    expect(item('Confirmar')).not.toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Escape}')

    clock = new Date('2026-12-18T15:00:00-03:00')
    await user.click(button)
    expect(item('Confirmar')).toHaveAttribute('aria-disabled', 'true')
    expect(item('Confirmar')).toHaveTextContent('A consulta já começou')
    expect(item('Realizada')).not.toHaveAttribute('aria-disabled', 'true')
    expect(item('Não compareceu')).not.toHaveAttribute('aria-disabled', 'true')
  })
})

describe('escolher um item habilitado', () => {
  it('Enter chama onAction uma vez, fecha e devolve o foco ao ⋯', async () => {
    const { user, onAction } = setup()
    trigger(PAULA).focus()
    await user.keyboard('{Enter}{ArrowDown}{Enter}')
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onAction).toHaveBeenCalledWith('reschedule')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger(PAULA)).toHaveFocus()
  })

  it('Espaço no item também escolhe', async () => {
    const { user, onAction } = setup()
    trigger(PAULA).focus()
    await user.keyboard('{Enter} ')
    expect(onAction).toHaveBeenCalledWith('confirm')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('clique no item escolhe e fecha', async () => {
    const { user, onAction } = setup()
    await user.click(trigger(PAULA))
    await user.click(item('Cancelar'))
    expect(onAction).toHaveBeenCalledWith('cancel')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger(PAULA)).toHaveFocus()
  })
})

describe('pending (salvando)', () => {
  it('o botão fica com aria-disabled="true" e não abre com clique', async () => {
    const { user } = setup({ pending: true })
    const button = trigger(PAULA)
    expect(button).toHaveAttribute('aria-disabled', 'true')
    await user.click(button)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('não abre com Enter nem seta para baixo', async () => {
    const { user } = setup({ pending: true })
    trigger(PAULA).focus()
    await user.keyboard('{Enter}{ArrowDown}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('sem pending o botão não tem aria-disabled', () => {
    setup()
    expect(trigger(PAULA)).not.toHaveAttribute('aria-disabled', 'true')
  })
})
