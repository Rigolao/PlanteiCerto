import type { Arvore } from './tree';

export type Answers = Record<string, string>;

export type ScoreStatus = 'avaliado' | 'nao_avaliado' | 'estimado';

// Espelha ScoreCriterion de supabase/functions/recommend-trees/rules.ts (a Edge Function não importa de src/).
export interface ScoreCriterion {
  label: string;
  points: number;
  maxPoints: number;
  /** Campo da espécie usado, quando o item depende de um único campo. */
  campo?: string;
  status: ScoreStatus;
}

export interface RecommendedTree extends Arvore {
  score: number;
  scoreBreakdown: ScoreCriterion[];
  /**
   * Critérios do local decididos com valor estimado (estado R107 de estimativa): a espécie passou,
   * mas o valor deve ser confirmado no local. Ausente em respostas de versões anteriores da função.
   */
  criterios_estimados?: string[];
  /**
   * Critérios decididos só por estimativa de baixa confiança: a espécie fica em "Requer avaliação
   * técnica" (decisão do orientador, 30/11). Ausente em versões anteriores da função.
   */
  criterios_baixa_confianca?: string[];
  /** Critérios atendidos com dado legado sem validação específica: ressalva no card. */
  criterios_legados?: string[];
  /**
   * Porte grande em espaço restrito, sem validação das dimensões de plantio: a espécie fica em
   * "Requer avaliação técnica" (orientador, 12/2026). Ausente em versões anteriores da função.
   */
  porte_grande_espaco_restrito?: boolean;
  /** Porte grande em calçada de Ribeirão Preto: depende de confirmação com a Prefeitura. */
  porte_grande_ribeirao_preto?: boolean;
}

/** Espécie que passou nos critérios conhecidos, mas tem critério exigido sem dado. */
export interface PendingTree extends RecommendedTree {
  /** Critérios exigidos sem dado, no formato "<Critério>: não avaliado". */
  pendencias: string[];
}

export interface CriteriaSummary {
  eliminatory: string[];
  classificatory: string[];
}

/** Faixa livre para pedestres calculada pelos intervalos informados. Espelha LarguraLivre de rules.ts. */
export interface LarguraLivre {
  situacao: 'nao_se_aplica' | 'confirmada' | 'nao_confirmada' | 'incompativel';
  /** Faixa livre usada na verificação: 1,20 m (NBR 9050) ou 1,50 m (calçada de Ribeirão Preto). */
  exigida_m: number;
  /** null = não dá para calcular (sem limite superior ou sem resposta). */
  minimo_m: number | null;
  maximo_m: number | null;
}

export interface RecommendationResult {
  /** Só espécies aprovadas. */
  trees: RecommendedTree[];
  /** Espécies que requerem avaliação técnica; nunca entram em `trees`. */
  pending_review: PendingTree[];
  /** Só espécies eliminadas por violação conhecida. */
  eliminated_count: number;
  pending_count: number;
  criteriaSummary: CriteriaSummary;
  /** Ausente em versões anteriores da função. */
  largura_livre?: LarguraLivre;
  /** Plantio em Ribeirão Preto: mostra o aviso das normas municipais. */
  ribeirao_preto?: boolean;
}
