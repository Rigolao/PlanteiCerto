/**
 * Textos do orientador (30/11/2026) para os cards do resultado da recomendação. Iguais aos de
 * supabase/functions/recommend-trees/rules.ts (a Edge Function não importa de src/).
 */

/** Espécie que depende só de estimativa de baixa confiança: fica em "Requer avaliação técnica". */
export const TEXTO_BAIXA_CONFIANCA =
  'Compatibilidade não confirmada. As dimensões e restrições disponíveis são estimativas de baixa confiança. '
  + 'Recomenda-se avaliação das condições locais antes do plantio.';

/** Compatibilidade que depende de dado legado sem validação específica: ressalva, sem desclassificar. */
export const TEXTO_LEGADO =
  'Compatibilidade preliminar baseada em dados históricos. Confirmar as condições de plantio, '
  + 'o espaço disponível e a rede elétrica no local.';
