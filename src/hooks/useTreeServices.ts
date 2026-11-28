import { useQuery } from '@tanstack/react-query';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { normalizarNumericos } from '../lib/normalizarNumericos';
import type { CenarioBvocOfp, CenarioPM, FatoresBvoc, ServicosArvore } from '../types/servicos';

const COLUNAS_PM = [
  'idade_anos', 'ano_referencia', 'copa_m2', 'lai_ref', 'grupo_central',
  'pm10_exibicao_g_arvore_ano', 'pm25_liquido_exibicao_g_arvore_ano',
  'pm10_min_fenologia', 'pm10_max_fenologia', 'pm25_min_fenologia', 'pm25_max_fenologia',
  'metodo', 'fonte', 'limites',
].join(',');

const COLUNAS_FATORES = [
  'ef_iso_ug_composto_gdw_h', 'ef_mt_ug_composto_gdw_h', 'mir_iso_go3eq_gvoc', 'mir_mt_generico_go3eq_gvoc',
  'completude', 'natureza', 'condicoes', 'confianca', 'metodo_iso', 'metodo_mt', 'fonte_ef', 'fonte_mir', 'limite',
].join(',');

const COLUNAS_BVOC = [
  'idade_anos', 'massa_foliar_ref_gdw', 'iso_ref_mg_arvore_h', 'mt_ref_mg_arvore_h', 'iso_mt_ref_mg_arvore_h',
  'ofp_iso_mt_ref_go3eq_arvore_h', 'ofp_mt_parcial_ref_go3eq_arvore_h',
  'ofp_cenario_min_herdado_go3eq_h', 'ofp_cenario_max_herdado_go3eq_h',
  'faixa_tipo', 'completude', 'confianca', 'limites',
].join(',');

const NUMERICOS = new Set([
  'ano_referencia', 'copa_m2', 'lai_ref', 'pm10_exibicao_g_arvore_ano', 'pm25_liquido_exibicao_g_arvore_ano',
  'pm10_min_fenologia', 'pm10_max_fenologia', 'pm25_min_fenologia', 'pm25_max_fenologia',
  'ef_iso_ug_composto_gdw_h', 'ef_mt_ug_composto_gdw_h', 'mir_iso_go3eq_gvoc', 'mir_mt_generico_go3eq_gvoc',
  'massa_foliar_ref_gdw', 'iso_ref_mg_arvore_h', 'mt_ref_mg_arvore_h', 'iso_mt_ref_mg_arvore_h',
  'ofp_iso_mt_ref_go3eq_arvore_h', 'ofp_mt_parcial_ref_go3eq_arvore_h',
  'ofp_cenario_min_herdado_go3eq_h', 'ofp_cenario_max_herdado_go3eq_h', 'idade_anos',
]);

/** numeric do Postgres pode vir como texto; NULL e texto vazio continuam null (nunca 0). */
function normalizarLinha<T>(linha: Record<string, unknown>): T {
  return normalizarNumericos<T>(linha, NUMERICOS);
}

async function fetchServicos(treeId: number): Promise<ServicosArvore> {
  const [pm, fatores, bvoc] = await Promise.all([
    supabase.from('tree_pm_scenarios').select(COLUNAS_PM).eq('tree_id', treeId).order('idade_anos'),
    supabase.from('tree_bvoc_factors').select(COLUNAS_FATORES).eq('tree_id', treeId).maybeSingle(),
    supabase.from('tree_bvoc_ofp_scenarios').select(COLUNAS_BVOC).eq('tree_id', treeId).order('idade_anos'),
  ]);
  for (const r of [pm, fatores, bvoc]) {
    if (r.error) throw r.error;
  }
  return {
    pm: ((pm.data ?? []) as unknown as Record<string, unknown>[]).map(l => normalizarLinha<CenarioPM>(l)),
    fatores: fatores.data ? normalizarLinha<FatoresBvoc>(fatores.data as unknown as Record<string, unknown>) : null,
    bvoc: ((bvoc.data ?? []) as unknown as Record<string, unknown>[]).map(l => normalizarLinha<CenarioBvocOfp>(l)),
  };
}

export interface TreeServicesResult {
  servicos: ServicosArvore | null;
  loading: boolean;
  /** Consulta falhou (ou Supabase ausente): a ficha avisa em vez de mostrar números vazios. */
  indisponivel: boolean;
}

export function useTreeServices(treeId: number | null): TreeServicesResult {
  const configurado = isSupabaseConfigured();
  const enabled = treeId != null && configurado;
  const query = useQuery({
    queryKey: ['tree-services', treeId],
    queryFn: () => fetchServicos(treeId as number),
    enabled,
    staleTime: 1000 * 60 * 60,
  });
  return {
    servicos: query.data ?? null,
    loading: enabled && query.isLoading,
    indisponivel: !configurado || query.isError,
  };
}
