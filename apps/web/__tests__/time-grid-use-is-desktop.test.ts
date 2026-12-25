/**
 * Corte de 760 px da grade de horários (D-76; G-T15): desktop desenha 7 dias,
 * celular desenha 1. Sem `matchMedia` (jsdom), vale desktop. O `matchMedia`
 * falso responde pela largura simulada, sem depender do texto da consulta.
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useIsDesktop } from '@/hooks/useIsDesktop'

/** Instala um `matchMedia` de mentira; devolve como mudar a largura. */
function fakeViewport(initialWidth: number) {
  let width = initialWidth
  const listeners = new Set<() => void>()

  /** Entende `(min|max-width: N px|rem)` e `(width >=|< N px|rem)`. */
  function matches(query: string): boolean {
    const found =
      /\(\s*(min-width:|max-width:|width\s*>=|width\s*<)\s*([\d.]+)(px|rem)\s*\)/.exec(
        query,
      )
    if (!found) throw new Error(`consulta inesperada: ${query}`)
    const [, operator, value, unit] = found
    const pixels = Number(value) * (unit === 'rem' ? 16 : 1)
    if (operator === 'min-width:' || operator.endsWith('>=')) {
      return width >= pixels
    }
    return operator === 'max-width:' ? width <= pixels : width < pixels
  }

  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    get matches() {
      return matches(query)
    },
    addEventListener: (_type: 'change', listener: () => void) => {
      listeners.add(listener)
    },
    removeEventListener: (_type: 'change', listener: () => void) => {
      listeners.delete(listener)
    },
  }))

  return {
    listeners,
    resize(next: number) {
      width = next
      act(() => {
        for (const listener of listeners) listener()
      })
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useIsDesktop', () => {
  it('sem matchMedia, vale desktop', () => {
    vi.stubGlobal('matchMedia', undefined)

    const { result } = renderHook(() => useIsDesktop())

    expect(result.current).toBe(true)
  })

  it.each([
    [320, false],
    [759, false],
    [760, true],
    [1280, true],
  ])('com %i px de largura, desktop é %s', (width, expected) => {
    fakeViewport(width)

    const { result } = renderHook(() => useIsDesktop())

    expect(result.current).toBe(expected)
  })

  it('acompanha a largura quando a janela muda', () => {
    const viewport = fakeViewport(1280)
    const { result } = renderHook(() => useIsDesktop())

    viewport.resize(375)
    expect(result.current).toBe(false)

    viewport.resize(800)
    expect(result.current).toBe(true)
  })

  it('para de ouvir a janela ao sair da tela', () => {
    const viewport = fakeViewport(1280)
    const { unmount } = renderHook(() => useIsDesktop())

    unmount()

    expect(viewport.listeners.size).toBe(0)
  })
})
