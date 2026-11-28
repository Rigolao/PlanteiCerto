import type { CarbonoArvore, CenarioBvocOfp, CenarioCarbono, CenarioPM, FatoresBvoc, IdadeCenario, ServicosArvore } from '../types/servicos';

/** Valores reais do pacote R111 para o ID 10 (Pterocarpus rohrii), usados também no HTML modelo do orientador. */
const PM_ID10: Record<IdadeCenario, [number, number, number, number, number, number, number]> = {
  // pm10_g, pm25_g, pm10_min_kg, pm10_max_kg, pm25_min_kg, pm25_max_kg, copa_m2
  10: [121.3407096999423, 11.640515597471332, 0.11094659131392551, 0.1250209536716809, 0.010653085786608254, 0.011968220647623713, 25.653],
  20: [228.1124494546263, 21.88339373010302, 0.2085721994361547, 0.23503106291139528, 0.02002709147690628, 0.022499457389807718, 48.225930772368905],
  30: [298.3319116964379, 28.619721113494332, 0.27277662018571947, 0.3073802700117395, 0.026191996536398227, 0.029425426587990862, 63.07123594112587],
};

const BVOC_ID10: Record<IdadeCenario, [number, number, number, number]> = {
  // iso_mg_h, mt_mg_h, iso_mt_mg_h, ofp_g_h
  10: [179.43878648516073, 1.034858609887964, 180.47364509504868, 1.9080263533915025],
  20: [337.3329628079073, 1.94546523524137, 339.27842804314866, 3.5869624149422714],
  30: [441.17358747105123, 2.5443344462616184, 443.7179219173129, 4.691130874230751],
};

function pm(idade: IdadeCenario): CenarioPM {
  const [g10, g25, min10, max10, min25, max25, copa] = PM_ID10[idade];
  return {
    idade_anos: idade,
    ano_referencia: 2024,
    copa_m2: copa,
    lai_ref: 3,
    grupo_central: 'PERENIFOLIA',
    pm10_exibicao_g_arvore_ano: g10,
    pm25_liquido_exibicao_g_arvore_ano: g25,
    pm10_min_fenologia: min10,
    pm10_max_fenologia: max10,
    pm25_min_fenologia: min25,
    pm25_max_fenologia: max25,
    metodo: 'estimated_screening',
    fonte: 'R76 coeficientes2024 + perfis funcionais estimados; hábito conciliado R95',
    limites: 'Cenário, não medição individual.',
  };
}

function bvoc(idade: IdadeCenario): CenarioBvocOfp {
  const [iso, mt, soma, ofp] = BVOC_ID10[idade];
  return {
    idade_anos: idade,
    massa_foliar_ref_gdw: 3164.70522901518,
    iso_ref_mg_arvore_h: iso,
    mt_ref_mg_arvore_h: mt,
    iso_mt_ref_mg_arvore_h: soma,
    ofp_iso_mt_ref_go3eq_arvore_h: ofp,
    ofp_mt_parcial_ref_go3eq_arvore_h: null,
    ofp_cenario_min_herdado_go3eq_h: 0.18617169264028355,
    ofp_cenario_max_herdado_go3eq_h: 14.881268709012055,
    faixa_tipo: 'sensibilidade conjunta herdada R46; não IC',
    completude: 'ISO+MT',
    confianca: 'baixa para aplicação à espécie/local',
    limites: 'Sem anualizar por 8760 h.',
  };
}

export const FATORES_ID10: FatoresBvoc = {
  ef_iso_ug_composto_gdw_h: 56.7,
  ef_mt_ug_composto_gdw_h: 0.327,
  mir_iso_go3eq_gvoc: 10.61,
  mir_mt_generico_go3eq_gvoc: 4.04,
  completude: 'ISO+MT',
  natureza: 'modelo_R93',
  condicoes: 'referência padronizada do modelo (30°C, PAR 1000 µmol/m²/s)',
  confianca: 'baixa para aplicação à espécie/local',
  metodo_iso: 'published_genus',
  metodo_mt: 'itree_genus',
  fonte_ef: 'Frontiers Plant Science (2022), DOI 10.3389/fpls.2022.833030',
  fonte_mir: 'CARB / Carter (2010), MIR10',
  limite: 'Índice parcial ISO+MT; não é O3 atmosférico formado.',
};

export const SERVICOS_ID10: ServicosArvore = {
  pm: [pm(10), pm(20), pm(30)],
  fatores: FATORES_ID10,
  bvoc: [bvoc(10), bvoc(20), bvoc(30)],
};

/** ID 176 (Ceiba speciosa): isopreno indisponível, só monoterpenos e OFP parcial. */
export const SERVICOS_SO_MT: ServicosArvore = {
  pm: [pm(10), pm(20), pm(30)],
  fatores: { ...FATORES_ID10, ef_iso_ug_composto_gdw_h: null, completude: 'apenas MT; ISO indisponível/ND' },
  bvoc: ([10, 20, 30] as IdadeCenario[]).map(idade => ({
    ...bvoc(idade),
    iso_ref_mg_arvore_h: null,
    iso_mt_ref_mg_arvore_h: null,
    ofp_iso_mt_ref_go3eq_arvore_h: null,
    mt_ref_mg_arvore_h: idade === 10 ? 2.922240104382588 : idade === 20 ? 4.523964663802703 : 5.879366331733388,
    ofp_mt_parcial_ref_go3eq_arvore_h: idade === 10 ? 0.011805850021705658 : idade === 20 ? 0.018276817241762916 : 0.02375263998020289,
    completude: 'apenas MT; ISO indisponível/ND',
  })),
};

/** ID 83 (Ocotea odorifera): BVOC/OFP NULL nas 3 idades. */
export const SERVICOS_SEM_BVOC: ServicosArvore = {
  pm: [pm(10), pm(20), pm(30)],
  fatores: { ...FATORES_ID10, ef_iso_ug_composto_gdw_h: null, ef_mt_ug_composto_gdw_h: null },
  bvoc: ([10, 20, 30] as IdadeCenario[]).map(idade => ({
    ...bvoc(idade),
    iso_ref_mg_arvore_h: null,
    mt_ref_mg_arvore_h: null,
    iso_mt_ref_mg_arvore_h: null,
    ofp_iso_mt_ref_go3eq_arvore_h: null,
  })),
};

const LIMITE_CARBONO =
  'Cálculo estimado. Modelo florestal pantropical transferido a indivíduo urbano e a espécies exóticas; '
  + 'não publicado para a espécie/idade. Não inclui raízes ou solo. Sobrevivência 20/30 anos não presumida.';

/** Linhas reais de tree_carbon_scenarios do ID 10 (camada R107): [DAP, altura, biomassa, carbono, CO₂e]. */
const CARBONO_ID10_VALORES: Record<IdadeCenario, [number, number, number, number, number]> = {
  10: [17.223659, 11.25, 90.990200420835, 42.765394197792446, 156.80644539190564],
  20: [27.163733, 16.875, 328.9200030945796, 154.5924014544524, 566.8388053329921],
  30: [33.64084, 19.7, 580.7591144489534, 272.9567837910081, 1000.8415405670296],
};

function carbono(idade: IdadeCenario): CenarioCarbono {
  const [dap, altura, biomassa, c, co2e] = CARBONO_ID10_VALORES[idade];
  return {
    idade_anos: idade,
    dap_cm: dap,
    altura_m: altura,
    rho_g_cm3: 0.483690434,
    densidade_metodo: 'species_mean_observed',
    biomassa_aerea_kg: biomassa,
    fracao_c: 0.47,
    carbono_kg: c,
    co2e_estoque_kg: co2e,
    dominio_dap: 'calibracao_diametrica_D>=5',
    confianca: 'baixa_transferencia_urbana',
    referencias: 'CHAVE2014; DIAZ2016; DIAZ2022; IPCC2006',
    limite: LIMITE_CARBONO,
  };
}

export const CARBONO_ID10: CarbonoArvore = {
  cenarios: [carbono(10), carbono(20), carbono(30)],
  densidade: {
    rho_g_cm3: 0.483690434,
    metodo: 'species_mean_observed',
    n_medidas_ou_especies: 25,
    doadores: 'Pterocarpus rohrii',
    ref_ids: 'DIAZ2016; DIAZ2022',
    limite: 'SSD observada: massa seca/volume fresco. Média da espécie ou proxy; não densidade de cada árvore.',
  },
};
