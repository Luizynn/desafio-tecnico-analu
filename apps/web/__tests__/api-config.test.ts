/**
 * Escolha entre a API fake e a real pelas variáveis (R-T4). CA-401 a CA-404;
 * D-80. Relógios e simulação de falhas (R-T10): CA-419 e CA-420; D-83 e D-88.
 * A tela está em agenda-api-mode.test.tsx.
 *
 * CONTRATO (R-T5): `readApiConfig()` de `lib/api-config` lê as variáveis na
 * hora da chamada, com acesso literal a `process.env.NEXT_PUBLIC_...`.
 *
 * CONTRATO (R-T11):
 * - `clockDriftNotice(apiNow, browserNow)` de `lib/api-config` devolve a frase
 *   da D-83, item 4, ou `null`. Pura.
 * - `withSimulatedFailures(api, { failureRate, random })` de
 *   `lib/failure-simulation` sorteia nas alterações e falha sem chamar a API.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SAVE_ERROR_MESSAGE, type AgendaApi } from '@/lib/api'
import { clockDriftNotice, readApiConfig } from '@/lib/api-config'
import { withSimulatedFailures } from '@/lib/failure-simulation'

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

describe('relógio da API diferente do navegador (CA-419)', () => {
  const API_NOW = '2027-02-26T09:00:00-03:00'
  const SENTENCE =
    'O relógio da API está em sex, 26 fev, 09:00, diferente do seu. Algumas ações podem ser recusadas.'

  it.each([
    ['meses antes', '2026-12-25T10:00:00-03:00'],
    ['5 minutos e 1 segundo antes', '2027-02-26T08:54:59-03:00'],
    ['5 minutos e 1 segundo depois', '2027-02-26T09:05:01-03:00'],
  ])('navegador %s: a frase', (_case, browserNow) => {
    expect(clockDriftNotice(API_NOW, new Date(browserNow))).toBe(SENTENCE)
  })

  it.each([
    ['igual', '2027-02-26T09:00:00-03:00'],
    ['5 minutos antes', '2027-02-26T08:55:00-03:00'],
    ['5 minutos depois', '2027-02-26T09:05:00-03:00'],
  ])('navegador %s: nada', (_case, browserNow) => {
    expect(clockDriftNotice(API_NOW, new Date(browserNow))).toBeNull()
  })
})

describe('simulação de falhas por fora do adaptador (CA-420)', () => {
  const NOW = new Date('2027-02-26T09:00:00-03:00')
  const INPUT = {
    patientName: 'Lia Exemplo',
    professionalId: 'p1',
    date: '2027-03-02',
    time: '10:00',
  }

  function spiedApi() {
    return {
      listProfessionals: vi.fn(async () => []),
      listAppointments: vi.fn(async () => []),
      applyAppointmentAction: vi.fn(async () => ({}) as never),
      undoCancellation: vi.fn(async () => ({}) as never),
      createAppointment: vi.fn(async () => ({}) as never),
    } satisfies AgendaApi
  }

  const CHANGES = [
    [
      'applyAppointmentAction',
      (api: AgendaApi) => api.applyAppointmentAction('a1', 'confirm', NOW),
    ],
    ['undoCancellation', (api: AgendaApi) => api.undoCancellation!('a1', NOW)],
    [
      'createAppointment',
      (api: AgendaApi) => api.createAppointment!(INPUT, NOW),
    ],
  ] as const

  it.each(CHANGES)(
    '%s sorteada para falhar não chama a API',
    async (method, run) => {
      const base = spiedApi()
      const api = withSimulatedFailures(base, {
        failureRate: 0.2,
        random: () => 0.1,
      })

      await expect(run(api)).rejects.toThrow(SAVE_ERROR_MESSAGE)
      expect(base[method]).not.toHaveBeenCalled()
    },
  )

  it.each(CHANGES)('%s fora do sorteio passa', async (method, run) => {
    const base = spiedApi()
    const api = withSimulatedFailures(base, {
      failureRate: 0.2,
      random: () => 0.2,
    })

    await run(api)

    expect(base[method]).toHaveBeenCalledTimes(1)
  })

  it('as leituras nunca falham de propósito', async () => {
    const base = spiedApi()
    const api = withSimulatedFailures(base, {
      failureRate: 1,
      random: () => 0,
    })

    await expect(api.listProfessionals()).resolves.toEqual([])
    await expect(api.listAppointments('2027-03-01')).resolves.toEqual([])
  })

  it('não inventa os métodos opcionais que a API não tem', () => {
    const { listProfessionals, listAppointments, applyAppointmentAction } =
      spiedApi()

    const api = withSimulatedFailures(
      { listProfessionals, listAppointments, applyAppointmentAction },
      { failureRate: 1 },
    )

    expect(api.undoCancellation).toBeUndefined()
    expect(api.createAppointment).toBeUndefined()
  })
})
