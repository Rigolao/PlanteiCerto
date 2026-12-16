import type { ReactNode } from 'react';

/** Título de bloco da ficha (mesmo estilo dos grupos das abas). */
export function Titulo({ children }: { children: ReactNode }) {
  return <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground font-sans!">{children}</h4>;
}

/** Método, fontes e limitações recolhidos; itens sem valor não aparecem. */
export function Detalhes({ resumo, itens }: { resumo: string; itens: { rotulo: string; valor: string | null | undefined }[] }) {
  const presentes = itens.filter(i => i.valor != null && i.valor !== '');
  return (
    <details className="text-[12px] leading-snug">
      <summary className="cursor-pointer text-muted-foreground underline">{resumo}</summary>
      <dl className="mt-1.5 space-y-1 rounded-md bg-card px-2.5 py-2">
        {presentes.map(i => (
          <div key={i.rotulo}>
            <dt className="font-semibold text-muted-foreground">{i.rotulo}</dt>
            <dd className="break-words text-foreground">{i.valor}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
