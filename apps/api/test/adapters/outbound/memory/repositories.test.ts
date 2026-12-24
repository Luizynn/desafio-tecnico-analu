/** Contrato dos repositórios no adaptador em memória (API-CA-43). */
import { describe } from 'bun:test'
import { createMemoryRepositories } from '../../../../src/adapters/outbound/memory'
import { repositoryContract } from '../repository-contract'

describe('repositórios em memória', () => {
  repositoryContract(async (seed) => createMemoryRepositories(seed))
})
