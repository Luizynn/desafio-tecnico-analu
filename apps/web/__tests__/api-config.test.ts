/**
 * Escolha entre a API fake e a real pelas variáveis (R-T4). CA-401 a CA-404;
 * D-80. A tela está em agenda-api-mode.test.tsx.
 *
 * CONTRATO (R-T5): `readApiConfig()` de `lib/api-config` lê as variáveis na
 * hora da chamada, com acesso literal a `process.env.NEXT_PUBLIC_...`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readApiConfig } from '@/lib/api-config'

const SEED_CLINIC = '11111111-1111-4111-8111-111111111111'
const OTHER_CLINIC = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_API_URL', undefined)
  vi.stubEnv('NEXT_PUBLIC_CLINIC_ID', undefined)
})
afterEach(() => vi.unstubAllEnvs())

function configFor(url: string | undefined, clinicId?: string) {
  vi.stubEnv('NEXT_PUBLIC_API_URL', url)
  vi.stubEnv('NEXT_PUBLIC_CLINIC_ID', clinicId)
  return readApiConfig()
}

describe('sem endereço: a API fake (CA-401)', () => {
  it.each([
    ['ausente', undefined],
    ['vazia', ''],
    ['só com espaços', '   '],
  ])('variável %s', (_case, url) => {
    expect(configFor(url)).toEqual({ mode: 'fake', invalidUrl: null })
  })
})

describe('endereço http ou https: a API real (CA-402)', () => {
  it.each([
    ['http://localhost:3001', 'http://localhost:3001'],
    ['https://api.exemplo.test', 'https://api.exemplo.test'],
    ['http://localhost:3001/', 'http://localhost:3001'],
  ])('%s', (url, baseUrl) => {
    expect(configFor(url)).toEqual({
      mode: 'http',
      baseUrl,
      clinicId: SEED_CLINIC,
    })
  })
})

describe('endereço inválido: a fake, com o valor para o aviso (CA-403)', () => {
  it.each(['localhost:3001', 'ftp://exemplo.test', 'endereço qualquer'])(
    '%s',
    (url) => {
      expect(configFor(url)).toEqual({ mode: 'fake', invalidUrl: url })
    },
  )
})

describe('clínica (CA-404)', () => {
  it('usa a clínica informada', () => {
    expect(configFor('http://localhost:3001', OTHER_CLINIC)).toMatchObject({
      clinicId: OTHER_CLINIC,
    })
  })

  it('com a variável vazia, usa a clínica do seed', () => {
    expect(configFor('http://localhost:3001', '')).toMatchObject({
      clinicId: SEED_CLINIC,
    })
  })
})
