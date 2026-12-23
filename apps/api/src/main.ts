/** Sobe o servidor HTTP com o Bun. Porta em `PORT` (padrão 3001, ao lado do front na 3000). */
import { app } from './adapters/inbound/http/app'

const port = Number(process.env.PORT ?? 3001)

export default { port, fetch: app.fetch }
