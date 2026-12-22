import { describe, expect, it } from 'vitest';
import * as funcao from '../../supabase/functions/recommend-trees/rules.ts';
import { avisoLarguraLivre, TEXTO_BAIXA_CONFIANCA, TEXTO_LEGADO, TEXTO_PORTE_GRANDE, TEXTO_PORTE_GRANDE_RIBEIRAO_PRETO } from './avisosRecomendacao';

describe('textos do orientador', () => {
  it('são iguais na Edge Function e no site', () => {
    expect(TEXTO_PORTE_GRANDE).toBe(funcao.TEXTO_PORTE_GRANDE);
    expect(TEXTO_PORTE_GRANDE_RIBEIRAO_PRETO).toBe(funcao.TEXTO_PORTE_GRANDE_RIBEIRAO_PRETO);
    expect(TEXTO_BAIXA_CONFIANCA).toBe(funcao.TEXTO_BAIXA_CONFIANCA);
    expect(TEXTO_LEGADO).toBe(funcao.TEXTO_LEGADO);
  });
});

describe('avisoLarguraLivre', () => {
  const aviso = (q2_1: string, q2_2: string) =>
    avisoLarguraLivre(funcao.avaliarLarguraLivre({ q1_1: 'calcada', q2_1, q2_2 }));

  it('mostra o intervalo possível quando a largura não está confirmada', () => {
    expect(aviso('2_3', '1_2')?.texto).toContain('entre 0 m e 2 m');
    expect(aviso('gt_4', '2_3')?.texto).toContain('em apenas 1 m');
    expect(aviso('gt_4', 'gt_4')?.texto).toContain('não permitem calcular');
  });

  it('diz que nada é aprovado quando as larguras não comportam a faixa livre', () => {
    expect(aviso('1_2', '1_2')?.texto).toContain('Sobra no máximo 1 m');
  });

  it('cita 1,50 m só em calçada de Ribeirão Preto', () => {
    const rp = avisoLarguraLivre(funcao.avaliarLarguraLivre({ q1_0: 'ribeirao_preto', q1_1: 'calcada', q2_1: '2_3', q2_2: '1_2' }));
    expect(rp?.texto).toContain('a legislação de Ribeirão Preto prevê 1,50 m');
    expect(aviso('2_3', '1_2')?.texto).not.toContain('1,50 m');
  });

  it('não avisa quando está confirmada, não se aplica ou a função é antiga', () => {
    expect(aviso('gt_4', '1_2')).toBeNull();
    expect(avisoLarguraLivre({ situacao: 'nao_se_aplica', exigida_m: 1.2, minimo_m: null, maximo_m: null })).toBeNull();
    expect(avisoLarguraLivre(undefined)).toBeNull();
  });
});
