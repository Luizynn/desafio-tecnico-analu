'use client'

/**
 * Painel de ajuda dos atalhos (D-41; história 05, seção 3, "Painel de ajuda").
 * Usa o casco `ModalDialog` sem mudanças. O foco começa em "Fechar", o
 * controle que não muda nada: um Espaço por engano não desliga os atalhos.
 */
import { useId, useRef, type ReactNode } from 'react'
import type { AgendaView } from '@/lib/url-state'
import { ModalDialog } from './ModalDialog'
import { secondaryButtonClass } from './styles'

const kbdClass =
  'inline-flex min-w-7 items-center justify-center rounded-tag border border-line-strong bg-surface px-1.5 font-mono text-body-sm'

interface ShortcutItem {
  /** Conteúdo do `<kbd>`. */
  readonly keyLabel: ReactNode
  /** Nome falado, quando o símbolo não serve ao leitor de tela. */
  readonly spokenKey?: string
  readonly description: string
}

/**
 * Lista na ordem da D-41, item 3, com os textos de cada visão (D-52, item 6).
 * A grade de horários navega por semana e usa os textos da semana (D-68,
 * item 4).
 */
function shortcutItems(view: AgendaView): readonly ShortcutItem[] {
  const month = view === 'month'
  return [
    {
      keyLabel: '←',
      spokenKey: 'Seta para a esquerda',
      description: month ? 'Mês anterior' : 'Semana anterior',
    },
    {
      keyLabel: '→',
      spokenKey: 'Seta para a direita',
      description: month ? 'Próximo mês' : 'Próxima semana',
    },
    { keyLabel: 'T', description: 'Ir para hoje' },
    {
      keyLabel: '/',
      description: month
        ? 'Buscar paciente, na visão da semana'
        : 'Buscar paciente',
    },
    { keyLabel: '?', description: 'Abrir esta ajuda' },
  ]
}

interface ShortcutsHelpDialogProps {
  readonly shortcutsEnabled: boolean
  readonly onShortcutsEnabledChange: (enabled: boolean) => void
  /** Visão da tela: muda o texto de ←, → e / (D-52, item 6). */
  readonly view?: AgendaView
  /** "Fechar", Esc ou clique no fundo. */
  readonly onClose: () => void
}

export function ShortcutsHelpDialog({
  shortcutsEnabled,
  onShortcutsEnabledChange,
  view = 'week',
  onClose,
}: ShortcutsHelpDialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const hintId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={descriptionId}
      initialFocusRef={closeRef}
      onDismiss={onClose}
    >
      <h2 id={titleId} className="text-title-sm font-semibold">
        Atalhos de teclado
      </h2>
      <p id={descriptionId} className="text-body text-ink-2">
        Valem fora dos campos de texto e de escolha, com o menu ⋯ e os diálogos
        fechados.
      </p>

      <dl className="flex flex-col gap-2">
        {shortcutItems(view).map((item) => (
          <div key={item.description} className="flex items-center gap-3">
            <dt className="w-10 shrink-0">
              {item.spokenKey ? (
                // O símbolo fica escondido do leitor de tela, que lê o nome.
                <kbd className={kbdClass}>
                  <span aria-hidden="true">{item.keyLabel}</span>
                  <span className="sr-only">{item.spokenKey}</span>
                </kbd>
              ) : (
                <kbd className={kbdClass}>{item.keyLabel}</kbd>
              )}
            </dt>
            <dd className="text-body">{item.description}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-1">
        <label className="flex min-h-touch cursor-pointer items-center gap-2.5 font-medium">
          <input
            type="checkbox"
            className="size-4 shrink-0 accent-ink"
            checked={shortcutsEnabled}
            aria-describedby={hintId}
            onChange={(event) => onShortcutsEnabledChange(event.target.checked)}
          />
          <span>Usar atalhos de teclado</span>
        </label>
        <p id={hintId} className="text-body-sm text-ink-2">
          Desligue se as teclas atrapalham o leitor de tela, o comando de voz ou
          outro programa. A escolha fica salva neste navegador.
        </p>
      </div>

      <div className="flex flex-col-reverse gap-2 desktop:flex-row desktop:justify-end">
        <button
          ref={closeRef}
          type="button"
          className={secondaryButtonClass}
          onClick={onClose}
        >
          Fechar
        </button>
      </div>
    </ModalDialog>
  )
}
