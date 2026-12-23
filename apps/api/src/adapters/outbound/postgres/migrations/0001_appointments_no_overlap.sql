-- Migração escrita à mão (`drizzle-kit generate --custom`): o drizzle-kit não
-- sabe declarar extensão nem exclusion constraint, então nada disto está em
-- `schema.ts` e o `db:generate` não vai tentar criar nem apagar estes objetos.
--
-- Garantia contra marcação dupla (API-D-04): o mesmo profissional não pode ter
-- duas consultas ativas com intervalos sobrepostos. O domínio confere antes de
-- gravar para dar a mensagem certa; esta constraint é o que vale quando dois
-- pedidos simultâneos passam juntos pela conferência. A violação chega ao
-- adaptador como SQLSTATE 23P01 e vira SLOT_TAKEN (HTTP 409).
--
-- `btree_gist` dá ao GiST o operador `=` para `uuid`, que a constraint usa
-- junto com o `&&` dos intervalos. `IF NOT EXISTS` porque a extensão é do
-- banco, não da migração, e pode já ter sido instalada por outro caminho.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
-- `'[)'`: intervalo semiaberto (API-D-06). Consulta que termina às 09:00 não
-- conflita com outra que começa às 09:00.
-- `WHERE status <> 'cancelled'`: constraint parcial. Cancelar libera o
-- horário, e a consulta cancelada continua na tabela como histórico.
ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_no_overlap"
  EXCLUDE USING gist (
    "professional_id" WITH =,
    tstzrange("start_at", "end_at", '[)') WITH &&
  )
  WHERE ("status" <> 'cancelled');
