import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  avaliarLarguraLivre,
  buildCriteriaSummary,
  calculateScore,
  detalharEliminatorias,
  emRibeiraoPreto,
  FILTRO_PROVENIENCIA_CLASSES,
  montarClassesProveniencia,
  type Answers,
  type ClassesProveniencia,
  type LinhaProveniencia,
  type ScoreCriterion,
  type Tree,
} from './rules.ts';

// Critérios do local por proveniência do valor que os decidiu: estimativa de confiança moderada
// ou maior (aviso "confirmar no local"), estimativa de baixa confiança (vai para avaliação
// técnica) e dado legado (ressalva de compatibilidade preliminar). `porte_grande_espaco_restrito`
// e `porte_grande_ribeirao_preto` marcam a espécie que foi para avaliação técnica pelo porte
// (justificativa própria no card).
type ScoredTree = Tree & {
  score: number;
  scoreBreakdown: ScoreCriterion[];
  criterios_estimados: string[];
  criterios_baixa_confianca: string[];
  criterios_legados: string[];
  porte_grande_espaco_restrito: boolean;
  porte_grande_ribeirao_preto: boolean;
};
type PendingTree = ScoredTree & { pendencias: string[] };

const allowedOrigins = Deno.env.get('ALLOWED_ORIGINS')?.split(',').map((o) => o.trim()) ?? [
  'http://localhost:5173',
  'http://localhost:4173',
];

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin && allowedOrigins.includes(origin) ? origin : allowedOrigins[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
}

// Limite de linhas por resposta da API (max_rows do PostgREST); páginas maiores seriam truncadas em silêncio.
const PROVENANCE_PAGE_SIZE = 1000;

/**
 * Classes da proveniência R107 com chaves "<tree_id>:<campo>": estimados (selo da pontuação e
 * aviso), estimativas de baixa confiança (não decidem sozinhas aprovação nem eliminação) e
 * legados (ressalva no card).
 * Se a consulta falhar, a recomendação segue sem selos nem avisos em vez de cair, mas nenhuma
 * dimensão de plantio conta como validada (`indisponivel`); o erro fica no log.
 */
async function loadClassesProveniencia(
  supabase: ReturnType<typeof createClient>,
): Promise<ClassesProveniencia> {
  const linhas: (LinhaProveniencia & { tree_id: number; campo: string })[] = [];
  try {
    for (let from = 0; ; from += PROVENANCE_PAGE_SIZE) {
      const { data, error } = await supabase
        .from('tree_value_provenance')
        .select('tree_id,campo,estado,confianca,origem')
        .or(FILTRO_PROVENIENCIA_CLASSES)
        .order('tree_id')
        .order('campo')
        .range(from, from + PROVENANCE_PAGE_SIZE - 1);

      if (error) throw new Error(error.message);

      linhas.push(...((data ?? []) as typeof linhas));
      if ((data?.length ?? 0) < PROVENANCE_PAGE_SIZE) break;
    }
    return montarClassesProveniencia(linhas);
  } catch (err) {
    console.error(JSON.stringify({
      event: 'recommendation_provenance_unavailable',
      details: err instanceof Error ? err.message : String(err),
    }));
    return { indisponivel: true };
  }
}

/** Colunas de tree_images devolvidas com cada espécie (mesma lista de COLUNAS_IMAGEM no front). */
const IMAGE_COLUMNS =
  'tipo_visual,rotulo,autor,licenca,licenca_url,fonte_url,credito,url_original,url_web,url_reserva,sha256_original,sha256_web';

/**
 * Espécies ativas com a imagem principal (`imagem`, carga R111). Se tree_images ainda não existir,
 * segue com a consulta simples: a imagem é só apresentação e não entra na pontuação.
 */
async function loadActiveTrees(supabase: ReturnType<typeof createClient>) {
  const withImages = await supabase
    .from('trees')
    .select(`*, imagens:tree_images(${IMAGE_COLUMNS})`)
    .eq('ativa', true)
    .eq('imagens.papel', 'principal');
  if (!withImages.error && withImages.data) {
    const data = withImages.data.map(({ imagens, ...tree }: Record<string, unknown> & { imagens?: unknown[] | null }) => ({
      ...tree,
      imagem: imagens?.[0] ?? null,
    }));
    return { data, error: null };
  }
  return await supabase.from('trees').select('*').eq('ativa', true);
}

// ── Main Handler ──

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  const cors = corsHeaders(origin);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }

  try {
    const { answers } = (await req.json()) as { answers: Answers };

    if (!answers || typeof answers !== 'object') {
      console.error(JSON.stringify({ event: 'recommendation_error', reason: 'invalid_input' }));
      return new Response(
        JSON.stringify({ error: 'Campo "answers" é obrigatório' }),
        { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } },
      );
    }

    console.log(JSON.stringify({ event: 'recommendation_request', answers_count: Object.keys(answers).length }));

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data: allTrees, error } = await loadActiveTrees(supabase);

    if (error) {
      console.error(JSON.stringify({ event: 'recommendation_error', reason: 'db_query_failed', details: error.message }));
      return new Response(
        JSON.stringify({ error: 'Erro ao buscar espécies', details: error.message }),
        { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } },
      );
    }

    const trees = (allTrees ?? []) as Tree[];
    const totalCount = trees.length;

    const classes = await loadClassesProveniencia(supabase);
    const estimados = classes.estimados ?? new Set<string>();

    // Phase 1: Eliminatory — três resultados por espécie. `eliminada` sai da resposta (só entra na
    // contagem); `requer_avaliacao` (critério exigido sem dado, ou decidido só por estimativa de
    // baixa confiança) vai para a lista própria, com as pendências.
    // Phase 2: Scoring with breakdown, nas duas listas que ficam.
    const approved: ScoredTree[] = [];
    const pendingReview: PendingTree[] = [];
    let eliminatedCount = 0;

    for (const tree of trees) {
      const detalhe = detalharEliminatorias(tree, answers, classes);
      const { status, pendencias } = detalhe;
      if (status === 'eliminada') {
        eliminatedCount++;
        continue;
      }

      const { score, breakdown } = calculateScore(tree, answers, estimados);
      const scored: ScoredTree = {
        ...tree,
        score,
        scoreBreakdown: breakdown,
        criterios_estimados: detalhe.criteriosEstimados,
        criterios_baixa_confianca: detalhe.criteriosBaixaConfianca,
        criterios_legados: detalhe.criteriosLegados,
        porte_grande_espaco_restrito: detalhe.porteGrandeEspacoRestrito,
        porte_grande_ribeirao_preto: detalhe.porteGrandeRibeiraoPreto,
      };
      if (status === 'aprovada') approved.push(scored);
      else pendingReview.push({ ...scored, pendencias });
    }

    approved.sort((a, b) => b.score - a.score);
    pendingReview.sort((a, b) => b.score - a.score);

    console.log(JSON.stringify({
      event: 'recommendation_success',
      total_trees: totalCount,
      eliminated_count: eliminatedCount,
      pending_count: pendingReview.length,
      trees_returned: approved.length,
      estimated_values: estimados.size,
      low_confidence_values: classes.baixaConfianca?.size ?? 0,
      legacy_values: classes.legados?.size ?? 0,
    }));

    return new Response(
      JSON.stringify({
        trees: approved,
        pending_review: pendingReview,
        eliminated_count: eliminatedCount,
        pending_count: pendingReview.length,
        largura_livre: avaliarLarguraLivre(answers),
        ribeirao_preto: emRibeiraoPreto(answers),
        criteriaSummary: buildCriteriaSummary(answers),
      }),
      { headers: { ...cors, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    console.error(JSON.stringify({ event: 'recommendation_error', reason: 'unhandled_exception', details: String(err) }));
    return new Response(
      JSON.stringify({ error: 'Erro interno', details: String(err) }),
      { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } },
    );
  }
});
