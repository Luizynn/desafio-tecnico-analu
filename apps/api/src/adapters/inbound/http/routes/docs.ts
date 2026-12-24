/**
 * GET /openapi.json e GET /docs (API-D-23). O documento é montado uma vez, na
 * criação das rotas; não depende de banco nem de relógio.
 */
import { Hono } from 'hono'
import { createOpenApiDocument } from '../openapi'

/**
 * Swagger UI por CDN, na versão 5 (lê OpenAPI 3.1). A página só aponta para
 * `/openapi.json`; se o CDN não carregar, mostra o link para o documento.
 */
const SWAGGER_UI = 'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5'

const DOCS_PAGE = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Documentação da API · motor de disponibilidade de agenda</title>
    <link rel="stylesheet" href="${SWAGGER_UI}/swagger-ui.css" />
  </head>
  <body>
    <p id="fallback" hidden>
      Não foi possível carregar o Swagger UI. O documento está em
      <a href="/openapi.json">/openapi.json</a>.
    </p>
    <noscript>
      Esta página precisa de JavaScript. O documento está em
      <a href="/openapi.json">/openapi.json</a>.
    </noscript>
    <div id="swagger-ui"></div>
    <script
      src="${SWAGGER_UI}/swagger-ui-bundle.js"
      crossorigin="anonymous"
      onerror="document.getElementById('fallback').hidden = false"
    ></script>
    <script>
      if (window.SwaggerUIBundle)
        window.ui = SwaggerUIBundle({ url: '/openapi.json', dom_id: '#swagger-ui' })
    </script>
  </body>
</html>
`

export function docsRoutes(): Hono {
  const routes = new Hono()
  const document = createOpenApiDocument()

  routes.get('/openapi.json', (c) => c.json(document))
  routes.get('/docs', (c) => c.html(DOCS_PAGE))

  return routes
}
