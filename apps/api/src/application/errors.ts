/**
 * Erros da aplicação que os adaptadores precisam lançar. Ficam aqui para os
 * casos de uso os reconhecerem sem conhecer adapter nenhum (API-D-02).
 */

/**
 * A consulta se sobrepõe a outra ativa do mesmo profissional (API-D-04). É o
 * que o caso de uso de marcar traduz em `SLOT_TAKEN`.
 */
export class AppointmentConflictError extends Error {
  override readonly name = 'AppointmentConflictError'

  constructor(options?: ErrorOptions) {
    super('O horário se sobrepõe a outra consulta marcada.', options)
  }
}
