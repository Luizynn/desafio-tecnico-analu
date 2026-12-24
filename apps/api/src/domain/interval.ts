// Intervalo semiaberto [start, end) (API-D-06). O contrato está no topo de
// test/domain/interval.test.ts.

export interface Interval {
  start: Date
  end: Date
}

/**
 * Única função de sobreposição do domínio, para bloqueios e consultas.
 * Como o fim é aberto, intervalos que só se encostam não se sobrepõem: é a
 * mesma regra do `tstzrange` com `[)` da constraint do banco (API-D-04).
 * Compara milissegundos, então o offset em que cada instante foi escrito não
 * importa.
 */
export function overlaps(a: Interval, b: Interval): boolean {
  return (
    a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime()
  )
}
