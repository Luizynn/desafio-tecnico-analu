/**
 * Fonte do instante atual (API-D-02). Casos de uso e domínio recebem o "agora"
 * por aqui, nunca de `new Date()` ou `Date.now()`, para que os testes e a
 * demonstração (API-D-20) possam fixar o tempo.
 */
export interface Clock {
  /** Devolve um `Date` novo a cada chamada; quem recebe pode alterá-lo. */
  now(): Date
}
