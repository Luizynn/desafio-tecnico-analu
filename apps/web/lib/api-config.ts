/**
 * Escolha entre a API fake e a API real (D-80) e os textos do aviso de modo
 * (D-81).
 *
 * As variáveis `NEXT_PUBLIC_...` entram no código na hora do `next dev` ou do
 * `next build`: o Next troca cada `process.env.NEXT_PUBLIC_X` escrito por
 * inteiro pelo valor. Por isso o acesso é literal e fica só aqui; trocar o
 * valor pede reiniciar o `dev` ou outro build (D-80, item 5).
 */
import { CLINIC_TIME_ZONE } from './clinic-time'
import { trimTrailingSlashes } from './http-api'

/** A clínica do seed do backend, quando `NEXT_PUBLIC_CLINIC_ID` não vem. */
export const DEFAULT_CLINIC_ID = '11111111-1111-4111-8111-111111111111'

export type ApiConfig =
  /** `invalidUrl` é o valor recusado, para o aviso; `null` sem endereço. */
  | { readonly mode: 'fake'; readonly invalidUrl: string | null }
  /** `baseUrl` sem barra final. */
  | {
      readonly mode: 'http'
      readonly baseUrl: string
      readonly clinicId: string
    }

/** Lê as variáveis na hora da chamada. */
export function readApiConfig(): ApiConfig {
  return parseApiConfig(
    process.env.NEXT_PUBLIC_API_URL,
    process.env.NEXT_PUBLIC_CLINIC_ID,
  )
}

/**
 * A regra da D-80, sem `process.env`: sem endereço (ausente, vazio ou só
 * espaços), a fake; `http://` ou `https://` válido, a API real; qualquer outro
 * valor, a fake com o valor para o aviso, para nunca cair nela em silêncio.
 */
export function parseApiConfig(
  rawUrl: string | undefined,
  rawClinicId: string | undefined,
): ApiConfig {
  const url = rawUrl?.trim() ?? ''
  if (url === '') return { mode: 'fake', invalidUrl: null }
  if (!isHttpUrl(url)) return { mode: 'fake', invalidUrl: url }
  // A tela não confere o formato do id: um id errado dá 404 na API e vira
  // erro de carga (D-80, item 4).
  const clinicId = rawClinicId?.trim() || DEFAULT_CLINIC_ID
  return { mode: 'http', baseUrl: trimTrailingSlashes(url), clinicId }
}

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    // Texto que não é URL.
    return false
  }
}

/**
 * O texto do aviso de modo (D-81), ou `null` quando não há aviso (modo fake
 * sem endereço). `clinicTimeZone` é o fuso que a API devolveu, ou `null`
 * enquanto ele não chega: com a clínica em outro fuso, o aviso do modo API
 * ganha a frase do item 3.
 */
export function apiNoticeText(
  config: ApiConfig,
  clinicTimeZone: string | null,
): string | null {
  if (config.mode === 'fake') {
    return config.invalidUrl === null
      ? null
      : invalidApiUrlNotice(config.invalidUrl)
  }
  const notice = apiModeNotice(config.baseUrl)
  if (clinicTimeZone === null || clinicTimeZone === CLINIC_TIME_ZONE) {
    return notice
  }
  return `${notice} ${clinicTimeZoneNotice(clinicTimeZone)}`
}

/** Aviso do modo API (D-81, item 1). */
export function apiModeNotice(baseUrl: string): string {
  return `Dados da API em ${baseUrl}. As mudanças ficam salvas no banco.`
}

/** Aviso de endereço recusado (D-81, item 2). */
export function invalidApiUrlNotice(value: string): string {
  return `Endereço da API inválido (${value}). A agenda usa os dados de exemplo.`
}

/** Frase que o aviso de modo ganha com a clínica em outro fuso (D-81, item 3). */
export function clinicTimeZoneNotice(timeZone: string): string {
  return `A clínica da API está no fuso ${timeZone}. A agenda só funciona no fuso de São Paulo.`
}

/**
 * Frase da D-83, item 4, quando o relógio da API e o do navegador diferem em
 * mais de 5 minutos, ou `null`. Assinatura para R-T11.
 */
export function clockDriftNotice(
  apiNow: string,
  browserNow: Date,
): string | null {
  throw new Error(
    `R-T11: não implementado (${apiNow}, ${browserNow.getTime()})`,
  )
}
