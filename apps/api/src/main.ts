/** Sobe o servidor HTTP com o Bun. Porta em `PORT` (padrão 3001, ao lado do front na 3000). */
import { app } from './adapters/inbound/http/app'
import { createClockFromEnv } from './adapters/outbound/clock'

// Montado já na partida para que um `API_NOW` inválido derrube o servidor
// antes de atender qualquer pedido (API-D-20). As rotas passam a usá-lo nas
// próximas fases.
const clock = createClockFromEnv(process.env)

const port = Number(process.env.PORT ?? 3001)

console.log(
  process.env.API_NOW
    ? `Relógio fixo em ${clock.now().toISOString()} (API_NOW)`
    : `Relógio real, agora ${clock.now().toISOString()}`,
)

export default { port, fetch: app.fetch }
