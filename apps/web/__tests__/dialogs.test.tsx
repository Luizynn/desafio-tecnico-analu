/**
 * Contrato dos componentes de diálogo (fase 5; D-22, D-23, D-60; CA-117 a CA-135).
 * Ambos usam o `<dialog>` nativo com `showModal()` (docs/design/dialogos.md) e
 * são montados só enquanto abertos: abrir = montar, fechar = desmontar, então a
 * próxima abertura recomeça da sugestão (CA-124).
 *
 * `@/components/agenda/CancelDialog` exporta `CancelDialog` com as props:
 *   appointment: Appointment
 *   professionalName: string
 *   onKeep(): void      // Esc, "Manter consulta" e clique no fundo
 *   onConfirm(): void   // "Cancelar consulta"
 *
 * `@/components/agenda/RescheduleDialog` exporta `RescheduleDialog` com:
 *   appointment: Appointment
 *   professionalName: string
 *   now: Date
 *   initialValues?: { date, time }   // reaberto pelo "Revisar" (D-60, item 6)
 *   initialFieldError?: { field, message } | null
 *   cachedAppointmentsFor?(date): Appointment[]  // conflito local (D-60, item 1)
 *   onSubmit(start: Date, values: { date, time }): void
 *       chamado só com a nova data válida; quem montou fecha o modal e salva
 *       de forma otimista (D-60). Falha e recusa aparecem na agenda.
 *   onClose(): void     // Esc, "Voltar" e clique no fundo
 *   A validação de campos (`validateReschedule`) roda dentro do componente
 *   antes de chamar `onSubmit`, com o conflito conferido nas consultas em
 *   cache da semana de destino; a API confere de novo com todas.
 *
 * Campos: "Nova data" (input date), "Horário" (select com valor "HH:mm" e uma
 * opção vazia de "sem escolha"; as opções reais vêm de `availableStartTimes`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CancelDialog } from '@/components/agenda/CancelDialog'
import { RescheduleDialog } from '@/components/agenda/RescheduleDialog'
import { appointment, NOW } from './helpers/agenda-harness'

afterEach(cleanup)

const PAULA = appointment(
  'a6',
  '2026-12-18T15:00',
  'Paula Reis',
  'prof-1',
  'awaiting_confirmation',
)
const JOAO = appointment(
  'a1',
  '2026-12-16T14:00',
  'João Marcelo',
  'prof-1',
  'no_show',
  60,
)
const NAME = 'Dra. Ana Exemplo'

describe('CancelDialog', () => {
  function setup() {
    const onKeep = vi.fn()
    const onConfirm = vi.fn()
    const user = userEvent.setup()
    render(
      <CancelDialog
        appointment={PAULA}
        professionalName={NAME}
        onKeep={onKeep}
        onConfirm={onConfirm}
      />,
    )
    return { user, onKeep, onConfirm }
  }

  it('tem nome e descrição acessíveis e aria-modal (CA-117)', () => {
    setup()
    const dialog = screen.getByRole('dialog', { name: 'Cancelar a consulta?' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription(
      'Consulta de Paula Reis com Dra. Ana Exemplo, sex, 18 dez, 15:00. Depois de cancelada, a consulta não pode mais ser alterada.',
    )
  })

  it('o foco inicial está em "Manter consulta" (CA-117)', () => {
    setup()
    expect(
      screen.getByRole('button', { name: 'Manter consulta' }),
    ).toHaveFocus()
  })

  it('nenhum botão se chama só "Cancelar" (D-22)', () => {
    setup()
    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull()
  })

  it('"Manter consulta" chama onKeep e não onConfirm (CA-120)', async () => {
    const { user, onKeep, onConfirm } = setup()
    await user.click(screen.getByRole('button', { name: 'Manter consulta' }))
    expect(onKeep).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('Esc chama onKeep (CA-119)', async () => {
    const { user, onKeep, onConfirm } = setup()
    await user.keyboard('{Escape}')
    expect(onKeep).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('clique no fundo (no próprio dialog) chama onKeep (CA-120)', async () => {
    const { user, onKeep, onConfirm } = setup()
    await user.click(screen.getByRole('dialog'))
    expect(onKeep).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('clique dentro do diálogo, fora dos botões, não fecha', async () => {
    const { user, onKeep } = setup()
    await user.click(screen.getByText('Cancelar a consulta?'))
    expect(onKeep).not.toHaveBeenCalled()
  })

  it('"Cancelar consulta" chama onConfirm uma vez, também com Enter (CA-121)', async () => {
    const { user, onConfirm } = setup()
    await user.click(screen.getByRole('button', { name: 'Cancelar consulta' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    screen.getByRole('button', { name: 'Cancelar consulta' }).focus()
    await user.keyboard('{Enter}')
    expect(onConfirm).toHaveBeenCalledTimes(2)
  })
})

describe('RescheduleDialog', () => {
  function setup(
    options: {
      appointment?: typeof PAULA
      initialValues?: { date: string; time: string }
      initialFieldError?: { field: 'date' | 'time'; message: string }
      cached?: readonly (typeof PAULA)[]
    } = {},
  ) {
    const onSubmit = vi.fn()
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(
      <RescheduleDialog
        appointment={options.appointment ?? PAULA}
        professionalName={NAME}
        now={NOW}
        initialValues={options.initialValues}
        initialFieldError={options.initialFieldError ?? null}
        cachedAppointmentsFor={() => options.cached ?? []}
        onSubmit={onSubmit}
        onClose={onClose}
      />,
    )
    return { user, onSubmit, onClose }
  }
  const date = () => screen.getByLabelText('Nova data') as HTMLInputElement
  const time = () => screen.getByLabelText('Horário') as HTMLSelectElement
  const save = () => screen.getByRole('button', { name: 'Salvar nova data' })
  const pick = (d: string, t: string) => {
    fireEvent.change(date(), { target: { value: d } })
    fireEvent.change(time(), { target: { value: t } })
  }

  it('tem nome, descrição e aria-modal (CA-122)', () => {
    setup()
    const dialog = screen.getByRole('dialog', { name: 'Remarcar consulta' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription(
      'Consulta de Paula Reis com Dra. Ana Exemplo, marcada para sex, 18 dez, 15:00.',
    )
  })

  it('vem com a data sugerida e o mesmo horário, e o foco em "Nova data" (CA-122)', () => {
    setup()
    expect(date().value).toBe('2026-12-26')
    expect(time().value).toBe('15:00')
    expect(date()).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeInTheDocument()
  })

  it.each([
    [PAULA, 20, '08:00', '17:30'],
    [JOAO, 19, '08:00', '17:00'],
  ])('oferece os horários da duração (CA-123)', (appt, count, first, last) => {
    setup({ appointment: appt })
    const options = within(time())
      .getAllByRole('option')
      .map((o) => (o as HTMLOptionElement).value)
      .filter((v) => v !== '')
    expect(options).toHaveLength(count)
    expect(options[0]).toBe(first)
    expect(options.at(-1)).toBe(last)
  })

  it('João vem com 2026-12-23 e 14:00 (CA-111 da 03, agora no modal)', () => {
    setup({ appointment: JOAO })
    expect(date().value).toBe('2026-12-23')
    expect(time().value).toBe('14:00')
  })

  it('horário original fora da grade: "Horário" vem sem escolha e salvar pede o horário (CA-135)', async () => {
    const odd = appointment(
      'odd',
      '2026-12-21T08:15',
      'Paciente Torto',
      'prof-1',
      'awaiting_confirmation',
    )
    const { user, onSubmit } = setup({ appointment: odd })
    expect(time().value).toBe('')
    await user.click(save())
    expect(screen.getByText('Escolha o horário.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('erro de campo: mensagem, aria-invalid, aria-describedby e foco (CA-127)', async () => {
    const { user, onSubmit } = setup()
    pick('2026-12-17', '11:00')
    await user.click(save())
    expect(date()).toHaveAttribute('aria-invalid', 'true')
    expect(date()).toHaveAccessibleDescription(
      'Escolha uma data e um horário no futuro.',
    )
    expect(date()).toHaveFocus()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('erro de horário foca o campo Horário (CA-127)', async () => {
    const { user } = setup()
    pick('2026-12-18', '14:00')
    await user.click(save())
    expect(time()).toHaveAttribute('aria-invalid', 'true')
    expect(time()).toHaveAccessibleDescription(
      'Escolha uma data e um horário no futuro.',
    )
    expect(time()).toHaveFocus()
  })

  it('a mensagem some quando o campo com erro muda (CA-127)', async () => {
    const { user } = setup()
    pick('2026-12-17', '11:00')
    await user.click(save())
    fireEvent.change(date(), { target: { value: '2026-12-22' } })
    expect(
      screen.queryByText('Escolha uma data e um horário no futuro.'),
    ).not.toBeInTheDocument()
    expect(date()).not.toHaveAttribute('aria-invalid', 'true')
  })

  it.each([
    [
      '2026-12-27',
      '11:00',
      'A clínica não atende aos domingos. Escolha outro dia.',
    ],
    ['2026-12-25', '11:00', '25/12 é feriado (Natal). Escolha outro dia.'],
    ['', '11:00', 'Escolha a nova data.'],
    [
      '2026-12-18',
      '15:00',
      'Escolha uma data ou um horário diferente do atual.',
    ],
  ])('mostra "%s %s" → %s (CA-128 a CA-130)', async (d, t, message) => {
    const { user, onSubmit } = setup()
    pick(d, t)
    await user.click(save())
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('válido: chama onSubmit com o instante de São Paulo (CA-133)', async () => {
    const { user, onSubmit } = setup()
    pick('2026-12-22', '11:00')
    await user.click(save())
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0][0].toISOString()).toBe(
      '2026-12-22T14:00:00.000Z',
    )
  })

  it('válido: entrega também a data e o horário escolhidos, para o "Revisar" (D-60, item 6)', async () => {
    const { user, onSubmit } = setup()
    pick('2026-12-22', '11:00')
    await user.click(save())
    expect(onSubmit.mock.calls[0][1]).toEqual({
      date: '2026-12-22',
      time: '11:00',
    })
  })

  it('conflito com a semana de destino em cache: erro em Horário, sem salvar (D-60, item 1)', async () => {
    const other = appointment(
      'outra',
      '2026-12-22T10:00',
      'Outra Pessoa',
      'prof-1',
      'confirmed',
      60,
    )
    const { user, onSubmit } = setup({ cached: [other] })
    pick('2026-12-22', '10:30')
    await user.click(save())
    expect(
      screen.getByText(
        'Dra. Ana Exemplo já tem uma consulta das 10:00 às 11:00 neste dia. Escolha outro horário.',
      ),
    ).toBeInTheDocument()
    expect(time()).toHaveFocus()
    expect(time()).toHaveAttribute('aria-invalid', 'true')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('"Revisar" depois de uma recusa: valores enviados, erro da API no campo e foco nele (D-60, item 6)', () => {
    const message =
      'Dra. Ana Exemplo já tem uma consulta das 10:00 às 11:00 neste dia. Escolha outro horário.'
    setup({
      initialValues: { date: '2026-12-22', time: '10:30' },
      initialFieldError: { field: 'time', message },
    })
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(time()).toHaveFocus()
    expect(time().value).toBe('10:30')
    expect(date().value).toBe('2026-12-22')
    expect(time()).toHaveAttribute('aria-invalid', 'true')
  })

  it('"Revisar" depois de uma falha: valores enviados, sem erro, foco em "Salvar nova data" (D-60, item 6)', () => {
    setup({ initialValues: { date: '2026-12-22', time: '11:00' } })
    expect(save()).toHaveFocus()
    expect(date().value).toBe('2026-12-22')
    expect(time().value).toBe('11:00')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(time()).not.toHaveAttribute('aria-invalid')
  })

  it.each(['Voltar', 'Esc', 'fundo'])(
    '"%s" chama onClose sem salvar (CA-124)',
    async (how) => {
      const { user, onClose, onSubmit } = setup()
      pick('2026-12-22', '11:00')
      if (how === 'Voltar') {
        await user.click(screen.getByRole('button', { name: 'Voltar' }))
      } else if (how === 'Esc') {
        await user.keyboard('{Escape}')
      } else {
        await user.click(screen.getByRole('dialog'))
      }
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(onSubmit).not.toHaveBeenCalled()
    },
  )
})
