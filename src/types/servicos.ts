/**
 * Serviços ecossistêmicos por espécie (carga R111, base científica R107).
 * Valores de cenário/modelo, não medições: NULL = não quantificado, nunca zero.
 */

export type IdadeCenario = 10 | 20 | 30;

/** public.tree_pm_scenarios — remoção estimada de PM (PM10 inclui PM2,5: não somar). */
export interface CenarioPM {
  idade_anos: IdadeCenario;
  ano_referencia: number | null;
  copa_m2: number | null;
  lai_ref: number | null;
  grupo_central: string | null;
  /** Exibição em g/árvore/ano (JSON R111). */
  pm10_exibicao_g_arvore_ano: number | null;
  pm25_liquido_exibicao_g_arvore_ano: number | null;
  /** Faixas de sensibilidade à fenologia, em kg/árvore/ano (não são IC). */
  pm10_min_fenologia: number | null;
  pm10_max_fenologia: number | null;
  pm25_min_fenologia: number | null;
  pm25_max_fenologia: number | null;
  metodo: string | null;
  fonte: string | null;
  limites: string | null;
}

/** public.tree_bvoc_factors — fatores de emissão e reatividade por espécie. */
export interface FatoresBvoc {
  ef_iso_ug_composto_gdw_h: number | null;
  ef_mt_ug_composto_gdw_h: number | null;
  mir_iso_go3eq_gvoc: number | null;
  mir_mt_generico_go3eq_gvoc: number | null;
  completude: string | null;
  natureza: string | null;
  condicoes: string | null;
  confianca: string | null;
  metodo_iso: string | null;
  metodo_mt: string | null;
  fonte_ef: string | null;
  fonte_mir: string | null;
  limite: string | null;
}

/** public.tree_bvoc_ofp_scenarios — emissões horárias em condição de referência (não anualizar). */
export interface CenarioBvocOfp {
  idade_anos: IdadeCenario;
  massa_foliar_ref_gdw: number | null;
  iso_ref_mg_arvore_h: number | null;
  mt_ref_mg_arvore_h: number | null;
  iso_mt_ref_mg_arvore_h: number | null;
  ofp_iso_mt_ref_go3eq_arvore_h: number | null;
  ofp_mt_parcial_ref_go3eq_arvore_h: number | null;
  ofp_cenario_min_herdado_go3eq_h: number | null;
  ofp_cenario_max_herdado_go3eq_h: number | null;
  faixa_tipo: string | null;
  completude: string | null;
  confianca: string | null;
  limites: string | null;
}

export interface ServicosArvore {
  pm: CenarioPM[];
  fatores: FatoresBvoc | null;
  bvoc: CenarioBvocOfp[];
}

/**
 * public.tree_carbon_scenarios — estoque na biomassa aérea aos 10/20/30 anos (camada R107).
 * Estoque acumulado até a idade, não sequestro anual.
 */
export interface CenarioCarbono {
  idade_anos: IdadeCenario;
  dap_cm: number | null;
  altura_m: number | null;
  rho_g_cm3: number | null;
  densidade_metodo: string | null;
  biomassa_aerea_kg: number | null;
  fracao_c: number | null;
  carbono_kg: number | null;
  co2e_estoque_kg: number | null;
  dominio_dap: string | null;
  confianca: string | null;
  referencias: string | null;
  limite: string | null;
}

/** public.tree_wood_density — densidade básica da madeira usada no cálculo (média, não por árvore). */
export interface DensidadeMadeira {
  rho_g_cm3: number | null;
  metodo: string | null;
  n_medidas_ou_especies: number | null;
  doadores: string | null;
  ref_ids: string | null;
  limite: string | null;
}

export interface CarbonoArvore {
  cenarios: CenarioCarbono[];
  densidade: DensidadeMadeira | null;
}
