#!/usr/bin/env bash
# Roda scripts/r111/testar_historico_local.sql no Supabase LOCAL (transação desfeita).
# Sai com 0 só se o psql terminar sem erro e imprimir "HISTORICO: OK".
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
CONTAINER="${CONTAINER:-supabase_db_PlanteiCerto}"
docker cp "$DIR/testar_historico_local.sql" "$CONTAINER:/tmp/testar_historico_local.sql"
SAIDA="$(docker exec "$CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/testar_historico_local.sql 2>&1)" || {
  echo "$SAIDA"
  echo "FALHOU"
  exit 1
}
echo "$SAIDA" | grep -E "NOTICE|ERROR" || true
echo "$SAIDA" | grep -q "HISTORICO: OK" || { echo "FALHOU: sem HISTORICO: OK"; exit 1; }
echo "OK"
