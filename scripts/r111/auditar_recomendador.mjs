// Auditoria espécie a espécie das mudanças do recomendador (pedido do orientador, 28/11/2026).
// Para cada cenário, lista as espécies que mudaram de status entre dois exports e, para cada uma,
// os critérios eliminatórios acionados, o valor antes/depois de cada campo, o estado R107 da
// proveniência, a confiança e o método. Também confere a composição dos valores "estimados" e a
// leitura da folhagem qualificada.
//
// Uso (na raiz do repositório):
//   node --experimental-strip-types scripts/r111/auditar_recomendador.mjs \
//     <trees-antes.csv> <prov-antes.csv> <trees-depois.csv> <prov-depois.csv> <cenarios.json> <pasta-saida>
//
// Só lê arquivos locais; não acessa banco nem rede. Gera auditoria_recomendador.md e .csv.

import fs from 'node:fs';
import path from 'node:path';
import {
  ESTADOS_ESTIMADOS,
  calculateScore,
  classificarFolhagem,
  detalharEliminatorias,
  montarClassesProveniencia,
} from '../../supabase/functions/recommend-trees/rules.ts';

const [arvAntes, provAntes, arvDepois, provDepois, arqCenarios, pastaSaida] = process.argv.slice(2);
if (!pastaSaida) {
  console.error('uso: auditar_recomendador.mjs <trees-antes> <prov-antes> <trees-depois> <prov-depois> <cenarios.json> <pasta-saida>');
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
    if (v === 'null' || v === undefined) a[k] = null;
    else if (BOOL.has(k)) a[k] = v === 't' || v === 'true';
    else if (TEXTO.has(k)) a[k] = v;
    else a[k] = Number(v);
  }
  return a;
}

const semNulo = (v) => (v === 'null' || v === '' || v == null ? null : v);

function lerProveniencia(arquivo) {
  const mapa = new Map();
  for (const p of lerCsv(arquivo)) {
    mapa.set(`${p.tree_id}:${p.campo}`, {
      tree_id: p.tree_id,
      campo: p.campo,
      estado: semNulo(p.estado),
      origem: semNulo(p.origem),
      confianca: semNulo(p.confianca),
      metodo: semNulo(p.metodo),
    });
  }
  return mapa;
}

const classesDe = (prov) => montarClassesProveniencia(prov.values());

// Campo da espécie lido por cada critério eliminatório (nomes iguais aos de rules.ts).
const CAMPOS_DO_CRITERIO = {
  'Faixa de serviço mínima': ['faixa_serv_min_m_recomendada'],
  'Área mínima de berço': ['berco_area_min_m2_recomendada'],
  'Compatibilidade com fiação': ['compat_fiacao'],
  Porte: ['porte_altura_classe'],
  'Classe de copa': ['copa_classe'],
  'Potencial de dano à calçada': ['potencial_dano_calcada_1a5'],
  'Tolerância a sol pleno': ['tolerancia_sol_pleno'],
  'Tolerância a meia sombra': ['tolerancia_meia_sombra'],
  'Tolerância a sombra': ['tolerancia_sombra'],
  'Tolerância à seca': ['tolerancia_seca_1a5'],
  'Tolerância a encharcamento': ['tolerancia_encharcamento_1a5'],
  'Tolerância à compactação do solo': ['tolerancia_compactacao_solo_1a5'],
  'Potencial de sujeira': ['potencial_sujeira_1a5'],
  'Presença de espinhos': ['presenca_espinhos'],
  'Presença de substâncias irritantes': ['presenca_subst_irritantes'],
  'Atração de fauna': ['atracao_fauna_1a5'],
};

/** Critérios que o cenário aciona: as pendências de uma espécie sem nenhum dado. */
function criteriosAcionados(answers) {
  const vazia = { id: 0 };
  for (const campos of Object.values(CAMPOS_DO_CRITERIO)) for (const c of campos) vazia[c] = null;
  return detalharEliminatorias(vazia, answers).pendencias.map((p) => p.split(':')[0]);
}

const ROTULO_STATUS = { aprovada: 'Aprovada', requer_avaliacao: 'Requer avaliação técnica', eliminada: 'Eliminada', ausente: 'Fora do catálogo' };
const fmt = (v) => (v == null ? 'NULL' : typeof v === 'boolean' ? (v ? 'sim' : 'não') : String(v));
const curto = (t, n = 220) => (t == null ? '' : t.length > n ? `${t.slice(0, n - 1)}…` : t);
const csvCel = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const antes = new Map(lerCsv(arvAntes).map(arvore).filter((a) => a.ativa).map((a) => [a.id, a]));
const depoisLista = lerCsv(arvDepois).map(arvore).filter((a) => a.ativa);
const pAntes = lerProveniencia(provAntes);
const pDepois = lerProveniencia(provDepois);
const clsAntes = classesDe(pAntes);
const clsDepois = classesDe(pDepois);
const estAntes = clsAntes.estimados;
const estDepois = clsDepois.estimados;
const cenarios = JSON.parse(fs.readFileSync(arqCenarios, 'utf-8'));

const md = [
  '# Auditoria das mudanças do recomendador (R111)',
  '',
  `Antes = \`${path.basename(arvAntes)}\`; depois = \`${path.basename(arvDepois)}\`. Regras de`,
  '`supabase/functions/recommend-trees/rules.ts` (versão com o aviso de critério estimado e a folhagem qualificada).',
  'Para cada espécie que mudou de status: critérios do local, valor antes → depois, estado R107 da',
  'proveniência do valor atual e confiança. Lacuna (NULL) nunca elimina: vira "Requer avaliação técnica".',
  '',
];
const csv = [[
  'cenario', 'id', 'especie', 'status_antes', 'status_depois', 'criterios_violados', 'criterios_estimados',
  'criterio', 'campo', 'valor_antes', 'valor_depois', 'estado_r107', 'confianca', 'metodo',
].join(',')];

for (const [chave, { titulo, answers }] of Object.entries(cenarios)) {
  const acionados = criteriosAcionados(answers);
  const mudancas = [];
  const contagem = { antes: {}, depois: {} };
  for (const d of depoisLista) {
    const a = antes.get(d.id);
    const sa = a ? detalharEliminatorias(a, answers, clsAntes).status : 'ausente';
    const det = detalharEliminatorias(d, answers, clsDepois);
    contagem.antes[sa] = (contagem.antes[sa] ?? 0) + 1;
    contagem.depois[det.status] = (contagem.depois[det.status] ?? 0) + 1;
    if (sa !== det.status) mudancas.push({ a, d, sa, det });
  }

  md.push(`## ${titulo} (\`${chave}\`)`, '');
  md.push(`Critérios eliminatórios acionados: ${acionados.join(', ') || 'nenhum'}.`, '');
  md.push('| Status | Antes | Depois |', '|---|---:|---:|');
  for (const s of ['aprovada', 'requer_avaliacao', 'eliminada']) {
    md.push(`| ${ROTULO_STATUS[s]} | ${contagem.antes[s] ?? 0} | ${contagem.depois[s] ?? 0} |`);
  }
  md.push('');

  if (mudancas.length === 0) {
    md.push('Nenhuma espécie mudou de status.', '');
    continue;
  }

  const porTransicao = new Map();
  for (const m of mudancas) {
    const k = `${ROTULO_STATUS[m.sa]} → ${ROTULO_STATUS[m.det.status]}`;
    porTransicao.set(k, [...(porTransicao.get(k) ?? []), m]);
  }
  for (const [transicao, lista] of porTransicao) {
    md.push(`### ${transicao} (${lista.length})`, '');
    md.push(
      '| ID | Espécie | Motivo no depois | ' + acionados.map((c) => `${c} (antes → depois; estado R107)`).join(' | ') + ' |',
      '|---:|---|---|' + acionados.map(() => '---').join('|') + '|',
    );
    for (const { a, d, sa, det } of lista) {
      const motivo = det.status === 'eliminada'
        ? `viola: ${det.violados.join(', ')}`
        : det.status === 'requer_avaliacao'
          ? `sem dado: ${det.pendencias.map((p) => p.split(':')[0]).join(', ')}`
          : 'todos os critérios atendidos';
      const celulas = acionados.map((criterio) => (CAMPOS_DO_CRITERIO[criterio] ?? []).map((campo) => {
        const p = pDepois.get(`${d.id}:${campo}`);
        return `${fmt(a?.[campo])} → ${fmt(d[campo])}; ${p?.estado ?? 'sem registro'}`;
      }).join(' / '));
      md.push(`| ${d.id} | ${d.nome_popular} | ${motivo} | ${celulas.join(' | ')} |`);
      for (const criterio of acionados) {
        for (const campo of CAMPOS_DO_CRITERIO[criterio] ?? []) {
          const p = pDepois.get(`${d.id}:${campo}`);
          csv.push([
            chave, d.id, d.nome_popular, sa, det.status, det.violados.join('; '), det.criteriosEstimados.join('; '),
            criterio, campo, fmt(a?.[campo]), fmt(d[campo]), p?.estado ?? '', p?.confianca ?? '', p?.metodo ?? '',
          ].map(csvCel).join(','));
        }
      }
    }
    md.push('');

    // Métodos dos valores que decidiram (uma linha por método distinto, com quantas espécies o usam).
    const metodos = new Map();
    for (const { d } of lista) {
      for (const criterio of acionados) {
        for (const campo of CAMPOS_DO_CRITERIO[criterio] ?? []) {
          const p = pDepois.get(`${d.id}:${campo}`);
          if (!p || d[campo] == null) continue;
          const k = `${criterio}|${p.estado}|${p.confianca ?? ''}|${curto(p.metodo)}`;
          metodos.set(k, (metodos.get(k) ?? 0) + 1);
        }
      }
    }
    md.push('Origem dos valores que decidiram:', '');
    for (const [k, n] of [...metodos].sort((x, y) => x[0].localeCompare(y[0]))) {
      const [criterio, estado, confianca, metodo] = k.split('|');
      md.push(`- **${criterio}**: ${n} espécies, \`${estado}\`, confiança ${confianca || 'não informada'}. ${metodo}`);
    }
    md.push('');
  }
}

// ── Composição dos valores estimados ──
const porEstado = new Map();
for (const [, p] of pDepois) porEstado.set(p.estado ?? '(sem estado)', (porEstado.get(p.estado ?? '(sem estado)') ?? 0) + 1);
md.push('## Valores tratados como estimados no recomendador', '');
md.push(`Total marcado como estimado: **${estDepois.size}** (antes da carga: ${estAntes.size}).`, '');
md.push('| Estado R107 | Pares (id, campo) | Entra como estimado? |', '|---|---:|---|');
for (const [estado, n] of [...porEstado].sort((x, y) => y[1] - x[1])) {
  const entra = ESTADOS_ESTIMADOS.includes(estado) ? 'sim' : 'não';
  md.push(`| \`${estado}\` | ${n} | ${entra} |`);
}
md.push('');

// ── Folhagem qualificada ──
const qualificadas = depoisLista.filter((d) => d.decidua_perenifolia && !['Perenifólia', 'Decídua', 'Semidecídua'].includes(d.decidua_perenifolia));
md.push('## Folhagem qualificada no objetivo "baixa manutenção"', '');
md.push('| ID | Espécie | Folhagem (texto da ficha, sem alteração) | Leitura | Sujeira | Cota (de 20) | Item no detalhamento |', '|---:|---|---|---|---:|---:|---|');
for (const d of qualificadas) {
  const { breakdown } = calculateScore(d, { q1_2: 'baixa_manutencao' }, estDepois);
  const item = breakdown[0];
  md.push(`| ${d.id} | ${d.nome_popular} | ${d.decidua_perenifolia} | ${classificarFolhagem(d.decidua_perenifolia)} | ${fmt(d.potencial_sujeira_1a5)} | ${item.points} | ${item.label} |`);
}
md.push('');

fs.mkdirSync(pastaSaida, { recursive: true });
fs.writeFileSync(path.join(pastaSaida, 'auditoria_recomendador.md'), md.join('\n'), 'utf-8');
fs.writeFileSync(path.join(pastaSaida, 'auditoria_recomendador.csv'), '﻿' + csv.join('\n') + '\n', 'utf-8');
console.log(`auditoria gravada em ${pastaSaida} (${csv.length - 1} linhas no CSV)`);
