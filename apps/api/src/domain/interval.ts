// Intervalo semiaberto [start, end) (API-D-06). Assinatura da B2-T1; a regra
// chega na B2-T2. O contrato está no topo de test/domain/interval.test.ts.

export interface Interval {
  start: Date
  end: Date
}

export function overlaps(a: Interval, b: Interval): boolean {
  throw new Error('não implementado')
}
