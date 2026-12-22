import { useId, useState } from 'react';
import { Info } from 'lucide-react';
import { Detalhes, Titulo } from './DetalhesFonte';
import type { Arvore } from '../../../types/tree';
import type { IdadeCenario, ServicosArvore } from '../../../types/servicos';
import {
  IDADES_CENARIO,
  ROTULO_NAO_QUANTIFICADO,
  baseDoValorBvoc,
  bvocParcial,
  cenarioBvoc,
  cenarioPM,
  faixa,
  formatarServico,
  linhasComparacao,
  temServicos,
} from '../../../lib/servicos';

interface ServicosEcossistemicosProps {
  servicos: ServicosArvore | null;
  loading: boolean;
  indisponivel: boolean;
  /** Classificação qualitativa de BVOC da espécie, lida junto do valor estimado. */
  classificacao?: ClassificacaoBvocArvore;
}

type ClassificacaoBvocArvore = Pick<Arvore, 'classe_bvoc' | 'evidencia_bvoc' | 'confianca_bvoc' | 'exibir_aviso_bvoc'>;

const TITULO = 'Serviços ecossistêmicos — valores quantitativos';
const NOTA_FAIXA_PM =
  'Intervalos mínimo–máximo refletem sensibilidade à fenologia do modelo, não intervalos de confiança estatísticos.';
const NOTA_INTERPRETACAO =
  'Remoção de PM e emissões de BVOCs são resultados de modelos distintos. O OFP indica reatividade fotoquímica '
  + 'potencial; não é remoção de O₃ nem concentração de ozônio. A referência horária de BVOCs não pode ser '
  + 'multiplicada por 8.760 h para obter emissão anual. Estimativas, limites e fontes acompanham os valores.';

const CLASSE_BVOC: Record<string, string> = { baixo: 'baixa', moderado: 'moderada', alto: 'alta' };

/**
 * Classe qualitativa da espécie. "Desconhecido" e "indeterminado" viram "não determinada", com o motivo:
 * sem isso, a classe parece contradizer o valor estimado pelo modelo (orientador, 12/2026).
 */
function ClassificacaoBvoc({ classificacao }: { classificacao?: ClassificacaoBvocArvore }) {
  const classe = classificacao?.classe_bvoc;
  if (!classe) return null;
  const determinada = CLASSE_BVOC[classe];
  return (
    <p data-testid="classificacao-bvoc" className="text-[12px] leading-snug text-foreground">
      <strong>{`Classificação da espécie: ${determinada ?? 'não determinada'}. `}</strong>
      {!determinada && 'Os dados disponíveis não permitem dizer se a emissão da espécie é baixa, moderada ou alta. '}
      {classificacao.exibir_aviso_bvoc && 'Evidência limitada.'}
    </p>
  );
}

function Numero({ rotulo, valor, unidade, testId }: { rotulo: string; valor: number | null | undefined; unidade: string; testId: string }) {
  const texto = formatarServico(valor);
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted-foreground">{rotulo}</div>
      <div
        data-testid={testId}
        className={texto == null
          ? 'pt-1 text-[13px] font-semibold leading-snug text-muted-foreground'
          : 'text-[22px] font-bold leading-tight tabular-nums text-primary'}
      >
        {texto ?? ROTULO_NAO_QUANTIFICADO}
      </div>
      {texto != null && <div className="text-[11px] text-muted-foreground">{unidade}</div>}
    </div>
  );
}

/**
 * Bloco da aba Benefícios com PM10, PM2,5 líquido, isopreno, monoterpenos, ISO+MT e OFP aos 10, 20 e
 * 30 anos (carga R111, base R107). Os números vêm das tabelas de cenário, sem novos cálculos além da
 * conversão kg → g das faixas de PM. NULL aparece como "Não quantificado", nunca zero.
 */
export function ServicosEcossistemicos({ servicos, loading, indisponivel, classificacao }: ServicosEcossistemicosProps) {
  const [idade, setIdade] = useState<IdadeCenario>(10);
  const grupoId = useId();

  if (loading) {
    return (
      <section aria-label={TITULO} className="flex flex-col gap-2">
        <Titulo>{TITULO}</Titulo>
        <p className="text-xs text-muted-foreground">Carregando cenários…</p>
      </section>
    );
  }
  if (indisponivel || !temServicos(servicos)) {
    return (
      <section aria-label={TITULO} className="flex flex-col gap-2">
        <Titulo>{TITULO}</Titulo>
        <p className="text-xs text-muted-foreground">
          {indisponivel ? 'Cenários de serviços ecossistêmicos indisponíveis no momento.' : 'Sem cenários de serviços ecossistêmicos para esta espécie.'}
        </p>
        {classificacao?.classe_bvoc && (
          <div>
            <div className="text-[13px] font-semibold text-foreground">Emissões de BVOCs</div>
            <ClassificacaoBvoc classificacao={classificacao} />
          </div>
        )}
      </section>
    );
  }

  const pm = cenarioPM(servicos, idade);
  const bv = cenarioBvoc(servicos, idade);
  const fatores = servicos?.fatores ?? null;
  const parcial = bvocParcial(bv);
  const baseBvoc = parcial || bv?.iso_mt_ref_mg_arvore_h != null ? baseDoValorBvoc(fatores) : null;
  const confianca = bv?.confianca ?? fatores?.confianca ?? null;

  return (
    <section aria-label={TITULO} className="flex flex-col gap-3">
      <Titulo>{TITULO}</Titulo>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span id={grupoId} className="text-[13px] font-semibold text-foreground">Idade da árvore (cenário):</span>
        <div role="group" aria-labelledby={grupoId} className="inline-flex rounded-full bg-muted p-0.5">
          {IDADES_CENARIO.map(i => (
            <button
              key={i}
              type="button"
              aria-pressed={i === idade}
              onClick={() => setIdade(i)}
              className={`cursor-pointer rounded-full border-none px-3 py-1 text-[13px] font-semibold transition-colors ${
                i === idade ? 'bg-card text-primary shadow-sm' : 'bg-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {`${i} anos`}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-[10px] bg-muted px-3 py-2.5">
          <div className="text-[13px] font-semibold text-foreground">Remoção estimada de material particulado</div>
          <div className="grid grid-cols-2 gap-3">
            <Numero rotulo="PM10 — remoção anual" valor={pm?.pm10_exibicao_g_arvore_ano} unidade="g/árvore/ano" testId="servico-pm10" />
            <Numero rotulo="PM2,5 líquido — anual" valor={pm?.pm25_liquido_exibicao_g_arvore_ano} unidade="g/árvore/ano" testId="servico-pm25" />
          </div>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {`Cenário estimado${pm?.ano_referencia ? `, meteorologia ${pm.ano_referencia}` : ''}; PM10 já inclui PM2,5. Não somar as duas frações.`}
          </p>
          <Detalhes
            resumo="Método, intervalo e limitações"
            itens={[
              { rotulo: 'Faixa PM10 (fenologia)', valor: faixa(pm?.pm10_min_fenologia, pm?.pm10_max_fenologia, 'g/árvore/ano', 1000) },
              { rotulo: 'Faixa PM2,5 líquido (fenologia)', valor: faixa(pm?.pm25_min_fenologia, pm?.pm25_max_fenologia, 'g/árvore/ano', 1000) },
              { rotulo: 'Nota sobre as faixas', valor: NOTA_FAIXA_PM },
              { rotulo: 'Copa e índice de área foliar do cenário', valor: pm?.copa_m2 != null ? `${formatarServico(pm.copa_m2)} m² · LAI ${formatarServico(pm.lai_ref) ?? '—'}` : null },
              { rotulo: 'Grupo fenológico', valor: pm?.grupo_central },
              { rotulo: 'Método', valor: pm?.metodo },
              { rotulo: 'Fonte', valor: pm?.fonte },
              { rotulo: 'Limitações', valor: pm?.limites },
            ]}
          />
        </div>

        <div className="flex flex-col gap-2 rounded-[10px] bg-muted px-3 py-2.5">
          <div className="text-[13px] font-semibold text-foreground">Emissões de BVOCs e formação potencial de O₃</div>
          <div className="grid grid-cols-2 gap-3">
            <Numero rotulo="BVOCs (isopreno + monoterpenos)" valor={bv?.iso_mt_ref_mg_arvore_h} unidade="mg/árvore/h" testId="servico-bvoc" />
            <Numero rotulo="OFP — potencial de formação de O₃" valor={bv?.ofp_iso_mt_ref_go3eq_arvore_h} unidade="g O₃-eq/árvore/h" testId="servico-ofp" />
          </div>
          {parcial && (
            <p data-testid="servico-bvoc-parcial" className="rounded-md bg-card px-2.5 py-1.5 text-[12px] leading-snug text-foreground">
              {`Isopreno não quantificado. Só monoterpenos: ${formatarServico(bv?.mt_ref_mg_arvore_h)} mg/árvore/h`}
              {bv?.ofp_mt_parcial_ref_go3eq_arvore_h != null
                ? `; OFP parcial (só monoterpenos): ${formatarServico(bv.ofp_mt_parcial_ref_go3eq_arvore_h)} g O₃-eq/árvore/h.`
                : '.'}
            </p>
          )}
          {(baseBvoc || classificacao?.classe_bvoc) && (
            <div className="flex flex-col gap-1 rounded-md bg-card px-2.5 py-1.5">
              {baseBvoc && (
                <p data-testid="base-valor-bvoc" className="text-[12px] leading-snug text-foreground">
                  <strong>{`${baseBvoc.titulo} `}</strong>
                  {baseBvoc.explicacao}
                </p>
              )}
              <ClassificacaoBvoc classificacao={classificacao} />
            </div>
          )}
          <p className="text-[11px] leading-snug text-muted-foreground">
            Condições de referência: 30 °C e PAR de 1.000 µmol/m²/s. OFP não é ozônio atmosférico efetivamente formado.
          </p>
          {confianca && (
            <span className="self-start rounded-full bg-amber-100 px-2 py-px text-[11px] font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
              {`Confiança do valor: ${confianca}`}
            </span>
          )}
          <Detalhes
            resumo="Isopreno, monoterpenos, fatores e fonte"
            itens={[
              { rotulo: 'Isopreno', valor: formatarServico(bv?.iso_ref_mg_arvore_h) != null ? `${formatarServico(bv?.iso_ref_mg_arvore_h)} mg/árvore/h` : ROTULO_NAO_QUANTIFICADO },
              { rotulo: 'Monoterpenos', valor: formatarServico(bv?.mt_ref_mg_arvore_h) != null ? `${formatarServico(bv?.mt_ref_mg_arvore_h)} mg/árvore/h` : ROTULO_NAO_QUANTIFICADO },
              { rotulo: 'Massa foliar de referência', valor: bv?.massa_foliar_ref_gdw != null ? `${formatarServico(bv.massa_foliar_ref_gdw)} g (massa seca)` : null },
              { rotulo: 'Faixa de OFP herdada', valor: faixa(bv?.ofp_cenario_min_herdado_go3eq_h, bv?.ofp_cenario_max_herdado_go3eq_h, 'g O₃-eq/árvore/h') },
              { rotulo: 'Tipo da faixa', valor: bv?.faixa_tipo },
              { rotulo: 'Fator de emissão de isopreno', valor: fatores?.ef_iso_ug_composto_gdw_h != null ? `${formatarServico(fatores.ef_iso_ug_composto_gdw_h)} µg/g de massa foliar seca/h` : ROTULO_NAO_QUANTIFICADO },
              { rotulo: 'Fator de emissão de monoterpenos', valor: fatores?.ef_mt_ug_composto_gdw_h != null ? `${formatarServico(fatores.ef_mt_ug_composto_gdw_h)} µg/g de massa foliar seca/h` : ROTULO_NAO_QUANTIFICADO },
              { rotulo: 'Reatividade (MIR)', valor: fatores?.mir_iso_go3eq_gvoc != null ? `isopreno ${formatarServico(fatores.mir_iso_go3eq_gvoc)} · monoterpenos ${formatarServico(fatores.mir_mt_generico_go3eq_gvoc) ?? '—'} g O₃/g COV` : null },
              { rotulo: 'Completude', valor: bv?.completude ?? fatores?.completude },
              { rotulo: 'Método (isopreno / monoterpenos)', valor: fatores ? `${fatores.metodo_iso ?? '—'} / ${fatores.metodo_mt ?? '—'}` : null },
              { rotulo: 'Fonte dos fatores', valor: fatores?.fonte_ef },
              { rotulo: 'Fonte da reatividade', valor: fatores?.fonte_mir },
              { rotulo: 'Evidência da classificação da espécie', valor: classificacao?.evidencia_bvoc },
              { rotulo: 'Confiança da classificação da espécie', valor: classificacao?.confianca_bvoc },
              { rotulo: 'Limitações', valor: [fatores?.limite, bv?.limites].filter(Boolean).join(' ') || null },
            ]}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Titulo>Comparação dos cenários aos 10, 20 e 30 anos</Titulo>
        <div className="overflow-x-auto">
          <table aria-label="Comparação de serviços ecossistêmicos aos 10, 20 e 30 anos" className="w-full min-w-[440px] text-left text-[13px]">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th scope="col" className="pb-1 font-medium">Indicador / unidade</th>
                {IDADES_CENARIO.map(i => (
                  <th key={i} scope="col" className="pb-1 text-right font-semibold">{`${i} anos`}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhasComparacao(servicos).map(linha => (
                <tr key={linha.rotulo} className="border-t border-border">
                  <th scope="row" className="py-1.5 pr-2 font-medium text-foreground">
                    {linha.rotulo}
                    <span className="block text-[11px] font-normal text-muted-foreground">{linha.unidade}</span>
                  </th>
                  {linha.valores.map((v, idx) => (
                    <td key={IDADES_CENARIO[idx]} className={`py-1.5 text-right tabular-nums ${v == null ? 'text-muted-foreground' : 'font-semibold text-foreground'}`}>
                      {v ?? ROTULO_NAO_QUANTIFICADO}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-start gap-1.5 rounded-[10px] border border-border px-3 py-2">
        <Info size={13} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p className="text-xs leading-snug text-muted-foreground">
          <strong className="text-foreground">Interpretação: </strong>
          {NOTA_INTERPRETACAO}
        </p>
      </div>
    </section>
  );
}
