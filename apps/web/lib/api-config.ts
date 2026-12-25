/**
 * Escolha entre a API fake e a API real (D-80). Só a assinatura: tarefa R-T5.
 */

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

export function readApiConfig(): ApiConfig {
  throw new Error('Não implementado')
}
