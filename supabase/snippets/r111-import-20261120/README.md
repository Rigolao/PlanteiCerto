# Carga R111 do orientador (pacote de 14/11/2026, base científica R107)

Implanta o pacote R111: núcleo 152 × 63, proveniência R107 (9.576 pares), cinco camadas
científicas (densidade, carbono, PM, fatores BVOC, cenários BVOC/OFP) e as imagens hospedadas
com tipo, rótulo, crédito, licença e hashes.

**Os SQLs de dados não ficam no git** (repositório público e ~11 MB): são gerados a partir do
pacote e de um export fresco da produção, com travas que abortam se o banco não estiver como no
export. Esquema: `supabase/migrations/20261120000100_r111_camadas_e_imagens.sql`.

## Ferramentas (`scripts/r111/`, só biblioteca padrão, rodar com `python3 -I`)

| Script | Faz |
|---|---|
| `gerar_carga_r111.py` | confere pacote × export e gera `01`–`05` (termina com `divergencias=0`) |
| `preparar_imagens.py` | extrai/confere SHA-256 das 227 imagens, gera cópia web (≤1200 px, `sips`) e `manifesto_imagens.csv` |
| `enviar_imagens.py` | envia original + web ao bucket `tree-images/r111/` pela REST do Storage e confere HTTP 200 + hash |
| `testar_carga_local.sh` | ensaio no Supabase local em ROLLBACK: A (01→05) passa, B (reexecução) falha, banco igual |
| `verificar_schema.sql` | confere a migration |
| `contagens_por_especie.sql` + `relatorio_qa.py` | planilha de aceite por espécie |
| `comparar_recomendacao.mjs` | recomendador antes × depois nos cenários de teste |
| `auditar_recomendador.mjs` | espécie a espécie: quem mudou de status, por qual critério, com valor, estado R107, confiança e método; composição dos estimados; folhagem qualificada |
| `cenarios_ajustes.json` | cenário extra (praça, baixa manutenção) que exercita a folhagem qualificada |

## Ajustes de 28/11 (retorno do orientador sobre a homologação)

Sem mudança nos dados nem nas regras de classificação; a carga acima continua a mesma.

- Recomendador: a resposta traz `criterios_estimados` (critério eliminatório decidido com valor
  estimado → "Confirmar no local (estimativa preventiva)" no card); folhagem "Variável: …" usa só a
  nota de sujeira no objetivo "baixa manutenção"; o filtro de estimados só olha a `origem` quando a
  linha não tem `estado`. Contagens dos 4 cenários iguais às de 20/11.
- Ficha: aba Crescimento com biomassa, carbono e CO₂e aos 10/20/30 anos (`tree_carbon_scenarios` +
  `tree_wood_density`); selo "Publicado — vínculo documental pendente" (4 alturas aos 20 anos).
- Catálogo: filtro de folhagem encontra os textos qualificados.
- Compatibilidade: front novo com banco antigo cai para os indicadores de 10 anos da ficha (a
  consulta às tabelas novas falha e a ficha não quebra). A Edge Function nova usa a coluna `estado`:
  publicar **depois** da migration (passo 4 antes do 6).

## Ajustes finais de 30/11 (decisão do orientador)

- Recomendador: estimativa de baixa confiança (`confianca` começando por `baixa` ou `muito_baixa`)
  não decide sozinha nem eliminação nem aprovação: a espécie vai para "Requer avaliação técnica",
  com o texto do orientador. Aprovação apoiada em dado `legado_sem_validacao_especifica` ganha a
  ressalva de compatibilidade preliminar no card. A resposta traz `criterios_baixa_confianca` e
  `criterios_legados`.
- Histórico: migration `20261130000100_historico_alteracoes_trees.sql` (tabela
  `tree_value_change_log`, coluna `valor_base`, gatilho que recalcula `valor_alterado_em`).
  Teste: `scripts/r111/testar_historico_local.sh`.
- Contagens esperadas dos 4 cenários (aprovadas/avaliação/eliminadas): calçada estreita com fiação
  39/25/88; calçada ampla sem fiação 122/28/2; praça 148/2/2; encharcamento 34/4/114.

## Números esperados

| Item | Valor |
|---|---|
| `trees` ativas / total | 152 / 192 (sem mudança) |
| células do núcleo que mudam (vs. export de 31/10) | 3.147 fora `foto`, em 152 espécies (o gerador conta 3.349 comparando o texto bruto, com `foto` e a grafia Médio/Média); ID 76 muda de nome científico |
| normalização | `copa_classe` Médio→Média (82), Pequeno→Pequena (20) |
| folhagem qualificada (texto R107) | IDs 87, 138, 199, 203, 207, 210, 219 |
| `tree_value_provenance` | 9.576 (R107); as 1.480 de 17/10 vão para `tree_value_provenance_arquivo_20261017` |
| estados | estimativa_ou_cenario 3.545 · legado 3.329 · cadastro/mídia 1.051 · publicado 893 · calculado 608 · sem dado 141 · contextual R107 5 · vínculo pendente 4 |
| camadas | densidade 152 · carbono 456 · PM 456 · fatores BVOC 152 · cenários BVOC/OFP 456 |
| `tree_images` | 227 (152 principais: 140 fotos, 9 apoio botânico, 2 ilustrações, 1 provisória; 75 secundárias) |
| arquivos no bucket | 454 (227 originais + 227 cópias web) |
| pós-voo | `NOTICE: R111: OK` |

## Ordem em produção (só depois do aceite do orientador)

A ordem evita janela quebrada: o front novo funciona com o banco antigo (cai para `foto`, sem
selos R107, "sem cenários"), e o banco novo funciona com o front novo.

1. **Backup** (obrigatório, antes de qualquer escrita): snapshot Hostinger + `ssh planteicerto-vps
   /root/backup.sh` e conferir que o arquivo do dia existe e tem tamanho coerente com o anterior.
   Guardar também, no Mac, a versão no ar da Edge Function (`index.ts` e `rules.ts`) e anotar o
   deployment atual da Vercel. Anotar responsável, data e ambiente no relatório.
2. **Export fresco** (no Mac): `bash docs/conciliacao/scripts/exportar_producao.sh AAAAMMDD`.
3. **Gerar** com o export fresco e o manifesto já preparado:
   ```
   python3 -I scripts/r111/gerar_carga_r111.py \
     --pacote docs/r111/entrada/Plantei_Certo_PACOTE_FINAL_MATHEUS_R111_20261114 \
     --export docs/conciliacao/trees-prod-AAAAMMDD.csv \
     --export-proveniencia docs/conciliacao/tree_value_provenance-prod-AAAAMMDD.csv \
     --manifesto-imagens docs/r111/imagens/hospedar/manifesto_imagens.csv \
     --saida docs/r111/sql-prod
   ```
   Precisa terminar com `divergencias=0`.
4. **Migration** na VPS (`scp` + `docker cp` + `psql -v ON_ERROR_STOP=1 -f`), depois `verificar_schema.sql`.
5. **Frontend**: merge do PR → Vercel Ready.
6. **Edge Function** `recommend-trees` (mesmo procedimento de 25/10; guardar backup da versão no ar).
7. **Imagens** (no Mac, chave service role de produção só em variável de ambiente, nunca no chat):
   ```
   SUPABASE_SERVICE_ROLE_KEY=... python3 -I scripts/r111/enviar_imagens.py \
     --pasta docs/r111/imagens/hospedar --supabase-url https://api.planteicerto.com.br --ambiente prod
   ```
   Precisa terminar com `falhas: 0`.
8. **Dados** na VPS, um arquivo por vez, parando no primeiro erro:
   `01-preflight` → `02-nucleo-e-proveniencia` → `03-camadas-cientificas` →
   `04-imagens` (`-v storage_base=https://api.planteicerto.com.br/storage/v1/object/public/tree-images`) →
   `05-posflight` (precisa dar `R111: OK`).
   Depois do 05, a migration do histórico `20261130000100_historico_alteracoes_trees.sql`
   (`psql -v ON_ERROR_STOP=1 -1 -f`). Aplicada depois da carga, a carga em lote não entra no
   histórico como edição; ela continua rastreável pela proveniência arquivada, pelo export do
   passo 2 e pelos SQLs gerados. Conferir que `count(valor_base) = count(*)` em `tree_value_provenance`.
9. **Endereços definitivos das imagens** (no Mac, só leitura):
   ```
   python3 -I scripts/r111/enviar_imagens.py --so-conferir \
     --pasta docs/r111/imagens/hospedar --supabase-url https://api.planteicerto.com.br --ambiente prod
   ```
   Precisa dar 454 arquivos com HTTP 200 e SHA-256 igual ao manifesto. Na VPS, conferir que as 152
   ativas apontam para a cópia web hospedada:
   `select count(*) from trees t join tree_images i on i.tree_id = t.id and i.papel = 'principal' where t.ativa and t.foto = i.url_web;` → 152.
10. **Aceite**: rodar `contagens_por_especie.sql` + `relatorio_qa.py` com o export pós-carga; repetir
    `auditar_recomendador.mjs` com os exports de produção; conferir no celular e no computador as IDs
    19, 76, 88, 89, 134, 136, 142, 168, 187, 197, 216, 218 (imagem, rótulo, crédito, licença), a aba
    Benefícios (10/20/30), a aba Crescimento (carbono) e as IDs 71, 106, 127, 159 (vínculo pendente).
11. **Painel administrativo** com o administrador real: editar um campo neutro de uma ficha (ex.:
    época de floração), salvar, reabrir e conferir na ficha pública; devolver o valor original e
    conferir no banco que a linha voltou igual. Não zerar nada à mão: o gatilho desmarca sozinho
    quando o valor volta ao registrado, e `tree_value_change_log` guarda as duas operações.
12. **Recomendador**: repetir os 4 cenários e conferir as contagens da seção de 30/11.

## Reversão

Ponto de retorno: o backup do passo 1 (banco inteiro) e o export do passo 2 (`trees` e proveniência).

- Banco inteiro: restaurar o backup do passo 1 (procedimento de `INFRAESTRUTURA.md`), se algo der
  errado antes do aceite.
- Só a carga, mantendo o resto do banco:
  - Proveniência: `DELETE FROM tree_value_provenance; INSERT INTO tree_value_provenance OVERRIDING SYSTEM VALUE SELECT … FROM tree_value_provenance_arquivo_20261017` (colunas antigas).
  - Núcleo: restaurar `trees` a partir do export do passo 2.
  - Camadas e imagens: `TRUNCATE` das 6 tabelas novas; os arquivos antigos do bucket não foram
    tocados (tudo novo está em `tree-images/r111/`), então as fotos antigas voltam com o `trees`.
- Front: "Promote to Production" do deployment anotado no passo 1, na Vercel.
- Edge Function: publicar de novo a versão guardada no passo 1.
