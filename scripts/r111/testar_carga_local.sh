#!/usr/bin/env bash
# Ensaio da carga R111 no Supabase local, sem alterar o banco (tudo em ROLLBACK).
#
#   A) 01 → 02 → 03 → [04] → 05 numa transação só, com ROLLBACK no fim: precisa terminar
#      com "R111: OK".
#   B) 02 → 03 → 02 de novo: a reexecução precisa ser barrada pela trava (exit ≠ 0).
#   C) Depois dos dois, o banco precisa estar igual ao de antes (contagens).
#
# Uso: scripts/r111/testar_carga_local.sh <pasta dos SQLs> [storage_base]
# O 04 só entra se existir na pasta; storage_base padrão = storage local.
set -euo pipefail

DIR="${1:?pasta dos SQLs gerados}"
STORAGE_BASE="${2:-http://127.0.0.1:54321/storage/v1/object/public/tree-images}"
DB=supabase_db_PlanteiCerto
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

psql_local() { docker exec -i "$DB" psql -U postgres -v ON_ERROR_STOP=1 -X -q "$@"; }

# Tira BEGIN;/COMMIT; de nível superior para encaixar o arquivo numa transação externa.
sem_transacao() { grep -v -E '^(BEGIN|COMMIT);$' "$1"; }

contagens() {
  psql_local -At -c "select (select count(*) from trees), (select count(*) from trees where ativa),
    (select count(*) from tree_value_provenance), (select count(*) from tree_images),
    (select count(*) from tree_pm_scenarios), (select to_regclass('public.tree_value_provenance_arquivo_20261017') is null)"
}

for f in 01-preflight.sql 02-nucleo-e-proveniencia.sql 03-camadas-cientificas.sql 05-posflight.sql; do
  [[ -f "$DIR/$f" ]] || { echo "falta $DIR/$f"; exit 2; }
done

ANTES="$(contagens)"
echo "antes: $ANTES"

{
  echo 'BEGIN;'
  cat "$DIR/01-preflight.sql"
  sem_transacao "$DIR/02-nucleo-e-proveniencia.sql"
  sem_transacao "$DIR/03-camadas-cientificas.sql"
  [[ -f "$DIR/04-imagens.sql" ]] && sem_transacao "$DIR/04-imagens.sql"
  cat "$DIR/05-posflight.sql"
  echo 'ROLLBACK;'
} > "$TMP/a.sql"

echo '== A: carga completa em ROLLBACK'
set +e
psql_local -v storage_base="$STORAGE_BASE" < "$TMP/a.sql" > "$TMP/a.log" 2>&1
RC_A=$?
set -e
grep -E 'NOTICE|ERROR' "$TMP/a.log" || true
[[ $RC_A -eq 0 ]] || { echo "FALHOU: A saiu com código $RC_A"; exit 1; }
grep -q '^NOTICE:  R111: OK$' "$TMP/a.log" || { echo 'FALHOU: A não terminou com o pós-voo "R111: OK"'; exit 1; }

{
  echo 'BEGIN;'
  sem_transacao "$DIR/02-nucleo-e-proveniencia.sql"
  sem_transacao "$DIR/03-camadas-cientificas.sql"
  sem_transacao "$DIR/02-nucleo-e-proveniencia.sql"
  echo 'ROLLBACK;'
} > "$TMP/b.sql"

echo '== B: reexecução do 02 precisa falhar'
if psql_local < "$TMP/b.sql" > "$TMP/b.log" 2>&1; then
  echo 'FALHOU: B (reexecução) passou'; exit 1
fi
grep -E 'ERROR' "$TMP/b.log" | head -1

DEPOIS="$(contagens)"
echo "depois: $DEPOIS"
[[ "$ANTES" == "$DEPOIS" ]] || { echo 'FALHOU: banco mudou'; exit 1; }
echo 'ensaio R111: OK'
