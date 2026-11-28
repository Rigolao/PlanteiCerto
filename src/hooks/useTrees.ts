import { useQuery } from '@tanstack/react-query';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { staticTrees } from '../data/trees';
import { COLUNAS_IMAGEM, type Arvore, type ImagemArvore } from '../types/tree';

type LinhaComImagens = Arvore & { imagens?: ImagemArvore[] | null };

/** Tira o embed `imagens` (lista) e deixa a principal em `imagem` (ou null). */
export function comImagemPrincipal(linhas: LinhaComImagens[]): Arvore[] {
  return linhas.map(({ imagens, ...arvore }) => ({ ...arvore, imagem: imagens?.[0] ?? null }));
}

export function useTrees() {
  const { data: trees = staticTrees, isLoading: loading } = useQuery({
    queryKey: ['trees'],
    queryFn: async () => {
      if (!isSupabaseConfigured()) {
        return staticTrees;
      }

      const comImagens = await supabase
        .from('trees')
        .select(`*, imagens:tree_images(${COLUNAS_IMAGEM})`)
        .eq('imagens.papel', 'principal')
        .order('id');
      if (!comImagens.error && comImagens.data && comImagens.data.length > 0) {
        return comImagemPrincipal(comImagens.data as LinhaComImagens[]);
      }

      // Banco sem tree_images (antes da migration R111): segue com a foto de trees.
      const { data, error } = await supabase.from('trees').select('*').order('id');
      if (error || !data || data.length === 0) {
        return staticTrees;
      }
      return data as Arvore[];
    },
    staleTime: 1000 * 60 * 15, // 15 minutos de cache
  });

  return { trees, loading };
}
