-- Teste do histórico de edições (migration 20261130000100) no Supabase LOCAL.
-- Tudo roda numa transação desfeita (ROLLBACK): nada fica gravado.
-- Termina com NOTICE "HISTORICO: OK"; qualquer falha dá RAISE e o psql sai com erro.
\set ON_ERROR_STOP 1

BEGIN;

CREATE TEMP TABLE ctx ON COMMIT DROP AS
SELECT
  (SELECT id FROM public.profiles WHERE role = 'admin' ORDER BY created_at LIMIT 1) AS admin_id,
  (SELECT id FROM public.profiles WHERE role = 'user' ORDER BY created_at LIMIT 1) AS user_id,
  (SELECT epoca_floracao FROM public.trees WHERE id = 87) AS original,
  (SELECT count(*) FROM public.tree_value_change_log WHERE tree_id = 87 AND campo = 'epoca_floracao') AS log0;
GRANT SELECT ON ctx TO authenticated, anon;

DO $$
BEGIN
  IF (SELECT admin_id IS NULL OR user_id IS NULL OR original IS NULL FROM ctx) THEN
    RAISE EXCEPTION 'pré-condição: precisa de um admin, um usuário comum e a ficha 87 com época de floração';
  END IF;
END $$;

-- Sessão do admin (como pelo painel).
SELECT set_config('request.jwt.claims',
  json_build_object('sub', (SELECT admin_id FROM ctx), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

-- 1) edição
UPDATE public.trees SET epoca_floracao = (SELECT original FROM ctx) || ' [teste]' WHERE id = 87;

RESET ROLE;
DO $$
DECLARE
  c ctx%ROWTYPE;
  ultimo public.tree_value_change_log%ROWTYPE;
  marca timestamptz;
BEGIN
  SELECT * INTO c FROM ctx;
  SELECT * INTO ultimo FROM public.tree_value_change_log WHERE tree_id = 87 AND campo = 'epoca_floracao' ORDER BY id DESC LIMIT 1;
  SELECT valor_alterado_em INTO marca FROM public.tree_value_provenance WHERE tree_id = 87 AND campo = 'epoca_floracao';
  IF (SELECT count(*) FROM public.tree_value_change_log WHERE tree_id = 87 AND campo = 'epoca_floracao') <> c.log0 + 1 THEN
    RAISE EXCEPTION '1) a edição não gerou exatamente uma linha no histórico';
  END IF;
  IF ultimo.valor_anterior <> to_jsonb(c.original) OR ultimo.valor_novo <> to_jsonb(c.original || ' [teste]') THEN
    RAISE EXCEPTION '1) valores do histórico errados: % → %', ultimo.valor_anterior, ultimo.valor_novo;
  END IF;
  IF ultimo.alterado_por IS DISTINCT FROM c.admin_id THEN
    RAISE EXCEPTION '1) alterado_por deveria ser o admin, veio %', ultimo.alterado_por;
  END IF;
  IF marca IS NULL THEN
    RAISE EXCEPTION '1) a edição deveria marcar valor_alterado_em';
  END IF;
  IF (SELECT count(*) FROM public.tree_value_change_log l WHERE l.id = ultimo.id AND l.campo <> 'epoca_floracao') > 0 THEN
    RAISE EXCEPTION '1) histórico com campo errado';
  END IF;
END $$;

-- 2) restauração do valor original
SET LOCAL ROLE authenticated;
UPDATE public.trees SET epoca_floracao = (SELECT original FROM ctx) WHERE id = 87;
RESET ROLE;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.tree_value_change_log WHERE tree_id = 87 AND campo = 'epoca_floracao')
     <> (SELECT log0 FROM ctx) + 2 THEN
    RAISE EXCEPTION '2) a restauração não gerou a segunda linha no histórico';
  END IF;
  IF (SELECT valor_alterado_em FROM public.tree_value_provenance WHERE tree_id = 87 AND campo = 'epoca_floracao') IS NOT NULL THEN
    RAISE EXCEPTION '2) com o valor original de volta, a marca deveria sair sozinha';
  END IF;
END $$;

-- 3) outro valor marca de novo
SET LOCAL ROLE authenticated;
UPDATE public.trees SET epoca_floracao = 'Jan' WHERE id = 87;
RESET ROLE;
DO $$
BEGIN
  IF (SELECT valor_alterado_em FROM public.tree_value_provenance WHERE tree_id = 87 AND campo = 'epoca_floracao') IS NULL THEN
    RAISE EXCEPTION '3) um valor diferente do original deveria marcar de novo';
  END IF;
  IF (SELECT count(*) FROM public.tree_value_change_log WHERE tree_id = 87 AND campo = 'epoca_floracao')
     <> (SELECT log0 FROM ctx) + 3 THEN
    RAISE EXCEPTION '3) histórico deveria ter 3 linhas novas';
  END IF;
END $$;

-- 4) usuário comum não lê nem grava o histórico
SELECT set_config('request.jwt.claims',
  json_build_object('sub', (SELECT user_id FROM ctx), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.tree_value_change_log) <> 0 THEN
    RAISE EXCEPTION '4) usuário comum leu o histórico';
  END IF;
  BEGIN
    INSERT INTO public.tree_value_change_log (tree_id, campo) VALUES (87, 'x');
    RAISE EXCEPTION '4) usuário comum gravou no histórico';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

-- 5) anônimo não lê o histórico
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM count(*) FROM public.tree_value_change_log;
    RAISE EXCEPTION '5) anônimo leu o histórico';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'HISTORICO: OK'; END $$;

ROLLBACK;
