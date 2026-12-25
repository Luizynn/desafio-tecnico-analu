/**
 * Aviso no topo da agenda dizendo qual API ela usa (D-81). Mesmo lugar e mesmo
 * estilo do aviso da simulação de falhas, antes dele e antes do título. O
 * texto sai de `apiNoticeText` (`lib/api-config.ts`).
 *
 * Só texto: não é região viva, não tem link nem botão e não entra na ordem do
 * Tab (D-81, item 5), para não mudar o foco nem os anúncios das histórias
 * anteriores. No modo fake com endereço vazio, não desenha nada (item 6).
 */
import { apiNoticeText, type ApiConfig } from '@/lib/api-config'

interface ApiModeNoticeProps {
  readonly config: ApiConfig
  /** Fuso que a API devolveu para a clínica; `null` enquanto não chega. */
  readonly clinicTimeZone: string | null
}

export function ApiModeNotice({ config, clinicTimeZone }: ApiModeNoticeProps) {
  const text = apiNoticeText(config, clinicTimeZone)
  if (text === null) return null
  // `wrap-anywhere`: um endereço longo quebra a 320 px em vez de criar
  // rolagem horizontal.
  return (
    <p className="mb-4 rounded-control border border-amber-line bg-amber-soft px-3.5 py-2 text-amber wrap-anywhere">
      {text}
    </p>
  )
}
