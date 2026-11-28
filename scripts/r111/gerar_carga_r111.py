#!/usr/bin/env python3
"""
Gera os SQLs da carga do pacote R111 do orientador (14/11/2026; base científica R107).

Fontes (pasta do pacote, `--pacote`):
  01_DADOS/Plantei_Certo_IMPORTACAO_FINAL_152_R111_20261114.json  núcleo 152 × 63 (R111)
  01_DADOS/Plantei_Certo_FINAL_152_R107_20261112.xlsx             abas Importacao_152,
      Proveniencia_9576, Qualificacoes_R105/R106/R107, Inventario_Residual_R107,
      Referencias, Densidade_152, Carbono_456, PM_456, BVOC_152, OFP_456
  01_DADOS/Plantei_Certo_SERVICOS_152_10_20_30_R111.json          conferência dos serviços
Validação contra o banco: `--export` (CSV de `SELECT * FROM trees`, NULL escrito `null`)
e `--export-proveniencia` (CSV de `tree_value_provenance`).

Saída (`--saida`):
  01-preflight.sql                  só leitura; aborta se o banco não está no estado esperado
  02-nucleo-e-proveniencia.sql      arquiva/apaga a proveniência de 17/10, UPSERT 152 × 62
                                    (foto fica para o 04) e insere as 9.576 linhas R107
  03-camadas-cientificas.sql        densidade, carbono, PM, fatores BVOC, cenários BVOC/OFP
  04-imagens.sql                    só com --manifesto-imagens (gerado por preparar_imagens.py)
  05-posflight.sql                  só leitura; confere tudo e termina com "R111: OK"

Qualquer divergência entre as fontes, contagem diferente ou valor fora do domínio aborta
com exit 1 ANTES de gravar arquivos. A única transformação de dado é a normalização de
gênero de `copa_classe` (Médio → Média, Pequeno → Pequena), exigida pelo CHECK da tabela
e registrada no resumo. NULL nunca vira 0, false ou 3.

Uso (biblioteca padrão apenas):
    python3 -I scripts/r111/gerar_carga_r111.py \\
        --pacote docs/r111/entrada/Plantei_Certo_PACOTE_FINAL_MATHEUS_R111_20261114 \\
        --export docs/conciliacao/trees-prod-AAAAMMDD.csv \\
        --export-proveniencia docs/conciliacao/tree_value_provenance-prod-AAAAMMDD.csv \\
        [--manifesto-imagens docs/r111/imagens/manifesto_imagens.csv] \\
        --saida supabase/snippets/r111-import-20261120
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter
from decimal import Decimal, InvalidOperation
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from xlsx_leitor import Planilha  # noqa: E402

ARQ_NUCLEO = '01_DADOS/Plantei_Certo_IMPORTACAO_FINAL_152_R111_20261114.json'
ARQ_XLSX = '01_DADOS/Plantei_Certo_FINAL_152_R107_20261112.xlsx'
ARQ_SERVICOS = '01_DADOS/Plantei_Certo_SERVICOS_152_10_20_30_R111.json'

N_ESPECIES = 152
N_CAMPOS = 63
N_PROVENIENCIA = N_ESPECIES * N_CAMPOS  # 9.576
FOTOS_TROCADAS_R111 = 12
VERSAO = 'R107'
ABA_PROV = 'Proveniencia_9576'
TABELA_ARQUIVO = 'tree_value_provenance_arquivo_20261017'

# Tipos das 63 colunas de public.trees (migrations baseline, 20260802 e 20261003).
NUM, INT, BOOL, TEXTO = 'numeric', 'smallint', 'boolean', 'text'
TIPOS_TREES: dict[str, str] = {
    'id': 'integer',
    'foto': TEXTO,
    'nome_cientifico': TEXTO,
    'nome_popular': TEXTO,
    'origem': TEXTO,
    'decidua_perenifolia': TEXTO,
    'epoca_floracao': TEXTO,
    'epoca_frutificacao': TEXTO,
    'altura_adulta_max_m': NUM,
    'porte_altura_classe': TEXTO,
    'diametro_copa_adulto_max_m': NUM,
    'copa_classe': TEXTO,
    'dap_adulto_max_cm': NUM,
    'altura_primeira_bifurcacao_m': TEXTO,
    'forma_copa': TEXTO,
    'faixa_serv_min_m_recomendada': NUM,
    'berco_area_min_m2_recomendada': NUM,
    'volume_solo_min_m3_recomendado': NUM,
    'compat_fiacao': TEXTO,
    'potencial_dano_calcada_1a5': INT,
    'tolerancia_sol_pleno': BOOL,
    'tolerancia_meia_sombra': BOOL,
    'tolerancia_sombra': BOOL,
    'tolerancia_seca_1a5': INT,
    'tolerancia_encharcamento_1a5': INT,
    'tolerancia_poluicao_atmosferica_1a5': INT,
    'tolerancia_compactacao_solo_1a5': INT,
    'tolerancia_ventos_fortes_1a5': INT,
    'potencial_sujeira_1a5': INT,
    'presenca_espinhos': BOOL,
    'presenca_subst_irritantes': BOOL,
    'atracao_fauna_1a5': INT,
    'tolerancia_poda_1a5': INT,
    'potencial_sombra_1a5': INT,
    'contribuicao_biodiversidade_1a5': INT,
    'ativa': BOOL,
    'dap_10a_cm': NUM,
    'dap_10a_min_cm': NUM,
    'dap_10a_max_cm': NUM,
    'altura_10a_m': NUM,
    'altura_10a_min_m': NUM,
    'altura_10a_max_m': NUM,
    'biomassa_aerea_10a_kg': NUM,
    'carbono_armazenado_10a_kg': NUM,
    'co2e_10a_kg': NUM,
    'sobrevivencia_10a_pct': NUM,
    'co2e_esperado_por_muda_10a_kg': NUM,
    'classe_bvoc': TEXTO,
    'evidencia_bvoc': TEXTO,
    'confianca_bvoc': TEXTO,
    'exibir_aviso_bvoc': BOOL,
    'dap_20a_cm': NUM,
    'dap_20a_min_cm': NUM,
    'dap_20a_max_cm': NUM,
    'altura_20a_m': NUM,
    'altura_20a_min_m': NUM,
    'altura_20a_max_m': NUM,
    'dap_30a_cm': NUM,
    'dap_30a_min_cm': NUM,
    'dap_30a_max_cm': NUM,
    'altura_30a_m': NUM,
    'altura_30a_min_m': NUM,
    'altura_30a_max_m': NUM,
}
assert len(TIPOS_TREES) == N_CAMPOS

# Colunas atualizadas pelo 02 (foto fica para o 04-imagens; id é a chave).
COLUNAS_UPSERT = [c for c in TIPOS_TREES if c not in ('id', 'foto')]

# Domínios dos CHECKs de public.trees (depois da migration 20261120000100).
DOMINIOS = {
    'origem': {'Nativa BR', 'Exótica'},
    'porte_altura_classe': {'Grande', 'Médio', 'Pequeno'},
    'copa_classe': {'Grande', 'Média', 'Pequena'},
    'compat_fiacao': {'N', 'A', 'C'},
    'classe_bvoc': {'baixo', 'moderado', 'alto', 'desconhecido', 'indeterminado'},
}
PREFIXO_DECIDUA = re.compile(r'^(Perenifólia|Decídua|Semidecídua|Variável)')
NORMALIZA_COPA = {'Médio': 'Média', 'Pequeno': 'Pequena'}

ESTADOS = {
    'publicado',
    'publicado_vinculo_documental_pendente',
    'calculado_com_modelo_publicado',
    'estimativa_ou_cenario',
    'estimativa_contextual_com_evidencia_publicada_R107',
    'legado_sem_validacao_especifica',
    'cadastro_administrativo_ou_midia',
    'sem_dado_admissivel',
}

RE_PROJECAO = re.compile(r'^(dap|altura)_(10|20|30)a(_min|_max)?_(cm|m)$')
TOLERANCIA_REL = Decimal('1e-9')
LOCALIZADOR_GENERICO = 'Consultar origem e método do campo'


class ErroCarga(Exception):
    """Divergência nas fontes: aborta sem gravar."""


# ---------------------------------------------------------------------------
# Normalização e comparação de valores
# ---------------------------------------------------------------------------

def para_decimal(v) -> Decimal | None:
    if v is None:
        return None
    if isinstance(v, bool):
        raise ErroCarga(f'booleano onde se esperava número: {v!r}')
    if isinstance(v, (int, float)):
        return Decimal(repr(v)) if isinstance(v, float) else Decimal(v)
    s = str(v).strip()
    if s == '' or s.lower() == 'null':
        return None
    try:
        return Decimal(s)
    except InvalidOperation as exc:
        raise ErroCarga(f'número inválido: {v!r}') from exc


def para_bool(v) -> bool | None:
    if v is None:
        return None
    if isinstance(v, bool):
        return v
    if isinstance(v, (int, float)) and v in (0, 1):
        return bool(v)
    s = str(v).strip().lower()
    if s in ('', 'null'):
        return None
    if s in ('1', 'true', 't', 'verdadeiro'):
        return True
    if s in ('0', 'false', 'f', 'falso'):
        return False
    raise ErroCarga(f'booleano inválido: {v!r}')


def para_texto(v) -> str | None:
    if v is None:
        return None
    s = str(v)
    if s.strip() == '':
        return None
    return s


def normalizar(v, tipo: str):
    """Valor canônico para comparar e gravar: None, bool, Decimal ou str."""
    if tipo == BOOL:
        return para_bool(v)
    if tipo in (NUM, INT, 'integer'):
        return para_decimal(v)
    return para_texto(v)


def normalizar_export(v: str, tipo: str):
    """Valor do CSV de export (NULL escrito `null`)."""
    if v == 'null':
        return None
    return normalizar(v, tipo)


def iguais(a, b) -> bool:
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, Decimal) and isinstance(b, Decimal):
        escala = max(Decimal(1), abs(a), abs(b))
        return abs(a - b) <= TOLERANCIA_REL * escala
    return a == b


# ---------------------------------------------------------------------------
# Literais SQL
# ---------------------------------------------------------------------------

def sql_texto(s: str | None) -> str:
    if s is None:
        return 'NULL'
    return "'" + s.replace("'", "''") + "'"


def sql_valor(v, tipo: str) -> str:
    if v is None:
        return f'NULL::{tipo}'
    if tipo == BOOL:
        return 'true' if v else 'false'
    if tipo in (NUM, INT, 'integer', 'bigint'):
        d = v if isinstance(v, Decimal) else Decimal(str(v))
        if tipo in (INT, 'integer', 'bigint'):
            if d != d.to_integral_value():
                raise ErroCarga(f'valor não inteiro para coluna {tipo}: {d}')
            return f'{int(d)}::{tipo}'
        txt = format(d, 'f')
        return f'{txt}::numeric'
    return sql_texto(str(v)) + '::text'


def sql_num(v) -> str:
    d = para_decimal(v)
    return 'NULL::numeric' if d is None else f'{format(d, "f")}::numeric'


# ---------------------------------------------------------------------------
# Leitura e validação das fontes
# ---------------------------------------------------------------------------

def ler_nucleo(caminho: Path) -> dict[int, dict]:
    d = json.loads(caminho.read_text(encoding='utf-8'))
    lista = d['importacao_152']
    if len(lista) != N_ESPECIES:
        raise ErroCarga(f'núcleo R111 com {len(lista)} espécies (esperado {N_ESPECIES})')
    out: dict[int, dict] = {}
    for r in lista:
        if set(r) != set(TIPOS_TREES):
            raise ErroCarga(f'ID {r.get("id")}: campos {sorted(set(r) ^ set(TIPOS_TREES))} fora do esquema')
        i = int(r['id'])
        if i in out:
            raise ErroCarga(f'ID repetido no núcleo: {i}')
        out[i] = r
    return out


def ler_export(caminho: Path) -> dict[int, dict[str, str]]:
    with caminho.open(encoding='utf-8-sig', newline='') as f:
        linhas = list(csv.DictReader(f))
    if not linhas:
        raise ErroCarga('export vazio')
    faltam = set(TIPOS_TREES) - set(linhas[0])
    if faltam:
        raise ErroCarga(f'export sem colunas: {sorted(faltam)}')
    return {int(r['id']): r for r in linhas}


def contar_linhas_csv(caminho: Path) -> int:
    with caminho.open(encoding='utf-8-sig', newline='') as f:
        return sum(1 for _ in csv.DictReader(f))


def nucleo_normalizado(nucleo: dict[int, dict]) -> tuple[dict[int, dict], Counter]:
    """Valores canônicos para gravar em trees, com a normalização de copa_classe."""
    trocas: Counter = Counter()
    out: dict[int, dict] = {}
    for i, r in nucleo.items():
        linha = {}
        for c, tipo in TIPOS_TREES.items():
            v = normalizar(r[c], tipo)
            if c == 'copa_classe' and v in NORMALIZA_COPA:
                trocas[f'{v} → {NORMALIZA_COPA[v]}'] += 1
                v = NORMALIZA_COPA[v]
            linha[c] = v
        out[i] = linha
    return out, trocas


def validar_dominios(nucleo_n: dict[int, dict]) -> Counter:
    qualificados: Counter = Counter()
    for i, r in nucleo_n.items():
        for c, permitidos in DOMINIOS.items():
            if r[c] is not None and r[c] not in permitidos:
                raise ErroCarga(f'ID {i}: {c}={r[c]!r} fora do domínio {sorted(permitidos)}')
        dp = r['decidua_perenifolia']
        if dp is not None:
            if not PREFIXO_DECIDUA.match(dp):
                raise ErroCarga(f'ID {i}: decidua_perenifolia={dp!r} fora do CHECK de prefixo')
            if dp not in ('Perenifólia', 'Decídua', 'Semidecídua'):
                qualificados[i] = 1
        for c, tipo in TIPOS_TREES.items():
            if tipo == INT and r[c] is not None and c.endswith('_1a5') and not (1 <= r[c] <= 5):
                raise ErroCarga(f'ID {i}: {c}={r[c]} fora de 1–5')
        if r['ativa'] is not True:
            raise ErroCarga(f'ID {i}: ativa={r["ativa"]!r}; o núcleo R111 só tem espécies ativas')
    return qualificados


def conferir_importacao_r107(nucleo: dict[int, dict], aba: list[dict[str, str]]) -> list[int]:
    """Aba Importacao_152 do R107 = núcleo R111, salvo as 12 fotos trocadas no R111."""
    if len(aba) != N_ESPECIES:
        raise ErroCarga(f'Importacao_152 com {len(aba)} linhas')
    fotos: list[int] = []
    for row in aba:
        i = int(Decimal(row['id']))
        if i not in nucleo:
            raise ErroCarga(f'Importacao_152: ID {i} fora do núcleo R111')
        for c, tipo in TIPOS_TREES.items():
            a = normalizar(row.get(c, ''), tipo)
            b = normalizar(nucleo[i][c], tipo)
            if not iguais(a, b):
                if c == 'foto':
                    fotos.append(i)
                else:
                    raise ErroCarga(f'Importacao_152 × R111, ID {i} {c}: {a!r} × {b!r}')
    if len(fotos) != FOTOS_TROCADAS_R111:
        raise ErroCarga(f'{len(fotos)} fotos diferem entre R107 e R111 (esperado {FOTOS_TROCADAS_R111})')
    return sorted(fotos)


def conferir_export(nucleo: dict[int, dict], export: dict[int, dict[str, str]]) -> dict:
    ativos = {i for i, r in export.items() if normalizar_export(r['ativa'], BOOL)}
    if set(nucleo) - set(export):
        raise ErroCarga(f'IDs do núcleo ausentes no banco: {sorted(set(nucleo) - set(export))}')
    if ativos != set(nucleo):
        raise ErroCarga(
            f'ativos do banco ≠ núcleo R111: só banco {sorted(ativos - set(nucleo))}, '
            f'só R111 {sorted(set(nucleo) - ativos)}'
        )
    mudancas: Counter = Counter()
    nomes: list[tuple[int, str, str]] = []
    for i, r in nucleo.items():
        for c, tipo in TIPOS_TREES.items():
            if not iguais(normalizar_export(export[i][c], tipo), normalizar(r[c], tipo)):
                mudancas[c] += 1
        if export[i]['nome_cientifico'] != r['nome_cientifico']:
            nomes.append((i, export[i]['nome_cientifico'], r['nome_cientifico']))
    return {
        'total': len(export),
        'ativos': len(ativos),
        'celulas_alteradas': sum(mudancas.values()),
        'por_campo': mudancas,
        'nomes_cientificos': nomes,
    }


def ids_referencias(texto: str) -> list[str]:
    return [p.strip() for p in re.split(r'[;,|]', texto or '') if p.strip()]


def resolver_fonte(row: dict[str, str], refs: dict[str, dict[str, str]]) -> str | None:
    partes: list[str] = []
    for rid in ids_referencias(row.get('referencias', '')):
        ref = refs.get(rid)
        if ref is None:
            partes.append(rid)
            continue
        txt = ref.get('referencia', '').strip() or rid
        url = ref.get('url', '').strip()
        partes.append(f'{txt} {url}'.strip() if url and url not in txt else txt)
    for url in [u.strip() for u in re.split(r'[\s|;]+', row.get('urls', '') or '') if u.strip()]:
        if not any(url in p for p in partes):
            partes.append(url)
    return '; '.join(partes) if partes else None


def unidade_do_campo(campo: str) -> str | None:
    if campo.endswith('_1a5'):
        return 'escala 1–5'
    for sufixo, un in (('_cm', 'cm'), ('_m2_recomendada', 'm²'), ('_m3_recomendado', 'm³'),
                       ('_m_recomendada', 'm'), ('_m', 'm'), ('_kg', 'kg'), ('_pct', '%')):
        if campo.endswith(sufixo):
            return un
    return None


def montar_proveniencia(
    nucleo: dict[int, dict],
    plan: Planilha,
) -> tuple[list[dict], Counter]:
    prov = plan.registros(ABA_PROV)
    if len(prov) != N_PROVENIENCIA:
        raise ErroCarga(f'{ABA_PROV} com {len(prov)} linhas (esperado {N_PROVENIENCIA})')
    refs = {r['ref_id']: r for r in plan.registros('Referencias')}

    quals: dict[tuple[int, str], tuple[str, dict[str, str]]] = {}
    for aba in ('Qualificacoes_R105', 'Qualificacoes_R106', 'Qualificacoes_R107'):
        for q in plan.registros(aba):
            chave = (int(Decimal(q.get('id') or q.get('ID'))), q['campo'])
            quals[chave] = (aba, q)  # a versão mais nova sobrescreve
    inventario = {
        (int(Decimal(r['id'])), r['campo']): r for r in plan.registros('Inventario_Residual_R107')
    }

    vistos: set[tuple[int, str]] = set()
    estados: Counter = Counter()
    linhas: list[dict] = []
    for r in prov:
        i, campo = int(Decimal(r['id'])), r['campo']
        if i not in nucleo:
            raise ErroCarga(f'{ABA_PROV}: ID {i} fora do núcleo')
        if campo not in TIPOS_TREES:
            raise ErroCarga(f'{ABA_PROV}: campo {campo!r} não existe em trees')
        if (i, campo) in vistos:
            raise ErroCarga(f'{ABA_PROV}: par repetido {(i, campo)}')
        vistos.add((i, campo))
        estado = r['estado'].strip()
        if estado not in ESTADOS:
            raise ErroCarga(f'{ABA_PROV}: estado {estado!r} desconhecido ({i}, {campo})')
        estados[estado] += 1
        tipo = TIPOS_TREES[campo]
        if campo != 'foto':
            a, b = normalizar(r['valor'], tipo), normalizar(nucleo[i][campo], tipo)
            if not iguais(a, b):
                raise ErroCarga(f'{ABA_PROV} × R111, ID {i} {campo}: {a!r} × {b!r}')
        if estado == 'sem_dado_admissivel' and campo != 'foto' and nucleo[i][campo] is not None:
            raise ErroCarga(f'ID {i} {campo}: sem_dado_admissivel com valor {nucleo[i][campo]!r}')

        m = RE_PROJECAO.match(campo)
        variavel = m.group(1) if m else None
        idade = int(m.group(2)) if m else None
        min_op = max_op = None
        if m and m.group(3) is None:
            sufixo = m.group(4)
            min_op = para_decimal(nucleo[i][f'{variavel}_{idade}a_min_{sufixo}'])
            max_op = para_decimal(nucleo[i][f'{variavel}_{idade}a_max_{sufixo}'])

        qualificador = observacao = acao_app = None
        localizador = para_texto(r.get('localizador'))
        if localizador == LOCALIZADOR_GENERICO:
            localizador = None
        q = quals.get((i, campo))
        if q:
            aba, qr = q
            qualificador = para_texto(qr.get('qualificador') or qr.get('condicoes'))
            observacao = para_texto(qr.get('limite'))
            localizador = para_texto(qr.get('localizador')) or localizador
            acao_app = para_texto(qr.get('uso_app'))
            if not m:
                min_op = para_decimal(qr.get('minimo')) if _e_numero(qr.get('minimo')) else min_op
                max_op = para_decimal(qr.get('maximo')) if _e_numero(qr.get('maximo')) else max_op
        inv = inventario.get((i, campo))
        if inv:
            acao_app = para_texto(inv.get('acao_app_R107')) or acao_app
            observacao = observacao or para_texto(inv.get('justificativa'))

        linhas.append({
            'tree_id': i,
            'campo': campo,
            'variavel': variavel,
            'idade_anos': idade,
            'valor_registrado': para_texto(r['valor']),
            'unidade': unidade_do_campo(campo),
            'min_operacional': min_op,
            'max_operacional': max_op,
            'origem': r['classe'].strip(),
            'confianca': para_texto(r.get('confianca')),
            'metodo': para_texto(r.get('metodo')),
            'fonte': resolver_fonte(r, refs),
            'observacao': observacao,
            'aba_origem': f'{ABA_PROV} (R107)',
            'chave_canonica': f'{i}:{campo}',
            'estado': estado,
            'classe': r['classe'].strip(),
            'referencias': para_texto(r.get('referencias')),
            'urls': para_texto(r.get('urls')),
            'url_publica': para_texto(r.get('url_publica')),
            'localizador': localizador,
            'apoio': para_texto(r.get('apoio')),
            'limite': para_texto(r.get('limite')),
            'acao': para_texto(r.get('acao')),
            'qualificador': qualificador,
            'acao_app': acao_app,
        })

    faltam = {(i, c) for i in nucleo for c in TIPOS_TREES} - vistos
    if faltam:
        raise ErroCarga(f'{ABA_PROV}: {len(faltam)} pares ausentes, ex.: {sorted(faltam)[:5]}')
    sem_inv = [k for k in inventario if k not in vistos]
    if sem_inv:
        raise ErroCarga(f'Inventario_Residual_R107 com pares fora da proveniência: {sem_inv[:5]}')
    return linhas, estados


def _e_numero(v) -> bool:
    try:
        return para_decimal(v) is not None
    except ErroCarga:
        return False


# ---------------------------------------------------------------------------
# Camadas científicas
# ---------------------------------------------------------------------------

# (aba, tabela, chave_idade, colunas [(cabeçalho da aba, coluna, tipo)])
def _cols(cabecalhos: list[str], textos: set[str], inteiros: set[str] = frozenset()) -> list[tuple[str, str, str]]:
    out = []
    for h in cabecalhos:
        col = h.lower()
        tipo = TEXTO if h in textos else ('smallint' if h in inteiros else NUM)
        out.append((h, col, tipo))
    return out


CAMADAS = [
    ('Densidade_152', 'tree_wood_density', False, _cols(
        ['especie', 'rho_g_cm3', 'metodo', 'n_medidas_ou_especies', 'doadores', 'ref_ids', 'limite'],
        {'especie', 'metodo', 'doadores', 'ref_ids', 'limite'})),
    ('Carbono_456', 'tree_carbon_scenarios', True, _cols(
        ['idade_anos', 'especie', 'DAP_cm', 'altura_m', 'rho_g_cm3', 'densidade_metodo',
         'biomassa_aerea_kg', 'fracao_C', 'carbono_kg', 'CO2e_estoque_kg',
         'sobrevivencia10_cenario_pct', 'CO2e_esperado_por_muda_kg', 'dominio_DAP', 'confianca',
         'referencias', 'limite'],
        {'especie', 'densidade_metodo', 'dominio_DAP', 'confianca', 'referencias', 'limite'},
        {'idade_anos'})),
    ('PM_456', 'tree_pm_scenarios', True, _cols(
        ['idade_anos', 'especie', 'ano_referencia', 'copa_m2', 'LAI_ref', 'grupo_central',
         'grupos_alternativos', 'PM10_kg_arvore_ano', 'PM10_min_fenologia', 'PM10_max_fenologia',
         'PM25_liquido_kg_arvore_ano', 'PM25_min_fenologia', 'PM25_max_fenologia',
         'PM25_queda_solo_R77', 'PM25_queda_ar_R77', 'metodo', 'fonte', 'uso', 'limites'],
        {'especie', 'grupo_central', 'grupos_alternativos', 'metodo', 'fonte', 'uso', 'limites'},
        {'idade_anos', 'ano_referencia'})),
    ('BVOC_152', 'tree_bvoc_factors', False, _cols(
        ['especie', 'EF_ISO_ug_composto_gDW_h', 'EF_MT_ug_composto_gDW_h',
         'soma_ISO_MT_ug_composto_gDW_h', 'MIR_ISO_gO3eq_gVOC', 'MIR_MT_generico_gO3eq_gVOC',
         'OFP_ISO_MT_ugO3eq_gDW_h', 'OFP_componente_disponivel_ugO3eq_gDW_h', 'completude',
         'natureza', 'condicoes', 'confianca', 'metodo_ISO', 'metodo_MT', 'fonte_EF', 'fonte_MIR',
         'limite'],
        {'especie', 'completude', 'natureza', 'condicoes', 'confianca', 'metodo_ISO', 'metodo_MT',
         'fonte_EF', 'fonte_MIR', 'limite'})),
    ('OFP_456', 'tree_bvoc_ofp_scenarios', True, _cols(
        ['idade_anos', 'especie', 'copa_ref_m2', 'LAI_ref_m2_m2', 'LMA_ref_gDW_m2',
         'massa_foliar_ref_gDW', 'ISO_ref_mg_arvore_h', 'MT_ref_mg_arvore_h',
         'ISO_MT_ref_mg_arvore_h', 'OFP_ISO_MT_ref_gO3eq_arvore_h',
         'OFP_MT_parcial_ref_gO3eq_arvore_h', 'OFP_cenario_min_herdado_gO3eq_h',
         'OFP_cenario_max_herdado_gO3eq_h', 'faixa_tipo', 'completude', 'uso', 'fonte_massa',
         'metodo_LMA', 'confianca', 'limites'],
        {'especie', 'faixa_tipo', 'completude', 'uso', 'fonte_massa', 'metodo_LMA', 'confianca',
         'limites'},
        {'idade_anos'})),
]

ESPERADO_CAMADA = {
    'tree_wood_density': N_ESPECIES,
    'tree_carbon_scenarios': N_ESPECIES * 3,
    'tree_pm_scenarios': N_ESPECIES * 3,
    'tree_bvoc_factors': N_ESPECIES,
    'tree_bvoc_ofp_scenarios': N_ESPECIES * 3,
}

# Carbono_456 aos 10 anos × colunas 10a de trees.
CARBONO_10A = {
    'biomassa_aerea_kg': 'biomassa_aerea_10a_kg',
    'carbono_kg': 'carbono_armazenado_10a_kg',
    'CO2e_estoque_kg': 'co2e_10a_kg',
    'sobrevivencia10_cenario_pct': 'sobrevivencia_10a_pct',
    'CO2e_esperado_por_muda_kg': 'co2e_esperado_por_muda_10a_kg',
}


def montar_camadas(nucleo: dict[int, dict], plan: Planilha, servicos: dict) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for aba, tabela, por_idade, cols in CAMADAS:
        regs = plan.registros(aba)
        if len(regs) != ESPERADO_CAMADA[tabela]:
            raise ErroCarga(f'{aba}: {len(regs)} linhas (esperado {ESPERADO_CAMADA[tabela]})')
        chaves = set()
        linhas = []
        for r in regs:
            i = int(Decimal(r['id']))
            if i not in nucleo:
                raise ErroCarga(f'{aba}: ID {i} fora do núcleo')
            idade = int(Decimal(r['idade_anos'])) if por_idade else None
            if por_idade and idade not in (10, 20, 30):
                raise ErroCarga(f'{aba}: idade {idade} inválida (ID {i})')
            chave = (i, idade)
            if chave in chaves:
                raise ErroCarga(f'{aba}: chave repetida {chave}')
            chaves.add(chave)
            linha = {'tree_id': i}
            for h, col, tipo in cols:
                linha[col] = para_texto(r.get(h)) if tipo == TEXTO else para_decimal(r.get(h))
            linhas.append(linha)
        out[tabela] = linhas

    _conferir_servicos(out, servicos)
    _conferir_carbono(out['tree_carbon_scenarios'], nucleo)
    return out


def _conferir_servicos(camadas: dict[str, list[dict]], servicos: dict) -> None:
    esp = servicos['especies']
    if len(esp) != N_ESPECIES:
        raise ErroCarga(f'JSON de serviços com {len(esp)} espécies')
    pm = {(r['tree_id'], int(r['idade_anos'])): r for r in camadas['tree_pm_scenarios']}
    ofp = {(r['tree_id'], int(r['idade_anos'])): r for r in camadas['tree_bvoc_ofp_scenarios']}
    fat = {r['tree_id']: r for r in camadas['tree_bvoc_factors']}
    comparados: Counter = Counter()

    def comparar(origem: str, json_row: dict, linha: dict) -> None:
        for k, v in json_row.items():
            col = k.lower()
            if col in ('id', 'especie', 'idade_anos') or col not in linha:
                continue
            comparados[origem] += 1
            texto = isinstance(linha[col], str) or isinstance(v, str)
            a, b = linha[col], (para_texto(v) if texto else para_decimal(v))
            if isinstance(a, str) or isinstance(b, str):
                if (a or None) != (b or None):
                    raise ErroCarga(f'serviços × {origem}, {json_row["id"]} {k}: {a!r} × {b!r}')
            elif not iguais(a, b):
                raise ErroCarga(f'serviços × {origem}, {json_row["id"]} {k}: {a} × {b}')

    for sid, e in esp.items():
        i = int(sid)
        comparar('BVOC_152', e['fatores_bvoc'], fat[i])
        for p in e['pm_cenarios']:
            linha = pm[(i, int(p['idade_anos']))]
            comparar('PM_456', p, linha)
            for kg, g in (('pm10_kg_arvore_ano', 'PM10_exibicao_g_arvore_ano'),
                          ('pm25_liquido_kg_arvore_ano', 'PM25_liquido_exibicao_g_arvore_ano')):
                exib = para_decimal(p[g])
                if not iguais(exib, linha[kg] * 1000):
                    raise ErroCarga(f'ID {i}: {g}={exib} ≠ 1000 × {kg}')
                linha[g.lower()] = exib
        for b in e['bvoc_ofp_cenarios']:
            comparar('OFP_456', b, ofp[(i, int(b['idade_anos']))])
    faltam = [k for k, v in pm.items() if 'pm10_exibicao_g_arvore_ano' not in v]
    if faltam:
        raise ErroCarga(f'PM sem valor de exibição no JSON: {faltam[:5]}')
    # Garante que a conferência comparou de fato (nomes de coluna do JSON = abas).
    minimos = {'BVOC_152': N_ESPECIES * 15, 'PM_456': N_ESPECIES * 3 * 15, 'OFP_456': N_ESPECIES * 3 * 15}
    for origem, minimo in minimos.items():
        if comparados[origem] < minimo:
            raise ErroCarga(f'conferência JSON × {origem} comparou só {comparados[origem]} valores')


def _conferir_carbono(carbono: list[dict], nucleo: dict[int, dict]) -> None:
    for r in carbono:
        if int(r['idade_anos']) != 10:
            continue
        i = r['tree_id']
        for col_aba, col_trees in CARBONO_10A.items():
            a = r[col_aba.lower()]
            b = para_decimal(nucleo[i][col_trees])
            if not iguais(a, b):
                raise ErroCarga(f'Carbono_456 10 anos × trees, ID {i} {col_trees}: {a} × {b}')


# ---------------------------------------------------------------------------
# Escrita dos SQLs
# ---------------------------------------------------------------------------

CABECALHO = """-- GERADO por scripts/r111/gerar_carga_r111.py — não editar à mão.
-- Pacote R111 do orientador (14/11/2026), base científica R107.
-- Executar com: psql -v ON_ERROR_STOP=1 -f <arquivo>
"""


def gerar_01(export: dict[int, dict[str, str]], n_prov_antiga: int) -> str:
    total = len(export)
    ativos = sum(1 for r in export.values() if normalizar_export(r['ativa'], BOOL))
    tabelas = ', '.join(f"'{t}'" for t in list(ESPERADO_CAMADA) + ['tree_images'])
    return CABECALHO + f"""-- 01 — pré-voo (só leitura). Aborta se o banco não está como no export usado no gerador.

SELECT count(*) AS arvores, count(*) FILTER (WHERE ativa) AS ativas, max(id) AS maior_id FROM public.trees;
SELECT count(*) AS proveniencia_atual, count(*) FILTER (WHERE versao_base = '{VERSAO}') AS proveniencia_r107
  FROM public.tree_value_provenance;

DO $$
DECLARE
  n int;
  t text;
BEGIN
  IF to_regclass('public.tree_images') IS NULL THEN
    RAISE EXCEPTION 'migration 20261120000100_r111_camadas_e_imagens não aplicada';
  END IF;
  SELECT count(*) INTO n FROM public.trees;
  IF n <> {total} THEN RAISE EXCEPTION 'trees tem % linhas (export: {total})', n; END IF;
  SELECT count(*) INTO n FROM public.trees WHERE ativa;
  IF n <> {ativos} THEN RAISE EXCEPTION 'trees tem % ativas (export: {ativos})', n; END IF;
  SELECT count(*) INTO n FROM public.tree_value_provenance;
  IF n <> {n_prov_antiga} THEN
    RAISE EXCEPTION 'tree_value_provenance tem % linhas (export: {n_prov_antiga}); carga R111 já aplicada?', n;
  END IF;
  IF to_regclass('public.{TABELA_ARQUIVO}') IS NOT NULL THEN
    RAISE EXCEPTION 'arquivo {TABELA_ARQUIVO} já existe: carga R111 já aplicada';
  END IF;
  FOREACH t IN ARRAY ARRAY[{tabelas}] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    IF n <> 0 THEN RAISE EXCEPTION '% já tem % linhas', t, n; END IF;
  END LOOP;
  RAISE NOTICE 'pré-voo R111: OK';
END
$$;
"""


def _values(linhas: list[str], indent: str = '    ') -> str:
    return (',\n' + indent).join(linhas)


def gerar_02(
    nucleo_n: dict[int, dict],
    export: dict[int, dict[str, str]],
    prov: list[dict],
    n_prov_antiga: int,
) -> str:
    snap = [
        f"({i}, {sql_texto(r['nome_cientifico'])}, {'true' if normalizar_export(r['ativa'], BOOL) else 'false'})"
        for i, r in sorted(export.items())
    ]
    cols = ', '.join(COLUNAS_UPSERT)
    valores = []
    for i in sorted(nucleo_n):
        r = nucleo_n[i]
        valores.append('(' + ', '.join([sql_valor(i, 'integer')] + [sql_valor(r[c], TIPOS_TREES[c]) for c in COLUNAS_UPSERT]) + ')')
    sets = ',\n    '.join(f'{c} = v.{c}' for c in COLUNAS_UPSERT)

    prov_cols = [
        ('tree_id', 'integer'), ('campo', TEXTO), ('variavel', TEXTO), ('idade_anos', 'smallint'),
        ('valor_registrado', TEXTO), ('unidade', TEXTO), ('min_operacional', NUM),
        ('max_operacional', NUM), ('origem', TEXTO), ('confianca', TEXTO), ('metodo', TEXTO),
        ('fonte', TEXTO), ('observacao', TEXTO), ('aba_origem', TEXTO), ('chave_canonica', TEXTO),
        ('estado', TEXTO), ('classe', TEXTO), ('referencias', TEXTO), ('urls', TEXTO),
        ('url_publica', TEXTO), ('localizador', TEXTO), ('apoio', TEXTO), ('limite', TEXTO),
        ('acao', TEXTO), ('qualificador', TEXTO), ('acao_app', TEXTO),
    ]
    prov_vals = []
    for p in prov:
        prov_vals.append('(' + ', '.join(sql_valor(p[c], t) for c, t in prov_cols) + f", '{VERSAO}')")
    prov_nomes = ', '.join(c for c, _ in prov_cols) + ', versao_base'

    return CABECALHO + f"""-- 02 — núcleo (152 × 62 campos; foto fica para o 04) e proveniência R107 (9.576 linhas).
-- Ordem: trava → arquiva a proveniência de 17/10 → apaga → UPSERT trees → insere R107.
-- Apagar antes do UPSERT evita que o trigger trees_mark_provenance_changed marque linhas antigas.

BEGIN;

-- Trava 1: catálogo igual ao export usado no gerador (id, nome científico, ativa).
DO $$
DECLARE
  n int;
BEGIN
  SELECT count(*) INTO n FROM (
    (SELECT id, nome_cientifico, ativa FROM public.trees
     EXCEPT
     SELECT * FROM (VALUES
    {_values(snap)}
     ) AS s(id, nome_cientifico, ativa))
    UNION ALL
    (SELECT * FROM (VALUES
    {_values(snap)}
     ) AS s(id, nome_cientifico, ativa)
     EXCEPT
     SELECT id, nome_cientifico, ativa FROM public.trees)
  ) d;
  IF n <> 0 THEN
    RAISE EXCEPTION 'catálogo difere do export em % linhas (id/nome/ativa): gere de novo com export atual', n;
  END IF;
  SELECT count(*) INTO n FROM public.tree_value_provenance;
  IF n <> {n_prov_antiga} THEN
    RAISE EXCEPTION 'tree_value_provenance tem % linhas (esperado {n_prov_antiga})', n;
  END IF;
  IF to_regclass('public.{TABELA_ARQUIVO}') IS NOT NULL THEN
    RAISE EXCEPTION 'carga R111 já aplicada ({TABELA_ARQUIVO} existe)';
  END IF;
END
$$;

-- Arquivo da proveniência de 17/10 (reversão: reinserir a partir desta tabela).
CREATE TABLE public.{TABELA_ARQUIVO} AS TABLE public.tree_value_provenance;
ALTER TABLE public.{TABELA_ARQUIVO} ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.{TABELA_ARQUIVO} IS
  'Cópia da proveniência carregada em 17/10/2026, substituída pela R107 na carga R111 (sem policies: só service role).';
DELETE FROM public.tree_value_provenance;

-- Núcleo R111: {len(nucleo_n)} espécies × {len(COLUNAS_UPSERT)} campos.
DO $$
DECLARE
  n int;
BEGIN
  UPDATE public.trees t SET
    {sets}
  FROM (VALUES
    {_values(valores)}
  ) AS v(id, {cols})
  WHERE t.id = v.id;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> {len(nucleo_n)} THEN
    RAISE EXCEPTION 'UPDATE do núcleo atingiu % linhas (esperado {len(nucleo_n)})', n;
  END IF;
END
$$;

-- Proveniência R107: {len(prov)} linhas.
INSERT INTO public.tree_value_provenance ({prov_nomes}) VALUES
    {_values(prov_vals)};

DO $$
DECLARE
  n int;
BEGIN
  SELECT count(*) INTO n FROM public.tree_value_provenance WHERE versao_base = '{VERSAO}';
  IF n <> {len(prov)} THEN RAISE EXCEPTION 'proveniência R107 com % linhas (esperado {len(prov)})', n; END IF;
  SELECT count(*) INTO n FROM public.tree_value_provenance WHERE valor_alterado_em IS NOT NULL;
  IF n <> 0 THEN RAISE EXCEPTION '% linhas novas já marcadas como alteradas', n; END IF;
  RAISE NOTICE '02 núcleo + proveniência R111: OK';
END
$$;

COMMIT;
"""


def gerar_03(camadas: dict[str, list[dict]]) -> str:
    partes = [CABECALHO, '-- 03 — camadas científicas R107 (densidade, carbono, PM, fatores BVOC, cenários BVOC/OFP).\n\nBEGIN;\n']
    tipos_extra = {'pm10_exibicao_g_arvore_ano': NUM, 'pm25_liquido_exibicao_g_arvore_ano': NUM}
    for aba, tabela, _, cols in CAMADAS:
        nomes = ['tree_id'] + [c for _, c, _ in cols]
        tipos = {'tree_id': 'integer', **{c: t for _, c, t in cols}}
        if tabela == 'tree_pm_scenarios':
            nomes += list(tipos_extra)
            tipos.update(tipos_extra)
        vals = []
        for r in sorted(camadas[tabela], key=lambda x: (x['tree_id'], x.get('idade_anos') or 0)):
            vals.append('(' + ', '.join(sql_valor(r.get(c), tipos[c]) for c in nomes) + ')')
        partes.append(
            f"-- {aba} → {tabela}: {len(vals)} linhas\n"
            f"INSERT INTO public.{tabela} ({', '.join(nomes)}) VALUES\n    {_values(vals)};\n"
        )
    checagens = '\n'.join(
        f"  SELECT count(*) INTO n FROM public.{t};\n"
        f"  IF n <> {n} THEN RAISE EXCEPTION '{t} com % linhas (esperado {n})', n; END IF;"
        for t, n in ESPERADO_CAMADA.items()
    )
    partes.append(f"""
DO $$
DECLARE
  n int;
BEGIN
{checagens}
  RAISE NOTICE '03 camadas científicas R111: OK';
END
$$;

COMMIT;
""")
    return '\n'.join(partes)


def gerar_05(n_imagens_principais: int | None, n_imagens_total: int | None, qualificados: int) -> str:
    camadas = '\n'.join(
        f"  SELECT count(*) INTO n FROM public.{t};\n"
        f"  IF n <> {n} THEN falhas := falhas || format('{t}=%s (esperado {n})', n); END IF;"
        for t, n in ESPERADO_CAMADA.items()
    )
    imagens = ''
    if n_imagens_principais is not None:
        imagens = f"""
  SELECT count(*) INTO n FROM public.tree_images WHERE papel = 'principal';
  IF n <> {n_imagens_principais} THEN falhas := falhas || format('imagens principais=%s (esperado {n_imagens_principais})', n); END IF;
  SELECT count(*) INTO n FROM public.tree_images;
  IF n <> {n_imagens_total} THEN falhas := falhas || format('imagens=%s (esperado {n_imagens_total})', n); END IF;
  SELECT count(*) INTO n FROM public.trees t
    LEFT JOIN public.tree_images i ON i.tree_id = t.id AND i.papel = 'principal'
   WHERE t.ativa AND (i.id IS NULL OR t.foto IS DISTINCT FROM i.url_web);
  IF n <> 0 THEN falhas := falhas || format('%s ativas sem foto = url_web da principal', n); END IF;
  SELECT count(*) INTO n FROM public.tree_value_provenance WHERE valor_alterado_em IS NOT NULL;
  IF n <> 0 THEN falhas := falhas || format('%s linhas de proveniência marcadas como alteradas', n); END IF;"""
    return CABECALHO + f"""-- 05 — pós-voo (só leitura). Termina com NOTICE "R111: OK" ou EXCEPTION com a lista de falhas.

SELECT estado, count(*) FROM public.tree_value_provenance GROUP BY estado ORDER BY 2 DESC;
SELECT 'trees' AS t, count(*) FILTER (WHERE ativa) AS ativas FROM public.trees
UNION ALL SELECT 'proveniencia R107', count(*) FROM public.tree_value_provenance WHERE versao_base = '{VERSAO}'
UNION ALL SELECT 'tree_wood_density', count(*) FROM public.tree_wood_density
UNION ALL SELECT 'tree_carbon_scenarios', count(*) FROM public.tree_carbon_scenarios
UNION ALL SELECT 'tree_pm_scenarios', count(*) FROM public.tree_pm_scenarios
UNION ALL SELECT 'tree_bvoc_factors', count(*) FROM public.tree_bvoc_factors
UNION ALL SELECT 'tree_bvoc_ofp_scenarios', count(*) FROM public.tree_bvoc_ofp_scenarios
UNION ALL SELECT 'tree_images', count(*) FROM public.tree_images;

DO $$
DECLARE
  n int;
  falhas text[] := ARRAY[]::text[];
BEGIN
  SELECT count(*) INTO n FROM public.trees WHERE ativa;
  IF n <> {N_ESPECIES} THEN falhas := falhas || format('ativas=%s', n); END IF;
  SELECT count(*) INTO n FROM public.tree_value_provenance WHERE versao_base = '{VERSAO}';
  IF n <> {N_PROVENIENCIA} THEN falhas := falhas || format('proveniência R107=%s', n); END IF;
  SELECT count(*) INTO n FROM public.tree_value_provenance WHERE versao_base IS DISTINCT FROM '{VERSAO}' OR estado IS NULL;
  IF n <> 0 THEN falhas := falhas || format('%s linhas de proveniência sem versão/estado R107', n); END IF;
  SELECT count(*) INTO n FROM (
    SELECT t.id FROM public.trees t
      LEFT JOIN public.tree_value_provenance p ON p.tree_id = t.id
     WHERE t.ativa GROUP BY t.id HAVING count(p.id) <> {N_CAMPOS}
  ) x;
  IF n <> 0 THEN falhas := falhas || format('%s ativas sem {N_CAMPOS} linhas de proveniência', n); END IF;
  SELECT count(*) INTO n FROM public.tree_value_provenance p JOIN public.trees t ON t.id = p.tree_id
   WHERE p.estado = 'sem_dado_admissivel' AND p.campo <> 'foto' AND (to_jsonb(t) -> p.campo) <> 'null'::jsonb;
  IF n <> 0 THEN falhas := falhas || format('%s campos sem_dado_admissivel com valor em trees', n); END IF;
  SELECT count(*) INTO n FROM public.trees WHERE ativa AND decidua_perenifolia NOT IN ('Perenifólia','Decídua','Semidecídua');
  IF n <> {qualificados} THEN falhas := falhas || format('folhagem qualificada=%s (esperado {qualificados})', n); END IF;
{camadas}
  -- Amostras do pacote (ID 10, Pterocarpus rohrii; ID 83 sem BVOC; ID 176 só MT).
  SELECT count(*) INTO n FROM public.tree_pm_scenarios
   WHERE tree_id = 10 AND idade_anos = 10 AND abs(pm10_exibicao_g_arvore_ano - 121.3407096999423) < 1e-9;
  IF n <> 1 THEN falhas := falhas || 'amostra PM10 ID 10'::text; END IF;
  SELECT count(*) INTO n FROM public.tree_bvoc_ofp_scenarios
   WHERE tree_id = 83 AND iso_ref_mg_arvore_h IS NULL AND mt_ref_mg_arvore_h IS NULL AND ofp_iso_mt_ref_go3eq_arvore_h IS NULL;
  IF n <> 3 THEN falhas := falhas || 'ID 83 deveria ter BVOC/OFP NULL nas 3 idades'::text; END IF;
  SELECT count(*) INTO n FROM public.tree_bvoc_ofp_scenarios
   WHERE tree_id = 176 AND iso_ref_mg_arvore_h IS NULL AND mt_ref_mg_arvore_h IS NOT NULL AND ofp_mt_parcial_ref_go3eq_arvore_h IS NOT NULL;
  IF n <> 3 THEN falhas := falhas || 'ID 176 deveria ter só MT nas 3 idades'::text; END IF;
{imagens}
  IF array_length(falhas, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'pós-voo R111 falhou: %', array_to_string(falhas, '; ');
  END IF;
  RAISE NOTICE 'R111: OK';
END
$$;
"""


# ---------------------------------------------------------------------------
# Imagens (04) — manifesto gerado por preparar_imagens.py
# ---------------------------------------------------------------------------

COLUNAS_MANIFESTO = [
    'tree_id', 'papel', 'tipo_visual', 'rotulo', 'titulo', 'autor', 'licenca', 'licenca_url',
    'fonte_url', 'credito', 'observacao', 'arquivo_origem', 'caminho_original', 'caminho_web',
    'sha256_original', 'sha256_web', 'largura', 'altura', 'largura_web', 'altura_web',
    'bytes_original', 'bytes_web', 'caminho_reserva', 'situacao_publicacao', 'origem_binario',
]


def ler_manifesto(caminho: Path, nucleo: dict[int, dict]) -> list[dict[str, str]]:
    with caminho.open(encoding='utf-8', newline='') as f:
        linhas = list(csv.DictReader(f))
    faltam = set(COLUNAS_MANIFESTO) - set(linhas[0] if linhas else {})
    if faltam:
        raise ErroCarga(f'manifesto sem colunas {sorted(faltam)}')
    principais = Counter(int(r['tree_id']) for r in linhas if r['papel'] == 'principal')
    if set(principais) != set(nucleo) or any(v != 1 for v in principais.values()):
        raise ErroCarga('manifesto não tem exatamente 1 imagem principal por espécie do núcleo')
    for r in linhas:
        if not re.fullmatch(r'[0-9a-f]{64}', r['sha256_original']) or not re.fullmatch(r'[0-9a-f]{64}', r['sha256_web']):
            raise ErroCarga(f'hash inválido no manifesto: {r["arquivo_origem"]}')
    return linhas


def gerar_04(manifesto: list[dict[str, str]]) -> str:
    cols_txt = ['papel', 'tipo_visual', 'rotulo', 'titulo', 'autor', 'licenca', 'licenca_url',
                'fonte_url', 'credito', 'observacao', 'arquivo_origem']
    vals = []
    for r in sorted(manifesto, key=lambda x: (int(x['tree_id']), x['papel'] != 'principal', x['arquivo_origem'])):
        reserva = (f"(:'storage_base' || '/' || {sql_texto(r['caminho_reserva'])})"
                   if r['caminho_reserva'] else 'NULL::text')
        partes = [sql_valor(int(r['tree_id']), 'integer')]
        partes += [sql_valor(para_texto(r[c]), TEXTO) for c in cols_txt]
        partes += [
            f"(:'storage_base' || '/' || {sql_texto(r['caminho_original'])})",
            f"(:'storage_base' || '/' || {sql_texto(r['caminho_web'])})",
            sql_texto(r['sha256_original']), sql_texto(r['sha256_web']),
        ]
        partes += [sql_valor(para_decimal(r[c]), 'integer') for c in ('largura', 'altura', 'largura_web', 'altura_web')]
        partes += [sql_valor(para_decimal(r[c]), 'bigint') for c in ('bytes_original', 'bytes_web')]
        partes += [reserva, sql_valor(para_texto(r['situacao_publicacao']), TEXTO),
                   sql_valor(para_texto(r['origem_binario']), TEXTO)]
        vals.append('(' + ', '.join(partes) + ')')
    n_princ = sum(1 for r in manifesto if r['papel'] == 'principal')
    return CABECALHO + f"""-- 04 — imagens: {len(vals)} linhas em tree_images ({n_princ} principais) e trees.foto = cópia web.
-- Exige a variável psql storage_base = URL pública do bucket, sem barra final, ex.:
--   -v storage_base=http://127.0.0.1:54321/storage/v1/object/public/tree-images
--   -v storage_base=https://api.planteicerto.com.br/storage/v1/object/public/tree-images
-- Rodar só depois de enviar_imagens.py ter conferido HTTP 200 + SHA-256 de todos os arquivos.

\\if :{{?storage_base}}
\\else
  \\echo 'defina -v storage_base=<URL pública do bucket tree-images>'
  \\quit 3
\\endif

BEGIN;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.tree_images) <> 0 THEN
    RAISE EXCEPTION 'tree_images já tem linhas: 04 já aplicado?';
  END IF;
  IF (SELECT count(*) FROM public.tree_value_provenance WHERE versao_base = '{VERSAO}') <> {N_PROVENIENCIA} THEN
    RAISE EXCEPTION 'rode o 02 antes do 04';
  END IF;
END
$$;

INSERT INTO public.tree_images (
  tree_id, {', '.join(cols_txt)}, url_original, url_web, sha256_original, sha256_web,
  largura, altura, largura_web, altura_web, bytes_original, bytes_web,
  url_reserva, situacao_publicacao, origem_binario
) VALUES
    {_values(vals)};

UPDATE public.trees t SET foto = i.url_web
  FROM public.tree_images i
 WHERE i.tree_id = t.id AND i.papel = 'principal';

-- Hospedar a imagem não muda o dado científico: limpa a marca do trigger no campo foto.
UPDATE public.tree_value_provenance SET valor_alterado_em = NULL
 WHERE campo = 'foto' AND versao_base = '{VERSAO}';

DO $$
DECLARE
  n int;
BEGIN
  SELECT count(*) INTO n FROM public.tree_images WHERE papel = 'principal';
  IF n <> {n_princ} THEN RAISE EXCEPTION 'principais=% (esperado {n_princ})', n; END IF;
  SELECT count(*) INTO n FROM public.trees t JOIN public.tree_images i ON i.tree_id = t.id AND i.papel = 'principal'
   WHERE t.foto = i.url_web AND t.foto LIKE 'http%';
  IF n <> {n_princ} THEN RAISE EXCEPTION 'foto atualizada em % espécies (esperado {n_princ})', n; END IF;
  RAISE NOTICE '04 imagens R111: OK';
END
$$;

COMMIT;
"""


# ---------------------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--pacote', required=True, type=Path)
    ap.add_argument('--export', required=True, type=Path)
    ap.add_argument('--export-proveniencia', required=True, type=Path)
    ap.add_argument('--manifesto-imagens', type=Path)
    ap.add_argument('--saida', required=True, type=Path)
    args = ap.parse_args(argv)

    try:
        nucleo = ler_nucleo(args.pacote / ARQ_NUCLEO)
        plan = Planilha(str(args.pacote / ARQ_XLSX))
        servicos = json.loads((args.pacote / ARQ_SERVICOS).read_text(encoding='utf-8'))
        export = ler_export(args.export)
        n_prov_antiga = contar_linhas_csv(args.export_proveniencia)

        fotos_r111 = conferir_importacao_r107(nucleo, plan.registros('Importacao_152'))
        nucleo_n, trocas_copa = nucleo_normalizado(nucleo)
        qualificados = validar_dominios(nucleo_n)
        resumo_export = conferir_export(nucleo, export)
        prov, estados = montar_proveniencia(nucleo, plan)
        camadas = montar_camadas(nucleo, plan, servicos)
        manifesto = ler_manifesto(args.manifesto_imagens, nucleo) if args.manifesto_imagens else None
    except ErroCarga as exc:
        print(f'ERRO: {exc}', file=sys.stderr)
        return 1

    args.saida.mkdir(parents=True, exist_ok=True)
    (args.saida / '01-preflight.sql').write_text(gerar_01(export, n_prov_antiga), encoding='utf-8')
    (args.saida / '02-nucleo-e-proveniencia.sql').write_text(
        gerar_02(nucleo_n, export, prov, n_prov_antiga), encoding='utf-8')
    (args.saida / '03-camadas-cientificas.sql').write_text(gerar_03(camadas), encoding='utf-8')
    n_princ = n_total = None
    if manifesto is not None:
        (args.saida / '04-imagens.sql').write_text(gerar_04(manifesto), encoding='utf-8')
        n_princ = sum(1 for r in manifesto if r['papel'] == 'principal')
        n_total = len(manifesto)
    (args.saida / '05-posflight.sql').write_text(
        gerar_05(n_princ, n_total, len(qualificados)), encoding='utf-8')

    print(f'núcleo: {len(nucleo)} espécies × {N_CAMPOS} campos; fotos trocadas no R111: {fotos_r111}')
    print(f'banco (export): {resumo_export["total"]} linhas, {resumo_export["ativos"]} ativas; '
          f'células que mudam: {resumo_export["celulas_alteradas"]}')
    for i, antes, depois in resumo_export['nomes_cientificos']:
        print(f'  nome científico ID {i}: {antes!r} → {depois!r}')
    print(f'normalização copa_classe: {dict(trocas_copa)}')
    print(f'folhagem qualificada (texto R107): IDs {sorted(qualificados)}')
    print(f'proveniência: {len(prov)} linhas; estados {dict(estados)}')
    print('camadas: ' + ', '.join(f'{t}={len(v)}' for t, v in camadas.items()))
    if manifesto is not None:
        print(f'imagens: {n_total} linhas, {n_princ} principais')
    print('divergencias=0')
    return 0


if __name__ == '__main__':
    sys.exit(main())
