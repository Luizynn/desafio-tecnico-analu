/**
 * GET /openapi.json e GET /docs (B5-T5, bônus 3). API-CA-46; API-D-15, 16 e 23.
 *
 * Contrato para o engenheiro (B5-T6):
 * - os caminhos usam a forma do OpenAPI (`/professionals/{id}/availability`,
 *   `/appointments`, `/appointments/{id}`);
 * - os códigos de erro de cada resposta aparecem em `enum` ou `const` de
 *   `error.code`, só os daquele status naquela rota (`SERVICE_NOT_FOUND`, do
 *   bônus 2, é aceito a mais nos 404 do GET e do POST);
 * - os limites de tamanho dos textos saem dos schemas Zod da validação.
 *
 * `$ref`, `allOf`, `anyOf`, `oneOf` e tipos com `null` são aceitos: os testes
 * não dependem de como o documento organiza os schemas. Parâmetros, campos,
 * rotas e status a mais também são aceitos.
 */
import { describe, expect, it } from 'bun:test'
import { Validator } from '@seriousme/openapi-schema-validator'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
import { testRepositories } from '../../../support/application'
import { NOW } from '../../../support/fixtures'

interface Schema {
  $ref?: string
  type?: string | string[]
  properties?: Record<string, Schema>
  required?: string[]
  items?: Schema
  enum?: unknown[]
  const?: unknown
  minLength?: number
  maxLength?: number
  allOf?: Schema[]
  anyOf?: Schema[]
  oneOf?: Schema[]
}

interface Content {
  'application/json'?: { schema?: Schema }
}

interface Parameter {
  $ref?: string
  name: string
  in: string
  required?: boolean
  schema?: Schema
}

interface ResponseObject {
  $ref?: string
  headers?: Record<string, unknown>
  content?: Content
}

interface RequestBody {
  $ref?: string
  required?: boolean
  content?: Content
}

interface Operation {
  parameters?: Parameter[]
  requestBody?: RequestBody
  responses?: Record<string, ResponseObject>
}

type Method = 'get' | 'post' | 'delete'

type PathItem = Partial<Record<Method, Operation>> & {
  parameters?: Parameter[]
}

interface OpenApiDocument {
  openapi: string
  paths: Record<string, PathItem>
}

const AVAILABILITY = '/professionals/{id}/availability'
const APPOINTMENTS = '/appointments'
const APPOINTMENT = '/appointments/{id}'

const app = createApp({
  repositories: testRepositories(),
  clock: createFixedClock(new Date(NOW)),
})

async function getDocument(): Promise<OpenApiDocument> {
  const response = await app.request('/openapi.json')
  expect(response.status).toBe(200)
  return (await response.json()) as OpenApiDocument
}

/** Segue o `$ref` local (`#/components/...`) até chegar no objeto. */
function resolve<T extends object>(document: OpenApiDocument, node: T): T {
  const ref = (node as { $ref?: string }).$ref
  if (ref === undefined) return node
  let target: unknown = document
  for (const part of ref.replace(/^#\//, '').split('/')) {
    const key = part.replaceAll('~1', '/').replaceAll('~0', '~')
    target = (target as Record<string, unknown> | undefined)?.[key]
  }
  if (target === undefined) throw new Error(`$ref sem destino: ${ref}`)
  return resolve(document, target as T)
}

/** O schema e todos os que ele combina, já sem `$ref`. */
function variants(document: OpenApiDocument, schema: Schema): Schema[] {
  const resolved = resolve(document, schema)
  const parts = [
    ...(resolved.allOf ?? []),
    ...(resolved.anyOf ?? []),
    ...(resolved.oneOf ?? []),
  ]
  return [resolved, ...parts.flatMap((part) => variants(document, part))]
}

/** Os schemas de um campo, em qualquer das combinações. */
function field(
  document: OpenApiDocument,
  schemas: Schema[],
  name: string,
): Schema[] {
  return schemas.flatMap((schema) => {
    const property = schema.properties?.[name]
    return property ? variants(document, property) : []
  })
}

function items(document: OpenApiDocument, schemas: Schema[]): Schema[] {
  return schemas.flatMap((schema) =>
    schema.items ? variants(document, schema.items) : [],
  )
}

const propertyNames = (schemas: Schema[]) =>
  schemas.flatMap((schema) => Object.keys(schema.properties ?? {}))

const requiredNames = (schemas: Schema[]) =>
  schemas.flatMap((schema) => schema.required ?? [])

function operation(
  document: OpenApiDocument,
  path: string,
  method: Method,
): Operation {
  const found = document.paths[path]?.[method]
  if (!found) throw new Error(`Falta ${method.toUpperCase()} ${path}`)
  return found
}

/** Parâmetros do caminho e da operação juntos, como o OpenAPI permite. */
function parameters(
  document: OpenApiDocument,
  path: string,
  method: Method,
): Parameter[] {
  return [
    ...(document.paths[path]?.parameters ?? []),
    ...(operation(document, path, method).parameters ?? []),
  ].map((parameter) => resolve(document, parameter))
}

function response(
  document: OpenApiDocument,
  path: string,
  method: Method,
  status: number,
): ResponseObject {
  const found = operation(document, path, method).responses?.[String(status)]
  if (!found) {
    throw new Error(`Falta ${status} em ${method.toUpperCase()} ${path}`)
  }
  return resolve(document, found)
}

function jsonSchema(
  document: OpenApiDocument,
  body: { content?: Content },
): Schema[] {
  const schema = body.content?.['application/json']?.schema
  if (!schema) throw new Error('Falta o schema de application/json')
  return variants(document, schema)
}

function requestSchema(
  document: OpenApiDocument,
  path: string,
  method: Method,
): { required: boolean; schema: Schema[] } {
  const body = operation(document, path, method).requestBody
  if (!body) throw new Error(`Falta o corpo de ${method.toUpperCase()} ${path}`)
  const resolved = resolve(document, body)
  return {
    required: resolved.required === true,
    schema: jsonSchema(document, resolved),
  }
}

/** Todos os `$ref` do documento, onde quer que estejam. */
function references(node: unknown): string[] {
  if (typeof node !== 'object' || node === null) return []
  return Object.entries(node).flatMap(([key, value]) =>
    key === '$ref' && typeof value === 'string' ? [value] : references(value),
  )
}

describe('GET /openapi.json', () => {
  it('responde 200 com JSON', async () => {
    const result = await app.request('/openapi.json')

    expect(result.status).toBe(200)
    expect(result.headers.get('content-type')).toContain('application/json')
  })

  it('declara a versão 3.1 do OpenAPI', async () => {
    const document = await getDocument()

    expect(document.openapi).toMatch(/^3\.1\.\d+$/)
  })

  it('é um documento OpenAPI válido', async () => {
    const document = await getDocument()

    // O validador altera o objeto que recebe.
    const result = await new Validator().validate(
      structuredClone(document) as unknown as Record<string, unknown>,
    )

    expect(result.errors ?? []).toEqual([])
    expect(result.valid).toBe(true)
  })

  it('não tem $ref apontando para o que não existe', async () => {
    const document = await getDocument()

    for (const $ref of references(document)) {
      expect(() => resolve(document, { $ref })).not.toThrow()
    }
  })

  it.each([
    ['get', AVAILABILITY],
    ['post', APPOINTMENTS],
    ['delete', APPOINTMENT],
  ] as const)('descreve %s %s', async (method, path) => {
    const document = await getDocument()

    expect(document.paths[path]?.[method]).toBeDefined()
  })
})

describe('parâmetros no documento', () => {
  it.each([
    ['get', AVAILABILITY, 'path', 'id'],
    ['get', AVAILABILITY, 'query', 'from'],
    ['get', AVAILABILITY, 'query', 'to'],
    ['delete', APPOINTMENT, 'path', 'id'],
  ] as const)(
    '%s %s exige o parâmetro de %s "%s"',
    async (method, path, location, name) => {
      const document = await getDocument()

      const parameter = parameters(document, path, method).find(
        (candidate) => candidate.in === location && candidate.name === name,
      )

      expect(parameter?.required).toBe(true)
      expect(
        variants(document, parameter?.schema ?? {}).map((s) => s.type),
      ).toContain('string')
    },
  )

  it('só from e to são obrigatórios na query da disponibilidade', async () => {
    const document = await getDocument()

    const required = parameters(document, AVAILABILITY, 'get')
      .filter((p) => p.in === 'query' && p.required === true)
      .map((p) => p.name)

    expect(required.sort()).toEqual(['from', 'to'])
  })

  it('a disponibilidade aceita serviceId opcional na query (API-D-21)', async () => {
    const document = await getDocument()

    const serviceId = parameters(document, AVAILABILITY, 'get').find(
      (p) => p.in === 'query' && p.name === 'serviceId',
    )

    expect(serviceId).toBeDefined()
    expect(serviceId?.required).not.toBe(true)
  })
})

describe('corpos dos pedidos no documento', () => {
  it('o POST exige um corpo com professionalId, start e patientName', async () => {
    const document = await getDocument()

    const body = requestSchema(document, APPOINTMENTS, 'post')

    expect(body.required).toBe(true)
    for (const name of ['professionalId', 'start', 'patientName']) {
      expect(requiredNames(body.schema)).toContain(name)
      expect(field(document, body.schema, name).map((s) => s.type)).toContain(
        'string',
      )
    }
  })

  it('o POST não exige serviceId nem override', async () => {
    const document = await getDocument()

    const required = requiredNames(
      requestSchema(document, APPOINTMENTS, 'post').schema,
    )

    expect(required).not.toContain('serviceId')
    expect(required).not.toContain('override')
  })

  it('o POST aceita serviceId opcional no corpo (API-D-21)', async () => {
    const document = await getDocument()

    const body = requestSchema(document, APPOINTMENTS, 'post')

    expect(
      field(document, body.schema, 'serviceId').map((s) => s.type),
    ).toContain('string')
  })

  it('o POST limita patientName a 120 caracteres', async () => {
    const document = await getDocument()

    const { schema } = requestSchema(document, APPOINTMENTS, 'post')
    const patientName = field(document, schema, 'patientName')

    expect(patientName.map((s) => s.maxLength)).toContain(120)
    expect(patientName.map((s) => s.minLength)).toContain(1)
  })

  it('o DELETE exige um corpo com reason de 3 a 200 caracteres', async () => {
    const document = await getDocument()

    const body = requestSchema(document, APPOINTMENT, 'delete')
    const reason = field(document, body.schema, 'reason')

    expect(body.required).toBe(true)
    expect(requiredNames(body.schema)).toContain('reason')
    expect(reason.map((s) => s.minLength)).toContain(3)
    expect(reason.map((s) => s.maxLength)).toContain(200)
  })
})

describe('encaixe no documento (API-D-22)', () => {
  const types = (schemas: Schema[]) => schemas.flatMap((s) => s.type ?? [])

  it('o POST descreve override como objeto com reason obrigatório', async () => {
    const document = await getDocument()

    const body = requestSchema(document, APPOINTMENTS, 'post')
    const override = field(document, body.schema, 'override')

    expect(types(override)).toContain('object')
    expect(requiredNames(override)).toContain('reason')
    expect(types(field(document, override, 'reason'))).toContain('string')
  })

  it('o POST limita override.reason de 3 a 200 caracteres', async () => {
    const document = await getDocument()

    const body = requestSchema(document, APPOINTMENTS, 'post')
    const reason = field(
      document,
      field(document, body.schema, 'override'),
      'reason',
    )

    expect(reason.map((s) => s.minLength)).toContain(3)
    expect(reason.map((s) => s.maxLength)).toContain(200)
  })

  it.each([
    ['post', APPOINTMENTS, 201],
    ['delete', APPOINTMENT, 200],
  ] as const)(
    '%s %s descreve override nulável com reason, overriddenRules e at',
    async (method, path, status) => {
      const document = await getDocument()

      const body = jsonSchema(
        document,
        response(document, path, method, status),
      )
      const override = field(document, body, 'override')
      const rules = field(document, override, 'overriddenRules')

      expect(types(override)).toEqual(
        expect.arrayContaining(['object', 'null']),
      )
      expect(requiredNames(override)).toEqual(
        expect.arrayContaining(['reason', 'overriddenRules', 'at']),
      )
      expect(types(field(document, override, 'reason'))).toContain('string')
      expect(types(field(document, override, 'at'))).toContain('string')
      expect(types(rules)).toContain('array')
      expect(types(items(document, rules))).toContain('string')
    },
  )
})

describe('respostas de sucesso no documento', () => {
  it('o GET responde 200 com os dias e os slots', async () => {
    const document = await getDocument()

    const body = jsonSchema(
      document,
      response(document, AVAILABILITY, 'get', 200),
    )
    const days = items(document, field(document, body, 'days'))
    const slots = items(document, field(document, days, 'slots'))

    expect(propertyNames(body)).toEqual(
      expect.arrayContaining([
        'professionalId',
        'timeZone',
        'durationMinutes',
        'from',
        'to',
        'days',
      ]),
    )
    expect(propertyNames(days)).toEqual(
      expect.arrayContaining(['date', 'weekday', 'slots']),
    )
    expect(propertyNames(slots)).toEqual(
      expect.arrayContaining(['time', 'start', 'end']),
    )
  })

  it.each([
    ['post', APPOINTMENTS, 201],
    ['delete', APPOINTMENT, 200],
  ] as const)(
    '%s %s responde %d com a consulta completa',
    async (method, path, status) => {
      const document = await getDocument()

      const body = jsonSchema(
        document,
        response(document, path, method, status),
      )

      expect(propertyNames(body)).toEqual(
        expect.arrayContaining([
          'id',
          'professionalId',
          'patientName',
          'start',
          'end',
          'durationMinutes',
          'serviceId',
          'status',
          'cancelledAt',
          'cancellationReason',
          'override',
        ]),
      )
    },
  )

  it('o 201 do POST declara o cabeçalho Location', async () => {
    const document = await getDocument()

    const created = response(document, APPOINTMENTS, 'post', 201)

    expect(Object.keys(created.headers ?? {})).toContain('Location')
  })
})

interface ErrorCase {
  method: Method
  path: string
  status: number
  codes: string[]
  optional?: string[]
}

const ERROR_CASES: ErrorCase[] = [
  {
    method: 'get',
    path: AVAILABILITY,
    status: 400,
    codes: ['VALIDATION_ERROR'],
  },
  {
    method: 'get',
    path: AVAILABILITY,
    status: 404,
    codes: ['PROFESSIONAL_NOT_FOUND', 'SERVICE_NOT_FOUND'],
  },
  {
    method: 'get',
    path: AVAILABILITY,
    status: 500,
    codes: ['INTERNAL_ERROR'],
  },
  {
    method: 'post',
    path: APPOINTMENTS,
    status: 400,
    codes: ['VALIDATION_ERROR'],
  },
  {
    method: 'post',
    path: APPOINTMENTS,
    status: 404,
    codes: ['PROFESSIONAL_NOT_FOUND', 'SERVICE_NOT_FOUND'],
  },
  { method: 'post', path: APPOINTMENTS, status: 409, codes: ['SLOT_TAKEN'] },
  {
    method: 'post',
    path: APPOINTMENTS,
    status: 422,
    codes: [
      'IN_THE_PAST',
      'TOO_SOON',
      'BEYOND_HORIZON',
      'CLINIC_BLOCKED',
      'PROFESSIONAL_BLOCKED',
      'OUTSIDE_WORKING_HOURS',
    ],
  },
  {
    method: 'post',
    path: APPOINTMENTS,
    status: 500,
    codes: ['INTERNAL_ERROR'],
  },
  {
    method: 'delete',
    path: APPOINTMENT,
    status: 400,
    codes: ['VALIDATION_ERROR'],
  },
  {
    method: 'delete',
    path: APPOINTMENT,
    status: 404,
    codes: ['APPOINTMENT_NOT_FOUND'],
  },
  {
    method: 'delete',
    path: APPOINTMENT,
    status: 500,
    codes: ['INTERNAL_ERROR'],
  },
]

const errorTable = ERROR_CASES.map(
  (c) => [c.method, c.path, c.status, c] as const,
)

describe('respostas de erro no documento', () => {
  it.each(errorTable)(
    '%s %s descreve o %d no envelope de erro',
    async (method, path, status) => {
      const document = await getDocument()

      const body = jsonSchema(
        document,
        response(document, path, method, status),
      )
      const error = field(document, body, 'error')

      expect(requiredNames(body)).toContain('error')
      expect(requiredNames(error)).toEqual(
        expect.arrayContaining(['code', 'message']),
      )
      expect(field(document, error, 'message').map((s) => s.type)).toContain(
        'string',
      )
    },
  )

  it.each(errorTable)(
    '%s %s lista os códigos do %d',
    async (method, path, status, { codes, optional = [] }) => {
      const document = await getDocument()

      const body = jsonSchema(
        document,
        response(document, path, method, status),
      )
      const listed = field(
        document,
        field(document, body, 'error'),
        'code',
      ).flatMap((s) => [
        ...(s.enum ?? []),
        ...(s.const === undefined ? [] : [s.const]),
      ])
      const found = [...new Set(listed)].filter(
        (code) => !optional.includes(code as string),
      )

      expect(found.sort()).toEqual([...codes].sort())
    },
  )

  it.each([
    ['get', AVAILABILITY],
    ['post', APPOINTMENTS],
    ['delete', APPOINTMENT],
  ] as const)(
    '%s %s descreve details com field e message no 400',
    async (method, path) => {
      const document = await getDocument()

      const body = jsonSchema(document, response(document, path, method, 400))
      const details = items(
        document,
        field(document, field(document, body, 'error'), 'details'),
      )

      expect(propertyNames(details)).toEqual(
        expect.arrayContaining(['field', 'message']),
      )
    },
  )
})

describe('GET /docs', () => {
  it('responde 200 com uma página HTML', async () => {
    const result = await app.request('/docs')

    expect(result.status).toBe(200)
    expect(result.headers.get('content-type')).toContain('text/html')
  })

  it('mostra o documento da API', async () => {
    const result = await app.request('/docs')

    // Vale apontar para /openapi.json ou embutir o documento na página.
    expect(await result.text()).toMatch(/openapi\.json|"openapi"\s*:/)
  })
})
