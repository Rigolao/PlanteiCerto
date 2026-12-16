import type { Arvore } from '../types/tree';
import type { ProvenanceMap, ProvenanceRecord } from '../types/provenance';
import { classeDoRegistro } from './provenance';
import { ABAS_FICHA, CAMPOS_INDICADORES, CAMPOS_PROJECAO, valorParaSelo } from '../components/trees/ficha/abas';

export type CategoriaOrigem =
  | 'publicado'
  | 'publicado_pendente'
  | 'calculado'
  | 'estimado'
  | 'legado'
  | 'cadastro'
  | 'fase_anterior'
  | 'consolidado'
  | 'sem_registro'
  | 'nao_avaliado';

/** Classe do selo; a classe "outro" (linhas antigas) se divide nas duas origens que os selos nomeiam. */
function categoriaDoRegistro(registro: ProvenanceRecord): CategoriaOrigem {
  const classe = classeDoRegistro(registro);
  if (classe !== 'outro') return classe;
  if (registro.origem === 'retido_da_fase_anterior') return 'fase_anterior';
  if (registro.origem === 'consolidado_de_registro_inativo') return 'consolidado';
  return 'sem_registro';
}

/** Campos com selo exibidos na ficha: os das abas, as 6 células de projeção e os indicadores não NULL. */
function camposExibidos(a: Arvore): (keyof Arvore)[] {
  const dasAbas = ABAS_FICHA.flatMap(aba => aba.grupos.flatMap(grupo => grupo.itens.flatMap(item =>
    item.tipo === 'tile' ? item.campos.map(c => c.campo) : [item.campo])));
  const indicadores = CAMPOS_INDICADORES.filter(campo => a[campo] != null);
  return [...dasAbas, ...CAMPOS_PROJECAO, ...indicadores];
}

/**
 * Quantos valores da ficha vêm de cada origem. Sem a consulta de proveniência resolvida não há como
 * distinguir "sem registro" de "registro não carregado", então devolve null e o resumo não aparece.
 * Um valor NULL conta como "não avaliado" mesmo quando tem registro (o registro só documenta a lacuna).
 */
export function contarOrigens(
  a: Arvore,
  provenance: ProvenanceMap,
  disponivel: boolean,
): Partial<Record<CategoriaOrigem, number>> | null {
  if (!disponivel) return null;
  const contagem: Partial<Record<CategoriaOrigem, number>> = {};
  for (const campo of camposExibidos(a)) {
    const registro = provenance[campo];
    const temValor = valorParaSelo(a, campo) != null;
    const categoria: CategoriaOrigem = !temValor
      ? 'nao_avaliado'
      : registro ? categoriaDoRegistro(registro) : 'sem_registro';
    contagem[categoria] = (contagem[categoria] ?? 0) + 1;
  }
  return contagem;
}
