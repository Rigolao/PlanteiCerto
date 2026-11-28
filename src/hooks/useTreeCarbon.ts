import { useQuery } from '@tanstack/react-query';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { normalizarNumericos } from '../lib/normalizarNumericos';
import type { CarbonoArvore, CenarioCarbono, DensidadeMadeira } from '../types/servicos';

const COLUNAS_CARBONO = [
  'idade_anos', 'dap_cm', 'altura_m', 'rho_g_cm3', 'densidade_metodo', 'biomassa_aerea_kg', 'fracao_c',
  'carbono_kg', 'co2e_estoque_kg', 'dominio_dap', 'confianca', 'referencias', 'limite',
].join(',');

const COLUNAS_DENSIDADE = ['rho_g_cm3', 'metodo', 'n_medidas_ou_especies', 'doadores', 'ref_ids', 'limite'].join(',');

const NUMERICOS = new Set([
  'idade_anos', 'dap_cm', 'altura_m', 'rho_g_cm3', 'biomassa_aerea_kg', 'fracao_c', 'carbono_kg',
  'co2e_estoque_kg', 'n_medidas_ou_especies',
]);

async function fetchCarbono(treeId: number): Promise<CarbonoArvore> {
  const [cenarios, densidade] = await Promise.all([
    supabase.from('tree_carbon_scenarios').select(COLUNAS_CARBONO).eq('tree_id', treeId).order('idade_anos'),
    supabase.from('tree_wood_density').select(COLUNAS_DENSIDADE).eq('tree_id', treeId).maybeSingle(),
  ]);
  if (cenarios.error) throw cenarios.error;
  if (densidade.error) throw densidade.error;
  return {
    cenarios: ((cenarios.data ?? []) as unknown as Record<string, unknown>[])
      .map(l => normalizarNumericos<CenarioCarbono>(l, NUMERICOS)),
    densidade: densidade.data
      ? normalizarNumericos<DensidadeMadeira>(densidade.data as unknown as Record<string, unknown>, NUMERICOS)
      : null,
  };
}

export interface TreeCarbonResult {
  carbono: CarbonoArvore | null;
  loading: boolean;
  /** Consulta falhou (ou Supabase ausente): a aba Crescimento mantém os indicadores de 10 anos da ficha. */
  indisponivel: boolean;
}

/** Biomassa e carbono aos 10/20/30 anos (camadas R107), consultados só com a ficha aberta. */
export function useTreeCarbon(treeId: number | null): TreeCarbonResult {
  const configurado = isSupabaseConfigured();
  const enabled = treeId != null && configurado;
  const query = useQuery({
    queryKey: ['tree-carbon', treeId],
    queryFn: () => fetchCarbono(treeId as number),
    enabled,
    staleTime: 1000 * 60 * 60,
  });
  return {
    carbono: query.data ?? null,
    loading: enabled && query.isLoading,
    indisponivel: !configurado || query.isError,
  };
}
