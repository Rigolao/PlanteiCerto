import type { EstadoValor, OrigemValor, ProvenanceRecord } from '../types/provenance';

/** Rótulo padrão para lacunas de atributo de espécie. Alterar só aqui se o orientador pedir outro texto. */
export const ROTULO_SEM_DADO = 'Não avaliado';

/**
 * Política do R107 para lacunas residuais (README R107, itens 1 e 2):
 * compatibilidade de plantio (compactação, seca, encharcamento, luz) e segurança (espinhos,
 * substâncias irritantes) ganham textos próprios; NULL não vira "tolera" nem "seguro".
 */
export const ROTULO_EVIDENCIA_INSUFICIENTE = 'Evidência insuficiente — confirmar adequação do local';
export const ROTULO_SEM_INFORMACAO_CONFIRMADA = 'Sem informação confirmada';

const CAMPOS_COMPATIBILIDADE = new Set<string>([
  'tolerancia_seca_1a5',
  'tolerancia_encharcamento_1a5',
  'tolerancia_compactacao_solo_1a5',
  'tolerancia_sol_pleno',
  'tolerancia_meia_sombra',
  'tolerancia_sombra',
]);
const CAMPOS_SEGURANCA = new Set<string>(['presenca_espinhos', 'presenca_subst_irritantes']);

/** Texto exibido quando o campo é NULL. */
export function rotuloSemDado(campo?: string): string {
  if (campo && CAMPOS_COMPATIBILIDADE.has(campo)) return ROTULO_EVIDENCIA_INSUFICIENTE;
  if (campo && CAMPOS_SEGURANCA.has(campo)) return ROTULO_SEM_INFORMACAO_CONFIRMADA;
  return ROTULO_SEM_DADO;
}

/** true para qualquer um dos textos de lacuna (para estilo apagado e contagem de "não avaliados"). */
export function ehRotuloSemDado(texto: string): boolean {
  return texto === ROTULO_SEM_DADO || texto === ROTULO_EVIDENCIA_INSUFICIENTE || texto === ROTULO_SEM_INFORMACAO_CONFIRMADA;
}

/** Valor de literatura publicada cuja fonte específica ainda não foi vinculada no inventário (R107). */
export const ROTULO_PUBLICADO_VINCULO_PENDENTE = 'Publicado — vínculo documental pendente';
export const EXPLICACAO_VINCULO_PENDENTE =
  'O número vem de literatura publicada, mas a referência exata deste valor ainda não foi ligada ao registro. ' +
  'O valor foi mantido; até a fonte ser documentada, use-o com a mesma cautela de uma estimativa.';

const ROTULOS_ESTADO: Record<EstadoValor, string> = {
  publicado: 'Publicado',
  publicado_vinculo_documental_pendente: ROTULO_PUBLICADO_VINCULO_PENDENTE,
  calculado_com_modelo_publicado: 'Calculado com modelo publicado',
  estimativa_ou_cenario: 'Estimativa ou cenário',
  estimativa_contextual_com_evidencia_publicada_R107: 'Estimativa contextual a partir de evidência publicada',
  legado_sem_validacao_especifica: 'Legado sem validação específica',
  cadastro_administrativo_ou_midia: 'Cadastro administrativo ou mídia',
  sem_dado_admissivel: ROTULO_SEM_DADO,
};

const ROTULOS_ORIGEM: Record<OrigemValor, string> = {
  published_table: 'Publicado (tabela)',
  published_equation: 'Calculado por equação publicada',
  published_description: 'Descrição botânica publicada',
  estimated: 'Estimado',
  estimated_rubric: 'Estimado (rubrica)',
  estimated_taxon_proxy: 'Estimado por táxon próximo',
  retido_da_fase_anterior: 'Fase anterior da homologação',
  consolidado_de_registro_inativo: 'Copiado de registro consolidado',
  sem_dado_admissivel: ROTULO_SEM_DADO,
};

/** Rótulo de uma origem da carga de 17/10; texto desconhecido (classe R107) volta como está. */
export function origemLabel(origem: string): string {
  return ROTULOS_ORIGEM[origem as OrigemValor] ?? origem;
}

export type OrigemClasse =
  | 'publicado'
  | 'publicado_pendente'
  | 'calculado'
  | 'estimado'
  | 'legado'
  | 'cadastro'
  | 'outro'
  | 'nao_avaliado';

/** Classe de uma origem da carga de 17/10 (linhas sem `estado`). */
export function origemClasse(origem: string): OrigemClasse {
  switch (origem) {
    case 'published_table':
    case 'published_description':
      return 'publicado';
    case 'published_equation':
      return 'calculado';
    case 'estimated':
    case 'estimated_rubric':
    case 'estimated_taxon_proxy':
      return 'estimado';
    case 'sem_dado_admissivel':
      return 'nao_avaliado';
    default:
      return 'outro';
  }
}

const CLASSE_POR_ESTADO: Record<EstadoValor, OrigemClasse> = {
  publicado: 'publicado',
  // Não é "Publicado" simples: a fonte específica ainda não está vinculada (pedido do orientador, 28/11).
  publicado_vinculo_documental_pendente: 'publicado_pendente',
  calculado_com_modelo_publicado: 'calculado',
  estimativa_ou_cenario: 'estimado',
  estimativa_contextual_com_evidencia_publicada_R107: 'estimado',
  legado_sem_validacao_especifica: 'legado',
  cadastro_administrativo_ou_midia: 'cadastro',
  sem_dado_admissivel: 'nao_avaliado',
};

type RegistroOrigem = Pick<ProvenanceRecord, 'origem'> & Partial<Pick<ProvenanceRecord, 'estado' | 'classe'>>;

/** Classe do selo: pelo `estado` (R107) ou, nas linhas antigas, pela `origem`. */
export function classeDoRegistro(registro: RegistroOrigem): OrigemClasse {
  if (registro.estado) return CLASSE_POR_ESTADO[registro.estado] ?? 'outro';
  return origemClasse(registro.origem);
}

/**
 * Valor com base publicada ou calculada, que pode ser apresentado como referência técnica. Legado,
 * estimativa, vínculo documental pendente ou origem desconhecida não contam.
 */
export function temValidacao(registro: RegistroOrigem | null | undefined): boolean {
  if (!registro) return false;
  const classe = classeDoRegistro(registro);
  return classe === 'publicado' || classe === 'calculado';
}

/** Rótulo completo da origem do valor (linha "Origem" de "Ver detalhes"). */
export function rotuloDoRegistro(registro: RegistroOrigem): string {
  if (registro.estado) return ROTULOS_ESTADO[registro.estado] ?? registro.estado;
  return origemLabel(registro.origem);
}

/** Nota ordinal atribuída por rubrica (sem evidência específica): selo com o nome completo. */
export function ehRubrica(registro: RegistroOrigem): boolean {
  return registro.origem === 'estimated_rubric' || registro.classe === 'estimated_rubric';
}

/** Valor publicado como ponto (inclui equação publicada nas linhas antigas); vínculo pendente não conta. */
function ehPublicado(registro: RegistroOrigem): boolean {
  if (registro.estado) return CLASSE_POR_ESTADO[registro.estado] === 'publicado';
  return registro.origem.startsWith('published_');
}

/** Formata número em pt-BR com no máximo `casas` decimais, sem zeros à toa. */
function num(valor: number, casas = 2): string {
  return valor.toLocaleString('pt-BR', { maximumFractionDigits: casas });
}

export interface ProjecaoFormatada {
  valor: string;
  faixa?: string;
  faixaTipo?: 'operacional' | 'ponto_publicado';
}

/**
 * Formata um valor de projeção (DAP/altura). A faixa nunca é intervalo de confiança:
 * - NULL → rótulo de lacuna;
 * - publicado com mín = máx → ponto publicado, sem faixa;
 * - mín ≠ máx → faixa operacional (qualquer origem);
 * - só um limite → "mín." / "máx." operacional;
 * - sem proveniência e mín = máx = valor → só o valor.
 */
export function formatProjection(
  value: number | null | undefined,
  min: number | null | undefined,
  max: number | null | undefined,
  unit: string,
  prov?: ProvenanceRecord,
): ProjecaoFormatada {
  if (value == null) return { valor: ROTULO_SEM_DADO };

  const valor = `${num(value)} ${unit}`;

  if (min != null && max != null) {
    if (min === max) {
      if (prov && ehPublicado(prov)) return { valor, faixaTipo: 'ponto_publicado' };
      if (min === value) return { valor };
    }
    return { valor, faixa: `${num(min)}–${num(max)} ${unit}`, faixaTipo: 'operacional' };
  }

  if (min != null) return { valor, faixa: `mín. ${num(min)} ${unit}`, faixaTipo: 'operacional' };
  if (max != null) return { valor, faixa: `máx. ${num(max)} ${unit}`, faixaTipo: 'operacional' };
  return { valor };
}

export interface SegmentoLink {
  tipo: 'texto' | 'link';
  valor: string;
}

const TRECHO_HTTP = /https?:\/\/[^\s<>"']+/gi;
const PONTUACAO_FINAL = '.,;:!?';
const FECHAMENTO_ABERTURA: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

function contar(texto: string, caractere: string): number {
  return texto.split(caractere).length - 1;
}

/** Tira do fim da URL a pontuação da frase e os fechamentos sem abertura ("(https://x.com)" → "https://x.com"). */
function aparar(trecho: string): string {
  let url = trecho;
  while (url.length > 0) {
    const ultimo = url[url.length - 1];
    const abertura = FECHAMENTO_ABERTURA[ultimo];
    if (PONTUACAO_FINAL.includes(ultimo) || (abertura && contar(url, ultimo) > contar(url, abertura))) {
      url = url.slice(0, -1);
    } else {
      break;
    }
  }
  return url;
}

function ehHttp(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return (protocol === 'http:' || protocol === 'https:') && hostname !== '';
  } catch {
    return false;
  }
}

/**
 * Separa um texto (ex.: a fonte de um registro de proveniência) em trechos de texto e links.
 * Só URLs http(s) viram `link`; qualquer outro esquema (javascript:, data:, ftp:, mailto:...) e
 * qualquer trecho que não valide como URL http(s) continua texto.
 */
export function segmentarLinks(texto: string): SegmentoLink[] {
  const segmentos: SegmentoLink[] = [];
  const acrescentarTexto = (valor: string) => {
    if (valor === '') return;
    const ultimo = segmentos[segmentos.length - 1];
    if (ultimo?.tipo === 'texto') ultimo.valor += valor;
    else segmentos.push({ tipo: 'texto', valor });
  };

  let cursor = 0;
  for (const encontrado of texto.matchAll(TRECHO_HTTP)) {
    const inicio = encontrado.index;
    const url = aparar(encontrado[0]);
    acrescentarTexto(texto.slice(cursor, inicio));
    if (ehHttp(url)) {
      segmentos.push({ tipo: 'link', valor: url });
      acrescentarTexto(encontrado[0].slice(url.length));
    } else {
      acrescentarTexto(encontrado[0]);
    }
    cursor = inicio + encontrado[0].length;
  }
  acrescentarTexto(texto.slice(cursor));
  return segmentos;
}
