-- Esquema para o pacote R111 do orientador (entregue em 14/11/2026; base científica R107).
--
-- 1. public.trees: aceita os textos qualificados do R107 em decidua_perenifolia
--    (ex.: "Variável: perenifólia a semidecídua") e em confianca_bvoc (ex.: "baixa para
--    espécie; proxy de gênero"). Decisão do autor em 20/11: gravar o texto do orientador,
--    sem converter para uma categoria. O recomendador já trata qualquer valor diferente de
--    'Perenifólia' pela nota de sujeira.
-- 2. public.tree_value_provenance: colunas da aba Proveniencia_9576 do R107 (estado,
--    classe, referências, localizador, apoio, limite, ação) e das qualificações
--    R105/R106/R107 e do inventário residual. `origem` deixa de ter lista fechada: as
--    linhas R107 guardam nela a `classe` da planilha; o selo da ficha passa a vir de
--    `estado`.
-- 3. Cinco camadas científicas do R107, uma linha por espécie ou por espécie × idade:
--    tree_wood_density (Densidade_152), tree_carbon_scenarios (Carbono_456),
--    tree_pm_scenarios (PM_456), tree_bvoc_factors (BVOC_152) e
--    tree_bvoc_ofp_scenarios (OFP_456). Colunas = cabeçalhos das abas em minúsculas;
--    números em numeric (sem arredondar), textos literais.
-- 4. public.tree_images: imagem principal (e secundárias) de cada espécie, com tipo,
--    rótulo, crédito, licença, fonte, URLs hospedadas (original e cópia web) e hashes.
--
-- Escopo: só esquema. Os dados entram por supabase/snippets/r111-import-20261120/,
-- executados à mão (homologação local primeiro, produção depois do aceite).
-- Idempotente: IF [NOT] EXISTS e DROP ... IF EXISTS antes de recriar.
--
-- Reversão (perde os dados das tabelas novas e as colunas novas da proveniência):
--   DROP TABLE IF EXISTS public.tree_images, public.tree_bvoc_ofp_scenarios,
--     public.tree_bvoc_factors, public.tree_pm_scenarios, public.tree_carbon_scenarios,
--     public.tree_wood_density;
--   ALTER TABLE public.tree_value_provenance DROP COLUMN IF EXISTS estado, ... ;
--   e recriar os CHECKs antigos (ver 20260702000000 e 20260802000000).

-- ---------------------------------------------------------------------------
-- 1. trees
-- ---------------------------------------------------------------------------

ALTER TABLE public.trees DROP CONSTRAINT IF EXISTS trees_decidua_perenifolia_check;
ALTER TABLE public.trees ADD CONSTRAINT trees_decidua_perenifolia_check
  CHECK (decidua_perenifolia ~ '^(Perenifólia|Decídua|Semidecídua|Variável)');

ALTER TABLE public.trees DROP CONSTRAINT IF EXISTS trees_confianca_bvoc_check;

COMMENT ON COLUMN public.trees.decidua_perenifolia IS
  'Perenifólia, Decídua ou Semidecídua; pode trazer qualificação do R107 (ex.: "Variável: perenifólia a semidecídua").';
COMMENT ON COLUMN public.trees.confianca_bvoc IS
  'Confiança da classe de BVOC, texto do orientador (ex.: baixa, baixa-média, "baixa para espécie; proxy de gênero").';

-- ---------------------------------------------------------------------------
-- 2. tree_value_provenance
-- ---------------------------------------------------------------------------

ALTER TABLE public.tree_value_provenance DROP CONSTRAINT IF EXISTS tree_value_provenance_origem_check;

ALTER TABLE public.tree_value_provenance
  ADD COLUMN IF NOT EXISTS estado        text,
  ADD COLUMN IF NOT EXISTS classe        text,
  ADD COLUMN IF NOT EXISTS referencias   text,
  ADD COLUMN IF NOT EXISTS urls          text,
  ADD COLUMN IF NOT EXISTS url_publica   text,
  ADD COLUMN IF NOT EXISTS localizador   text,
  ADD COLUMN IF NOT EXISTS apoio         text,
  ADD COLUMN IF NOT EXISTS limite        text,
  ADD COLUMN IF NOT EXISTS acao          text,
  ADD COLUMN IF NOT EXISTS qualificador  text,
  ADD COLUMN IF NOT EXISTS acao_app      text,
  ADD COLUMN IF NOT EXISTS versao_base   text;

ALTER TABLE public.tree_value_provenance DROP CONSTRAINT IF EXISTS tree_value_provenance_estado_check;
ALTER TABLE public.tree_value_provenance ADD CONSTRAINT tree_value_provenance_estado_check
  CHECK (estado IS NULL OR estado IN (
    'publicado',
    'publicado_vinculo_documental_pendente',
    'calculado_com_modelo_publicado',
    'estimativa_ou_cenario',
    'estimativa_contextual_com_evidencia_publicada_R107',
    'legado_sem_validacao_especifica',
    'cadastro_administrativo_ou_midia',
    'sem_dado_admissivel'
  ));

COMMENT ON COLUMN public.tree_value_provenance.origem IS
  'Classe da origem do valor. Linhas R107: a coluna classe da aba Proveniencia_9576 (ex.: published_technical, estimated_rubric, cadastro_legado). Linhas anteriores: chaves da carga de 17/10.';
COMMENT ON COLUMN public.tree_value_provenance.estado IS
  'Estado do valor na aba Proveniencia_9576 do R107; define o selo da ficha. NULL só em linhas anteriores ao R107.';
COMMENT ON COLUMN public.tree_value_provenance.classe IS 'Classe da evidência (R107), igual a origem nas linhas R107.';
COMMENT ON COLUMN public.tree_value_provenance.referencias IS 'IDs de referência do R107 (ex.: DIAZ2016; DIAZ2022). O texto resolvido fica em fonte.';
COMMENT ON COLUMN public.tree_value_provenance.urls IS 'URLs da evidência informadas pelo R107.';
COMMENT ON COLUMN public.tree_value_provenance.url_publica IS 'URL pública principal da evidência (R107).';
COMMENT ON COLUMN public.tree_value_provenance.localizador IS 'Página, tabela ou trecho da fonte (R107 e qualificações).';
COMMENT ON COLUMN public.tree_value_provenance.apoio IS 'Tipo de apoio da evidência (R107): direto, metodo_estimativo, regra, cadastro etc.';
COMMENT ON COLUMN public.tree_value_provenance.limite IS 'Limitações de uso declaradas pelo R107.';
COMMENT ON COLUMN public.tree_value_provenance.acao IS 'Ação de importação declarada pelo R107.';
COMMENT ON COLUMN public.tree_value_provenance.qualificador IS 'Qualificação contextual (R105/R106/R107): condição, fase, local e limites do valor.';
COMMENT ON COLUMN public.tree_value_provenance.acao_app IS 'Para valores NULL: o que o aplicativo deve exibir (Inventario_Residual_R107, acao_app_R107).';
COMMENT ON COLUMN public.tree_value_provenance.versao_base IS 'Versão do pacote científico de onde a linha veio (ex.: R107).';

-- ---------------------------------------------------------------------------
-- 3. Camadas científicas
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tree_wood_density (
  tree_id               integer PRIMARY KEY REFERENCES public.trees(id) ON DELETE CASCADE,
  especie               text NOT NULL,
  rho_g_cm3             numeric NOT NULL,
  metodo                text,
  n_medidas_ou_especies numeric,
  doadores              text,
  ref_ids               text,
  limite                text,
  versao_base           text NOT NULL DEFAULT 'R107',
  importado_em          timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.tree_wood_density IS
  'Densidade básica da madeira por espécie (R107, aba Densidade_152). Média da espécie ou proxy; não é densidade de cada árvore.';

CREATE TABLE IF NOT EXISTS public.tree_carbon_scenarios (
  tree_id                     integer NOT NULL REFERENCES public.trees(id) ON DELETE CASCADE,
  idade_anos                  smallint NOT NULL CHECK (idade_anos IN (10, 20, 30)),
  especie                     text NOT NULL,
  dap_cm                      numeric,
  altura_m                    numeric,
  rho_g_cm3                   numeric,
  densidade_metodo            text,
  biomassa_aerea_kg           numeric,
  fracao_c                    numeric,
  carbono_kg                  numeric,
  co2e_estoque_kg             numeric,
  sobrevivencia10_cenario_pct numeric,
  co2e_esperado_por_muda_kg   numeric,
  dominio_dap                 text,
  confianca                   text,
  referencias                 text,
  limite                      text,
  versao_base                 text NOT NULL DEFAULT 'R107',
  importado_em                timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tree_id, idade_anos)
);
COMMENT ON TABLE public.tree_carbon_scenarios IS
  'Biomassa, carbono e CO2e em estoque aos 10/20/30 anos (R107, aba Carbono_456). Estoque estimado no cenário, não remoção anual.';

CREATE TABLE IF NOT EXISTS public.tree_pm_scenarios (
  tree_id                             integer NOT NULL REFERENCES public.trees(id) ON DELETE CASCADE,
  idade_anos                          smallint NOT NULL CHECK (idade_anos IN (10, 20, 30)),
  especie                             text NOT NULL,
  ano_referencia                      smallint,
  copa_m2                             numeric,
  lai_ref                             numeric,
  grupo_central                       text,
  grupos_alternativos                 text,
  pm10_kg_arvore_ano                  numeric,
  pm10_min_fenologia                  numeric,
  pm10_max_fenologia                  numeric,
  pm25_liquido_kg_arvore_ano          numeric,
  pm25_min_fenologia                  numeric,
  pm25_max_fenologia                  numeric,
  pm25_queda_solo_r77                 numeric,
  pm25_queda_ar_r77                   numeric,
  pm10_exibicao_g_arvore_ano          numeric,
  pm25_liquido_exibicao_g_arvore_ano  numeric,
  metodo                              text,
  fonte                               text,
  uso                                 text,
  limites                             text,
  versao_base                         text NOT NULL DEFAULT 'R107',
  importado_em                        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tree_id, idade_anos)
);
COMMENT ON TABLE public.tree_pm_scenarios IS
  'Remoção estimada de PM10 e PM2,5 líquido por árvore aos 10/20/30 anos (R107, aba PM_456; exibição em g do JSON R111). PM10 inclui PM2,5: não somar. Cenário, não medição.';

CREATE TABLE IF NOT EXISTS public.tree_bvoc_factors (
  tree_id                                 integer PRIMARY KEY REFERENCES public.trees(id) ON DELETE CASCADE,
  especie                                 text NOT NULL,
  ef_iso_ug_composto_gdw_h                numeric,
  ef_mt_ug_composto_gdw_h                 numeric,
  soma_iso_mt_ug_composto_gdw_h           numeric,
  mir_iso_go3eq_gvoc                      numeric,
  mir_mt_generico_go3eq_gvoc              numeric,
  ofp_iso_mt_ugo3eq_gdw_h                 numeric,
  ofp_componente_disponivel_ugo3eq_gdw_h  numeric,
  completude                              text,
  natureza                                text,
  condicoes                               text,
  confianca                               text,
  metodo_iso                              text,
  metodo_mt                               text,
  fonte_ef                                text,
  fonte_mir                               text,
  limite                                  text,
  versao_base                             text NOT NULL DEFAULT 'R107',
  importado_em                            timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.tree_bvoc_factors IS
  'Fatores de emissão de isopreno/monoterpenos e reatividade (MIR) por espécie (R107, aba BVOC_152). Condição de referência padronizada; NULL = não quantificado.';

CREATE TABLE IF NOT EXISTS public.tree_bvoc_ofp_scenarios (
  tree_id                             integer NOT NULL REFERENCES public.trees(id) ON DELETE CASCADE,
  idade_anos                          smallint NOT NULL CHECK (idade_anos IN (10, 20, 30)),
  especie                             text NOT NULL,
  copa_ref_m2                         numeric,
  lai_ref_m2_m2                       numeric,
  lma_ref_gdw_m2                      numeric,
  massa_foliar_ref_gdw                numeric,
  iso_ref_mg_arvore_h                 numeric,
  mt_ref_mg_arvore_h                  numeric,
  iso_mt_ref_mg_arvore_h              numeric,
  ofp_iso_mt_ref_go3eq_arvore_h       numeric,
  ofp_mt_parcial_ref_go3eq_arvore_h   numeric,
  ofp_cenario_min_herdado_go3eq_h     numeric,
  ofp_cenario_max_herdado_go3eq_h     numeric,
  faixa_tipo                          text,
  completude                          text,
  uso                                 text,
  fonte_massa                         text,
  metodo_lma                          text,
  confianca                           text,
  limites                             text,
  versao_base                         text NOT NULL DEFAULT 'R107',
  importado_em                        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tree_id, idade_anos)
);
COMMENT ON TABLE public.tree_bvoc_ofp_scenarios IS
  'Emissões de BVOC (mg/árvore/h) e OFP (g O3-eq/árvore/h) em condição de referência aos 10/20/30 anos (R107, aba OFP_456). Não anualizar; OFP não é ozônio formado nem removido.';

-- ---------------------------------------------------------------------------
-- 4. tree_images
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tree_images (
  id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tree_id              integer NOT NULL REFERENCES public.trees(id) ON DELETE CASCADE,
  papel                text NOT NULL CHECK (papel IN ('principal', 'secundaria')),
  tipo_visual          text NOT NULL CHECK (tipo_visual IN (
                         'principal_R107',
                         'imagem_botanica_apoio',
                         'ilustracao_especie',
                         'foto_provisoria_especie',
                         'secundaria_R105'
                       )),
  rotulo               text NOT NULL,
  titulo               text,
  autor                text,
  licenca              text,
  licenca_url          text,
  fonte_url            text,
  credito              text,
  observacao           text,
  arquivo_origem       text NOT NULL,
  url_original         text NOT NULL,
  url_web              text NOT NULL,
  sha256_original      text NOT NULL,
  sha256_web           text NOT NULL,
  largura              integer,
  altura               integer,
  largura_web          integer,
  altura_web           integer,
  bytes_original       bigint,
  bytes_web            bigint,
  url_reserva          text,
  situacao_publicacao  text,
  origem_binario       text,
  versao_base          text NOT NULL DEFAULT 'R111',
  importado_em         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS tree_images_principal_unica
  ON public.tree_images (tree_id) WHERE papel = 'principal';
CREATE INDEX IF NOT EXISTS tree_images_tree_id_idx ON public.tree_images (tree_id);
COMMENT ON TABLE public.tree_images IS
  'Imagens das espécies (mapa visual R111 + manifesto R105): tipo, rótulo exibido, crédito, licença, fonte, URL hospedada do original e da cópia web, e SHA-256 de cada arquivo.';
COMMENT ON COLUMN public.tree_images.rotulo IS
  'Rótulo exibido no app (ex.: "Ilustração orientativa — não é fotografia").';
COMMENT ON COLUMN public.tree_images.url_reserva IS
  'Imagem a exibir se a principal falhar (ex.: ID 142, foto anterior de sementes).';

-- ---------------------------------------------------------------------------
-- RLS das tabelas novas: mesmas regras de tree_value_provenance
-- (leitura pública de árvore ativa; admin lê tudo; só admin escreve).
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'tree_wood_density', 'tree_carbon_scenarios', 'tree_pm_scenarios',
    'tree_bvoc_factors', 'tree_bvoc_ofp_scenarios', 'tree_images'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);

    EXECUTE format('DROP POLICY IF EXISTS "Public read %s" ON public.%I', t, t);
    EXECUTE format($p$
      CREATE POLICY "Public read %s" ON public.%I FOR SELECT USING (
        EXISTS (SELECT 1 FROM public.trees tr WHERE tr.id = %I.tree_id AND tr.ativa = true)
        OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
      )$p$, t, t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Admin insert %s" ON public.%I', t, t);
    EXECUTE format($p$
      CREATE POLICY "Admin insert %s" ON public.%I FOR INSERT WITH CHECK (
        EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
      )$p$, t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Admin update %s" ON public.%I', t, t);
    EXECUTE format($p$
      CREATE POLICY "Admin update %s" ON public.%I FOR UPDATE
        USING (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin'))
        WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin'))
      $p$, t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Admin delete %s" ON public.%I', t, t);
    EXECUTE format($p$
      CREATE POLICY "Admin delete %s" ON public.%I FOR DELETE USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin')
      )$p$, t, t);

    EXECUTE format('GRANT SELECT ON public.%I TO anon, authenticated', t);
    EXECUTE format('GRANT INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END
$$;
