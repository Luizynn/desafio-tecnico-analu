/**
 * Relógio injetável.
 *
 * Regras e componentes nunca perguntam a hora sozinhos: recebem um `Clock` (ou
 * o `now` já calculado). Nos testes, basta passar `() => new Date('...')` para
 * congelar o tempo.
 */
export type Clock = () => Date

/**
 * Relógio real do sistema. Este é o ÚNICO lugar do projeto onde `new Date()`
 * sem argumento é permitido; qualquer outro código recebe o relógio de fora.
 */
export const systemClock: Clock = () => new Date()
