/**
 * Ordem alfabética dos nomes que a agenda mostra (profissionais e serviços,
 * API-D-29). Fica no código, e não no `ORDER BY` do banco, porque a ordem do
 * Postgres depende da collation com que o banco foi criado: em `C.UTF-8`,
 * "Dr. Bruno" vem antes de "Dra. Ana"; em `en_US.UTF-8`, depois. Assim os dois
 * adaptadores e qualquer banco dão a mesma lista.
 *
 * Português, sem diferenciar maiúscula nem acento e ignorando a pontuação
 * ("Dra. Ana" é lido como "Dra Ana"). No empate, o id decide, para a ordem
 * não variar entre chamadas.
 */
const collator = new Intl.Collator('pt-BR', {
  sensitivity: 'base',
  ignorePunctuation: true,
})

export function compareByName(
  a: { name: string; id: string },
  b: { name: string; id: string },
): number {
  return (
    collator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  )
}
