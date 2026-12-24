import { describe, expect, it } from 'bun:test'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix, relative, sep } from 'node:path'
import ts from 'typescript'

// Guarda da API-D-02 (dependências só apontam para dentro) e da API-CA-42.
// Lê a árvore sintática, então comentários e strings não contam como violação.

const SRC = join(import.meta.dir, '..', 'src')

type Layer = 'domain' | 'application'

const FORBIDDEN_LAYERS: Record<Layer, string[]> = {
  domain: ['application', 'adapters'],
  application: ['adapters'],
}

const FORBIDDEN_PACKAGES: Record<Layer, string[]> = {
  domain: ['hono', 'drizzle-orm'],
  application: ['hono', 'drizzle-orm'],
}

/** `file` é relativo a `src/`, com barras: `domain/regra.ts`. */
function findViolations(file: string, code: string): string[] {
  const layer = file.split('/')[0]
  if (layer !== 'domain' && layer !== 'application') return []

  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true)
  const violations: string[] = []

  const checkImport = (specifier: string) => {
    const isRelative = specifier.startsWith('.')
    const target = isRelative
      ? posix.join(posix.dirname(file), specifier)
      : specifier
    const segments = target.split('/')
    const forbiddenLayer =
      (isRelative || segments[0] === 'src') &&
      FORBIDDEN_LAYERS[layer].some((name) => segments.includes(name))
    const forbiddenPackage = FORBIDDEN_PACKAGES[layer].some(
      (name) => specifier === name || specifier.startsWith(`${name}/`),
    )
    if (forbiddenLayer || forbiddenPackage)
      violations.push(`${file}: importa "${specifier}"`)
  }

  const visit = (node: ts.Node) => {
    // import ... from 'x', import 'x', import type, export ... from 'x'
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      checkImport(node.moduleSpecifier.text)
    }
    // import('x') e require('x')
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.getText(source) === 'require')
    ) {
      const [argument] = node.arguments
      if (argument && ts.isStringLiteralLike(argument))
        checkImport(argument.text)
    }
    // tipo escrito como import('x').Tipo
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      checkImport(node.argument.literal.text)
    }
    if (
      ts.isNewExpression(node) &&
      node.expression.getText(source) === 'Date' &&
      !node.arguments?.length
    ) {
      violations.push(`${file}: chama new Date() sem argumento`)
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      node.getText(source) === 'Date.now'
    ) {
      violations.push(`${file}: usa Date.now`)
    }
    ts.forEachChild(node, visit)
  }

  visit(source)
  return violations
}

function listSourceFiles(root: string): string[] {
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.ts'))
    .map((path) => relative(root, join(root, path)).split(sep).join('/'))
    .sort()
}

function scanTree(root: string): string[] {
  return listSourceFiles(root).flatMap((file) =>
    findViolations(file, readFileSync(join(root, file), 'utf8')),
  )
}

describe('direção das dependências em src/', () => {
  it('domain e application não dependem de camadas externas nem leem o relógio', () => {
    expect(scanTree(SRC)).toEqual([])
  })

  it('a varredura enxerga os arquivos de src/, inclusive em subpastas', () => {
    expect(listSourceFiles(SRC)).toContain('adapters/inbound/http/app.ts')
  })
})

describe('a guarda detecta violação', () => {
  it.each([
    [
      'domain importa de application',
      'domain/a.ts',
      "import { x } from '../application/x';",
    ],
    [
      'domain importa de adapters',
      'domain/a.ts',
      "import { x } from '../adapters/outbound/x';",
    ],
    [
      'subpasta de domain importa de adapters',
      'domain/b/a.ts',
      "import x from '../../adapters';",
    ],
    [
      'domain importa por caminho src/',
      'domain/a.ts',
      "import x from 'src/application/x';",
    ],
    ['domain importa o Hono', 'domain/a.ts', "import { Hono } from 'hono';"],
    [
      'domain importa um subcaminho do Hono',
      'domain/a.ts',
      "import { x } from 'hono/factory';",
    ],
    [
      'domain importa o Drizzle',
      'domain/a.ts',
      "import { eq } from 'drizzle-orm';",
    ],
    [
      'domain importa só o tipo',
      'domain/a.ts',
      "import type { X } from 'drizzle-orm/pg-core';",
    ],
    [
      'domain reexporta de adapters',
      'domain/a.ts',
      "export * from '../adapters/x';",
    ],
    [
      'domain usa import dinâmico',
      'domain/a.ts',
      "const x = await import('../adapters/x');",
    ],
    ['domain usa require', 'domain/a.ts', "const x = require('hono');"],
    [
      'domain usa import() em tipo',
      'domain/a.ts',
      "let x: import('../application/x').X;",
    ],
    [
      'application importa de adapters',
      'application/a.ts',
      "import x from '../adapters/x';",
    ],
    [
      'porta importa de adapters',
      'application/ports/a.ts',
      "import x from '../../adapters/x';",
    ],
    ['domain chama new Date()', 'domain/a.ts', 'const now = new Date();'],
    [
      'domain chama new Date sem parênteses',
      'domain/a.ts',
      'const now = new Date;',
    ],
    [
      'application chama new Date()',
      'application/a.ts',
      'const f = (now = new Date()) => now;',
    ],
    ['domain chama Date.now()', 'domain/a.ts', 'const now = Date.now();'],
    [
      'application chama Date.now()',
      'application/a.ts',
      'const now = Date.now();',
    ],
  ])('acusa quando %s', (_case, file, code) => {
    expect(findViolations(file, code)).toHaveLength(1)
  })

  it.each([
    [
      'domain importa do próprio domain',
      'domain/a.ts',
      "import { x } from './interval';",
    ],
    [
      'application importa de domain',
      'application/a.ts',
      "import x from '../domain/x';",
    ],
    [
      'application importa as portas',
      'application/a.ts',
      "import x from './ports/clock';",
    ],
    [
      'adapters importa o Hono',
      'adapters/a.ts',
      "import { Hono } from 'hono';",
    ],
    ['adapters lê o relógio', 'adapters/a.ts', 'const now = new Date();'],
    [
      'domain cria data de um instante',
      'domain/a.ts',
      'const d = new Date(instant);',
    ],
    [
      'a chamada está num comentário',
      'domain/a.ts',
      '// não use Date.now() nem new Date()',
    ],
    ['a chamada está numa string', 'domain/a.ts', "const text = 'new Date()';"],
  ])('aceita quando %s', (_case, file, code) => {
    expect(findViolations(file, code)).toEqual([])
  })

  it('lê do disco e aponta o arquivo que viola', () => {
    const root = mkdtempSync(join(tmpdir(), 'guarda-'))
    try {
      const file = join(root, 'domain', 'sub', 'regra.ts')
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, 'export const now = Date.now();')

      expect(scanTree(root)).toEqual(['domain/sub/regra.ts: usa Date.now'])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
