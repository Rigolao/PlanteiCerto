import type { CarbonoArvore, CenarioCarbono, IdadeCenario } from '../types/servicos';
import { IDADES_CENARIO, formatarServico } from './servicos';

/** Aviso que acompanha os números: estoque acumulado, não fluxo anual. */
export const NOTA_ESTOQUE =
  'Estoque acumulado na biomassa aérea até cada idade. Não é sequestro anual: não divida pela idade nem some as idades.';

const CONFIANCA: Record<string, string> = {
  baixa_transferencia_urbana: 'baixa (modelo florestal transferido à árvore urbana)',
  muito_baixa_proxy_densidade: 'muito baixa (densidade da madeira aproximada)',
};

const METODO_DENSIDADE: Record<string, string> = {
  species_mean_observed: 'média observada da espécie',
  synonym_species_mean_observed: 'média observada da espécie (sinônimo)',
  estimated_genus_mean: 'média do gênero (estimativa)',
  scenario_generic_density: 'densidade genérica de cenário',
};

const DOMINIO_DAP: Record<string, string> = {
  'calibracao_diametrica_D>=5': 'dentro da calibração da equação (DAP ≥ 5 cm)',
  'extrapolacao_D<5': 'fora da calibração da equação (DAP < 5 cm): valor extrapolado',
};

/** Código R107 → texto legível; código desconhecido volta sem sublinhados. */
function legivel(mapa: Record<string, string>, codigo: string | null | undefined): string | null {
  if (codigo == null || codigo === '') return null;
  return mapa[codigo] ?? codigo.replace(/_/g, ' ');
}

export const rotuloConfiancaCarbono = (c: string | null | undefined) => legivel(CONFIANCA, c);
export const rotuloMetodoDensidade = (m: string | null | undefined) => legivel(METODO_DENSIDADE, m);
export const rotuloDominioDap = (d: string | null | undefined) => legivel(DOMINIO_DAP, d);

export function temCarbono(carbono: CarbonoArvore | null): boolean {
  return carbono != null && carbono.cenarios.length > 0;
}

export function cenarioCarbono(carbono: CarbonoArvore | null, idade: IdadeCenario): CenarioCarbono | null {
  return carbono?.cenarios.find(c => c.idade_anos === idade) ?? null;
}

export interface LinhaCarbono {
  rotulo: string;
  unidade: string;
  /** Um valor por idade (10, 20, 30); null = não quantificado. */
  valores: (string | null)[];
}

/** As três linhas da tabela de estoque: biomassa aérea, carbono e CO₂e, aos 10/20/30 anos. */
export function linhasCarbono(carbono: CarbonoArvore | null): LinhaCarbono[] {
  const linha = (rotulo: string, unidade: string, f: (c: CenarioCarbono | null) => number | null | undefined): LinhaCarbono => ({
    rotulo,
    unidade,
    valores: IDADES_CENARIO.map(idade => formatarServico(f(cenarioCarbono(carbono, idade)))),
  });
  return [
    linha('Biomassa aérea', 'kg', c => c?.biomassa_aerea_kg),
    linha('Carbono armazenado', 'kg C', c => c?.carbono_kg),
    linha('CO₂ equivalente armazenado', 'kg CO₂e', c => c?.co2e_estoque_kg),
  ];
}

/**
 * Confianças distintas das três idades, legíveis. Hoje a camada traz uma por espécie;
 * se as idades divergirem, todas aparecem.
 */
export function confiancasCarbono(carbono: CarbonoArvore | null): string[] {
  const vistas = new Set<string>();
  for (const c of carbono?.cenarios ?? []) {
    const r = rotuloConfiancaCarbono(c.confianca);
    if (r) vistas.add(r);
  }
  return [...vistas];
}
