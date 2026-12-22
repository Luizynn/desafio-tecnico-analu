/**
 * Contrato novo do arraste (história 06, D-63, item 4), em
 * `@/lib/action-feedback`:
 *
 *   rescheduleDropRefusedMessage(
 *     appointment: Appointment,  // a consulta como está (só o nome é usado)
 *     start: Date,               // o instante do alvo, que foi recusado
 *     reason: string,            // `message` de `validateReschedule`, já com ponto
 *   ): string
 */
import { describe, expect, it } from 'vitest'
import {
  focusTargetAfterAction,
  rescheduleDropRefusedMessage,
  rescheduleFailureMessage,
  rescheduleRefusalField,
  rescheduleRefusedMessage,
  rescheduleReviewShortcut,
  successNoticeActions,
  undoSuccessMessage,
} from '@/lib/action-feedback'
import { ActionRefusedError } from '@/lib/api'
import type { Action, Appointment } from '@/lib/types'

const updated = { id: 'a2', patientName: 'Márcia Conceição' } as Appointment

describe('successNoticeActions', () => {
  it('não compareceu devolve só o atalho Remarcar da consulta', () => {
    expect(successNoticeActions(updated, 'mark_no_show')).toEqual([
      {
        kind: 'reschedule',
        appointmentId: 'a2',
        label: 'Remarcar',
        accessibleName: 'Remarcar consulta de Márcia Conceição',
      },
    ])
  })

  it('o nome acessível começa pelo texto visível', () => {
    const [action] = successNoticeActions(updated, 'mark_no_show')
    expect(action.accessibleName.startsWith(action.label)).toBe(true)
  })

  it('cancelar devolve só o atalho Desfazer da consulta (D-34)', () => {
    expect(successNoticeActions(updated, 'cancel')).toEqual([
      {
        kind: 'undo',
        appointmentId: 'a2',
        label: 'Desfazer',
        accessibleName: 'Desfazer cancelamento de Márcia Conceição',
      },
    ])
  })

  it('o nome acessível do Desfazer começa pelo texto visível', () => {
    const [action] = successNoticeActions(updated, 'cancel')
    expect(action.accessibleName.startsWith(action.label)).toBe(true)
  })

  it.each<Action>(['confirm', 'mark_completed', 'reschedule'])(
    '%s não devolve nenhuma ação',
    (action) => {
      expect(successNoticeActions(updated, action)).toEqual([])
    },
  )
})

describe('focusTargetAfterAction', () => {
  it('consulta que continua na lista: o ⋯ dela', () => {
    expect(
      focusTargetAfterAction(['a', 'b', 'c'], ['a', 'b', 'c'], 'b'),
    ).toEqual({ kind: 'row', id: 'b' })
  })

  it('saiu da lista: o ⋯ da seguinte', () => {
    expect(focusTargetAfterAction(['a', 'b', 'c'], ['a', 'c'], 'b')).toEqual({
      kind: 'row',
      id: 'c',
    })
  })

  it('saiu da lista sendo a última: o ⋯ da anterior', () => {
    expect(focusTargetAfterAction(['a', 'b', 'c'], ['a', 'b'], 'c')).toEqual({
      kind: 'row',
      id: 'b',
    })
  })

  it('pula seguintes que também saíram', () => {
    expect(
      focusTargetAfterAction(['a', 'b', 'c', 'd'], ['a', 'd'], 'b'),
    ).toEqual({ kind: 'row', id: 'd' })
  })

  it('lista ficou vazia: título do card', () => {
    expect(focusTargetAfterAction(['a'], [], 'a')).toEqual({ kind: 'title' })
  })

  it('consulta que não estava na lista (index -1): título do card', () => {
    expect(focusTargetAfterAction(['a', 'b'], ['a', 'b'], 'x')).toEqual({
      kind: 'title',
    })
    expect(focusTargetAfterAction([], [], 'x')).toEqual({ kind: 'title' })
  })
})

describe('undoSuccessMessage (D-35, item 6)', () => {
  it.each([
    ['awaiting_confirmation', 'Aguardando'],
    ['confirmed', 'Confirmada'],
    ['no_show', 'Não compareceu'],
  ] as const)('consulta de volta a %s: "voltou para %s"', (status, label) => {
    expect(
      undoSuccessMessage({
        ...updated,
        patientName: 'Paula Reis',
        status,
      } as Appointment),
    ).toBe(
      `Cancelamento desfeito. A consulta de Paula Reis voltou para ${label}.`,
    )
  })
})

describe('remarcar otimista (D-60)', () => {
  const paula = {
    id: 'a6',
    patientName: 'Paula Reis',
    start: '2026-12-18T18:00:00.000Z',
  } as Appointment

  it('falha: diz para onde a consulta voltou (item 4)', () => {
    expect(rescheduleFailureMessage(paula)).toBe(
      'Não foi possível remarcar. A consulta voltou para sex, 18 dez, 15:00.',
    )
  })

  it('recusa com campo: pede para revisar, com o nome do paciente (item 5)', () => {
    expect(rescheduleRefusedMessage(paula)).toBe(
      'A consulta de Paula Reis não foi remarcada. Revise a data e o horário.',
    )
  })

  it('o campo da recusa vem só de ActionRefusedError com date ou time', () => {
    expect(
      rescheduleRefusalField(new ActionRefusedError('Conflito', 'time')),
    ).toBe('time')
    expect(rescheduleRefusalField(new ActionRefusedError('Data', 'date'))).toBe(
      'date',
    )
    expect(rescheduleRefusalField(new ActionRefusedError('Já começou'))).toBe(
      null,
    )
    expect(rescheduleRefusalField(new Error('Falha'))).toBe(null)
  })

  it('"Revisar" tem nome acessível que começa pelo texto visível (item 4)', () => {
    const review = rescheduleReviewShortcut(paula)
    expect(review).toEqual({
      kind: 'review',
      appointmentId: 'a6',
      label: 'Revisar',
      accessibleName: 'Revisar remarcação de Paula Reis',
    })
    expect(review.accessibleName.startsWith(review.label)).toBe(true)
  })
})

describe('recusa ao soltar (D-63, item 4)', () => {
  const paula = {
    id: 'a6',
    patientName: 'Paula Reis',
    start: '2026-12-18T18:00:00.000Z',
  } as Appointment

  it.each([
    [
      '2026-12-17T15:00:00-03:00',
      'Escolha uma data e um horário no futuro.',
      'A consulta de Paula Reis não foi remarcada para qui, 17 dez, 15:00. Escolha uma data e um horário no futuro.',
    ],
    [
      '2026-12-20T15:00:00-03:00',
      'A clínica não atende aos domingos. Escolha outro dia.',
      'A consulta de Paula Reis não foi remarcada para dom, 20 dez, 15:00. A clínica não atende aos domingos. Escolha outro dia.',
    ],
  ])('diz o dia e o horário do alvo (%s) e o motivo', (start, reason, text) => {
    expect(rescheduleDropRefusedMessage(paula, new Date(start), reason)).toBe(
      text,
    )
  })
})
