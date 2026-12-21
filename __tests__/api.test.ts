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
 * - createDefaultApi(0): uma AgendaApi pronta com `generateSeed(dataDeReferência)`,
 *   usada pela página. Com failureRate 0 nunca falha (a simulação de falha é da fase 5).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDefaultApi, createFakeApi } from '@/lib/api'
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

describe('createDefaultApi(0)', () => {
  it('existe e lista profissionais', async () => {
    vi.useFakeTimers()
    const result = createDefaultApi(0).listProfessionals()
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

/**
 * Contrato de `applyAppointmentAction` (issue #17; D-17, D-20, D-08).
 *
 * - AgendaApi.applyAppointmentAction(id: string, action: Action, now: Date,
 *   options?: { start: Date }): Promise<Appointment>
 * - Usa `applyAction` de lib/appointment-rules com o `now` recebido (o do clique).
 *   Em "reschedule" a nova data é `options.start` (D-23; a API deixa de calcular
 *   a sugestão). Sem `options.start`, rejeita com Error.
 * - Sucesso: grava na "base" da API fake e devolve a consulta atualizada (cópia).
 *   Depois disso `listAppointments` já mostra o novo status e o novo início
 *   (inclusive na semana de destino). O array `appointments` recebido na criação
 *   nunca é alterado.
 * - Remarcar valida com `validateReschedule` (lib/reschedule, D-23 a D-26) usando
 *   as consultas dela. Recusa = `ActionRefusedError` com `message` igual ao texto
 *   do campo (com ponto final) e a propriedade `field: 'date' | 'time'`.
 * - Fase 5 (D-29): `FakeApiOptions.failOnlyOnChanges?: boolean` (padrão false):
 *   com true, a falha sorteada vale só para `applyAppointmentAction`.
 *   `createDefaultApi(failureRate: number): AgendaApi` (a página usa com 0 ou
 *   0.2, sempre com failOnlyOnChanges).
 * - Regra recusa (ação desabilitada): rejeita com um Error de `name`
 *   'ActionRefusedError' e `message` igual ao `reason` da regra, sem alterar nada.
 * - Falha simulada (`random() < failureRate`) rejeita com Error em português e
 *   não altera nada. Consulta inexistente também rejeita.
 */
describe('applyAppointmentAction', () => {
  // Sexta 18 dez 2026, 14:00 em São Paulo.
  const NOW = new Date('2026-12-18T14:00:00-03:00')
  const FUTURE = '2026-12-18T18:00:00.000Z' // 15:00 em SP, depois de NOW
  const PAST = '2026-12-16T12:00:00.000Z' // 09:00 em SP, antes de NOW

  const SOURCE: readonly Appointment[] = [
    appointment('futura', FUTURE, { status: 'awaiting_confirmation' }),
    appointment('passada', PAST, { status: 'confirmed' }),
    appointment('cancelada', PAST, { status: 'cancelled' }),
  ]

  function find(list: readonly Appointment[], id: string) {
    return list.find((a) => a.id === id)
  }

  it.each([
    ['confirm', 'futura', 'confirmed'],
    ['cancel', 'futura', 'cancelled'],
    ['mark_completed', 'passada', 'completed'],
    ['mark_no_show', 'passada', 'no_show'],
  ] as const)(
    'ação %s em %s devolve a consulta com status %s',
    async (action, id, status) => {
      const result = await api({ appointments: SOURCE }).applyAppointmentAction(
        id,
        action,
        NOW,
      )
      expect(result).toMatchObject({ id, status })
    },
  )

  it('remarcar grava a data escolhida e volta para Aguardando', async () => {
    const result = await api({ appointments: SOURCE }).applyAppointmentAction(
      'passada',
      'reschedule',
      NOW,
      { start: new Date('2026-12-22T11:00:00-03:00') },
    )
    expect(result.start).toBe('2026-12-22T14:00:00.000Z')
    expect(result.status).toBe('awaiting_confirmation')
  })

  it('remarcar sem a nova data rejeita e não altera nada', async () => {
    const fake = api({ appointments: SOURCE })
    await expect(
      fake.applyAppointmentAction('futura', 'reschedule', NOW),
    ).rejects.toBeInstanceOf(Error)
    expect(
      find(await fake.listAppointments('2026-12-14'), 'futura')?.start,
    ).toBe(FUTURE)
  })

  it('listAppointments passa a refletir o novo status', async () => {
    const fake = api({ appointments: SOURCE })
    await fake.applyAppointmentAction('futura', 'confirm', NOW)
    const week = await fake.listAppointments('2026-12-14')
    expect(find(week, 'futura')?.status).toBe('confirmed')
  })

  it('remarcar tira a consulta da semana de origem e põe na de destino', async () => {
    const fake = api({ appointments: SOURCE })
    await fake.applyAppointmentAction('futura', 'reschedule', NOW, {
      start: new Date('2026-12-26T15:00:00-03:00'),
    })
    expect(find(await fake.listAppointments('2026-12-14'), 'futura')).toBe(
      undefined,
    )
    expect(
      find(await fake.listAppointments('2026-12-21'), 'futura')?.status,
    ).toBe('awaiting_confirmation')
  })

  it('não altera o array recebido na criação', async () => {
    const source = SOURCE.map((a) => ({ ...a }))
    await api({ appointments: source }).applyAppointmentAction(
      'futura',
      'cancel',
      NOW,
    )
    expect(source[0].status).toBe('awaiting_confirmation')
  })

  it('a consulta devolvida é uma cópia', async () => {
    const fake = api({ appointments: SOURCE })
    const result = await fake.applyAppointmentAction('futura', 'confirm', NOW)
    ;(result as { status: string }).status = 'cancelled'
    const week = await fake.listAppointments('2026-12-14')
    expect(find(week, 'futura')?.status).toBe('confirmed')
  })

  it('recusa ação desabilitada com o motivo da regra e não altera nada', async () => {
    const fake = api({ appointments: SOURCE })
    await expect(
      fake.applyAppointmentAction('passada', 'confirm', NOW),
    ).rejects.toMatchObject({
      name: 'ActionRefusedError',
      message: 'A consulta já está confirmada',
    })
    const week = await fake.listAppointments('2026-12-14')
    expect(find(week, 'passada')?.status).toBe('confirmed')
  })

  it('confere a regra com o now recebido (D-08)', async () => {
    const fake = api({ appointments: SOURCE })
    const justBefore = new Date('2026-12-18T14:59:59-03:00')
    const atStart = new Date('2026-12-18T15:00:00-03:00')
    await expect(
      fake.applyAppointmentAction('futura', 'mark_completed', justBefore),
    ).rejects.toMatchObject({ message: 'A consulta ainda não começou' })
    await expect(
      fake.applyAppointmentAction('futura', 'confirm', atStart),
    ).rejects.toMatchObject({ message: 'A consulta já começou' })
  })

  it('recusa qualquer ação em consulta cancelada', async () => {
    await expect(
      api({ appointments: SOURCE }).applyAppointmentAction(
        'cancelada',
        'reschedule',
        NOW,
        { start: new Date('2026-12-22T11:00:00-03:00') },
      ),
    ).rejects.toMatchObject({
      message: 'Consultas canceladas não podem ser alteradas',
    })
  })

  it('rejeita quando a consulta não existe', async () => {
    await expect(
      api({ appointments: SOURCE }).applyAppointmentAction(
        'nao-existe',
        'confirm',
        NOW,
      ),
    ).rejects.toBeInstanceOf(Error)
  })

  it('falha simulada rejeita com mensagem em português e não altera nada', async () => {
    let failing = false
    const fake = api({
      appointments: SOURCE,
      failureRate: 0.5,
      random: () => (failing ? 0 : 0.9),
    })
    failing = true
    const rejection = fake.applyAppointmentAction('futura', 'confirm', NOW)
    await expect(rejection).rejects.toThrow(/Não foi possível/)
    await expect(rejection).rejects.not.toMatchObject({
      name: 'ActionRefusedError',
    })
    failing = false
    const week = await fake.listAppointments('2026-12-14')
    expect(find(week, 'futura')?.status).toBe('awaiting_confirmation')
  })

  it('só resolve depois da latência', async () => {
    vi.useFakeTimers()
    const fake = api({ appointments: SOURCE, latencyMs: 500 })
    let done = false
    void fake
      .applyAppointmentAction('futura', 'confirm', NOW)
      .then(() => (done = true))
    await vi.advanceTimersByTimeAsync(499)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toBe(true)
  })

  it('remarcar para o passado, domingo ou feriado é recusado com o texto da regra (D-23, D-25)', async () => {
    const fake = api({ appointments: SOURCE })
    const cases: Array<[string, string, string]> = [
      ['2026-12-17T11:00', 'date', 'Escolha uma data e um horário no futuro.'],
      [
        '2026-12-27T11:00',
        'date',
        'A clínica não atende aos domingos. Escolha outro dia.',
      ],
      [
        '2026-12-25T11:00',
        'date',
        '25/12 é feriado (Natal). Escolha outro dia.',
      ],
      ['2026-12-22T18:00', 'time', 'Horário fora do atendimento da clínica.'],
    ]
    for (const [start, field, message] of cases) {
      await expect(
        fake.applyAppointmentAction('futura', 'reschedule', NOW, {
          start: new Date(`${start}:00-03:00`),
        }),
      ).rejects.toMatchObject({ name: 'ActionRefusedError', field, message })
    }
    expect(
      find(await fake.listAppointments('2026-12-14'), 'futura')?.start,
    ).toBe(FUTURE)
  })

  describe('conflito com o mesmo profissional (D-26)', () => {
    const WITH_WEEK: readonly Appointment[] = [
      ...SOURCE,
      appointment('lucas', '2026-12-22T13:00:00.000Z', {
        durationMinutes: 60,
        status: 'confirmed',
      }), // 10:00 às 11:00 em SP, prof-1
      appointment('caio', '2026-12-22T17:00:00.000Z', {
        status: 'cancelled',
      }), // 14:00, prof-1, cancelada
      appointment('bia', '2026-12-22T12:00:00.000Z', {
        professionalId: 'prof-2',
        status: 'awaiting_confirmation',
      }), // 09:00, prof-2
    ]
    const remarcar = (fake: ReturnType<typeof api>, at: string) =>
      fake.applyAppointmentAction('futura', 'reschedule', NOW, {
        start: new Date(`2026-12-22T${at}:00-03:00`),
      })

    it('sobreposição é recusada com a mensagem da D-26 no campo Horário', async () => {
      const fake = api({ appointments: WITH_WEEK })
      await expect(remarcar(fake, '10:30')).rejects.toMatchObject({
        name: 'ActionRefusedError',
        field: 'time',
        message:
          'Dra. Ana Exemplo já tem uma consulta das 10:00 às 11:00 neste dia. Escolha outro horário.',
      })
      expect(
        find(await fake.listAppointments('2026-12-14'), 'futura')?.start,
      ).toBe(FUTURE)
    })

    it.each(['09:30', '11:00', '14:00'])(
      '%s não conflita (encostado, ou cancelada)',
      async (at) => {
        const result = await remarcar(api({ appointments: WITH_WEEK }), at)
        expect(result.status).toBe('awaiting_confirmation')
      },
    )

    it('consulta de outro profissional às 09:00 não conflita', async () => {
      const result = await remarcar(api({ appointments: WITH_WEEK }), '09:00')
      expect(result.start).toBe('2026-12-22T12:00:00.000Z')
    })

    it('confere sozinha, mesmo com a semana nunca consultada', async () => {
      const fake = api({ appointments: WITH_WEEK })
      await expect(remarcar(fake, '10:00')).rejects.toMatchObject({
        field: 'time',
      })
    })
  })

  describe('falha simulada só nas alterações (D-29)', () => {
    it('com failOnlyOnChanges, listar nunca falha e alterar falha quando random() < failureRate', async () => {
      const fake = api({
        appointments: SOURCE,
        failureRate: 0.2,
        failOnlyOnChanges: true,
        random: () => 0.19,
      })
      await expect(fake.listProfessionals()).resolves.toHaveLength(2)
      await expect(fake.listAppointments('2026-12-14')).resolves.toHaveLength(3)
      await expect(
        fake.applyAppointmentAction('futura', 'confirm', NOW),
      ).rejects.toThrow(/Não foi possível/)
    })

    it('com random() igual a failureRate (0,2) a alteração dá certo', async () => {
      const fake = api({
        appointments: SOURCE,
        failureRate: 0.2,
        failOnlyOnChanges: true,
        random: () => 0.2,
      })
      await expect(
        fake.applyAppointmentAction('futura', 'confirm', NOW),
      ).resolves.toMatchObject({ status: 'confirmed' })
    })

    it('createDefaultApi(failureRate) devolve uma AgendaApi cuja listagem nunca falha', async () => {
      const fake = createDefaultApi(1)
      expect(typeof fake.applyAppointmentAction).toBe('function')
      await expect(fake.listProfessionals()).resolves.toBeInstanceOf(Array)
    })
  })

  it('createDefaultApi(0) expõe applyAppointmentAction', () => {
    expect(typeof createDefaultApi(0).applyAppointmentAction).toBe('function')
  })
})
