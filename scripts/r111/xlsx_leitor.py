"""Leitor mínimo de .xlsx só com a biblioteca padrão (zipfile + ElementTree).

Devolve as linhas de uma aba como listas de strings, na ordem das colunas,
preenchendo células vazias com ''. Números saem como o texto gravado no XML
(sem arredondar). Não avalia fórmulas: usa o valor em cache da célula.
Roda com `python3 -I` (sem openpyxl nem site-packages do usuário).
"""

from __future__ import annotations

import re
import zipfile
import xml.etree.ElementTree as ET
from typing import Iterator

_M = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
_R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'


def _col_idx(ref: str) -> int:
    letras = re.match(r'[A-Z]+', ref).group(0)
    n = 0
    for ch in letras:
        n = n * 26 + (ord(ch) - 64)
    return n - 1


class Planilha:
    def __init__(self, caminho: str):
        self._z = zipfile.ZipFile(caminho)
        wb = ET.fromstring(self._z.read('xl/workbook.xml'))
        rels = ET.fromstring(self._z.read('xl/_rels/workbook.xml.rels'))
        alvo = {e.get('Id'): e.get('Target') for e in rels}
        self._abas: dict[str, str] = {}
        for s in wb.iter(_M + 'sheet'):
            p = alvo[s.get(_R + 'id')].lstrip('/')
            self._abas[s.get('name')] = p if p.startswith('xl/') else 'xl/' + p
        try:
            sst = ET.fromstring(self._z.read('xl/sharedStrings.xml'))
            self._sst = [''.join(t.text or '' for t in si.iter(_M + 't')) for si in sst.iter(_M + 'si')]
        except KeyError:
            self._sst = []

    @property
    def abas(self) -> list[str]:
        return list(self._abas)

    def linhas(self, aba: str) -> Iterator[list[str]]:
        for _, el in ET.iterparse(self._z.open(self._abas[aba])):
            if el.tag != _M + 'row':
                continue
            linha: list[str] = []
            for c in el.findall(_M + 'c'):
                i = _col_idx(c.get('r'))
                while len(linha) < i:
                    linha.append('')
                t = c.get('t')
                v = c.find(_M + 'v')
                if t == 's' and v is not None:
                    val = self._sst[int(v.text)]
                elif t == 'inlineStr':
                    val = ''.join(x.text or '' for x in c.iter(_M + 't'))
                else:
                    val = v.text if v is not None and v.text is not None else ''
                linha.append(val)
            el.clear()
            yield linha

    def registros(self, aba: str) -> list[dict[str, str]]:
        """Primeira linha = cabeçalho; demais viram dicts (linhas totalmente vazias são puladas)."""
        it = self.linhas(aba)
        cab = next(it)
        out = []
        for ln in it:
            if not any(x.strip() for x in ln):
                continue
            ln = ln + [''] * (len(cab) - len(ln))
            out.append({cab[i]: ln[i] for i in range(len(cab)) if cab[i]})
        return out
