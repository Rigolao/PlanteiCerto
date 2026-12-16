// Compara o recomendador antes e depois da carga R111, com as regras puras (rules.ts) e dois pares
// de export CSV (trees + tree_value_provenance, NULL escrito `null`), nos cenários de teste.
//
// Uso (na raiz do repositório):
//   node --experimental-strip-types scripts/r111/comparar_recomendacao.mjs \
//     <trees-antes.csv> <prov-antes.csv> <trees-depois.csv> <prov-depois.csv> <cenarios.json> <saida.md>
//
// Só lê arquivos locais; não acessa banco nem rede.

import fs from 'node:fs';
import {
  calculateScore,
  detalharEliminatorias,
  montarClassesProveniencia,
} from '../../supabase/functions/recommend-trees/rules.ts';

const [arvAntes, provAntes, arvDepois, provDepois, arqCenarios, saida] = process.argv.slice(2);
if (!saida) {
  console.error('uso: comparar_recomendacao.mjs <trees-antes> <prov-antes> <trees-depois> <prov-depois> <cenarios.json> <saida.md>');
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

function arvore(linha) {
  const a = {};
  for (const [k, v] of Object.entries(linha)) {
    if (v === 'null') a[k] = null;
    else if (BOOL.has(k)) a[k] = v === 't' || v === 'true';
    else if (TEXTO.has(k)) a[k] = v;
    else a[k] = Number(v);
  }
  return a;
}

function classes(provCsv) {
  const semNulo = (v) => (v && v !== 'null' ? v : null);
  return montarClassesProveniencia(lerCsv(provCsv).map((p) => ({
    tree_id: p.tree_id,
    campo: p.campo,
    estado: semNulo(p.estado),
    confianca: semNulo(p.confianca),
    origem: semNulo(p.origem),
  })));
}

function rodar(arvCsv, provCsv, answers) {
  const arvores = lerCsv(arvCsv).map(arvore).filter((a) => a.ativa);
  const cls = classes(provCsv);
  const est = cls.estimados;
  const aprovadas = [];
  const pendentes = [];
  let eliminadas = 0;
  for (const a of arvores) {
    const { status } = detalharEliminatorias(a, answers, cls);
    if (status === 'eliminada') { eliminadas++; continue; }
    const { score } = calculateScore(a, answers, est);
    (status === 'aprovada' ? aprovadas : pendentes).push({ id: a.id, nome: a.nome_popular, score });
  }
  aprovadas.sort((x, y) => y.score - x.score || x.id - y.id);
  return { aprovadas, pendentes, eliminadas, total: arvores.length, estimados: est.size };
}

const cenarios = JSON.parse(fs.readFileSync(arqCenarios, 'utf-8'));
const out = [
  '# Recomendador antes × depois da carga R111',
  '',
  'Regras puras de `supabase/functions/recommend-trees/rules.ts` (sem mudança de regra) aplicadas a dois exports:',
  `antes = \`${arvAntes.split('/').pop()}\`; depois = \`${arvDepois.split('/').pop()}\`.`,
  'A pontuação muda porque os valores do R111 mudam (núcleo R107) e porque o selo "estimado" passa a vir do `estado` da proveniência R107.',
  '',
];

for (const [chave, { titulo, answers }] of Object.entries(cenarios)) {
  const a = rodar(arvAntes, provAntes, answers);
  const d = rodar(arvDepois, provDepois, answers);
  const top = (r) => r.aprovadas.slice(0, 10).map((x) => `${x.nome} (${x.score})`).join(', ');
  const idsAntes = new Set(a.aprovadas.map((x) => x.id));
  const idsDepois = new Set(d.aprovadas.map((x) => x.id));
  const entraram = d.aprovadas.filter((x) => !idsAntes.has(x.id)).map((x) => `${x.nome} [${x.id}]`);
  const sairam = a.aprovadas.filter((x) => !idsDepois.has(x.id)).map((x) => `${x.nome} [${x.id}]`);
  out.push(
    `## ${titulo} (\`${chave}\`)`,
    '',
    '| | Antes | Depois |',
    '|---|---:|---:|',
    `| Espécies ativas | ${a.total} | ${d.total} |`,
    `| Aprovadas | ${a.aprovadas.length} | ${d.aprovadas.length} |`,
    `| Requer avaliação técnica | ${a.pendentes.length} | ${d.pendentes.length} |`,
    `| Eliminadas | ${a.eliminadas} | ${d.eliminadas} |`,
    `| Valores marcados como estimados (catálogo) | ${a.estimados} | ${d.estimados} |`,
    '',
    `- Top 10 antes: ${top(a) || '—'}`,
    `- Top 10 depois: ${top(d) || '—'}`,
    `- Passaram a ser aprovadas (${entraram.length}): ${entraram.join(', ') || '—'}`,
    `- Deixaram de ser aprovadas (${sairam.length}): ${sairam.join(', ') || '—'}`,
    '',
  );
}

fs.writeFileSync(saida, out.join('\n'), 'utf-8');
console.log(`comparação gravada em ${saida}`);
