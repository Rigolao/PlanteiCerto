import { useState, type ReactNode } from 'react';
import { imagemVigente, type ImagemArvore, type TipoVisual } from '../../types/tree';

interface TreePhotoProps {
  foto: string | null;
  /** Imagem principal hospedada (R111): define a URL, o rótulo do tipo e a imagem de reserva. */
  imagem?: ImagemArvore | null;
  alt: string;
  /** Classes de layout do uso (tamanho, arredondamento); valem para a foto e para o desenho genérico. */
  className?: string;
  /** Miniaturas: a legenda sai do visual e vai para leitores de tela e `title`. */
  compact?: boolean;
  /** Carregamento preguiçoso da foto (listas e comparação). */
  lazy?: boolean;
  /** Rótulo do tipo de imagem: completo (ficha) ou curto, com o completo em `title` (cards). Compact usa o curto. */
  rotulo?: 'completo' | 'curto';
  /**
   * Conteúdo logo abaixo da imagem exibida (o crédito, na ficha). Recebe se a imagem na tela é a
   * reserva: o estado fica num só lugar, então o crédito sempre corresponde à obra mostrada.
   * Não aparece com o desenho genérico, porque aí nenhuma imagem é exibida.
   */
  legenda?: (info: { usandoReserva: boolean }) => ReactNode;
}

const LEGENDA_SEM_FOTO = 'Imagem ilustrativa — espécie sem foto';

/** Rótulo curto das miniaturas; a foto principal da árvore não leva rótulo. */
const ROTULO_COMPACTO: Record<TipoVisual, string | null> = {
  principal_R107: null,
  imagem_botanica_apoio: 'Apoio botânico',
  ilustracao_especie: 'Ilustração',
  foto_provisoria_especie: 'Foto provisória',
  secundaria_R105: 'Detalhe botânico',
};

function rotuloDaImagem(imagem: ImagemArvore | null | undefined): { completo: string; curto: string } | null {
  if (!imagem) return null;
  const curto = ROTULO_COMPACTO[imagem.tipo_visual];
  return curto ? { completo: imagem.rotulo, curto } : null;
}

function DesenhoGenerico({ className, compact }: { className: string; compact: boolean }) {
  return (
    <div
      title={compact ? LEGENDA_SEM_FOTO : undefined}
      className={`flex flex-col items-center justify-center gap-2 overflow-hidden bg-gradient-to-br from-[#d4e6d5] to-[#a0c4a2] ${className}`}
    >
      <svg
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        className={`h-auto opacity-40 ${compact ? 'w-1/2' : 'w-1/3 max-w-20'}`}
      >
        <path d="M24 44V20" stroke="#1a4d2c" strokeWidth="2" strokeLinecap="round"/>
        <path d="M24 20C24 20 18 16 14 10C18 8 24 12 24 20Z" fill="#226437"/>
        <path d="M24 20C24 20 30 16 34 10C30 8 24 12 24 20Z" fill="#2d7a40"/>
        <path d="M24 28C24 28 17 24 13 17C17 14 24 19 24 28Z" fill="#1a5c30"/>
        <path d="M24 28C24 28 31 24 35 17C31 14 24 19 24 28Z" fill="#226437"/>
        <ellipse cx="24" cy="43" rx="5" ry="2" fill="#1a4d2c" opacity="0.2"/>
      </svg>
      <span className={compact ? 'sr-only' : 'px-3 text-center text-xs font-medium italic text-[#1a4d2c]'}>
        {LEGENDA_SEM_FOTO}
      </span>
    </div>
  );
}

/**
 * Imagem da espécie. A imagem inteira aparece (sem recortar a copa, pedido do R105), sobre um fundo
 * com ela mesma desfocada, para o card não ficar com faixas vazias. Imagens que não
 * são foto da árvore inteira (apoio botânico, ilustração, foto provisória) levam o rótulo do mapa visual
 * R111 sobre a imagem. Se a URL falhar, tenta a reserva e depois o desenho genérico: nunca imagem quebrada.
 */
export function TreePhoto({ foto, imagem: imagemBruta, alt, className = '', compact = false, lazy = false, rotulo: modoRotulo = 'completo', legenda }: TreePhotoProps) {
  const imagem = imagemVigente(foto, imagemBruta);
  const fontes = [imagem?.url_web ?? foto, imagem?.url_reserva].filter((u): u is string => !!u);
  const chave = fontes.join('|');
  const [estado, setEstado] = useState({ chave, indice: 0 });
  if (estado.chave !== chave) setEstado({ chave, indice: 0 });
  const indice = estado.chave === chave ? estado.indice : 0;
  const atual = fontes[indice];
  if (!atual) return <DesenhoGenerico className={className} compact={compact} />;

  const usandoReserva = indice > 0;
  const exibindoReserva = usandoReserva && atual === imagem?.url_reserva;
  const rotulo = usandoReserva ? null : rotuloDaImagem(imagem);

  return (
    <>
    <div className={`relative overflow-hidden bg-muted ${className}`}>
      {/* Fundo: a mesma imagem ampliada e desfocada preenche as faixas que o `contain` deixa
          quando a proporção da foto difere da do card. Decorativa: fora da árvore de acessibilidade. */}
      <img
        src={atual}
        alt=""
        aria-hidden="true"
        data-fundo-desfocado=""
        loading={lazy ? 'lazy' : undefined}
        className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover blur-xl brightness-90 saturate-125"
      />
      <img
        src={atual}
        alt={alt}
        loading={lazy ? 'lazy' : undefined}
        onError={() => setEstado({ chave, indice: indice + 1 })}
        className="relative h-full w-full object-contain"
      />
      {rotulo && (
        compact || modoRotulo === 'curto' ? (
          <span
            title={rotulo.completo}
            className="absolute bottom-1 left-1 max-w-[calc(100%-0.5rem)] truncate rounded bg-black/65 px-1.5 py-px text-[10px] font-semibold text-white"
          >
            {rotulo.curto}
            <span className="sr-only">{`: ${rotulo.completo}`}</span>
          </span>
        ) : (
          <span className="absolute inset-x-2 bottom-2 rounded-md bg-amber-50/95 px-2 py-1 text-[11px] font-semibold leading-snug text-amber-900 shadow-sm">
            {rotulo.completo}
          </span>
        )
      )}
    </div>
    {legenda?.({ usandoReserva: exibindoReserva })}
    </>
  );
}
