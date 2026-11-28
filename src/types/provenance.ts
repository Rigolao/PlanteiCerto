import type { Arvore } from './tree';

/** Origens da carga de 17/10/2026 (anterior ao R107). Nas linhas R107, `origem` guarda a classe da evidência. */
export type OrigemValor =
  | 'published_table'
  | 'published_equation'
  | 'published_description'
  | 'estimated'
  | 'estimated_rubric'
  | 'estimated_taxon_proxy'
  | 'retido_da_fase_anterior'
  | 'consolidado_de_registro_inativo'
  | 'sem_dado_admissivel';

/** Estado do valor na aba Proveniencia_9576 do R107; define o selo da ficha. */
export type EstadoValor =
  | 'publicado'
  | 'publicado_vinculo_documental_pendente'
  | 'calculado_com_modelo_publicado'
  | 'estimativa_ou_cenario'
  | 'estimativa_contextual_com_evidencia_publicada_R107'
  | 'legado_sem_validacao_especifica'
  | 'cadastro_administrativo_ou_midia'
  | 'sem_dado_admissivel';

export interface ProvenanceRecord {
  campo: string;
  variavel: 'dap' | 'altura' | null;
  idade_anos: 10 | 20 | 30 | null;
  unidade: string | null;
  min_operacional: number | null;
  max_operacional: number | null;
  /** OrigemValor nas linhas antigas; classe da evidência (texto livre) nas linhas R107. */
  origem: OrigemValor | (string & {});
  confianca: string | null;
  metodo: string | null;
  fonte: string | null;
  observacao: string | null;
  valor_alterado_em: string | null;
  /** Campos da carga R107 (ausentes nas linhas anteriores). */
  estado?: EstadoValor | null;
  classe?: string | null;
  url_publica?: string | null;
  localizador?: string | null;
  apoio?: string | null;
  limite?: string | null;
  qualificador?: string | null;
  /** Para valores NULL: o que o app deve exibir (Inventario_Residual_R107). */
  acao_app?: string | null;
}

export type ProvenanceMap = Partial<Record<keyof Arvore, ProvenanceRecord>>;
