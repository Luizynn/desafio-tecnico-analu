/**
 * Atalhos de teclado na tela da agenda (extras, issue #41; história 05, seção
 * 3, CA-178 a CA-196; D-37 a D-41). A tradução tecla -> comando é testada em
 * keyboard-shortcuts.test.ts; aqui, a tela. Foco preso, inert, celular e axe
 * ficam no E2E (e2e/atalhos.spec.ts).
 *
 * Contrato assumido:
 * - Botão no cabeçalho com texto "?", nome acessível "Atalhos de
 *   teclado" e `aria-haspopup="dialog"`; abre o painel.
 * - Painel: `<dialog>` "Atalhos de teclado" (h2) com descrição, `dl` de 5
 *   itens com `<kbd>`, caixa "Usar atalhos de teclado" (com dica por
 *   `aria-describedby`) e botão "Fechar" com o foco ao abrir.
 * - Preferência em `localStorage['agenda:atalhos'] = 'desligados'`, lida
 *   quando a tela monta.
 * - Teclas chegam por `keydown` no documento (alvo = elemento com foco ou o
 *   corpo da página); com atalho válido a tela chama `preventDefault`.
 */
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AgendaScreen } from '@/components/agenda/AgendaScreen'
import type { AgendaApi } from '@/lib/api'
import { toAgendaSearch, type AgendaParams } from '@/lib/url-state'
import {
  FRIDAY,
  NOW,
  WEDNESDAY,
  avisoCom,
  card,
  choose,
  dayButton,
  dialog,
  gatedApi,
  makeBaseApi,
  menuButton,
  rowOf,
} from './helpers/agenda-harness'

const MARCIA = 'Márcia Conceição'
const HELP = 'Atalhos de teclado'
const SEARCH = { name: 'Buscar paciente' }

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.restoreAllMocks()
})

beforeEach(() => {
  window.localStorage.clear()
})

function setup(
  initial: AgendaParams,
  options: { api?: AgendaApi; now?: Date } = {},
) {
  const now = options.now ?? NOW
  const changes: Array<{ params: AgendaParams; replace: boolean }> = []
  const onChange = vi.fn()
  function Harness() {
    const [params, setParams] = useState(initial)
    return (
      <AgendaScreen
        api={options.api ?? makeBaseApi()}
        now={now}
        params={params}
        onParamsChange={(next, { replace }) => {
          changes.push({ params: next, replace })
          onChange(next, { replace })
          setParams(next)
        }}
      />
    )
  }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  )
  return {
    user,
    onChange,
    changes,
    lastUrl: () => toAgendaSearch(changes.at(-1)?.params ?? initial, now),
  }
}

/**
 * Como `setup`, mas a "URL" só chega quando o teste chama `deliverUrl`: imita
 * o router, que aplica os params novos numa transição, depois do evento. Até
 * lá a tela continua com os params antigos e a próxima mudança tem de partir
 * da que ainda não chegou (`PendingParamsChange` em AgendaScreen).
 */
function setupWithDelayedUrl(initial: AgendaParams) {
  const changes: Array<{ params: AgendaParams; replace: boolean }> = []
  // Params gravados e ainda não aplicados, na ordem em que foram pedidos.
  const queued: AgendaParams[] = []
  let applyParams: (params: AgendaParams) => void = () => {}
  function Harness() {
    const [params, setParams] = useState(initial)
    applyParams = setParams
    return (
      <AgendaScreen
        api={makeBaseApi()}
        now={NOW}
        params={params}
        onParamsChange={(next, { replace }) => {
          changes.push({ params: next, replace })
          queued.push(next)
        }}
      />
    )
  }
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  )
  return {
    user,
    changes,
    /** Aplica a próxima URL gravada (uma tela de passagem, se houver mais). */
    deliverNextUrl: () =>
      act(() => {
        const next = queued.shift()
        if (next) applyParams(next)
      }),
    /** Aplica todas as URLs gravadas de uma vez, como uma transição só. */
    deliverUrl: () =>
      act(() => {
        const last = queued.at(-1)
        queued.length = 0
        if (last) applyParams(last)
      }),
  }
}

/** Espera a semana carregar. */
async function ready() {
  await waitFor(() => expect(card()).not.toHaveAttribute('aria-busy', 'true'))
}

/**
 * Aperta uma tecla no elemento com foco (ou no corpo). Devolve `true` se
 * ninguém chamou `preventDefault`.
 */
function press(key: string, init: KeyboardEventInit = {}) {
  const target = document.activeElement ?? document.body
  return fireEvent.keyDown(target, { key, ...init })
}
const pressQuestion = () => press('?', { shiftKey: true })

/** Controle positivo: fora de qualquer contexto bloqueante, T é atalho. */
const expectShortcutsWork = () => expect(press('t')).toBe(false)

const searchBox = () =>
  screen.getByRole('searchbox', SEARCH) as HTMLInputElement
const helpButton = () => screen.getByRole('button', { name: HELP })
const helpDialog = () => screen.getByRole('dialog', { name: HELP })
/** Texto que chega ao leitor de tela: o conteúdo sem o que é `aria-hidden`. */
function spokenText(element: Element): string {
  const copy = element.cloneNode(true) as Element
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => {
    hidden.remove()
  })
  return copy.textContent?.trim() ?? ''
}
const liveRegion = () =>
  document.querySelector<HTMLElement>('[aria-live="polite"]')!

describe('← e → trocam de semana como os botões (CA-178, CA-179)', () => {
  it('→ vai para a próxima semana mantendo filtros e chama preventDefault', async () => {
    const { changes, lastUrl } = setup({
      ...FRIDAY,
      professionalId: 'prof-1',
      status: 'confirmed',
      query: 'marc',
    })
    await ready()
    const notPrevented = press('ArrowRight')
    expect(notPrevented).toBe(false)
    expect(await screen.findByText('21 dez – 27 dez')).toBeInTheDocument()
    expect(lastUrl()).toBe(
      'semana=2026-12-21&dia=2026-12-21&prof=prof-1&status=confirmed&q=marc',
    )
    expect(changes.at(-1)?.replace).toBe(false)
    expect(dayButton(/^Seg, 21 de dezembro/)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('← na semana atual vai para a anterior com a sexta (hoje) e depois para a segunda', async () => {
    const { changes } = setup({
      ...FRIDAY,
      week: '2026-12-21',
      day: '2026-12-21',
    })
    await ready()
    press('ArrowLeft')
    expect(await screen.findByText('14 dez – 20 dez')).toBeInTheDocument()
    expect(dayButton(/^Sex, (hoje, )?18 de dezembro/)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    press('ArrowLeft')
    expect(await screen.findByText('7 dez – 13 dez')).toBeInTheDocument()
    expect(dayButton(/^Seg, 7 de dezembro/)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(changes.map((c) => c.replace)).toEqual([false, false])
  })

  it('segurar → (keydown com repeat) troca uma semana só', async () => {
    const { changes } = setup(FRIDAY)
    await ready()
    press('ArrowRight')
    press('ArrowRight', { repeat: true })
    press('ArrowRight', { repeat: true })
    press('ArrowRight', { repeat: true })
    await screen.findByText('21 dez – 27 dez')
    expect(changes).toHaveLength(1)
  })
})

describe('trocas antes de a URL chegar (D-37, item 1; D-14, item 6)', () => {
  const range = (text: string) => screen.getByText(text)

  it('← ← antes de a URL chegar anda duas semanas, um push por troca', async () => {
    const { changes, deliverUrl } = setupWithDelayedUrl({
      ...FRIDAY,
      week: '2026-12-21',
      day: '2026-12-21',
    })
    await ready()
    expect(press('ArrowLeft')).toBe(false)
    expect(press('ArrowLeft')).toBe(false)
    // A tela ainda é a de antes: a segunda troca partiu da primeira.
    expect(range('21 dez – 27 dez')).toBeInTheDocument()
    expect(
      changes.map((c) => [c.params.week, c.params.day, c.replace]),
    ).toEqual([
      ['2026-12-14', '2026-12-18', false],
      ['2026-12-07', '2026-12-07', false],
    ])
    await deliverUrl()
    expect(await screen.findByText('7 dez – 13 dez')).toBeInTheDocument()
    expect(dayButton(/^Seg, 7 de dezembro/)).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('com a tela de passagem já aplicada, a troca seguinte parte da última pedida', async () => {
    const { changes, deliverNextUrl, deliverUrl } = setupWithDelayedUrl({
      ...FRIDAY,
      week: '2026-12-21',
      day: '2026-12-21',
    })
    await ready()
    press('ArrowLeft')
    press('ArrowLeft')
    // Chega só a primeira (14 dez): a segunda (7 dez) ainda está a caminho.
    await deliverNextUrl()
    expect(await screen.findByText('14 dez – 20 dez')).toBeInTheDocument()
    press('ArrowLeft')
    expect(changes.map((c) => c.params.week)).toEqual([
      '2026-12-14',
      '2026-12-07',
      '2026-11-30',
    ])
    await deliverUrl()
    expect(await screen.findByText('30 nov – 6 dez')).toBeInTheDocument()
  })

  it('duplo clique em "Próxima semana" anda duas semanas', async () => {
    const { user, changes, deliverUrl } = setupWithDelayedUrl(FRIDAY)
    await ready()
    await user.dblClick(screen.getByRole('button', { name: 'Próxima semana' }))
    expect(range('14 dez – 20 dez')).toBeInTheDocument()
    expect(
      changes.map((c) => [c.params.week, c.params.day, c.replace]),
    ).toEqual([
      ['2026-12-21', '2026-12-21', false],
      ['2026-12-28', '2026-12-28', false],
    ])
    await deliverUrl()
    expect(await screen.findByText('28 dez – 3 jan')).toBeInTheDocument()
  })

  it('→ e logo depois o filtro de status: o filtro fica na semana nova', async () => {
    const { user, changes, deliverUrl } = setupWithDelayedUrl(FRIDAY)
    await ready()
    press('ArrowRight')
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Status' }),
      'confirmed',
    )
    expect(changes).toHaveLength(2)
    expect(changes[1]).toEqual({
      params: {
        ...FRIDAY,
        week: '2026-12-21',
        day: '2026-12-21',
        status: 'confirmed',
      },
      replace: false,
    })
    await deliverUrl()
    expect(await screen.findByText('21 dez – 27 dez')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue(
      'confirmed',
    )
    // E a troca seguinte (fora do seletor) parte da tela que chegou.
    screen.getByRole('combobox', { name: 'Status' }).blur()
    expect(press('ArrowRight')).toBe(false)
    expect(changes.at(-1)?.params).toEqual({
      ...FRIDAY,
      week: '2026-12-28',
      day: '2026-12-28',
      status: 'confirmed',
    })
  })

  it('→ e logo depois a busca: a busca substitui a entrada da semana nova', async () => {
    const { user, changes } = setupWithDelayedUrl(FRIDAY)
    await ready()
    press('ArrowRight')
    await user.type(searchBox(), 'p')
    expect(changes.at(-1)).toEqual({
      params: { ...FRIDAY, week: '2026-12-21', day: '2026-12-21', query: 'p' },
      replace: true,
    })
  })
})

describe('T vai para hoje (CA-180, CA-181)', () => {
  it.each([
    ['t', {}],
    ['T', {}],
    ['T', { shiftKey: true }],
  ])(
    'tecla %s volta para a semana atual com a sexta e mantém o profissional',
    async (key, init) => {
      const { lastUrl } = setup({
        ...FRIDAY,
        week: '2026-12-21',
        day: '2026-12-23',
        professionalId: 'prof-2',
      })
      await ready()
      expect(press(key, init)).toBe(false)
      expect(await screen.findByText('14 dez – 20 dez')).toBeInTheDocument()
      expect(dayButton(/^Sex, (hoje, )?18 de dezembro/)).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(lastUrl()).toBe('semana=2026-12-14&dia=2026-12-18&prof=prof-2')
    },
  )

  it('na semana atual a semana não muda e a sexta passa a ser o dia', async () => {
    const { changes } = setup(WEDNESDAY)
    await ready()
    press('t')
    await waitFor(() =>
      expect(dayButton(/^Sex, (hoje, )?18 de dezembro/)).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    )
    expect(changes.at(-1)?.params.week).toBe('2026-12-14')
  })

  describe('com o processo em outro fuso (CA-181)', () => {
    const original = process.env.TZ
    beforeEach(() => {
      process.env.TZ = 'Asia/Tokyo'
    })
    afterEach(() => {
      if (original === undefined) delete process.env.TZ
      else process.env.TZ = original
    })

    it('o hoje do T é o de São Paulo (domingo 20), igual ao botão Hoje', async () => {
      const lateSunday = new Date('2026-12-20T23:30:00-03:00')
      const { user } = setup(
        { ...FRIDAY, week: '2026-12-07', day: '2026-12-07' },
        { now: lateSunday },
      )
      await ready()
      press('t')
      expect(await screen.findByText('14 dez – 20 dez')).toBeInTheDocument()
      const sunday = dayButton(/^Dom, hoje, 20 de dezembro/)
      expect(sunday).toHaveAttribute('aria-pressed', 'true')
      expect(sunday).toHaveAttribute('aria-current', 'date')

      // O botão com o mesmo relógio chega no mesmo lugar.
      await user.click(screen.getByRole('button', { name: 'Semana anterior' }))
      await user.click(screen.getByRole('button', { name: 'Hoje' }))
      expect(dayButton(/^Dom, hoje, 20 de dezembro/)).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })
  })
})

describe('/ leva à busca (CA-182)', () => {
  it('foca a busca sem escrever "/", cursor no fim, sem selecionar, e mantém aviso e URL', async () => {
    const { user, changes } = setup({ ...WEDNESDAY, query: 'marc' })
    await ready()
    await choose(user, MARCIA, 'Realizada')
    await avisoCom('Consulta de Márcia Conceição marcada como realizada.')
    await waitFor(() => expect(menuButton(MARCIA)).toHaveFocus())
    const before = changes.length

    expect(press('/')).toBe(false)

    const input = searchBox()
    expect(input).toHaveFocus()
    expect(input).toHaveValue('marc')
    expect(input.selectionStart).toBe(4)
    expect(input.selectionEnd).toBe(4)
    expect(changes).toHaveLength(before)
    expect(screen.getByRole('status')).toHaveTextContent(
      'Consulta de Márcia Conceição marcada como realizada.',
    )
  })

  it('a barra que precisa de Shift (key "/" com shiftKey) também foca a busca e não abre a ajuda', async () => {
    const { changes } = setup({ ...FRIDAY, query: 'marc' })
    await ready()
    expect(press('/', { shiftKey: true })).toBe(false)
    const input = searchBox()
    expect(input).toHaveFocus()
    expect(input).toHaveValue('marc')
    expect(input.selectionStart).toBe(4)
    expect(input.selectionEnd).toBe(4)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(changes).toHaveLength(0)
  })
})

describe('? abre a ajuda (CA-183, CA-193)', () => {
  it('abre o diálogo "Atalhos de teclado" com foco em "Fechar" e a busca vazia', async () => {
    setup(FRIDAY)
    await ready()
    expect(pressQuestion()).toBe(false)
    const help = helpDialog()
    expect(within(help).getByRole('button', { name: 'Fechar' })).toHaveFocus()
    expect(searchBox()).toHaveValue('')
  })

  it('Esc fecha a ajuda e devolve o foco ao ⋯ que o tinha', async () => {
    const { user } = setup(WEDNESDAY)
    await ready()
    await rowOf(MARCIA)
    menuButton(MARCIA).focus()
    pressQuestion()
    helpDialog()
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(menuButton(MARCIA)).toHaveFocus()
  })

  it('"Fechar" devolve o foco ao ⋯ e não muda mais nada na tela', async () => {
    const { user, changes } = setup(WEDNESDAY)
    await ready()
    await rowOf(MARCIA)
    menuButton(MARCIA).focus()
    pressQuestion()
    await user.click(
      within(helpDialog()).getByRole('button', { name: 'Fechar' }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(menuButton(MARCIA)).toHaveFocus()
    expect(changes).toHaveLength(0)
  })

  it('clicar no fundo fecha e devolve o foco', async () => {
    const { user } = setup(WEDNESDAY)
    await ready()
    await rowOf(MARCIA)
    menuButton(MARCIA).focus()
    pressQuestion()
    await user.click(helpDialog())
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(menuButton(MARCIA)).toHaveFocus()
  })

  it('aberta pelo botão "Atalhos", fecha e o foco volta para o botão', async () => {
    const { user } = setup(FRIDAY)
    await ready()
    await user.click(helpButton())
    await user.click(
      within(helpDialog()).getByRole('button', { name: 'Fechar' }),
    )
    expect(helpButton()).toHaveFocus()
  })

  it('aberta com ? com o foco no corpo, fecha e o foco vai para o botão "Atalhos"', async () => {
    const { user } = setup(FRIDAY)
    await ready()
    expect(document.body).toHaveFocus()
    pressQuestion()
    await user.click(
      within(helpDialog()).getByRole('button', { name: 'Fechar' }),
    )
    expect(helpButton()).toHaveFocus()
  })

  it('marcar ou desmarcar a caixa não fecha a ajuda', async () => {
    const { user } = setup(FRIDAY)
    await ready()
    pressQuestion()
    const box = within(helpDialog()).getByRole('checkbox', {
      name: 'Usar atalhos de teclado',
    })
    await user.click(box)
    expect(helpDialog()).toBeInTheDocument()
    await user.click(box)
    expect(helpDialog()).toBeInTheDocument()
  })
})

describe('onde os atalhos não valem (CA-184 a CA-188)', () => {
  it('na busca as teclas são do campo', async () => {
    const { user, changes } = setup(FRIDAY)
    await ready()
    await user.click(searchBox())
    await user.keyboard('t/?')
    expect(searchBox()).toHaveValue('t/?')
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(searchBox().selectionStart).toBe(1)
    await user.keyboard('{ArrowRight}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(changes.filter((c) => !c.replace)).toHaveLength(0)
    expect(screen.getByText('14 dez – 20 dez')).toBeInTheDocument()
    searchBox().blur()
    expectShortcutsWork()
  })

  it.each(['Profissional', 'Status'])(
    'no seletor "%s" nenhuma tecla vira atalho e nenhum evento sofre preventDefault',
    async (label) => {
      const { changes } = setup(FRIDAY)
      await ready()
      const select = screen.getByRole('combobox', { name: label })
      select.focus()
      const results = [
        press('ArrowLeft'),
        press('ArrowRight'),
        press('t'),
        press('/'),
        pressQuestion(),
      ]
      expect(results).toEqual([true, true, true, true, true])
      expect(select).toHaveFocus()
      expect(changes).toHaveLength(0)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      select.blur()
      expectShortcutsWork()
    },
  )

  it('com o menu ⋯ aberto os atalhos não valem e o menu continua', async () => {
    const { user, changes } = setup(WEDNESDAY)
    await ready()
    await rowOf(MARCIA)
    await user.click(menuButton(MARCIA))
    const items = screen.getAllByRole('menuitem')
    // "Confirmar" está desabilitado: o foco abre no primeiro habilitado.
    expect(screen.getByRole('menuitem', { name: 'Remarcar' })).toHaveFocus()
    const results = [
      press('ArrowLeft'),
      press('ArrowRight'),
      press('t'),
      press('/'),
      pressQuestion(),
    ]
    expect(results).toEqual([true, true, true, true, true])
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Remarcar' })).toHaveFocus()
    expect(changes).toHaveLength(0)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(searchBox()).not.toHaveFocus()
    // As teclas do menu seguem iguais: o próximo habilitado depois de "Remarcar".
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Cancelar' })).toHaveFocus()
    expect(items).toContain(document.activeElement)
    // Fechado o menu, os atalhos voltam.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expectShortcutsWork()
  })

  it('com o diálogo de cancelar aberto os atalhos não valem e Esc fecha', async () => {
    const { user, changes } = setup(FRIDAY)
    await ready()
    await choose(user, 'Paula Reis', 'Cancelar')
    const cancel = dialog('Cancelar a consulta?')
    const keep = within(cancel).getByRole('button', { name: 'Manter consulta' })
    expect(keep).toHaveFocus()
    const results = [
      press('ArrowLeft'),
      press('ArrowRight'),
      press('t'),
      press('/'),
      pressQuestion(),
    ]
    expect(results).toEqual([true, true, true, true, true])
    expect(cancel).toBeInTheDocument()
    expect(keep).toHaveFocus()
    expect(changes).toHaveLength(0)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expectShortcutsWork()
  })

  it.each(['Nova data', 'Horário'])(
    'com o modal "Remarcar consulta" aberto (foco em "%s") os atalhos não valem',
    async (label) => {
      const { user, changes } = setup(WEDNESDAY)
      await ready()
      await choose(user, MARCIA, 'Remarcar')
      const modal = dialog('Remarcar consulta')
      within(modal).getByLabelText(label).focus()
      const results = [
        press('ArrowLeft'),
        press('ArrowRight'),
        press('t'),
        press('/'),
        pressQuestion(),
      ]
      expect(results).toEqual([true, true, true, true, true])
      expect(screen.getAllByRole('dialog')).toHaveLength(1)
      expect(changes).toHaveLength(0)
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expectShortcutsWork()
    },
  )

  it('com a própria ajuda aberta, ? não abre um segundo painel e as teclas não valem', async () => {
    const { user, changes } = setup(FRIDAY)
    await ready()
    pressQuestion()
    const results = [
      press('ArrowLeft'),
      press('ArrowRight'),
      press('t'),
      press('/'),
      pressQuestion(),
    ]
    expect(results).toEqual([true, true, true, true, true])
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(changes).toHaveLength(0)
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expectShortcutsWork()
  })

  it('Ctrl, Alt e Meta com ← não trocam a semana nem sofrem preventDefault', async () => {
    const { changes } = setup(FRIDAY)
    await ready()
    expect(press('ArrowLeft', { altKey: true })).toBe(true)
    expect(press('ArrowLeft', { metaKey: true })).toBe(true)
    expect(press('t', { ctrlKey: true })).toBe(true)
    expect(press('ArrowRight', { shiftKey: true })).toBe(true)
    expect(changes).toHaveLength(0)
    expectShortcutsWork()
  })

  it('durante composição de texto nada acontece', async () => {
    const { changes } = setup(FRIDAY)
    await ready()
    expect(press('t', { isComposing: true })).toBe(true)
    expect(press('Process')).toBe(true)
    expect(changes).toHaveLength(0)
    expectShortcutsWork()
  })

  describe('faixa de dias (CA-188)', () => {
    it('← e → não trocam de semana, o foco fica na quarta e não há preventDefault', async () => {
      const { changes } = setup(FRIDAY)
      await ready()
      const wednesday = dayButton(/^Qua, 16 de dezembro/)
      wednesday.focus()
      expect(press('ArrowLeft')).toBe(true)
      expect(press('ArrowRight')).toBe(true)
      expect(changes).toHaveLength(0)
      expect(dayButton(/^Qua, 16 de dezembro/)).toHaveFocus()
      // Fora da faixa, as mesmas setas valem.
      wednesday.blur()
      expect(press('ArrowRight')).toBe(false)
    })

    it('T, / e ? continuam valendo', async () => {
      setup(WEDNESDAY)
      await ready()
      dayButton(/^Seg, 14 de dezembro/).focus()
      press('t')
      await waitFor(() =>
        expect(dayButton(/^Sex, (hoje, )?18 de dezembro/)).toHaveAttribute(
          'aria-pressed',
          'true',
        ),
      )
      dayButton(/^Seg, 14 de dezembro/).focus()
      press('/')
      expect(searchBox()).toHaveFocus()
    })

    it('? abre a ajuda', async () => {
      setup(FRIDAY)
      await ready()
      dayButton(/^Qua, 16 de dezembro/).focus()
      pressQuestion()
      expect(helpDialog()).toBeInTheDocument()
    })
  })
})

describe('foco depois de ←, → e T (CA-189)', () => {
  it('→ com o foco em "Próxima semana" mantém o foco no botão', async () => {
    setup(FRIDAY)
    await ready()
    const next = screen.getByRole('button', { name: 'Próxima semana' })
    next.focus()
    press('ArrowRight')
    await screen.findByText('21 dez – 27 dez')
    expect(next).toHaveFocus()
  })

  it('→ com o foco no ⋯ da Paula Reis leva o foco ao título do card do dia', async () => {
    setup(FRIDAY)
    await ready()
    await rowOf('Paula Reis')
    menuButton('Paula Reis').focus()
    press('ArrowRight')
    await screen.findByText('21 dez – 27 dez')
    const title = within(card()).getByRole('heading', { level: 2 })
    await waitFor(() => expect(title).toHaveFocus())
  })

  it('← com o foco em "Desfazer" some o aviso e o foco vai ao título do card', async () => {
    const gate = gatedApi()
    const user = userEvent.setup()
    setup(FRIDAY, { api: gate.api })
    await ready()
    await choose(user, 'Paula Reis', 'Cancelar')
    await user.click(
      within(dialog('Cancelar a consulta?')).getByRole('button', {
        name: 'Cancelar consulta',
      }),
    )
    await gate.succeed(0)
    await avisoCom('Consulta de Paula Reis cancelada.')
    const undo = screen.getByRole('button', {
      name: 'Desfazer cancelamento de Paula Reis',
    })
    undo.focus()
    press('ArrowLeft')
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /^Desfazer cancelamento/ }),
      ).not.toBeInTheDocument(),
    )
    const title = within(card()).getByRole('heading', { level: 2 })
    await waitFor(() => expect(title).toHaveFocus())
  })

  it.each([['ArrowRight'], ['ArrowLeft'], ['t']])(
    'com o foco no corpo da página, %s deixa o foco no corpo',
    async (key) => {
      setup({ ...FRIDAY, week: '2026-12-21', day: '2026-12-23' })
      await ready()
      expect(document.body).toHaveFocus()
      expect(press(key)).toBe(false)
      await waitFor(() => expect(card()).toBeInTheDocument())
      expect(document.body).toHaveFocus()
    },
  )
})

describe('anúncio na região aria-live existente (CA-190)', () => {
  it('→ e T anunciam o dia novo, sem criar região viva nem alerta', async () => {
    setup(FRIDAY)
    await ready()
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent(
        '2 consultas em sexta, 18 de dezembro',
      ),
    )
    const regions = document.querySelectorAll('[aria-live]').length
    press('ArrowRight')
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent(
        'Nenhuma consulta em segunda, 21 de dezembro',
      ),
    )
    press('t')
    await waitFor(() =>
      expect(liveRegion()).toHaveTextContent(
        '2 consultas em sexta, 18 de dezembro',
      ),
    )
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(regions)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('aviso da ação ao trocar de semana (CA-191)', () => {
  async function withCancelNotice() {
    const gate = gatedApi()
    const utils = setup(FRIDAY, { api: gate.api })
    await ready()
    await choose(utils.user, 'Paula Reis', 'Cancelar')
    await utils.user.click(
      within(dialog('Cancelar a consulta?')).getByRole('button', {
        name: 'Cancelar consulta',
      }),
    )
    await gate.succeed(0)
    await avisoCom('Consulta de Paula Reis cancelada.')
    return utils
  }

  it.each([['ArrowLeft'], ['ArrowRight']])(
    '%s tira o aviso e o botão "Desfazer"',
    async (key) => {
      await withCancelNotice()
      press(key)
      await waitFor(() =>
        expect(screen.getByRole('status')).not.toHaveTextContent(
          'Consulta de Paula Reis cancelada.',
        ),
      )
      expect(
        screen.queryByRole('button', { name: /^Desfazer cancelamento/ }),
      ).not.toBeInTheDocument()
    },
  )

  it('/ foca a busca e o aviso com "Desfazer" continua', async () => {
    await withCancelNotice()
    press('/')
    expect(searchBox()).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Consulta de Paula Reis cancelada.',
    )
    expect(
      screen.getByRole('button', {
        name: 'Desfazer cancelamento de Paula Reis',
      }),
    ).toBeInTheDocument()
  })
})

describe('painel de ajuda (CA-192)', () => {
  it('tem título, descrição, lista de 5 teclas, caixa marcada e "Fechar", nada mais', async () => {
    setup(FRIDAY)
    await ready()
    pressQuestion()
    const help = helpDialog()
    expect(help).toHaveAttribute('aria-modal', 'true')
    expect(
      within(help).getByRole('heading', { level: 2, name: HELP }),
    ).toBeInTheDocument()
    expect(help).toHaveAccessibleDescription(
      'Valem fora dos campos de texto e de escolha, com o menu ⋯ e os diálogos fechados.',
    )

    const terms = help.querySelectorAll('dl dt')
    const definitions = help.querySelectorAll('dl dd')
    expect(terms).toHaveLength(5)
    expect(definitions).toHaveLength(5)
    expect([...definitions].map((d) => d.textContent?.trim())).toEqual([
      'Semana anterior',
      'Próxima semana',
      'Ir para hoje',
      'Buscar paciente',
      'Abrir esta ajuda',
    ])
    terms.forEach((term) => expect(term.querySelector('kbd')).not.toBeNull())
    const kbds = [...help.querySelectorAll('kbd')]
    expect(kbds).toHaveLength(5)
    // O leitor de tela lê o termo sem o símbolo (escondido): só o nome.
    const arrows = within(help).getAllByRole('term').slice(0, 2)
    expect(arrows[0]).toHaveTextContent('←Seta para a esquerda')
    expect(arrows[1]).toHaveTextContent('→Seta para a direita')
    expect(arrows.map(spokenText)).toEqual([
      'Seta para a esquerda',
      'Seta para a direita',
    ])
    expect(kbds.slice(2).map((k) => k.textContent)).toEqual(['T', '/', '?'])
    expect(
      help.querySelector('kbd [aria-hidden="true"], kbd[aria-hidden="true"]'),
    ).not.toBeNull()

    const box = within(help).getByRole('checkbox', {
      name: 'Usar atalhos de teclado',
    })
    expect(box).toBeChecked()
    expect(box).toHaveAccessibleDescription(
      'Desligue se as teclas atrapalham o leitor de tela, o comando de voz ou outro programa. A escolha fica salva neste navegador.',
    )
    const controls = within(help).getAllByRole('button')
    expect(controls.map((c) => c.textContent)).toEqual(['Fechar'])
    expect(within(help).getAllByRole('checkbox')).toHaveLength(1)
    expect(within(help).queryByRole('textbox')).not.toBeInTheDocument()
  })
})

describe('botão "Atalhos" (CA-194)', () => {
  it('tem texto "?", nome "Atalhos de teclado" e aria-haspopup="dialog"', async () => {
    setup(FRIDAY)
    await ready()
    const button = helpButton()
    expect(button).toHaveTextContent(/^\?$/)
    expect(button).toHaveAttribute('aria-haspopup', 'dialog')
  })

  it('vem depois de "Próxima semana" e antes de "Nova consulta" e da faixa na ordem do Tab', async () => {
    const { user } = setup(FRIDAY)
    await ready()
    screen.getByRole('button', { name: 'Próxima semana' }).focus()
    await user.tab()
    expect(helpButton()).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Nova consulta' })).toHaveFocus()
    await user.tab()
    expect(dayButton(/^Seg, 14 de dezembro/)).toHaveFocus()
  })

  it('abre a ajuda com clique, Enter e Espaço', async () => {
    const { user } = setup(FRIDAY)
    await ready()
    await user.click(helpButton())
    expect(helpDialog()).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    helpButton().focus()
    await user.keyboard('{Enter}')
    expect(helpDialog()).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    helpButton().focus()
    await user.keyboard(' ')
    expect(helpDialog()).toBeInTheDocument()
  })
})

describe('desligar os atalhos (CA-195, CA-196)', () => {
  async function turnOff(user: ReturnType<typeof userEvent.setup>) {
    pressQuestion()
    await user.click(
      within(helpDialog()).getByRole('checkbox', {
        name: 'Usar atalhos de teclado',
      }),
    )
    await user.click(
      within(helpDialog()).getByRole('button', { name: 'Fechar' }),
    )
  }

  it('desligados, nenhuma tecla faz nada nem sofre preventDefault; o botão continua abrindo a ajuda', async () => {
    const { user, changes } = setup(FRIDAY)
    await ready()
    await turnOff(user)
    const before = changes.length
    const results = [
      press('ArrowLeft'),
      press('ArrowRight'),
      press('t'),
      press('/'),
      pressQuestion(),
    ]
    expect(results).toEqual([true, true, true, true, true])
    expect(changes).toHaveLength(before)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(searchBox()).not.toHaveFocus()

    await user.click(helpButton())
    expect(
      within(helpDialog()).getByRole('checkbox', {
        name: 'Usar atalhos de teclado',
      }),
    ).not.toBeChecked()
  })

  it('religando, → volta a trocar de semana na hora', async () => {
    const { user } = setup(FRIDAY)
    await ready()
    await turnOff(user)
    await user.click(helpButton())
    await user.click(
      within(helpDialog()).getByRole('checkbox', {
        name: 'Usar atalhos de teclado',
      }),
    )
    await user.click(
      within(helpDialog()).getByRole('button', { name: 'Fechar' }),
    )
    press('ArrowRight')
    expect(await screen.findByText('21 dez – 27 dez')).toBeInTheDocument()
  })

  it('a escolha vai para o localStorage e sai de lá ao religar', async () => {
    const { user } = setup(FRIDAY)
    await ready()
    await turnOff(user)
    expect(window.localStorage.getItem('agenda:atalhos')).toBe('desligados')
    await user.click(helpButton())
    await user.click(
      within(helpDialog()).getByRole('checkbox', {
        name: 'Usar atalhos de teclado',
      }),
    )
    expect(window.localStorage.getItem('agenda:atalhos')).toBeNull()
  })

  it('lembra entre visitas: com a chave gravada, abre desligado', async () => {
    window.localStorage.setItem('agenda:atalhos', 'desligados')
    const { changes } = setup(FRIDAY)
    await ready()
    expect(press('ArrowRight')).toBe(true)
    expect(changes).toHaveLength(0)
    await userEvent.click(helpButton())
    expect(
      within(helpDialog()).getByRole('checkbox', {
        name: 'Usar atalhos de teclado',
      }),
    ).not.toBeChecked()
  })

  it('com localStorage que lança erro, abre ligado, desliga até recarregar e não mostra erro', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    const { user, changes } = setup(FRIDAY)
    await ready()
    expect(press('ArrowRight')).toBe(false)
    await screen.findByText('21 dez – 27 dez')
    await user.click(helpButton())
    await user.click(
      within(helpDialog()).getByRole('checkbox', {
        name: 'Usar atalhos de teclado',
      }),
    )
    await user.click(
      within(helpDialog()).getByRole('button', { name: 'Fechar' }),
    )
    const before = changes.length
    expect(press('ArrowRight')).toBe(true)
    expect(changes).toHaveLength(before)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
