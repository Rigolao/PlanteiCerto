// Regras puras do recomendador: eliminatórias, pontuação e resumo de critérios.
// Sem APIs do runtime da Edge Function e sem imports por URL — o index.ts importa daqui e o
// Vitest testa este módulo direto (rules.test.ts).
//
// Lacuna de dado (NULL) significa "não avaliado": nunca aprova um critério
// eliminatório e nunca recebe nota na pontuação. Não usar valor padrão para
// atributo de espécie.

export interface Tree {
  id: number;
  foto: string | null;
  nome_cientifico: string;
  nome_popular: string;
  origem: string;
  decidua_perenifolia: string | null;
  epoca_floracao: string | null;
  epoca_frutificacao: string | null;
  altura_adulta_max_m: number | null;
  porte_altura_classe: string | null;
  diametro_copa_adulto_max_m: number | null;
  copa_classe: string | null;
  dap_adulto_max_cm: number | null;
  altura_primeira_bifurcacao_m: string | null;
  forma_copa: string | null;
  faixa_serv_min_m_recomendada: number | null;
  berco_area_min_m2_recomendada: number | null;
  volume_solo_min_m3_recomendado: number | null;
  compat_fiacao: string | null;
  potencial_dano_calcada_1a5: number | null;
  tolerancia_sol_pleno: boolean | null;
  tolerancia_meia_sombra: boolean | null;
  tolerancia_sombra: boolean | null;
  tolerancia_seca_1a5: number | null;
  tolerancia_encharcamento_1a5: number | null;
  tolerancia_poluicao_atmosferica_1a5: number | null;
  tolerancia_compactacao_solo_1a5: number | null;
  tolerancia_ventos_fortes_1a5: number | null;
  potencial_sujeira_1a5: number | null;
  presenca_espinhos: boolean | null;
  presenca_subst_irritantes: boolean | null;
  atracao_fauna_1a5: number | null;
  tolerancia_poda_1a5: number | null;
  potencial_sombra_1a5: number | null;
  contribuicao_biodiversidade_1a5: number | null;
  ativa?: boolean;
  // Projeção de 10 anos — espelha src/types/tree.ts (a Edge Function não importa de src/).
  // Não entra na pontuação hoje; vem no select('*') e é devolvida ao cliente.
  dap_10a_cm?: number | null;
  dap_10a_min_cm?: number | null;
  dap_10a_max_cm?: number | null;
  altura_10a_m?: number | null;
  altura_10a_min_m?: number | null;
  altura_10a_max_m?: number | null;
  biomassa_aerea_10a_kg?: number | null;
  carbono_armazenado_10a_kg?: number | null;
  co2e_10a_kg?: number | null;
  sobrevivencia_10a_pct?: number | null;
  co2e_esperado_por_muda_10a_kg?: number | null;
  classe_bvoc?: string | null;
  evidencia_bvoc?: string | null;
  confianca_bvoc?: string | null;
  exibir_aviso_bvoc?: boolean | null;
}

export type Answers = Record<string, string>;

type CampoArvore = keyof Tree;

// ── Helpers ──

function rangeUpperBound(value: string): number {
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

// ── Espaço do local (orientador, 12/2026) ──

/** Faixa livre mínima para pedestres (ABNT NBR 9050), em metros. */
export const LARGURA_LIVRE_MINIMA_M = 1.2;

/**
 * Faixa livre em calçada arborizada de Ribeirão Preto (LC 2.932/2019, art. 101), em metros.
 * Como a vigência conjunta das normas municipais ainda será confirmada com a Prefeitura, ela só
 * leva à avaliação técnica: nunca elimina (orientador, 12/2026).
 */
export const LARGURA_LIVRE_RIBEIRAO_PRETO_M = 1.5;

export function emRibeiraoPreto(answers: Answers): boolean {
  return answers.q1_0 === 'ribeirao_preto';
}

/** Calçada de Ribeirão Preto: onde valem as verificações municipais. */
function calcadaDeRibeiraoPreto(answers: Answers): boolean {
  return emRibeiraoPreto(answers) && answers.q1_1 === 'calcada';
}

/** Limites de cada opção de largura do questionário, em metros. `Infinity` = sem limite superior. */
const INTERVALO_LARGURA: Record<string, [number, number]> = {
  lt_1: [0, 1],
  '1_2': [1, 2],
  '2_3': [2, 3],
  '3_4': [3, 4],
  gt_4: [4, Infinity],
};

export type SituacaoLarguraLivre = 'nao_se_aplica' | 'confirmada' | 'nao_confirmada' | 'incompativel';

export interface LarguraLivre {
  situacao: SituacaoLarguraLivre;
  /** Faixa livre usada na verificação: 1,20 m (NBR 9050) ou 1,50 m (calçada de Ribeirão Preto). */
  exigida_m: number;
  /** Menor e maior faixa livre possíveis com as respostas; null = não dá para calcular. */
  minimo_m: number | null;
  maximo_m: number | null;
}

/**
 * Faixa livre que sobra para o pedestre (calçada menos faixa de serviço). O questionário só tem
 * intervalos, então o resultado também é um intervalo:
 * - `confirmada`: até o pior caso deixa a faixa exigida;
 * - `incompativel`: nem o melhor caso deixa a faixa exigida;
 * - `nao_confirmada`: depende da medida real, ou falta uma das larguras.
 * Vale para calçada, ou para outro local em que a faixa acessível foi exigida (q2_3).
 */
export function avaliarLarguraLivre(answers: Answers): LarguraLivre {
  const exigida = calcadaDeRibeiraoPreto(answers) ? LARGURA_LIVRE_RIBEIRAO_PRETO_M : LARGURA_LIVRE_MINIMA_M;
  if (answers.q1_1 !== 'calcada' && answers.q2_3 !== 'sim') {
    return { situacao: 'nao_se_aplica', exigida_m: exigida, minimo_m: null, maximo_m: null };
  }
  const calcada = INTERVALO_LARGURA[answers.q2_1];
  const faixa = INTERVALO_LARGURA[answers.q2_2];
  if (!calcada || !faixa) return { situacao: 'nao_confirmada', exigida_m: exigida, minimo_m: null, maximo_m: null };

  const minimo = Math.max(0, calcada[0] - faixa[1]);
  const maximo = Math.max(0, calcada[1] - faixa[0]);
  const situacao = minimo >= exigida ? 'confirmada' : maximo < exigida ? 'incompativel' : 'nao_confirmada';
  return { situacao, exigida_m: exigida, minimo_m: minimo, maximo_m: Number.isFinite(maximo) ? maximo : null };
}

/**
 * Espaço restrito para árvore de grande porte: calçada de até 4 m, faixa de serviço de até 2 m ou
 * berço de até 2 m². Praça e parque ficam de fora: a regra não é uma proibição geral de árvore grande.
 * É critério técnico preventivo, não exigência legal (limites confirmados pelo orientador em 21/12/2026).
 */
export function espacoRestrito(answers: Answers): boolean {
  if (answers.q1_1 === 'praca_parque') return false;
  return ['lt_1', '1_2', '2_3', '3_4'].includes(answers.q2_1)
    || ['lt_1', '1_2'].includes(answers.q2_2)
    || ['lt_1', '1_2'].includes(answers.q2_4);
}

/** Dimensões de plantio que precisam de validação para aprovar porte grande em espaço restrito. */
const CAMPOS_ESPACO_PLANTIO = [
  'faixa_serv_min_m_recomendada',
  'berco_area_min_m2_recomendada',
  'volume_solo_min_m3_recomendado',
] as const satisfies readonly CampoArvore[];

// ── Eliminatory Rules ──

export type EliminatoryStatus = 'aprovada' | 'eliminada' | 'requer_avaliacao';

export interface EliminatoryResult {
  status: EliminatoryStatus;
  pendencias: string[];
}

/** Resultado completo das eliminatórias, para a resposta da Edge Function e para auditoria. */
export interface EliminatoryDetail extends EliminatoryResult {
  /** Critérios violados com base suficiente: eliminam a espécie. */
  violados: string[];
  /** Critérios violados só por estimativa de baixa confiança: não eliminam (decisão do orientador, 30/11). */
  violadosBaixaConfianca: string[];
  /**
   * Critérios do local decididos (atendidos ou violados) só por estimativa de baixa confiança.
   * Não decidem sozinhos nem aprovação nem eliminação: a espécie vai para "Requer avaliação técnica".
   */
  criteriosBaixaConfianca: string[];
  /**
   * Critérios decididos com estimativa de confiança moderada ou maior. A classificação não muda;
   * a interface avisa para confirmar no local, como pede o R107 ("uso apenas com aviso").
   */
  criteriosEstimados: string[];
  /** Critérios decididos com valor legado sem validação específica: a interface mostra a ressalva. */
  criteriosLegados: string[];
  /**
   * Porte grande em espaço restrito, com dimensões de plantio sem validação: não aprova nem elimina,
   * vai para "Requer avaliação técnica" (decisão do orientador, 12/2026).
   */
  porteGrandeEspacoRestrito: boolean;
  /** Porte grande em calçada de Ribeirão Preto: depende de confirmação com a Prefeitura. */
  porteGrandeRibeiraoPreto: boolean;
}

/** Aviso exibido com `criteriosEstimados`. */
export const TEXTO_CRITERIO_ESTIMADO = 'estimativa preventiva — confirmar no local';

/** Texto do orientador (30/11) para a espécie que depende de estimativa de baixa confiança. */
export const TEXTO_BAIXA_CONFIANCA =
  'Compatibilidade não confirmada. As dimensões e restrições disponíveis são estimativas de baixa confiança. '
  + 'Recomenda-se avaliação das condições locais antes do plantio.';

/** Texto do orientador (30/11) para a aprovação que depende de dado legado. */
export const TEXTO_LEGADO =
  'Compatibilidade preliminar baseada em dados históricos. Confirmar as condições de plantio, '
  + 'o espaço disponível e a rede elétrica no local.';

/** Texto do orientador (12/2026) para a espécie de grande porte em espaço restrito. */
export const TEXTO_PORTE_GRANDE =
  'Espécie de grande porte. A compatibilidade com o espaço disponível depende de avaliação técnica do local, '
  + 'considerando largura do passeio, volume de solo, sistema radicular, copa e edificações próximas. '
  + 'Os valores disponíveis de espaço mínimo ainda não possuem validação específica.';

export const PENDENCIA_PORTE_GRANDE = 'Porte grande em espaço restrito: avaliar o local';
export const PENDENCIA_LARGURA_LIVRE = 'Faixa livre para pedestres: as larguras informadas não comportam 1,20 m';

/** Porte grande em calçada de Ribeirão Preto, enquanto a aplicação das normas municipais não for confirmada. */
export const TEXTO_PORTE_GRANDE_RIBEIRAO_PRETO =
  'Em Ribeirão Preto, normas municipais restringem árvores de grande porte em calçadas. '
  + 'Confirme com a Prefeitura se o plantio é permitido neste local.';
export const PENDENCIA_PORTE_GRANDE_RIBEIRAO_PRETO = 'Porte grande em calçada de Ribeirão Preto: confirmar com a Prefeitura';
export const PENDENCIA_LARGURA_LIVRE_RIBEIRAO_PRETO =
  'Faixa livre para pedestres: as larguras informadas não comportam 1,50 m, previstos em Ribeirão Preto';
export const PENDENCIA_FAIXA_ESPECIE_RIBEIRAO_PRETO =
  'Faixa de serviço da espécie: pode não deixar 1,50 m livres, previstos em Ribeirão Preto';

/** Pendência de um critério decidido só por estimativa de baixa confiança. */
export const TEXTO_PENDENCIA_BAIXA_CONFIANCA = 'compatibilidade não confirmada (estimativa de baixa confiança)';

/**
 * Classes da proveniência R107 usadas pelas eliminatórias, com chaves `"<tree_id>:<campo>"`.
 * Uma chave de `baixaConfianca` também costuma estar em `estimados`; a baixa confiança prevalece.
 */
export interface ClassesProveniencia {
  /** Valores estimados (estado R107 de estimativa, ou origem `estimated*` nas linhas antigas). */
  estimados?: Set<string>;
  /** Estimativas que o R107 classifica com confiança baixa ou muito baixa. */
  baixaConfianca?: Set<string>;
  /** Valores `legado_sem_validacao_especifica`. */
  legados?: Set<string>;
  /** A consulta da proveniência falhou: nenhuma dimensão de plantio conta como validada. */
  indisponivel?: boolean;
}

// Nomes de critério das pendências ("<Critério>: não avaliado").
const CRITERIO = {
  faixa: 'Faixa de serviço mínima',
  berco: 'Área mínima de berço',
  fiacao: 'Compatibilidade com fiação',
  porte: 'Porte',
  copa: 'Classe de copa',
  dano: 'Potencial de dano à calçada',
  solPleno: 'Tolerância a sol pleno',
  meiaSombra: 'Tolerância a meia sombra',
  sombra: 'Tolerância a sombra',
  seca: 'Tolerância à seca',
  encharcamento: 'Tolerância a encharcamento',
  compactacao: 'Tolerância à compactação do solo',
  sujeira: 'Potencial de sujeira',
  espinhos: 'Presença de espinhos',
  irritantes: 'Presença de substâncias irritantes',
  fauna: 'Atração de fauna',
} as const;

/**
 * Texto da pendência por critério, conforme a política do R107 para lacunas: compatibilidade
 * de plantio (luz, seca, encharcamento, compactação) e segurança (espinhos, irritantes) têm
 * textos próprios; os demais seguem "não avaliado".
 */
export const TEXTO_EVIDENCIA_INSUFICIENTE = 'evidência insuficiente — confirmar adequação do local';
export const TEXTO_SEM_INFORMACAO_CONFIRMADA = 'sem informação confirmada';
const TEXTO_PENDENCIA: Partial<Record<string, string>> = {
  [CRITERIO.solPleno]: TEXTO_EVIDENCIA_INSUFICIENTE,
  [CRITERIO.meiaSombra]: TEXTO_EVIDENCIA_INSUFICIENTE,
  [CRITERIO.sombra]: TEXTO_EVIDENCIA_INSUFICIENTE,
  [CRITERIO.seca]: TEXTO_EVIDENCIA_INSUFICIENTE,
  [CRITERIO.encharcamento]: TEXTO_EVIDENCIA_INSUFICIENTE,
  [CRITERIO.compactacao]: TEXTO_EVIDENCIA_INSUFICIENTE,
  [CRITERIO.espinhos]: TEXTO_SEM_INFORMACAO_CONFIRMADA,
  [CRITERIO.irritantes]: TEXTO_SEM_INFORMACAO_CONFIRMADA,
};

/**
 * Aplica todas as regras eliminatórias acionadas pelas respostas.
 *
 * - Qualquer violação com valor conhecido → `eliminada`, mesmo que outro critério
 *   esteja sem dado (uma violação conhecida basta para descartar a espécie).
 * - Sem violação, mas com campo exigido NULL → `requer_avaliacao`.
 * - Caso contrário → `aprovada`.
 *
 * `pendencias` lista, sem repetição e na ordem das regras, os critérios exigidos
 * que estão sem dado — inclusive quando a espécie sai eliminada; o status decide.
 */
export function evaluateEliminatory(tree: Tree, answers: Answers): EliminatoryResult {
  const { status, pendencias } = detalharEliminatorias(tree, answers);
  return { status, pendencias };
}

/**
 * Mesmas regras de `evaluateEliminatory`, com a proveniência dos valores que decidiram cada critério.
 *
 * - Violação apoiada só em estimativa de baixa confiança não elimina; o critério vai para
 *   `criteriosBaixaConfianca` (decisão do orientador, 30/11).
 * - Critério atendido só por estimativa de baixa confiança também não aprova sozinho.
 * - Status: alguma violação com base suficiente → `eliminada`; senão, critério de baixa confiança
 *   ou campo exigido NULL → `requer_avaliacao`; senão → `aprovada`.
 *
 * Porte grande em espaço restrito, com dimensão de plantio sem validação, e faixa livre incompatível
 * entram como pendência: impedem a aprovação, mas não eliminam (orientador, 12/2026). O mesmo vale
 * para as verificações de Ribeirão Preto: porte grande em calçada e faixa livre de 1,50 m.
 *
 * Sem `classes` (ou com conjuntos vazios) nenhum valor é marcado como estimado ou legado.
 */
export function detalharEliminatorias(
  tree: Tree,
  answers: Answers,
  classes: ClassesProveniencia = {},
): EliminatoryDetail {
  const estimados = classes.estimados ?? new Set<string>();
  const baixa = classes.baixaConfianca ?? new Set<string>();
  const legados = classes.legados ?? new Set<string>();

  const violados: string[] = [];
  const violadosBaixaConfianca: string[] = [];
  const naoAvaliados = new Set<string>(); // Set preserva a ordem de inserção
  const decididosBaixaConfianca = new Set<string>();
  const decididosPorEstimativa = new Set<string>();
  const decididosPorLegado = new Set<string>();

  const chave = (campo: CampoArvore) => `${tree.id}:${campo}`;
  const ehBaixa = (campo: CampoArvore) => baixa.has(chave(campo));

  /**
   * Anota a proveniência de um critério decidido pelos `campos` dados (todos com valor). Só é de
   * baixa confiança quando todos os campos que decidiram são; os demais classificam o critério.
   */
  function decidiuPor(criterio: string, campos: CampoArvore[]): void {
    if (campos.length > 0 && campos.every(ehBaixa)) {
      decididosBaixaConfianca.add(criterio);
      return;
    }
    for (const campo of campos.filter((c) => !ehBaixa(c))) {
      if (estimados.has(chave(campo))) decididosPorEstimativa.add(criterio);
      if (legados.has(chave(campo))) decididosPorLegado.add(criterio);
    }
  }

  // Violação: baixa confiança se algum campo que a sustenta for estimativa de baixa confiança.
  function violou(criterio: string, campos: CampoArvore[]): void {
    if (campos.some(ehBaixa)) {
      violadosBaixaConfianca.push(criterio);
      decididosBaixaConfianca.add(criterio);
    } else {
      violados.push(criterio);
    }
  }

  // Campo exigido por uma regra acionada: NULL fica pendente; valor conhecido decide o critério.
  function exigir<K extends CampoArvore>(criterio: string, campo: K, viola: (v: NonNullable<Tree[K]>) => boolean): void {
    const valor = tree[campo];
    if (valor == null) {
      naoAvaliados.add(criterio);
      return;
    }
    if (viola(valor as NonNullable<Tree[K]>)) violou(criterio, [campo]);
    else decidiuPor(criterio, [campo]);
  }

  // ── Grupo 2: Espaço físico ──

  if (answers.q2_2) {
    const available = rangeUpperBound(answers.q2_2);
    exigir(CRITERIO.faixa, 'faixa_serv_min_m_recomendada', (v) => v > available);
  }
  if (answers.q2_3 === 'sim' && answers.q2_1) {
    const effectiveWidth = rangeUpperBound(answers.q2_1) - 1.20;
    exigir(CRITERIO.faixa, 'faixa_serv_min_m_recomendada', (v) => v > effectiveWidth);
  }
  if (answers.q2_4) {
    const available = rangeUpperBound(answers.q2_4);
    exigir(CRITERIO.berco, 'berco_area_min_m2_recomendada', (v) => v > available);
  }
  if (answers.q2_5 && answers.q2_5 !== 'nao') {
    if (answers.q2_5 === 'sim_convencional' && answers.q2_6 === 'lt_4') {
      exigir(CRITERIO.fiacao, 'compat_fiacao', (v) => v === 'N');
    } else if (answers.q2_5 === 'sim_protegida' || answers.q2_6 === 'gt_4') {
      // Elimina só compat 'N' ∧ porte 'Grande', em lógica de três valores
      // (null = desconhecido): um lado conhecido e falso já aprova, qualquer que
      // seja o outro; sem lado falso, cada lado desconhecido vira pendência.
      const compatN = tree.compat_fiacao == null ? null : tree.compat_fiacao === 'N';
      const porteGrande = tree.porte_altura_classe == null ? null : tree.porte_altura_classe === 'Grande';
      if (compatN === true && porteGrande === true) {
        // A eliminação exige os dois lados: se um deles é estimativa de baixa confiança, não elimina.
        violou(CRITERIO.fiacao, ['compat_fiacao', 'porte_altura_classe']);
      } else if (compatN === false || porteGrande === false) {
        // Atendido pelo(s) lado(s) conhecido(s) e falso(s).
        const lados: CampoArvore[] = [];
        if (compatN === false) lados.push('compat_fiacao');
        if (porteGrande === false) lados.push('porte_altura_classe');
        decidiuPor(CRITERIO.fiacao, lados);
      } else {
        if (compatN === null) naoAvaliados.add(CRITERIO.fiacao);
        if (porteGrande === null) naoAvaliados.add(CRITERIO.porte);
      }
    }
  }
  if (answers.q2_7 === 'nenhum' || answers.q2_7 === 'lt_2') {
    exigir(CRITERIO.copa, 'copa_classe', (v) => v === 'Grande');
  }
  if (answers.q2_8a === 'lt_6') {
    exigir(CRITERIO.porte, 'porte_altura_classe', (v) => v === 'Grande');
  }
  if (answers.q2_8b === 'lt_4') {
    exigir(CRITERIO.copa, 'copa_classe', (v) => v === 'Grande');
  }
  // q2_8c: guia rebaixada < 1,5m — elimina qualquer árvore (NBR 9050)
  if (answers.q2_8c === 'lt_1_5') violados.push('Guia rebaixada');
  // q2_8d: boca-de-lobo < 1,5m — elimina árvores com alto potencial de dano à calçada
  if (answers.q2_8d === 'lt_1_5') {
    exigir(CRITERIO.dano, 'potencial_dano_calcada_1a5', (v) => v >= 4);
  }

  // ── Grupo 3: Condições ecológicas (eliminatório conforme planilha) ──

  if (answers.q3_1 === 'sol_pleno') exigir(CRITERIO.solPleno, 'tolerancia_sol_pleno', (v) => v === false);
  if (answers.q3_1 === 'meia_sombra') exigir(CRITERIO.meiaSombra, 'tolerancia_meia_sombra', (v) => v === false);
  if (answers.q3_1 === 'sombra') exigir(CRITERIO.sombra, 'tolerancia_sombra', (v) => v === false);

  if (answers.q3_2 === 'seco') {
    exigir(CRITERIO.seca, 'tolerancia_seca_1a5', (v) => v <= 2);
  }
  if (answers.q3_2 === 'encharcado') {
    exigir(CRITERIO.encharcamento, 'tolerancia_encharcamento_1a5', (v) => v <= 3);
  }
  if (answers.q3_3 === 'ruim') {
    exigir(CRITERIO.compactacao, 'tolerancia_compactacao_solo_1a5', (v) => v <= 3);
  }
  if (answers.q3_4 === 'nao') {
    exigir(CRITERIO.seca, 'tolerancia_seca_1a5', (v) => v <= 2);
  }

  // ── Grupo 4: Preferências (eliminatório conforme planilha) ──

  if (answers.q4_1 === 'sim') {
    exigir(CRITERIO.sujeira, 'potencial_sujeira_1a5', (v) => v >= 3);
  }
  if (answers.q4_2 === 'sim') {
    exigir(CRITERIO.espinhos, 'presenca_espinhos', (v) => v === true);
    exigir(CRITERIO.irritantes, 'presenca_subst_irritantes', (v) => v === true);
  }
  if (answers.q4_3 === 'sim') {
    exigir(CRITERIO.fauna, 'atracao_fauna_1a5', (v) => v >= 4);
  }

  // ── Espaço do local: impede a aprovação, sem eliminar ──

  const semValidacao = (campo: CampoArvore) =>
    classes.indisponivel === true || tree[campo] == null || estimados.has(chave(campo)) || legados.has(chave(campo));
  const porteGrandeEspacoRestrito = tree.porte_altura_classe === 'Grande'
    && espacoRestrito(answers)
    && CAMPOS_ESPACO_PLANTIO.some(semValidacao);
  const larguraIncompativel = avaliarLarguraLivre(answers).situacao === 'incompativel';
  const naCalcadaDeRibeiraoPreto = calcadaDeRibeiraoPreto(answers);
  const porteGrandeRibeiraoPreto = naCalcadaDeRibeiraoPreto && tree.porte_altura_classe === 'Grande';
  // Mesma conta da q2_3, com 1,50 m. Com larguras já incompatíveis, a pendência geral basta.
  const faixaDaEspecieAcimaDoLocal = naCalcadaDeRibeiraoPreto && !larguraIncompativel && !!answers.q2_1
    && tree.faixa_serv_min_m_recomendada != null
    && tree.faixa_serv_min_m_recomendada > rangeUpperBound(answers.q2_1) - LARGURA_LIVRE_RIBEIRAO_PRETO_M;

  const criteriosBaixaConfianca = [...decididosBaixaConfianca];
  // Um critério de baixa confiança não conta também como estimado nem como legado.
  const criteriosEstimados = [...decididosPorEstimativa].filter((c) => !decididosBaixaConfianca.has(c));
  const criteriosLegados = [...decididosPorLegado].filter((c) => !decididosBaixaConfianca.has(c));
  const pendencias = [
    ...[...naoAvaliados].map((criterio) => `${criterio}: ${TEXTO_PENDENCIA[criterio] ?? 'não avaliado'}`),
    ...criteriosBaixaConfianca.map((criterio) => `${criterio}: ${TEXTO_PENDENCIA_BAIXA_CONFIANCA}`),
    ...(porteGrandeEspacoRestrito ? [PENDENCIA_PORTE_GRANDE] : []),
    ...(porteGrandeRibeiraoPreto ? [PENDENCIA_PORTE_GRANDE_RIBEIRAO_PRETO] : []),
    ...(larguraIncompativel
      ? [naCalcadaDeRibeiraoPreto ? PENDENCIA_LARGURA_LIVRE_RIBEIRAO_PRETO : PENDENCIA_LARGURA_LIVRE]
      : []),
    ...(faixaDaEspecieAcimaDoLocal ? [PENDENCIA_FAIXA_ESPECIE_RIBEIRAO_PRETO] : []),
  ];
  const status: EliminatoryStatus = violados.length > 0
    ? 'eliminada'
    : pendencias.length > 0 ? 'requer_avaliacao' : 'aprovada';
  return {
    status,
    pendencias,
    violados,
    violadosBaixaConfianca,
    criteriosBaixaConfianca,
    criteriosEstimados,
    criteriosLegados,
    porteGrandeEspacoRestrito,
    porteGrandeRibeiraoPreto,
  };
}

// ── Folhagem ──

export type ClasseFolhagem = 'perenifolia' | 'decidua' | 'semidecidua' | 'variavel';

/**
 * Lê a folhagem sem alterar o texto do R107. Um texto que cita uma só classe vale essa classe,
 * mesmo com observação ("Semidecídua (referência var. reitzii)"). Texto que cita mais de uma
 * classe ou começa por "Variável" é `variavel`. Texto sem classe reconhecível (ou NULL) → null.
 * Espelha src/lib/folhagem.ts (a Edge Function não importa de src/).
 */
export function classificarFolhagem(texto: string | null | undefined): ClasseFolhagem | null {
  if (texto == null) return null;
  const minusculo = texto.toLowerCase();
  // "semidecídua"/"semicaducifólia" contêm "decídua"/"caducifólia": tirar antes de procurar decídua.
  const semSemi = minusculo.replace(/semidec[ií]dua|semicaducif[oó]lia/g, ' ');
  const classes = new Set<ClasseFolhagem>();
  if (semSemi !== minusculo) classes.add('semidecidua');
  if (/perenif[oó]lia/.test(minusculo)) classes.add('perenifolia');
  if (/dec[ií]dua|caducif[oó]lia/.test(semSemi)) classes.add('decidua');
  if (classes.size === 0) return null;
  if (classes.size > 1 || minusculo.trimStart().startsWith('variável')) return 'variavel';
  return [...classes][0];
}

// ── Classificatory Scoring ──

// MAX_SCORE = 120 (G2+G3) + 10 (Q4.1) + 20 (Q4.2) + 10 (Q5.1) + 10 (Q5.2) + 10 (Q6.1) + 10 (Q6.2) = 190
export const MAX_SCORE = 190;

export type ScoreStatus = 'avaliado' | 'nao_avaliado' | 'estimado';

export interface ScoreCriterion {
  label: string;
  points: number;
  maxPoints: number;
  /** Campo da espécie usado, quando o item depende de um único campo. */
  campo?: string;
  status: ScoreStatus;
}

const SUFIXO_NAO_AVALIADO = ' (não avaliado)';
/** Nota no item "Objetivo(s) de plantio" quando a baixa manutenção usa folhagem variável. */
export const SUFIXO_FOLHAGEM_VARIAVEL = '(folhagem variável: avaliada pela sujeira)';

/**
 * Estados da proveniência R107 (aba Proveniencia_9576) que marcam um valor como estimado:
 * estimativa/cenário e as notas condicionais R107 derivadas de evidência publicada.
 */
export const ESTADOS_ESTIMADOS = [
  'estimativa_ou_cenario',
  'estimativa_contextual_com_evidencia_publicada_R107',
] as const;

/**
 * Filtro PostgREST (`.or(...)`) das linhas de `tree_value_provenance` com valor estimado:
 * pelo `estado` (carga R107) ou, só nas linhas sem `estado` (anteriores ao R107), pela `origem`
 * `estimated*`. Com `estado` preenchido a `origem` não decide, para que legado e cálculo nunca
 * entrem como estimativa.
 */
export const FILTRO_PROVENIENCIA_ESTIMADA =
  `estado.in.(${ESTADOS_ESTIMADOS.join(',')}),and(estado.is.null,origem.like.estimated*)`;

/** Mesma regra do filtro, para uma linha já lida (scripts de auditoria e testes). */
export function ehValorEstimado(linha: { estado?: string | null; origem?: string | null }): boolean {
  if (linha.estado) return (ESTADOS_ESTIMADOS as readonly string[]).includes(linha.estado);
  return (linha.origem ?? '').startsWith('estimated');
}

/** Estado R107 do valor legado, sem validação específica. */
export const ESTADO_LEGADO = 'legado_sem_validacao_especifica';

/**
 * Confiança que o R107 classifica como baixa: "baixa" e "muito_baixa" (com qualquer sufixo).
 * "moderada_baixa" fica de fora: é moderada, não baixa.
 */
export const CONFIANCA_BAIXA = /^(baixa|muito_baixa)/;

/**
 * Filtro PostgREST (`.or(...)`) das linhas de `tree_value_provenance` que o recomendador
 * classifica: estimativas, legados e, nas linhas sem `estado`, a origem `estimated*`.
 */
export const FILTRO_PROVENIENCIA_CLASSES =
  `estado.in.(${[...ESTADOS_ESTIMADOS, ESTADO_LEGADO].join(',')}),and(estado.is.null,origem.like.estimated*)`;

export interface LinhaProveniencia {
  estado?: string | null;
  confianca?: string | null;
  origem?: string | null;
}

/** Classes de uma linha de proveniência: estimada, estimada de baixa confiança, legada. */
export function classificarLinhaProveniencia(linha: LinhaProveniencia): {
  estimado: boolean;
  baixaConfianca: boolean;
  legado: boolean;
} {
  const estimado = ehValorEstimado(linha);
  return {
    estimado,
    baixaConfianca: estimado && CONFIANCA_BAIXA.test((linha.confianca ?? '').trim().toLowerCase()),
    legado: linha.estado === ESTADO_LEGADO,
  };
}

/** Monta as classes do recomendador a partir das linhas lidas (`tree_id`, `campo` e classes). */
export function montarClassesProveniencia(
  linhas: Iterable<LinhaProveniencia & { tree_id: number | string; campo: string }>,
): Required<Omit<ClassesProveniencia, 'indisponivel'>> {
  const classes = { estimados: new Set<string>(), baixaConfianca: new Set<string>(), legados: new Set<string>() };
  for (const linha of linhas) {
    const chave = `${linha.tree_id}:${linha.campo}`;
    const c = classificarLinhaProveniencia(linha);
    if (c.estimado) classes.estimados.add(chave);
    if (c.baixaConfianca) classes.baixaConfianca.add(chave);
    if (c.legado) classes.legados.add(chave);
  }
  return classes;
}

/**
 * Pontua a espécie com as mesmas fórmulas e máximos de antes, mas um campo NULL
 * vale 0 ponto e marca o item como `nao_avaliado` (rótulo + " (não avaliado)").
 * `estimados` traz chaves `"<tree_id>:<campo>"` de valores estimados; um item que
 * usa um desses valores fica `estimado`. Itens que dependem só da resposta ficam
 * `avaliado`, sem `campo`.
 */
export function calculateScore(
  tree: Tree,
  answers: Answers,
  estimados: Set<string>,
): { score: number; breakdown: ScoreCriterion[] } {
  let raw = 0;
  const breakdown: ScoreCriterion[] = [];

  const ehEstimado = (campo: CampoArvore) => estimados.has(`${tree.id}:${campo}`);
  // Status de item com vários campos: estimado se algum campo usado e não-NULL for estimado.
  const statusDe = (camposUsados: CampoArvore[]): ScoreStatus =>
    camposUsados.some(ehEstimado) ? 'estimado' : 'avaliado';

  function add(criterion: ScoreCriterion): void {
    raw += criterion.points;
    breakdown.push(criterion);
  }

  // Item que depende só da resposta do usuário.
  function fixo(label: string, points: number, maxPoints: number): void {
    add({ label, points, maxPoints, status: 'avaliado' });
  }

  // Item que lê um único campo da espécie.
  function porCampo<K extends CampoArvore>(
    label: string,
    maxPoints: number,
    campo: K,
    pontos: (valor: NonNullable<Tree[K]>) => number,
  ): void {
    const valor = tree[campo];
    if (valor == null) {
      add({ label: label + SUFIXO_NAO_AVALIADO, points: 0, maxPoints, campo, status: 'nao_avaliado' });
      return;
    }
    add({ label, points: pontos(valor), maxPoints, campo, status: ehEstimado(campo) ? 'estimado' : 'avaliado' });
  }

  // ── Grupo 3: Ecológico ──

  // Q3.1 — Insolação (max 20)
  if (answers.q3_1) {
    if (answers.q3_1 === 'sol_pleno') {
      porCampo('Insolação (sol pleno)', 20, 'tolerancia_sol_pleno', (v) => (v ? 20 : 0));
    } else if (answers.q3_1 === 'meia_sombra') {
      porCampo('Insolação (meia sombra)', 20, 'tolerancia_meia_sombra', (v) => (v ? 20 : 0));
    } else if (answers.q3_1 === 'sombra') {
      porCampo('Insolação (sombra)', 20, 'tolerancia_sombra', (v) => (v ? 20 : 0));
    } else {
      fixo('', 0, 20);
    }
  }

  // Q3.2 — Umidade do solo (max 20)
  if (answers.q3_2) {
    if (answers.q3_2 === 'seco') {
      porCampo('Tolerância à seca', 20, 'tolerancia_seca_1a5', (v) => v * 4);
    } else if (answers.q3_2 === 'umido') {
      fixo('Umidade do solo', 15, 20);
    } else if (answers.q3_2 === 'encharcado') {
      porCampo('Tolerância a encharcamento', 20, 'tolerancia_encharcamento_1a5', (v) => v * 4);
    } else {
      fixo('', 0, 20);
    }
  }

  // Q3.3 — Qualidade do solo (max 20)
  if (answers.q3_3) {
    if (answers.q3_3 === 'ruim') {
      porCampo('Solo compactado/aterro', 20, 'tolerancia_compactacao_solo_1a5', (v) => v * 4);
    } else {
      fixo('Qualidade do solo', 20, 20);
    }
  }

  // Q3.4 — Irrigação (max 10)
  if (answers.q3_4) {
    if (answers.q3_4 === 'nao') {
      porCampo('Sem irrigação disponível', 10, 'tolerancia_seca_1a5', (v) => v * 2);
    } else {
      fixo('Irrigação disponível', 10, 10);
    }
  }

  // ── Grupo 4: Preferências ──

  // Q4.1 — Sujeira (max 15)
  if (answers.q4_1) {
    if (answers.q4_1 === 'sim') {
      porCampo('Potencial de sujeira', 15, 'potencial_sujeira_1a5', (v) => (6 - v) * 3);
    } else {
      fixo('Queda de folhas/frutos', 15, 15);
    }
  }

  // Q4.2 — Espinhos/irritantes (max 15): só `false` explícito conta como ausência.
  if (answers.q4_2) {
    if (answers.q4_2 === 'sim') {
      const campos: CampoArvore[] = ['presenca_espinhos', 'presenca_subst_irritantes'];
      const conhecidos = campos.filter((c) => tree[c] != null);
      if (conhecidos.length === 0) {
        add({ label: 'Espinhos/irritantes' + SUFIXO_NAO_AVALIADO, points: 0, maxPoints: 15, status: 'nao_avaliado' });
      } else {
        const ausencias = campos.filter((c) => tree[c] === false).length;
        const status = statusDe(conhecidos);
        if (ausencias === 2) {
          add({ label: 'Sem espinhos/irritantes', points: 15, maxPoints: 15, status });
        } else if (ausencias === 1) {
          add({ label: 'Espinhos/irritantes (parcial)', points: 7, maxPoints: 15, status });
        } else {
          add({ label: 'Presença de espinhos/irritantes', points: 0, maxPoints: 15, status });
        }
      }
    } else {
      fixo('Espinhos/irritantes', 15, 15);
    }
  }

  // Q4.3 — Atração de insetos (max 10)
  if (answers.q4_3) {
    if (answers.q4_3 === 'sim') {
      porCampo('Atração de insetos/abelhas', 10, 'atracao_fauna_1a5', (v) => (6 - v) * 2);
    } else {
      fixo('Atração de fauna', 10, 10);
    }
  }

  // Q4.4 — Poda (max 10)
  if (answers.q4_4) {
    if (answers.q4_4 === 'nao') {
      porCampo('Tolerância a poda mínima', 10, 'tolerancia_poda_1a5', (v) => v * 2);
    } else {
      fixo('Manutenção profissional', 10, 10);
    }
  }

  // ── Grupo 1: Contexto ──

  // Q1.1 — Tipo de local (max 10)
  if (answers.q1_1) {
    if (answers.q1_1 === 'calcada') {
      porCampo('Adequação à calçada', 10, 'potencial_dano_calcada_1a5', (v) => (6 - v) * 2);
    } else if (answers.q1_1 === 'canteiro_central') {
      porCampo('Tolerância à poluição (canteiro)', 10, 'tolerancia_poluicao_atmosferica_1a5', (v) => v * 2);
    } else if (answers.q1_1 === 'praca_parque') {
      porCampo('Contribuição ecológica (praça)', 10, 'atracao_fauna_1a5', (v) => v * 2);
    } else if (answers.q1_1 === 'rotatorio') {
      porCampo('Tolerância a ventos (rotatória)', 10, 'tolerancia_ventos_fortes_1a5', (v) => v * 2);
    } else {
      fixo('', 0, 10);
    }
  }

  // Q1.2 — Objetivo(s) principal(is) (max 20, multi-select)
  // Cota cujo campo é NULL soma 0. O item fica `nao_avaliado` se todas as cotas que
  // dependem de campo estiverem sem dado; `estimado` se alguma usar valor estimado.
  if (answers.q1_2) {
    const objectives = answers.q1_2.split(',').filter(Boolean);
    const quota = 20 / objectives.length;
    let totalPts = 0;
    let cotasComCampo = 0;
    let cotasNulas = 0;
    let folhagemVariavel = false;
    const usados: CampoArvore[] = [];

    const cotaPorNota = (campo: CampoArvore, valor: number | null, fracao: (v: number) => number) => {
      cotasComCampo += 1;
      if (valor == null) {
        cotasNulas += 1;
        return;
      }
      usados.push(campo);
      totalPts += fracao(valor) * quota;
    };

    for (const obj of objectives) {
      if (obj === 'sombra') {
        cotaPorNota('potencial_sombra_1a5', tree.potencial_sombra_1a5, (v) => v / 5);
      } else if (obj === 'embelezamento') {
        // Proxy: atracao_fauna (espécies com boa floração tendem a atrair fauna)
        cotaPorNota('atracao_fauna_1a5', tree.atracao_fauna_1a5, (v) => v / 5);
      } else if (obj === 'fauna') {
        cotaPorNota('atracao_fauna_1a5', tree.atracao_fauna_1a5, (v) => v / 5);
      } else if (obj === 'baixa_manutencao') {
        // Perenifólia vale a cota inteira; decídua/semidecídua usa a sujeira.
        // Folhagem variável (ex.: "Variável: perenifólia a semidecídua") não é lida nem como
        // perenifólia nem como decídua: a cota usa só a sujeira, que mede a queda de folhas e frutos.
        // Sem a fenologia (NULL ou texto sem classe) a cota é NULL — não se infere pela sujeira.
        const folhagem = classificarFolhagem(tree.decidua_perenifolia);
        if (folhagem == null) {
          cotasComCampo += 1;
          cotasNulas += 1;
        } else if (folhagem === 'perenifolia') {
          cotasComCampo += 1;
          usados.push('decidua_perenifolia');
          totalPts += quota;
        } else if (folhagem === 'variavel') {
          folhagemVariavel = true;
          cotaPorNota('potencial_sujeira_1a5', tree.potencial_sujeira_1a5, (v) => (6 - v) / 5);
        } else {
          usados.push('decidua_perenifolia');
          cotaPorNota('potencial_sujeira_1a5', tree.potencial_sujeira_1a5, (v) => (6 - v) / 5);
        }
      } else if (obj === 'qualidade_ar') {
        cotaPorNota('contribuicao_biodiversidade_1a5', tree.contribuicao_biodiversidade_1a5, (v) => v / 5);
      } else if (obj === 'nativas') {
        cotasComCampo += 1;
        usados.push('origem');
        totalPts += tree.origem === 'Nativa BR' ? quota : 0;
      }
    }

    const label = 'Objetivo(s) de plantio';
    if (cotasComCampo > 0 && cotasNulas === cotasComCampo) {
      add({ label: label + SUFIXO_NAO_AVALIADO, points: 0, maxPoints: 20, status: 'nao_avaliado' });
    } else {
      add({
        label: folhagemVariavel ? `${label} ${SUFIXO_FOLHAGEM_VARIAVEL}` : label,
        points: Math.round(totalPts),
        maxPoints: 20,
        status: statusDe(usados),
      });
    }
  }

  // ── Grupo 5 ──

  // Q5.1 — Preferência por nativas (max 10)
  if (answers.q5_1) {
    if (answers.q5_1 === 'sim') {
      porCampo('Espécie nativa', 10, 'origem', (v) => (v === 'Nativa BR' ? 10 : 0));
    } else {
      fixo('Origem da espécie', 10, 10);
    }
  }

  // Q5.2 — Preferência por fauna (max 10)
  if (answers.q5_2) {
    if (answers.q5_2 === 'sim') {
      porCampo('Atração de fauna (preferência)', 10, 'atracao_fauna_1a5', (v) => v * 2);
    } else {
      fixo('Atração de fauna', 10, 10);
    }
  }

  // Q3.5 — Ventos fortes (max 10)
  if (answers.q3_5) {
    if (answers.q3_5 === 'sim') {
      porCampo('Tolerância a ventos fortes', 10, 'tolerancia_ventos_fortes_1a5', (v) => v * 2);
    } else {
      fixo('Exposição ao vento', 10, 10);
    }
  }

  // Q3.6 — Ilha de calor (max 10)
  if (answers.q3_6) {
    if (answers.q3_6 === 'sim') {
      porCampo('Potencial de sombra (ilha de calor)', 10, 'potencial_sombra_1a5', (v) => v * 2);
    } else {
      fixo('Potencial de sombra', 10, 10);
    }
  }

  return { score: Math.round((raw / MAX_SCORE) * 100), breakdown };
}

// ── Criteria Summary ──

export function buildCriteriaSummary(answers: Answers): { eliminatory: string[]; classificatory: string[] } {
  const eliminatory: string[] = [];
  const classificatory: string[] = [];

  const widthLabels: Record<string, string> = {
    lt_1: '< 1m', '1_2': '1–2m', '2_3': '2–3m', '3_4': '3–4m', gt_4: '> 4m',
  };

  if (answers.q2_2) eliminatory.push(`Faixa de serviço: ${widthLabels[answers.q2_2] ?? answers.q2_2}`);
  if (answers.q2_3 === 'sim') eliminatory.push('Faixa acessível de 1,20m obrigatória');
  if (answers.q2_4) {
    const bLabels: Record<string, string> = { lt_1: '< 1m²', '1_2': '1–2m²', gt_2: '> 2m²' };
    eliminatory.push(`Berço disponível: ${bLabels[answers.q2_4] ?? answers.q2_4}`);
  }
  if (answers.q2_5 === 'sim_convencional') eliminatory.push('Fiação convencional');
  if (answers.q2_5 === 'sim_protegida') eliminatory.push('Fiação isolada/protegida');
  if (answers.q2_6 === 'lt_4') eliminatory.push('Fiação a < 4m');
  if (answers.q2_7 === 'nenhum') eliminatory.push('Sem recuo da edificação');
  if (answers.q2_7 === 'lt_2') eliminatory.push('Recuo < 2m');
  if (answers.q2_8a === 'lt_6') eliminatory.push('Esquina a < 6m');
  if (answers.q2_8b === 'lt_4') eliminatory.push('Poste a < 4m');
  if (answers.q2_8c === 'lt_1_5') eliminatory.push('Guia rebaixada a < 1,5m');
  if (answers.q2_8d === 'lt_1_5') eliminatory.push('Boca-de-lobo a < 1,5m');
  if (answers.q3_1 === 'sol_pleno') eliminatory.push('Insolação: sol pleno (tolerância obrigatória)');
  if (answers.q3_1 === 'meia_sombra') eliminatory.push('Insolação: meia sombra (tolerância obrigatória)');
  if (answers.q3_1 === 'sombra') eliminatory.push('Insolação: sombra (tolerância obrigatória)');
  if (answers.q3_2 === 'seco') eliminatory.push('Solo seco (tolerância_seca ≥ 3 exigida)');
  if (answers.q3_2 === 'encharcado') eliminatory.push('Solo encharcado (tolerância_encharcamento ≥ 4 exigida)');
  if (answers.q3_3 === 'ruim') eliminatory.push('Solo compactado (tolerância_compactação ≥ 4 exigida)');
  if (answers.q3_4 === 'nao') eliminatory.push('Sem irrigação no 1º ano (tolerância_seca ≥ 3 exigida)');
  if (answers.q4_1 === 'sim') eliminatory.push('Queda de resíduos: elimina potencial_sujeira ≥ 3');
  if (answers.q4_2 === 'sim') eliminatory.push('Espinhos/irritantes: elimina espécies com presença');
  if (answers.q4_3 === 'sim') eliminatory.push('Atração de insetos: elimina atracao_fauna ≥ 4');

  const localLabels: Record<string, string> = {
    calcada: 'Calçada', canteiro_central: 'Canteiro central', praca_parque: 'Praça/parque', rotatorio: 'Rotatória',
  };
  const objLabels: Record<string, string> = {
    sombra: 'Sombra', embelezamento: 'Embelezamento', fauna: 'Atração de fauna',
    baixa_manutencao: 'Baixa manutenção', qualidade_ar: 'Qualidade do ar', nativas: 'Espécies nativas',
  };
  const insolLabels: Record<string, string> = {
    sol_pleno: 'Sol pleno (> 6h)', meia_sombra: 'Meia sombra (3–6h)', sombra: 'Sombra (< 3h)',
  };
  const umidLabels: Record<string, string> = {
    seco: 'Solo seco', umido: 'Solo úmido', encharcado: 'Solo encharcado',
  };

  if (answers.q3_1) classificatory.push(`Insolação: ${insolLabels[answers.q3_1] ?? answers.q3_1}`);
  if (answers.q3_2) classificatory.push(`Umidade: ${umidLabels[answers.q3_2] ?? answers.q3_2}`);
  if (answers.q3_3 === 'ruim') classificatory.push('Solo compactado/aterro');
  if (answers.q3_4 === 'nao') classificatory.push('Sem irrigação no 1º ano');
  if (answers.q4_1 === 'sim') classificatory.push('Queda de resíduos é problema');
  if (answers.q4_2 === 'sim') classificatory.push('Espinhos/irritantes são problema');
  if (answers.q4_3 === 'sim') classificatory.push('Evitar atração de insetos');
  if (answers.q4_4 === 'nao') classificatory.push('Sem poda profissional');
  if (answers.q1_1) classificatory.push(`Local: ${localLabels[answers.q1_1] ?? answers.q1_1}`);
  if (answers.q1_2) {
    const objs = answers.q1_2.split(',').filter(Boolean).map((o) => objLabels[o] ?? o).join(', ');
    classificatory.push(`Objetivo(s): ${objs}`);
  }
  if (answers.q5_1 === 'sim') classificatory.push('Preferência por nativas');
  if (answers.q5_2 === 'sim') classificatory.push('Preferência por espécies atrativas à fauna');
  if (answers.q3_5 === 'sim') classificatory.push('Local exposto a ventos fortes');
  if (answers.q3_6 === 'sim') classificatory.push('Necessidade de sombra (ilha de calor)');

  return { eliminatory, classificatory };
}
