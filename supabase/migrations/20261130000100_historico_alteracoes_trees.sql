-- Histórico das edições de public.trees e marca de "valor alterado" que reflete o estado atual.
--
-- Pedido do orientador (30/11/2026): a indicação de valor alterado deve refletir o estado atual
-- do registro, sem perder o rastro das operações. Antes, `valor_alterado_em` era a única marca e
-- só podia ser zerada à mão, apagando o rastro.
--
-- Agora:
--   * cada coluna alterada em public.trees gera uma linha em public.tree_value_change_log
--     (valor anterior, valor novo, quando e por quem), só de inserção e lida só por admin;
--   * tree_value_provenance.valor_base guarda o valor da ficha quando a proveniência foi registrada;
--   * a marca `valor_alterado_em` é recalculada a cada edição: NULL se o valor voltou a ser igual a
--     `valor_base`, a hora da edição se ficou diferente. Sem `valor_base`, nunca desmarca.
--
-- Em produção, aplicar DEPOIS do 05-posflight da carga R111 (supabase/snippets/r111-import-20261120),
-- para a carga em lote não entrar no histórico como edição. Idempotente.

-- ── Histórico ──

CREATE TABLE IF NOT EXISTS public.tree_value_change_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tree_id integer NOT NULL,
  campo text NOT NULL,
  valor_anterior jsonb,
  valor_novo jsonb,
  alterado_em timestamptz NOT NULL DEFAULT now(),
  alterado_por uuid DEFAULT auth.uid(),
  observacao text
);

COMMENT ON TABLE public.tree_value_change_log IS
  'Histórico das edições de public.trees, uma linha por coluna alterada. Gravado só pelo gatilho trees_mark_provenance_changed; lido só por admin. Sem chave estrangeira para sobreviver à exclusão da espécie.';
COMMENT ON COLUMN public.tree_value_change_log.alterado_por IS
  'auth.uid() de quem gravou a edição (NULL em SQL direto, sem sessão).';

CREATE INDEX IF NOT EXISTS tree_value_change_log_tree_campo_idx
  ON public.tree_value_change_log (tree_id, campo, id);

ALTER TABLE public.tree_value_change_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read change log" ON public.tree_value_change_log;
CREATE POLICY "Admins read change log" ON public.tree_value_change_log
  FOR SELECT USING (public.get_my_role() = 'admin');

REVOKE ALL ON public.tree_value_change_log FROM anon, authenticated;
GRANT SELECT ON public.tree_value_change_log TO authenticated;

-- ── Valor de referência da proveniência ──

ALTER TABLE public.tree_value_provenance ADD COLUMN IF NOT EXISTS valor_base jsonb;

COMMENT ON COLUMN public.tree_value_provenance.valor_base IS
  'Valor do campo em public.trees quando a proveniência foi registrada (jsonb). Referência para recalcular valor_alterado_em; NULL quando desconhecido.';

-- Linhas sem marca de alteração: o valor atual da ficha é o registrado.
UPDATE public.tree_value_provenance p
   SET valor_base = to_jsonb(t) -> p.campo
  FROM public.trees t
 WHERE t.id = p.tree_id
   AND p.valor_alterado_em IS NULL
   AND p.valor_base IS NULL;

CREATE OR REPLACE FUNCTION public.tree_value_provenance_set_valor_base() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public
AS $$
BEGIN
  IF NEW.valor_base IS NULL THEN
    SELECT to_jsonb(t) -> NEW.campo INTO NEW.valor_base FROM public.trees t WHERE t.id = NEW.tree_id;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.tree_value_provenance_set_valor_base() OWNER TO postgres;

DROP TRIGGER IF EXISTS tree_value_provenance_set_valor_base ON public.tree_value_provenance;
CREATE TRIGGER tree_value_provenance_set_valor_base
  BEFORE INSERT ON public.tree_value_provenance
  FOR EACH ROW EXECUTE FUNCTION public.tree_value_provenance_set_valor_base();

-- ── Gatilho de edição ──

CREATE OR REPLACE FUNCTION public.trees_mark_provenance_changed() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public
AS $$
DECLARE
  old_json jsonb := to_jsonb(OLD);
  new_json jsonb := to_jsonb(NEW);
  alterados text[];
BEGIN
  SELECT array_agg(n.key ORDER BY n.key)
    INTO alterados
    FROM jsonb_each(new_json) AS n
   WHERE (old_json -> n.key) IS DISTINCT FROM n.value;

  IF alterados IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.tree_value_change_log (tree_id, campo, valor_anterior, valor_novo)
  SELECT NEW.id, c, old_json -> c, new_json -> c
    FROM unnest(alterados) AS c;

  UPDATE public.tree_value_provenance p
     SET valor_alterado_em = CASE
           WHEN p.valor_base IS NOT NULL AND (new_json -> p.campo) = p.valor_base THEN NULL
           ELSE now()
         END
   WHERE p.tree_id = NEW.id
     AND p.campo = ANY (alterados);

  RETURN NULL;
END;
$$;

ALTER FUNCTION public.trees_mark_provenance_changed() OWNER TO postgres;

DROP TRIGGER IF EXISTS trees_mark_provenance_changed ON public.trees;
CREATE TRIGGER trees_mark_provenance_changed
  AFTER UPDATE ON public.trees
  FOR EACH ROW
  WHEN (OLD.* IS DISTINCT FROM NEW.*)
  EXECUTE FUNCTION public.trees_mark_provenance_changed();
