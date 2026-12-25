/**
 * Contrato dos repositórios (B3-T1): a mesma suíte roda no adaptador em memória
 * e no Postgres. API-CA-40 e API-CA-43; API-D-02, 04, 15 e 17.
 *
 * CONTRATO (para a B3-T2 e a B3-T3)
 *
 * Tipos: src/application/ports/repositories.ts
 *   ClinicRepository        findById(id): Promise<Clinic | null>
 *   ProfessionalRepository  findById(id): Promise<ProfessionalRecord | null>
 *   AppointmentRepository
 *     findById(id): Promise<Appointment | null>
 *     listByProfessional(professionalId, period): Promise<Appointment[]>
 *     create(NewAppointment): Promise<Appointment>
 *     cancel(id, { cancelledAt, reason }): Promise<Appointment | null>
 *     updateStatus(id, { from, to, start }): Promise<Appointment | null>
 *     reschedule(id, { start, end, fromStart }): Promise<Appointment | null>
 *     undoCancellation(id): Promise<Appointment | null>
 *   ServiceRepository       findById(id): Promise<ServiceRecord | null>
 *   Repositories            { clinics, professionals, appointments, services }
 *   ServiceRecord           { id, clinicId, name, durationMinutes }
 *   ProfessionalProfile     { id, clinicId, name, specialty, durationMinutes }
 *   ProfessionalRecord      Professional do domínio + clinicId
 *   Appointment             id, professionalId, patientName, start, end (Date),
 *                           durationMinutes, serviceId (string | null), status,
 *                           cancelledAt (Date | null),
 *                           cancellationReason (string | null)
 *   NewAppointment          Appointment sem id, status, cancelledAt e
 *                           cancellationReason
 *
 * Encaixe (B6-T4, API-D-22)
 *   AppointmentOverride     { reason, overriddenRules, at (Date) }
 *   Appointment.override e NewAppointment.override:
 *     AppointmentOverride | null (null é consulta sem encaixe)
 *   create grava o que recebe; findById, listByProfessional e cancel devolvem
 *   igual, com overriddenRules na mesma ordem (lista vazia continua lista).
 *   No Postgres, migração nova (0004) com três colunas em appointments, nulas
 *   sem encaixe: override_reason text, overridden_rules text[] e
 *   overridden_at timestamptz.
 * Erro:     src/application/errors.ts, AppointmentConflictError
 * Fábricas: createMemoryRepositories(seed: { clinics, professionals, services? })
 *             em src/adapters/outbound/memory/index.ts
 *           createPostgresRepositories(db: Database)
 *             em src/adapters/outbound/postgres/repositories/index.ts
 *
 * COMPORTAMENTO
 *
 * Ids
 *   - Id que não existe ou que não está no formato 8-4-4-4-12 (inclusive sem
 *     hífens ou entre chaves, que o Postgres aceitaria) é "não encontrado":
 *     null nos findById e no cancel, [] no listByProfessional. Nunca lança.
 *
 * Clínica e profissional
 *   - Clinic.blocks: só os bloqueios da clínica (professional_id nulo) dela.
 *   - Professional.blocks: só os do próprio profissional.
 *   - Horas em 'HH:MM', datas em 'YYYY-MM-DD'. Bloqueio de dia inteiro não tem
 *     start nem end (ausentes ou undefined, nunca null).
 *   - workingHours usa os nomes dos dias; os intervalos de um dia vêm em ordem
 *     de início. Dia sem atendimento: chave ausente ou lista vazia.
 *   - A ordem dos bloqueios é livre.
 *
 * Serviços (B5-T4, API-D-21)
 *   - findById devolve exatamente { id, clinicId, name, durationMinutes }, de
 *     qualquer clínica: quem compara a clínica é o caso de uso.
 *   - No Postgres, tabela `services` criada por migração nova: id uuid PK,
 *     clinic_id uuid NOT NULL REFERENCES clinics, name text NOT NULL,
 *     duration_minutes integer NOT NULL (CHECK > 0).
 *
 * Leituras da agenda (I1-T1, API-D-29; API-CA-53, 54 e 65)
 *   - professionals.listByClinic(clinicId): Promise<ProfessionalProfile[]>,
 *     exatamente com esses cinco campos, só os da clínica, por nome.
 *     No Postgres, specialty é a coluna que já existe. Em memória, o seed
 *     passa a trazer `specialty` em cada profissional.
 *   - services.listByClinic(clinicId): Promise<ServiceRecord[]>, só os da
 *     clínica, por nome.
 *   - appointments.listByClinic(clinicId, period): Promise<Appointment[]>, as
 *     dos profissionais da clínica com INÍCIO em [period.start, period.end)
 *     (o fim não conta, ao contrário de listByProfessional), de todos os
 *     status, por início e, no empate, por id. Mesmo objeto de findById. Quem
 *     converte os dias da clínica em instantes é o caso de uso.
 *   - Nas três, clínica que não existe, id mal formado ou sem itens: [].
 *
 * Consultas
 *   - listByProfessional devolve as do profissional que se sobrepõem a
 *     [period.start, period.end), em ordem de início, inclusive canceladas.
 *     A que termina em period.start ou começa em period.end fica de fora.
 *   - create gera um id UUID, grava como 'scheduled' com cancelledAt e
 *     cancellationReason nulos e devolve a consulta gravada.
 *   - create sobre consulta 'scheduled' do mesmo profissional, com intervalos
 *     [start, end) sobrepostos, rejeita com AppointmentConflictError e não
 *     grava nada. Cancelada não conta; encostar não conflita.
 *   - cancel muda 'scheduled', 'confirmed' ou 'no_show' para 'cancelled'
 *     (API-D-26), grava cancelledAt e cancellationReason = reason e devolve a
 *     consulta. Se já estava cancelada ou é 'completed', devolve-a sem mudar
 *     nada. Id não encontrado: null. O status anterior é guardado, mas não
 *     faz parte de Appointment.
 *   - undoCancellation (I5-T1, API-D-28) só muda consulta 'cancelled' com o
 *     status anterior guardado: volta a ele, limpa cancelledAt,
 *     cancellationReason e o status guardado, não mexe no resto e devolve a
 *     consulta. Se o horário foi ocupado por outra não cancelada, rejeita com
 *     AppointmentConflictError e nada muda. Nos demais casos, inclusive id não
 *     encontrado: null.
 *   - updateStatus só muda se o status ainda é `from` e o início ainda é o
 *     instante `start`; reschedule só muda se o início ainda é o instante
 *     `fromStart` (API-D-25, item 6, e API-D-27, item 5). Senão, null e nada
 *     muda.
 *   - O que entra e o que sai são cópias: alterar o objeto depois não altera o
 *     que está gravado.
 */
import { beforeEach, describe, expect, it } from 'bun:test'
import { AppointmentConflictError } from '../../../src/application/errors'
import type {
  Appointment,
  AppointmentOverride,
  NewAppointment,
  ProfessionalRecord,
  Repositories,
  ServiceRecord,
} from '../../../src/application/ports/repositories'
import type { Clinic, WorkingHours } from '../../../src/domain/entities'

export const CLINIC = '11111111-1111-4111-8111-111111111111'
export const OTHER_CLINIC = '44444444-4444-4444-8444-444444444444'
export const ANA = '22222222-2222-4222-8222-222222222222'
export const BRUNO = '33333333-3333-4333-8333-333333333333'
const UNKNOWN = '99999999-9999-4999-8999-999999999999'

export interface ContractSeed {
  clinics: Clinic[]
  professionals: (ProfessionalRecord & { specialty: string })[]
  services?: ServiceRecord[]
}

/** Devolve repositórios sobre um armazenamento que só tem o `seed`. */
export type RepositoryFactory = (seed: ContractSeed) => Promise<Repositories>

export function contractSeed(): ContractSeed {
  const weekday = () => [
    { start: '08:00', end: '12:00' },
    { start: '14:00', end: '18:00' },
  ]
  return {
    clinics: [
      {
        id: CLINIC,
        name: 'Clínica Teste',
        timeZone: 'America/Sao_Paulo',
        minNoticeMinutes: 120,
        horizonDays: 60,
        blocks: [
          { from: '2027-03-08', to: '2027-03-09', reason: 'Recesso' },
          {
            from: '2027-03-10',
            to: '2027-03-10',
            start: '14:00',
            end: '16:00',
            reason: 'Reunião',
          },
        ],
      },
      {
        id: OTHER_CLINIC,
        name: 'Outra Clínica Teste',
        timeZone: 'America/Manaus',
        minNoticeMinutes: 60,
        horizonDays: 30,
        blocks: [
          { from: '2027-03-12', to: '2027-03-12', reason: 'Dedetização' },
        ],
      },
    ],
    professionals: [
      {
        id: ANA,
        clinicId: CLINIC,
        name: 'Ana Teste',
        specialty: 'Clínica geral',
        durationMinutes: 30,
        workingHours: {
          monday: weekday(),
          tuesday: weekday(),
          wednesday: weekday(),
          thursday: weekday(),
          friday: weekday(),
        },
        blocks: [{ from: '2027-03-11', to: '2027-03-11', reason: 'Congresso' }],
      },
      {
        id: BRUNO,
        clinicId: CLINIC,
        name: 'Bruno Teste',
        specialty: 'Dermatologia',
        durationMinutes: 45,
        // Domingo e sábado são as pontas da numeração do banco (0 e 6).
        workingHours: {
          sunday: [{ start: '09:15', end: '11:45' }],
          saturday: [{ start: '10:00', end: '15:00' }],
        },
        blocks: [],
      },
    ],
  }
}

const PROCEDURE = '77777777-0000-4000-8000-000000000001'

function contractServices(): ServiceRecord[] {
  return [
    {
      id: PROCEDURE,
      clinicId: CLINIC,
      name: 'Procedimento Teste',
      durationMinutes: 60,
    },
    {
      id: '77777777-0000-4000-8000-000000000002',
      clinicId: OTHER_CLINIC,
      name: 'Retorno de Outra Clínica',
      durationMinutes: 15,
    },
  ]
}

/** Instante no relógio de São Paulo, em 2027-03-02 salvo outra data. */
function instant(time: string, date = '2027-03-02'): Date {
  return new Date(`${date}T${time}:00-03:00`)
}

function newAppointment(
  from = '09:00',
  to = '09:30',
  overrides: Partial<NewAppointment> = {},
): NewAppointment {
  const start = instant(from)
  const end = instant(to)
  return {
    professionalId: ANA,
    patientName: 'Paciente Teste',
    start,
    end,
    durationMinutes: (end.getTime() - start.getTime()) / 60_000,
    serviceId: null,
    override: null,
    ...overrides,
  }
}

const wholeDay = () => ({
  start: instant('00:00'),
  end: instant('00:00', '2027-03-03'),
})

const cancellation = () => ({
  cancelledAt: new Date('2027-03-01T15:00:00.000Z'),
  reason: 'Paciente pediu para desmarcar',
})

const MALFORMED_IDS: [string, (id: string) => string][] = [
  ['um texto qualquer', () => 'abc'],
  ['vazio', () => ''],
  ['um UUID incompleto', (id) => id.slice(0, -1)],
  ['o UUID sem hífens', (id) => id.replaceAll('-', '')],
  ['o UUID entre chaves', (id) => `{${id}}`],
]

/** Os sete dias, para "chave ausente" e "lista vazia" valerem o mesmo. */
function allWeekdays(hours: WorkingHours) {
  return {
    sunday: [],
    monday: [],
    tuesday: [],
    wednesday: [],
    thursday: [],
    friday: [],
    saturday: [],
    ...hours,
  }
}

const byReason = <T extends { reason: string }>(blocks: readonly T[]) =>
  [...blocks].sort((a, b) => a.reason.localeCompare(b.reason))

export function repositoryContract(
  createRepositories: RepositoryFactory,
): void {
  let repositories: Repositories

  beforeEach(async () => {
    repositories = await createRepositories(contractSeed())
  })

  const listIds = async (professionalId = ANA, period = wholeDay()) =>
    (
      await repositories.appointments.listByProfessional(professionalId, period)
    ).map((appointment) => appointment.id)

  describe('clínica', () => {
    it.each(contractSeed().clinics)(
      'devolve $name por id, só com os bloqueios dela',
      async (expected) => {
        const clinic = await repositories.clinics.findById(expected.id)

        expect(clinic).toMatchObject({
          id: expected.id,
          name: expected.name,
          timeZone: expected.timeZone,
          minNoticeMinutes: expected.minNoticeMinutes,
          horizonDays: expected.horizonDays,
        })
        expect(byReason(clinic!.blocks)).toEqual(byReason(expected.blocks))
      },
    )

    it('devolve null para uma clínica que não existe', async () => {
      expect(await repositories.clinics.findById(UNKNOWN)).toBeNull()
    })

    it.each(MALFORMED_IDS)(
      'trata como não encontrada quando o id é %s',
      async (_case, malform) => {
        expect(await repositories.clinics.findById(malform(CLINIC))).toBeNull()
      },
    )
  })

  describe('profissional', () => {
    it.each(contractSeed().professionals)(
      'devolve $name por id, com a clínica e a duração',
      async (expected) => {
        const professional = await repositories.professionals.findById(
          expected.id,
        )

        expect(professional).toMatchObject({
          id: expected.id,
          clinicId: expected.clinicId,
          name: expected.name,
          durationMinutes: expected.durationMinutes,
        })
      },
    )

    it.each(contractSeed().professionals)(
      'devolve o expediente de $name por nome de dia, em HH:MM e em ordem',
      async (expected) => {
        const professional = await repositories.professionals.findById(
          expected.id,
        )

        expect(allWeekdays(professional!.workingHours)).toEqual(
          allWeekdays(expected.workingHours),
        )
      },
    )

    it.each(contractSeed().professionals)(
      'devolve só os bloqueios próprios de $name',
      async (expected) => {
        const professional = await repositories.professionals.findById(
          expected.id,
        )

        expect(professional!.blocks).toEqual([...expected.blocks])
      },
    )

    it('devolve null para um profissional que não existe', async () => {
      expect(await repositories.professionals.findById(UNKNOWN)).toBeNull()
    })

    it.each(MALFORMED_IDS)(
      'trata como não encontrado quando o id é %s',
      async (_case, malform) => {
        expect(
          await repositories.professionals.findById(malform(ANA)),
        ).toBeNull()
      },
    )
  })

  describe('serviço', () => {
    beforeEach(async () => {
      repositories = await createRepositories({
        ...contractSeed(),
        services: contractServices(),
      })
    })

    it.each(contractServices())(
      'devolve $name por id, com a clínica e a duração',
      async (expected) => {
        expect(await repositories.services.findById(expected.id)).toEqual(
          expected,
        )
      },
    )

    it('devolve null para um serviço que não existe', async () => {
      expect(await repositories.services.findById(UNKNOWN)).toBeNull()
    })

    it.each(MALFORMED_IDS)(
      'trata como não encontrado quando o id é %s',
      async (_case, malform) => {
        expect(
          await repositories.services.findById(malform(PROCEDURE)),
        ).toBeNull()
      },
    )

    it('alterar o serviço devolvido não altera o gravado', async () => {
      const found = await repositories.services.findById(PROCEDURE)
      found!.durationMinutes = 5

      expect(await repositories.services.findById(PROCEDURE)).toMatchObject({
        durationMinutes: 60,
      })
    })

    it('guarda o serviceId e a duração na consulta', async () => {
      const { id } = await repositories.appointments.create(
        newAppointment('09:00', '10:00', { serviceId: PROCEDURE }),
      )

      expect(await repositories.appointments.findById(id)).toMatchObject({
        serviceId: PROCEDURE,
        durationMinutes: 60,
        end: instant('10:00'),
      })
    })
  })

  describe('gravar e buscar consulta', () => {
    it('devolve a consulta gravada como marcada e com id UUID', async () => {
      const data = newAppointment()

      const created = await repositories.appointments.create(data)

      expect(created).toEqual({
        ...data,
        id: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
        ),
        status: 'scheduled',
        cancelledAt: null,
        cancellationReason: null,
      })
    })

    it('encontra por id a consulta gravada', async () => {
      const created = await repositories.appointments.create(newAppointment())

      expect(await repositories.appointments.findById(created.id)).toEqual(
        created,
      )
    })

    it('devolve null para uma consulta que não existe', async () => {
      expect(await repositories.appointments.findById(UNKNOWN)).toBeNull()
    })

    it.each(MALFORMED_IDS)(
      'trata como não encontrada quando o id é %s',
      async (_case, malform) => {
        const created = await repositories.appointments.create(newAppointment())

        expect(
          await repositories.appointments.findById(malform(created.id)),
        ).toBeNull()
      },
    )

    it('alterar os objetos de entrada e de saída não altera o gravado', async () => {
      const data = newAppointment()
      const created = await repositories.appointments.create(data)
      const id = created.id

      data.start.setTime(0)
      created.end.setTime(0)
      created.patientName = 'Outro Nome'
      const found = await repositories.appointments.findById(id)
      found!.status = 'cancelled'

      expect(await repositories.appointments.findById(id)).toMatchObject({
        patientName: 'Paciente Teste',
        start: instant('09:00'),
        end: instant('09:30'),
        status: 'scheduled',
      })
    })
  })

  describe('encaixe (API-CA-50)', () => {
    const override = (): AppointmentOverride => ({
      reason: 'Paciente com dor',
      overriddenRules: ['CLINIC_BLOCKED', 'OUTSIDE_WORKING_HOURS'],
      at: new Date('2027-03-01T10:00:00.123Z'),
    })

    const createOverride = (data = override()) =>
      repositories.appointments.create(
        newAppointment('19:00', '19:30', { override: data }),
      )

    it('create devolve a consulta com o encaixe', async () => {
      const created = await createOverride()

      expect(created.override).toEqual(override())
    })

    it('findById devolve o encaixe gravado', async () => {
      const { id } = await createOverride()

      const found = await repositories.appointments.findById(id)

      expect(found?.override).toEqual(override())
    })

    it('listByProfessional devolve o encaixe gravado', async () => {
      await createOverride()

      const [listed] = await repositories.appointments.listByProfessional(
        ANA,
        wholeDay(),
      )

      expect(listed?.override).toEqual(override())
    })

    it('cancel mantém o encaixe', async () => {
      const { id } = await createOverride()

      const cancelled = await repositories.appointments.cancel(
        id,
        cancellation(),
      )

      expect(cancelled?.override).toEqual(override())
      expect((await repositories.appointments.findById(id))?.override).toEqual(
        override(),
      )
    })

    it('guarda a lista vazia de regras ignoradas como lista vazia', async () => {
      const data = { ...override(), overriddenRules: [] }
      const { id } = await createOverride(data)

      const found = await repositories.appointments.findById(id)

      expect(found?.override).toEqual(data)
    })

    it('devolve override null na consulta sem encaixe', async () => {
      const { id } = await repositories.appointments.create(newAppointment())

      const found = await repositories.appointments.findById(id)

      expect(found?.override).toBeNull()
    })

    it('alterar o encaixe de entrada e de saída não altera o gravado', async () => {
      const data = override()
      const created = await createOverride(data)

      data.overriddenRules.push('TOO_SOON')
      data.at.setTime(0)
      created.override!.reason = 'Outro motivo'
      const found = await repositories.appointments.findById(created.id)
      found!.override!.overriddenRules.length = 0

      expect(
        (await repositories.appointments.findById(created.id))?.override,
      ).toEqual(override())
    })

    it('encaixe sobre horário ocupado é recusado como qualquer consulta', async () => {
      await repositories.appointments.create(newAppointment('19:00', '19:30'))

      await expect(createOverride()).rejects.toBeInstanceOf(
        AppointmentConflictError,
      )
    })
  })

  describe('listar consultas de um período', () => {
    const period = () => ({ start: instant('09:00'), end: instant('12:00') })

    it.each([
      ['começa antes e termina dentro', '08:45', '09:15'],
      ['está toda dentro', '10:00', '10:30'],
      ['começa dentro e termina depois', '11:45', '12:15'],
      ['cobre o período inteiro', '08:00', '13:00'],
      ['é exatamente o período', '09:00', '12:00'],
    ])('inclui a consulta que %s', async (_case, from, to) => {
      const { id } = await repositories.appointments.create(
        newAppointment(from, to),
      )

      expect(await listIds(ANA, period())).toEqual([id])
    })

    it.each([
      ['termina antes', '08:00', '08:30'],
      ['termina quando ele começa', '08:30', '09:00'],
      ['começa quando ele termina', '12:00', '12:30'],
      ['começa depois', '14:00', '14:30'],
    ])('deixa de fora a consulta que %s', async (_case, from, to) => {
      await repositories.appointments.create(newAppointment(from, to))

      expect(await listIds(ANA, period())).toEqual([])
    })

    it('ordena por início, qualquer que seja a ordem de gravação', async () => {
      const late = await repositories.appointments.create(
        newAppointment('11:00', '11:30'),
      )
      const early = await repositories.appointments.create(
        newAppointment('09:00', '09:30'),
      )
      const middle = await repositories.appointments.create(
        newAppointment('10:00', '10:30'),
      )

      expect(await listIds()).toEqual([early.id, middle.id, late.id])
    })

    it('inclui a cancelada, com o status e o motivo', async () => {
      const { id } = await repositories.appointments.create(newAppointment())
      await repositories.appointments.cancel(id, cancellation())

      const listed = await repositories.appointments.listByProfessional(
        ANA,
        wholeDay(),
      )

      expect(listed).toEqual([
        expect.objectContaining({
          id,
          status: 'cancelled',
          cancelledAt: cancellation().cancelledAt,
          cancellationReason: cancellation().reason,
        }),
      ])
    })

    it('não traz consulta de outro profissional', async () => {
      await repositories.appointments.create(
        newAppointment('09:00', '09:45', { professionalId: BRUNO }),
      )

      expect(await listIds(ANA)).toEqual([])
    })

    it.each([['um UUID que não existe', () => UNKNOWN], ...MALFORMED_IDS])(
      'devolve lista vazia quando o profissional é %s',
      async (_case, malform) => {
        await repositories.appointments.create(newAppointment())

        expect(await listIds(malform(ANA))).toEqual([])
      },
    )
  })

  describe('marcação dupla', () => {
    let first: Appointment

    beforeEach(async () => {
      first = await repositories.appointments.create(newAppointment())
    })

    it.each([
      ['o mesmo horário', '09:00', '09:30'],
      ['início antes e fim no meio', '08:45', '09:15'],
      ['início no meio e fim depois', '09:15', '09:45'],
      ['um intervalo dentro do outro', '09:10', '09:20'],
      ['um intervalo que cobre o outro', '08:30', '10:00'],
    ])(
      'recusa com AppointmentConflictError quando há %s',
      async (_case, from, to) => {
        await expect(
          repositories.appointments.create(newAppointment(from, to)),
        ).rejects.toBeInstanceOf(AppointmentConflictError)
      },
    )

    it('não grava a consulta recusada', async () => {
      await expect(
        repositories.appointments.create(newAppointment('09:15', '09:45')),
      ).rejects.toBeInstanceOf(AppointmentConflictError)

      expect(await listIds()).toEqual([first.id])
    })

    it.each([
      ['começa quando a outra termina', '09:30', '10:00'],
      ['termina quando a outra começa', '08:30', '09:00'],
    ])('aceita a consulta que %s', async (_case, from, to) => {
      const second = await repositories.appointments.create(
        newAppointment(from, to),
      )

      expect(await listIds()).toHaveLength(2)
      expect(await listIds()).toContain(second.id)
    })

    it('aceita o mesmo horário para outro profissional', async () => {
      await expect(
        repositories.appointments.create(
          newAppointment('09:00', '09:30', { professionalId: BRUNO }),
        ),
      ).resolves.toMatchObject({ professionalId: BRUNO, status: 'scheduled' })
    })

    it('aceita nova consulta no horário de uma cancelada', async () => {
      await repositories.appointments.cancel(first.id, cancellation())

      const second = await repositories.appointments.create(newAppointment())

      expect(second).toMatchObject({ status: 'scheduled' })
      expect(second.id).not.toBe(first.id)
    })
  })

  describe('cancelar', () => {
    let created: Appointment

    beforeEach(async () => {
      created = await repositories.appointments.create(newAppointment())
    })

    const later = () => ({
      cancelledAt: new Date('2027-03-01T18:00:00.000Z'),
      reason: 'Outro motivo',
    })

    it('muda o status e grava o instante e o motivo', async () => {
      const cancelled = await repositories.appointments.cancel(
        created.id,
        cancellation(),
      )

      const expected = {
        ...created,
        status: 'cancelled' as const,
        cancelledAt: cancellation().cancelledAt,
        cancellationReason: cancellation().reason,
      }
      expect(cancelled).toEqual(expected)
      expect(await repositories.appointments.findById(created.id)).toEqual(
        expected,
      )
    })

    it('cancelar de novo devolve a já cancelada, com o primeiro instante e motivo', async () => {
      const first = await repositories.appointments.cancel(
        created.id,
        cancellation(),
      )

      const second = await repositories.appointments.cancel(created.id, later())

      expect(second).toEqual(first)
      expect(second).toMatchObject({
        cancelledAt: cancellation().cancelledAt,
        cancellationReason: cancellation().reason,
      })
      expect(await repositories.appointments.findById(created.id)).toEqual(
        first,
      )
    })

    it('dois cancelamentos simultâneos devolvem o mesmo instante e motivo', async () => {
      const [a, b] = await Promise.all([
        repositories.appointments.cancel(created.id, cancellation()),
        repositories.appointments.cancel(created.id, later()),
      ])

      expect(a).toEqual(b)
      expect(await repositories.appointments.findById(created.id)).toEqual(a)
    })

    it('não mexe nas outras consultas', async () => {
      const other = await repositories.appointments.create(
        newAppointment('10:00', '10:30'),
      )

      await repositories.appointments.cancel(created.id, cancellation())

      expect(await repositories.appointments.findById(other.id)).toEqual(other)
    })

    it('devolve null para uma consulta que não existe', async () => {
      expect(
        await repositories.appointments.cancel(UNKNOWN, cancellation()),
      ).toBeNull()
    })

    it.each(MALFORMED_IDS)(
      'devolve null e não cancela quando o id é %s',
      async (_case, malform) => {
        const result = await repositories.appointments.cancel(
          malform(created.id),
          cancellation(),
        )

        expect(result).toBeNull()
        expect(
          await repositories.appointments.findById(created.id),
        ).toMatchObject({ status: 'scheduled' })
      },
    )
  })

  describe('leituras da agenda (API-CA-53 e 54)', () => {
    const PROFESSIONAL_OF_OTHER = '88888888-8888-4888-8888-888888888888'

    // Gravados fora da ordem alfabética, e com ids em ordem diferente da dos
    // nomes, para a ordem só poder vir do repositório.
    function agendaSeed(): ContractSeed {
      const base = contractSeed()
      const [ana, bruno] = base.professionals
      return {
        clinics: base.clinics,
        professionals: [
          bruno!,
          {
            id: PROFESSIONAL_OF_OTHER,
            clinicId: OTHER_CLINIC,
            name: 'Beatriz Teste',
            specialty: 'Pediatria',
            durationMinutes: 20,
            workingHours: {},
            blocks: [],
          },
          ana!,
        ],
        services: [
          {
            id: '77777777-0000-4000-8000-000000000011',
            clinicId: CLINIC,
            name: 'Retorno',
            durationMinutes: 15,
          },
          {
            id: '77777777-0000-4000-8000-000000000012',
            clinicId: CLINIC,
            name: 'Procedimento',
            durationMinutes: 60,
          },
          {
            id: '77777777-0000-4000-8000-000000000013',
            clinicId: CLINIC,
            name: 'Consulta',
            durationMinutes: 30,
          },
          {
            id: '77777777-0000-4000-8000-000000000014',
            clinicId: OTHER_CLINIC,
            name: 'Exame de Outra Clínica',
            durationMinutes: 45,
          },
        ],
      }
    }

    /** De 2027-03-02 00:00 a 2027-03-04 00:00 no relógio da clínica. */
    const twoDays = () => ({
      start: instant('00:00'),
      end: instant('00:00', '2027-03-04'),
    })

    /** Consulta de 30 minutos que começa em `date` às `time`. */
    function startingAt(date: string, time: string, professionalId = ANA) {
      const start = instant(time, date)
      return repositories.appointments.create(
        newAppointment('09:00', '09:30', {
          professionalId,
          start,
          end: new Date(start.getTime() + 30 * 60_000),
        }),
      )
    }

    const clinicIds = async (clinicId = CLINIC) =>
      (await repositories.appointments.listByClinic(clinicId, twoDays())).map(
        (appointment) => appointment.id,
      )

    beforeEach(async () => {
      repositories = await createRepositories(agendaSeed())
    })

    it('lista os profissionais da clínica por nome, com a especialidade e a duração', async () => {
      expect(await repositories.professionals.listByClinic(CLINIC)).toEqual([
        {
          id: ANA,
          clinicId: CLINIC,
          name: 'Ana Teste',
          specialty: 'Clínica geral',
          durationMinutes: 30,
        },
        {
          id: BRUNO,
          clinicId: CLINIC,
          name: 'Bruno Teste',
          specialty: 'Dermatologia',
          durationMinutes: 45,
        },
      ])
    })

    it('lista os serviços da clínica por nome', async () => {
      const services = await repositories.services.listByClinic(CLINIC)

      expect(services).toEqual(
        ['Consulta', 'Procedimento', 'Retorno'].map((name) =>
          agendaSeed().services!.find((service) => service.name === name)!,
        ),
      )
    })

    it('traz as consultas de todos os profissionais da clínica, por início', async () => {
      const late = await startingAt('2027-03-03', '09:00')
      const early = await startingAt('2027-03-02', '10:00', BRUNO)
      const middle = await startingAt('2027-03-02', '11:00')

      expect(await clinicIds()).toEqual([early.id, middle.id, late.id])
    })

    it('devolve a consulta igual à do findById', async () => {
      const { id } = await startingAt('2027-03-02', '09:00')

      expect(
        await repositories.appointments.listByClinic(CLINIC, twoDays()),
      ).toEqual([(await repositories.appointments.findById(id))!])
    })

    it('inclui marcadas e canceladas', async () => {
      const scheduled = await startingAt('2027-03-02', '09:00')
      const cancelled = await startingAt('2027-03-02', '10:00')
      await repositories.appointments.cancel(cancelled.id, cancellation())

      const listed = await repositories.appointments.listByClinic(
        CLINIC,
        twoDays(),
      )

      expect(listed.map(({ id, status }) => [id, status])).toEqual([
        [scheduled.id, 'scheduled'],
        [cancelled.id, 'cancelled'],
      ])
    })

    it('desempata o mesmo início pelo id', async () => {
      const ids: string[] = []
      // Canceladas não ocupam o horário: várias cabem no mesmo início. São
      // seis para a ordem de gravação não coincidir com a dos ids por acaso.
      for (let index = 0; index < 6; index++) {
        const { id } = await startingAt('2027-03-02', '09:00')
        await repositories.appointments.cancel(id, cancellation())
        ids.push(id)
      }

      expect(await clinicIds()).toEqual([...ids].sort())
    })

    it('deixa de fora os profissionais, serviços e consultas de outra clínica', async () => {
      const mine = await startingAt('2027-03-02', '09:00')
      const theirs = await startingAt(
        '2027-03-02',
        '09:00',
        PROFESSIONAL_OF_OTHER,
      )

      expect(await clinicIds()).toEqual([mine.id])
      expect(await clinicIds(OTHER_CLINIC)).toEqual([theirs.id])
      expect(
        (await repositories.professionals.listByClinic(OTHER_CLINIC)).map(
          ({ name }) => name,
        ),
      ).toEqual(['Beatriz Teste'])
      expect(
        (await repositories.services.listByClinic(OTHER_CLINIC)).map(
          ({ name }) => name,
        ),
      ).toEqual(['Exame de Outra Clínica'])
    })

    it.each([
      ['exatamente no começo do período', '2027-03-02', '00:00'],
      [
        'às 23:30 do último dia, terminando no dia seguinte',
        '2027-03-03',
        '23:30',
      ],
    ])('inclui a consulta que começa %s', async (_case, date, time) => {
      const { id } = await startingAt(date, time)

      expect(await clinicIds()).toEqual([id])
    })

    it.each([
      ['à 00:00 do dia seguinte ao último', '2027-03-04', '00:00'],
      ['na véspera, mesmo terminando dentro do período', '2027-03-01', '23:45'],
    ])('deixa de fora a consulta que começa %s', async (_case, date, time) => {
      await startingAt(date, time)

      expect(await clinicIds()).toEqual([])
    })

    it('devolve lista vazia num período sem consultas', async () => {
      await startingAt('2027-03-10', '09:00')

      expect(await clinicIds()).toEqual([])
    })

    it.each([['um UUID que não existe', () => UNKNOWN], ...MALFORMED_IDS])(
      'devolve as três listas vazias quando a clínica é %s',
      async (_case, malform) => {
        await startingAt('2027-03-02', '09:00')
        const id = malform(CLINIC)

        expect(await repositories.professionals.listByClinic(id)).toEqual([])
        expect(await repositories.services.listByClinic(id)).toEqual([])
        expect(await clinicIds(id)).toEqual([])
      },
    )
  })

  describe('mudar o status (API-CA-55, API-D-25)', () => {
    let created: Appointment

    beforeEach(async () => {
      created = await repositories.appointments.create(newAppointment())
    })

    const update = (
      to: 'confirmed' | 'completed' | 'no_show',
      from: Appointment['status'] = 'scheduled',
      id = created.id,
      start = created.start,
    ) => repositories.appointments.updateStatus(id, { from, to, start })

    const stored = () => repositories.appointments.findById(created.id)

    it.each(['confirmed', 'completed', 'no_show'] as const)(
      'muda para %s e não mexe no resto',
      async (to) => {
        const expected = { ...created, status: to }

        expect(await update(to)).toEqual(expected)
        expect(await stored()).toEqual(expected)
      },
    )

    it('devolve null e não muda se o status já não é o esperado', async () => {
      await update('confirmed')

      expect(await update('no_show', 'scheduled')).toBeNull()
      expect(await stored()).toMatchObject({ status: 'confirmed' })
    })

    it.each(['confirmed', 'completed', 'no_show'] as const)(
      'não muda para %s se o início já não é o lido',
      async (to) => {
        const moved = await repositories.appointments.reschedule(created.id, {
          start: instant('10:00'),
          end: instant('10:30'),
          fromStart: created.start,
        })

        expect(await update(to)).toBeNull()
        expect(await stored()).toEqual(moved!)
      },
    )

    it('muda quando o início informado é o atual, depois de remarcada', async () => {
      await repositories.appointments.reschedule(created.id, {
        start: instant('10:00'),
        end: instant('10:30'),
        fromStart: created.start,
      })

      expect(
        await update('confirmed', 'scheduled', created.id, instant('10:00')),
      ).toMatchObject({ status: 'confirmed', start: instant('10:00') })
    })

    it('não muda uma consulta cancelada', async () => {
      await repositories.appointments.cancel(created.id, cancellation())

      expect(await update('confirmed')).toBeNull()
      expect(await stored()).toMatchObject({ status: 'cancelled' })
    })

    it('de duas mudanças simultâneas a partir do mesmo status, só uma vale', async () => {
      const results = await Promise.all([
        update('completed'),
        update('no_show'),
      ])

      const winners = results.filter((result) => result !== null)
      expect(winners).toHaveLength(1)
      expect(await stored()).toEqual(winners[0]!)
    })

    it('devolve null para uma consulta que não existe', async () => {
      expect(await update('confirmed', 'scheduled', UNKNOWN)).toBeNull()
    })

    it.each(MALFORMED_IDS)(
      'devolve null e não muda quando o id é %s',
      async (_case, malform) => {
        expect(
          await update('confirmed', 'scheduled', malform(created.id)),
        ).toBeNull()
        expect(await stored()).toEqual(created)
      },
    )

    it('alterar a consulta devolvida não altera a gravada', async () => {
      const updated = await update('confirmed')
      updated!.start.setTime(0)

      expect(await stored()).toMatchObject({ start: instant('09:00') })
    })

    it.each(['confirmed', 'completed', 'no_show'] as const)(
      'a consulta %s continua ocupando o horário (API-CA-52)',
      async (to) => {
        await update(to)

        await expect(
          repositories.appointments.create(newAppointment()),
        ).rejects.toBeInstanceOf(AppointmentConflictError)
      },
    )

    it('as listagens trazem o status novo', async () => {
      await update('no_show')

      const [byProfessional] =
        await repositories.appointments.listByProfessional(ANA, wholeDay())
      const [byClinic] = await repositories.appointments.listByClinic(
        CLINIC,
        wholeDay(),
      )

      expect(byProfessional?.status).toBe('no_show')
      expect(byClinic?.status).toBe('no_show')
    })
  })

  describe('remarcar (API-CA-60 e 61, API-D-27)', () => {
    let created: Appointment

    beforeEach(async () => {
      created = await repositories.appointments.create(
        newAppointment('09:00', '09:30', {
          override: {
            reason: 'Paciente com dor',
            overriddenRules: ['OUTSIDE_WORKING_HOURS'],
            at: new Date('2027-03-01T10:00:00.000Z'),
          },
        }),
      )
    })

    const slot = (from = '10:00', to = '10:30') => ({
      start: instant(from),
      end: instant(to),
    })

    const reschedule = (
      interval = slot(),
      id = created.id,
      fromStart = created.start,
    ) => repositories.appointments.reschedule(id, { ...interval, fromStart })

    const stored = () => repositories.appointments.findById(created.id)

    const moveTo = (status: 'confirmed' | 'completed' | 'no_show') =>
      repositories.appointments.updateStatus(created.id, {
        from: 'scheduled',
        to: status,
        start: created.start,
      })

    it('muda o horário, apaga o encaixe e mantém o resto', async () => {
      const expected = { ...created, ...slot(), override: null }

      expect(await reschedule()).toEqual(expected)
      expect(await stored()).toEqual(expected)
    })

    it.each(['confirmed', 'no_show'] as const)(
      'remarca a consulta %s, que volta a scheduled',
      async (status) => {
        await moveTo(status)

        expect(await reschedule()).toMatchObject({
          ...slot(),
          status: 'scheduled',
        })
      },
    )

    it('não remarca se o início já não é o lido', async () => {
      const moved = await reschedule()

      expect(await reschedule(slot('11:00', '11:30'))).toBeNull()
      expect(await stored()).toEqual(moved!)
    })

    it('não remarca de novo para o mesmo horário com o início antigo', async () => {
      const moved = await reschedule()

      expect(await reschedule()).toBeNull()
      expect(await stored()).toEqual(moved!)
    })

    it('de duas remarcações simultâneas a partir do mesmo início, só uma vale', async () => {
      const results = await Promise.all([
        reschedule(slot('10:00', '10:30')),
        reschedule(slot('11:00', '11:30')),
      ])

      const winners = results.filter((result) => result !== null)
      expect(winners).toHaveLength(1)
      expect(await stored()).toEqual(winners[0]!)
    })

    it('não remarca uma consulta cancelada', async () => {
      await repositories.appointments.cancel(created.id, cancellation())
      const before = await stored()

      expect(await reschedule()).toBeNull()
      expect(await stored()).toEqual(before)
    })

    it('não remarca uma consulta realizada', async () => {
      await moveTo('completed')
      const before = await stored()

      expect(await reschedule()).toBeNull()
      expect(await stored()).toEqual(before)
    })

    it('aceita um horário que só se sobrepõe ao antigo dela', async () => {
      expect(await reschedule(slot('09:15', '09:45'))).toMatchObject(
        slot('09:15', '09:45'),
      )
    })

    it('recusa com AppointmentConflictError o horário de outra e não muda', async () => {
      await repositories.appointments.create(newAppointment('10:00', '10:30'))

      await expect(reschedule(slot('10:15', '10:45'))).rejects.toBeInstanceOf(
        AppointmentConflictError,
      )
      expect(await stored()).toEqual(created)
    })

    it('aceita o horário de uma cancelada', async () => {
      const other = await repositories.appointments.create(
        newAppointment('10:00', '10:30'),
      )
      await repositories.appointments.cancel(other.id, cancellation())

      expect(await reschedule()).toMatchObject(slot())
    })

    it('libera o horário antigo e ocupa o novo', async () => {
      await reschedule()

      await expect(
        repositories.appointments.create(newAppointment('09:00', '09:30')),
      ).resolves.toMatchObject({ status: 'scheduled' })
      await expect(
        repositories.appointments.create(newAppointment('10:00', '10:30')),
      ).rejects.toBeInstanceOf(AppointmentConflictError)
    })

    it('com um cancelamento ao mesmo tempo, a consulta termina cancelada', async () => {
      await Promise.all([
        reschedule(),
        repositories.appointments.cancel(created.id, cancellation()),
      ])

      expect(await stored()).toMatchObject({ status: 'cancelled' })
    })

    it('devolve null para uma consulta que não existe', async () => {
      expect(await reschedule(slot(), UNKNOWN)).toBeNull()
    })

    it.each(MALFORMED_IDS)(
      'devolve null e não muda quando o id é %s',
      async (_case, malform) => {
        expect(await reschedule(slot(), malform(created.id))).toBeNull()
        expect(await stored()).toEqual(created)
      },
    )

    it('alterar o intervalo de entrada não altera o gravado', async () => {
      const interval = slot()
      await reschedule(interval)
      interval.start.setTime(0)

      expect(await stored()).toMatchObject({ start: instant('10:00') })
    })
  })

  describe('cancelar com os status novos (API-CA-57, API-D-26)', () => {
    let created: Appointment

    beforeEach(async () => {
      created = await repositories.appointments.create(newAppointment())
    })

    const moveTo = (status: 'confirmed' | 'completed' | 'no_show') =>
      repositories.appointments.updateStatus(created.id, {
        from: 'scheduled',
        to: status,
        start: created.start,
      })

    it.each(['confirmed', 'no_show'] as const)(
      'cancela a consulta %s e libera o horário',
      async (status) => {
        await moveTo(status)

        const cancelled = await repositories.appointments.cancel(
          created.id,
          cancellation(),
        )

        expect(cancelled).toEqual({
          ...created,
          status: 'cancelled',
          cancelledAt: cancellation().cancelledAt,
          cancellationReason: cancellation().reason,
        })
        await expect(
          repositories.appointments.create(newAppointment()),
        ).resolves.toMatchObject({ status: 'scheduled' })
      },
    )

    it('devolve a consulta realizada sem mudar nada', async () => {
      await moveTo('completed')
      const expected = { ...created, status: 'completed' as const }

      expect(
        await repositories.appointments.cancel(created.id, cancellation()),
      ).toEqual(expected)
      expect(await repositories.appointments.findById(created.id)).toEqual(
        expected,
      )
    })
  })

  describe('desfazer o cancelamento (API-CA-58 e 59, API-D-28)', () => {
    let created: Appointment

    beforeEach(async () => {
      created = await repositories.appointments.create(
        newAppointment('09:00', '09:30', {
          serviceId: null,
          override: {
            reason: 'Paciente com dor',
            overriddenRules: ['OUTSIDE_WORKING_HOURS'],
            at: new Date('2027-03-01T10:00:00.000Z'),
          },
        }),
      )
    })

    const cancel = () =>
      repositories.appointments.cancel(created.id, cancellation())

    const undo = (id = created.id) =>
      repositories.appointments.undoCancellation(id)

    const stored = () => repositories.appointments.findById(created.id)

    const moveTo = (status: 'confirmed' | 'completed' | 'no_show') =>
      repositories.appointments.updateStatus(created.id, {
        from: 'scheduled',
        to: status,
        start: created.start,
      })

    it.each(['scheduled', 'confirmed', 'no_show'] as const)(
      'volta a consulta %s ao que era antes de cancelar',
      async (status) => {
        if (status !== 'scheduled') await moveTo(status)
        await cancel()
        const expected = { ...created, status }

        expect(await undo()).toEqual(expected)
        expect(await stored()).toEqual(expected)
      },
    )

    it('volta a ocupar o horário', async () => {
      await cancel()
      await undo()

      await expect(
        repositories.appointments.create(newAppointment()),
      ).rejects.toBeInstanceOf(AppointmentConflictError)
    })

    it('o segundo cancelamento não troca o status guardado', async () => {
      await moveTo('confirmed')
      await cancel()
      await cancel()

      expect(await undo()).toMatchObject({ status: 'confirmed' })
    })

    it('depois de desfazer, um novo cancelamento guarda o status novo', async () => {
      await cancel()
      await undo()
      await moveTo('confirmed')
      await cancel()

      expect(await undo()).toMatchObject({ status: 'confirmed' })
    })

    it('devolve null na segunda vez, sem mudar nada', async () => {
      await cancel()
      await undo()

      expect(await undo()).toBeNull()
      expect(await stored()).toEqual(created)
    })

    it.each(['scheduled', 'confirmed', 'completed', 'no_show'] as const)(
      'devolve null para uma consulta %s, que não está cancelada',
      async (status) => {
        if (status !== 'scheduled') await moveTo(status)
        const before = await stored()

        expect(await undo()).toBeNull()
        expect(await stored()).toEqual(before)
      },
    )

    it('com o horário ocupado, rejeita e guarda o status para depois', async () => {
      await moveTo('confirmed')
      await cancel()
      const cancelled = await stored()
      const other = await repositories.appointments.create(
        newAppointment('09:15', '09:45'),
      )

      await expect(undo()).rejects.toBeInstanceOf(AppointmentConflictError)
      expect(await stored()).toEqual(cancelled)

      await repositories.appointments.cancel(other.id, cancellation())
      expect(await undo()).toMatchObject({ status: 'confirmed' })
    })

    it('aceita quando a outra só encosta', async () => {
      await cancel()
      await repositories.appointments.create(newAppointment('09:30', '10:00'))

      expect(await undo()).toMatchObject({ status: 'scheduled' })
    })

    it('de dois pedidos simultâneos, só um desfaz', async () => {
      await cancel()

      const results = await Promise.all([undo(), undo()])

      expect(results.filter((result) => result !== null)).toHaveLength(1)
      expect(await stored()).toEqual(created)
    })

    it('contra uma marcação no mesmo horário, só uma fica ativa', async () => {
      await cancel()

      const results = await Promise.allSettled([
        undo(),
        repositories.appointments.create(newAppointment()),
      ])

      // Uma vence; a outra perde por horário ocupado, não por outro erro.
      const lost = results.filter((result) => result.status === 'rejected')
      expect(lost).toHaveLength(1)
      expect(lost[0]!.reason).toBeInstanceOf(AppointmentConflictError)
      const [undone] = results
      if (undone.status === 'fulfilled') expect(undone.value).not.toBeNull()
      const active = (
        await repositories.appointments.listByProfessional(ANA, wholeDay())
      ).filter(({ status }) => status !== 'cancelled')
      expect(active).toHaveLength(1)
    })

    it('devolve null para uma consulta que não existe', async () => {
      expect(await undo(UNKNOWN)).toBeNull()
    })

    it.each(MALFORMED_IDS)(
      'devolve null e não muda quando o id é %s',
      async (_case, malform) => {
        await cancel()
        const before = await stored()

        expect(await undo(malform(created.id))).toBeNull()
        expect(await stored()).toEqual(before)
      },
    )

    it('alterar a consulta devolvida não altera a gravada', async () => {
      await cancel()
      const restored = await undo()
      restored!.start.setTime(0)

      expect(await stored()).toMatchObject({ start: instant('09:00') })
    })
  })
}
