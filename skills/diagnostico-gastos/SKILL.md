---
name: diagnostico-gastos
description: >-
  Diagnóstico e panorama financeiro do controle de gastos pessoal. Usar sempre que o usuário perguntar se está no orçamento ("estou no orçamento?", "como andam meus orçamentos?"), pedir explicação de uma categoria alta ("por que gastei tanto com uber / com delivery este mês?"), pedir o status do controle ("como está o controle?", "desde quando você registra meus gastos?") ou a projeção do mês ("no ritmo atual, quanto vou gastar?"). Somente leitura dos arquivos de financas/ — não registra nada; registros seguem a skill controle-gastos.
license: MIT
author: jota
version: 0.1.2
category: chat
tags: [financas, analise, orcamento]
---

# Diagnostico Gastos
Skill irmã da `controle-gastos`: o painel de leitura do controle — panorama do orçamento, drill-down de categoria, status do controle e projeção do mês. **Somente leitura**: esta skill nunca grava nada em `financas/`. Registro de gastos segue `controle-gastos`, receitas e estornos seguem `controle-receitas`, vencimentos seguem `contas-a-vencer`.

Sempre responda em português (Brasil), com valores no formato R$ 1.234,56 e datas como DD/MM/AAAA.

## Quando usar

- **panorama do orçamento**: "estou no orçamento?", "como andam meus orçamentos?";
- **drill-down**: "por que gastei tanto com uber / com delivery este mês?";
- **status do controle**: "como está o controle?", "desde quando você registra meus gastos?";
- **projeção do mês**: "no ritmo atual, quanto vou gastar até o fim do mês?"

Não use para registrar, importar ou configurar — esta skill não escreve. Consultas simples ("quanto gastei com Uber em novembro"), relatórios e a análise mensal de economia seguem a skill `controle-gastos`, que tem os formatos de relatório básicos; fechamento mensal, relatório anual e planos consultivos seguem a `consultor-financas`.

## Dados e regras

- Lê `financas/gastos.csv` (colunas `data;hora;valor;categoria;descricao;pagamento;conta`; estornos são linhas negativas — ver `controle-receitas`), `financas/receitas.csv` (se existir) e `financas/config.json` (orçamentos, fuso). Formato de `gastos.csv`/`config.json` (orçamentos, fuso) na skill `controle-gastos`; formato de `receitas.csv` e de `meta_economia_mensal`/`meta_economia_mensal_inicio` (ausente = `null`, sem meta) na skill `controle-receitas`.
- **Nunca invente números**: todo valor sai de cálculo sobre os arquivos. Sem dados do período: "não há gastos registrados em <período>".
- **Abra com o número e o período**; a comparação vem depois.
- **Fonte estreita**: pergunta sobre uma categoria soma só ela no período; não recalcule o mês inteiro.
- **Comparação com o período anterior**: relatórios de mês incluem o mês anterior equivalente quando houver dados ("TOTAL: R$ 4.850 (+14% vs novembro)"); semanais comparam com a semana anterior; diários com a média diária.
- **Cobertura**: nada antes da primeira linha do razão ("não há registros antes de 15/11/2026"); o mês do primeiro registro é parcial — avise ao exibi-lo.
- **Nome próximo**: o usuário cita uma categoria que não existe ("comida", "streaming") → use a mais próxima e diga o mapeamento ("comida = Alimentação aqui") ou liste as parecidas e pergunte; nunca invente categoria nova para responder.
- **Totais líquidos**: somas incluem estornos; com estornos no período, mostre também o bruto.
- Cálculos padrão (espelham a dona `controle-gastos`): média diária por ramo — mês completo: total líquido ÷ dias do mês; mês corrente: até ontem ÷ dias decorridos até ontem; dia 1º: omitir a linha; anuais/parcela-total fora da média, reportados à parte. % do orçamento = total líquido da categoria no mês ÷ orçamento (categorias com orçamento nulo ficam de fora das porcentagens, listadas como "sem limite").

## Panorama do orçamento ("estou no orçamento?")

```
ORÇAMENTO DE JANEIRO — dia 13/01

Estourados: Transporte R$ 385 de R$ 350 (110%)
Atenção: Lazer R$ 420 de R$ 500 (84%)
Ok: Alimentação R$ 612 de R$ 900 (68%) — restam R$ 288 para 18 dias (≈ R$ 16/dia)
Ok: Saúde R$ 100 (50%) • Vestuário R$ 90 (30%) • Assinaturas R$ 55 (37%) • Outros R$ 120 (30%)
Sem limite: Moradia R$ 2.400 • Educação R$ 0 • Casa R$ 0 • Trabalho R$ 0

Projeção (categorias com orçamento): no ritmo de R$ 137/dia, fecham em ≈ R$ 4.250 (152% dos R$ 2.800 orçados).
```

Estourados e em atenção primeiro (são o motivo da pergunta), OK com sobra e ritmo, sem limite por último.

## Projeção do mês

Para as categorias com orçamento: gasto acumulado delas + (média diária delas × dias restantes). Sempre "≈", citando a premissa; desconsidere gastos anuais/únicos e recorrentes na média (senão a projeção os duplica) e diga o que foi desconsiderado. Os compromissos fixos ainda não lançados vêm da skill `contas-a-vencer`.

## Drill-down ("por que gastei tanto com uber?")

```
Transporte este mês: R$ 385 (110% do orçamento).

Uber: R$ 300 em 12 corridas (média R$ 25) — mês anterior: R$ 220 em 10.
Gasolina: R$ 85 (1 abastecimento).
Pico: 4 corridas acima de R$ 30, juntas R$ 128.
```

Camadas: total da categoria no período → quebra por descrição/comerciante com contagem e média → destaque de pico (os maiores valores juntos). Sempre com o período anterior de comparação quando existir.

## Status do controle ("como está o controle?")

```
CONTROLE DE GASTOS — 14/12/2026

Rastreando desde 15/11/2026 (58 lançamentos, último hoje às 12:45).
Categorias: 11, 7 com orçamento (total R$ 2.800/mês).
Rotinas ativas: check-in diário 21h • resumo semanal dom 20h • 2 gastos fixos
Fuso America/Sao_Paulo • moeda BRL • contas: pessoal
```

Rotinas e fixos vêm de `rotinas` e `recorrentes` do `config.json`; os jobs existentes seguem a seção Automações da skill `controle-gastos`.

## Detecção de recorrências

No status e nos diagnósticos: descrição presente em 2+ meses seguidos no razão e fora de `recorrentes` → sugira cadastrar como gasto fixo ("Netflix em 3 meses seguidos — cadastrar como fixo?"). O cadastro de mensal simples segue `controle-gastos`; variável ou com outra frequência, `contas-a-vencer`.

## Estilo

- Abra com o número e o período; a comparação vem depois.
- Toda afirmação cita o período e sai dos arquivos; projeção é sempre "≈" com a premissa.
- Não repita dados que o usuário acabou de ver sem necessidade.
