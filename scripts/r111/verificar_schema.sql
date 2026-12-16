-- Confere o esquema da migration 20261120000100_r111_camadas_e_imagens.sql.
-- Só leitura. Uso: psql -v ON_ERROR_STOP=1 -f scripts/r111/verificar_schema.sql
-- Termina com NOTICE "schema R111: OK" ou com EXCEPTION apontando o que falta.

DO $$
DECLARE
  falta text[] := ARRAY[]::text[];
  t text;
  c text;
  esperado jsonb := '{
    "tree_value_provenance": ["estado","classe","referencias","urls","url_publica","localizador","apoio","limite","acao","qualificador","acao_app","versao_base"],
    "tree_wood_density": ["tree_id","especie","rho_g_cm3","metodo","n_medidas_ou_especies","doadores","ref_ids","limite"],
    "tree_carbon_scenarios": ["tree_id","idade_anos","dap_cm","altura_m","rho_g_cm3","biomassa_aerea_kg","fracao_c","carbono_kg","co2e_estoque_kg","sobrevivencia10_cenario_pct","co2e_esperado_por_muda_kg","dominio_dap","confianca","referencias","limite"],
    "tree_pm_scenarios": ["tree_id","idade_anos","copa_m2","lai_ref","pm10_kg_arvore_ano","pm10_min_fenologia","pm10_max_fenologia","pm25_liquido_kg_arvore_ano","pm25_min_fenologia","pm25_max_fenologia","pm10_exibicao_g_arvore_ano","pm25_liquido_exibicao_g_arvore_ano","metodo","fonte","limites"],
    "tree_bvoc_factors": ["tree_id","ef_iso_ug_composto_gdw_h","ef_mt_ug_composto_gdw_h","mir_iso_go3eq_gvoc","mir_mt_generico_go3eq_gvoc","ofp_iso_mt_ugo3eq_gdw_h","completude","natureza","condicoes","confianca","metodo_iso","metodo_mt","fonte_ef","fonte_mir","limite"],
    "tree_bvoc_ofp_scenarios": ["tree_id","idade_anos","massa_foliar_ref_gdw","iso_ref_mg_arvore_h","mt_ref_mg_arvore_h","iso_mt_ref_mg_arvore_h","ofp_iso_mt_ref_go3eq_arvore_h","ofp_mt_parcial_ref_go3eq_arvore_h","ofp_cenario_min_herdado_go3eq_h","ofp_cenario_max_herdado_go3eq_h","faixa_tipo","completude","confianca","limites"],
    "tree_images": ["tree_id","papel","tipo_visual","rotulo","autor","licenca","licenca_url","fonte_url","credito","arquivo_origem","url_original","url_web","sha256_original","sha256_web","url_reserva"]
  }';
BEGIN
  FOR t IN SELECT jsonb_object_keys(esperado) LOOP
    FOR c IN SELECT jsonb_array_elements_text(esperado -> t) LOOP
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = t AND column_name = c
      ) THEN
        falta := falta || (t || '.' || c);
      END IF;
    END LOOP;
    IF t <> 'tree_value_provenance' AND NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || t)::regclass) THEN
      falta := falta || (t || ' sem RLS');
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tree_value_provenance_origem_check') THEN
    falta := falta || 'tree_value_provenance_origem_check ainda existe'::text;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'trees_confianca_bvoc_check') THEN
    falta := falta || 'trees_confianca_bvoc_check ainda existe'::text;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'trees_decidua_perenifolia_check'
      AND pg_get_constraintdef(oid) LIKE '%Variável%'
  ) THEN
    falta := falta || 'trees_decidua_perenifolia_check sem Variável'::text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'tree_images_principal_unica') THEN
    falta := falta || 'índice tree_images_principal_unica'::text;
  END IF;

  IF array_length(falta, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'schema R111 incompleto: %', array_to_string(falta, ', ');
  END IF;
  RAISE NOTICE 'schema R111: OK';
END
$$;
