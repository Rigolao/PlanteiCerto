import type { LarguraLivre } from '../types/recommendation';
import { formatMedida } from './format';

/**
 * Textos do orientador (30/11 e 21/12/2026) para os cards do resultado da recomendação. Iguais aos de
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

/** Porte grande em espaço restrito: fica em "Requer avaliação técnica", sem eliminar. */
export const TEXTO_PORTE_GRANDE =
  'Espécie de grande porte. A compatibilidade com o espaço disponível depende de avaliação técnica do local, '
  + 'considerando largura do passeio, volume de solo, sistema radicular, copa e edificações próximas. '
  + 'Os valores disponíveis de espaço mínimo ainda não possuem validação específica.';

/** Espécies aprovadas: recomendação preliminar, nunca aptidão definitiva. */
export const TEXTO_PRELIMINAR =
  'Estas espécies atendem aos critérios informados, mas isso não confirma que estejam aptas para o plantio. '
  + 'Verifique as condições do local e a legislação municipal antes de plantar. '
  + 'Este resultado não é uma autorização de plantio.';

/** Aviso geral de Ribeirão Preto, enquanto a Prefeitura não confirmar a aplicação das normas. */
export const TEXTO_RIBEIRAO_PRETO =
  'Em Ribeirão Preto, as normas municipais preveem faixa livre de 1,50 m em calçadas arborizadas e restringem '
  + 'árvores de grande porte. A aplicação atual dessas regras ainda precisa ser confirmada: consulte a Prefeitura antes do plantio.';

/** Card da espécie de grande porte em calçada de Ribeirão Preto. */
export const TEXTO_PORTE_GRANDE_RIBEIRAO_PRETO =
  'Em Ribeirão Preto, normas municipais restringem árvores de grande porte em calçadas. '
  + 'Confirme com a Prefeitura se o plantio é permitido neste local.';

/** Aviso da faixa livre para pedestres, ou null quando ela está confirmada ou não se aplica. */
export function avisoLarguraLivre(largura: LarguraLivre | undefined): { titulo: string; texto: string } | null {
  if (!largura) return null;
  const { situacao, minimo_m: min, maximo_m: max } = largura;
  const norma = largura.exigida_m === 1.5
    ? 'A NBR 9050 prevê no mínimo 1,20 m, e a legislação de Ribeirão Preto prevê 1,50 m em calçadas arborizadas.'
    : 'A NBR 9050 prevê no mínimo 1,20 m, e a legislação municipal pode exigir mais.';
  if (situacao === 'incompativel') {
    return {
      titulo: 'As larguras informadas não comportam a faixa livre para pedestres.',
      texto: `Sobra no máximo ${formatMedida(max, 'm')} para a circulação. ${norma} `
        + 'Por isso nenhuma espécie é aprovada neste local sem avaliação técnica.',
    };
  }
  if (situacao !== 'nao_confirmada') return null;
  let calculo = 'As larguras informadas não permitem calcular a faixa livre.';
  if (min != null && max != null) calculo = `Com as larguras informadas, a faixa livre pode ficar entre ${formatMedida(min, 'm')} e ${formatMedida(max, 'm')}.`;
  else if (min != null && min > 0) calculo = `Com as larguras informadas, a faixa livre pode ficar em apenas ${formatMedida(min, 'm')}.`;
  return {
    titulo: 'Largura livre para pedestres não confirmada.',
    texto: `${calculo} ${norma} Meça a calçada no local antes do plantio.`,
  };
}
