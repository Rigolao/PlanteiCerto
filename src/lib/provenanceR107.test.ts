import { describe, expect, it } from 'vitest';
import type { EstadoValor, ProvenanceRecord } from '../types/provenance';
import {
  ROTULO_EVIDENCIA_INSUFICIENTE,
  ROTULO_SEM_DADO,
  ROTULO_SEM_INFORMACAO_CONFIRMADA,
  classeDoRegistro,
  ehRotuloSemDado,
  ehRubrica,
  formatProjection,
  rotuloDoRegistro,
  rotuloSemDado,
} from './provenance';
import { comImagemPrincipal } from '../hooks/useTrees';
import { staticTrees } from '../data/trees';
import { contarOrigens } from './resumoOrigem';

function r107(estado: EstadoValor, classe = 'published_technical', over: Partial<ProvenanceRecord> = {}): ProvenanceRecord {
  return {
    campo: 'altura_adulta_max_m',
    variavel: null,
    idade_anos: null,
    unidade: null,
    min_operacional: null,
    max_operacional: null,
    origem: classe,
    confianca: null,
    metodo: null,
    fonte: null,
    observacao: null,
    valor_alterado_em: null,
    estado,
    classe,
    ...over,
  };
}

describe('selo pelo estado R107', () => {
  it.each<[EstadoValor, string]>([
    ['publicado', 'publicado'],
    ['publicado_vinculo_documental_pendente', 'publicado_pendente'],
    ['calculado_com_modelo_publicado', 'calculado'],
    ['estimativa_ou_cenario', 'estimado'],
    ['estimativa_contextual_com_evidencia_publicada_R107', 'estimado'],
    ['legado_sem_validacao_especifica', 'legado'],
    ['cadastro_administrativo_ou_midia', 'cadastro'],
    ['sem_dado_admissivel', 'nao_avaliado'],
  ])('%s → %s', (estado, classe) => {
    expect(classeDoRegistro(r107(estado))).toBe(classe);
  });

  it('labels the full origin by state, not by the evidence class', () => {
    expect(rotuloDoRegistro(r107('legado_sem_validacao_especifica', 'cadastro_legado'))).toBe('Legado sem validação específica');
    expect(rotuloDoRegistro({ origem: 'published_table' })).toBe('Publicado (tabela)');
  });

  it('recognizes R107 rubric grades by class', () => {
    expect(ehRubrica(r107('estimativa_ou_cenario', 'estimated_rubric'))).toBe(true);
    expect(ehRubrica(r107('estimativa_ou_cenario', 'estimated_model'))).toBe(false);
  });

  it('treats a published R107 projection with min = max as a published point', () => {
    const prov = r107('publicado', 'published_technical');
    expect(formatProjection(12, 12, 12, 'cm', prov).faixaTipo).toBe('ponto_publicado');
    expect(formatProjection(12, 12, 12, 'cm', r107('estimativa_ou_cenario', 'scenario_band')).faixaTipo).toBeUndefined();
  });
});

describe('textos de lacuna do R107', () => {
  it('uses "evidência insuficiente" for planting compatibility and "sem informação confirmada" for safety', () => {
    for (const campo of ['tolerancia_seca_1a5', 'tolerancia_encharcamento_1a5', 'tolerancia_compactacao_solo_1a5',
      'tolerancia_sol_pleno', 'tolerancia_meia_sombra', 'tolerancia_sombra']) {
      expect(rotuloSemDado(campo)).toBe(ROTULO_EVIDENCIA_INSUFICIENTE);
    }
    expect(rotuloSemDado('presenca_espinhos')).toBe(ROTULO_SEM_INFORMACAO_CONFIRMADA);
    expect(rotuloSemDado('presenca_subst_irritantes')).toBe(ROTULO_SEM_INFORMACAO_CONFIRMADA);
    expect(rotuloSemDado('tolerancia_ventos_fortes_1a5')).toBe(ROTULO_SEM_DADO);
    expect(rotuloSemDado('compat_fiacao')).toBe(ROTULO_SEM_DADO);
    expect(rotuloSemDado()).toBe(ROTULO_SEM_DADO);
  });

  it('recognizes every gap text', () => {
    expect(ehRotuloSemDado(ROTULO_SEM_DADO)).toBe(true);
    expect(ehRotuloSemDado(ROTULO_EVIDENCIA_INSUFICIENTE)).toBe(true);
    expect(ehRotuloSemDado(ROTULO_SEM_INFORMACAO_CONFIRMADA)).toBe(true);
    expect(ehRotuloSemDado('Sim')).toBe(false);
  });
});

describe('resumo de origem com estados R107', () => {
  it('counts legacy and registry values in their own categories and NULL as not assessed', () => {
    const a = { ...staticTrees[0], altura_adulta_max_m: 15, forma_copa: 'Arredondada', epoca_floracao: null };
    const contagem = contarOrigens(a, {
      altura_adulta_max_m: r107('legado_sem_validacao_especifica', 'cadastro_legado'),
      forma_copa: r107('cadastro_administrativo_ou_midia', 'cadastro_legado', { campo: 'forma_copa' }),
      epoca_floracao: r107('sem_dado_admissivel', 'sem_dado', { campo: 'epoca_floracao' }),
    }, true);
    expect(contagem?.legado).toBe(1);
    expect(contagem?.cadastro).toBe(1);
    expect(contagem?.nao_avaliado).toBeGreaterThanOrEqual(1);
  });
});

describe('comImagemPrincipal', () => {
  it('moves the embedded principal image to `imagem` and drops the list', () => {
    const [arvore] = comImagemPrincipal([{
      ...staticTrees[0],
      imagens: [{
        tipo_visual: 'ilustracao_especie', rotulo: 'Ilustração orientativa — não é fotografia', autor: null,
        licenca: null, licenca_url: null, fonte_url: null, credito: null,
        url_original: 'https://x/o.png', url_web: 'https://x/w.jpg', url_reserva: null,
      }],
    }]);
    expect(arvore.imagem?.tipo_visual).toBe('ilustracao_especie');
    expect('imagens' in arvore).toBe(false);

    const [semImagem] = comImagemPrincipal([{ ...staticTrees[0], imagens: [] }]);
    expect(semImagem.imagem).toBeNull();
  });
});

describe('altura aos 20 anos com vínculo documental pendente (IDs 71, 106, 127, 159)', () => {
  const pendente = r107('publicado_vinculo_documental_pendente', 'published_table', { campo: 'altura_20a_m' });

  it('rótulo completo diz que o vínculo está pendente', () => {
    expect(rotuloDoRegistro(pendente)).toBe('Publicado — vínculo documental pendente');
  });

  it('não vira "ponto publicado" na projeção', () => {
    expect(formatProjection(12, 12, 12, 'm', pendente)).toEqual({ valor: '12 m' });
    expect(formatProjection(12, 12, 12, 'm', r107('publicado', 'published_table'))).toEqual({
      valor: '12 m',
      faixaTipo: 'ponto_publicado',
    });
  });
});
