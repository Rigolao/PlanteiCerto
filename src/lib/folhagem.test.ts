import { describe, expect, it } from 'vitest';
import { classesDaFolhagem, ehFolhagemVariavel, folhagemCorresponde } from './folhagem';

describe('folhagem qualificada do R107', () => {
  it.each([
    ['Perenifólia', ['Perenifólia'], false],
    ['Semidecídua', ['Semidecídua'], false],
    ['Variável: perenifólia a semidecídua', ['Semidecídua', 'Perenifólia'], true],
    ['Variável: perenifólia a decídua (contexto regional)', ['Perenifólia', 'Decídua'], true],
    ['Variável: decídua a perenifólia/semicaducifólia', ['Semidecídua', 'Perenifólia', 'Decídua'], true],
    ['Semidecídua (grupo operacional); variação regional', ['Semidecídua'], false],
    ['Semidecídua (referência var. reitzii)', ['Semidecídua'], false],
  ] as const)('%s', (texto, classes, variavel) => {
    expect([...classesDaFolhagem(texto)].sort()).toEqual([...classes].sort());
    expect(ehFolhagemVariavel(texto)).toBe(variavel);
  });

  it('o filtro do catálogo mostra a espécie variável em cada classe citada, sem alterar o texto', () => {
    const texto = 'Variável: perenifólia a semidecídua';
    expect(folhagemCorresponde(texto, 'Perenifólia')).toBe(true);
    expect(folhagemCorresponde(texto, 'Semidecídua')).toBe(true);
    expect(folhagemCorresponde(texto, 'Decídua')).toBe(false);
    expect(folhagemCorresponde('Semidecídua', 'Decídua')).toBe(false);
    expect(folhagemCorresponde(null, 'Perenifólia')).toBe(false);
  });
});
