import { describe, expect, it } from 'vitest';
import {
  ESTADOS_ESTIMADOS,
  PENDENCIA_FAIXA_ESPECIE_RIBEIRAO_PRETO,
  PENDENCIA_LARGURA_LIVRE,
  PENDENCIA_LARGURA_LIVRE_RIBEIRAO_PRETO,
  PENDENCIA_PORTE_GRANDE,
  PENDENCIA_PORTE_GRANDE_RIBEIRAO_PRETO,
  FILTRO_PROVENIENCIA_ESTIMADA,
  MAX_SCORE,
  SUFIXO_FOLHAGEM_VARIAVEL,
  TEXTO_PENDENCIA_BAIXA_CONFIANCA,
  avaliarLarguraLivre,
  classificarLinhaProveniencia,
  ehValorEstimado,
  espacoRestrito,
  montarClassesProveniencia,
  calculateScore,
  classificarFolhagem,
  detalharEliminatorias,
  evaluateEliminatory,
  type Answers,
  type Tree,
} from './rules.ts';

describe('proveniência estimada (carga R107)', () => {
  it('marca como estimado os estados de estimativa do R107', () => {
    expect([...ESTADOS_ESTIMADOS]).toEqual([
      'estimativa_ou_cenario',
      'estimativa_contextual_com_evidencia_publicada_R107',
    ]);
  });

  it('filtra pelo estado R107 e só usa a origem estimated* nas linhas sem estado', () => {
    expect(FILTRO_PROVENIENCIA_ESTIMADA).toBe(
      'estado.in.(estimativa_ou_cenario,estimativa_contextual_com_evidencia_publicada_R107),and(estado.is.null,origem.like.estimated*)',
    );
  });

  it('com estado preenchido, a origem não transforma legado ou cálculo em estimativa', () => {
    expect(ehValorEstimado({ estado: 'estimativa_ou_cenario', origem: 'estimated_model' })).toBe(true);
    expect(ehValorEstimado({ estado: 'legado_sem_validacao_especifica', origem: 'estimated' })).toBe(false);
    expect(ehValorEstimado({ estado: 'calculado_com_modelo_publicado', origem: 'estimated_model' })).toBe(false);
    expect(ehValorEstimado({ estado: null, origem: 'estimated_rubric' })).toBe(true);
    expect(ehValorEstimado({ estado: null, origem: 'published_table' })).toBe(false);
  });

  it('legado sem validação e publicado não entram como estimados', () => {
    expect(ESTADOS_ESTIMADOS).not.toContain('legado_sem_validacao_especifica');
    expect(ESTADOS_ESTIMADOS).not.toContain('publicado');
  });
});

// Espécie com todos os campos preenchidos e válidos: passa em todas as regras usadas nos testes.
function tree(overrides: Partial<Tree> = {}): Tree {
  return {
    id: 1,
    foto: null,
    nome_cientifico: 'Species exemplum',
    nome_popular: 'Árvore exemplo',
    origem: 'Nativa BR',
    decidua_perenifolia: 'Perenifólia',
    epoca_floracao: 'Set-Out',
    epoca_frutificacao: 'Nov-Dez',
    altura_adulta_max_m: 6,
    porte_altura_classe: 'Pequeno',
    diametro_copa_adulto_max_m: 4,
    copa_classe: 'Pequena',
    dap_adulto_max_cm: 30,
    altura_primeira_bifurcacao_m: '1,8',
    forma_copa: 'Arredondada',
    faixa_serv_min_m_recomendada: 0.5,
    berco_area_min_m2_recomendada: 0.5,
    volume_solo_min_m3_recomendado: 1,
    compat_fiacao: 'C',
    potencial_dano_calcada_1a5: 2,
    tolerancia_sol_pleno: true,
    tolerancia_meia_sombra: true,
    tolerancia_sombra: true,
    tolerancia_seca_1a5: 4,
    tolerancia_encharcamento_1a5: 4,
    tolerancia_poluicao_atmosferica_1a5: 4,
    tolerancia_compactacao_solo_1a5: 4,
    tolerancia_ventos_fortes_1a5: 4,
    potencial_sujeira_1a5: 2,
    presenca_espinhos: false,
    presenca_subst_irritantes: false,
    atracao_fauna_1a5: 3,
    tolerancia_poda_1a5: 4,
    potencial_sombra_1a5: 4,
    contribuicao_biodiversidade_1a5: 4,
    ativa: true,
    ...overrides,
  };
}

const NENHUM_ESTIMADO = new Set<string>();

// ── Oráculos ──
// Cópias literais de supabase/functions/recommend-trees/index.ts @ 6556cfb (antes da Task 6),
// só com os nomes trocados. Servem para provar que, numa árvore sem NULL, as regras e a
// pontuação continuam idênticas. Os `?? 3` / `?? 0` abaixo são o comportamento ANTIGO
// congelado para comparação; não editar.

function oracleRangeUpperBound(value: string): number {
  switch (value) {
    case 'lt_1': return 1.0;
    case '1_2': return 2.0;
    case '2_3': return 3.0;
    case '3_4': return 4.0;
    case 'gt_4': return 99;
    case 'gt_2': return 99;
    default: return 99;
  }
}

function oraclePasses(tree: Tree, answers: Answers): boolean {
  // ── Grupo 2: Espaço físico ──

  if (answers.q2_2) {
    const available = oracleRangeUpperBound(answers.q2_2);
    if (tree.faixa_serv_min_m_recomendada != null && tree.faixa_serv_min_m_recomendada > available) return false;
  }
  if (answers.q2_3 === 'sim' && answers.q2_1) {
    const effectiveWidth = oracleRangeUpperBound(answers.q2_1) - 1.20;
    if (tree.faixa_serv_min_m_recomendada != null && tree.faixa_serv_min_m_recomendada > effectiveWidth) return false;
  }
  if (answers.q2_4) {
    const available = oracleRangeUpperBound(answers.q2_4);
    if (tree.berco_area_min_m2_recomendada != null && tree.berco_area_min_m2_recomendada > available) return false;
  }
  if (answers.q2_5 && answers.q2_5 !== 'nao') {
    if (answers.q2_5 === 'sim_convencional' && answers.q2_6 === 'lt_4') {
      if (tree.compat_fiacao === 'N') return false;
    } else if (answers.q2_5 === 'sim_protegida' || answers.q2_6 === 'gt_4') {
      if (tree.compat_fiacao === 'N' && tree.porte_altura_classe === 'Grande') return false;
    }
  }
  if (answers.q2_7 === 'nenhum' || answers.q2_7 === 'lt_2') {
    if (tree.copa_classe === 'Grande') return false;
  }
  if (answers.q2_8a === 'lt_6') {
    if (tree.porte_altura_classe === 'Grande') return false;
  }
  if (answers.q2_8b === 'lt_4') {
    if (tree.copa_classe === 'Grande') return false;
  }
  // q2_8c: guia rebaixada < 1,5m — elimina qualquer árvore (NBR 9050)
  if (answers.q2_8c === 'lt_1_5') return false;
  // q2_8d: boca-de-lobo < 1,5m — elimina árvores com alto potencial de dano à calçada
  if (answers.q2_8d === 'lt_1_5') {
    if ((tree.potencial_dano_calcada_1a5 ?? 0) >= 4) return false;
  }

  // ── Grupo 3: Condições ecológicas (eliminatório conforme planilha) ──

  if (answers.q3_1 === 'sol_pleno' && tree.tolerancia_sol_pleno === false) return false;
  if (answers.q3_1 === 'meia_sombra' && tree.tolerancia_meia_sombra === false) return false;
  if (answers.q3_1 === 'sombra' && tree.tolerancia_sombra === false) return false;

  if (answers.q3_2 === 'seco') {
    if (tree.tolerancia_seca_1a5 != null && tree.tolerancia_seca_1a5 <= 2) return false;
  }
  if (answers.q3_2 === 'encharcado') {
    if (tree.tolerancia_encharcamento_1a5 != null && tree.tolerancia_encharcamento_1a5 <= 3) return false;
  }
  if (answers.q3_3 === 'ruim') {
    if (tree.tolerancia_compactacao_solo_1a5 != null && tree.tolerancia_compactacao_solo_1a5 <= 3) return false;
  }
  if (answers.q3_4 === 'nao') {
    if (tree.tolerancia_seca_1a5 != null && tree.tolerancia_seca_1a5 <= 2) return false;
  }

  // ── Grupo 4: Preferências (eliminatório conforme planilha) ──

  if (answers.q4_1 === 'sim') {
    if (tree.potencial_sujeira_1a5 != null && tree.potencial_sujeira_1a5 >= 3) return false;
  }
  if (answers.q4_2 === 'sim') {
    if (tree.presenca_espinhos === true || tree.presenca_subst_irritantes === true) return false;
  }
  if (answers.q4_3 === 'sim') {
    if (tree.atracao_fauna_1a5 != null && tree.atracao_fauna_1a5 >= 4) return false;
  }

  return true;
}

// MAX_SCORE = 120 (G2+G3) + 10 (Q4.1) + 20 (Q4.2) + 10 (Q5.1) + 10 (Q5.2) + 10 (Q6.1) + 10 (Q6.2) = 190
const ORACLE_MAX_SCORE = 190;

interface OracleCriterion {
  label: string;
  points: number;
  maxPoints: number;
}

function oracleScore(tree: Tree, answers: Answers): { score: number; breakdown: OracleCriterion[] } {
  let raw = 0;
  const breakdown: OracleCriterion[] = [];

  // ── Grupo 3: Ecológico ──

  // Q3.1 — Insolação (max 20)
  if (answers.q3_1) {
    let pts = 0;
    let label = '';
    if (answers.q3_1 === 'sol_pleno') {
      pts = tree.tolerancia_sol_pleno === true ? 20 : tree.tolerancia_sol_pleno === false ? 0 : 10;
      label = 'Insolação (sol pleno)';
    } else if (answers.q3_1 === 'meia_sombra') {
      pts = tree.tolerancia_meia_sombra === true ? 20 : tree.tolerancia_meia_sombra === false ? 0 : 10;
      label = 'Insolação (meia sombra)';
    } else if (answers.q3_1 === 'sombra') {
      pts = tree.tolerancia_sombra === true ? 20 : tree.tolerancia_sombra === false ? 0 : 10;
      label = 'Insolação (sombra)';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 20 });
  }

  // Q3.2 — Umidade do solo (max 20)
  if (answers.q3_2) {
    let pts = 0;
    let label = '';
    if (answers.q3_2 === 'seco') {
      pts = (tree.tolerancia_seca_1a5 ?? 3) * 4;
      label = 'Tolerância à seca';
    } else if (answers.q3_2 === 'umido') {
      pts = 15;
      label = 'Umidade do solo';
    } else if (answers.q3_2 === 'encharcado') {
      pts = (tree.tolerancia_encharcamento_1a5 ?? 3) * 4;
      label = 'Tolerância a encharcamento';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 20 });
  }

  // Q3.3 — Qualidade do solo (max 20)
  if (answers.q3_3) {
    let pts = 0;
    let label = '';
    if (answers.q3_3 === 'ruim') {
      pts = (tree.tolerancia_compactacao_solo_1a5 ?? 3) * 4;
      label = 'Solo compactado/aterro';
    } else {
      pts = 20;
      label = 'Qualidade do solo';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 20 });
  }

  // Q3.4 — Irrigação (max 10)
  if (answers.q3_4) {
    let pts = 0;
    let label = '';
    if (answers.q3_4 === 'nao') {
      pts = (tree.tolerancia_seca_1a5 ?? 3) * 2;
      label = 'Sem irrigação disponível';
    } else {
      pts = 10;
      label = 'Irrigação disponível';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 10 });
  }

  // ── Grupo 4: Preferências ──

  // Q4.1 — Sujeira (max 15)
  if (answers.q4_1) {
    let pts = 0;
    let label = '';
    if (answers.q4_1 === 'sim') {
      pts = (6 - (tree.potencial_sujeira_1a5 ?? 3)) * 3;
      label = 'Potencial de sujeira';
    } else {
      pts = 15;
      label = 'Queda de folhas/frutos';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 15 });
  }

  // Q4.2 — Espinhos/irritantes (max 15)
  if (answers.q4_2) {
    let pts = 0;
    let label = '';
    if (answers.q4_2 === 'sim') {
      const semEspinhos = tree.presenca_espinhos === false || tree.presenca_espinhos == null;
      const semIrritantes = tree.presenca_subst_irritantes === false || tree.presenca_subst_irritantes == null;
      if (semEspinhos && semIrritantes) {
        pts = 15; label = 'Sem espinhos/irritantes';
      } else if (semEspinhos || semIrritantes) {
        pts = 7; label = 'Espinhos/irritantes (parcial)';
      } else {
        pts = 0; label = 'Presença de espinhos/irritantes';
      }
    } else {
      pts = 15; label = 'Espinhos/irritantes';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 15 });
  }

  // Q4.3 — Atração de insetos (max 10)
  if (answers.q4_3) {
    let pts = 0;
    let label = '';
    if (answers.q4_3 === 'sim') {
      pts = (6 - (tree.atracao_fauna_1a5 ?? 3)) * 2;
      label = 'Atração de insetos/abelhas';
    } else {
      pts = 10; label = 'Atração de fauna';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 10 });
  }

  // Q4.4 — Poda (max 10)
  if (answers.q4_4) {
    let pts = 0;
    let label = '';
    if (answers.q4_4 === 'nao') {
      pts = (tree.tolerancia_poda_1a5 ?? 3) * 2;
      label = 'Tolerância a poda mínima';
    } else {
      pts = 10; label = 'Manutenção profissional';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 10 });
  }

  // ── Grupo 1: Contexto ──

  // Q1.1 — Tipo de local (max 10)
  if (answers.q1_1) {
    let pts = 0;
    let label = '';
    if (answers.q1_1 === 'calcada') {
      pts = (6 - (tree.potencial_dano_calcada_1a5 ?? 3)) * 2;
      label = 'Adequação à calçada';
    } else if (answers.q1_1 === 'canteiro_central') {
      pts = (tree.tolerancia_poluicao_atmosferica_1a5 ?? 3) * 2;
      label = 'Tolerância à poluição (canteiro)';
    } else if (answers.q1_1 === 'praca_parque') {
      pts = (tree.atracao_fauna_1a5 ?? 3) * 2;
      label = 'Contribuição ecológica (praça)';
    } else if (answers.q1_1 === 'rotatorio') {
      pts = (tree.tolerancia_ventos_fortes_1a5 ?? 3) * 2;
      label = 'Tolerância a ventos (rotatória)';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 10 });
  }

  // Q1.2 — Objetivo(s) principal(is) (max 20, multi-select)
  if (answers.q1_2) {
    const objectives = answers.q1_2.split(',').filter(Boolean);
    const quota = 20 / objectives.length;
    let totalPts = 0;

    for (const obj of objectives) {
      if (obj === 'sombra') {
        totalPts += ((tree.potencial_sombra_1a5 ?? 3) / 5) * quota;
      } else if (obj === 'embelezamento') {
        // Proxy: atracao_fauna (espécies com boa floração tendem a atrair fauna)
        totalPts += ((tree.atracao_fauna_1a5 ?? 3) / 5) * quota;
      } else if (obj === 'fauna') {
        totalPts += ((tree.atracao_fauna_1a5 ?? 3) / 5) * quota;
      } else if (obj === 'baixa_manutencao') {
        if (tree.decidua_perenifolia === 'Perenifólia') {
          totalPts += quota;
        } else {
          totalPts += ((6 - (tree.potencial_sujeira_1a5 ?? 3)) / 5) * quota;
        }
      } else if (obj === 'qualidade_ar') {
        totalPts += ((tree.contribuicao_biodiversidade_1a5 ?? 3) / 5) * quota;
      } else if (obj === 'nativas') {
        totalPts += tree.origem === 'Nativa BR' ? quota : 0;
      }
    }

    const pts = Math.round(totalPts);
    raw += pts;
    breakdown.push({ label: 'Objetivo(s) de plantio', points: pts, maxPoints: 20 });
  }

  // ── Grupo 5 ──

  // Q5.1 — Preferência por nativas (max 10)
  if (answers.q5_1) {
    let pts = 0;
    let label = '';
    if (answers.q5_1 === 'sim') {
      pts = tree.origem === 'Nativa BR' ? 10 : 0;
      label = 'Espécie nativa';
    } else {
      pts = 10; label = 'Origem da espécie';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 10 });
  }

  // Q5.2 — Preferência por fauna (max 10)
  if (answers.q5_2) {
    let pts = 0;
    let label = '';
    if (answers.q5_2 === 'sim') {
      pts = (tree.atracao_fauna_1a5 ?? 3) * 2;
      label = 'Atração de fauna (preferência)';
    } else {
      pts = 10; label = 'Atração de fauna';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 10 });
  }

  // Q3.5 — Ventos fortes (max 10)
  if (answers.q3_5) {
    let pts = 0;
    let label = '';
    if (answers.q3_5 === 'sim') {
      pts = (tree.tolerancia_ventos_fortes_1a5 ?? 3) * 2;
      label = 'Tolerância a ventos fortes';
    } else {
      pts = 10; label = 'Exposição ao vento';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 10 });
  }

  // Q3.6 — Ilha de calor (max 10)
  if (answers.q3_6) {
    let pts = 0;
    let label = '';
    if (answers.q3_6 === 'sim') {
      pts = (tree.potencial_sombra_1a5 ?? 3) * 2;
      label = 'Potencial de sombra (ilha de calor)';
    } else {
      pts = 10; label = 'Potencial de sombra';
    }
    raw += pts;
    breakdown.push({ label, points: pts, maxPoints: 10 });
  }

  return { score: Math.round((raw / ORACLE_MAX_SCORE) * 100), breakdown };
}

// ── Eliminatórias ──

describe('evaluateEliminatory — fiação convencional baixa', () => {
  const answers: Answers = { q2_5: 'sim_convencional', q2_6: 'lt_4' };

  it("compat='N' → eliminada", () => {
    expect(evaluateEliminatory(tree({ compat_fiacao: 'N' }), answers).status).toBe('eliminada');
  });

  it('compat=null → requer_avaliacao com a pendência de fiação', () => {
    expect(evaluateEliminatory(tree({ compat_fiacao: null }), answers)).toEqual({
      status: 'requer_avaliacao',
      pendencias: ['Compatibilidade com fiação: não avaliado'],
    });
  });

  it("compat='C' → aprovada", () => {
    expect(evaluateEliminatory(tree({ compat_fiacao: 'C' }), answers)).toEqual({
      status: 'aprovada',
      pendencias: [],
    });
  });
});

describe('evaluateEliminatory — fiação protegida (Review Focus 4, lógica de três valores)', () => {
  const gatilhos: [string, Answers][] = [
    ["q2_5='sim_protegida'", { q2_5: 'sim_protegida' }],
    ["q2_6='gt_4'", { q2_5: 'sim_convencional', q2_6: 'gt_4' }],
  ];

  const fiacao = 'Compatibilidade com fiação: não avaliado';
  const porte = 'Porte: não avaliado';

  // [compat, porte, status, pendências] — elimina só compat 'N' ∧ porte 'Grande'.
  const casos: [string | null, string | null, string, string[]][] = [
    ['N', 'Grande', 'eliminada', []],
    ['N', 'Médio', 'aprovada', []],
    ['N', 'Pequeno', 'aprovada', []],
    ['N', null, 'requer_avaliacao', [porte]],
    ['A', 'Grande', 'aprovada', []],
    ['C', 'Grande', 'aprovada', []],
    ['A', null, 'aprovada', []],
    ['C', null, 'aprovada', []],
    [null, 'Grande', 'requer_avaliacao', [fiacao]],
    [null, 'Médio', 'aprovada', []],
    [null, 'Pequeno', 'aprovada', []],
    [null, null, 'requer_avaliacao', [fiacao, porte]],
  ];

  describe.each(gatilhos)('%s', (_nome, answers) => {
    it.each(casos)('compat=%s + porte=%s → %s %j', (compat, porteClasse, status, pendencias) => {
      const r = evaluateEliminatory(tree({ compat_fiacao: compat, porte_altura_classe: porteClasse }), answers);
      expect(r).toEqual({ status, pendencias });
    });
  });

  it('pendência de porte da fiação protegida não se repete com a de esquina (q2_8a)', () => {
    const r = evaluateEliminatory(
      tree({ compat_fiacao: null, porte_altura_classe: null }),
      { q2_5: 'sim_protegida', q2_8a: 'lt_6' },
    );
    expect(r).toEqual({ status: 'requer_avaliacao', pendencias: [fiacao, porte] });
  });

  it('fiação convencional baixa não muda: compat=null com porte conhecido segue pendente', () => {
    const r = evaluateEliminatory(
      tree({ compat_fiacao: null, porte_altura_classe: 'Pequeno' }),
      { q2_5: 'sim_convencional', q2_6: 'lt_4' },
    );
    expect(r).toEqual({ status: 'requer_avaliacao', pendencias: [fiacao] });
  });
});

describe('evaluateEliminatory — cada regra no limiar (operador e limite)', () => {
  // [regra, respostas, valor que viola no limite, valor logo do lado aprovado, respostas do lado aprovado]
  const regras: [string, Answers, Partial<Tree>, Partial<Tree>, Answers?][] = [
    ["q2_2 faixa de serviço (> 2,0 m)", { q2_2: '1_2' },
      { faixa_serv_min_m_recomendada: 2.1 }, { faixa_serv_min_m_recomendada: 2.0 }],
    ["q2_3+q2_1 faixa útil (> 3,0 − 1,2 m)", { q2_3: 'sim', q2_1: '2_3' },
      { faixa_serv_min_m_recomendada: 1.9 }, { faixa_serv_min_m_recomendada: 1.8 }],
    ["q2_4 berço (> 2,0 m²)", { q2_4: '1_2' },
      { berco_area_min_m2_recomendada: 2.1 }, { berco_area_min_m2_recomendada: 2.0 }],
    ["q2_5 convencional baixa (compat 'N')", { q2_5: 'sim_convencional', q2_6: 'lt_4' },
      { compat_fiacao: 'N' }, { compat_fiacao: 'A' }],
    ["q2_5 protegida ('N' ∧ 'Grande')", { q2_5: 'sim_protegida' },
      { compat_fiacao: 'N', porte_altura_classe: 'Grande' }, { compat_fiacao: 'N', porte_altura_classe: 'Médio' }],
    ["q2_7 recuo (copa 'Grande')", { q2_7: 'lt_2' },
      { copa_classe: 'Grande' }, { copa_classe: 'Média' }],
    ["q2_8a esquina (porte 'Grande')", { q2_8a: 'lt_6' },
      { porte_altura_classe: 'Grande' }, { porte_altura_classe: 'Médio' }],
    ["q2_8b poste (copa 'Grande')", { q2_8b: 'lt_4' },
      { copa_classe: 'Grande' }, { copa_classe: 'Média' }],
    ['q2_8c guia rebaixada (todas)', { q2_8c: 'lt_1_5' }, {}, {}, { q2_8c: 'gt_1_5' }],
    ['q2_8d boca-de-lobo (dano ≥ 4)', { q2_8d: 'lt_1_5' },
      { potencial_dano_calcada_1a5: 4 }, { potencial_dano_calcada_1a5: 3 }],
    ['q3_1 sol pleno', { q3_1: 'sol_pleno' },
      { tolerancia_sol_pleno: false }, { tolerancia_sol_pleno: true }],
    ['q3_1 meia sombra', { q3_1: 'meia_sombra' },
      { tolerancia_meia_sombra: false }, { tolerancia_meia_sombra: true }],
    ['q3_1 sombra', { q3_1: 'sombra' },
      { tolerancia_sombra: false }, { tolerancia_sombra: true }],
    ['q3_2 seco (seca ≤ 2)', { q3_2: 'seco' },
      { tolerancia_seca_1a5: 2 }, { tolerancia_seca_1a5: 3 }],
    ['q3_2 encharcado (encharcamento ≤ 3)', { q3_2: 'encharcado' },
      { tolerancia_encharcamento_1a5: 3 }, { tolerancia_encharcamento_1a5: 4 }],
    ['q3_3 solo ruim (compactação ≤ 3)', { q3_3: 'ruim' },
      { tolerancia_compactacao_solo_1a5: 3 }, { tolerancia_compactacao_solo_1a5: 4 }],
    ['q3_4 sem irrigação (seca ≤ 2)', { q3_4: 'nao' },
      { tolerancia_seca_1a5: 2 }, { tolerancia_seca_1a5: 3 }],
    ['q4_1 sujeira (≥ 3)', { q4_1: 'sim' },
      { potencial_sujeira_1a5: 3 }, { potencial_sujeira_1a5: 2 }],
    ['q4_2 espinhos', { q4_2: 'sim' },
      { presenca_espinhos: true }, { presenca_espinhos: false }],
    ['q4_2 irritantes', { q4_2: 'sim' },
      { presenca_subst_irritantes: true }, { presenca_subst_irritantes: false }],
    ['q4_3 atração de fauna (≥ 4)', { q4_3: 'sim' },
      { atracao_fauna_1a5: 4 }, { atracao_fauna_1a5: 3 }],
  ];

  it.each(regras)('%s', (_regra, answers, viola, aprova, answersAprova = answers) => {
    expect(evaluateEliminatory(tree(viola), answers)).toEqual({ status: 'eliminada', pendencias: [] });
    expect(evaluateEliminatory(tree(aprova), answersAprova)).toEqual({ status: 'aprovada', pendencias: [] });
    // Mesmo limiar da versão anterior.
    expect(oraclePasses(tree(viola), answers)).toBe(false);
    expect(oraclePasses(tree(aprova), answersAprova)).toBe(true);
  });
});

describe('evaluateEliminatory — violação conhecida prevalece (Review Focus 3)', () => {
  it("compat='N' + espinhos=null com q4_2='sim' → eliminada", () => {
    const r = evaluateEliminatory(
      tree({ compat_fiacao: 'N', presenca_espinhos: null }),
      { q2_5: 'sim_convencional', q2_6: 'lt_4', q4_2: 'sim' },
    );
    expect(r.status).toBe('eliminada');
  });

  it('espinhos=true + irritantes=null → eliminada', () => {
    const r = evaluateEliminatory(
      tree({ presenca_espinhos: true, presenca_subst_irritantes: null }),
      { q4_2: 'sim' },
    );
    expect(r.status).toBe('eliminada');
  });
});

describe("evaluateEliminatory — q4_2='sim' (espinhos/irritantes)", () => {
  const answers: Answers = { q4_2: 'sim' };

  it('espinhos=true → eliminada', () => {
    expect(evaluateEliminatory(tree({ presenca_espinhos: true }), answers).status).toBe('eliminada');
  });

  it('espinhos=null → pendência de espinhos', () => {
    expect(evaluateEliminatory(tree({ presenca_espinhos: null }), answers)).toEqual({
      status: 'requer_avaliacao',
      pendencias: ['Presença de espinhos: sem informação confirmada'],
    });
  });

  it('irritantes=null → pendência própria', () => {
    expect(evaluateEliminatory(tree({ presenca_subst_irritantes: null }), answers)).toEqual({
      status: 'requer_avaliacao',
      pendencias: ['Presença de substâncias irritantes: sem informação confirmada'],
    });
  });
});

describe('evaluateEliminatory — demais critérios com NULL', () => {
  it("luz q3_1='sombra' com tolerancia_sombra=null → pendência", () => {
    expect(evaluateEliminatory(tree({ tolerancia_sombra: null }), { q3_1: 'sombra' })).toEqual({
      status: 'requer_avaliacao',
      pendencias: ['Tolerância a sombra: evidência insuficiente — confirmar adequação do local'],
    });
  });

  it("boca-de-lobo q2_8d='lt_1_5' com dano=null → pendência (antes passava como 0)", () => {
    expect(evaluateEliminatory(tree({ potencial_dano_calcada_1a5: null }), { q2_8d: 'lt_1_5' })).toEqual({
      status: 'requer_avaliacao',
      pendencias: ['Potencial de dano à calçada: não avaliado'],
    });
  });

  it("seca exigida por q3_2='seco' e q3_4='nao' gera uma pendência só", () => {
    expect(
      evaluateEliminatory(tree({ tolerancia_seca_1a5: null }), { q3_2: 'seco', q3_4: 'nao' }),
    ).toEqual({ status: 'requer_avaliacao', pendencias: ['Tolerância à seca: evidência insuficiente — confirmar adequação do local'] });
  });

  it('pendências seguem a ordem das regras', () => {
    const r = evaluateEliminatory(
      tree({ faixa_serv_min_m_recomendada: null, berco_area_min_m2_recomendada: null, atracao_fauna_1a5: null }),
      { q4_3: 'sim', q2_4: 'lt_1', q2_2: 'lt_1' },
    );
    expect(r.pendencias).toEqual([
      'Faixa de serviço mínima: não avaliado',
      'Área mínima de berço: não avaliado',
      'Atração de fauna: não avaliado',
    ]);
  });

  it("guia rebaixada q2_8c='lt_1_5' continua eliminando todas", () => {
    expect(evaluateEliminatory(tree(), { q2_8c: 'lt_1_5' }).status).toBe('eliminada');
  });

  it('cenário Luehea grandiflora em calçada estreita com fiação convencional → requer_avaliacao', () => {
    const luehea = tree({
      id: 217,
      nome_cientifico: 'Luehea grandiflora',
      porte_altura_classe: null,
      copa_classe: null,
      compat_fiacao: null,
      presenca_espinhos: null,
      presenca_subst_irritantes: null,
      potencial_dano_calcada_1a5: 3,
      tolerancia_seca_1a5: 3,
      tolerancia_encharcamento_1a5: 3,
      tolerancia_poluicao_atmosferica_1a5: 3,
      tolerancia_compactacao_solo_1a5: 3,
      tolerancia_ventos_fortes_1a5: 3,
      potencial_sujeira_1a5: 3,
      atracao_fauna_1a5: 3,
      tolerancia_poda_1a5: 3,
      potencial_sombra_1a5: 3,
      contribuicao_biodiversidade_1a5: 3,
    });
    const calcadaEstreita: Answers = {
      q1_1: 'calcada',
      q2_1: '1_2',
      q2_2: '1_2',
      q2_3: 'sim',
      q2_4: '1_2',
      q2_5: 'sim_convencional',
      q2_6: 'lt_4',
      q2_7: 'lt_2',
    };
    const r = evaluateEliminatory(luehea, calcadaEstreita);
    expect(r.status).not.toBe('aprovada');
    expect(r).toEqual({
      status: 'requer_avaliacao',
      pendencias: [
        'Compatibilidade com fiação: não avaliado',
        'Classe de copa: não avaliado',
        // Calçada e faixa de serviço de 1 a 2 m: sobra no máximo 1 m para o pedestre.
        PENDENCIA_LARGURA_LIVRE,
      ],
    });
  });
});

// ── Pontuação ──

describe('calculateScore — NULL vale 0 e fica "não avaliado"', () => {
  const seco: Answers = { q3_2: 'seco' };

  it("q3_2='seco' com seca=null → 0 ponto, nao_avaliado, rótulo com sufixo", () => {
    const { breakdown } = calculateScore(tree({ tolerancia_seca_1a5: null }), seco, NENHUM_ESTIMADO);
    expect(breakdown).toEqual([
      {
        label: 'Tolerância à seca (não avaliado)',
        points: 0,
        maxPoints: 20,
        campo: 'tolerancia_seca_1a5',
        status: 'nao_avaliado',
      },
    ]);
  });

  it('seca=3 estimada → 12 pontos, status estimado', () => {
    const { breakdown } = calculateScore(
      tree({ id: 217, tolerancia_seca_1a5: 3 }),
      seco,
      new Set(['217:tolerancia_seca_1a5']),
    );
    expect(breakdown[0]).toEqual({
      label: 'Tolerância à seca',
      points: 12,
      maxPoints: 20,
      campo: 'tolerancia_seca_1a5',
      status: 'estimado',
    });
  });

  it('seca=3 fora de estimados → status avaliado', () => {
    const { breakdown } = calculateScore(tree({ id: 217, tolerancia_seca_1a5: 3 }), seco, NENHUM_ESTIMADO);
    expect(breakdown[0]).toMatchObject({ points: 12, status: 'avaliado' });
  });

  it('estimativa de outra espécie não contamina', () => {
    const { breakdown } = calculateScore(
      tree({ id: 217, tolerancia_seca_1a5: 3 }),
      seco,
      new Set(['218:tolerancia_seca_1a5']),
    );
    expect(breakdown[0].status).toBe('avaliado');
  });

  it("q3_1='sol_pleno' com tolerância=null → 0 ponto (antes 10)", () => {
    const { breakdown } = calculateScore(tree({ tolerancia_sol_pleno: null }), { q3_1: 'sol_pleno' }, NENHUM_ESTIMADO);
    expect(breakdown).toEqual([
      {
        label: 'Insolação (sol pleno) (não avaliado)',
        points: 0,
        maxPoints: 20,
        campo: 'tolerancia_sol_pleno',
        status: 'nao_avaliado',
      },
    ]);
  });

  it('item que não depende de campo da espécie fica avaliado e sem campo', () => {
    const { breakdown } = calculateScore(tree(), { q3_4: 'sim', q3_2: 'umido' }, NENHUM_ESTIMADO);
    expect(breakdown).toEqual([
      { label: 'Umidade do solo', points: 15, maxPoints: 20, status: 'avaliado' },
      { label: 'Irrigação disponível', points: 10, maxPoints: 10, status: 'avaliado' },
    ]);
  });

  it('score continua sobre MAX_SCORE 190', () => {
    expect(MAX_SCORE).toBe(190);
    // seca 4 → 16 pontos; round(16 / 190 * 100) = 8
    expect(calculateScore(tree(), seco, NENHUM_ESTIMADO).score).toBe(8);
    expect(calculateScore(tree({ tolerancia_seca_1a5: null }), seco, NENHUM_ESTIMADO).score).toBe(0);
  });
});

describe("calculateScore — q4_2='sim' conta só false explícito", () => {
  const answers: Answers = { q4_2: 'sim' };

  it('espinhos e irritantes null → 0 ponto (antes 15), nao_avaliado', () => {
    const { breakdown } = calculateScore(
      tree({ presenca_espinhos: null, presenca_subst_irritantes: null }),
      answers,
      NENHUM_ESTIMADO,
    );
    expect(breakdown).toEqual([
      { label: 'Espinhos/irritantes (não avaliado)', points: 0, maxPoints: 15, status: 'nao_avaliado' },
    ]);
  });

  it('um null e outro false → 7 pontos, avaliado', () => {
    const { breakdown } = calculateScore(tree({ presenca_espinhos: null }), answers, NENHUM_ESTIMADO);
    expect(breakdown).toEqual([
      { label: 'Espinhos/irritantes (parcial)', points: 7, maxPoints: 15, status: 'avaliado' },
    ]);
  });

  it('um null e outro true → 0 ponto, avaliado', () => {
    const { breakdown } = calculateScore(
      tree({ presenca_espinhos: true, presenca_subst_irritantes: null }),
      answers,
      NENHUM_ESTIMADO,
    );
    expect(breakdown[0]).toMatchObject({ points: 0, status: 'avaliado' });
  });

  it('campo não nulo estimado → estimado', () => {
    const { breakdown } = calculateScore(
      tree({ id: 9, presenca_espinhos: null }),
      answers,
      new Set(['9:presenca_subst_irritantes']),
    );
    expect(breakdown[0]).toMatchObject({ points: 7, status: 'estimado' });
  });
});

describe('calculateScore — objetivos múltiplos (q1_2)', () => {
  it('cota com campo NULL soma 0; item segue avaliado se alguma cota tem valor', () => {
    const { breakdown } = calculateScore(
      tree({ potencial_sombra_1a5: null, atracao_fauna_1a5: 5 }),
      { q1_2: 'sombra,fauna' },
      NENHUM_ESTIMADO,
    );
    expect(breakdown).toEqual([
      { label: 'Objetivo(s) de plantio', points: 10, maxPoints: 20, status: 'avaliado' },
    ]);
  });

  it('todas as cotas NULL → 0 ponto, nao_avaliado', () => {
    const { breakdown } = calculateScore(
      tree({ potencial_sombra_1a5: null, atracao_fauna_1a5: null }),
      { q1_2: 'sombra,fauna' },
      NENHUM_ESTIMADO,
    );
    expect(breakdown).toEqual([
      { label: 'Objetivo(s) de plantio (não avaliado)', points: 0, maxPoints: 20, status: 'nao_avaliado' },
    ]);
  });

  it('alguma cota com campo estimado → estimado', () => {
    const { breakdown } = calculateScore(
      tree({ id: 5, potencial_sombra_1a5: null, atracao_fauna_1a5: 5 }),
      { q1_2: 'sombra,fauna' },
      new Set(['5:atracao_fauna_1a5']),
    );
    expect(breakdown[0]).toMatchObject({ points: 10, status: 'estimado' });
  });

  it("baixa_manutencao: 'Perenifólia' vale a cota inteira mesmo com sujeira NULL", () => {
    const { breakdown } = calculateScore(
      tree({ decidua_perenifolia: 'Perenifólia', potencial_sujeira_1a5: null }),
      { q1_2: 'baixa_manutencao' },
      NENHUM_ESTIMADO,
    );
    expect(breakdown[0]).toMatchObject({ label: 'Objetivo(s) de plantio', points: 20, status: 'avaliado' });
  });

  it('baixa_manutencao: não perenifólia usa a fórmula de sujeira', () => {
    const { breakdown } = calculateScore(
      tree({ decidua_perenifolia: 'Decídua', potencial_sujeira_1a5: 1 }),
      { q1_2: 'baixa_manutencao' },
      NENHUM_ESTIMADO,
    );
    expect(breakdown[0]).toMatchObject({ points: 20, status: 'avaliado' });
  });

  it('baixa_manutencao: decidua_perenifolia NULL como único objetivo → 0 ponto, nao_avaliado, mesmo com sujeira', () => {
    const { breakdown } = calculateScore(
      tree({ decidua_perenifolia: null, potencial_sujeira_1a5: 4 }),
      { q1_2: 'baixa_manutencao' },
      NENHUM_ESTIMADO,
    );
    // Sem a fenologia não se infere pela sujeira: a cota é NULL (nem 20 de perenifólia, nem 8 de sujeira).
    expect(breakdown[0]).toEqual({
      label: 'Objetivo(s) de plantio (não avaliado)',
      points: 0,
      maxPoints: 20,
      status: 'nao_avaliado',
    });
  });

  it('baixa_manutencao: decidua_perenifolia NULL com sujeira conhecida → cota 0 e sujeira não usada', () => {
    const { breakdown } = calculateScore(
      tree({ id: 7, decidua_perenifolia: null, potencial_sujeira_1a5: 4, atracao_fauna_1a5: 5 }),
      { q1_2: 'baixa_manutencao,fauna' },
      new Set(['7:potencial_sujeira_1a5']),
    );
    // cota 10 cada: fauna 5/5 × 10 = 10; baixa_manutencao 0
    expect(breakdown[0]).toEqual({ label: 'Objetivo(s) de plantio', points: 10, maxPoints: 20, status: 'avaliado' });
  });

  it('baixa_manutencao: decidua_perenifolia NULL com sujeira NULL → cota 0, nao_avaliado', () => {
    const { breakdown } = calculateScore(
      tree({ decidua_perenifolia: null, potencial_sujeira_1a5: null }),
      { q1_2: 'baixa_manutencao' },
      NENHUM_ESTIMADO,
    );
    expect(breakdown[0]).toEqual({
      label: 'Objetivo(s) de plantio (não avaliado)',
      points: 0,
      maxPoints: 20,
      status: 'nao_avaliado',
    });
  });

  it('baixa_manutencao: folhagem variável usa só a sujeira e diz isso no item', () => {
    const { breakdown } = calculateScore(
      tree({ id: 87, decidua_perenifolia: 'Variável: perenifólia a semidecídua', potencial_sujeira_1a5: 3 }),
      { q1_2: 'baixa_manutencao' },
      new Set(['87:decidua_perenifolia']),
    );
    // (6 − 3) / 5 × 20 = 12; a folhagem não decide a cota, então não marca o item como estimado.
    expect(breakdown[0]).toEqual({
      label: `Objetivo(s) de plantio ${SUFIXO_FOLHAGEM_VARIAVEL}`,
      points: 12,
      maxPoints: 20,
      status: 'avaliado',
    });
  });

  it('baixa_manutencao: semidecídua com observação segue como semidecídua', () => {
    const { breakdown } = calculateScore(
      tree({ decidua_perenifolia: 'Semidecídua (referência var. reitzii)', potencial_sujeira_1a5: 3 }),
      { q1_2: 'baixa_manutencao' },
      NENHUM_ESTIMADO,
    );
    expect(breakdown[0]).toMatchObject({ label: 'Objetivo(s) de plantio', points: 12 });
  });

  it('baixa_manutencao: folhagem variável com sujeira NULL → não avaliado, sem a nota de folhagem', () => {
    const { breakdown } = calculateScore(
      tree({ decidua_perenifolia: 'Variável: perenifólia a decídua (contexto regional)', potencial_sujeira_1a5: null }),
      { q1_2: 'baixa_manutencao' },
      NENHUM_ESTIMADO,
    );
    expect(breakdown[0]).toMatchObject({ label: 'Objetivo(s) de plantio (não avaliado)', points: 0, status: 'nao_avaliado' });
  });

  it('baixa_manutencao: não perenifólia com sujeira NULL → cota 0, nao_avaliado', () => {
    const { breakdown } = calculateScore(
      tree({ decidua_perenifolia: 'Decídua', potencial_sujeira_1a5: null }),
      { q1_2: 'baixa_manutencao' },
      NENHUM_ESTIMADO,
    );
    expect(breakdown[0]).toEqual({
      label: 'Objetivo(s) de plantio (não avaliado)',
      points: 0,
      maxPoints: 20,
      status: 'nao_avaliado',
    });
  });
});

// ── Oráculo: árvore sem NULL ──

const arvoresCompletas: Tree[] = [
  tree(),
  tree({
    id: 2,
    origem: 'Exótica',
    decidua_perenifolia: 'Decídua',
    porte_altura_classe: 'Grande',
    copa_classe: 'Grande',
    compat_fiacao: 'N',
    faixa_serv_min_m_recomendada: 2.5,
    berco_area_min_m2_recomendada: 3,
    potencial_dano_calcada_1a5: 5,
    tolerancia_sol_pleno: false,
    tolerancia_meia_sombra: true,
    tolerancia_sombra: false,
    tolerancia_seca_1a5: 1,
    tolerancia_encharcamento_1a5: 5,
    tolerancia_poluicao_atmosferica_1a5: 2,
    tolerancia_compactacao_solo_1a5: 3,
    tolerancia_ventos_fortes_1a5: 1,
    potencial_sujeira_1a5: 4,
    presenca_espinhos: true,
    presenca_subst_irritantes: false,
    atracao_fauna_1a5: 5,
    tolerancia_poda_1a5: 1,
    potencial_sombra_1a5: 5,
    contribuicao_biodiversidade_1a5: 2,
  }),
  tree({
    id: 3,
    decidua_perenifolia: 'Semidecídua',
    porte_altura_classe: 'Médio',
    copa_classe: 'Média',
    compat_fiacao: 'A',
    faixa_serv_min_m_recomendada: 1.5,
    berco_area_min_m2_recomendada: 1.5,
    potencial_dano_calcada_1a5: 3,
    tolerancia_sol_pleno: true,
    tolerancia_meia_sombra: false,
    tolerancia_sombra: true,
    tolerancia_seca_1a5: 2,
    tolerancia_encharcamento_1a5: 3,
    tolerancia_poluicao_atmosferica_1a5: 5,
    tolerancia_compactacao_solo_1a5: 5,
    tolerancia_ventos_fortes_1a5: 3,
    potencial_sujeira_1a5: 3,
    presenca_espinhos: true,
    presenca_subst_irritantes: true,
    atracao_fauna_1a5: 4,
    tolerancia_poda_1a5: 2,
    potencial_sombra_1a5: 1,
    contribuicao_biodiversidade_1a5: 5,
  }),
];

describe('oráculo — pontuação de árvore completa idêntica à função anterior', () => {
  const combinacoes: [string, Answers][] = [
    [
      'restritivas',
      {
        q1_1: 'calcada',
        q1_2: 'sombra,fauna,baixa_manutencao',
        q3_1: 'sol_pleno',
        q3_2: 'seco',
        q3_3: 'ruim',
        q3_4: 'nao',
        q3_5: 'sim',
        q3_6: 'sim',
        q4_1: 'sim',
        q4_2: 'sim',
        q4_3: 'sim',
        q4_4: 'nao',
        q5_1: 'sim',
        q5_2: 'sim',
      },
    ],
    [
      'permissivas',
      {
        q1_1: 'canteiro_central',
        q1_2: 'embelezamento,qualidade_ar,nativas',
        q3_1: 'meia_sombra',
        q3_2: 'encharcado',
        q3_3: 'bom',
        q3_4: 'sim',
        q3_5: 'nao',
        q3_6: 'nao',
        q4_1: 'nao',
        q4_2: 'nao',
        q4_3: 'nao',
        q4_4: 'sim',
        q5_1: 'nao',
        q5_2: 'nao',
      },
    ],
    [
      'mistas',
      {
        q1_1: 'praca_parque',
        q1_2: 'baixa_manutencao,sombra,qualidade_ar',
        q3_1: 'sombra',
        q3_2: 'umido',
        q3_3: 'ruim',
        q3_4: 'nao',
        q4_1: 'sim',
        q4_2: 'sim',
        q4_4: 'nao',
        q5_1: 'sim',
        q3_6: 'sim',
      },
    ],
    [
      'rotatória',
      { q1_1: 'rotatorio', q1_2: 'nativas,fauna', q3_5: 'sim', q4_3: 'sim', q5_2: 'sim' },
    ],
  ];

  const casos = combinacoes.flatMap(([nome, answers]) =>
    arvoresCompletas.map((t) => [`${nome} × árvore ${t.id}`, t, answers] as const),
  );

  it.each(casos)('%s', (_nome, t, answers) => {
    const esperado = oracleScore(t, answers);
    const obtido = calculateScore(t, answers, NENHUM_ESTIMADO);

    expect(obtido.score).toBe(esperado.score);
    expect(obtido.breakdown.map(({ label, points, maxPoints }) => ({ label, points, maxPoints }))).toEqual(
      esperado.breakdown,
    );
    expect(obtido.breakdown.every((c) => c.status === 'avaliado')).toBe(true);
  });
});

describe('oráculo — eliminatórias de árvore completa idênticas à função anterior', () => {
  const combinacoes: [string, Answers][] = [
    [
      'todas as regras',
      {
        q2_1: '2_3',
        q2_2: '1_2',
        q2_3: 'sim',
        q2_4: '1_2',
        q2_5: 'sim_convencional',
        q2_6: 'lt_4',
        q2_7: 'lt_2',
        q2_8a: 'lt_6',
        q2_8b: 'lt_4',
        q2_8d: 'lt_1_5',
        q3_1: 'sol_pleno',
        q3_2: 'seco',
        q3_3: 'ruim',
        q3_4: 'nao',
        q4_1: 'sim',
        q4_2: 'sim',
        q4_3: 'sim',
      },
    ],
    [
      'fiação protegida',
      { q2_2: 'gt_4', q2_5: 'sim_protegida', q2_7: 'nenhum', q3_1: 'meia_sombra', q3_2: 'encharcado' },
    ],
    ['fiação alta', { q2_4: 'gt_2', q2_5: 'sim_convencional', q2_6: 'gt_4', q3_1: 'sombra' }],
    ['guia rebaixada', { q2_8c: 'lt_1_5' }],
    ['sem restrição', {}],
  ];

  const casos = combinacoes.flatMap(([nome, answers]) =>
    arvoresCompletas.map((t) => [`${nome} × árvore ${t.id}`, t, answers] as const),
  );

  it.each(casos)('%s', (_nome, t, answers) => {
    const r = evaluateEliminatory(t, answers);
    expect(r.pendencias).toEqual([]);
    expect(r.status).toBe(oraclePasses(t, answers) ? 'aprovada' : 'eliminada');
  });

  it('as combinações aprovam e eliminam (o oráculo não é trivial)', () => {
    const resultados = casos.map(([, t, answers]) => oraclePasses(t, answers));
    expect(resultados).toContain(true);
    expect(resultados).toContain(false);
  });
});

describe('classificarFolhagem — textos qualificados do R107', () => {
  it.each([
    ['Perenifólia', 'perenifolia'],
    ['Decídua', 'decidua'],
    ['Semidecídua', 'semidecidua'],
    ['Variável: perenifólia a semidecídua', 'variavel'],
    ['Variável: perenifólia a decídua (contexto regional)', 'variavel'],
    ['Variável: decídua a perenifólia/semicaducifólia', 'variavel'],
    ['Semidecídua (grupo operacional); variação regional', 'semidecidua'],
    ['Semidecídua (referência var. reitzii)', 'semidecidua'],
  ] as const)('%s → %s', (texto, esperado) => {
    expect(classificarFolhagem(texto)).toBe(esperado);
  });

  it('NULL ou texto sem classe reconhecível → null', () => {
    expect(classificarFolhagem(null)).toBeNull();
    expect(classificarFolhagem('Sem informação')).toBeNull();
  });
});

describe('detalharEliminatorias — violações e critérios decididos por estimativa', () => {
  const calcadaEstreitaComFiacao: Answers = {
    q2_2: '1_2', q2_5: 'sim_convencional', q2_6: 'lt_4', q3_1: 'sol_pleno',
  };

  it('mesma classificação de evaluateEliminatory, com os critérios violados', () => {
    const angico = tree({ id: 199, compat_fiacao: 'N', faixa_serv_min_m_recomendada: 3 });
    const detalhe = detalharEliminatorias(angico, calcadaEstreitaComFiacao);
    expect(detalhe.status).toBe(evaluateEliminatory(angico, calcadaEstreitaComFiacao).status);
    expect(detalhe).toMatchObject({
      status: 'eliminada',
      violados: ['Faixa de serviço mínima', 'Compatibilidade com fiação'],
    });
  });

  it('aprovada com valor estimado: a classificação não muda e o critério vem marcado', () => {
    const especie = tree({ id: 12, compat_fiacao: 'C', faixa_serv_min_m_recomendada: 1 });
    const estimados = new Set(['12:compat_fiacao', '12:faixa_serv_min_m_recomendada']);
    const detalhe = detalharEliminatorias(especie, calcadaEstreitaComFiacao, { estimados });
    expect(detalhe).toEqual({
      status: 'aprovada',
      pendencias: [],
      violados: [],
      violadosBaixaConfianca: [],
      criteriosBaixaConfianca: [],
      criteriosEstimados: ['Faixa de serviço mínima', 'Compatibilidade com fiação'],
      criteriosLegados: [],
      porteGrandeEspacoRestrito: false,
      porteGrandeRibeiraoPreto: false,
    });
    expect(detalharEliminatorias(especie, calcadaEstreitaComFiacao).criteriosEstimados).toEqual([]);
  });

  it('valor NULL nunca é marcado como estimado: vira pendência', () => {
    const especie = tree({ id: 13, compat_fiacao: null });
    const detalhe = detalharEliminatorias(especie, calcadaEstreitaComFiacao, { estimados: new Set(['13:compat_fiacao']) });
    expect(detalhe.status).toBe('requer_avaliacao');
    expect(detalhe.criteriosEstimados).not.toContain('Compatibilidade com fiação');
  });

  it('fiação protegida: o lado que atendeu (porte não grande) decide e marca a estimativa', () => {
    const especie = tree({ id: 14, compat_fiacao: 'N', porte_altura_classe: 'Médio' });
    const detalhe = detalharEliminatorias(
      especie,
      { q2_5: 'sim_protegida' },
      { estimados: new Set(['14:compat_fiacao', '14:porte_altura_classe']) },
    );
    expect(detalhe).toMatchObject({
      status: 'aprovada',
      criteriosEstimados: ['Compatibilidade com fiação'],
    });
  });
});

describe('baixa confiança e legado (decisão do orientador, 30/11)', () => {
  const calcadaEstreitaComFiacao: Answers = {
    q2_2: '1_2', q2_5: 'sim_convencional', q2_6: 'lt_4', q3_1: 'sol_pleno',
  };
  const calcadaAmpla: Answers = {
    q2_1: 'gt_4', q2_2: 'gt_4', q2_3: 'sim', q2_4: 'gt_2', q2_5: 'nao', q2_7: 'gt_2', q3_1: 'sol_pleno',
  };

  it('violação só por estimativa de baixa confiança não elimina: vai para avaliação técnica', () => {
    // Como as 25 espécies novas: fiação N e faixa 3 m, ambas estimativas de baixa confiança.
    const angico = tree({ id: 199, compat_fiacao: 'N', faixa_serv_min_m_recomendada: 3 });
    const baixa = new Set(['199:compat_fiacao', '199:faixa_serv_min_m_recomendada']);
    const detalhe = detalharEliminatorias(angico, calcadaEstreitaComFiacao, { estimados: baixa, baixaConfianca: baixa });
    expect(detalhe.status).toBe('requer_avaliacao');
    expect(detalhe.violados).toEqual([]);
    expect(detalhe.violadosBaixaConfianca).toEqual(['Faixa de serviço mínima', 'Compatibilidade com fiação']);
    expect(detalhe.pendencias).toEqual([
      `Faixa de serviço mínima: ${TEXTO_PENDENCIA_BAIXA_CONFIANCA}`,
      `Compatibilidade com fiação: ${TEXTO_PENDENCIA_BAIXA_CONFIANCA}`,
    ]);
  });

  it('uma violação com base suficiente elimina, mesmo havendo outra de baixa confiança', () => {
    const especie = tree({ id: 20, compat_fiacao: 'N', faixa_serv_min_m_recomendada: 3 });
    const detalhe = detalharEliminatorias(especie, calcadaEstreitaComFiacao, {
      baixaConfianca: new Set(['20:faixa_serv_min_m_recomendada']),
      legados: new Set(['20:compat_fiacao']),
    });
    expect(detalhe.status).toBe('eliminada');
    expect(detalhe.violados).toEqual(['Compatibilidade com fiação']);
  });

  it('aprovação só por estimativa de baixa confiança também vai para avaliação técnica', () => {
    const especie = tree({ id: 201, faixa_serv_min_m_recomendada: 3, berco_area_min_m2_recomendada: 9 });
    const baixa = new Set(['201:faixa_serv_min_m_recomendada', '201:berco_area_min_m2_recomendada']);
    const detalhe = detalharEliminatorias(especie, calcadaAmpla, { estimados: baixa, baixaConfianca: baixa });
    expect(detalhe.status).toBe('requer_avaliacao');
    expect(detalhe.criteriosBaixaConfianca).toEqual(['Faixa de serviço mínima', 'Área mínima de berço']);
    expect(detalhe.criteriosEstimados).toEqual([]);
  });

  it('aprovação com dado legado continua aprovada e marca os critérios para a ressalva', () => {
    const especie = tree({ id: 30, compat_fiacao: 'C', faixa_serv_min_m_recomendada: 1 });
    const detalhe = detalharEliminatorias(especie, calcadaEstreitaComFiacao, {
      legados: new Set(['30:compat_fiacao', '30:faixa_serv_min_m_recomendada', '30:tolerancia_sol_pleno']),
    });
    expect(detalhe.status).toBe('aprovada');
    expect(detalhe.criteriosLegados).toEqual([
      'Faixa de serviço mínima', 'Compatibilidade com fiação', 'Tolerância a sol pleno',
    ]);
  });

  it('fiação protegida: N com porte grande não elimina se um dos lados for de baixa confiança', () => {
    const especie = tree({ id: 40, compat_fiacao: 'N', porte_altura_classe: 'Grande' });
    const detalhe = detalharEliminatorias(especie, { q2_5: 'sim_protegida' }, {
      baixaConfianca: new Set(['40:compat_fiacao']),
    });
    expect(detalhe.status).toBe('requer_avaliacao');
    expect(detalhe.criteriosBaixaConfianca).toEqual(['Compatibilidade com fiação']);
    expect(detalharEliminatorias(especie, { q2_5: 'sim_protegida' }).status).toBe('eliminada');
  });

  it('sem classes, o resultado é o de antes (evaluateEliminatory não muda)', () => {
    const angico = tree({ id: 199, compat_fiacao: 'N', faixa_serv_min_m_recomendada: 3 });
    expect(evaluateEliminatory(angico, calcadaEstreitaComFiacao).status).toBe('eliminada');
  });

  it('classifica as linhas: só baixa e muito baixa contam como baixa confiança', () => {
    expect(classificarLinhaProveniencia({ estado: 'estimativa_ou_cenario', confianca: 'baixa' })).toEqual({
      estimado: true, baixaConfianca: true, legado: false,
    });
    expect(classificarLinhaProveniencia({ estado: 'estimativa_ou_cenario', confianca: 'muito_baixa_proxy' }).baixaConfianca).toBe(true);
    expect(classificarLinhaProveniencia({ estado: 'estimativa_ou_cenario', confianca: 'moderada_baixa' }).baixaConfianca).toBe(false);
    expect(classificarLinhaProveniencia({ estado: 'publicado', confianca: 'baixa' }).baixaConfianca).toBe(false);
    expect(classificarLinhaProveniencia({ estado: 'legado_sem_validacao_especifica', confianca: 'nao_atribuida' })).toEqual({
      estimado: false, baixaConfianca: false, legado: true,
    });
    const classes = montarClassesProveniencia([
      { tree_id: 1, campo: 'compat_fiacao', estado: 'estimativa_ou_cenario', confianca: 'baixa' },
      { tree_id: 2, campo: 'compat_fiacao', estado: 'legado_sem_validacao_especifica', confianca: null },
    ]);
    expect([...classes.baixaConfianca]).toEqual(['1:compat_fiacao']);
    expect([...classes.estimados]).toEqual(['1:compat_fiacao']);
    expect([...classes.legados]).toEqual(['2:compat_fiacao']);
  });
});

describe('porte grande em espaço restrito (decisão do orientador, 12/2026)', () => {
  const calcada: Answers = { q1_1: 'calcada', q2_1: '2_3', q2_2: '1_2', q2_4: 'gt_2', q2_5: 'nao', q3_1: 'sol_pleno' };
  const DIMENSOES = ['faixa_serv_min_m_recomendada', 'berco_area_min_m2_recomendada', 'volume_solo_min_m3_recomendado'];
  const legados = new Set(DIMENSOES.map((campo) => `8:${campo}`));
  const acoita = (over: Partial<Tree> = {}) => tree({
    id: 8, porte_altura_classe: 'Grande', faixa_serv_min_m_recomendada: 0.7,
    berco_area_min_m2_recomendada: 2, volume_solo_min_m3_recomendado: 1.8, ...over,
  });

  it('vai para avaliação técnica, sem eliminar', () => {
    const detalhe = detalharEliminatorias(acoita(), calcada, { legados });
    expect(detalhe).toMatchObject({
      status: 'requer_avaliacao', violados: [], pendencias: [PENDENCIA_PORTE_GRANDE], porteGrandeEspacoRestrito: true,
    });
  });

  it.each(['Médio', 'Pequeno'])('porte %s com o mesmo dado legado continua aprovado, com a ressalva', (porte) => {
    const detalhe = detalharEliminatorias(acoita({ porte_altura_classe: porte }), calcada, { legados });
    expect(detalhe.status).toBe('aprovada');
    expect(detalhe.criteriosLegados).toContain('Faixa de serviço mínima');
  });

  it('não é proibição geral: calçada larga e praça continuam aprovando', () => {
    const ampla: Answers = { ...calcada, q2_1: 'gt_4', q2_2: 'gt_4' };
    expect(detalharEliminatorias(acoita(), ampla, { legados }).status).toBe('aprovada');
    expect(detalharEliminatorias(acoita(), { ...calcada, q1_1: 'praca_parque' }, { legados }).status).toBe('aprovada');
  });

  it('só vale enquanto alguma dimensão de plantio estiver sem validação', () => {
    expect(detalharEliminatorias(acoita(), calcada, { legados: new Set() }).status).toBe('aprovada');
    const soVolume = new Set(['8:volume_solo_min_m3_recomendado']);
    expect(detalharEliminatorias(acoita(), calcada, { estimados: soVolume }).status).toBe('requer_avaliacao');
  });

  it('sem proveniência disponível, nenhuma dimensão conta como validada', () => {
    expect(detalharEliminatorias(acoita(), calcada, { indisponivel: true }).status).toBe('requer_avaliacao');
  });

  it('violação conhecida continua eliminando', () => {
    const detalhe = detalharEliminatorias(acoita({ faixa_serv_min_m_recomendada: 3 }), calcada, { legados });
    expect(detalhe.status).toBe('eliminada');
  });

  it.each([
    [{ q2_1: '3_4', q2_2: '2_3', q2_4: 'gt_2' }, true],
    [{ q2_1: 'gt_4', q2_2: '1_2', q2_4: 'gt_2' }, true],
    [{ q2_1: 'gt_4', q2_2: '2_3', q2_4: '1_2' }, true],
    [{ q2_1: 'gt_4', q2_2: '2_3', q2_4: 'gt_2' }, false],
    [{}, false],
    [{ q1_1: 'canteiro_central', q2_2: '1_2' }, true],
    [{ q1_1: 'praca_parque', q2_1: 'lt_1', q2_2: 'lt_1', q2_4: 'lt_1' }, false],
  ] as [Answers, boolean][])('espacoRestrito(%j) = %s', (answers, esperado) => {
    expect(espacoRestrito(answers)).toBe(esperado);
  });
});

describe('faixa livre para pedestres (NBR 9050, 1,20 m)', () => {
  const larguras = (q2_1: string, q2_2: string, resto: Answers = { q1_1: 'calcada' }): Answers => ({ ...resto, q2_1, q2_2 });

  it.each([
    ['2_3', '1_2', 'nao_confirmada', 0, 2],
    ['2_3', 'lt_1', 'nao_confirmada', 1, 3],
    ['3_4', 'lt_1', 'confirmada', 2, 4],
    ['3_4', '1_2', 'nao_confirmada', 1, 3],
    ['gt_4', '1_2', 'confirmada', 2, null],
    ['gt_4', '2_3', 'nao_confirmada', 1, null],
    ['gt_4', 'gt_4', 'nao_confirmada', 0, null],
    ['lt_1', 'lt_1', 'incompativel', 0, 1],
    ['1_2', '1_2', 'incompativel', 0, 1],
    ['3_4', '3_4', 'incompativel', 0, 1],
    ['1_2', '2_3', 'incompativel', 0, 0],
  ] as const)('calçada %s com faixa %s → %s', (calcada, faixa, situacao, minimo_m, maximo_m) => {
    expect(avaliarLarguraLivre(larguras(calcada, faixa))).toEqual({ situacao, exigida_m: 1.2, minimo_m, maximo_m });
  });

  it('vale para calçada mesmo com q2_3 = não, e para outro local só quando a faixa é exigida', () => {
    expect(avaliarLarguraLivre(larguras('2_3', '1_2', { q1_1: 'calcada', q2_3: 'nao' })).situacao).toBe('nao_confirmada');
    expect(avaliarLarguraLivre(larguras('2_3', '1_2', { q1_1: 'praca_parque', q2_3: 'nao' })).situacao).toBe('nao_se_aplica');
    expect(avaliarLarguraLivre(larguras('2_3', '1_2', { q1_1: 'praca_parque', q2_3: 'sim' })).situacao).toBe('nao_confirmada');
  });

  it('sem as larguras, a calçada fica como não confirmada', () => {
    expect(avaliarLarguraLivre({ q1_1: 'calcada' })).toEqual({
      situacao: 'nao_confirmada', exigida_m: 1.2, minimo_m: null, maximo_m: null,
    });
  });

  it('largura não confirmada só avisa; incompatível impede a aprovação sem eliminar', () => {
    const especie = tree({ porte_altura_classe: 'Pequeno', faixa_serv_min_m_recomendada: 0.5 });
    expect(detalharEliminatorias(especie, larguras('2_3', '1_2')).status).toBe('aprovada');
    expect(detalharEliminatorias(especie, larguras('1_2', '1_2'))).toMatchObject({
      status: 'requer_avaliacao', violados: [], pendencias: [PENDENCIA_LARGURA_LIVRE],
    });
  });
});

describe('calçada de Ribeirão Preto (orientador, 21/12/2026)', () => {
  const ampla: Answers = { q1_0: 'ribeirao_preto', q1_1: 'calcada', q2_1: 'gt_4', q2_2: 'gt_4', q2_3: 'sim', q2_4: 'gt_2' };
  const media: Answers = { ...ampla, q2_1: '2_3', q2_2: '1_2', q2_3: 'nao' };
  const especie = (over: Partial<Tree> = {}) => tree({
    porte_altura_classe: 'Médio', faixa_serv_min_m_recomendada: 1, berco_area_min_m2_recomendada: 1, ...over,
  });

  it('porte grande não é aprovado nem em calçada ampla, e também não é eliminado', () => {
    expect(detalharEliminatorias(especie({ porte_altura_classe: 'Grande' }), ampla)).toMatchObject({
      status: 'requer_avaliacao', violados: [], pendencias: [PENDENCIA_PORTE_GRANDE_RIBEIRAO_PRETO],
      porteGrandeRibeiraoPreto: true, porteGrandeEspacoRestrito: false,
    });
  });

  it.each([
    ['praça em Ribeirão Preto', { ...ampla, q1_1: 'praca_parque' }],
    ['calçada em outro município', { ...ampla, q1_0: 'outro' }],
    ['resposta sem município (site anterior)', { ...ampla, q1_0: '' }],
  ] as [string, Answers][])('%s: a verificação municipal não se aplica', (_nome, answers) => {
    const detalhe = detalharEliminatorias(especie({ porte_altura_classe: 'Grande' }), answers);
    expect(detalhe).toMatchObject({ status: 'aprovada', porteGrandeRibeiraoPreto: false });
  });

  it('usa 1,50 m, mesmo quando a faixa de 1,20 m foi respondida como atendida ou desnecessária', () => {
    expect(avaliarLarguraLivre(ampla).exigida_m).toBe(1.5);
    expect(avaliarLarguraLivre(media).exigida_m).toBe(1.5);
    expect(avaliarLarguraLivre({ ...ampla, q1_1: 'praca_parque' }).exigida_m).toBe(1.2);
  });

  it('faixa da espécie que não deixa 1,50 m vai para avaliação, sem eliminar', () => {
    // Calçada de 2 a 3 m: no melhor caso, a espécie pode ocupar 1,50 m.
    expect(detalharEliminatorias(especie({ faixa_serv_min_m_recomendada: 1.5 }), media).status).toBe('aprovada');
    expect(detalharEliminatorias(especie({ faixa_serv_min_m_recomendada: 1.6 }), media)).toMatchObject({
      status: 'requer_avaliacao', violados: [], pendencias: [PENDENCIA_FAIXA_ESPECIE_RIBEIRAO_PRETO],
    });
    expect(detalharEliminatorias(especie({ faixa_serv_min_m_recomendada: 1.6 }), { ...media, q1_0: 'outro' }).status).toBe('aprovada');
  });

  it('larguras que não comportam 1,50 m geram uma pendência só', () => {
    const estreita: Answers = { ...media, q2_1: '1_2', q2_2: '1_2' };
    expect(detalharEliminatorias(especie(), estreita).pendencias).toEqual([PENDENCIA_LARGURA_LIVRE_RIBEIRAO_PRETO]);
  });
});
