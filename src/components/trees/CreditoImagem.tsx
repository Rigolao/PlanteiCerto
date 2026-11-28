import { imagemVigente, type ImagemArvore } from '../../types/tree';

function Link({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
      {children}
    </a>
  );
}

/**
 * Crédito da imagem da ficha (exigência das licenças CC e do R105: autoria, fonte e licença por
 * imagem). A cópia exibida é redimensionada, então a mudança é declarada e o original fica a um clique.
 */
export function CreditoImagem({ foto, imagem: imagemBruta, className = '' }: {
  foto: string | null;
  imagem?: ImagemArvore | null;
  className?: string;
}) {
  const imagem = imagemVigente(foto, imagemBruta);
  if (!imagem) return null;
  const ilustracao = imagem.tipo_visual === 'ilustracao_especie';
  const autoria = imagem.autor ? `${ilustracao ? 'Ilustração' : 'Foto'}: ${imagem.autor}` : imagem.credito;
  // Sem hashes (dado antigo), assume cópia alterada: declarar a mais é seguro; declarar a menos, não.
  const redimensionada = imagem.url_original !== imagem.url_web
    && (imagem.sha256_original == null || imagem.sha256_web == null || imagem.sha256_original !== imagem.sha256_web);

  return (
    <p data-testid="credito-imagem" className={`text-[11px] leading-snug text-muted-foreground ${className}`}>
      {autoria && <span>{autoria}</span>}
      {imagem.licenca && (
        <>
          {' · '}
          {imagem.licenca_url ? <Link href={imagem.licenca_url}>{imagem.licenca}</Link> : <span>{imagem.licenca}</span>}
        </>
      )}
      {imagem.fonte_url && (
        <>
          {' · '}
          <Link href={imagem.fonte_url}>{ilustracao ? 'Referência botânica' : 'Fonte'}</Link>
        </>
      )}
      {redimensionada ? (
        <>
          {' · cópia redimensionada para exibição ('}
          <Link href={imagem.url_original}>original</Link>
          {')'}
        </>
      ) : imagem.url_original !== imagem.url_web && (
        <>
          {' · '}
          <Link href={imagem.url_original}>arquivo original</Link>
        </>
      )}
    </p>
  );
}
