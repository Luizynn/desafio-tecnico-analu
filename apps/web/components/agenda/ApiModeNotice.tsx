/**
 * Aviso no topo da agenda dizendo qual API ela usa (D-81). Mesmo lugar e mesmo
 * estilo do aviso da simulação de falhas, antes dele e antes do título. O
 * texto sai de `apiNoticeText` (`lib/api-config.ts`), com as frases do fuso
 * e do relógio da API no mesmo parágrafo.
 *
 * Só texto: não é região viva, não tem link nem botão e não entra na ordem do
 * Tab (D-81, item 5), para não mudar o foco nem os anúncios das histórias
 * anteriores. No modo fake com endereço vazio, não desenha nada (item 6).
 */
import {
  apiNoticeText,
  type ApiConfig,
  type ClinicNoticeInfo,
} from '@/lib/api-config'

interface ApiModeNoticeProps {
  readonly config: ApiConfig
  /** Fuso e relógio que a API devolveu para a clínica; `null` enquanto não chegam. */
  readonly clinic: ClinicNoticeInfo | null
  /** O "agora" da tela, para comparar com o relógio da API (D-83, item 4). */
  readonly browserNow: Date
}

export function ApiModeNotice({
  config,
  clinic,
  browserNow,
}: ApiModeNoticeProps) {
  const text = apiNoticeText(config, clinic, browserNow)
  if (text === null) return null
  // `wrap-anywhere`: um endereço longo quebra a 320 px em vez de criar
  // rolagem horizontal.
  return (
    <p className="mb-4 rounded-control border border-amber-line bg-amber-soft px-3.5 py-2 text-amber wrap-anywhere">
      {text}
    </p>
  )
}
