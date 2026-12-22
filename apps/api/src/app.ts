/**
 * API do motor de disponibilidade de agenda (desafio de backend da Analu).
 *
 * Por enquanto só o esqueleto: o app Hono separado do servidor, para os testes
 * chamarem as rotas com `app.request()` sem abrir porta. As rotas do desafio
 * (`GET /professionals/:id/availability`, `POST /appointments` e
 * `DELETE /appointments/:id`) entram aqui, e as regras ficam em funções puras
 * fora do HTTP.
 */
import { Hono } from 'hono'

export const app = new Hono()

app.get('/health', (c) => c.json({ ok: true }))
