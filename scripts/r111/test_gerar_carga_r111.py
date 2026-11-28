"""Testes do gerador da carga R111. Rodar: python3 -I -m unittest discover -s scripts/r111"""

import sys
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))

import gerar_carga_r111 as g  # noqa: E402

RAIZ = AQUI.parent.parent
PACOTE = RAIZ / 'docs/r111/entrada/Plantei_Certo_PACOTE_FINAL_MATHEUS_R111_20261114'
EXPORT = Path('/Users/rigolao/Developer/PlanteiCerto/docs/conciliacao/trees-prod-20261031.csv')
EXPORT_PROV = Path('/Users/rigolao/Developer/PlanteiCerto/docs/conciliacao/tree_value_provenance-prod-20261031.csv')


class TestNormalizacao(unittest.TestCase):
    def test_booleanos_da_planilha_e_do_json(self):
        self.assertIs(g.para_bool('1'), True)
        self.assertIs(g.para_bool('0'), False)
        self.assertIs(g.para_bool(True), True)
        self.assertIs(g.para_bool('false'), False)
        self.assertIsNone(g.para_bool(''))
        self.assertIsNone(g.para_bool('null'))
        with self.assertRaises(g.ErroCarga):
            g.para_bool('talvez')

    def test_null_nunca_vira_zero(self):
        self.assertIsNone(g.normalizar(None, g.NUM))
        self.assertIsNone(g.normalizar('', g.NUM))
        self.assertIsNone(g.normalizar('   ', g.TEXTO))
        self.assertIsNone(g.normalizar_export('null', g.INT))
        self.assertEqual(g.sql_valor(None, g.INT), 'NULL::smallint')
        self.assertEqual(g.sql_valor(None, g.BOOL), 'NULL::boolean')

    def test_float_sem_perder_digitos(self):
        self.assertEqual(g.para_decimal(42.76867346494654), Decimal('42.76867346494654'))
        self.assertEqual(g.sql_valor(Decimal('1E-5'), g.NUM), '0.00001::numeric')

    def test_tolerancia_relativa(self):
        self.assertTrue(g.iguais(Decimal('73.70468060459119'), Decimal('73.7046806045912')))
        self.assertFalse(g.iguais(Decimal('73.70'), Decimal('73.71')))
        self.assertFalse(g.iguais(None, Decimal('0')))
        self.assertTrue(g.iguais(None, None))

    def test_inteiro_rejeita_fracao(self):
        self.assertEqual(g.sql_valor(Decimal('4'), g.INT), '4::smallint')
        with self.assertRaises(g.ErroCarga):
            g.sql_valor(Decimal('3.5'), g.INT)

    def test_bigint_e_numero(self):
        self.assertEqual(g.sql_valor(Decimal('146715'), 'bigint'), '146715::bigint')
        self.assertEqual(g.sql_valor(None, 'bigint'), 'NULL::bigint')

    def test_texto_escapa_aspas(self):
        self.assertEqual(g.sql_valor("Ipê d'água", g.TEXTO), "'Ipê d''água'::text")

    def test_unidades(self):
        self.assertEqual(g.unidade_do_campo('tolerancia_seca_1a5'), 'escala 1–5')
        self.assertEqual(g.unidade_do_campo('dap_20a_cm'), 'cm')
        self.assertEqual(g.unidade_do_campo('berco_area_min_m2_recomendada'), 'm²')
        self.assertEqual(g.unidade_do_campo('volume_solo_min_m3_recomendado'), 'm³')
        self.assertEqual(g.unidade_do_campo('faixa_serv_min_m_recomendada'), 'm')
        self.assertEqual(g.unidade_do_campo('co2e_10a_kg'), 'kg')
        self.assertIsNone(g.unidade_do_campo('forma_copa'))

    def test_campos_de_projecao(self):
        m = g.RE_PROJECAO.match('altura_30a_max_m')
        self.assertEqual((m.group(1), m.group(2), m.group(3)), ('altura', '30', '_max'))
        self.assertIsNone(g.RE_PROJECAO.match('altura_adulta_max_m'))


class TestDominios(unittest.TestCase):
    def _linha(self, **mud):
        base = {c: None for c in g.TIPOS_TREES}
        base.update({'id': Decimal(1), 'origem': 'Nativa BR', 'ativa': True,
                     'copa_classe': 'Média', 'decidua_perenifolia': 'Perenifólia'})
        base.update(mud)
        return {1: base}

    def test_copa_masculina_e_normalizada(self):
        nucleo = {1: {c: None for c in g.TIPOS_TREES} | {'id': 1, 'copa_classe': 'Médio', 'ativa': True}}
        n, trocas = g.nucleo_normalizado(nucleo)
        self.assertEqual(n[1]['copa_classe'], 'Média')
        self.assertEqual(trocas['Médio → Média'], 1)

    def test_folhagem_qualificada_aceita_e_contada(self):
        q = g.validar_dominios(self._linha(decidua_perenifolia='Variável: perenifólia a semidecídua'))
        self.assertEqual(list(q), [1])

    def test_folhagem_fora_do_prefixo_rejeitada(self):
        with self.assertRaises(g.ErroCarga):
            g.validar_dominios(self._linha(decidua_perenifolia='Caducifólia'))

    def test_escala_fora_de_1a5_rejeitada(self):
        with self.assertRaises(g.ErroCarga):
            g.validar_dominios(self._linha(tolerancia_seca_1a5=Decimal(6)))


class TestFonte(unittest.TestCase):
    def test_resolve_ids_de_referencia(self):
        refs = {'DIAZ2016': {'referencia': 'Díaz et al. (2016)', 'url': 'https://doi.org/x'}}
        fonte = g.resolver_fonte({'referencias': 'DIAZ2016; OUTRA', 'urls': 'https://doi.org/x'}, refs)
        self.assertEqual(fonte, 'Díaz et al. (2016) https://doi.org/x; OUTRA')

    def test_sem_referencia(self):
        self.assertIsNone(g.resolver_fonte({'referencias': '', 'urls': ''}, {}))


@unittest.skipUnless(PACOTE.exists() and EXPORT.exists() and EXPORT_PROV.exists(), 'pacote R111 ou export ausente')
class TestPacoteReal(unittest.TestCase):
    def test_gerador_completo_sem_divergencias(self):
        with tempfile.TemporaryDirectory() as tmp:
            rc = g.main(['--pacote', str(PACOTE), '--export', str(EXPORT),
                         '--export-proveniencia', str(EXPORT_PROV), '--saida', tmp])
            self.assertEqual(rc, 0)
            nomes = sorted(p.name for p in Path(tmp).iterdir())
            self.assertEqual(nomes, ['01-preflight.sql', '02-nucleo-e-proveniencia.sql',
                                     '03-camadas-cientificas.sql', '05-posflight.sql'])
            sql02 = (Path(tmp) / '02-nucleo-e-proveniencia.sql').read_text(encoding='utf-8')
            self.assertNotIn("'Médio'::text, 'Arredondada", sql02)
            self.assertIn("'Variável: perenifólia a semidecídua'::text", sql02)


if __name__ == '__main__':
    unittest.main()
