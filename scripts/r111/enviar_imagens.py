#!/usr/bin/env python3
"""
Envia as imagens preparadas por preparar_imagens.py ao bucket tree-images e confere cada uma.

Para cada arquivo do manifesto (original e cópia web):
  1. POST {SUPABASE_URL}/storage/v1/object/tree-images/<caminho> com x-upsert: true
     (REST do Storage; o endpoint S3 do self-hosted tem bug de assinatura — INFRAESTRUTURA.md);
  2. GET da URL pública {SUPABASE_URL}/storage/v1/object/public/tree-images/<caminho>;
  3. confere HTTP 200 e SHA-256 do corpo baixado contra o manifesto.
Grava relatorio_imagens_<ambiente>.csv na pasta das imagens. Sai com 1 se algum arquivo falhar.

A chave service role vem SÓ da variável de ambiente SUPABASE_SERVICE_ROLE_KEY (nunca por
argumento, nunca impressa). Imagens antigas do bucket não são tocadas: tudo vai para r111/.

Uso:
  SUPABASE_SERVICE_ROLE_KEY=... python3 -I scripts/r111/enviar_imagens.py \\
      --pasta docs/r111/imagens/hospedar --supabase-url http://127.0.0.1:54321 --ambiente local
  [--so-conferir]  pula o envio e só confere as URLs públicas
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import os
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BUCKET = 'tree-images'
TIPOS = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp'}
UA = 'PlanteiCerto-r111-upload/1.0'


def _req(url: str, metodo: str = 'GET', dados: bytes | None = None, cab: dict | None = None,
         tentativas: int = 3) -> tuple[int, bytes]:
    for n in range(tentativas):
        req = urllib.request.Request(url, data=dados, method=metodo, headers={'User-Agent': UA, **(cab or {})})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            if e.code < 500 or n == tentativas - 1:
                return e.code, e.read()
        except urllib.error.URLError:
            if n == tentativas - 1:
                raise
        time.sleep(1.5 * (n + 1))
    raise RuntimeError('inalcançável')


def enviar(base: str, chave: str, pasta: Path, caminho: str) -> tuple[int, str]:
    arq = pasta / caminho
    status, corpo = _req(
        f'{base}/storage/v1/object/{BUCKET}/{urllib.request.quote(caminho)}', 'POST', arq.read_bytes(),
        {'Authorization': f'Bearer {chave}', 'apikey': chave, 'x-upsert': 'true',
         'Content-Type': TIPOS.get(arq.suffix.lower(), 'application/octet-stream'),
         'Cache-Control': 'max-age=31536000'},
    )
    return status, corpo[:200].decode('utf-8', 'replace') if status >= 300 else ''


def conferir(base: str, caminho: str, sha: str) -> tuple[int, bool, str]:
    url = f'{base}/storage/v1/object/public/{BUCKET}/{urllib.request.quote(caminho)}'
    status, corpo = _req(url)
    return status, status == 200 and hashlib.sha256(corpo).hexdigest() == sha, url


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--pasta', required=True, type=Path)
    ap.add_argument('--supabase-url', required=True)
    ap.add_argument('--ambiente', required=True)
    ap.add_argument('--so-conferir', action='store_true')
    ap.add_argument('--paralelo', type=int, default=6)
    args = ap.parse_args(argv)
    base = args.supabase_url.rstrip('/')
    chave = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '')
    if not args.so_conferir and not chave:
        print('ERRO: defina SUPABASE_SERVICE_ROLE_KEY no ambiente', file=sys.stderr)
        return 2

    with (args.pasta / 'manifesto_imagens.csv').open(encoding='utf-8', newline='') as f:
        manifesto = list(csv.DictReader(f))
    arquivos: dict[str, str] = {}
    for r in manifesto:
        arquivos[r['caminho_original']] = r['sha256_original']
        arquivos[r['caminho_web']] = r['sha256_web']

    def tarefa(item: tuple[str, str]) -> dict:
        caminho, sha = item
        envio, erro = (0, '') if args.so_conferir else enviar(base, chave, args.pasta, caminho)
        if envio not in (0, 200):
            return {'caminho': caminho, 'envio': envio, 'http': '', 'sha_ok': False, 'url': '', 'erro': erro}
        http, ok, url = conferir(base, caminho, sha)
        return {'caminho': caminho, 'envio': envio, 'http': http, 'sha_ok': ok, 'url': url, 'erro': ''}

    with ThreadPoolExecutor(max_workers=args.paralelo) as ex:
        resultados = {r['caminho']: r for r in ex.map(tarefa, sorted(arquivos.items()))}

    saida = args.pasta / f'relatorio_imagens_{args.ambiente}.csv'
    campos = ['tree_id', 'papel', 'tipo_visual', 'arquivo_origem', 'versao', 'caminho', 'url', 'http',
              'sha256', 'sha_ok', 'envio', 'erro']
    with saida.open('w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=campos)
        w.writeheader()
        for r in manifesto:
            for versao in ('original', 'web'):
                c = r[f'caminho_{versao}']
                res = resultados[c]
                w.writerow({'tree_id': r['tree_id'], 'papel': r['papel'], 'tipo_visual': r['tipo_visual'],
                            'arquivo_origem': r['arquivo_origem'], 'versao': versao, 'caminho': c,
                            'url': res['url'], 'http': res['http'], 'sha256': r[f'sha256_{versao}'],
                            'sha_ok': res['sha_ok'], 'envio': res['envio'], 'erro': res['erro']})

    falhas = [r for r in resultados.values() if not r['sha_ok']]
    print(f'arquivos: {len(resultados)}; OK: {len(resultados) - len(falhas)}; falhas: {len(falhas)}')
    for r in falhas[:10]:
        print(f"  FALHA {r['caminho']}: envio={r['envio']} http={r['http']} {r['erro']}")
    print(f'relatório: {saida}')
    return 1 if falhas else 0


if __name__ == '__main__':
    sys.exit(main())
