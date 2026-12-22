/**
 * Atalhos de teclado (extras, issue #41; história 05, seção 3; D-37 a D-39).
 *
 * Contrato proposto, em `@/lib/keyboard-shortcuts`:
 *
 *   type Shortcut = 'previousWeek' | 'nextWeek' | 'today' | 'focusSearch' | 'openHelp'
 *   interface ShortcutKeyEvent {
 *     key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean
 *     shiftKey: boolean; repeat: boolean; isComposing: boolean
 *     defaultPrevented: boolean
 *     getModifierState(key: string): boolean   // 'AltGraph' (AltGr, D-38 item 4)
 *   }
 *   interface ShortcutContext {
 *     editableTarget: boolean  // campo de texto ou de escolha (D-38 item 1)
 *     menuOpen: boolean        // menu ⋯ aberto (item 2)
 *     dialogOpen: boolean      // qualquer <dialog> aberto (item 3)
 *     inDayStrip: boolean      // foco na faixa de dias (item 5)
 *     disabled: boolean        // atalhos desligados (D-39)
 *     dragging?: boolean       // consulta sendo arrastada (D-64 item 6)
 *   }
 *   shortcutFor(event, context): Shortcut | null
 *
 *   SHORTCUTS_STORAGE_KEY = 'agenda:atalhos'
 *   readShortcutsEnabled(storage?): boolean   // padrão: window.localStorage; nunca lança
 *   writeShortcutsEnabled(enabled, storage?): void  // false grava 'desligados';
 *                                                   // true remove a chave; nunca lança
 *   `storage` é Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  SHORTCUTS_STORAGE_KEY,
  readShortcutsEnabled,
  shortcutFor,
  writeShortcutsEnabled,
  type ShortcutContext,
  type ShortcutKeyEvent,
} from '@/lib/keyboard-shortcuts'

function keyEvent(
  key: string,
  init: Partial<Omit<ShortcutKeyEvent, 'getModifierState'>> & {
    altGraph?: boolean
  } = {},
): ShortcutKeyEvent {
  const { altGraph = false, ...rest } = init
  return {
    key,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
    defaultPrevented: false,
    getModifierState: (name: string) => name === 'AltGraph' && altGraph,
    ...rest,
  }
}

const FREE: ShortcutContext = {
  editableTarget: false,
  menuOpen: false,
  dialogOpen: false,
  inDayStrip: false,
  disabled: false,
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('teclas que valem (CA-187, D-37)', () => {
  it.each([
    ['t', {}, 'today'],
    ['T', { shiftKey: true }, 'today'],
    ['T', {}, 'today'], // Caps Lock: maiúsculo sem Shift
    ['/', {}, 'focusSearch'],
    ['?', { shiftKey: true }, 'openHelp'],
    ['?', {}, 'openHelp'],
    ['/', { shiftKey: true }, 'focusSearch'], // barra com Shift (alemão, francês, PT-PT)
    ['ArrowLeft', {}, 'previousWeek'],
    ['ArrowRight', {}, 'nextWeek'],
  ] as const)('%s com %j resulta em %s', (key, init, expected) => {
    expect(shortcutFor(keyEvent(key, init), FREE)).toBe(expected)
  })

  it('outras teclas não são atalho', () => {
    for (const key of [
      'a',
      'Enter',
      ' ',
      'Escape',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'g',
    ]) {
      expect(shortcutFor(keyEvent(key), FREE)).toBeNull()
    }
  })

  it('reconhece pelo caractere (key) e não pela posição (code)', () => {
    const event = { ...keyEvent('?', { shiftKey: true }), code: 'Slash' }
    expect(shortcutFor(event, FREE)).toBe('openHelp')
    const abnt2 = { ...keyEvent('/'), code: 'KeyQ' }
    expect(shortcutFor(abnt2, FREE)).toBe('focusSearch')
  })
})

describe('modificadores (CA-187, D-38 item 4)', () => {
  it.each(['ctrlKey', 'altKey', 'metaKey', 'shiftKey'] as const)(
    '← e → com %s não são atalho',
    (modifier) => {
      expect(
        shortcutFor(keyEvent('ArrowLeft', { [modifier]: true }), FREE),
      ).toBeNull()
      expect(
        shortcutFor(keyEvent('ArrowRight', { [modifier]: true }), FREE),
      ).toBeNull()
    },
  )

  it.each(['ctrlKey', 'altKey', 'metaKey'] as const)(
    'T com %s não é atalho',
    (modifier) => {
      expect(shortcutFor(keyEvent('t', { [modifier]: true }), FREE)).toBeNull()
      expect(
        shortcutFor(keyEvent('T', { [modifier]: true, shiftKey: true }), FREE),
      ).toBeNull()
    },
  )

  it.each(['ctrlKey', 'metaKey'] as const)(
    '/ e ? com %s não são atalho',
    (modifier) => {
      expect(shortcutFor(keyEvent('/', { [modifier]: true }), FREE)).toBeNull()
      expect(
        shortcutFor(keyEvent('?', { [modifier]: true, shiftKey: true }), FREE),
      ).toBeNull()
    },
  )

  it('/ com Alt sozinho não é atalho', () => {
    expect(shortcutFor(keyEvent('/', { altKey: true }), FREE)).toBeNull()
  })

  it('AltGr (Ctrl + Alt com AltGraph ligado) digita / e vale como busca', () => {
    const event = keyEvent('/', { ctrlKey: true, altKey: true, altGraph: true })
    expect(shortcutFor(event, FREE)).toBe('focusSearch')
  })

  it('Ctrl + Alt sem AltGraph não é atalho', () => {
    const event = keyEvent('/', { ctrlKey: true, altKey: true })
    expect(shortcutFor(event, FREE)).toBeNull()
  })

  it('Shift vale em T, / e ?', () => {
    expect(shortcutFor(keyEvent('T', { shiftKey: true }), FREE)).toBe('today')
    expect(shortcutFor(keyEvent('/', { shiftKey: true }), FREE)).toBe(
      'focusSearch',
    )
    expect(shortcutFor(keyEvent('?', { shiftKey: true }), FREE)).toBe(
      'openHelp',
    )
  })
})

describe('tecla segurada, composição e evento já tratado (CA-187, D-38 item 6)', () => {
  const keys = ['ArrowLeft', 'ArrowRight', 't', 'T', '/', '?']

  it.each(['repeat', 'isComposing', 'defaultPrevented'] as const)(
    'com %s verdadeiro nenhuma tecla é atalho',
    (flag) => {
      for (const key of keys) {
        expect(shortcutFor(keyEvent(key, { [flag]: true }), FREE)).toBeNull()
      }
    },
  )

  it.each(['Dead', 'Process'])('key %s não é atalho', (key) => {
    expect(shortcutFor(keyEvent(key), FREE)).toBeNull()
  })
})

describe('contexto (CA-184 a CA-188, D-38 e D-39)', () => {
  const all = [
    keyEvent('ArrowLeft'),
    keyEvent('ArrowRight'),
    keyEvent('t'),
    keyEvent('/'),
    keyEvent('?', { shiftKey: true }),
  ]

  it.each([
    ['campo de texto ou de escolha', { editableTarget: true }],
    ['menu ⋯ aberto', { menuOpen: true }],
    ['diálogo aberto', { dialogOpen: true }],
    ['atalhos desligados', { disabled: true }],
    ['consulta sendo arrastada', { dragging: true }],
  ] as const)('com %s nenhuma tecla é atalho', (_name, patch) => {
    for (const event of all) {
      expect(shortcutFor(event, { ...FREE, ...patch })).toBeNull()
    }
  })

  it('na faixa de dias ← e → não são atalho', () => {
    const context = { ...FREE, inDayStrip: true }
    expect(shortcutFor(keyEvent('ArrowLeft'), context)).toBeNull()
    expect(shortcutFor(keyEvent('ArrowRight'), context)).toBeNull()
  })

  it('na faixa de dias T, / e ? continuam valendo', () => {
    const context = { ...FREE, inDayStrip: true }
    expect(shortcutFor(keyEvent('t'), context)).toBe('today')
    expect(shortcutFor(keyEvent('/'), context)).toBe('focusSearch')
    expect(shortcutFor(keyEvent('?', { shiftKey: true }), context)).toBe(
      'openHelp',
    )
  })
})

describe('preferência no localStorage (CA-195, CA-196, D-39)', () => {
  it('a chave é agenda:atalhos', () => {
    expect(SHORTCUTS_STORAGE_KEY).toBe('agenda:atalhos')
  })

  it('sem a chave os atalhos estão ligados', () => {
    expect(readShortcutsEnabled()).toBe(true)
  })

  it('desligar grava "desligados" e a leitura passa a dar falso', () => {
    writeShortcutsEnabled(false)
    expect(window.localStorage.getItem('agenda:atalhos')).toBe('desligados')
    expect(readShortcutsEnabled()).toBe(false)
  })

  it('religar remove a chave', () => {
    writeShortcutsEnabled(false)
    writeShortcutsEnabled(true)
    expect(window.localStorage.getItem('agenda:atalhos')).toBeNull()
    expect(readShortcutsEnabled()).toBe(true)
  })

  it('valor desconhecido na chave conta como ligado', () => {
    window.localStorage.setItem('agenda:atalhos', 'qualquer-coisa')
    expect(readShortcutsEnabled()).toBe(true)
  })

  it('aceita um armazenamento injetado', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    }
    writeShortcutsEnabled(false, storage)
    expect(data.get('agenda:atalhos')).toBe('desligados')
    expect(readShortcutsEnabled(storage)).toBe(false)
    expect(window.localStorage.getItem('agenda:atalhos')).toBeNull()
  })

  it('leitura que lança erro dá ligado, sem propagar', () => {
    const storage = {
      getItem: () => {
        throw new Error('bloqueado')
      },
      setItem: vi.fn(),
      removeItem: vi.fn(),
    }
    expect(readShortcutsEnabled(storage)).toBe(true)
  })

  it('gravação que lança erro não propaga (desligar e religar)', () => {
    const boom = () => {
      throw new Error('cheio')
    }
    const storage = { getItem: vi.fn(), setItem: boom, removeItem: boom }
    expect(() => writeShortcutsEnabled(false, storage)).not.toThrow()
    expect(() => writeShortcutsEnabled(true, storage)).not.toThrow()
  })

  it('acessar window.localStorage lançando erro (cookies bloqueados) também é tratado', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('negado', 'SecurityError')
    })
    expect(readShortcutsEnabled()).toBe(true)
    expect(() => writeShortcutsEnabled(false)).not.toThrow()
  })
})
