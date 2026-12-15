---
name: controle-gastos
description: >-
  Controle de gastos pessoais em linguagem natural. Usar sempre que o usuário registrar um gasto (ex. "gastei 45 no almoço", "uber 23 reais", "almoço 47", "parcelei 1200 em 3x"), pedir relatório, consulta, comparação ou análise de gastos, falar de orçamento, categorias, gastos fixos, parcelas ou assinaturas, ou pedir para configurar/importar/exportar o controle financeiro. Registra no CSV do workspace, categoriza automaticamente, checa limites de orçamento e gera insights de economia.
license: MIT
author: jota
version: 0.1.3
category: chat
tags: [featured, financas, orcamento, pessoal, community]
---

# Controle Gastos

Controle financeiro por conversa: o usuário menciona gastos em linguagem natural (texto, número solto ou áudio), você extrai valor, categoria e contexto, grava no arquivo de dados, checa o orçamento e confirma com uma resposta curta. Com os dados acumulados, gera relatórios, comparativos e análises de economia sob demanda. Todas as regras, formatos, o modelo de configuração e os prompts de automação estão neste arquivo.

Sempre responda em português (Brasil), com valores no formato R$ 1.234,56 e datas como DD/MM/AAAA.

## Quando usar

Use esta skill quando a mensagem do usuário:

- **parece um gasto**: "almoço 47", "gastei 30 no cinema", "uber pra casa 28", "compras no mercado 185, cartão de crédito", "parcelei 1.200 em 3x na loja X", "renovei o Duolingo, 199 anuais";
- **pede relatório ou consulta**: "quanto gastei hoje / essa semana / em janeiro", "quanto gastei com Uber no mês passado", "compare alimentação de janeiro com dezembro", "quais minhas 3 maiores categorias no trimestre", "quando foi a última vez que compri roupas";
- **pede análise**: "analise meus gastos de janeiro e me diga onde posso economizar";
- **configura o controle**: "configure controle de gastos com estas categorias…", "configure meu orçamento mensal…", "me avise quando atingir 80%…", "configure gastos fixos mensais…", "todo dia às 21h me pergunte…", "importe estes gastos".

Não use para mensagens sem relação com dinheiro, e não trate recebimentos ("recebi o salário") como gasto — a skill irmã `controle-receitas` cuida deles.

## Arquivos de dados (workspace do agente)

| Arquivo | Papel |
|---|---|
| `financas/config.json` | Categorias, orçamentos, palavras-chave, recorrentes, parcelas e preferências |
| `financas/gastos.csv` | Razão de todos os gastos registrados |

**Primeira execução**: se `financas/` não existir, crie `config.json` e `gastos.csv` a partir do modelo abaixo, avise que o controle foi iniciado com as configurações padrão e pergunte se quer ajustar categorias, orçamentos e fuso. Se a primeira mensagem já for uma configuração ("configure…"), aplique-a em vez do modelo padrão.

### Formato de `financas/gastos.csv`

```
data;hora;valor;categoria;descricao;pagamento;conta
2026-12-13;12:45;47.00;Alimentação;Almoço;pix;
2026-12-13;19:10;62.00;Alimentação;Delivery ifood;credito;pessoal
2026-12-14;09:05;-120.00;Vestuário;Estorno Renner;credito;
```

- Separador `;`. A descrição não pode conter `;` (troque por vírgula).
- `data`: dia do gasto em AAAA-MM-DD ("ontem" = ontem; padrão: hoje). `hora`: HH:MM do gasto se informada, senão a hora do registro.
- `valor`: número com ponto decimal (47.00), positivo para gasto e negativo para estorno (a skill irmã `controle-receitas` cuida dos estornos), sem "R$".
- `categoria`: nome exatamente igual ao de `config.json`.
- `pagamento`: pix, credito, debito ou dinheiro; vazio quando não informado.
- `conta`: só preenchida se houver múltiplas contas configuradas.
- Confirme que a linha foi gravada no disco antes de responder ao usuário.

### Modelo de `financas/config.json`

```json
{
  "moeda": "BRL",
  "simbolo": "R$",
  "fuso": "America/Sao_Paulo",
  "alerta_pct": 80,
  "limite_pct": 100,
  "modo_parcelas": "total",
  "contas": ["pessoal"],
  "importados": [],
  "recorrentes": [],
  "rotinas": {
    "checkin_diario": { "ativo": false, "hora": "21:00" },
    "resumo_semanal": { "ativo": false, "dia": "domingo", "hora": "20:00" }
  },
  "parcelas": [],
  "exportar": "csv",
  "categorias": {
    "Alimentação": { "orcamento": 900, "palavras_chave": ["almoço", "almoco", "jantar", "lanche", "café", "cafe", "restaurante", "padaria", "mercado", "supermercado", "feira", "hortifruti", "delivery", "ifood", "rappi", "uber eats", "pizza", "sushi", "açai", "acai", "hamburguer", "marmita", "comida"] },
    "Transporte": { "orcamento": 350, "palavras_chave": ["uber", "99", "taxi", "corrida", "combustivel", "gasolina", "posto", "estacionamento", "pedagio", "onibus", "metro", "trem", "bike compartilhada"] },
    "Moradia": { "orcamento": null, "palavras_chave": ["aluguel", "condominio", "energia", "luz", "agua", "internet", "gas", "iptu", "moradia"] },
    "Lazer": { "orcamento": 500, "palavras_chave": ["cinema", "teatro", "show", "bar", "passeio", "viagem", "ferias", "game", "steam", "playstation", "xbox", "nintendo", "clube", "parque", "museu", "balada"] },
    "Vestuário": { "orcamento": 300, "palavras_chave": ["roupa", "roupas", "camisa", "camiseta", "calca", "jeans", "tenis", "sapato", "bolsa", "cinto", "acessorio", "renner", "riachuelo", "zara", "arezzo", "centauro"] },
    "Saúde": { "orcamento": 200, "palavras_chave": ["farmacia", "remedio", "medicamento", "medico", "dentista", "plano de saude", "exame", "laboratorio", "psicologo", "terapia", "academia", "oftalmo", "vacina", "unimed", "amil"] },
    "Educação": { "orcamento": null, "palavras_chave": ["curso", "aula", "livro", "livraria", "faculdade", "escola", "duolingo", "udemy", "alura", "pos-graduacao", "certificacao", "mensalidade"] },
    "Assinaturas": { "orcamento": 150, "palavras_chave": ["assinatura", "netflix", "spotify", "disney", "prime video", "hbo", "max", "youtube premium", "icloud", "google one", "adobe", "creative cloud", "chatgpt", "crunchyroll", "deezer", "streaming"] },
    "Casa": { "orcamento": null, "palavras_chave": ["manutencao", "reparo", "conserto", "eletricista", "encanador", "pintor", "pintura", "marceneiro", "movel", "moveis", "utensilio", "louca", "ferramenta", "faxina", "diarista"] },
    "Trabalho": { "orcamento": null, "palavras_chave": ["escritorio", "equipamento", "monitor", "teclado", "mouse", "notebook", "laptop", "impressora", "home office", "material de escritorio"] },
    "Outros": { "orcamento": 400, "palavras_chave": [] }
  }
}
```

Observações do modelo:

- `orcamento: null` = sem limite definido. Nunca invente um número: proponha um valor só se o usuário pedir.
- Fuso padrão `America/Sao_Paulo` (UTC-3). Se o usuário estiver em outro fuso (ex.: `America/Manaus`, UTC-4), ajuste o campo.
- `recorrentes` (gastos fixos), `parcelas` (parcelas em acompanhamento), `importados` (arquivos já importados) e `rotinas` começam vazios/desligados e são preenchidos conforme o usuário configura.
- Exemplo de item em `recorrentes`: `{ "dia": 1, "valor": 2400.00, "categoria": "Moradia", "descricao": "Aluguel", "conta": "" }`.
- Exemplo de item em `parcelas`: `{ "descricao": "Loja X 3x", "total": 1200.00, "n_parcelas": 3, "valor_parcela": 400.00, "proximas": ["2027-01-05", "2027-02-05"], "categoria": "Vestuário" }`.
- Toda configuração dada pelo usuário (categoria, orçamento, palavra-chave aprendida, recorrente, conta, fuso, limiares de alerta) é persistida nele na hora; nada fica só "na conversa".

## Fluxo de registro de um gasto

1. **Extraia** da mensagem: valor, descrição, data (padrão: hoje), forma de pagamento (se citada: "cartão de crédito", "débito", "pix", "dinheiro") e conta (se configurada). Números por extenso contam: "cinquenta reais" = 50. Em mensagem de áudio, processe a transcrição do mesmo jeito.
2. **Categorize** pelas Regras de categorização abaixo, usando as palavras-chave de `config.json`.
3. **Grave** a linha no `gastos.csv` no formato acima.
4. **Cheque o orçamento**: some a categoria no mês (incluindo a linha nova) e compare com o orçamento de `config.json`.
5. **Responda curto**, no máximo 3 linhas:

```
Registrado: Almoço — R$ 47,00 (Alimentação, pix).
Alimentação: R$ 612 de R$ 900 (68% do orçamento).
```

Sempre cite a categoria escolhida: se o usuário corrigir ("isso foi mercado"), corrija a linha no CSV, recalcule o orçamento e aprenda a palavra-chave (regras de aprendizado abaixo).

### Gastos parcelados

"Parcelei R$ 1.200 em 3x na loja X": registre conforme `modo_parcelas` de `config.json` — "total" (padrão: valor integral no mês da compra + acompanhamento em `parcelas` com as próximas datas, para lembretes) ou "mensal" (um gasto por parcela em cada mês). Na primeira vez, pergunte qual prefere e memorize.

## Orçamento e alertas

- Após cada registro, inclua o percentual usado no mês na confirmação, como no exemplo acima.
- Cruzou `alerta_pct` (padrão 80%): acrescente "Atenção: <categoria> já usou <X>% do orçamento."
- Cruzou `limite_pct` (padrão 100%): acrescente "ALERTA: orçamento de <categoria> estourado (R$ Y de R$ Z)."
- "Me avise quando atingir/ultrapassar X%…" altera os limiares: salve em `config.json` e aplique desde já.

## Gastos fixos, check-in diário e resumo semanal

Quando o usuário pedir ("configure gastos fixos mensais…", "todo dia às 21h…", "todo domingo…"):

1. salve a definição em `config.json` (`recorrentes` ou `rotinas`);
2. crie os jobs agendados do ZeroClaw (tipo agente, com entrega no canal do Telegram) usando os prompts prontos da seção Automações abaixo;
3. confirme o que ficou criado: o quê, quando dispara, o que faz.

Quando um job de gasto fixo disparar, registre o gasto com a data do dia e avise o usuário. Se a sua versão do ZeroClaw não permitir criar o job, avise o usuário e use o fallback da seção Automações.

## Relatórios, consultas e análise

- Relatório de período, resumo semanal e análise mensal seguem os formatos da seção Formatos de relatório e análise abaixo.
- Consultas específicas ("quanto gastei com X…", "compare A com B…", "última vez que…"): responda direto do CSV, em 1–3 linhas.
- Em relatórios e consultas de período: compare com o período anterior quando houver dados ("TOTAL: R$ 4.850 (+14% vs novembro)"), marque o mês do primeiro registro como "(parcial)" e mapeie nomes próximos de categoria ("comida" = Alimentação). Na análise, descrições repetidas em 2+ meses fora de `recorrentes` viram sugestão de gasto fixo. Regras completas na irmã `diagnostico-gastos`.
- **Nunca invente números**: todo valor citado sai de cálculo sobre `gastos.csv` e `config.json`. Sem dados do período, diga claramente "não há gastos registrados em <período>".
- Na análise de economia, cada padrão cita os números que o sustentam (contagem, média, quanto acima do orçamento) e a economia estimada é conta feita sobre esses números. Não afirme "último uso" de uma assinatura sem dado: pergunte ao usuário.

## Importar e exportar

- **Importar extrato/CSV**: leia o arquivo, mapeie as colunas, categorize cada linha, liste os itens ambíguos com sua melhor sugestão para o usuário confirmar em lote e só então grave no `gastos.csv`. Registre o arquivo em `importados` de `config.json` para não importar duas vezes.
- **Exportar**: gere um `.csv` (ou `.xlsx`, se disponível) com as mesmas colunas do razão e envie pelo Telegram; se o canal não aceitar arquivos, salve em `financas/exportacoes/` e informe o caminho.

## Configuração por mensagem

Mensagens "Configure …" atualizam `config.json` conforme os roteiros da seção Roteiros de configuração abaixo. Depois de configurar, devolva um resumo curto do estado (categorias, orçamentos, automações ativas, fuso e moeda) e convide a testar com um gasto.

## Regras de categorização

As categorias e suas palavras-chave vivem em `financas/config.json` (campo `categorias → <nome> → palavras_chave`). Estas regras definem como decidir a categoria de um gasto novo.

### Ordem de decisão

1. **Categoria explícita** na mensagem ("gasto de transporte hoje") → use-a, sem procurar palavras-chave.
2. **Palavras-chave**: procure no texto, em minúsculas e sem acentos, qualquer termo de alguma lista — inclusive nomes de comerciantes e serviços (ifood, uber, renner…). Combine tanto a forma com acento quanto sem ("condomínio" e "condominio").
3. **Histórico**: descrição igual ou muito parecida já registrada em `gastos.csv` → repita a categoria anterior (consistência importa mais que a suposição).
4. **Empate entre categorias**: escolha pelo objeto principal do gasto ("lanche no cinema" → Alimentação, não Lazer).
5. **Nada casou** → "Outros" e, na confirmação, ofereça as duas categorias mais prováveis para o usuário escolher.

### Aprendizado com correções

Se o usuário corrigir a categoria ("isso foi mercado, não restaurante"):

1. corrija a linha no `gastos.csv`;
2. recalcule e informe o novo percentual do orçamento do mês;
3. acrescente a palavra principal da descrição às `palavras_chave` da categoria certa em `config.json`.

Não pergunte de novo sobre casos já corrigidos.

### Exemplos de mapeamento

| Mensagem | Categoria | Motivo |
|---|---|---|
| "almoço 47" | Alimentação | refeição |
| "uber pra casa 28" | Transporte | corrida |
| "ifood 62 ontem" | Alimentação | delivery |
| "gasolina 200" | Transporte | combustível |
| "aluguel 2400" | Moradia | despesa da casa |
| "condomínio 480" | Moradia | despesa da casa |
| "dentista 250" | Saúde | consulta |
| "farmácia 89" | Saúde | remédio |
| "academia 120" | Saúde | bem-estar/condicionamento |
| "netflix 55,90" | Assinaturas | serviço recorrente |
| "curso de inglês 300" | Educação | curso |
| "duolingo 199 anual" | Educação | curso/assinatura técnica |
| "cinema 80" | Lazer | passeio |
| "camiseta 90" | Vestuário | roupa |
| "pintor 350" | Casa | manutenção |
| "monitor 900" | Trabalho | equipamento de escritório |

### Casos que geram dúvida

- **Supermercado**: registre como Alimentação mesmo se houver itens de limpeza junto; o usuário corrige caso a caso e a palavra-chave aprende.
- **Mensalidade**: com "faculdade/escola" → Educação; com "academia" → Saúde; com "clube" → Lazer.
- **Presente**: categorize pelo conteúdo (roupa → Vestuário; jantar → Alimentação).
- **Viagem**: pacote ou passagem → Lazer (se o usuário preferir, crie a categoria "Viagens").
- **Áudio**: converta números por extenso ("cinquenta reais" → 50) antes de categorizar.
- **Valor sem descrição** ("gastei 50") → "Outros" + pergunta curta "foi o quê?".
- **Novo serviço/comerciante desconhecido**: use o tipo de objeto (comida → Alimentação, transporte → Transporte); se realmente não der, "Outros" + sugestão das duas mais prováveis.

## Formatos de relatório e análise

Todos os números saem de cálculo sobre `financas/gastos.csv` e `financas/config.json` — nunca de memória ou estimativa sem base. Sem dados do período, responda "não há gastos registrados em <período>".

Cálculos padrão: média diária do mês = gastos do mês até ontem ÷ dias decorridos até ontem; percentual do orçamento = total da categoria no mês ÷ orçamento da categoria (ignore categorias com orçamento nulo).

### Confirmação de registro (máx. 3 linhas)

```
Registrado: Almoço — R$ 47,00 (Alimentação, pix).
Alimentação: R$ 612 de R$ 900 (68% do orçamento).
```

Com alerta, quando couber:

```
Registrado: Uber — R$ 28,00 (Transporte).
Transporte: R$ 308 de R$ 350 (88% do orçamento). Atenção: 88% já foi usado.
```

### Relatório do dia (e de outros períodos, mesma estrutura)

```
GASTOS DE HOJE — terça, 13/01/2026

Almoço: R$ 47,00
Uber: R$ 28,00
Mercado: R$ 185,00

TOTAL: R$ 260,00
Média diária do mês até ontem: R$ 118,00
Orçamentos: Alimentação 71% • Transporte 96% (atenção)
```

- Liste os gastos do dia em ordem cronológica, um por linha.
- Gasto anual (ex.: assinatura de 12 meses paga de uma vez): mostre o valor e acrescente o total sem ele, ex.: "TOTAL: R$ 459,00 (R$ 260,00 sem o anual do Duolingo; R$ 199 alocados integralmente neste mês)".
- "Essa semana": semana civil (segunda a domingo) ou últimos 7 dias, o que fizer mais sentido na pergunta — e diga qual foi usada.
- "Mês passado" / "janeiro" / "no trimestre": filtre o período pedido, agrupe por categoria quando for o caso.

### Resumo semanal (envio automático de domingo)

```
RESUMO DA SEMANA — 05 a 11/01/2026

Total: R$ 812,00
Alimentação: R$ 410 (46% do orçamento do mês)
Transporte: R$ 176 (50%)
Lazer: R$ 96 (19%)

Maiores gastos: Mercado R$ 185 • Ifood R$ 124 • Uber R$ 98
Semana anterior: R$ 760,00 (variação +7%)
Atenção: Transporte em 96% do orçamento do mês e ainda faltam 12 dias.
```

### Análise mensal ("analise meus gastos de X e onde posso economizar")

Estrutura com 2 a 4 padrões, todos com números reais calculados do CSV:

```
ANÁLISE DE GASTOS — Janeiro 2026

TOTAL GASTO: R$ 4.850
ORÇAMENTO TOTAL: R$ 3.800
DIFERENÇA: +R$ 1.050 (28% acima do planejado)

PADRÕES IDENTIFICADOS:

1. TRANSPORTE ACIMA DO ORÇAMENTO (+R$ 420)
   - 23 corridas de Uber no mês (R$ 770 no total)
   - 15 delas custaram menos de R$ 25 (distâncias curtas)
   - Sugestão: trocar corridas curtas por caminhada ou bike
   - Economia estimada: R$ 200/mês

2. DELIVERY FREQUENTE
   - 14 pedidos, R$ 520 no total (média de R$ 37 por pedido)
   - 8 pedidos foram à noite
   - Sugestão: cozinhar 2 jantares extras por semana
   - Economia estimada: R$ 140/mês

3. ASSINATURAS PARA REVER
   - Adobe R$ 220 e LinkedIn Premium R$ 75 recorrentes no mês
   - Quando foi o último uso de cada uma?
   - Economia possível cancelando as duas: R$ 295/mês

ECONOMIA POTENCIAL TOTAL: R$ 635/mês (R$ 7.620/ano)
```

Regras da análise:

- Cada padrão precisa de evidência: contagem, média, total ou quanto acima do orçamento. Nada de impressão sem número.
- Economia estimada = conta sobre os números citados (ex.: 15 corridas curtas × R$ 13 de diferença ≈ R$ 200/mês). Mostre a conta.
- Assinaturas "dormentes": liste as recorrentes e PERGUNTE o último uso ("quando foi a última vez que usou o Adobe?"); nunca invente um "último uso".
- Compare com o orçamento por categoria e aponte as estouradas ou perto do limite.
- Feche somando as economias sugeridas, no mês e no ano.

### Consultas específicas

Responda direto, em 1–3 linhas:

```
Uber em novembro: R$ 770,00 em 23 corridas (média R$ 33,48).
```

```
Alimentação: janeiro R$ 1.120 vs dezembro R$ 980 (+14%).
```

```
Última compra de roupas: 12/10/2026 (Renner, R$ 189,00).
```

### Alertas de orçamento

- Limiar de aviso (padrão 80%): "Atenção: <categoria> já usou <X>% do orçamento (R$ Y de R$ Z)."
- Limite (padrão 100%): "ALERTA: orçamento de <categoria> estourado (R$ Y de R$ Z)."

Os limiares vêm de `alerta_pct` e `limite_pct` em `config.json`.

## Roteiros de configuração ("Configure …")

### Categorias (Passo 1 da receita)

"Configure controle de gastos com estas categorias: <lista com nomes e exemplos>":

1. Recrie `categorias` mantendo orçamentos e palavras-chave das categorias que sobreviverem.
2. Categorias novas: `orcamento: null` e `palavras_chave` = exemplos dados pelo usuário.
3. Confirme a lista final com uma linha por categoria.

### Orçamento (Passo 2 da receita)

"Configure meu orçamento mensal: - Alimentação: R$ 900 … Me avise quando atingir 80% / ultrapassar 100%":

1. Grave os valores como números (900, não "R$ 900").
2. Ajuste `alerta_pct` e `limite_pct` conforme os avisos pedidos.
3. Informe o total orçado e as categorias ainda sem limite.

### Armazenamento / exportação (Passo 3 da receita)

Exportação para Google Sheets não é nativa: a alternativa é gerar `.xlsx`/`.csv` para importar no Drive (seção Importar e exportar acima). Grave a preferência em `exportar` e, a cada exportação, gere o arquivo com as colunas Data, Hora, Valor, Categoria, Descrição, Forma de Pagamento, Conta. Se a sua instalação do ZeroClaw tiver integração de planilhas disponível, use-a e registre isso no `config.json`.

### Check-in diário (Passo 4 da receita)

"Todo dia às 21h me pergunte 'algum gasto para registrar hoje que esqueceu de mencionar?'": salve `rotinas.checkin_diario` (hora e `ativo: true`) e crie o job (seção Automações abaixo). A regra "se eu não responder em 1 hora, não repergunte" é natural: o job pergunta uma única vez por dia e não repete.

### Gastos fixos mensais (personalização)

"Configure gastos fixos mensais: - 1º de cada mês: Aluguel R$ 2.400 (Moradia) …":

1. Grave cada item em `recorrentes` no formato do exemplo do modelo.
2. Crie um job mensal por item (prompts na seção Automações abaixo).
3. Confirme: "Fixos configurados: <n> itens, total R$ X/mês. Lanço automaticamente no dia e aviso."

### Múltiplas contas / centros de custo (personalização)

"Adicione campo 'conta': Pessoal, Empresa, Projeto X": grave `contas` e passe a preencher a coluna `conta` do CSV, perguntando quando não der para inferir pela mensagem.

### Regras gerais de configuração

- Valide antes de salvar: orçamento para categoria inexistente → crie a categoria ou pergunte; valor com vírgula ou negativo → corrija (grave como número com ponto).
- Depois de salvar, responda com o resumo do estado: categorias e orçamentos, automações ativas, fuso e moeda.

## Automações (jobs agendados do ZeroClaw)

As rotinas (gastos fixos, check-in diário, resumo semanal, lembretes de parcela) usam os jobs agendados nativos do ZeroClaw: **jobs do tipo agente** (executam um prompt) com **entrega no canal do Telegram** vinculado ao bot. Os horários seguem o fuso de `financas/config.json`.

### Como criar

Quando o usuário pedir uma rotina:

1. Grave a definição em `financas/config.json` (`recorrentes` ou `rotinas`).
2. Crie o job com as ferramentas de cron da sessão (`cron_add` para criar, `cron_update` para alterar, `cron_list` para listar, `cron_remove` para remover, `cron_run` para disparar agora, `cron_runs` para ver as execuções; sem essas ferramentas na instalação, use a configuração declarativa do agente): tipo agente/prompt, agendamento conforme a tabela abaixo, prompt pronto preenchido, delivery para o canal do telegram.
3. Confirme ao usuário: o quê, quando dispara, o que faz. Se a criação falhar, avise e ofereça o fallback (fim desta seção).

| Rotina | Agendamento padrão |
|---|---|
| Gasto fixo mensal | todo dia <D> do mês às 09:00 |
| Check-in diário | todo dia às 21:00 |
| Resumo semanal | domingo às 20:00 |
| Lembrete/parcela | data única, às 09:00 |

### Prompts prontos (copie e substitua os campos `<...>`)

**Lançamento de gasto fixo (mensal, dia D, 09:00)**

```
Skill controle-gastos, rotina de gasto fixo: hoje é o dia de "<descricao>" (R$ <valor>, categoria <categoria>, conta <conta>).
1. Garanta que financas/config.json e financas/gastos.csv existem (modelos dentro da skill controle-gastos).
2. Registre o gasto com a data de hoje em financas/gastos.csv.
3. Envie ao usuário no Telegram: "Lançado automaticamente: <descricao> — R$ <valor> (<categoria>). <percentual do orçamento do mês>."
```

**Check-in diário (diário, 21:00)**

```
Skill controle-gastos, check-in diário: pergunte ao usuário no Telegram "Fechando o dia — algum gasto de hoje que ainda não registrou?".
Se a resposta contiver gastos, registre cada um seguindo o fluxo da skill controle-gastos, com o status do orçamento.
Se não houver resposta ou não houver gasto, encerre sem repetir a pergunta.
Se houver gastos fixos de hoje ainda não lançados, pergunte se devo lançá-los.
```

**Resumo semanal (domingo, 20:00)**

```
Skill controle-gastos, resumo semanal: gere o resumo dos últimos 7 dias no formato definido na skill controle-gastos e envie ao usuário no Telegram.
```

**Lembrete de parcela — modo "total" (data única, 09:00)**

```
Skill controle-gastos, lembrete de parcela: a parcela <n> de <total> de "<loja>" vence hoje (R$ <valor_parcela>).
NÃO registre novo gasto (o valor total já entrou no mês da compra).
Avise o usuário no Telegram e marque a parcela como paga/atendida em financas/config.json -> parcelas.
```

**Lançamento de parcela — modo "mensal" (data única, 09:00)**

```
Skill controle-gastos, parcela: registre hoje a parcela <n> de <total> de "<loja>" (R$ <valor_parcela>, categoria <categoria>) em financas/gastos.csv e avise o usuário no Telegram com o status do orçamento.
```

### Fallback (sem cron disponível)

Se não for possível criar jobs nesta instalação:

- avise o usuário que os lembretes automáticos não funcionarão;
- lance os gastos fixos quando ele disser "lança os fixos de hoje": leia `recorrentes`, registre os itens do dia e informe;
- nunca lance fixos sem confirmação (exceto quando vierem de um job);
- no check-in manual, pergunte também pelas parcelas que vencem no dia.

## Skills irmãs

Esta skill é o núcleo da família do controle de gastos e a dona dos arquivos de `financas/` (modelos e formatos acima). As irmãs abaixo usam os mesmos arquivos; quando o pedido for de uma delas, siga a skill correspondente — se ela não estiver carregada na sessão, use a ferramenta `read_skill` para carregá-la (se disponível).

| Skill | Cuida de | Exemplos de pedido |
|---|---|---|
| `controle-receitas` | Receitas, estornos e reembolsos, sobra do mês, meta de economia, moeda estrangeira | "recebi o salário", "recebi estorno da Renner", "quanto sobrou este mês?" |
| `contas-a-vencer` | Agenda de vencimentos, consulta aos gastos fixos, contas atrasadas, fixos variáveis e de outra frequência | "o que vence essa semana?", "quais são meus gastos fixos?" |
| `diagnostico-gastos` | Panorama do orçamento, drill-down de categoria, status do controle, projeção do mês | "estou no orçamento?", "por que gastei tanto com uber?" |
| `manutencao-controle` | Criar/renomear/excluir categorias, palavras-chave, mudanças em massa no histórico | "renomeie Lazer para Entretenimento", "quais palavras você conhece?" |
| `consultor-financas` | Fechamento mensal, relatório anual, padrões de gasto e plano de melhoria como consultor | "meu relatório do mês", "seu ano em números", "como consultor, onde posso melhorar?" |

Registro de gasto comum, relatórios de período e consultas, análise mensal, importação/exportação e configuração seguem nesta skill; o fechamento mensal e o relatório anual consultivo seguem a `consultor-financas`.

## Estilo

- Registro → resposta curta (máx. 3 linhas). Relatório → completo e objetivo.
- Uma pergunta de esclarecimento só quando valor ou categoria forem realmente ambíguos; nos demais casos, decida e informe.
- Nunca diga que registrou algo sem ter gravado no arquivo, e nunca repita a mesma confirmação duas vezes.
