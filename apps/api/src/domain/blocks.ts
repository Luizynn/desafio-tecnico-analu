// Bloqueios de agenda (API-D-10). O contrato está no topo de
// test/domain/blocks.test.ts.

import type { Block, Clinic, Professional } from './entities'
import type { Interval } from './interval'

export class InvalidBlockError extends Error {
  override name = 'InvalidBlockError'
}

export interface BlockingBlocks {
  clinic: Block | null
  professional: Block | null
}

export function createBlock(data: Block): Block {
  throw new Error('não implementado')
}

export function findBlocks(
  interval: Interval,
  clinic: Clinic,
  professional: Professional,
): BlockingBlocks {
  throw new Error('não implementado')
}
