#!/usr/bin/env python3
"""
Monta a planilha de aceite R111 (uma linha por espécie) pedida pelo orientador no passo 9:
id, foto efetiva (URL), tipo, rótulo, crédito, licença, fonte, hashes, status HTTP, resultado da
importação e contagens por espécie (campos alterados, proveniência, cenários de serviços).

Entradas (todas CSV, NULL escrito `null` nos exports do banco):
  --manifesto     manifesto_imagens.csv (preparar_imagens.py)
  --http          relatorio_imagens_<ambiente>.csv (enviar_imagens.py)
  --antes         export de trees antes da carga
  --depois        export de trees depois da carga
  --contagens     CSV de `scripts/r111/contagens_por_especie.sql` (tree_id, proveniencia, pm, bvoc, fatores, densidade, carbono)
  --saida         CSV de saída (UTF-8 com BOM, abre direto no Excel)

Uso: python3 -I scripts/r111/relatorio_qa.py --manifesto ... --http ... --antes ... --depois ... --contagens ... --saida ...
"""

from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gerar_carga_r111 import TIPOS_TREES, iguais, normalizar_export  # noqa: E402

ESPERADO = {'proveniencia': 63, 'pm': 3, 'bvoc': 3, 'fatores': 1, 'densidade': 1, 'carbono': 3}


def ler(p: Path) -> list[dict[str, str]]:
    with p.open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for a in ('--manifesto', '--http', '--antes', '--depois', '--contagens', '--saida'):
        ap.add_argument(a, required=True, type=Path)
    args = ap.parse_args(argv)

    principais = {int(r['tree_id']): r for r in ler(args.manifesto) if r['papel'] == 'principal'}
    http = {(r['caminho'], r['versao']): r for r in ler(args.http)}
    antes = {int(r['id']): r for r in ler(args.antes)}
    depois = {int(r['id']): r for r in ler(args.depois)}
    contagens = {int(r['tree_id']): r for r in ler(args.contagens)}

    linhas = []
    problemas = 0
    for i in sorted(principais):
        m = principais[i]
        d = depois[i]
        a = antes.get(i, {})
        alterados = [c for c, t in TIPOS_TREES.items()
                     if c != 'foto' and a and not iguais(normalizar_export(a[c], t), normalizar_export(d[c], t))]
        h_web = http.get((m['caminho_web'], 'web'), {})
        h_orig = http.get((m['caminho_original'], 'original'), {})
        cont = contagens.get(i, {})
        faltas = [f'{k}={cont.get(k, 0)}' for k, v in ESPERADO.items() if int(cont.get(k, 0) or 0) != v]
        foto_ok = d['foto'] == h_web.get('url')
        ok = (not faltas and foto_ok and h_web.get('sha_ok') == 'True' and h_orig.get('sha_ok') == 'True'
              and d['ativa'] in ('t', 'true'))
        problemas += 0 if ok else 1
        linhas.append({
            'id': i,
            'nome_popular': d['nome_popular'],
            'nome_cientifico': d['nome_cientifico'],
            'tipo_visual': m['tipo_visual'],
            'rotulo_exibido': m['rotulo'] if m['tipo_visual'] != 'principal_R107' else '(foto da árvore, sem rótulo)',
            'autor': m['autor'],
            'licenca': m['licenca'],
            'licenca_url': m['licenca_url'],
            'fonte': m['fonte_url'],
            'credito': m['credito'],
            'foto_efetiva_url': d['foto'],
            'url_original': h_orig.get('url', ''),
            'sha256_original': m['sha256_original'],
            'sha256_exibida': m['sha256_web'],
            'http_exibida': h_web.get('http', ''),
            'http_original': h_orig.get('http', ''),
            'hash_conferido': 'sim' if h_web.get('sha_ok') == 'True' and h_orig.get('sha_ok') == 'True' else 'NÃO',
            'campos_alterados_vs_antes': len(alterados),
            'campos_alterados': '; '.join(alterados),
            'linhas_proveniencia': cont.get('proveniencia', ''),
            'cenarios_pm': cont.get('pm', ''),
            'cenarios_bvoc_ofp': cont.get('bvoc', ''),
            'fatores_bvoc': cont.get('fatores', ''),
            'densidade': cont.get('densidade', ''),
            'cenarios_carbono': cont.get('carbono', ''),
            'resultado_importacao': 'OK' if ok else 'VERIFICAR: ' + ', '.join(faltas + ([] if foto_ok else ['foto≠url_web'])),
        })

    args.saida.parent.mkdir(parents=True, exist_ok=True)
    with args.saida.open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(linhas[0]))
        w.writeheader()
        w.writerows(linhas)
    print(f'{len(linhas)} espécies; com problema: {problemas}; saída: {args.saida}')
    return 1 if problemas else 0


if __name__ == '__main__':
    sys.exit(main())
