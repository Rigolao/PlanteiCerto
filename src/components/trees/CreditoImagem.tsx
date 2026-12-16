import { imagemVigente, type ImagemArvore } from '../../types/tree';
import { useCreditoReserva } from '../../hooks/useCreditoReserva';

function Link({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
      {children}
    </a>
  );
}

interface DadosCredito {
  autor: string | null;
  credito: string | null;
  licenca: string | null;
  licenca_url: string | null;
  fonte_url: string | null;
  url_original: string;
  url_web: string;
  sha256_original?: string | null;
  sha256_web?: string | null;
}

/** Autoria · licença · fonte · original, na ordem que as licenças CC pedem. */
function PartesCredito({ dados, ilustracao }: { dados: DadosCredito; ilustracao: boolean }) {
  const autoria = dados.autor ? `${ilustracao ? 'Ilustração' : 'Foto'}: ${dados.autor}` : dados.credito;
  // Sem hashes (dado antigo), assume cópia alterada: declarar a mais é seguro; declarar a menos, não.
  const redimensionada = dados.url_original !== dados.url_web
    && (dados.sha256_original == null || dados.sha256_web == null || dados.sha256_original !== dados.sha256_web);
  return (
    <>
      {autoria && <span>{autoria}</span>}
      {dados.licenca && (
        <>
          {' · '}
          {dados.licenca_url ? <Link href={dados.licenca_url}>{dados.licenca}</Link> : <span>{dados.licenca}</span>}
        </>
      )}
      {dados.fonte_url && (
        <>
          {' · '}
          <Link href={dados.fonte_url}>{ilustracao ? 'Referência botânica' : 'Fonte'}</Link>
        </>
      )}
      {redimensionada ? (
        <>
          {' · cópia redimensionada para exibição ('}
          <Link href={dados.url_original}>original</Link>
          {')'}
        </>
      ) : dados.url_original !== dados.url_web && (
        <>
          {' · '}
          <Link href={dados.url_original}>arquivo original</Link>
        </>
      )}
    </>
  );
}

/** Crédito da imagem de reserva, que é outra obra: autor, licença e fonte próprios. */
function CreditoReserva({ urlReserva, className }: { urlReserva: string; className: string }) {
  const { credito, carregando } = useCreditoReserva(urlReserva);
  return (
    <p data-testid="credito-imagem" className={`text-[11px] leading-snug text-muted-foreground ${className}`}>
      <span>Imagem de reserva</span>
      {' · '}
      {carregando ? (
        <span>carregando crédito…</span>
      ) : credito ? (
        <PartesCredito dados={credito} ilustracao={false} />
      ) : (
        <Link href={urlReserva}>arquivo</Link>
      )}
    </p>
  );
}

/**
 * Crédito da imagem da ficha (exigência das licenças CC e do R105: autoria, fonte e licença por
 * imagem). A cópia exibida é redimensionada, então a mudança é declarada e o original fica a um clique.
 * Quando a foto principal falha e a ficha mostra a reserva, o crédito passa a ser o da reserva.
 */
export function CreditoImagem({ foto, imagem: imagemBruta, usandoReserva = false, className = '' }: {
  foto: string | null;
  imagem?: ImagemArvore | null;
  /** A ficha está exibindo a imagem de reserva (a principal falhou ao carregar). */
  usandoReserva?: boolean;
  className?: string;
}) {
  const imagem = imagemVigente(foto, imagemBruta);
  if (!imagem) return null;
  if (usandoReserva && imagem.url_reserva) {
    return <CreditoReserva urlReserva={imagem.url_reserva} className={className} />;
  }

  return (
    <p data-testid="credito-imagem" className={`text-[11px] leading-snug text-muted-foreground ${className}`}>
      <PartesCredito dados={imagem} ilustracao={imagem.tipo_visual === 'ilustracao_especie'} />
    </p>
  );
}
