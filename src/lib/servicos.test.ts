import { describe, expect, it } from 'vitest';
import {
  ROTULO_NAO_QUANTIFICADO,
  bvocParcial,
  cenarioBvoc,
  faixa,
  formatarServico,
  linhasComparacao,
  valorComUnidade,
} from './servicos';
import { SERVICOS_ID10, SERVICOS_SEM_BVOC, SERVICOS_SO_MT } from '../test/fixturesServicos';

describe('formatarServico', () => {
  it('uses whole numbers from 100 and three significant digits below', () => {
    expect(formatarServico(121.3407096999423)).toBe('121');
    expect(formatarServico(11.640515597471332)).toBe('11,6');
    expect(formatarServico(1.9080263533915025)).toBe('1,91');
    expect(formatarServico(0.002559290653685815)).toBe('0,00256');
    expect(formatarServico(1234.5)).toBe('1.235');
  });

  it('keeps NULL as null and a real zero as zero', () => {
    expect(formatarServico(null)).toBeNull();
    expect(formatarServico(undefined)).toBeNull();
    expect(formatarServico(0)).toBe('0');
  });
});

describe('valorComUnidade e faixa', () => {
  it('says "Não quantificado" for NULL, never 0', () => {
    expect(valorComUnidade(null, 'mg/árvore/h')).toBe(ROTULO_NAO_QUANTIFICADO);
    expect(valorComUnidade(180.47, 'mg/árvore/h')).toBe('180 mg/árvore/h');
  });

  it('converts the PM phenology range from kg to g', () => {
    expect(faixa(0.11094659131392551, 0.1250209536716809, 'g/árvore/ano', 1000)).toBe('111–125 g/árvore/ano');
    expect(faixa(null, 0.1, 'g')).toBeNull();
  });
});

describe('cenários', () => {
  it('finds the scenario of each age', () => {
    expect(cenarioBvoc(SERVICOS_ID10, 20)?.iso_mt_ref_mg_arvore_h).toBeCloseTo(339.278, 2);
    expect(cenarioBvoc(null, 10)).toBeNull();
  });

  it('flags monoterpene-only scenarios as partial', () => {
    expect(bvocParcial(cenarioBvoc(SERVICOS_SO_MT, 10))).toBe(true);
    expect(bvocParcial(cenarioBvoc(SERVICOS_ID10, 10))).toBe(false);
    expect(bvocParcial(cenarioBvoc(SERVICOS_SEM_BVOC, 10))).toBe(false);
  });
});

describe('linhasComparacao', () => {
  it('lists PM, isoprene, monoterpenes, ISO+MT and OFP at 10/20/30 years', () => {
    const linhas = linhasComparacao(SERVICOS_ID10);
    expect(linhas.map(l => l.rotulo)).toEqual([
      'PM10 — remoção',
      'PM2,5 líquido',
      'Isopreno',
      'Monoterpenos',
      'Isopreno + monoterpenos',
      'OFP (isopreno + monoterpenos)',
    ]);
    expect(linhas[0].valores).toEqual(['121', '228', '298']);
    expect(linhas[5].valores).toEqual(['1,91', '3,59', '4,69']);
  });

  it('adds the partial OFP row only when it exists and keeps missing values as null', () => {
    const linhas = linhasComparacao(SERVICOS_SO_MT);
    expect(linhas.at(-1)?.rotulo).toBe('OFP parcial (só monoterpenos)');
    expect(linhas.find(l => l.rotulo === 'Isopreno')?.valores).toEqual([null, null, null]);
    expect(linhasComparacao(SERVICOS_ID10).some(l => l.rotulo.startsWith('OFP parcial'))).toBe(false);
  });
});
