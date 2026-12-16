import { useId, useState, type ReactNode } from 'react';
import type { OrigemValor, ProvenanceRecord } from '../../types/provenance';
import {
  classeDoRegistro,
  EXPLICACAO_VINCULO_PENDENTE,
  ehRubrica,
  ROTULO_PUBLICADO_VINCULO_PENDENTE,
  origemLabel,
  rotuloDoRegistro,
  segmentarLinks,
  type OrigemClasse,
} from '../../lib/provenance';

interface ProvenanceBadgeProps {
  record?: ProvenanceRecord;
  /**
   * 'tabela' (padrão): sem registro não renderiza nada, para não poluir células e linhas.
   * 'detalhes': sem registro renderiza "Origem não registrada" (usado pela ficha para valor preenchido,
   * sem registro, com a consulta de proveniência resolvida).
   */
  modo?: 'tabela' | 'detalhes';
  /** Classes de alinhamento do contêiner (ex.: `items-center`). Padrão: `items-start`. */
  className?: string;
}

const ROTULO_CURTO_OUTRO: Partial<Record<OrigemValor, string>> = {
  retido_da_fase_anterior: 'Fase anterior',
  consolidado_de_registro_inativo: 'Copiado de registro consolidado',
};

const ESTILO_POR_CLASSE: Record<OrigemClasse, string> = {
  publicado: 'bg-primary/10 text-primary',
  publicado_pendente: 'border border-dashed border-primary/50 bg-primary/5 text-primary',
  calculado: 'bg-primary/10 text-primary',
  estimado: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  legado: 'border border-border bg-muted text-muted-foreground',
  cadastro: 'bg-muted text-muted-foreground',
  outro: 'bg-muted text-muted-foreground',
  nao_avaliado: 'bg-muted text-muted-foreground',
};

/**
 * Rótulo curto do selo. Notas de rubrica mantêm o rótulo completo para ficarem
 * identificadas como estimativa. Registros "sem dado admissível" não ganham selo:
 * o valor da ficha já mostra o texto de lacuna.
 */
function rotuloCurto(record: ProvenanceRecord): string | null {
  if (ehRubrica(record)) return origemLabel('estimated_rubric');
  switch (classeDoRegistro(record)) {
    case 'publicado':
      return 'Publicado';
    case 'publicado_pendente':
      return ROTULO_PUBLICADO_VINCULO_PENDENTE;
    case 'calculado':
      return 'Calculado';
    case 'estimado':
      return 'Estimado';
    case 'legado':
      return 'Legado não validado';
    case 'cadastro':
      return 'Cadastro';
    case 'outro':
      return ROTULO_CURTO_OUTRO[record.origem as OrigemValor] ?? origemLabel(record.origem);
    case 'nao_avaliado':
      return null;
  }
}

/** Texto da fonte: URLs http(s) viram link; o restante segue como texto. */
function TextoComLinks({ texto }: { texto: string }) {
  return (
    <>
      {segmentarLinks(texto).map((segmento, indice) =>
        segmento.tipo === 'link' ? (
          <a
            key={indice}
            href={segmento.valor}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline"
          >
            {segmento.valor}
          </a>
        ) : (
          segmento.valor
        ),
      )}
    </>
  );
}

export function ProvenanceBadge({ record, modo = 'tabela', className = 'items-start' }: ProvenanceBadgeProps) {
  const [aberto, setAberto] = useState(false);
  const painelId = useId();

  if (!record) {
    if (modo !== 'detalhes') return null;
    return (
      <div className={`flex min-w-0 max-w-full flex-col ${className}`}>
        <span className="text-[11px] leading-tight text-muted-foreground">Origem não registrada</span>
      </div>
    );
  }

  const rotulo = rotuloCurto(record);
  const confiancaInline = ehRubrica(record) && record.confianca
    ? `confiança ${record.confianca}`
    : null;
  const fonteTemUrlPublica = record.url_publica != null && (record.fonte ?? '').includes(record.url_publica);
  const linha = (nome: string, valor: string | null | undefined, comLinks = false) =>
    valor ? [{ rotulo: nome, valor: comLinks ? <TextoComLinks texto={valor} /> : valor }] : [];
  const detalhes: { rotulo: string; valor: ReactNode }[] = [
    { rotulo: 'Origem', valor: rotuloDoRegistro(record) },
    ...(classeDoRegistro(record) === 'publicado_pendente' ? linha('O que isso significa', EXPLICACAO_VINCULO_PENDENTE) : []),
    ...(record.estado && record.classe ? linha('Classe da evidência', record.classe) : []),
    ...linha('Fonte', record.fonte, true),
    ...(fonteTemUrlPublica ? [] : linha('URL pública', record.url_publica, true)),
    ...linha('Localização na fonte', record.localizador),
    ...linha('Método', record.metodo),
    ...linha('Confiança', record.confianca),
    ...linha('Condições e qualificação', record.qualificador),
    ...linha('Limites de uso', record.limite),
    ...linha('Observação', record.observacao),
    ...linha('Orientação para o uso', record.acao_app),
  ];

  return (
    <div className={`flex min-w-0 max-w-full flex-col gap-0.5 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
        {rotulo && (
          <span className={`rounded-full px-[7px] py-px text-[11px] font-medium leading-snug ${ESTILO_POR_CLASSE[classeDoRegistro(record)]}`}>
            {rotulo}
          </span>
        )}
        {confiancaInline && (
          <span className="text-[11px] leading-tight text-muted-foreground">{confiancaInline}</span>
        )}
        <button
          type="button"
          aria-expanded={aberto}
          aria-controls={aberto ? painelId : undefined}
          onClick={() => setAberto(valorAtual => !valorAtual)}
          className="cursor-pointer border-none bg-transparent p-0 text-[11px] leading-tight text-muted-foreground underline hover:text-foreground"
        >
          {aberto ? 'Ocultar detalhes' : 'Ver detalhes'}
        </button>
      </div>
      {record.valor_alterado_em && (
        <span className="text-[11px] leading-tight text-amber-800 dark:text-amber-300">
          Valor alterado após o registro da fonte
        </span>
      )}
      {aberto && (
        <dl
          id={painelId}
          className="w-full space-y-0.5 rounded-md bg-muted px-2.5 py-2 text-left text-[11px] leading-snug"
        >
          {detalhes.map(({ rotulo: nome, valor }) => (
            <div key={nome}>
              <dt className="font-semibold text-muted-foreground">{nome}</dt>
              <dd className="break-words text-foreground">{valor}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
