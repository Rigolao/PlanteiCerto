/**
 * Leitura da folhagem (`decidua_perenifolia`) sem alterar o texto do R107, que pode vir qualificado
 * ("Variável: perenifólia a semidecídua", "Semidecídua (referência var. reitzii)").
 * Espelha `classificarFolhagem` de supabase/functions/recommend-trees/rules.ts.
 */

export type ClasseFolhagem = 'Perenifólia' | 'Decídua' | 'Semidecídua';

/** Classes citadas no texto; "semidecídua"/"semicaducifólia" não contam como decídua. */
export function classesDaFolhagem(texto: string | null | undefined): Set<ClasseFolhagem> {
  const classes = new Set<ClasseFolhagem>();
  if (texto == null) return classes;
  const minusculo = texto.toLowerCase();
  const semSemi = minusculo.replace(/semidec[ií]dua|semicaducif[oó]lia/g, ' ');
  if (semSemi !== minusculo) classes.add('Semidecídua');
  if (/perenif[oó]lia/.test(minusculo)) classes.add('Perenifólia');
  if (/dec[ií]dua|caducif[oó]lia/.test(semSemi)) classes.add('Decídua');
  return classes;
}

/** Folhagem variável: cita mais de uma classe ou começa por "Variável". */
export function ehFolhagemVariavel(texto: string | null | undefined): boolean {
  if (texto == null) return false;
  return classesDaFolhagem(texto).size > 1 || texto.trimStart().toLowerCase().startsWith('variável');
}

/** Filtro do catálogo: a espécie aparece em cada classe que o texto cita (variável aparece em todas elas). */
export function folhagemCorresponde(texto: string | null | undefined, filtro: ClasseFolhagem): boolean {
  return classesDaFolhagem(texto).has(filtro);
}
