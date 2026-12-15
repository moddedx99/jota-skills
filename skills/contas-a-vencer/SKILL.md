---
name: contas-a-vencer
description: >-
  Agenda de contas a vencer e pagamentos do controle de gastos pessoal. Usar sempre que o usuário perguntar o que vence ou o que falta pagar ("o que vence essa semana?", "tem conta vencendo até dia 30?", "quais contas vêm aí?"), consultar os gastos fixos ("quais são meus gastos fixos?", "quanto são meus fixos?"), checar contas atrasadas ("esqueci de pagar algo?", "tem algo atrasado?"), pedir os compromissos restantes do mês ("o que ainda falta pagar este mês?"), ou configurar gasto fixo de valor variável ("a conta de luz varia de 120 a 180") ou de frequência não mensal ("cadastre o IPTU anual", "plano trimestral"). Lê recorrentes e parcelas de financas/config.json junto com a skill controle-gastos.
license: MIT
author: jota
version: 0.1.1
category: chat
tags: [financas, vencimentos, fixos]
---

# Contas A Vencer
Skill irmã da `controle-gastos`: a agenda financeira do controle — o que vence, o que está atrasado e o que ainda falta pagar no mês, a partir dos gastos fixos (`recorrentes`) e parcelas configurados. Usa os mesmos arquivos de `financas/`; registro de gastos comuns, orçamento e relatórios seguem a skill `controle-gastos`.

Sempre responda em português (Brasil), com valores no formato R$ 1.234,56 e datas como DD/MM/AAAA.

## Quando usar

- **vencimentos**: "o que vence essa semana?", "tem conta vencendo até dia 30?", "quais contas vêm aí?";
- **gastos fixos (consulta)**: "quais são meus gastos fixos?", "quanto são meus fixos por mês?";
- **atrasados**: "esqueci de pagar algo?", "tem algo atrasado?";
- **compromissos do mês**: "o que ainda falta pagar este mês?";
- **fixo variável ou com frequência**: "configure a conta de luz como fixo, varia de 120 a 180", "cadastre o IPTU anual, 1.400 em janeiro", "plano trimestral de 90".

Não use para registrar gastos comuns ("almoço 47") ou fixos mensais de valor conhecido ("configure o aluguel como fixo, 2.400") — esses seguem a skill `controle-gastos`. Receitas e estornos seguem `controle-receitas`; panorama do orçamento e projeção de ritmo seguem `diagnostico-gastos`.

## Fontes de dados

Tudo vem de `financas/config.json` (modelo completo na skill `controle-gastos`):

- `recorrentes` (gastos fixos) — item base: `{ "dia": 1, "valor": 2400.00, "categoria": "Moradia", "descricao": "Aluguel", "conta": "" }` (opcionais da dona: `pagamento`, `frequencia`, `valor_min`/`valor_max`, `ativo`, `ultimo_lancamento`);
- `parcelas` — itens acompanhados pela skill `controle-gastos` (schema v2 na dona), com `valor_parcela`, `proximas` datas, `categoria`, `parcela_atual`, `n_parcelas` e `concluida`: só datas em `proximas` contam como a vencer (data paga nunca volta a `proximas`); item antigo sem os campos novos segue os defaults de migração da dona;
- **extensões desta skill** (campos opcionais no item de `recorrentes`):
  - `frequencia`: "mensal" (padrão, pode ser omitida), "trimestral", "semestral" ou "anual";
  - valor variável: `"valor": null` com `"valor_min": 120.0` e `"valor_max": 180.0`.

Vencimentos são calculados a partir de `dia` + `frequencia`, no fuso do `config.json`; "hoje" é a data local nesse fuso. Um recorrente anual vence no mesmo dia/mês a cada ano; trimestral e semestral contam os meses a partir do cadastro. Dia 29–31 tem **clamp ancorado** sem deriva (fev ⇒ último dia; o mês seguinte volta ao dia original) — mesma regra da dona. "Ainda não lançado" detecta-se por `ultimo_lancamento` (mensal: mesmo AAAA-MM; demais frequências: mesma data esperada), não só por descrição/valor no razão.

## Próximos vencimentos

"o que vence essa semana?" → janela pedida (padrão: 14 dias):

```
PRÓXIMOS VENCIMENTOS — 05/01 a 18/01

Aluguel — 05/01 — R$ 2.400,00 (Moradia) — fixo mensal
Parcela 2/3 Loja X — 05/01 — R$ 400,00 (Vestuário) — parcela
Conta de luz — 10/01 — aprox. R$ 150 (entre R$ 120 e R$ 180) — variável
```

- Fontes: `recorrentes` + `parcelas` dentro da janela, em ordem de data.
- Conta de valor variável: sempre "aprox." com a faixa, nunca número exato.
- **Vencido sem gasto correspondente**: recorrente cujo dia já passou sem gasto com descrição ou valor correspondente registrado no período → liste como "venceu em DD/MM e não há gasto registrado — já pagou?" (pergunte; não afirme atraso, porque o pagamento pode estar fora do controle). É assim que se responde "esqueci de pagar algo?".
- "Quais são meus gastos fixos?" → lista dos `recorrentes` com dia, valor (ou faixa) e frequência, e o total dos mensais à parte dos outros ciclos: "Fixos mensais: R$ 3.550/mês • 1 anual (R$ 1.400/ano) • 1 trimestral (R$ 90/tri)".

## Compromissos do mês

"o que ainda falta pagar este mês?" → `recorrentes` e `parcelas` ainda não lançados, do dia de hoje até o fim do mês:

```
COMPROMISSOS DE JANEIRO — a partir de 13/01

Conta de luz — 15/01 — aprox. R$ 150 (entre R$ 120 e R$ 180)
Netflix — 20/01 — R$ 55,90 (Assinaturas)

TOTAL PREVISTO: R$ 205,90 (conta de luz estimada pela faixa)
```

- Itens já com gasto correspondente registrado no razão ficam de fora; se sobrou algum, você pode dizer quantos fixos do mês já foram lançados.
- É uma previsão dos compromissos configurados, não um relatório de gastos. Projeção de ritmo de gastos vs. orçamento segue a skill `diagnostico-gastos`.

## Fixo variável e frequências (configuração)

"configure a conta de luz como fixo — varia de 120 a 180" / "cadastre o IPTU anual" / "plano trimestral de 90":

1. Grave em `recorrentes` de `config.json` com os campos desta skill: `valor_min`/`valor_max` quando variável, `frequencia` quando não mensal, `valor` quando o valor é conhecido.
2. Crie o job com as ferramentas de cron da sessão — `cron_add` para criar, `cron_update` para alterar, `cron_list`, `cron_remove`, `cron_run`, `cron_runs` (regras completas na seção Automações da skill `controle-gastos`). Se o job aceitar `allowed_tools`, inclua as ferramentas de arquivo (`file_read`, `file_write`, `file_edit` ou `shell`).
3. Confirme o que ficou criado: o quê, quando dispara, o que faz.

**Prompt pronto — fixo variável (mensal, dia D, 09:00)** (copie e substitua os campos `<...>`):

```
Skill contas-a-vencer (família controle-gastos), gasto fixo variável: hoje é o dia de "<descricao>" (categoria <categoria>, geralmente entre R$ <min> e R$ <max>).
1. Garanta que financas/config.json e financas/gastos.csv existem (modelos dentro da skill controle-gastos).
2. Pergunte ao usuário no Telegram quanto ficou a conta deste mês (ask_user, se disponível).
3. Com a resposta, registre o gasto com a data de hoje e informe o percentual do orçamento do mês.
4. Sem resposta hoje: não invente valor — registre quando o usuário informar.
```

Fixo mensal de valor conhecido ("configure o aluguel como fixo, 2.400") segue o fluxo da skill `controle-gastos`, sem esta skill. Remoções e ajustes ("remova o IPTU dos fixos", "mude a faixa da luz para 140–200") atualizam o `recorrentes` e o job correspondente (ferramentas `cron_update`/`cron_remove`).

## Estilo

- Abra com a janela de datas e o total quando couber; um item por linha.
- Datas DD/MM/AAAA; valores R$ 1.234,56; "aprox." sempre que o valor for faixa.
- Nunca afirme atraso sem dado — pergunte antes.
