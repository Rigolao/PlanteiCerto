import { useQuery } from '@tanstack/react-query';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

/** Crédito de uma imagem secundária usada como reserva da foto principal (R111). */
export interface CreditoImagemReserva {
  autor: string | null;
  licenca: string | null;
  licenca_url: string | null;
  fonte_url: string | null;
  credito: string | null;
  url_original: string;
  url_web: string;
  sha256_original?: string | null;
  sha256_web?: string | null;
}

const COLUNAS = 'autor,licenca,licenca_url,fonte_url,credito,url_original,url_web,sha256_original,sha256_web';

async function buscarCredito(urlReserva: string): Promise<CreditoImagemReserva | null> {
  const { data, error } = await supabase
    .from('tree_images')
    .select(COLUNAS)
    .eq('url_web', urlReserva)
    .eq('papel', 'secundaria')
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as CreditoImagemReserva | null) ?? null;
}

/**
 * Busca o crédito da imagem de reserva só quando a ficha de fato passa a exibi-la (a foto
 * principal falhou). A reserva é outra obra, com autor e licença próprios.
 */
export function useCreditoReserva(urlReserva: string | null) {
  const enabled = urlReserva != null && isSupabaseConfigured();
  const query = useQuery({
    queryKey: ['credito-reserva', urlReserva],
    queryFn: () => buscarCredito(urlReserva as string),
    enabled,
    staleTime: 1000 * 60 * 60,
  });
  return {
    credito: query.data ?? null,
    carregando: enabled && query.isLoading,
  };
}
