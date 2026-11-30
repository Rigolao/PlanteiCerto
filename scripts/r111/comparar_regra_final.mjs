// Compara o recomendador da versão de 28/11 com a versão final (decisão do orientador, 30/11),
// sobre os mesmos dados R111: estimativa de baixa confiança deixa de decidir sozinha e a
// aprovação apoiada em dado legado ganha ressalva.
//
// Uso (na raiz do repositório):
//   node --experimental-strip-types scripts/r111/comparar_regra_final.mjs \
//     <trees.csv> <tree_value_provenance.csv> <cenarios.json> <pasta-saida>
//
// Só lê arquivos locais. Gera comparacao_cenarios.md e comparacao_cenarios.csv.

import fs from 'node:fs';
import path from 'node:path';
import { detalharEliminatorias, montarClassesProveniencia } from '../../supabase/functions/recommend-trees/rules.ts';

const [arqArvores, arqProv, arqCenarios, pastaSaida] = process.argv.slice(2);
if (!pastaSaida) {
  console.error('uso: comparar_regra_final.mjs <trees.csv> <prov.csv> <cenarios.json> <pasta-saida>');
  process.exit(2);
}

function lerCsv(arquivo) {
  const texto = fs.readFileSync(arquivo, 'utf-8').replace(/^﻿/, '');
  const linhas = [];
  let linha = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false;
      } else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.length > 1 || linha[0] !== '') linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== '' || linha.length > 0) { linha.push(campo); linhas.push(linha); }
  const [cab, ...resto] = linhas;
  return resto.map((l) => Object.fromEntries(cab.map((nome, i) => [nome, l[i]])));
}

const TEXTO = new Set([
  'foto', 'nome_cientifico', 'nome_popular', 'origem', 'decidua_perenifolia', 'epoca_floracao',
  'epoca_frutificacao', 'altura_primeira_bifurcacao_m', 'forma_copa', 'compat_fiacao',
  'porte_altura_classe', 'copa_classe', 'classe_bvoc', 'evidencia_bvoc', 'confianca_bvoc',
]);
const BOOL = new Set([
  'tolerancia_sol_pleno', 'tolerancia_meia_sombra', 'tolerancia_sombra', 'presenca_espinhos',
  'presenca_subst_irritantes', 'ativa', 'exibir_aviso_bvoc',
]);
const semNulo = (v) => (v === 'null' || v === '' || v == null ? null : v);

function arvore(linha) {
  const a = {};
  for (const [k, v] of Object.entries(linha)) {
    if (v === 'null' || v === undefined) a[k] = null;
    else if (BOOL.has(k)) a[k] = v === 't' || v === 'true';
    else if (TEXTO.has(k)) a[k] = v;
    else a[k] = Number(v);
  }
  return a;
}

const arvores = lerCsv(arqArvores).map(arvore).filter((a) => a.ativa);
const classes = montarClassesProveniencia(lerCsv(arqProv).map((p) => ({
  tree_id: p.tree_id,
  campo: p.campo,
  estado: semNulo(p.estado),
  confianca: semNulo(p.confianca),
  origem: semNulo(p.origem),
})));
// Versão de 28/11: só as estimativas eram conhecidas, sem baixa confiança nem legado.
const classes2811 = { estimados: classes.estimados };
const cenarios = JSON.parse(fs.readFileSync(arqCenarios, 'utf-8'));

const ROTULO = { aprovada: 'Aprovada', requer_avaliacao: 'Requer avaliação técnica', eliminada: 'Eliminada' };
const csvCel = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const md = [
  '# Recomendador: versão de 28/11 × versão final',
  '',
  `Mesmos dados R111 (\`${path.basename(arqArvores)}\`, \`${path.basename(arqProv)}\`). Regras de`,
  '`supabase/functions/recommend-trees/rules.ts`. Na versão final, estimativa de baixa confiança',
  '(`confianca` começando por `baixa` ou `muito_baixa`) não decide sozinha nem eliminação nem',
  'aprovação, e a aprovação apoiada em dado legado ganha ressalva no card.',
  '',
];
const csv = [[
  'cenario', 'id', 'especie', 'status_28_11', 'status_final', 'criterios_baixa_confianca',
  'criterios_legados', 'criterios_estimados', 'violados', 'pendencias',
].join(',')];

for (const [chave, { titulo, answers }] of Object.entries(cenarios)) {
  const cont = { antes: {}, depois: {} };
  let legadoAprovadas = 0;
  let baixaPendentes = 0;
  const mudancas = [];
  for (const a of arvores) {
    const antes = detalharEliminatorias(a, answers, classes2811).status;
    const det = detalharEliminatorias(a, answers, classes);
    cont.antes[antes] = (cont.antes[antes] ?? 0) + 1;
    cont.depois[det.status] = (cont.depois[det.status] ?? 0) + 1;
    if (det.status === 'aprovada' && det.criteriosLegados.length) legadoAprovadas++;
    if (det.status === 'requer_avaliacao' && det.criteriosBaixaConfianca.length) baixaPendentes++;
    if (antes !== det.status) mudancas.push({ a, antes, det });
    csv.push([
      chave, a.id, a.nome_popular, antes, det.status, det.criteriosBaixaConfianca.join('; '),
      det.criteriosLegados.join('; '), det.criteriosEstimados.join('; '), det.violados.join('; '),
      det.pendencias.join('; '),
    ].map(csvCel).join(','));
  }

  md.push(`## ${titulo} (\`${chave}\`)`, '');
  md.push('| | Versão de 28/11 | Versão final |', '|---|---:|---:|');
  for (const s of ['aprovada', 'requer_avaliacao', 'eliminada']) {
    md.push(`| ${ROTULO[s]} | ${cont.antes[s] ?? 0} | ${cont.depois[s] ?? 0} |`);
  }
  md.push(`| Aprovadas com ressalva de dado histórico | — | ${legadoAprovadas} |`);
  md.push(`| Avaliação técnica por estimativa de baixa confiança | — | ${baixaPendentes} |`, '');

  if (mudancas.length === 0) {
    md.push('Nenhuma espécie mudou de status.', '');
    continue;
  }
  const grupos = new Map();
  for (const m of mudancas) {
    const k = `${ROTULO[m.antes]} → ${ROTULO[m.det.status]}`;
    grupos.set(k, [...(grupos.get(k) ?? []), m]);
  }
  for (const [transicao, lista] of grupos) {
    md.push(`**${transicao} (${lista.length}):**`, '');
    for (const { a, det } of lista.sort((x, y) => x.a.id - y.a.id)) {
      const motivo = det.criteriosBaixaConfianca.length
        ? `baixa confiança em ${det.criteriosBaixaConfianca.join(', ')}`
        : det.pendencias.join('; ');
      md.push(`- ${a.nome_popular} [${a.id}]: ${motivo}`);
    }
    md.push('');
  }
}

fs.mkdirSync(pastaSaida, { recursive: true });
fs.writeFileSync(path.join(pastaSaida, 'comparacao_cenarios.md'), md.join('\n'), 'utf-8');
fs.writeFileSync(path.join(pastaSaida, 'comparacao_cenarios.csv'), '﻿' + csv.join('\n') + '\n', 'utf-8');
console.log(`comparação gravada em ${pastaSaida}`);
