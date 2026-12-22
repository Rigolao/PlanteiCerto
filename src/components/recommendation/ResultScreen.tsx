import { useState } from 'react';
import type { RecommendedTree, PendingTree, CriteriaSummary, LarguraLivre, ScoreCriterion } from '../../types/recommendation';
import type { Arvore } from '../../types/tree';
import { formatMedida } from '../../lib/format';
import { avisoLarguraLivre, TEXTO_BAIXA_CONFIANCA, TEXTO_LEGADO, TEXTO_PORTE_GRANDE, TEXTO_PORTE_GRANDE_RIBEIRAO_PRETO, TEXTO_PRELIMINAR, TEXTO_RIBEIRAO_PRETO } from '../../lib/avisosRecomendacao';
import { CLASSES_NIVEL, nivelDaPontuacao, nivelDoPercentual } from '../../lib/escala';
import { TreeDetailModal } from '../trees/TreeDetailModal';
import { TreePhoto } from '../trees/TreePhoto';
import { TreePine, TriangleAlert } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useFavorites } from '../../hooks/useFavorites';
import { toast } from 'sonner';

interface ResultScreenProps {
  trees: RecommendedTree[];
  pendingTrees: PendingTree[];
  eliminatedCount: number;
  totalCount: number;
  criteriaSummary: CriteriaSummary;
  larguraLivre?: LarguraLivre;
  ribeiraoPreto?: boolean;
  onRestart: () => void;
  onEdit: () => void;
  onClose: () => void;
}

function scoreBarWidth(points: number, maxPoints: number): string {
  return `${Math.round((points / maxPoints) * 100)}%`;
}

/** Itens que sustentam os destaques: pontuados e com dado. Item sem dado ("não avaliado") nunca é destaque. */
function scoredCriteria(tree: RecommendedTree): ScoreCriterion[] {
  return tree.scoreBreakdown.filter((c) => c.points > 0 && c.status !== 'nao_avaliado');
}

const SUFIXO_NAO_AVALIADO = ' (não avaliado)';

/** Rótulos dos itens de pontuação sem dado na espécie, sem o sufixo que o recomendador acrescenta. */
function unassessedCriteria(tree: RecommendedTree): string[] {
  return tree.scoreBreakdown
    .filter((c) => c.status === 'nao_avaliado')
    .map((c) => (c.label.endsWith(SUFIXO_NAO_AVALIADO) ? c.label.slice(0, -SUFIXO_NAO_AVALIADO.length) : c.label));
}

function UnassessedCriteriaNote({ labels }: { labels: string[] }) {
  if (labels.length === 0) return null;
  const lista = labels.join(', ');
  return (
    <p title={lista} className="text-[10px] text-muted-foreground">
      {`${labels.length} ${labels.length === 1 ? 'critério não avaliado' : 'critérios não avaliados'} — 0 ponto`}
      <span className="sr-only">: {lista}</span>
    </p>
  );
}

/** Ressalva visível no card quando a compatibilidade depende de dado legado sem validação específica. */
function LegacyDataNote({ criterios, className = '' }: { criterios?: string[]; className?: string }) {
  if (!criterios || criterios.length === 0) return null;
  return (
    <div data-testid="criterios-legados" className={`rounded-md bg-muted px-2 py-1.5 text-[11px] leading-snug text-foreground ${className}`}>
      <p>{TEXTO_LEGADO}</p>
      <p className="mt-0.5 text-muted-foreground">{`Critérios com dado histórico: ${criterios.join(', ')}`}</p>
    </div>
  );
}

/** Aviso geral do resultado, sempre visível: recomendação preliminar e faixa livre para pedestres. */
function ResultNotice({ titulo, texto, testId }: { titulo: string; texto: string; testId: string }) {
  return (
    <div
      role="note"
      data-testid={testId}
      className="mb-4 flex items-start gap-2.5 rounded-xl bg-amber-50 px-4 py-3 text-amber-900 dark:bg-amber-900/20 dark:text-amber-200"
    >
      <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p className="text-sm leading-snug">
        <strong>{`${titulo} `}</strong>
        {texto}
      </p>
    </div>
  );
}

/** Explicação no card pendente quando algum critério foi decidido só por estimativa de baixa confiança. */
function LowConfidenceNote({ criterios, className = '' }: { criterios?: string[]; className?: string }) {
  if (!criterios || criterios.length === 0) return null;
  return (
    <p data-testid="criterios-baixa-confianca" className={`text-[11px] leading-snug text-foreground ${className}`}>
      {TEXTO_BAIXA_CONFIANCA}
    </p>
  );
}

/**
 * Critérios do local que a espécie passou com estimativa de confiança moderada ou maior
 * (R107: "uso apenas com aviso"). Não muda a classificação; só pede a confirmação no local.
 */
function EstimatedCriteriaNote({ criterios, className = '' }: { criterios?: string[]; className?: string }) {
  if (!criterios || criterios.length === 0) return null;
  return (
    <p data-testid="criterios-estimados" className={`text-[11px] leading-snug text-amber-800 dark:text-amber-300 ${className}`}>
      {`Confirmar no local (estimativa preventiva): ${criterios.join(', ')}`}
    </p>
  );
}

/** Selo de pontos sobre a foto: fundo claro do nível, anel na cor do nível e número em tom escuro. */
function ScoreSeal({ score }: { score: number }) {
  const nivel = CLASSES_NIVEL[nivelDaPontuacao(score)];
  return (
    <div
      aria-label={`${score} pontos`}
      className={`absolute top-3 right-3 z-10 flex h-12 w-12 flex-col items-center justify-center rounded-full shadow-lg ring-[3px] ${nivel.fundo} ${nivel.anel}`}
    >
      <span className={`text-sm font-bold leading-none ${nivel.texto}`}>{score}</span>
      <span className={`text-[10px] leading-none opacity-80 ${nivel.texto}`}>pts</span>
    </div>
  );
}

function ScoreBreakdownBar({ criterion }: { criterion: ScoreCriterion }) {
  const pct = criterion.maxPoints > 0 ? (criterion.points / criterion.maxPoints) * 100 : 0;
  const barColor = CLASSES_NIVEL[nivelDoPercentual(pct)].barra;
  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="flex min-w-0 items-center gap-1.5 pr-2">
          <span className="text-muted-foreground truncate">{criterion.label}</span>
          {criterion.status === 'estimado' && (
            <span
              title="A nota usa um valor estimado, não publicado"
              className="flex-shrink-0 rounded-full bg-amber-100 px-1.5 py-px text-[11px] font-semibold text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
            >
              estimativa
            </span>
          )}
        </span>
        <span className="font-semibold text-foreground flex-shrink-0">{criterion.points}/{criterion.maxPoints}</span>
      </div>
      <div className="w-full h-1.5 bg-secondary rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: scoreBarWidth(criterion.points, criterion.maxPoints) }}
        />
      </div>
    </div>
  );
}

export function ResultScreen({ trees, pendingTrees, eliminatedCount, totalCount, criteriaSummary, larguraLivre, ribeiraoPreto = false, onRestart, onEdit, onClose }: ResultScreenProps) {
  const [selectedTree, setSelectedTree] = useState<Arvore | null>(null);
  const [isCriteriaOpen, setIsCriteriaOpen] = useState(false);
  const { user } = useAuth();
  const { toggleFavorite, isFavorite } = useFavorites();

  const handleToggleFavorite = (e: React.MouseEvent, treeId: number) => {
    e.stopPropagation();
    if (!user) {
      toast.info('Faça login para favoritar árvores.');
      return;
    }
    toggleFavorite(treeId);
  };

  const hasEliminatory = criteriaSummary.eliminatory.length > 0;
  const hasClassificatory = criteriaSummary.classificatory.length > 0;
  const hasTrees = trees.length > 0;
  const hasPending = pendingTrees.length > 0;
  const avisoLargura = avisoLarguraLivre(larguraLivre);

  // Sem aprovadas e sem pendentes: nada a mostrar além do estado vazio. Com pendentes, a seção
  // "Requer avaliação técnica" aparece no lugar da grade (a lacuna de dado não vira "nenhuma compatível").
  if (!hasTrees && !hasPending) {
    return (
      <>
        {/* Criteria summary mesmo no estado vazio */}
        {hasEliminatory && (
          <div className="mb-8 bg-card rounded-2xl border border-border p-5">
            <h2 className="text-sm font-bold text-foreground mb-3">Filtros eliminatórios aplicados</h2>
            <div className="flex flex-wrap gap-2">
              {criteriaSummary.eliminatory.map((c) => (
                <span key={c} className="text-xs px-2.5 py-1 rounded-full bg-destructive/10 text-destructive font-medium border border-destructive/20">
                  {c}
                </span>
              ))}
            </div>
          </div>
        )}
        {avisoLargura && <ResultNotice {...avisoLargura} testId="aviso-largura-livre" />}
        {ribeiraoPreto && <ResultNotice titulo="Confirme com a Prefeitura." texto={TEXTO_RIBEIRAO_PRETO} testId="aviso-ribeirao-preto" />}
        <div className="text-center py-16">
          <div className="mb-5 flex justify-center"><TreePine size={48} className="text-muted-foreground" /></div>
          <h2 className="text-2xl font-bold text-foreground mb-3 font-display">
            Nenhuma espécie compatível encontrada
          </h2>
          <p className="text-muted-foreground text-base mb-8 max-w-md mx-auto">
            As condições do local são muito restritivas. Tente ajustar os critérios eliminatórios.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={onEdit}
              className="px-8 py-3 rounded-xl bg-primary text-primary-foreground font-semibold text-sm cursor-pointer hover:brightness-110 transition-all"
            >
              Editar Respostas
            </button>
            <button
              onClick={onRestart}
              className="px-8 py-3 rounded-xl bg-muted text-foreground font-semibold text-sm cursor-pointer hover:bg-muted/80 transition-all"
            >
              Limpar e Refazer
            </button>
            <button
              onClick={onClose}
              className="px-8 py-3 rounded-xl bg-background border border-border text-foreground font-semibold text-sm cursor-pointer hover:bg-muted/50 transition-all"
            >
              Voltar ao Catálogo
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {/* Header and Actions */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 mb-8">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold text-foreground font-display mb-2">
            Árvores Recomendadas
          </h1>
          <p className="text-base text-muted-foreground">
            {hasTrees ? (
              <>
                <span className="font-semibold text-primary">{trees.length}</span> espécie{trees.length !== 1 ? 's' : ''} aprovada{trees.length !== 1 ? 's' : ''} preliminarmente de {totalCount} analisada{totalCount !== 1 ? 's' : ''}
              </>
            ) : (
              <>Nenhuma espécie aprovada de {totalCount} analisada{totalCount !== 1 ? 's' : ''}</>
            )}
            {hasPending && (
              <span className="text-amber-700 dark:text-amber-400 block sm:inline mt-1 sm:mt-0">
                <span className="hidden sm:inline"> · </span>
                {`${pendingTrees.length} ${pendingTrees.length !== 1 ? 'requerem' : 'requer'} avaliação técnica`}
              </span>
            )}
            {eliminatedCount > 0 && (
              <span className="text-destructive block sm:inline mt-1 sm:mt-0">
                <span className="hidden sm:inline"> · </span>
                {eliminatedCount} eliminada{eliminatedCount !== 1 ? 's' : ''} pelos filtros do local
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={onEdit}
            className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm cursor-pointer hover:brightness-110 transition-all shadow-sm"
          >
            Editar Respostas
          </button>
          <button
            onClick={onRestart}
            className="px-5 py-2.5 rounded-xl bg-muted text-foreground font-semibold text-sm cursor-pointer hover:bg-muted/80 transition-all"
          >
            Limpar e Refazer
          </button>
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-background border border-border text-foreground font-semibold text-sm cursor-pointer hover:bg-muted/50 transition-all"
          >
            Voltar ao Catálogo
          </button>
        </div>
      </div>

      {/* Criteria summary card */}
      {(hasEliminatory || hasClassificatory) && (
        <div className="mb-8 bg-card rounded-2xl border border-border overflow-hidden">
          <button
            onClick={() => setIsCriteriaOpen(!isCriteriaOpen)}
            className="w-full flex items-center justify-between p-5 text-left transition-colors hover:bg-muted/50 cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-foreground/70 uppercase tracking-wide">Como as espécies foram avaliadas</h2>
              <span className="text-[10px] font-bold bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
                {criteriaSummary.eliminatory.length + criteriaSummary.classificatory.length}
              </span>
            </div>
            <svg
              className={`w-5 h-5 text-muted-foreground transition-transform duration-200 ${isCriteriaOpen ? 'rotate-180' : ''}`}
              fill="none" viewBox="0 0 24 24" stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          <div
            className={`transition-all duration-300 ease-in-out overflow-hidden ${isCriteriaOpen ? 'max-h-[1000px] opacity-100 border-t border-border' : 'max-h-0 opacity-0'}`}
          >
            <div className="p-5 space-y-4 bg-muted/10">
              {hasEliminatory && (
                <div>
                  <p className="text-xs font-semibold text-destructive mb-2">Filtros eliminatórios (condições do local)</p>
                  <div className="flex flex-wrap gap-2">
                    {criteriaSummary.eliminatory.map((c) => (
                      <span key={c} className="text-xs px-2.5 py-1 rounded-full bg-destructive/10 text-destructive font-medium border border-destructive/20">
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {hasClassificatory && (
                <div>
                  <p className="text-xs font-semibold text-primary mb-2">Critérios de pontuação (preferências e ecologia)</p>
                  <div className="flex flex-wrap gap-2">
                    {criteriaSummary.classificatory.map((c) => (
                      <span key={c} className="text-xs px-2.5 py-1 rounded-full bg-primary/10 text-primary font-medium border border-primary/20">
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {avisoLargura && <ResultNotice {...avisoLargura} testId="aviso-largura-livre" />}
      {ribeiraoPreto && <ResultNotice titulo="Confirme com a Prefeitura." texto={TEXTO_RIBEIRAO_PRETO} testId="aviso-ribeirao-preto" />}
      {hasTrees && <ResultNotice titulo="Recomendações preliminares." texto={TEXTO_PRELIMINAR} testId="aviso-preliminar" />}

      {/* Grid of cards */}
      {hasTrees ? (
        <section aria-label="Espécies recomendadas" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-10">
          {trees.map((tree) => (
            <button
              key={tree.id}
              onClick={() => setSelectedTree(tree)}
              className="group bg-card rounded-2xl border border-border overflow-hidden hover:shadow-lg hover:ring-1 hover:ring-primary/20 hover:-translate-y-1 transition-all cursor-pointer text-left"
            >
              {/* Image */}
              <div className="relative aspect-[4/3] bg-muted overflow-hidden">
                <TreePhoto
                  foto={tree.foto}
                  imagem={tree.imagem}
                  alt={tree.nome_popular}
                  rotulo="curto"
                  lazy
                  className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                />

                {/* Favorite Button */}
                <button
                  onClick={(e) => handleToggleFavorite(e, tree.id)}
                  className={`absolute top-3 left-3 w-9 h-9 rounded-full flex items-center justify-center border-none cursor-pointer transition-all duration-200 z-10 ${isFavorite(tree.id)
                      ? 'bg-red-500 text-white shadow-lg scale-100'
                      : 'bg-black/30 text-white/90 hover:bg-black/50 backdrop-blur-sm'
                    }`}
                  title={isFavorite(tree.id) ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                  style={isFavorite(tree.id) ? { animation: 'favorite-pulse 0.3s ease-out' } : undefined}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill={isFavorite(tree.id) ? 'currentColor' : 'none'}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                  </svg>
                </button>

                {/* Score badge */}
                <ScoreSeal score={tree.score} />
              </div>

              {/* Content */}
              <div className="p-4">
                <h3 className="text-primary text-lg font-bold font-display truncate">
                  {tree.nome_popular}
                </h3>
                <p className="text-muted-foreground text-sm italic truncate mb-3">
                  {tree.nome_cientifico}
                </p>

                {/* Attributes */}
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {tree.porte_altura_classe != null && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-accent text-muted-foreground font-medium">
                      Porte {tree.porte_altura_classe}
                    </span>
                  )}
                  <span className="text-xs px-2 py-0.5 rounded-full bg-accent text-muted-foreground font-medium">
                    {tree.origem}
                  </span>
                  {tree.altura_adulta_max_m != null && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-accent text-muted-foreground font-medium">
                      {formatMedida(tree.altura_adulta_max_m, 'm')}
                    </span>
                  )}
                </div>

                {/* Score breakdown — top 3 criteria */}
                {tree.scoreBreakdown && tree.scoreBreakdown.length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-border">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wide">Destaques da árvore</p>
                    {scoredCriteria(tree)
                      .sort((a, b) => b.points - a.points || b.maxPoints - a.maxPoints)
                      .slice(0, 3)
                      .map((c) => (
                        <ScoreBreakdownBar key={c.label} criterion={c} />
                      ))}
                    {scoredCriteria(tree).length > 3 && (
                      <p className="text-[10px] text-muted-foreground">+{scoredCriteria(tree).length - 3} outros critérios pontuados</p>
                    )}
                    <UnassessedCriteriaNote labels={unassessedCriteria(tree)} />
                  </div>
                )}
                <LegacyDataNote criterios={tree.criterios_legados} className="mt-2" />
                <EstimatedCriteriaNote criterios={tree.criterios_estimados} className="mt-2" />
              </div>
            </button>
          ))}
        </section>
      ) : (
        <p className="mb-8 max-w-2xl text-sm text-muted-foreground">
          Nenhuma espécie foi aprovada em todos os critérios do local. As espécies abaixo não violam nenhum critério com base suficiente, mas o motivo indicado em cada uma impede a aprovação sem avaliação do local.
        </p>
      )}

      {/* Espécies sem veredito: critério exigido pelo local sem dado na espécie */}
      {hasPending && (
        <section aria-label="Requer avaliação técnica" className="mb-10">
          <h2 className="text-xl font-bold text-foreground font-display mb-1">Requer avaliação técnica</h2>
          <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
            Estas espécies não violam nenhum critério com base suficiente, mas não podem ser aprovadas só com os dados disponíveis: falta informação, a estimativa é de baixa confiança, o porte é grande para o local ou a faixa livre para pedestres não fica garantida. O motivo está em cada uma. Peça uma avaliação técnica antes de escolhê-las.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {pendingTrees.map((tree) => (
              <button
                key={tree.id}
                onClick={() => setSelectedTree(tree)}
                className="flex flex-col bg-card rounded-xl border border-amber-300/60 dark:border-amber-700/50 p-4 text-left hover:shadow-md hover:ring-1 hover:ring-primary/20 transition-all cursor-pointer"
              >
                <h3 className="text-primary text-base font-bold font-display truncate">
                  {tree.nome_popular}
                </h3>
                <p className="text-muted-foreground text-sm italic truncate mb-3">
                  {tree.nome_cientifico}
                </p>
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-amber-800 dark:text-amber-300">
                  {tree.pendencias.map((pendencia) => (
                    <li key={pendencia}>{pendencia}</li>
                  ))}
                </ul>
                {tree.porte_grande_espaco_restrito && (
                  <p data-testid="porte-grande" className="mt-2 text-[11px] leading-snug text-foreground">{TEXTO_PORTE_GRANDE}</p>
                )}
                {tree.porte_grande_ribeirao_preto && (
                  <p data-testid="porte-grande-ribeirao-preto" className="mt-2 text-[11px] leading-snug text-foreground">{TEXTO_PORTE_GRANDE_RIBEIRAO_PRETO}</p>
                )}
                <LowConfidenceNote criterios={tree.criterios_baixa_confianca} className="mt-2" />
                <LegacyDataNote criterios={tree.criterios_legados} className="mt-2" />
                <EstimatedCriteriaNote criterios={tree.criterios_estimados} className="mt-2" />
              </button>
            ))}
          </div>
        </section>
      )}

      <TreeDetailModal
        arvore={selectedTree}
        isOpen={!!selectedTree}
        onClose={() => setSelectedTree(null)}
        isFavorite={selectedTree ? isFavorite(selectedTree.id) : false}
        onToggleFavorite={selectedTree ? () => {
          if (!user) {
            toast.info('Faça login para favoritar árvores.');
            return;
          }
          toggleFavorite(selectedTree.id);
        } : undefined}
      />
    </>
  );
}
