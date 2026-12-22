/**
 * Diálogo de cancelar e modal de remarcar na tela da agenda (fase 5;
 * história 04, CA-117 a CA-135; D-22 a D-26).
 *
 * Contrato assumido:
 * - Escolher "Cancelar" no menu fecha o menu e monta `CancelDialog`; escolher
 *   "Remarcar" monta `RescheduleDialog` (props em `dialogs.test.tsx`). Nenhuma
 *   chamada à API até confirmar.
 * - Cancelar: "Cancelar consulta" chama
 *   `api.applyAppointmentAction(id, 'cancel', now: Date)`; o fluxo é otimista.
 * - Remarcar: salvar chama
 *   `api.applyAppointmentAction(id, 'reschedule', now: Date, { start: Date })`
 *   (4º argumento), sem atualização otimista. Depois do sucesso o modal fecha,
 *   a tela não navega e o foco segue a D-19.
 * - Fechar qualquer um dos dois devolve o foco ao ⋯ da consulta.
 * - Foco preso e "resto da página inerte" (CA-118) são do E2E: o jsdom não
 *   emula `inert` (ver helpers/dialog-stub.ts).
 *
 * Os dados e a API vêm de helpers/agenda-harness.tsx (`gatedApi` segura a
 * resposta, no lugar de `latencyMs: 1000`).
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import {
  APPOINTMENTS,
  FRIDAY,
  WEDNESDAY,
  appointment,
  avisoCom,
  choose,
  dayButton,
  dialog,
  gatedApi,
  makeBaseApi,
  menuButton,
  renderScreen,
  rowOf,
  alertText,
} from './helpers/agenda-harness'

afterEach(cleanup)

const CANCEL_DESCRIPTION =
  'Consulta de Paula Reis com Dra. Ana Exemplo, sex, 18 dez, 15:00. Depois de cancelada, a consulta não pode mais ser alterada.'

async function openCancel(user: ReturnType<typeof renderScreen>['user']) {
  await choose(user, 'Paula Reis', 'Cancelar')
  return dialog('Cancelar a consulta?')
}

describe('cancelar com confirmação (S)', () => {
  it('abre o diálogo, fecha o menu e não muda nada (CA-117)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    const d = await openCancel(user)
    expect(d).toHaveAttribute('aria-modal', 'true')
    expect(d).toHaveAccessibleDescription(CANCEL_DESCRIPTION)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(
      within(d).getByRole('button', { name: 'Manter consulta' }),
    ).toHaveFocus()
    expect(
      within(d).getByRole('button', { name: 'Cancelar consulta' }),
    ).toBeVisible()
    expect(
      within(await rowOf('Paula Reis')).getByText('Aguardando confirmação'),
    ).toBeInTheDocument()
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('Esc fecha sem cancelar, devolve o foco ao ⋯ e não avisa (CA-119)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await openCancel(user)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(menuButton('Paula Reis')).toHaveFocus())
    expect(
      within(await rowOf('Paula Reis')).getByText('Aguardando confirmação'),
    ).toBeInTheDocument()
    expect(dayButton(/^Sex,.*1 consulta/)).toBeInTheDocument()
    expect(gate.calls).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('"Manter consulta" faz o mesmo (CA-120)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    const d = await openCancel(user)
    await user.click(within(d).getByRole('button', { name: 'Manter consulta' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(menuButton('Paula Reis')).toHaveFocus())
    expect(gate.calls).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('clique no fundo faz o mesmo (CA-120)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    const d = await openCancel(user)
    await user.click(d)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(menuButton('Paula Reis')).toHaveFocus())
    expect(
      within(await rowOf('Paula Reis')).getByText('Aguardando confirmação'),
    ).toBeInTheDocument()
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('"Cancelar consulta": muda na hora, foco no ⋯, uma chamada, aviso só depois (CA-121)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    const d = await openCancel(user)
    await user.click(
      within(d).getByRole('button', { name: 'Cancelar consulta' }),
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const row = await rowOf('Paula Reis')
    expect(within(row).getByText('Cancelada')).toBeInTheDocument()
    expect(within(row).getByText('Paula Reis')).toHaveClass('line-through')
    expect(within(row).getByText('15:00')).toHaveClass('line-through')
    expect(dayButton(/^Sex,.*nenhuma/i)).toBeInTheDocument()
    expect(menuButton('Paula Reis')).toHaveFocus()
    expect(gate.calls).toHaveBeenCalledTimes(1)
    expect(gate.calls).toHaveBeenCalledWith('a6', 'cancel', expect.any(Date))
    expect(screen.getByRole('status')).not.toHaveTextContent(/cancelada/)

    await gate.succeed(0)
    await avisoCom('Consulta de Paula Reis cancelada.')
    await user.click(menuButton('Paula Reis'))
    for (const item of screen.getAllByRole('menuitem')) {
      expect(item).toHaveAttribute('aria-disabled', 'true')
    }
  })

  it('Enter no foco de "Cancelar consulta" também cancela (CA-121)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    const d = await openCancel(user)
    within(d).getByRole('button', { name: 'Cancelar consulta' }).focus()
    await user.keyboard('{Enter}')
    expect(gate.calls).toHaveBeenCalledTimes(1)
  })

  it('Enter com o foco inicial NÃO cancela (D-22)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await openCancel(user)
    await user.keyboard('{Enter}')
    expect(gate.calls).not.toHaveBeenCalled()
  })
})

describe('modal de remarcar (T)', () => {
  const date = () => screen.getByLabelText('Nova data') as HTMLInputElement
  const time = () => screen.getByLabelText('Horário') as HTMLSelectElement
  const save = () => screen.getByRole('button', { name: 'Salvar nova data' })
  const pick = (d: string, t: string) => {
    fireEvent.change(date(), { target: { value: d } })
    fireEvent.change(time(), { target: { value: t } })
  }
  async function openReschedule(
    user: ReturnType<typeof renderScreen>['user'],
    patient = 'Paula Reis',
  ) {
    await choose(user, patient, 'Remarcar')
    return dialog('Remarcar consulta')
  }

  it('abre com a data sugerida, foco em "Nova data" e sem chamar a API (CA-122)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    const d = await openReschedule(user)
    expect(d).toHaveAttribute('aria-modal', 'true')
    expect(d).toHaveAccessibleDescription(
      'Consulta de Paula Reis com Dra. Ana Exemplo, marcada para sex, 18 dez, 15:00.',
    )
    expect(date().value).toBe('2026-12-26')
    expect(time().value).toBe('15:00')
    expect(date()).toHaveFocus()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it.each(['Voltar', 'Esc', 'fundo'])(
    '"%s" fecha sem salvar, foco no ⋯, e a próxima abertura recomeça da sugestão (CA-124)',
    async (how) => {
      const gate = gatedApi()
      const { user } = renderScreen(FRIDAY, gate.api)
      const d = await openReschedule(user)
      fireEvent.change(date(), { target: { value: '2026-12-22' } })
      if (how === 'Voltar') {
        await user.click(within(d).getByRole('button', { name: 'Voltar' }))
      } else if (how === 'Esc') {
        await user.keyboard('{Escape}')
      } else {
        await user.click(d)
      }
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await waitFor(() => expect(menuButton('Paula Reis')).toHaveFocus())
      expect(
        within(await rowOf('Paula Reis')).getByText('Aguardando confirmação'),
      ).toBeInTheDocument()
      expect(gate.calls).not.toHaveBeenCalled()

      await openReschedule(user)
      expect(date().value).toBe('2026-12-26')
    },
  )

  it('salvar: o modal fecha e a consulta muda na hora, com "Salvando…" até a resposta (D-60, itens 2 e 3)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await rowOf('Paula Reis')
    await openReschedule(user)
    pick('2026-12-22', '11:00')
    await user.click(save())

    // Na hora: o modal fechou, a consulta saiu da sexta e o foco seguiu a D-19.
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    await waitFor(() =>
      expect(screen.queryByText('Paula Reis')).not.toBeInTheDocument(),
    )
    expect(dayButton(/^Sex,.*nenhuma/i)).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(menuButton('Rui Teixeira')).toHaveFocus())
    expect(gate.calls).toHaveBeenCalledTimes(1)
    expect(gate.calls).toHaveBeenCalledWith(
      'a6',
      'reschedule',
      expect.any(Date),
      {
        start: expect.any(Date),
      },
    )
    // O aviso de sucesso só vem com a resposta.
    expect(screen.getByRole('status')).not.toHaveTextContent('remarcada')

    await gate.succeed(0)
    await avisoCom('Consulta de Paula Reis remarcada para ter, 22 dez, 11:00.')

    await user.click(screen.getByRole('button', { name: 'Próxima semana' }))
    await user.click(await screen.findByRole('button', { name: /^Ter, 22/ }))
    const row = await rowOf('Paula Reis')
    expect(row).toHaveTextContent('11:00')
    expect(within(row).getByText('Aguardando confirmação')).toBeInTheDocument()
    expect(dayButton(/^Ter, 22.*3 consultas/)).toBeInTheDocument()
  })

  it('outro horário do mesmo dia: a linha muda na hora e mostra "Salvando…" (D-60, item 2)', async () => {
    const gate = gatedApi(makeBaseApi())
    const { user } = renderScreen(FRIDAY, gate.api)
    await openReschedule(user)
    pick('2026-12-18', '17:00')
    await user.click(save())
    const row = await rowOf('Paula Reis')
    await waitFor(() => expect(row).toHaveTextContent('17:00'))
    expect(row).toHaveTextContent('Salvando…')
    expect(menuButton('Paula Reis')).toHaveAttribute('aria-disabled', 'true')
    await gate.succeed(0)
    await avisoCom('Consulta de Paula Reis remarcada para sex, 18 dez, 17:00.')
    expect(await rowOf('Paula Reis')).not.toHaveTextContent('Salvando…')
  })

  it('outro horário do mesmo dia: continua na lista, depois do Rui, com foco no ⋯ (CA-126)', async () => {
    const gate = gatedApi(makeBaseApi())
    const { user } = renderScreen(FRIDAY, gate.api)
    await openReschedule(user)
    pick('2026-12-18', '17:00')
    await user.click(save())
    await gate.succeed(0)
    await avisoCom('Consulta de Paula Reis remarcada para sex, 18 dez, 17:00.')
    const names = within(await screen.findByRole('list'))
      .getAllByRole('listitem')
      .map((li) => li.textContent ?? '')
    expect(names[0]).toContain('Rui Teixeira')
    expect(names[1]).toContain('Paula Reis')
    expect(names[1]).toContain('17:00')
    expect(dayButton(/^Sex,.*1 consulta/)).toBeInTheDocument()
    await waitFor(() => expect(menuButton('Paula Reis')).toHaveFocus())
  })

  it('o João remarca de quarta para 23 dez 14:00 pelo modal (CA-112)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(WEDNESDAY, gate.api)
    await rowOf('João Marcelo')
    expect(dayButton(/^Qua,.*4 consultas/)).toBeInTheDocument()
    await openReschedule(user, 'João Marcelo')
    expect(date().value).toBe('2026-12-23')
    expect(time().value).toBe('14:00')
    await user.click(save())
    await gate.succeed(0)
    await avisoCom(
      'Consulta de João Marcelo remarcada para qua, 23 dez, 14:00.',
    )
    expect(dayButton(/^Qua,.*3 consultas/)).toBeInTheDocument()
  })

  it('passado: mensagem no campo, sem chamar a API (CA-127)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await openReschedule(user)
    pick('2026-12-17', '11:00')
    await user.click(save())
    expect(date()).toHaveAttribute('aria-invalid', 'true')
    expect(date()).toHaveAccessibleDescription(
      'Escolha uma data e um horário no futuro.',
    )
    expect(date()).toHaveFocus()
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('domingo e feriado (CA-128)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await openReschedule(user)
    pick('2026-12-27', '11:00')
    await user.click(save())
    expect(
      screen.getByText('A clínica não atende aos domingos. Escolha outro dia.'),
    ).toBeInTheDocument()
    pick('2027-01-01', '11:00')
    await user.click(save())
    expect(
      screen.getByText(
        '01/01 é feriado (Confraternização Universal). Escolha outro dia.',
      ),
    ).toBeInTheDocument()
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('mesma data e mesmo horário (CA-129)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await openReschedule(user)
    pick('2026-12-18', '15:00')
    await user.click(save())
    expect(
      screen.getByText('Escolha uma data ou um horário diferente do atual.'),
    ).toBeInTheDocument()
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it('conflito numa semana fora do cache: a consulta volta e o alerta oferece "Revisar" com o erro no campo (D-60, itens 5 e 6)', async () => {
    // A API fake de verdade confere o conflito (a semana de 21/12 nunca foi aberta).
    const gate = gatedApi(makeBaseApi())
    const { user } = renderScreen(FRIDAY, gate.api)
    await openReschedule(user)
    pick('2026-12-22', '10:30')
    await user.click(save())
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    await gate.succeed(0)

    const message =
      'Dra. Ana Exemplo já tem uma consulta das 10:00 às 11:00 neste dia. Escolha outro horário.'
    expect(await alertText()).toBe(
      'A consulta de Paula Reis não foi remarcada. Revise a data e o horário.',
    )
    const row = await rowOf('Paula Reis')
    expect(row).toHaveTextContent('15:00')
    expect(within(row).getByText('Aguardando confirmação')).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: 'Revisar remarcação de Paula Reis' }),
    )
    dialog('Remarcar consulta')
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(time()).toHaveFocus()
    expect(date().value).toBe('2026-12-22')
    expect(time().value).toBe('10:30')
  })

  it('conflito na semana de destino em cache: erro em Horário sem chamar a API (D-60, item 1)', async () => {
    const gate = gatedApi(makeBaseApi())
    const { user } = renderScreen(FRIDAY, gate.api)
    // Abre a semana de 21/12, que entra no cache, e volta.
    await user.click(screen.getByRole('button', { name: 'Próxima semana' }))
    await screen.findByRole('button', { name: /^Ter, 22/ })
    await user.click(screen.getByRole('button', { name: 'Semana anterior' }))
    await openReschedule(user)
    pick('2026-12-22', '10:30')
    await user.click(save())
    expect(
      screen.getByText(
        'Dra. Ana Exemplo já tem uma consulta das 10:00 às 11:00 neste dia. Escolha outro horário.',
      ),
    ).toBeInTheDocument()
    expect(time()).toHaveFocus()
    expect(gate.calls).not.toHaveBeenCalled()
  })

  it.each([
    ['09:30', 'encostado no início do Lucas Prado'],
    ['11:00', 'logo depois do fim do Lucas Prado'],
    ['14:00', 'Caio Mendes está cancelado'],
  ])('às %s não há conflito: %s (CA-131, CA-132)', async (at) => {
    const gate = gatedApi(makeBaseApi())
    const { user } = renderScreen(FRIDAY, gate.api)
    await openReschedule(user)
    pick('2026-12-22', at)
    await user.click(save())
    await gate.succeed(0)
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    await avisoCom(/^Consulta de Paula Reis remarcada para ter, 22 dez, /)
  })

  it('às 09:00 de outro profissional não conflita (CA-132)', async () => {
    const gate = gatedApi(makeBaseApi())
    const { user } = renderScreen(FRIDAY, gate.api)
    await openReschedule(user)
    pick('2026-12-22', '09:00')
    await user.click(save())
    await gate.succeed(0)
    await avisoCom('Consulta de Paula Reis remarcada para ter, 22 dez, 09:00.')
  })

  it('a API recebe o instante de São Paulo, 14:00 UTC, em qualquer fuso (CA-133)', async () => {
    // Rodar também com TZ=UTC e TZ=Asia/Tokyo no processo.
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await openReschedule(user)
    pick('2026-12-22', '11:00')
    await user.click(save())
    const options = gate.calls.mock.calls[0][3]
    expect(options?.start.toISOString()).toBe('2026-12-22T14:00:00.000Z')
    await gate.succeed(0)
    await avisoCom('Consulta de Paula Reis remarcada para ter, 22 dez, 11:00.')
  })

  it('falha ao salvar: a consulta volta, o alerta oferece "Revisar" e salvar de novo funciona (D-60, itens 4 e 6)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await openReschedule(user)
    pick('2026-12-22', '11:00')
    await user.click(save())
    await waitFor(() =>
      expect(screen.queryByText('Paula Reis')).not.toBeInTheDocument(),
    )
    await gate.fail(0)

    expect(await alertText()).toBe(
      'Não foi possível remarcar. A consulta voltou para sex, 18 dez, 15:00.',
    )
    const row = await rowOf('Paula Reis')
    expect(row).toHaveTextContent('15:00')
    expect(dayButton(/^Sex,.*1 consulta/)).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: 'Revisar remarcação de Paula Reis' }),
    )
    dialog('Remarcar consulta')
    expect(save()).toHaveFocus()
    expect(date().value).toBe('2026-12-22')
    expect(time().value).toBe('11:00')

    await user.click(save())
    // Salvar de novo pelo "Revisar" tira o alerta na hora.
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    )
    await gate.succeed(1)
    await avisoCom('Consulta de Paula Reis remarcada para ter, 22 dez, 11:00.')
  })

  it('"Voltar" no modal do "Revisar" devolve o foco ao botão, e o alerta continua (D-60, item 6)', async () => {
    const gate = gatedApi()
    const { user } = renderScreen(FRIDAY, gate.api)
    await openReschedule(user)
    pick('2026-12-22', '11:00')
    await user.click(save())
    await gate.fail(0)
    const review = await screen.findByRole('button', {
      name: 'Revisar remarcação de Paula Reis',
    })
    await user.click(review)
    await user.click(
      within(dialog('Remarcar consulta')).getByRole('button', {
        name: 'Voltar',
      }),
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: 'Revisar remarcação de Paula Reis',
        }),
      ).toHaveFocus(),
    )
    expect(await alertText()).toBe(
      'Não foi possível remarcar. A consulta voltou para sex, 18 dez, 15:00.',
    )
  })

  it('consulta às 08:15: "Horário" vem sem escolha (CA-135)', async () => {
    const odd = appointment(
      'odd',
      '2026-12-21T08:15',
      'Paciente Torto',
      'prof-1',
      'awaiting_confirmation',
    )
    const gate = gatedApi(makeBaseApi([...APPOINTMENTS, odd]))
    const { user } = renderScreen(
      { ...FRIDAY, week: '2026-12-21', day: '2026-12-21' },
      gate.api,
    )
    await openReschedule(user, 'Paciente Torto')
    expect(time().value).toBe('')
    await user.click(save())
    expect(screen.getByText('Escolha o horário.')).toBeInTheDocument()
    expect(gate.calls).not.toHaveBeenCalled()
  })
})
