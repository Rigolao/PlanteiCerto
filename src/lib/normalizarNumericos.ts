/**
 * numeric do Postgres pode vir como texto pela API; converte só as colunas numéricas.
 * NULL e texto vazio continuam null (nunca 0); texto não numérico vira null.
 */
export function normalizarNumericos<T>(linha: Record<string, unknown>, numericos: ReadonlySet<string>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(linha)) {
    if (!numericos.has(k)) {
      out[k] = v;
      continue;
    }
    if (v == null || (typeof v === 'string' && v.trim() === '')) {
      out[k] = null;
      continue;
    }
    const n = Number(v);
    out[k] = Number.isFinite(n) ? n : null;
  }
  return out as T;
}
