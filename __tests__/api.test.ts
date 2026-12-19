/**
 * Contrato esperado de `@/lib/api` (issue #13; decisões D-05 e D-11; história
 * 02, CA-69 a CA-71).
 *
 * - createFakeApi(options): AgendaApi
 *     options = {
 *       appointments: readonly Appointment[]
 *       professionals: readonly Professional[]
 *       latencyMs?: number      // espera antes de resolver ou rejeitar
 *       failureRate?: number    // 0 a 1; padrão 0 (nunca falha)
 *       random?: () => number   // padrão Math.random; injetado nos testes
 *     }
 *
 * - type AgendaApi = {
 *     listProfessionals(): Promise<Professional[]>
 *     listAppointments(weekStart: DayKey): Promise<Appointment[]>
 *   }
 *
 * - listAppointments(weekStart) devolve só as consultas cujo início, no dia de
 *   São Paulo (D-05), cai de segunda `weekStart` a domingo `weekStart + 6`.
 *   Devolve cópias: mutar o array ou os objetos devolvidos não altera a fonte
 *   nem as próximas respostas.
 *
 * - Falha: a chamada falha quando `random() < failureRate`. Logo failureRate 0
 *   nunca falha e failureRate 1 sempre falha. A falha é uma rejeição com um
 *   `Error` cuja mensagem está em português (ex.: "Não foi possível carregar a
 *   agenda.").
 *
 * - Latência: a promessa só resolve depois de `latencyMs` (setTimeout), então
 *   com `vi.useFakeTimers()` ela fica pendente até o relógio falso avançar.
 *
 * - defaultApi: uma AgendaApi pronta com `generateSeed(dataDeReferência)`,
 *   usada pela página. Deve ter failureRate 0 (a simulação de falha é da fase 5).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeApi, defaultApi } from '@/lib/api'
import type { Appointment, Professional } from '@/lib/types'

const PROFESSIONALS: readonly Professional[] = [
  { id: 'prof-1', name: 'Dra. Ana Exemplo', specialty: 'Clínica geral' },
  { id: 'prof-2', name: 'Dr. Bruno Fictício', specialty: 'Dermatologia' },
]

function appointment(
  id: string,
  start: string,
  overrides: Partial<Appointment> = {},
): Appointment {
  return {
    id,
    patientName: `Paciente ${id}`,
    patientPhone: '(11) 90000-0001',
    professionalId: 'prof-1',
    start,
    durationMinutes: 30,
    status: 'confirmed',
    ...overrides,
  }
}

// Semana de 2026-12-14 (segunda) a 2026-12-20 (domingo), em São Paulo (-03:00).
const APPOINTMENTS: readonly Appointment[] = [
  // Domingo 13 às 23:59 em SP: semana anterior, mesmo já sendo dia 14 em UTC.
  appointment('domingo-anterior', '2026-12-14T02:59:00.000Z'),
  // Segunda 14 à meia-noite em SP: primeiro instante da semana.
  appointment('segunda-meia-noite', '2026-12-14T03:00:00.000Z'),
  appointment('quarta', '2026-12-16T11:30:00.000Z'),
  // Domingo 20 às 23:30 em SP: ainda na semana, mesmo sendo dia 21 em UTC.
  appointment('domingo-tarde', '2026-12-21T02:30:00.000Z'),
  // Segunda 21 à meia-noite em SP: próxima semana.
  appointment('segunda-seguinte', '2026-12-21T03:00:00.000Z'),
]

function api(options: Partial<Parameters<typeof createFakeApi>[0]> = {}) {
  return createFakeApi({
    appointments: APPOINTMENTS,
    professionals: PROFESSIONALS,
    latencyMs: 0,
    failureRate: 0,
    ...options,
  })
}

function ids(appointments: readonly Appointment[]): string[] {
  return appointments.map((a) => a.id).sort()
}

afterEach(() => {
  vi.useRealTimers()
})

describe('listAppointments', () => {
  it('devolve só as consultas da semana pelo dia em São Paulo', async () => {
    const result = await api().listAppointments('2026-12-14')
    expect(ids(result)).toEqual([
      'domingo-tarde',
      'quarta',
      'segunda-meia-noite',
    ])
  })

  it('devolve lista vazia para uma semana sem consultas', async () => {
    await expect(api().listAppointments('2027-01-04')).resolves.toEqual([])
  })

  it('a consulta de domingo 23:59 em SP fica na semana anterior', async () => {
    const result = await api().listAppointments('2026-12-07')
    expect(ids(result)).toEqual(['domingo-anterior'])
  })

  it('a consulta de segunda 00:00 em SP fica na semana seguinte', async () => {
    const result = await api().listAppointments('2026-12-21')
    expect(ids(result)).toEqual(['segunda-seguinte'])
  })

  it('devolve os dados das consultas sem alterar', async () => {
    const result = await api().listAppointments('2026-12-14')
    expect(result.find((a) => a.id === 'quarta')).toEqual(APPOINTMENTS[2])
  })

  it('mutar o resultado não altera a fonte nem a próxima resposta', async () => {
    const fake = api()
    const first = await fake.listAppointments('2026-12-14')
    const quarta = first.find((a) => a.id === 'quarta') as {
      patientName: string
    }
    quarta.patientName = 'Alterado'
    first.length = 0

    const second = await fake.listAppointments('2026-12-14')
    expect(ids(second)).toEqual([
      'domingo-tarde',
      'quarta',
      'segunda-meia-noite',
    ])
    expect(second.find((a) => a.id === 'quarta')?.patientName).toBe(
      'Paciente quarta',
    )
    expect(APPOINTMENTS[2].patientName).toBe('Paciente quarta')
  })
})

describe('listProfessionals', () => {
  it('devolve os profissionais', async () => {
    await expect(api().listProfessionals()).resolves.toEqual(PROFESSIONALS)
  })

  it('mutar o resultado não altera a próxima resposta', async () => {
    const fake = api()
    const first = await fake.listProfessionals()
    first.pop()
    await expect(fake.listProfessionals()).resolves.toEqual(PROFESSIONALS)
  })
})

describe('falha simulada', () => {
  it('com failureRate 1 rejeita com Error em português', async () => {
    const result = api({ failureRate: 1 }).listAppointments('2026-12-14')
    await expect(result).rejects.toBeInstanceOf(Error)
    await expect(result).rejects.toThrow(/não foi possível|falh|erro/i)
  })

  it('rejeita quando random() fica abaixo de failureRate', async () => {
    const fake = api({ failureRate: 0.3, random: () => 0 })
    await expect(fake.listAppointments('2026-12-14')).rejects.toBeInstanceOf(
      Error,
    )
  })

  it('resolve quando random() fica acima de failureRate', async () => {
    const fake = api({ failureRate: 0.3, random: () => 0.99 })
    await expect(fake.listAppointments('2026-12-14')).resolves.toHaveLength(3)
  })

  it('com failureRate 0 nunca falha, mesmo com random() = 0', async () => {
    const fake = api({ failureRate: 0, random: () => 0 })
    for (let i = 0; i < 5; i += 1) {
      await expect(fake.listAppointments('2026-12-14')).resolves.toHaveLength(3)
    }
  })

  it('sem failureRate nunca falha', async () => {
    const fake = createFakeApi({
      appointments: APPOINTMENTS,
      professionals: PROFESSIONALS,
      latencyMs: 0,
      random: () => 0,
    })
    await expect(fake.listAppointments('2026-12-14')).resolves.toHaveLength(3)
  })
})

describe('latência', () => {
  it('só resolve depois de latencyMs', async () => {
    vi.useFakeTimers()
    const settled = vi.fn()
    api({ latencyMs: 500 }).listAppointments('2026-12-14').then(settled)

    await vi.advanceTimersByTimeAsync(499)
    expect(settled).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(settled).toHaveBeenCalledTimes(1)
    expect(ids(settled.mock.calls[0][0])).toEqual([
      'domingo-tarde',
      'quarta',
      'segunda-meia-noite',
    ])
  })

  it('a falha também espera latencyMs', async () => {
    vi.useFakeTimers()
    const rejected = vi.fn()
    api({ latencyMs: 300, failureRate: 1 })
      .listAppointments('2026-12-14')
      .catch(rejected)

    await vi.advanceTimersByTimeAsync(299)
    expect(rejected).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(rejected).toHaveBeenCalledTimes(1)
  })
})

describe('defaultApi', () => {
  it('existe e lista profissionais', async () => {
    vi.useFakeTimers()
    const result = defaultApi.listProfessionals()
    await vi.runAllTimersAsync()
    const professionals = await result
    expect(professionals.length).toBeGreaterThan(0)
    expect(professionals[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        name: expect.any(String),
      }),
    )
  })
})
