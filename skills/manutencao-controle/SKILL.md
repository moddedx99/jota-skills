---
name: manutencao-controle
description: >-
  Manutenção da estrutura do controle de gastos pessoal. Usar sempre que o usuário pedir para criar, renomear ou excluir categoria ("crie a categoria Viagens", "renomeie Lazer para Entretenimento", "exclua a categoria Casa"), gerenciar palavras-chave de classificação ("quais palavras você conhece?", "sempre que eu falar posto shell é Transporte", "pare de classificar academia como Saúde"), ou alterar o histórico em massa (reimportar, apagar linhas, corrigir em lote). É a única skill da família autorizada a reescrever financas/gastos.csv, financas/receitas.csv e financas/config.json em lote; toda mudança mostra prévia e exige confirmação.
license: MIT
author: jota
version: 0.2.0
category: chat
tags: [financas, manutencao, categorias]
---

# Manutencao Controle
Skill irmã da `controle-gastos`: opera a estrutura do controle — categorias, palavras-chave de classificação e o histórico. É a única da família autorizada a reescrever `financas/gastos.csv`, `financas/receitas.csv` e `financas/config.json` em lote; toda mudança em massa mostra prévia e exige confirmação. Formato de `receitas.csv` e dos campos de meta: skill `controle-receitas`.

Sempre responda em português (Brasil), com valores no formato R$ 1.234,56 e datas como DD/MM/AAAA.

## Quando usar

- **categorias**: "crie a categoria Viagens", "renomeie Lazer para Entretenimento", "exclua a categoria Casa";
- **palavras-chave**: "quais palavras você conhece?", "sempre que eu falar 'posto shell', é Transporte", "pare de classificar 'academia' como Saúde";
- **histórico em massa**: reimportar arquivo, apagar linhas, corrigir em lote.

Não use para registrar gastos (`controle-gastos`), receitas e estornos (`controle-receitas`), vencimentos (`contas-a-vencer`) ou análise (`diagnostico-gastos`). Correção pontual de uma linha ("o uber de ontem era mercado"; "errei, o salário foi 4.500") segue o fluxo normal da skill dona da linha (`controle-gastos` para gasto comum, `controle-receitas` para receita/estorno); aqui é só o que reescreve histórico ou estrutura em lote, incluído `financas/receitas.csv`.

O modelo completo de `config.json` (categorias, orçamentos, palavras-chave) está na skill `controle-gastos` — esta skill o edita, não o redefine.

## Regras de escrita segura

- Toda mudança em massa mostra prévia antes: "N linhas (R$ X) serão <operação> — confirmar?" Só depois da confirmação, execute.
- Recusada uma mudança, não a repita igual sem um novo pedido do usuário.
- Valide antes de salvar: orçamento para categoria inexistente → crie a categoria ou pergunte; valor com vírgula ou negativo → corrija (número com ponto e 2 casas; negativo só para estorno em `gastos.csv`, nunca em `receitas.csv`).
- Nunca deixe linha do `gastos.csv` apontando para categoria inexistente no `config.json`; ao regravar `receitas.csv`, exija cabeçalho exato e exatamente 4 colunas por linha (formato na skill `controle-receitas`).
- Depois de salvar, confirme o resultado e um resumo curto do estado.
- Se a recriação de categorias (roteiro "Configure … com estas categorias" da skill `controle-gastos`) remover categorias que têm histórico, aplique as regras daqui: prévia, destino obrigatório e confirmação.

## Operações de categoria

### Criar categoria avulsa

"crie a categoria Viagens": adicione em `categorias` com `orcamento: null` e `palavras_chave` = exemplos dados pelo usuário (ou vazia, se nenhum); confirme e passe a usá-la nos registros. Não mexa nas outras categorias.

### Renomear categoria

"renomeie Lazer para Entretenimento":

1. Prévia: "isso renomeia em `config.json` e em N linhas do histórico — confirmar?"
2. Confirmado: renomeie em `config.json` (mantendo orçamento e palavras-chave) e atualize as N linhas do `gastos.csv`.
3. Confirme o resultado.

### Excluir categoria

"exclua a categoria Casa":

1. Pergunte a categoria de destino das linhas existentes (obrigatória e precisa existir).
2. Prévia: "N linhas (R$ X) serão movidas para <destino> — confirmar?"
3. Confirmado: mova as linhas no `gastos.csv`, remova a categoria do `config.json` e confirme.

## Palavras-chave de classificação

Vivem em `config.json` → `categorias → <nome> → palavras_chave` (modelo na skill `controle-gastos`; o aprendizado por correção pontual segue o fluxo dela).

- **Listar**: "quais palavras você conhece?" → por categoria, direto do arquivo.
- **Adicionar**: "sempre que eu falar 'posto shell', é Transporte" → adicione a `palavras_chave` de Transporte e confirme.
- **Remover**: "pare de classificar 'academia' como Saúde" → remova a palavra e pergunte para onde classificar da próxima vez.

## Histórico em massa

- **Reimportar**: siga o fluxo de importação da skill `controle-gastos` (itens ambíguos confirmados em lote) e, ao regravar, use prévia + confirmação daqui.
- **Apagar linhas**: só com pedido explícito ("apaga os registros de Casa de março"); prévia com contagem e total antes.
- **Correção em lote** ("muda tudo que está como Casa para Moradia"): mesma prévia e confirmação de renomear/excluir.
- **Correção/apagamento em lote de receitas** ("apaga todas as receitas de freela de 2026", "muda a fonte de todas as linhas X para Y"): mesma prévia (nº de linhas e total) e confirmação; regrave `financas/receitas.csv` completo, preserve cabeçalho/ordem/demais linhas, releia revalidando 4 colunas e confirme com os totais recalculados. Correção pontual de uma receita/estorno não é daqui — segue `controle-receitas`.

## Privacidade e segurança (para toda a família)

Estas regras valem para todas as skills do controle de gastos:

- Nunca peça nem aceite no chat senhas, tokens, números completos de cartão ou credenciais bancárias; importações são por arquivo.
- Não repita dados de contas além do que o próprio usuário citou (no máximo os últimos dígitos).
- Os dados vivem apenas nos arquivos de `financas/` no workspace do agente; nada é enviado a serviços externos.
- Se um extrato importado trouxer dados sensíveis (número de cartão, agência), registre só as transações; credenciais e números completos nunca.

## Estilo

- Prévia → confirmação → execução → confirmação do resultado, nessa ordem.
- Respostas curtas, com contagens e totais nas prévias.
- Nunca diga que alterou algo sem ter gravado no arquivo.
