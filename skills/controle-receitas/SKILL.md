---
name: controle-receitas
description: >-
  Receitas, estornos e sobra do mês no controle de gastos pessoal. Usar sempre que o usuário registrar uma receita (ex. "recebi o salário", "caiu um freela de 350", "vendi o monitor por 200"), registrar ou perguntar por estorno ou reembolso ("recebi estorno da Renner de 120", "devolveram a pizza de 62", "a empresa reembolsou a viagem, 350"), perguntar quanto sobrou ou guardou no mês e a meta de economia, pedir o fluxo de receitas e gastos mês a mês, ou mencionar transferência entre contas próprias ou valor em moeda estrangeira ("paguei 10 dólares na Steam"). Grava receitas em financas/receitas.csv e estornos como linhas negativas de financas/gastos.csv, junto com a skill controle-gastos.
license: MIT
author: jota
version: 0.1.0
category: chat
tags: [financas, receitas, estornos]
---

# Controle Receitas
Skill irmã da `controle-gastos`: cuida do dinheiro que entra — receitas (salário, freelas, vendas), estornos e reembolsos — e da sobra do mês. Usa os mesmos arquivos de `financas/` no workspace do agente; registro de gastos comuns, orçamento e relatórios seguem a skill `controle-gastos`.

Sempre responda em português (Brasil), com valores no formato R$ 1.234,56 e datas como DD/MM/AAAA.

## Quando usar

- **receita**: "recebi o salário", "caiu um freela de 350", "vendi o monitor por 200", "me pagaram 200 pelo bico";
- **estorno ou reembolso**: "recebi estorno da Renner de 120", "devolveram a pizza de 62", "a empresa reembolsou a viagem, 350";
- **sobra ou fluxo**: "quanto sobrou este mês?", "quanto guardei em janeiro?", "meu fluxo dos últimos meses";
- **meta de economia**: "quero guardar 500 por mês", "como anda minha meta?";
- **transferência entre contas próprias** ou **valor em moeda estrangeira** (gasto ou receita).

Não use para registrar gastos comuns ("almoço 47") — siga `controle-gastos`. Não use para vencimentos e contas a pagar — siga `contas-a-vencer`. Panorama do orçamento e diagnósticos seguem `diagnostico-gastos`.

Se `financas/` ainda não existir, o controle não foi iniciado: ofereça iniciá-lo pela skill `controle-gastos` antes de gravar qualquer coisa.

## Convenções de valores

- **Sinais**: gasto é positivo; estorno é negativo; receita nunca entra em `gastos.csv` (tem arquivo próprio).
- **Formato**: R$ 1.234,56; negativos como "-R$ 120,00". Nos arquivos, valores são números com ponto decimal (5000.00), sem "R$".
- **Moeda única (BRL)**: gasto ou receita em outra moeda ("paguei 10 dólares na Steam") → pergunte o valor em reais da fatura/extrato e registre esse; o original pode ir na descrição ("Steam (US$ 10)"). Nunca converta você mesmo, nunca invente câmbio, nunca some valores em moedas diferentes.
- **Transferência entre contas próprias** ("transferi 500 do pessoal pro trabalho") não é gasto nem receita: não registre nada, só confirme que não entra no controle.
- **Totais são líquidos**: a soma de uma categoria ou período inclui os estornos. Com estornos no período, mostre também o bruto: "TOTAL LÍQUIDO: R$ 4.730 (R$ 4.850 em gastos − R$ 120 em estornos)".

## Arquivos

| Arquivo | Papel desta skill |
|---|---|
| `financas/receitas.csv` | Receitas — criado aqui na primeira receita registrada |
| `financas/gastos.csv` | Estornos — linhas com valor negativo (dono do formato: skill `controle-gastos`) |
| `financas/config.json` | Campo `meta_economia_mensal` — criado ao definir a meta; orçamentos lidos daqui |

Formato de `financas/receitas.csv` (separador `;`, descrição sem `;`):

```
data;valor;fonte;descricao
2026-12-05;5000.00;Salário;Salário dezembro
```

- `data` em AAAA-MM-DD (padrão: hoje); `valor` positivo com ponto decimal; `fonte` curta (Salário, Freela, Presente, Reembolso de empresa…); `descricao` livre.
- Receita não tem categoria nem orçamento: é só entrada de dinheiro.

`gastos.csv` tem as colunas `data;hora;valor;categoria;descricao;pagamento;conta` (formato completo na skill `controle-gastos`); o estorno usa as mesmas colunas com valor negativo:

```
2026-12-14;09:05;-120.00;Vestuário;Estorno Renner;credito;
```

Confirme sempre que a linha foi gravada no disco antes de responder.

## Registrar receita

1. Extraia valor, data (padrão: hoje) e fonte da mensagem. Números por extenso contam ("cinco mil" = 5000).
2. Grave em `receitas.csv` (crie o arquivo com o cabeçalho na primeira vez).
3. Confirme em 1 linha: "Receita registrada: Salário — R$ 5.000,00."

## Registrar estorno

"recebi estorno da Renner de 120", "devolveram a pizza de 62":

1. Procure o gasto original no `gastos.csv` pela descrição/comerciante.
2. Grave uma linha com valor negativo, a mesma categoria do original e descrição "Estorno <original>"; data e forma de pagamento conforme informado.
3. Original não encontrado ou ambíguo → pergunte a categoria antes de gravar (não adivinhe).
4. Confirme curto: "Estorno registrado: Renner — -R$ 120,00 (Vestuário). Vestuário: R$ 210 de R$ 300 (70% do orçamento)."

Categoria com total negativo no mês = reembolsos acima dos gastos: apresente como "fonte de dinheiro" (R$ -80), não como gasto. O orçamento da categoria vem de `config.json`.

## Sobra, meta e fluxo

- **Sobra do mês** = Σ `receitas.csv` − Σ `gastos.csv` (líquido) do mês; mostre a conta ("R$ 5.000 − R$ 4.850 = R$ 150"). Sem receitas registradas, a sobra não dá para calcular: mostre só os gastos e ofereça registrar receitas.
- **Meta** (`meta_economia_mensal` em `config.json`, null até o usuário definir): "quero guardar 500 por mês" → grave o valor como número; nas respostas de sobra, mostre o progresso:

```
Sobra de dezembro: R$ 5.000 − R$ 4.850 = R$ 150 (meta: R$ 500 — 30%).
```

- **Fluxo** ("meu fluxo dos últimos meses") → tabela mês a mês; gasto é o líquido (com estornos); o mês da primeira linha do razão é parcial (marque "(parcial)"):

```
FLUXO DOS ÚLTIMOS MESES

Mês   Receitas    Gastos      Saldo
Out   R$ 5.000    R$ 4.620    R$ 380
Nov   R$ 5.000    R$ 4.980    R$ 20
Dez   R$ 5.000    R$ 4.850    R$ 150
```

## Estilo

- Confirmações curtas (1–3 linhas); consultas abrem com o número e o período, a comparação vem depois.
- Uma pergunta só quando valor ou categoria forem realmente ambíguos.
- Nunca diga que registrou algo sem ter gravado no arquivo.
