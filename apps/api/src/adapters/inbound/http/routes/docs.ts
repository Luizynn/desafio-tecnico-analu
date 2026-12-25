/**
 * GET /openapi.json e GET /docs (API-D-23). O documento é montado uma vez, na
 * criação das rotas; não depende de banco nem de relógio.
 */
import { Hono } from 'hono'
import { createOpenApiDocument } from '../openapi'

/**
 * Swagger UI por CDN (lê OpenAPI 3.1), numa versão exata e com `integrity`:
 * o navegador só executa o arquivo se ele for o mesmo que foi conferido. A
 * página só aponta para `/openapi.json`; se o CDN não carregar, mostra o link
 * para o documento. Ao trocar de versão, recalcule os hashes do pacote do npm
 * (`openssl dgst -sha384 -binary <arquivo> | openssl base64 -A`).
 */
const SWAGGER_UI = 'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0'
const SWAGGER_UI_CSS_SRI =
  'sha384-z/AtSaOHGn5MJ5auAHXUypohywlIWLBZo1jeGmhdpVIbCnFhxAH92cwdV41oyINc'
const SWAGGER_UI_JS_SRI =
  'sha384-fUpRgC19yPykTqzdrUbdAg8NTiu16NEKf9U12J+IJWCg8/1mEI8f2+PEIz60Wyd+'

const DOCS_PAGE = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Documentação da API · motor de disponibilidade de agenda</title>
    <link
      rel="stylesheet"
      href="${SWAGGER_UI}/swagger-ui.css"
      integrity="${SWAGGER_UI_CSS_SRI}"
      crossorigin="anonymous"
    />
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
      integrity="${SWAGGER_UI_JS_SRI}"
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
