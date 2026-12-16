import { Info } from 'lucide-react';
import type { CarbonoArvore } from '../../../types/servicos';
import {
  NOTA_ESTOQUE,
  cenarioCarbono,
  confiancasCarbono,
  linhasCarbono,
  rotuloDominioDap,
  rotuloMetodoDensidade,
} from '../../../lib/carbono';
import { IDADES_CENARIO, ROTULO_NAO_QUANTIFICADO, formatarServico } from '../../../lib/servicos';
import { Detalhes, Titulo } from './DetalhesFonte';

const COMO_FOI_CALCULADO =
  'Biomassa aérea por equação alométrica pantropical, a partir do DAP e da altura projetados em cada idade '
  + 'e da densidade da madeira; carbono = biomassa × fração de carbono; CO₂e = carbono × 44/12.';

/**
 * Biomassa, carbono e CO₂e armazenados aos 10, 20 e 30 anos (camada R107), na aba Crescimento,
 * logo depois de DAP e altura. É estoque acumulado na biomassa aérea, não sequestro anual.
 */
export function CarbonoArmazenado({ carbono }: { carbono: CarbonoArvore }) {
  const linhas = linhasCarbono(carbono);
  const base = cenarioCarbono(carbono, 10) ?? carbono.cenarios[0] ?? null;
  const densidade = carbono.densidade;
  const rho = formatarServico(densidade?.rho_g_cm3 ?? base?.rho_g_cm3);
  const metodoDensidade = rotuloMetodoDensidade(densidade?.metodo ?? base?.densidade_metodo);
  const fracao = base?.fracao_c != null ? base.fracao_c.toLocaleString('pt-BR') : null;
  const dominios = [...new Set(carbono.cenarios.map(c => rotuloDominioDap(c.dominio_dap)).filter(Boolean))];
  const confiancas = confiancasCarbono(carbono);

  return (
    <div className="flex flex-col gap-2" data-testid="carbono-armazenado">
      <Titulo>Biomassa e carbono armazenados</Titulo>
      <p className="flex items-start gap-1.5 text-[13px] leading-snug text-foreground">
        <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
        <span>{NOTA_ESTOQUE}</span>
      </p>

      <table aria-label="Biomassa e carbono armazenados" className="w-full table-fixed text-left">
        <caption className="sr-only">Estoque na biomassa aérea aos 10, 20 e 30 anos</caption>
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" className="w-[34%] pb-1 font-medium" />
            {IDADES_CENARIO.map(idade => (
              <th key={idade} scope="col" className="pb-1 text-center font-semibold">{`${idade} anos`}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map(linha => (
            <tr key={linha.rotulo} className="border-t border-border">
              <th scope="row" className="py-2 pr-1 align-top text-[13px] font-medium text-muted-foreground">
                {linha.rotulo}
                <span className="block text-[11px] font-normal">{linha.unidade}</span>
              </th>
              {linha.valores.map((valor, i) => (
                <td key={IDADES_CENARIO[i]} className="px-0.5 py-2 text-center align-top">
                  <span
                    className={valor == null
                      ? 'text-[12px] font-semibold leading-snug text-muted-foreground'
                      : 'text-[15px] font-semibold tabular-nums text-foreground'}
                  >
                    {valor ?? ROTULO_NAO_QUANTIFICADO}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="rounded-full bg-amber-100 px-[7px] py-px text-[11px] font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
          Cálculo estimado
        </span>
        {confiancas.length > 0 && (
          <span className="text-[12px] text-muted-foreground">{`Confiança ${confiancas.join('; ')}`}</span>
        )}
      </div>

      <Detalhes
        resumo="Método, fontes e limitações"
        itens={[
          { rotulo: 'Como foi calculado', valor: COMO_FOI_CALCULADO },
          { rotulo: 'Densidade da madeira', valor: rho ? `${rho} g/cm³${metodoDensidade ? `, ${metodoDensidade}` : ''}` : null },
          { rotulo: 'Fração de carbono', valor: fracao },
          { rotulo: 'Domínio do modelo', valor: dominios.join('; ') },
          { rotulo: 'Limitações', valor: base?.limite },
          { rotulo: 'Limites da densidade', valor: densidade?.limite },
          { rotulo: 'Referências', valor: base?.referencias },
        ]}
      />
    </div>
  );
}
