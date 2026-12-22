import type { CenarioBvocOfp, CenarioPM, FatoresBvoc, IdadeCenario, ServicosArvore } from '../types/servicos';

export const IDADES_CENARIO: IdadeCenario[] = [10, 20, 30];

/** Texto de valor de serviço ausente: modelo sem quantificação, nunca zero. */
export const ROTULO_NAO_QUANTIFICADO = 'Não quantificado';

/**
 * Número em pt-BR para valores de cenário: inteiro a partir de 100, três algarismos
 * significativos abaixo disso (121; 11,6; 1,91; 0,00256). NULL → null.
 */
export function formatarServico(valor: number | null | undefined): string | null {
  if (valor == null || !Number.isFinite(valor)) return null;
  if (Math.abs(valor) >= 100) return valor.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  return valor.toLocaleString('pt-BR', { maximumSignificantDigits: 3 });
}

/** Valor com unidade, ou "Não quantificado". */
export function valorComUnidade(valor: number | null | undefined, unidade: string): string {
  const texto = formatarServico(valor);
  return texto == null ? ROTULO_NAO_QUANTIFICADO : `${texto} ${unidade}`;
}

/** Faixa "mín–máx unidade"; `fator` converte a unidade de origem (ex.: kg → g = 1000). */
export function faixa(min: number | null | undefined, max: number | null | undefined, unidade: string, fator = 1): string | null {
  const a = formatarServico(min == null ? null : min * fator);
  const b = formatarServico(max == null ? null : max * fator);
  if (a == null || b == null) return null;
  return `${a}–${b} ${unidade}`;
}

export function cenarioPM(servicos: ServicosArvore | null, idade: IdadeCenario): CenarioPM | null {
  return servicos?.pm.find(c => c.idade_anos === idade) ?? null;
}

export function cenarioBvoc(servicos: ServicosArvore | null, idade: IdadeCenario): CenarioBvocOfp | null {
  return servicos?.bvoc.find(c => c.idade_anos === idade) ?? null;
}

/** Só monoterpenos quantificados (isopreno indisponível): mostra MT e o OFP parcial, nunca soma. */
export function bvocParcial(c: CenarioBvocOfp | null): boolean {
  return c != null && c.iso_mt_ref_mg_arvore_h == null && c.mt_ref_mg_arvore_h != null;
}

const METODO_COM_DADO_DA_ESPECIE = /species|esp[eé]cie/i;

/**
 * De onde vem o valor de BVOC. Quase todas as espécies usam fatores de gênero, família ou modelo genérico
 * (estimativa indireta); poucas têm dado publicado da própria espécie em pelo menos um dos compostos.
 */
export function baseDoValorBvoc(fatores: FatoresBvoc | null): { titulo: string; explicacao: string } | null {
  if (!fatores) return null;
  const comDadoDaEspecie = [fatores.metodo_iso, fatores.metodo_mt].some(m => m != null && METODO_COM_DADO_DA_ESPECIE.test(m));
  return comDadoDaEspecie
    ? {
      titulo: 'Valor estimado com dado publicado da espécie.',
      explicacao: 'O dado cobre pelo menos um dos compostos e foi transferido para este cenário; não é medição desta árvore.',
    }
    : {
      titulo: 'Valor estimado por modelo indireto.',
      explicacao: 'Usa fatores de gênero, de família ou de modelo genérico; não é medição da espécie.',
    };
}

export function temServicos(servicos: ServicosArvore | null): boolean {
  return servicos != null && (servicos.pm.length > 0 || servicos.bvoc.length > 0);
}

export interface LinhaComparacao {
  rotulo: string;
  unidade: string;
  valores: (string | null)[];
}

/** Linhas da tabela 10/20/30 anos. Valores null viram "Não quantificado" na tela. */
export function linhasComparacao(servicos: ServicosArvore | null): LinhaComparacao[] {
  const pm = (idade: IdadeCenario) => cenarioPM(servicos, idade);
  const bv = (idade: IdadeCenario) => cenarioBvoc(servicos, idade);
  const linha = (rotulo: string, unidade: string, f: (idade: IdadeCenario) => number | null | undefined): LinhaComparacao => ({
    rotulo,
    unidade,
    valores: IDADES_CENARIO.map(idade => formatarServico(f(idade))),
  });
  const linhas = [
    linha('PM10 — remoção', 'g/árvore/ano', i => pm(i)?.pm10_exibicao_g_arvore_ano),
    linha('PM2,5 líquido', 'g/árvore/ano', i => pm(i)?.pm25_liquido_exibicao_g_arvore_ano),
    linha('Isopreno', 'mg/árvore/h', i => bv(i)?.iso_ref_mg_arvore_h),
    linha('Monoterpenos', 'mg/árvore/h', i => bv(i)?.mt_ref_mg_arvore_h),
    linha('Isopreno + monoterpenos', 'mg/árvore/h', i => bv(i)?.iso_mt_ref_mg_arvore_h),
    linha('OFP (isopreno + monoterpenos)', 'g O₃-eq/árvore/h', i => bv(i)?.ofp_iso_mt_ref_go3eq_arvore_h),
  ];
  const parcial = linha('OFP parcial (só monoterpenos)', 'g O₃-eq/árvore/h', i => bv(i)?.ofp_mt_parcial_ref_go3eq_arvore_h);
  if (parcial.valores.some(v => v != null)) linhas.push(parcial);
  return linhas;
}
