#!/usr/bin/env python3
"""
Prepara as imagens do pacote R111 para hospedagem no bucket tree-images.

Entradas:
  --fonte    pasta onde os 3 ZIPs R105 e o ZIP R109 foram extraídos (preservando subpastas):
             Manifesto_223_Arquivos_R105.csv, Imagens_R95/..., Imagens_R104/..., Imagens_R105/...,
             Imagens_R109/ilustracoes/...
  --extras   pasta com os 2 JPEGs baixados do Commons (Esenbeckia_leiocarpa.jpg, PauPereirabotanico.jpg)
  --pacote   pasta do pacote R111 (02_VISUAIS/Mapa_Visual_152_R111.csv,
             02_VISUAIS/Plantei_Certo_Catalogo_Visual_R111.json, 02_VISUAIS/R111_Delta_Unico_Foto.csv,
             03_MANUAL_E_VALIDACAO/MANIFESTO_SHA256_R111.txt, 01_DADOS/...R107...xlsx)
  --saida    pasta de saída: original/<caminho>, web/<caminho>.jpg e manifesto_imagens.csv

Regras:
  - O original é copiado sem alteração; o SHA-256 tem de bater com o manifesto R105 (fotos)
    ou com o MANIFESTO_SHA256_R111 (ilustrações). Os 2 do Commons não têm hash prévio.
  - A cópia web tem no máximo 1200 px no maior lado, em JPEG (sips, macOS). Imagem JPEG
    que já cabe em 1200 px é copiada igual (mesmo hash).
  - Uma linha principal por espécie (152), conforme o mapa visual R111; secundárias R105
    que não viraram principal entram com papel 'secundaria'.
Qualquer arquivo faltando, hash divergente ou espécie sem imagem aborta com exit 1.

Uso: python3 -I scripts/r111/preparar_imagens.py --fonte ... --extras ... --pacote ... --saida ...
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from xlsx_leitor import Planilha  # noqa: E402

LADO_WEB = 1200
QUALIDADE_WEB = '75'
PREFIXO_STORAGE = 'r111'
ROTULO_SECUNDARIA = 'Imagem secundária — detalhe botânico (não representa a árvore inteira)'
EXTRAS = {
    'https://upload.wikimedia.org/wikipedia/commons/f/f3/Esenbeckia_leiocarpa.jpg': 'Esenbeckia_leiocarpa.jpg',
    'https://upload.wikimedia.org/wikipedia/commons/e/e3/PauPereirabotanico.jpg': 'PauPereirabotanico.jpg',
}
# Autor e licença dos 2 do Commons (mapa visual R111 / R111_Delta_Unico_Foto.csv).
META_EXTRAS = {
    142: {'autor': 'João de Deus Medeiros', 'licenca': 'CC BY 2.0',
          'licenca_url': 'https://creativecommons.org/licenses/by/2.0/'},
    187: {'autor': 'Mauroguanandi', 'licenca': 'Domínio público (PD-self)', 'licenca_url': None},
}

COLUNAS = [
    'tree_id', 'papel', 'tipo_visual', 'rotulo', 'titulo', 'autor', 'licenca', 'licenca_url',
    'fonte_url', 'credito', 'observacao', 'arquivo_origem', 'caminho_original', 'caminho_web',
    'sha256_original', 'sha256_web', 'largura', 'altura', 'largura_web', 'altura_web',
    'bytes_original', 'bytes_web', 'caminho_reserva', 'situacao_publicacao', 'origem_binario',
]


class ErroImagem(Exception):
    pass


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open('rb') as f:
        for bloco in iter(lambda: f.read(1 << 20), b''):
            h.update(bloco)
    return h.hexdigest()


def dimensoes(p: Path) -> tuple[int, int]:
    out = subprocess.run(['sips', '-g', 'pixelWidth', '-g', 'pixelHeight', str(p)],
                         check=True, capture_output=True, text=True).stdout
    vals = {}
    for linha in out.splitlines():
        linha = linha.strip()
        if linha.startswith('pixelWidth:') or linha.startswith('pixelHeight:'):
            k, v = linha.split(':')
            vals[k] = int(v)
    return vals['pixelWidth'], vals['pixelHeight']


def caminho_web(rel: str) -> str:
    return str(Path(rel).with_suffix('.jpg'))


def gerar_web(origem: Path, destino: Path) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)
    w, h = dimensoes(origem)
    jpeg = origem.suffix.lower() in ('.jpg', '.jpeg')
    cmd = ['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', QUALIDADE_WEB]
    if max(w, h) > LADO_WEB:
        cmd += ['-Z', str(LADO_WEB)]
    cmd += [str(origem), '--out', str(destino)]
    subprocess.run(cmd, check=True, capture_output=True)
    # JPEG que já cabe no lado máximo: fica o menor entre o original e a recodificação.
    if jpeg and max(w, h) <= LADO_WEB and destino.stat().st_size >= origem.stat().st_size:
        shutil.copyfile(origem, destino)


def ler_csv(p: Path, delim: str = ',') -> list[dict[str, str]]:
    with p.open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f, delimiter=delim))


def montar(args) -> list[dict]:
    fonte, extras, pacote = args.fonte, args.extras, args.pacote
    manifesto = ler_csv(fonte / 'Manifesto_223_Arquivos_R105.csv')
    if len(manifesto) != 223:
        raise ErroImagem(f'manifesto R105 com {len(manifesto)} arquivos (esperado 223)')
    por_arquivo = {m['arquivo']: m for m in manifesto}
    principais_r105 = {int(m['id']): m for m in manifesto if m['papel'] == 'principal'}
    if len(principais_r105) != 140:
        raise ErroImagem(f'{len(principais_r105)} principais no manifesto R105 (esperado 140)')

    mapa = ler_csv(pacote / '02_VISUAIS/Mapa_Visual_152_R111.csv', ';')
    if len(mapa) != 152:
        raise ErroImagem(f'mapa visual com {len(mapa)} linhas')
    catalogo = {
        int(r['id']): r for r in json.loads(
            (pacote / '02_VISUAIS/Plantei_Certo_Catalogo_Visual_R111.json').read_text(encoding='utf-8')
        )['registros_fallback']
    }
    delta = {int(r['id']): r for r in ler_csv(pacote / '02_VISUAIS/R111_Delta_Unico_Foto.csv')}
    hashes_r111 = {}
    for linha in (pacote / '03_MANUAL_E_VALIDACAO/MANIFESTO_SHA256_R111.txt').read_text(encoding='utf-8').splitlines():
        partes = linha.split()
        if len(partes) == 2:
            hashes_r111[Path(partes[1]).name] = partes[0]
    imagens152 = {
        int(r['id']): r for r in Planilha(
            str(pacote / '01_DADOS/Plantei_Certo_FINAL_152_R107_20261112.xlsx')
        ).registros('Imagens_152')
    }

    linhas: list[dict] = []
    usados_como_principal: set[str] = set()

    for m in mapa:
        i = int(m['id'])
        final = m['foto_final_R111'].strip()
        tipo = m['tipo_visual'].strip()
        base = {
            'tree_id': i, 'papel': 'principal', 'tipo_visual': tipo,
            'rotulo': m['rotulo_app'].strip(),
            'situacao_publicacao': m['situacao_publicacao'].strip(),
            'origem_binario': m['origem_binario'].strip(),
            'caminho_reserva': '',
        }
        if tipo == 'principal_R107':
            e = principais_r105.get(i)
            if e is None:
                raise ErroImagem(f'ID {i}: principal_R107 sem arquivo no manifesto R105')
            arq = e['arquivo']
            esperado = e['sha256']
            base.update({
                'autor': e['autor'], 'licenca': e['licenca'], 'licenca_url': e['url_licenca'],
                'fonte_url': e['fonte'], 'observacao': e['observacao'],
                'titulo': imagens152.get(i, {}).get('titulo', ''),
                'credito': f"Foto: {e['autor']} — {e['licenca']}",
            })
            origem = fonte / arq
        elif final in por_arquivo:
            e = por_arquivo.get(final)
            if e is None:
                raise ErroImagem(f'ID {i}: {final} fora do manifesto R105')
            arq, esperado, origem = final, e['sha256'], fonte / final
            base.update({
                'autor': e['autor'], 'licenca': e['licenca'], 'licenca_url': e['url_licenca'],
                'fonte_url': m['fonte'].strip() or e['fonte'], 'credito': m['credito'].strip(),
                'observacao': catalogo.get(i, {}).get('limitacoes', '') or e['observacao'],
                'titulo': '',
            })
        elif final.startswith('Imagens_R109/ilustracoes/'):
            nome = Path(final).name
            arq, esperado, origem = final, hashes_r111.get(nome), fonte / final
            if esperado is None:
                raise ErroImagem(f'ID {i}: ilustração {nome} sem hash no MANIFESTO_SHA256_R111')
            base.update({
                'autor': '', 'licenca': m['licenca'].strip(), 'licenca_url': '',
                'fonte_url': m['fonte'].strip(), 'credito': m['credito'].strip(),
                'observacao': catalogo.get(i, {}).get('limitacoes', ''), 'titulo': '',
            })
        elif final in EXTRAS:
            nome = EXTRAS[final]
            arq, esperado, origem = f'commons/{nome}', None, extras / nome
            meta = META_EXTRAS[i]
            base.update({
                'autor': meta['autor'], 'licenca': meta['licenca'], 'licenca_url': meta['licenca_url'] or '',
                'fonte_url': m['fonte'].strip(), 'credito': m['credito'].strip(),
                'observacao': catalogo.get(i, {}).get('limitacoes', ''), 'titulo': '',
            })
            reserva = (catalogo.get(i, {}).get('fallback_secundario') or
                       delta.get(i, {}).get('imagem_reserva') or '').strip()
            if reserva:
                if reserva not in por_arquivo:
                    raise ErroImagem(f'ID {i}: reserva {reserva} fora do manifesto R105')
                base['caminho_reserva'] = f'{PREFIXO_STORAGE}/web/{caminho_web(reserva)}'
        else:
            raise ErroImagem(f'ID {i}: foto_final_R111 não reconhecida: {final!r}')

        if not origem.is_file():
            raise ErroImagem(f'ID {i}: arquivo ausente {origem}')
        base['arquivo_origem'] = arq
        base['_origem'] = origem
        base['_sha_esperado'] = esperado
        usados_como_principal.add(arq)
        linhas.append(base)

    for e in manifesto:
        if e['papel'] != 'secundaria' or e['arquivo'] in usados_como_principal:
            continue
        linhas.append({
            'tree_id': int(e['id']), 'papel': 'secundaria', 'tipo_visual': 'secundaria_R105',
            'rotulo': ROTULO_SECUNDARIA, 'titulo': '', 'autor': e['autor'], 'licenca': e['licenca'],
            'licenca_url': e['url_licenca'], 'fonte_url': e['fonte'],
            'credito': f"Foto: {e['autor']} — {e['licenca']}", 'observacao': e['observacao'],
            'arquivo_origem': e['arquivo'], 'caminho_reserva': '', 'situacao_publicacao': '',
            'origem_binario': 'R105 Fotos partes 1-3', '_origem': fonte / e['arquivo'],
            '_sha_esperado': e['sha256'],
        })

    ids = {l['tree_id'] for l in linhas if l['papel'] == 'principal'}
    if len(ids) != 152:
        raise ErroImagem(f'{len(ids)} espécies com imagem principal (esperado 152)')
    return linhas


def processar(linhas: list[dict], saida: Path) -> None:
    feitos: dict[str, dict] = {}
    for l in linhas:
        arq = l['arquivo_origem']
        if arq not in feitos:
            origem: Path = l['_origem']
            h = sha256(origem)
            if l['_sha_esperado'] and h != l['_sha_esperado']:
                raise ErroImagem(f'SHA-256 divergente em {arq}: {h} × {l["_sha_esperado"]}')
            rel_orig = f'{PREFIXO_STORAGE}/original/{arq}'
            rel_web = f'{PREFIXO_STORAGE}/web/{caminho_web(arq)}'
            dst_orig = saida / rel_orig
            dst_orig.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(origem, dst_orig)
            dst_web = saida / rel_web
            gerar_web(dst_orig, dst_web)
            w, hgt = dimensoes(dst_orig)
            ww, hw = dimensoes(dst_web)
            feitos[arq] = {
                'caminho_original': rel_orig, 'caminho_web': rel_web,
                'sha256_original': h, 'sha256_web': sha256(dst_web),
                'largura': w, 'altura': hgt, 'largura_web': ww, 'altura_web': hw,
                'bytes_original': dst_orig.stat().st_size, 'bytes_web': dst_web.stat().st_size,
            }
        l.update(feitos[arq])


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for a in ('--fonte', '--extras', '--pacote', '--saida'):
        ap.add_argument(a, required=True, type=Path)
    args = ap.parse_args(argv)
    try:
        linhas = montar(args)
        processar(linhas, args.saida)
    except ErroImagem as exc:
        print(f'ERRO: {exc}', file=sys.stderr)
        return 1

    args.saida.mkdir(parents=True, exist_ok=True)
    with (args.saida / 'manifesto_imagens.csv').open('w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=COLUNAS, extrasaction='ignore')
        w.writeheader()
        for l in sorted(linhas, key=lambda x: (x['tree_id'], x['papel'] != 'principal', x['arquivo_origem'])):
            w.writerow({k: ('' if l.get(k) is None else l.get(k)) for k in COLUNAS})

    princ = [l for l in linhas if l['papel'] == 'principal']
    arquivos = {l['arquivo_origem'] for l in linhas}
    from collections import Counter
    print(f'linhas: {len(linhas)} ({len(princ)} principais, {len(linhas) - len(princ)} secundárias)')
    print(f'arquivos: {len(arquivos)}; tipos principais: {dict(Counter(l["tipo_visual"] for l in princ))}')
    mb_o = sum(l['bytes_original'] for l in princ) / 1e6
    mb_w = sum(l['bytes_web'] for l in princ) / 1e6
    print(f'principais: originais {mb_o:.1f} MB, web {mb_w:.1f} MB')
    print('imagens=OK')
    return 0


if __name__ == '__main__':
    sys.exit(main())
