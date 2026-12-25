/**
 * Menu ⋯ no bloco da grade, ações, foco e remarcar pelo modal (história 07,
 * G-T7; CA-304, CA-310, CA-317 a CA-321; D-70, D-73, D-19, D-21, D-27, D-60).
 *
 * Contrato: o bloco é um `<button aria-haspopup="menu">` com o nome inteiro de
 * `formatBlockName`, e é o próprio elemento com `data-schedule-block`. O menu é
 * o mesmo `ActionMenu`/`useMenuButton` da lista.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import {
  SCHEDULE,
  STORY_APPOINTMENTS,
  appointment,
  avisoCom,
  blockItem,
  dialog,
  gatedApi,
  makeBaseApi,
  renderScreen,
  scheduleBlock,
  scheduleCard,
  type User,
} from './helpers/agenda-harness'
import {
  PAULA,
  blockButton,
  cardTitle,
  column,
  openTimeGrid,
} from './helpers/time-grid'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  window.localStorage.clear()
})

const PAULA_NAME =
  '15:00 · Paula Reis, Aguardando confirmação, Dra. Ana Exemplo, sexta, 18 de dezembro, das 15:00 às 15:30'

const storyApi = () => makeBaseApi(STORY_APPOINTMENTS)

const menu = () => screen.getByRole('menu')
const item = (name: string) =>
  within(menu()).getByRole('menuitem', { name: new RegExp(`^${name}`) })

async function chooseInGrid(user: User, patient: string, action: string) {
  await user.click(blockButton(patient))
  await user.click(item(action))
}

describe('nome acessível do bloco (CA-310)', () => {
  it.each([
    [PAULA, PAULA_NAME],
    [
      'João Marcelo',
      '14:00 · João Marcelo, Não compareceu, Dra. Ana Exemplo, quarta, 16 de dezembro, das 14:00 às 15:00',
    ],
  ])('o bloco de %s é um botão de menu com o nome inteiro', async (p, name) => {
    await openTimeGrid(storyApi())

    const button = blockButton(p)
    expect(button).toHaveAccessibleName(name)
    expect(button).toHaveAttribute('aria-haspopup', 'menu')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toBe(scheduleBlock(p))
  })
})

describe('o bloco abre o menu ⋯ (CA-317)', () => {
  it('clicar abre o menu da consulta, com o foco no primeiro habilitado', async () => {
    const { user } = await openTimeGrid(storyApi())

    await user.click(blockButton(PAULA))

    expect(blockButton(PAULA)).toHaveAttribute('aria-expanded', 'true')
    expect(menu()).toHaveAccessibleName(PAULA_NAME)
    expect(item('Confirmar')).toHaveFocus()
    for (const name of ['Confirmar', 'Remarcar', 'Cancelar']) {
      expect(item(name)).not.toHaveAttribute('aria-disabled')
    }
    for (const name of ['Realizada', 'Não compareceu']) {
      expect(item(name)).toHaveAttribute('aria-disabled', 'true')
    }
  })

  it.each([
    ['Enter', '{Enter}', 'Confirmar'],
    ['Espaço', ' ', 'Confirmar'],
    ['seta para baixo', '{ArrowDown}', 'Confirmar'],
    ['seta para cima', '{ArrowUp}', 'Cancelar'],
  ])('%s abre o menu com o foco em %s', async (_key, keys, focused) => {
    const { user } = await openTimeGrid(storyApi())
    blockButton(PAULA).focus()

    await user.keyboard(keys)

    expect(item(focused)).toHaveFocus()
  })

  it('setas pulam os desabilitados e dão a volta, com Home e End', async () => {
    const { user } = await openTimeGrid(storyApi())
    blockButton(PAULA).focus()
    await user.keyboard('{ArrowUp}')

    await user.keyboard('{ArrowDown}')
    expect(item('Confirmar')).toHaveFocus()
    await user.keyboard('{End}')
    expect(item('Cancelar')).toHaveFocus()
    await user.keyboard('{Home}')
    expect(item('Confirmar')).toHaveFocus()
  })

  it('Esc fecha o menu e devolve o foco ao bloco', async () => {
    const { user } = await openTimeGrid(storyApi())
    blockButton(PAULA).focus()
    await user.keyboard('{Enter}')

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(blockButton(PAULA)).toHaveFocus()
  })

  it('clicar fora fecha o menu e devolve o foco ao bloco', async () => {
    const { user } = await openTimeGrid(storyApi())
    await user.click(blockButton(PAULA))

    await user.click(document.body)

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(blockButton(PAULA)).toHaveFocus()
  })

  it('item desabilitado não dispara ação e o menu continua aberto', async () => {
    const gate = gatedApi(storyApi())
    const { user } = await openTimeGrid(gate.api)

    await chooseInGrid(user, PAULA, 'Realizada')

    expect(menu()).toBeInTheDocument()
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('consulta cancelada abre o menu com as 5 ações desabilitadas e os motivos', async () => {
    const { user } = await openTimeGrid(storyApi())

    await user.click(blockButton('Marcos Lima'))

    const items = within(menu()).getAllByRole('menuitem')
    expect(items).toHaveLength(5)
    for (const each of items) {
      expect(each).toHaveAttribute('aria-disabled', 'true')
      expect(each).toHaveAccessibleDescription(/\S/)
    }
    expect(items[0]).toHaveFocus()
  })

  it.each([
    ['Cancelar', 'Cancelar a consulta?', 'Manter consulta'],
    ['Remarcar', 'Remarcar consulta', 'Voltar'],
  ])(
    'fechar o diálogo de %s sem salvar devolve o foco ao bloco',
    async (action, title, back) => {
      const gate = gatedApi(storyApi())
      const { user } = await openTimeGrid(gate.api)
      await chooseInGrid(user, PAULA, action)

      await user.click(
        within(dialog(title)).getByRole('button', { name: back }),
      )

      expect(blockButton(PAULA)).toHaveFocus()
      expect(gate.calls).not.toHaveBeenCalled()
    },
  )
})

describe('ordem do Tab (CA-318)', () => {
  it('uma parada por bloco, de segunda a domingo, e depois sai da grade', async () => {
    const { user } = await openTimeGrid(storyApi())
    screen.getByRole('searchbox', { name: 'Buscar paciente' }).focus()

    for (const patient of [
      'Márcia Conceição',
      'José Antônio',
      'Marcos Lima',
      'Ana Júlia Souza',
      'João Marcelo',
      PAULA,
      'Rui Teixeira',
    ]) {
      await user.tab()
      expect(blockButton(patient)).toHaveFocus()
    }
    await user.tab()
    expect(scheduleCard()).not.toContainElement(
      document.activeElement as HTMLElement,
    )
  })

  it('com o foco num bloco, → troca de semana e o foco vai para o título', async () => {
    const { user } = await openTimeGrid(storyApi())
    blockButton(PAULA).focus()

    await user.keyboard('{ArrowRight}')

    await waitFor(() =>
      expect(cardTitle()).toHaveTextContent('Horários · 21 dez – 27 dez'),
    )
    expect(cardTitle()).toHaveFocus()
  })
})

describe('ação pelo menu e foco (CA-319)', () => {
  const AWAITING = { ...SCHEDULE, status: 'awaiting_confirmation' as const }

  it('confirmar muda o bloco na hora, com "Salvando…", e o foco volta a ele', async () => {
    const gate = gatedApi(storyApi())
    const { user } = await openTimeGrid(gate.api)

    await chooseInGrid(user, PAULA, 'Confirmar')

    await waitFor(() => expect(blockButton(PAULA)).toHaveFocus())
    expect(blockItem(PAULA)).toHaveTextContent('Salvando…')
    expect(blockButton(PAULA)).toHaveAccessibleName(/, Confirmada, /)

    await gate.succeed(0)
    await avisoCom('Consulta de Paula Reis confirmada.')
    expect(blockItem(PAULA)).toHaveTextContent('Confirmada · Dra. Ana Exemplo')
    expect(blockItem(PAULA)).not.toHaveTextContent('Salvando…')
  })

  it.each([
    ['Confirmar', PAULA, 'José Antônio'],
    ['Não compareceu', 'José Antônio', PAULA],
  ])(
    '%s com o filtro tira o bloco de %s e o foco vai para o de %s',
    async (action, acted, focused) => {
      const gate = gatedApi(storyApi())
      const { user } = await openTimeGrid(gate.api, AWAITING)

      await chooseInGrid(user, acted, action)

      await waitFor(() => expect(blockButton(focused)).toHaveFocus())
      expect(
        within(scheduleCard()).queryByText(acted, { exact: false }),
      ).not.toBeInTheDocument()
    },
  )

  it('sem bloco sobrando, o foco vai para o título da grade', async () => {
    const gate = gatedApi(storyApi())
    const { user } = await openTimeGrid(gate.api, {
      ...AWAITING,
      query: 'paula',
    })

    await chooseInGrid(user, PAULA, 'Confirmar')

    await waitFor(() => expect(cardTitle()).toHaveFocus())
  })
})

describe('bloco salvando (CA-320)', () => {
  async function saving() {
    const gate = gatedApi(storyApi())
    const view = await openTimeGrid(gate.api)
    await chooseInGrid(view.user, PAULA, 'Confirmar')
    await waitFor(() => expect(blockItem(PAULA)).toHaveTextContent('Salvando…'))
    return { ...view, gate }
  }

  it('fica aria-disabled, focável e com ", salvando" no nome', async () => {
    await saving()

    const button = blockButton(PAULA)
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).not.toBeDisabled()
    expect(button).toHaveAccessibleName(/, salvando$/)
  })

  it.each([
    ['clicar', (user: User) => user.click(blockButton(PAULA))],
    ['Enter', (user: User) => user.keyboard('{Enter}')],
  ])('%s não abre o menu nem chama a API de novo', async (_name, act) => {
    const { user, gate } = await saving()
    blockButton(PAULA).focus()

    await act(user)

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })
})

describe('remarcar pelo modal, na grade (CA-321)', () => {
  async function reschedule(date: string, time: string) {
    const gate = gatedApi(storyApi())
    const view = await openTimeGrid(gate.api)
    await chooseInGrid(view.user, PAULA, 'Remarcar')
    const form = within(dialog('Remarcar consulta'))
    fireEvent.change(form.getByLabelText('Nova data'), {
      target: { value: date },
    })
    fireEvent.change(form.getByLabelText('Horário'), {
      target: { value: time },
    })
    await view.user.click(
      form.getByRole('button', { name: 'Salvar nova data' }),
    )
    return { ...view, gate }
  }

  it('o bloco vai na hora para o sábado, salvando, e leva o foco', async () => {
    await reschedule('2026-12-19', '10:00')

    await waitFor(() =>
      expect(
        within(column('sab')).getByRole('button', { name: /Paula Reis/ }),
      ).toHaveFocus(),
    )
    expect(blockItem(PAULA)).toHaveTextContent('Salvando…')
    expect(scheduleBlock(PAULA)).toHaveAttribute('data-top', '4')
    expect(column('sex')).toHaveAccessibleName(/nenhuma consulta/)
    expect(column('sab')).toHaveAccessibleName(/1 consulta/)
  })

  it('o aviso vem com a resposta', async () => {
    const { gate } = await reschedule('2026-12-19', '10:00')

    await gate.succeed(0)

    await avisoCom('Consulta de Paula Reis remarcada para sáb, 19 dez, 10:00.')
    expect(blockItem(PAULA)).toHaveTextContent('Aguardando · Dra. Ana Exemplo')
  })

  it('para outra semana, o bloco sai e o foco vai para o do Rui', async () => {
    await reschedule('2026-12-22', '11:00')

    await waitFor(() => expect(blockButton('Rui Teixeira')).toHaveFocus())
    expect(() => blockItem(PAULA)).toThrow()
  })
})

describe('nova consulta na grade (CA-304, D-73 item 6)', () => {
  async function create(user: User, date: string) {
    const button = screen.getByRole('button', { name: 'Nova consulta' })
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'))
    await user.click(button)
    const form = within(dialog('Nova consulta'))
    await user.type(form.getByLabelText('Paciente'), 'Lia Exemplo')
    fireEvent.change(form.getByLabelText('Profissional'), {
      target: { value: 'prof-2' },
    })
    fireEvent.change(form.getByLabelText('Data'), { target: { value: date } })
    fireEvent.change(form.getByLabelText('Horário'), {
      target: { value: '16:30' },
    })
    await user.click(form.getByRole('button', { name: 'Criar consulta' }))
  }

  it('criada na semana mostrada, o foco vai para o bloco novo', async () => {
    const { user } = await openTimeGrid(storyApi())

    await create(user, '2026-12-19')

    await avisoCom(/Lia Exemplo criada/)
    await waitFor(() => expect(blockButton('Lia Exemplo')).toHaveFocus())
  })

  it('"Ver consulta" leva o foco para o bloco dela', async () => {
    const api = makeBaseApi([
      ...STORY_APPOINTMENTS,
      appointment(
        't1',
        '2026-12-22T09:00',
        'Caio Exemplo',
        'prof-1',
        'confirmed',
      ),
    ])
    const { user } = renderScreen(
      { ...SCHEDULE, week: '2026-12-21', day: '2026-12-21' },
      api,
    )
    await waitFor(() => blockItem('Caio Exemplo'))
    await create(user, '2026-12-19')

    await user.click(
      await screen.findByRole('button', {
        name: 'Ver consulta de Lia Exemplo',
      }),
    )

    await waitFor(() => expect(blockButton('Lia Exemplo')).toHaveFocus())
  })
})
