import { describe, expect, it } from 'vitest'
import {
  focusTargetAfterAction,
  successNoticeActions,
} from '@/lib/action-feedback'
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

  it.each<Action>(['confirm', 'cancel', 'mark_completed', 'reschedule'])(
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
