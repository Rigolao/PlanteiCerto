export interface Arvore {
  id: number;
  foto: string | null;
  nome_cientifico: string;
  nome_popular: string;
  origem: 'Nativa BR' | 'Exótica';
  /** Perenifólia, Decídua ou Semidecídua; o R107 pode qualificar (ex.: "Variável: perenifólia a semidecídua"). */
  decidua_perenifolia: DeciduaPerenifolia | null;
  epoca_floracao: string | null;
  epoca_frutificacao: string | null;
  altura_adulta_max_m: number | null;
  porte_altura_classe: 'Grande' | 'Médio' | 'Pequeno' | null;
  diametro_copa_adulto_max_m: number | null;
  copa_classe: 'Grande' | 'Média' | 'Pequena' | null;
  dap_adulto_max_cm: number | null;
  // `text` no banco: faixa ("2,0 - 3,0"), número ou "Não encontrado". Exibir com formatBifurcacao.
  altura_primeira_bifurcacao_m: string | null;
  // Presentation-only legacy range retained for static fallback records.
  altura_primeira_bifurcacao_faixa?: string;
  forma_copa: string | null;
  faixa_serv_min_m_recomendada: number | null;
  berco_area_min_m2_recomendada: number | null;
  volume_solo_min_m3_recomendado: number | null;
  compat_fiacao: 'N' | 'A' | 'C' | null;
  potencial_dano_calcada_1a5: number | null;
  tolerancia_sol_pleno: boolean | null;
  tolerancia_meia_sombra: boolean | null;
  tolerancia_sombra: boolean | null;
  tolerancia_seca_1a5: number | null;
  tolerancia_encharcamento_1a5: number | null;
  tolerancia_poluicao_atmosferica_1a5: number | null;
  tolerancia_compactacao_solo_1a5: number | null;
  tolerancia_ventos_fortes_1a5: number | null;
  potencial_sujeira_1a5: number | null;
  presenca_espinhos: boolean | null;
  presenca_subst_irritantes: boolean | null;
  atracao_fauna_1a5: number | null;
  tolerancia_poda_1a5: number | null;
  potencial_sombra_1a5: number | null;
  contribuicao_biodiversidade_1a5: number | null;
  ativa?: boolean;
  // Projeção de crescimento em 10 anos (cenário fixo: muda de DAP 3cm / altura 1,5m
  // em boas condições). Opcionais porque nem toda espécie tem projeção — palmeiras
  // não seguem a alometria de DAP — e o fallback estático de src/data/trees.ts não os traz.
  dap_10a_cm?: number | null;
  dap_10a_min_cm?: number | null;
  dap_10a_max_cm?: number | null;
  altura_10a_m?: number | null;
  altura_10a_min_m?: number | null;
  altura_10a_max_m?: number | null;
  biomassa_aerea_10a_kg?: number | null;
  carbono_armazenado_10a_kg?: number | null;
  co2e_10a_kg?: number | null;
  sobrevivencia_10a_pct?: number | null;
  co2e_esperado_por_muda_10a_kg?: number | null;
  // Projeções de crescimento em 20 e 30 anos, ausentes no fallback estático.
  dap_20a_cm?: number | null;
  dap_20a_min_cm?: number | null;
  dap_20a_max_cm?: number | null;
  altura_20a_m?: number | null;
  altura_20a_min_m?: number | null;
  altura_20a_max_m?: number | null;
  dap_30a_cm?: number | null;
  dap_30a_min_cm?: number | null;
  dap_30a_max_cm?: number | null;
  altura_30a_m?: number | null;
  altura_30a_min_m?: number | null;
  altura_30a_max_m?: number | null;
  classe_bvoc?: ClasseBvoc | null;
  evidencia_bvoc?: string | null;
  confianca_bvoc?: ConfiancaBvoc | null;
  exibir_aviso_bvoc?: boolean | null;
  /** Imagem principal hospedada (tree_images, carga R111), com tipo, rótulo e crédito. Ausente no fallback estático. */
  imagem?: ImagemArvore | null;
}

export type ClasseBvoc = 'baixo' | 'moderado' | 'alto' | 'desconhecido' | 'indeterminado';

/** As quatro do formulário ou o texto qualificado do R107 (ex.: "baixa para espécie; proxy de gênero"). */
export type ConfiancaBvoc = 'baixa' | 'baixa-média' | 'média' | 'média-alta' | (string & {});

/** As três categorias ou o texto qualificado do R107 (sempre começa por uma delas ou por "Variável"). */
export type DeciduaPerenifolia = 'Perenifólia' | 'Decídua' | 'Semidecídua' | (string & {});

export type TipoVisual =
  | 'principal_R107'
  | 'imagem_botanica_apoio'
  | 'ilustracao_especie'
  | 'foto_provisoria_especie'
  | 'secundaria_R105';

/** Imagem principal da espécie (public.tree_images). */
export interface ImagemArvore {
  tipo_visual: TipoVisual;
  /** Rótulo do mapa visual R111 (ex.: "Ilustração orientativa — não é fotografia"). */
  rotulo: string;
  autor: string | null;
  licenca: string | null;
  licenca_url: string | null;
  fonte_url: string | null;
  credito: string | null;
  url_original: string;
  url_web: string;
  /** Imagem a mostrar se a principal falhar (ex.: ID 142). */
  url_reserva: string | null;
  /** Hashes do original e da cópia exibida: diferentes = cópia redimensionada (declarar a mudança, CC BY-SA). */
  sha256_original?: string | null;
  sha256_web?: string | null;
}

/**
 * Metadados R111 só valem enquanto `foto` aponta para a cópia hospedada: se o admin trocou a foto,
 * a ficha mostra a foto nova sem o rótulo e o crédito da imagem anterior.
 */
export function imagemVigente(foto: string | null, imagem: ImagemArvore | null | undefined): ImagemArvore | null {
  if (!imagem) return null;
  return foto === imagem.url_web ? imagem : null;
}

/** Colunas de tree_images lidas pelo app (embed `imagens:tree_images(...)`). */
export const COLUNAS_IMAGEM =
  'tipo_visual,rotulo,autor,licenca,licenca_url,fonte_url,credito,url_original,url_web,url_reserva,sha256_original,sha256_web';

export type FiltroAtributo = 'todos' | 'nativas' | 'sem_espinhos';
