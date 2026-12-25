/**
 * Altura mínima do bloco da grade (história 07, D-70; WCAG 2.5.8): o bloco é
 * o botão do menu, então o alvo nunca fica com menos de 24 px.
 *
 * Contrato: o `style.height` do bloco é `max(altura real, 24px)`, escrito em
 * px (15 minutos são 24px). `data-height` continua a duração real em faixas
 * de 30 minutos, e `top` (o encaixe) não muda.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, waitFor } from '@testing-library/react'
import {
  SCHEDULE,
  STORY_APPOINTMENTS,
  appointment,
  blockItem,
  makeBaseApi,
  renderScreen,
  scheduleBlock,
} from './helpers/agenda-harness'

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

const PATIENT = 'Lia Exemplo'

/** A grade com uma consulta de teste no sábado 19 às 09:00. */
async function blockLasting(minutes: number) {
  renderScreen(
    SCHEDULE,
    makeBaseApi([
      ...STORY_APPOINTMENTS,
      appointment(
        'x1',
        '2026-12-19T09:00',
        PATIENT,
        'prof-2',
        'awaiting_confirmation',
        minutes,
      ),
    ]),
  )
  await waitFor(() => blockItem(PATIENT))
  return scheduleBlock(PATIENT)
}

describe('altura mínima de 24 px do bloco (WCAG 2.5.8)', () => {
  it.each([0, 5, 10, 14])(
    'consulta de %i minutos fica com 24 px de altura',
    async (minutes) => {
      const block = await blockLasting(minutes)
      expect(block.style.height).toBe('24px')
    },
  )

  it.each([
    [15, '24px'],
    [30, '48px'],
  ])(
    'consulta de %i minutos mantém a altura real (%s)',
    async (minutes, height) => {
      const block = await blockLasting(minutes)
      expect(block.style.height).toBe(height)
    },
  )

  it.each([0, 5, 10, 14])(
    'a altura mínima não muda a duração em faixas nem o encaixe (%i minutos)',
    async (minutes) => {
      const block = await blockLasting(minutes)
      expect(Number(block.dataset.height)).toBeCloseTo(minutes / 30, 5)
      expect(block.dataset.top).toBe('2')
      expect(block.style.top).toBe('96px')
    },
  )
})
