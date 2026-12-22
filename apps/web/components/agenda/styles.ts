/**
 * Classes repetidas entre componentes da agenda. Strings completas, para o
 * Tailwind encontrar as classes no código.
 */

/** Botão secundário: "Hoje", "Limpar filtros", "Tentar de novo". */
export const secondaryButtonClass =
  'inline-flex h-touch items-center justify-center rounded-control border border-line bg-card px-3.5 font-medium hover:bg-line-2 desktop:h-button'

/** Rótulo em caixa alta (eyebrow, rótulo dos filtros). */
export const eyebrowClass = 'font-mono text-eyebrow uppercase text-muted'

/** Campo de formulário (filtros e modal de remarcar): 44px no celular. */
export const fieldClass =
  'h-touch w-full rounded-control border border-line-strong bg-card px-2.5 text-body hover:border-ink-2 desktop:h-control'

/** Botão principal: "Salvar nova data" (docs/design/dialogos.md). */
export const primaryButtonClass =
  'inline-flex h-touch items-center justify-center rounded-control bg-ink px-3.5 font-medium text-white hover:bg-ink-2 aria-disabled:cursor-not-allowed aria-disabled:hover:bg-ink desktop:h-button'

/** Botão destrutivo: "Cancelar consulta" (branco sobre vermelho, 6,57:1). */
export const destructiveButtonClass =
  'inline-flex h-touch items-center justify-center gap-1.5 rounded-control bg-red px-3.5 font-medium text-white hover:bg-red/90 desktop:h-button'
