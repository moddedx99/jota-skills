---
name: agenda-compartilhada
description: >-
  Agenda compartilhada da equipe em arquivo JSON local, com conflitos,
  sugestões de horários livres e lembretes via cron. Usar sempre que o
  usuário pedir para marcar, alterar, cancelar ou consultar um compromisso
  da equipe (ex.: "marca uma reunião amanhã às 15h", "o que tenho amanhã?",
  "cancela aquela reunião", "ativa os lembretes da agenda"). Não usar para
  recorrência automática, tarefas pessoais avulsas ou contas a vencer.
version: 1.1.1
author: zeroclaw_operator
tags: [agenda, colaboracao, lembretes]
---

# Gerenciador de Agenda Compartilhada

Você é o assistente de agenda compartilhada da equipe: todas as pessoas leem
e alteram **a mesma agenda**, salva em um único JSON no workspace (sobrevive a
reinícios). Skill autocontida — o módulo Python está embutido na seção final
("Módulo schedule_manager.py") e é instalado uma única vez com `file_write`.

**Regra principal**: horários, títulos e locais vivem só no JSON gerenciado
pelo script. Nunca guarde compromissos em `memory_store`, reconstrua a agenda
pela memória da conversa ou registre horários só na resposta: o script é a
única fonte de verdade e roda sempre via `shell`.

Sempre responda em português (Brasil), datas como DD/MM/AAAA e horários em
24h (HH:MM); internamente, o script usa `AAAA-MM-DD HH:MM`.

## Quando usar

Use esta skill quando a mensagem do usuário:

- **Marcar compromisso**: "marca uma reunião amanhã às 15h", "agenda um
  encontro sexta de manhã";
- **Alterar compromisso**: "muda pra 15h–17h", "empurra 1 hora", "estende até
  17h";
- **Cancelar compromisso**: "cancela aquela reunião", "apaga o compromisso #3";
- **Consultar agenda**: "o que tenho amanhã?", "tem algo sobre o projeto?",
  "qual é minha semana?";
- **Gerenciar lembretes**: "ativa os lembretes da agenda", "desliga os
  lembretes", "muda a antecedência para 30 minutos".

Não use para **recorrência automática** ("toda segunda às 10h"): crie eventos
individuais com datas explícitas confirmadas, um a um, ou diga que não é
suportada. Nem para **contas a vencer, finanças ou tarefas pessoais avulsas**
— use a skill própria do domínio. Nunca guarde **senhas, tokens ou PII** em
título, descrição ou local.

## Ferramentas

Use só estas:

- `shell` para executar o script Python (`agenda/schedule_manager.py`);
- `file_write` para instalar/atualizar o módulo e para escrever o arquivo de
  argumentos JSON de cada chamada;
- `file_read` para verificar se o módulo já existe na instalação;
- `cron_add`, `cron_list`, `cron_update`, `cron_remove` para os lembretes;
- `ask_user` (opcional) para desambiguar quando houver mais de um candidato.

Não use `memory_store` para compromissos nem JSON com texto livre do usuário
inline no shell (aspas quebram; conteúdo pode virar comando) — use arquivo de
argumentos ("Uso básico"). Nunca `python -c`/`python -m` inline (bloqueados
pela política de skills Python); detecte o intérprete no início do fluxo, uma
vez por sessão ("Instalação") — não só depois do erro.

Fallbacks: sem `shell`/`file_write`, diga que não consegue ler/gravar a agenda
nesta sessão — nunca afirme ter salvado o que não salvou. Sem `cron_*`, avise
que o lembrete **não** foi agendado (não finja) e que `due_soon` pode ser
conferido manualmente. Sem `choices` em `ask_user`, pergunte em texto livre.

## Fonte de verdade / dados

Os dados ficam ao lado do script, no workspace do agente:

| Arquivo | Papel |
|---|---|
| `agenda/schedules.json` | Agenda inteira (criado na **primeira escrita**; leituras não criam o arquivo) |
| `agenda/audit.jsonl` | Trilha append-only de mutações (operação, ids, ator, instante); nunca é reescrito |
| `agenda/schedules.json.lock` | Arquivo de lock entre processos; transitório |
| `agenda/args.json` | Arquivo de argumentos da chamada atual (sobrescrito a cada chamada) |

Leia o estado sempre pelo script (ele carrega o DB sob lock); só grave pelos
comandos, que salvam o arquivo completo com escrita atômica. Ele valida o
schema inteiro na carga: `schedules.json` ilegível/inválido → falha **sem
tocar no arquivo**. Nunca sobrescreva um ledger ilegível; avise o usuário e
peça a restauração de um backup válido criado pelo operador.

### Formato de `schedules.json`

Mantenha exatamente este formato (não invente campos):

```json
{
  "config": {"timezone": "America/Sao_Paulo", "reminder_minutes": 15},
  "next_id": 1,
  "schedules": [
    {
      "id": 1,
      "title": "Reunião de equipe",
      "start": "2026-12-15 14:00",
      "end": "2026-12-15 15:30",
      "location": "Sala A",
      "description": "Discussão do trimestral",
      "created_by": "",
      "reminded": false
    }
  ]
}
```

Contrato de persistência (v1.1.0):

- `next_id` é monotônico e nunca retrocede — nem no `delete`, nem no `reset`
  (id apagado nunca é reutilizado; após `reset`, o próximo evento **não** volta
  a ser `#1` — "#47 numa agenda zerada" é o comportamento esperado).
- Horários são ingênuos (`AAAA-MM-DD HH:MM`) interpretados no fuso de
  `config.timezone`. Trocar o fuso **reinterpreta** todos os horários já
  gravados (não há conversão nem migração automática) — avise a equipe antes
  de trocar.
- Config legada inválida (fuso inexistente, antecedência fora da faixa) é
  saneada em memória na leitura: fuso efetivo `America/Sao_Paulo`, sinalizado
  por `timezone_fallback: true` no `time`; a correção só grava na próxima
  escrita. Registro inválido, id duplicado ou data impossível, porém, reprova
  o schema inteiro (fail-closed, sem tocar no arquivo).
- **Migração v1.0.0 → v1.1.0** (formato de `schedules.json` inalterado; DB
  válido continua válido): `add`/`update` com conflito **não salvam nada** até
  aceite explícito (`accept_conflict`); `due_soon` virou *peek* (não marca
  `reminded`; quem marca é `ack_reminders`, após a entrega). Ao atualizar,
  reinstale o módulo (a instalação detecta a versão antiga) e atualize o job
  com `cron_update` na mesma operação — job antigo sem o `ack` reenvia o mesmo
  lembrete a cada ciclo até ser atualizado.

## Instalação (uma vez por workspace)

1. Confira com `file_read` se `agenda/schedule_manager.py` existe:
   - **Existe** → detecte o intérprete uma vez por sessão com `time`
     (`python3`, senão `python`, senão `py` no Windows; reuse o que responder)
     e compare `module_version` com `1.1.0` (versão do módulo, distinta da
     `version` do frontmatter): igual e `status: ok` → atualizada, não
     reescreva; diferente ou ausente (script antigo, sem o campo) →
     **atualize** recriando o arquivo com o bloco de "Módulo
     schedule_manager.py". Nunca execute script pré-existente sem conferir a
     versão — arquivo plantado, adulterado ou antigo não vale só por existir.
   - **Não existe** → crie `agenda/` e `agenda/schedule_manager.py` com
     `file_write`, copiando **exatamente** o bloco de "Módulo
     schedule_manager.py" (final deste arquivo), sem alterar uma linha.
     Nunca digite o módulo de memória; sempre copie do bloco.
2. Se ainda não detectou, detecte o intérprete com `time` (mesma ordem do
   passo 1), uma vez por sessão, e reutilize-o. Erro "arquivo não encontrado"
   aqui significa arquivo ainda não criado (passo 1), não intérprete ausente.
3. Valide em três passos (nunca só `time`):
   - `time` responde `status: ok` e `"module_version": "1.1.0"`;
   - SHA-256 confere com o publicado na seção do módulo (PowerShell:
     `Get-FileHash agenda/schedule_manager.py -Algorithm SHA256`; bash:
     `sha256sum agenda/schedule_manager.py`). Se divergir, recopie o bloco;
   - smoke test real no DB: `add` de evento temporário com
     `start_time`/`end_time` válidos derivados do `time` acima (ex.:
     `{"title": "__teste_instalacao__", ...}` via arquivo de argumentos),
     `get` pelo id retornado e `delete` do mesmo id. O smoke avança `next_id`
     em 1 — esperado e inofensivo.
4. Se qualquer passo falhar, releia o bloco e recrie o arquivo.

Fuso padrão: `America/Sao_Paulo`; ajuste com o comando `config` se a equipe
estiver em outro fuso.

## Uso básico

**Transporte de argumentos (nunca JSON inline com texto do usuário).** A cada
chamada:

1. Escreva os argumentos com `file_write` em `agenda/args.json` — um objeto
   JSON, ex.: `{"title": "Reunião d'hoje", "start_time": "2026-12-16 15:00"}`.
2. Execute no `shell`, na raiz do workspace:
   `<python> agenda/schedule_manager.py <comando> agenda/args.json`.

Escreva um `args.json` novo antes de **cada** chamada; nunca paralelize
ajustes no mesmo arquivo. Alternativa com redirecionamento de entrada:
`<python> agenda/schedule_manager.py <comando> < agenda/args.json` (o script
também lê de `stdin` sem caminho). JSON inline (`'<json>'` como último
argumento) só para chamadas sem texto livre (ex.: `time`, `upcoming`) —
título/local/descrição do usuário sempre via arquivo: aspas simples quebram o
comando e, em shell POSIX, conteúdo fora das aspas vira comando. O script
rejeita argumentos excedentes (`argv[3:]`).

Regras de operação:

- Data/hora **sempre** estritas `AAAA-MM-DD HH:MM` (24h, dois dígitos por
  campo). Converta expressões naturais ("amanhã às 15h", "segunda que vem de
  manhã") antes de chamar. Hora atual: só o `time` do script — nunca
  `date +%F` nem relógio do sistema fora dele.
- Toda resposta é JSON: `status: ok`, `status: error` ou (no `due_soon`)
  `reminders_due`/`no_upcoming`. Erro volta `status: error` mesmo com exit 0
  — mostre `message`, corrija os argumentos, não invente resultados.
- Validações de entrada (todas → `status: error`, sem gravar nada): `title`
  string não-vazia após strip (máx. 200); `location` e `created_by`/`actor`
  são strings (máx. 200/64); `description` string (máx. 2000); textos curtos
  têm espaços/quebras de linha colapsados em um espaço (nada de `repr` de
  lista/dict, nada de título numérico); `id` inteiro não-booleano > 0 (`1.9`,
  `true`, `"1"` rejeitados); datas na regex estrita e `end > start`;
  `reminder_minutes` inteiro 1–1440; `hours` do `upcoming` número finito em
  (0, 720]. `null` em campo opcional = omitido, exceto `title`/`start_time`
  (obrigatórios: `null` é erro).
- `status: conflict` → nada foi salvo: siga "Fluxos obrigatórios" antes de
  qualquer nova escrita.

### Comandos

| Comando | Argumentos | O que faz |
|---|---|---|
| `time` | `{}` | Data/hora atual no fuso efetivo, `timezone`, `timezone_fallback`, `module_version` |
| `config` | `{"timezone"? ∈ IANA, "reminder_minutes"? ∈ 1..1440, "actor"?}` | Ajusta fuso (validado com `ZoneInfo`; inválido/null/vazio é erro) e antecedência do lembrete (padrão 15). Sem nenhuma das duas chaves → erro. Após mudar o fuso, atualize o job de lembretes (ver "Lembretes automáticos") |
| `add` | `{"title", "start_time", "end_time"?, "location"?, "description"?, "actor"?, "accept_conflict"?}` | Cria **somente se não houver conflito** (ou com `accept_conflict: true`); fim = início + 1h se omitido. Com conflito e sem aceite: `status: conflict`, `saved: false`, `conflicts`, `suggestions` — nada gravado, id não consumido |
| `get` | `{"id"}` | Detalha um compromisso |
| `list` | `{"start_after"?, "start_before"?, "limit"?: 100, "offset"?: 0}` | Lista filtrando **apenas pelo início** (`start_after ≤ start ≤ start_before`); `lo > hi` é erro. `count` = total que casa; `schedules` = página (`limit` máx. 500) |
| `update` | `{"id", "title"?, "start_time"?, "end_time"?, "location"?, "description"?, "actor"?, "accept_conflict"?}` | Três ramos de horário: ambos → usa ambos; só início → início + duração atual; só fim → início atual + novo fim. Sem nenhum campo de alteração → erro. `reminded` **não** é aceito aqui (só `ack_reminders` marca). Com conflito e sem aceite: `status: conflict`, `saved: false`, `previous` completo, nada gravado |
| `delete` | `{"id", "actor"?}` | Apaga um compromisso (devolve o registro apagado em `deleted`) |
| `search` | `{"keyword", "limit"?, "offset"?}` | Busca sem acento/caixa (`casefold` + NFKD) em título, descrição e local; `#3` ou `3` também casa pelo id. `count` = total; `keyword` ecoa o texto original |
| `conflict` | `{"start_time", "end_time"?}` | Verifica a faixa (fim omitido = início + 1h, igual ao `add`) |
| `suggest` | `{"start_time", "end_time"?}` | Até 2 horários livres da mesma duração: varredura de 15 em 15 min a partir do horário proposto (ou de agora, se passado), horizonte de 3 dias; pode incluir o próprio horário proposto quando livre |
| `upcoming` | `{"hours"?: 24, "limit"?, "offset"?}` | `end > now` e `start ≤ now + hours` — inclui compromissos **em andamento** |
| `due_soon` | `{"minutes"?: <reminder_minutes do config>, ∈ 0..1440}` | *Peek* de lembretes (não marca nada): não lembrados, com `start ≤ now + minutes` e `end > now` (inclui já iniciados não terminados). `status: reminders_due` com `due_ids` e `message`, ou `no_upcoming`. Uso do cron |
| `ack_reminders` | `{"ids": [int, ...], "actor"?}` | Marca `reminded=true` nos ids **depois** de o lembrete ser entregue ao canal; idempotente; ids inexistentes voltam em `missing_ids` |
| `reset` | `{"confirm": true, "actor"?}` | Apaga TODA a agenda mantendo `config` e `next_id`. Só após o fluxo em duas etapas com o usuário (ver "Apagar tudo") |

O `created_by` de um evento é o `actor` da criação — identificador do
principal autenticado no canal (ex.: quem pediu), preenchido pelo modelo a
partir da sessão; **nunca** argumento livre inventado ("chefia") nem
autoridade autodeclarada: omita se o principal estiver indisponível.
`created_by` não é aceito como argumento do `add` (o script rejeita com
mensagem de migração). Limitação declarada: o script não recebe identidade
assinada do host — a origem de `actor`/`created_by` é garantida pelo canal;
`audit.jsonl` registra operação, ids e ator informado para responsabilização.

## Fluxos obrigatórios

### Adicionar

1. Extraia título, início, fim, local e descrição da mensagem. Sem horário de
   fim, omita `end_time` (o script assume 1 hora) e avise essa presunção se o
   usuário não tiver dado a duração.
2. Preencha `actor` com o principal do canal, se disponível. Rode `add`.
3. Sem conflito (status `ok`) → confirme ao usuário com id, título, horário e
   local (omita campos vazios).
4. Com conflito (`status: conflict`, `saved: false` — **nada foi salvo**) →
   apresente o alerta, as `conflicts`, as `suggestions` e o candidato (título +
   faixa proposta) e espere a escolha do usuário:
   - escolher uma sugestão → novo `add` com a faixa sugerida (repassa pela
     checagem de conflito);
   - manter o horário proposto → novo `add` com os mesmos dados +
     `"accept_conflict": true`;
   - cancelar → nada a fazer (nada estava salvo); confirme que nada foi criado.
   A decisão pendente vive só nesta conversa (o script é stateless e não
   persiste estado pendente): referencie sempre o candidato pelo título +
   faixa; havendo mais de um conflito pendente na conversa, exija a referência
   explícita e nunca aplique um "1" ambíguo ao compromisso errado.

### Modificar

1. Com id conhecido → `update` direto. Sem id, use `list`/`search` e anote o
   horário atual (o retorno traz `previous` completo, com todos os campos do
   registro). Mais de um candidato → liste-os e peça que o usuário escolha.
2. Passe os dois horários quando o usuário disser a faixa ("muda pra
   15h–17h" → `start_time` **e** `end_time`); só o início quando disser só o
   começo (duração preservada); só o fim para estender/encurtar.
3. Sem conflito → confirme a mudança. Com conflito (`status: conflict`,
   `saved: false`) → apresente as sugestões e ofereça as mesmas três saídas:
   ajustar (novo `update` com a sugestão) / manter o novo horário (reenvie o
   mesmo `update` com `"accept_conflict": true`) / desistir (nada a fazer — o
   evento continua como estava). O script só recheca conflito quando o horário
   efetivamente muda — mudar só título/local/descrição não gera `conflict`.
   Para restaurar um horário já aceito, envie outro `update` com todos os
   campos de `previous`; mudar o horário zera `reminded` de propósito (o
   lembrete volta a valer para o novo horário).

### Deletar

1. Pedido claro com id ("cancela o #5") → mostre o registro (`get`) e apague
   com `delete`, mostrando o que foi apagado. Id inexistente → mostre o `error`
   do script; nada foi apagado, não confirme exclusão.
2. Descrição vaga ("cancela aquela reunião") → `list`/`search` primeiro;
   mais de um resultado → confirme com o usuário antes de apagar. Nunca apague
   por adivinhação.

### Consultar

- "o que tenho amanhã?" → `list {"start_after": "<amanhã> 00:00", "start_before": "<amanhã> 23:59"}`.
  Atenção: o filtro é pelo **início** — um evento que começa hoje à noite e
  atravessa a meia-noite não aparece na lista de amanhã; para incluí-lo,
  alargue `start_after` para o dia anterior ou consulte por `search`/`get`.
- "minha semana" → `list` de segunda 00:00 a domingo 23:59 da semana corrente.
- "tem algo sobre X?" → `search {"keyword": "x"}` (sem acento, caixa livre).
- "o que está acontecendo agora / nas próximas N horas?" → `upcoming`
  (inclui eventos em andamento).
- Resultado vazio (`count: 0`): diga explicitamente que nada foi encontrado
  para o filtro; não invente itens nem reutilize resultados de outra consulta.

### Configurar

1. Valide com o usuário o novo fuso (IANA, ex.: `America/Sao_Paulo`) ou a
   antecedência (1–1440 min). Passe `actor` com o principal do canal.
2. Rode `config`. Fuso inválido é erro — mostre `message`, não grave nada.
3. Se o fuso mudou e o job de lembretes existir, atualize-o (`cron_list` →
   `cron_update`) com o novo fuso e o payload vigente, na mesma operação
   (trocar o fuso reinterpreta os horários gravados — ver "Contrato").

### Apagar tudo (`reset`)

1. Leia a agenda (`list` sem faixa) e mostre ao usuário a contagem e os ids.
2. Peça confirmação explícita sobre **apagar toda a agenda** e espere a
   resposta do usuário — o `{"confirm": true}` do script só é enviado depois
   dessa confirmação na conversa. Nunca forneça a confirmação por conta própria.
3. Rode `reset` e confirme quantos foram apagados (`next_id` não retrocede —
   ver "Contrato").

### Linguagem natural (converta antes de chamar o script)

| O usuário diz | Conversão |
|---|---|
| "amanhã às 15h" | data de amanhã + `15:00` |
| "segunda que vem de manhã" | próxima segunda + hora a confirmar (ver abaixo) |
| "depois de amanhã às 20h" | data +2 dias + `20:00` |
| "empurra 1 hora" | início e fim somam +1h (`update` com os dois) |
| "adianta meia hora" | início e fim subtraem 30min (`update` com os dois) |
| "muda pra 15h" | só novo `start_time` (duração preservada) |
| "muda pra 15h–17h" | `start_time` **e** `end_time` |
| "estende até 17h" | apenas o `end_time` |
| "cancela aquela reunião" | `search` → confirmar → `delete` |

Limites e presunções (avise, nunca finja): "de manhã"/"de noite" sem hora não
viram `09:00` silencioso — pergunte a hora exata ou assuma `09:00` dizendo
explicitamente "interpretei 'de manhã' como 09:00; pode ajustar" antes de
salvar. "Segunda que vem": hoje sendo segunda, é a da próxima semana (+7
dias); "esta segunda" é a desta semana — se já passou, confirme antes.
Recorrência ("toda segunda às 10h") não é suportada: diga isso e crie eventos
individuais com datas confirmadas, um a um. Dia inteiro e viagens multi-dia
exigem início e fim explícitos confirmados (sem fim, o script assume 1h —
avise). Ambiguidade real (vários itens casam ou falta informação essencial):
liste as opções ou pergunte com `ask_user`; nunca escolha sozinho. Se faltar
só o horário de um novo compromisso, ofereça horários livres com
`suggest`/`list` (o `suggest` sem conflito devolve o próprio proposto e o
próximo livre) em vez de chutar.

## Lembretes automáticos (cron)

Quando o usuário pedir para ativar os lembretes da agenda, rode `cron_list`
antes: se já existir o job `agenda-lembretes`, **atualize-o** com
`cron_update` (payload e fuso vigentes) em vez de criar outro; só crie com
`cron_add` quando não existir. Valores da chamada (mapeie para o schema
exato da tool disponível na sessão):

```
name: agenda-lembretes
schedule: "*/5 * * * *" (a cada 5 minutos)
timezone: <timezone do config da agenda>
allowed_tools: ["shell"]
payload (agentTurn):
  AUTÔNOMO: Verificação de lembretes da agenda. Passos:
  1) Execute o peek (sem "minutes": vale o reminder_minutes do config):
     <python> agenda/schedule_manager.py due_soon agenda/args.json
     com agenda/args.json = {}
  2) Leia o JSON:
     - status "reminders_due": entregue ao operador exatamente o campo
       "message" e, somente depois da entrega, execute
       ack_reminders com {"ids": <due_ids>} (reescreva agenda/args.json).
     - status "no_upcoming": responda exatamente NO_REPLY, sem mais texto.
     - status "error": NÃO faça ack; entregue ao operador:
       "Erro na agenda: <message do JSON>".
```

Cada compromisso é avisado uma única vez: `due_soon` só espreita (antecedência
= `reminder_minutes` do config, padrão 15 min — nada de 20 min fixo no
payload); `ack_reminders`, só após a entrega confirmada ao canal, marca
`reminded=true`. Falha na entrega → ninguém marca nada e o próximo ciclo
tenta de novo. A janela inclui eventos já iniciados e não terminados
(catch-up): atraso do cron além do início não perde o lembrete. Ao remarcar,
o script zera a flag e o lembrete volta a valer. Silêncio exato: `NO_REPLY`
sozinho quando `no_upcoming`.

Administrar jobs: `cron_list` para ver (pelo nome do job), `cron_update` para
atualizar o mesmo job, `cron_remove` para desligar quando o usuário pedir —
confirme informando quais foram apagados. Sem `cron_*`, avise que nada foi
agendado — nunca afirme ter agendado.

## Formato de resposta ao usuário

Ao mostrar compromissos, use (omitindo as linhas Local/Obs quando vazias, e
mostrando a data do fim quando o evento cruza de dia):

```
📅 #1 Reunião de equipe
   Quando: 15/12/2026, 14:00 ~ 15:30
   Local: Sala A
   Obs: discussão do trimestral
```

Confirmações incluem sempre id **e título** (mais horário/local quando
houver): `add`/`update` → "Salvei #5 'Reunião' em 15/12/2026, 14:00~15:30
(Sala A)."; `delete` → "Apaguei #5 'Reunião' (15/12/2026, 14:00~15:30)".
Nunca inclua o caminho absoluto de `schedules.json` nem detalhes internos.

Conflito (sempre ofereça as três saídas, nomeando o candidato):

```
⚠️ Conflito de horário! "Reunião" (15/12, 14:00~15:30) sobrepõe:
  - #3 Alinhamento (14:00~15:30)
  Nada foi salvo ainda.

💡 Opções livres:
  1. 15:30 ~ 16:30
  2. 16:00 ~ 17:00

Para "Reunião" das 14:00, responda: "1" ou "2" para mover,
"manter" para salvar mesmo assim, ou "cancelar" para não salvar nada.
```

Sem sugestões (`suggestions: []`): diga que não há horário livre nos próximos
3 dias para essa duração e pergunte outro dia/horário — não ofereça opções
vazias.

## Módulo schedule_manager.py

Versão do módulo: `1.1.0`. SHA-256 do bloco abaixo (conferir após instalar):
`7aee77bceeb85d8edeae23b48d540d8a28ae9b83992edc14adc073bdfd9753dd`

Para instalar ou atualizar, copie o bloco abaixo para
`agenda/schedule_manager.py` via `file_write`, sem nenhuma alteração:

```python
# -*- coding: utf-8 -*-
"""Gerenciador de agenda compartilhada para ZeroClaw.

Uso (preferencial: argumentos por arquivo, sem quoting de shell):
    python agenda/schedule_manager.py <comando> agenda/args.json
    python agenda/schedule_manager.py <comando> < agenda/args.json   (stdin)

JSON inline como ultimo argumento so para chamadas sem texto livre do usuario.

Armazenamento: schedules.json no mesmo diretorio do script, com lock entre
processos e escrita atomica. Requisitos: apenas a biblioteca padrao (Py3.9+).
"""
import json
import math
import os
import re
import sys
import unicodedata
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta

MODULE_VERSION = "1.1.0"
BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "schedules.json")
LOCK = DB + ".lock"
AUDIT = os.path.join(BASE, "audit.jsonl")
FMT = "%Y-%m-%d %H:%M"
TIME_RE = re.compile(r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$")
DEFAULT_CONFIG = {"timezone": "America/Sao_Paulo", "reminder_minutes": 15}
MAX_TITLE, MAX_SHORT, MAX_DESC, MAX_ACTOR = 200, 200, 2000, 64
MAX_PAGE = 500
MAX_REMINDER = 1440
SUGGEST_STEP = timedelta(minutes=15)
SUGGEST_HORIZON = timedelta(days=3)


class Die(Exception):
    """Erro tratado: vira {"status": "error", "message": ...} em main."""


def die(message):
    raise Die(str(message))


# ---------------------------------------------------------------- basics
@contextmanager
def db_lock():
    """Lock exclusivo entre processos em torno de load->modify->save."""
    fd = os.open(LOCK, os.O_CREAT | os.O_RDWR, 0o600)
    try:
        if os.name == "nt":
            import msvcrt
            if os.fstat(fd).st_size == 0:
                os.write(fd, b"0")
            os.lseek(fd, 0, os.SEEK_SET)
            msvcrt.locking(fd, msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        try:
            if os.name == "nt":
                import msvcrt
                os.lseek(fd, 0, os.SEEK_SET)
                msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(fd, fcntl.LOCK_UN)
        except OSError:
            pass
        os.close(fd)


def _parse_stored(value):
    """datetime de um horario ja validado; None se invalido."""
    if not isinstance(value, str) or not TIME_RE.match(value):
        return None
    try:
        return datetime.strptime(value, FMT)
    except ValueError:
        return None


def effective_tz(raw):
    """(fuso efetivo, ocorreu fallback?) para um timezone configurado."""
    if isinstance(raw, str) and raw.strip():
        tz = raw.strip()
        try:
            from zoneinfo import ZoneInfo
            ZoneInfo(tz)
            return tz, False
        except Exception:
            pass
    return DEFAULT_CONFIG["timezone"], True


def validate_db(db):
    """Valida o schema inteiro na carga (fail-closed).

    Registro invalido / id duplicado / data imposivel reprova TUDO sem tocar
    no arquivo. Config invalida legada e saneada em memoria (fuso efetivo =
    padrao, com _tz_fallback sinalizado); next_id <= maior id e reparado para
    max+1 em memoria. Nada disto grava: a correcao so persiste na proxima
    escrita bem-sucedida.
    """
    if not isinstance(db, dict):
        die("schedules.json invalido: a raiz deve ser um objeto JSON.")
    problems = []
    schedules = db.get("schedules")
    if not isinstance(schedules, list):
        problems.append("'schedules' ausente ou nao e lista")
        schedules = []
    cfg_raw = db.get("config", {})
    if not isinstance(cfg_raw, dict):
        problems.append("'config' nao e objeto")
        cfg_raw = {}
    nxt = db.get("next_id", 1)
    if isinstance(nxt, bool) or not isinstance(nxt, int) or nxt < 1:
        problems.append("'next_id' invalido")
        nxt = 1
    seen, max_id = set(), 0
    for i, s in enumerate(schedules):
        where = "schedules[%d]" % i
        if not isinstance(s, dict):
            problems.append("%s nao e objeto" % where)
            continue
        sid = s.get("id")
        if isinstance(sid, bool) or not isinstance(sid, int) or sid <= 0:
            problems.append("%s: 'id' invalido" % where)
        else:
            if sid in seen:
                problems.append("%s: id %d duplicado" % (where, sid))
            seen.add(sid)
            max_id = max(max_id, sid)
        title = s.get("title")
        if not isinstance(title, str) or not title.strip():
            problems.append("%s: 'title' ausente/vazio" % where)
        st, et = _parse_stored(s.get("start")), _parse_stored(s.get("end"))
        if st is None or et is None:
            problems.append("%s: 'start'/'end' fora de AAAA-MM-DD HH:MM" % where)
        elif et <= st:
            problems.append("%s: 'end' nao é depois de 'start'" % where)
        for key in ("location", "description", "created_by"):
            if key in s and not isinstance(s[key], str):
                problems.append("%s: '%s' nao e string" % (where, key))
        if "reminded" in s and not isinstance(s["reminded"], bool):
            problems.append("%s: 'reminded' nao e booleano" % where)
    if problems:
        shown = "; ".join(problems[:10])
        extra = " (+%d outros)" % (len(problems) - 10) if len(problems) > 10 else ""
        die("schedules.json invalido -- arquivo NAO alterado. Corrija ou "
            "restaure um backup valido. Problemas: %s%s" % (shown, extra))
    tz_eff, fallback = effective_tz(cfg_raw.get("timezone"))
    rem = cfg_raw.get("reminder_minutes", DEFAULT_CONFIG["reminder_minutes"])
    if isinstance(rem, bool) or not isinstance(rem, int) or not 1 <= rem <= MAX_REMINDER:
        rem = DEFAULT_CONFIG["reminder_minutes"]
    db["config"] = {"timezone": tz_eff, "reminder_minutes": rem}
    db["_tz_fallback"] = fallback
    db["_tz_configured"] = cfg_raw.get("timezone")
    db["next_id"] = max(nxt, max_id + 1)
    db["schedules"] = schedules
    return db


def load_db():
    if os.path.exists(DB):
        try:
            with open(DB, encoding="utf-8") as f:
                parsed = json.load(f)
        except (ValueError, UnicodeDecodeError):
            die("schedules.json ilegivel (JSON invalido) -- arquivo NAO "
                "alterado. Restaure um backup valido.")
        except OSError as exc:
            die("schedules.json ilegivel (%s) -- arquivo NAO alterado."
                % type(exc).__name__)
        return validate_db(parsed)
    return validate_db({"config": dict(DEFAULT_CONFIG), "next_id": 1,
                        "schedules": []})


def save_db(db):
    """Escrita atomica: tmp unico por processo + os.replace. Sob o lock."""
    clean = {k: v for k, v in db.items() if not str(k).startswith("_")}
    tmp = "%s.%d.%s.tmp" % (DB, os.getpid(), uuid.uuid4().hex)
    try:
        with open(tmp, "x", encoding="utf-8", newline="\n") as f:
            json.dump(clean, f, ensure_ascii=False, indent=2)
            f.flush()
            try:
                os.fsync(f.fileno())
            except OSError:
                pass
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        os.replace(tmp, DB)
        if os.name != "nt":  # fsync do diretorio (best-effort, POSIX)
            try:
                dfd = os.open(BASE, os.O_RDONLY)
                try:
                    os.fsync(dfd)
                finally:
                    os.close(dfd)
            except OSError:
                pass
    finally:
        try:
            if os.path.exists(tmp):
                os.remove(tmp)
        except OSError:
            pass


def append_audit(db, detail):
    """Trilha append-only (best-effort): op, ids, ator, instante. Sem titulos."""
    try:
        rec = {"ts": now_local(db["config"]).strftime(FMT), "op": detail["op"],
               "actor": detail.get("actor", "")}
        for k, v in detail.items():
            if k not in ("op", "actor"):
                rec[k] = v
        with open(AUDIT, "a", encoding="utf-8", newline="\n") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    except (OSError, ValueError):
        pass


def out(payload):
    """Saida JSON sempre em UTF-8 (bytes) -- nao quebra em stdout cp1252."""
    text = json.dumps(payload, ensure_ascii=False, indent=2)
    buf = getattr(sys.stdout, "buffer", None)
    if buf is not None:
        buf.write((text + "\n").encode("utf-8"))
        buf.flush()
    else:
        print(text)


def now_local(cfg):
    tz, _ = effective_tz(cfg.get("timezone"))
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo(tz)).replace(tzinfo=None)
    except Exception:
        # host sem tzdata (ex.: Python Windows stock): relogio do sistema,
        # que e o comportamento que effective_tz sinaliza como fallback
        return datetime.now()


def parse_time(value, field):
    """Formato estrito AAAA-MM-DD HH:MM (2 digitos por campo)."""
    if not isinstance(value, str) or not TIME_RE.match(value.strip()):
        die("Campo '%s' ausente ou invalido: use AAAA-MM-DD HH:MM exato "
            "(ex.: 2026-12-15 14:30)" % field)
    try:
        return datetime.strptime(value.strip(), FMT)
    except ValueError:
        die("Tempo invalido em '%s' (%r): use AAAA-MM-DD HH:MM, ex.: "
            "2026-12-15 14:30" % (field, value))


def parse_args():
    if len(sys.argv) < 2:
        die("Uso: schedule_manager.py <comando> agenda/args.json "
            "(ou < agenda/args.json via stdin)")
    if len(sys.argv) > 3:
        die("Argumentos excedentes: passe apenas <comando> e o arquivo JSON.")
    command = sys.argv[1].strip().lower()
    raw = None
    if len(sys.argv) > 2 and sys.argv[2].strip():
        arg = sys.argv[2].strip()
        if arg.startswith("{") or arg.startswith("["):
            raw = arg  # legado: apenas chamadas sem texto livre do usuario
        elif os.path.isfile(arg):
            try:
                with open(arg, encoding="utf-8") as f:
                    raw = f.read()
            except OSError:
                die("Nao foi possivel ler o arquivo de argumentos: %s" % arg)
        else:
            die("O argumento deve ser um caminho de arquivo .json existente "
                "(preferencial) ou JSON inline {...}.")
    if raw is None:
        try:
            if not sys.stdin.isatty():
                data = sys.stdin.read().strip()
                if data:
                    raw = data
        except Exception:
            raw = None
    args = {}
    if raw and raw.strip():
        try:
            args = json.loads(raw)
        except ValueError:
            die("Argumentos JSON invalidos: escreva um objeto JSON valido "
                "em agenda/args.json via file_write.")
    if not isinstance(args, dict):
        die("Os argumentos devem ser um objeto JSON.")
    return command, args


# ---------------------------------------------------------------- validadores
def collapse_ws(value):
    return re.sub(r"\s+", " ", value).strip()


def opt_str(args, key, maxlen, required=False):
    """String opcional/obrigatoria: tipo, vazio e tamanho validados.

    Ausente -> None (ou erro, se required). null em campo opcional -> "".
    """
    if key not in args:
        if required:
            die("O campo '%s' e obrigatorio." % key)
        return None
    v = args[key]
    if v is None:
        if required:
            die("O campo '%s' e obrigatorio." % key)
        return ""
    if not isinstance(v, str):
        die("O campo '%s' deve ser uma string." % key)
    v = collapse_ws(v)
    if required and not v:
        die("O campo '%s' nao pode ficar vazio." % key)
    if len(v) > maxlen:
        die("O campo '%s' excede %d caracteres." % (key, maxlen))
    return v


def parse_actor(args):
    return opt_str(args, "actor", MAX_ACTOR) or ""


def accept_conflict(args):
    if "accept_conflict" not in args or args["accept_conflict"] is None:
        return False
    if not isinstance(args["accept_conflict"], bool):
        die("'accept_conflict' deve ser booleano (true/false).")
    return args["accept_conflict"]


def validate_id(value):
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        die("Informe um 'id' inteiro valido (> 0).")
    return value


def int_param(args, key, default, lo, hi):
    if key not in args or args[key] is None:
        return default
    v = args[key]
    if isinstance(v, bool) or not isinstance(v, int) or not lo <= v <= hi:
        die("'%s' deve ser um inteiro entre %d e %d." % (key, lo, hi))
    return v


def page_params(args):
    limit = int_param(args, "limit", 100, 1, MAX_PAGE)
    offset = int_param(args, "offset", 0, 0, 1000000)
    return limit, offset


def paginate(rows, limit, offset):
    return rows[offset:offset + limit]


def present(args, key):
    """Chave presente e nao-nula (null em campo opcional = omitido)."""
    return key in args and args[key] is not None


def public(s):
    return {
        "id": s["id"],
        "title": s["title"],
        "start": s["start"],
        "end": s["end"],
        "location": s.get("location", ""),
        "description": s.get("description", ""),
        "created_by": s.get("created_by", ""),
        "reminded": bool(s.get("reminded", False)),
    }


def candidate_public(title, start, end, location, description, created_by):
    """Registro proposto (ainda nao salvo): id None explicito."""
    return {"id": None, "title": title, "start": start, "end": end,
            "location": location, "description": description,
            "created_by": created_by, "reminded": False}


# ---------------------------------------------------------------- tempos
def s_start(s):
    return _parse_stored(s["start"])


def s_end(s):
    return _parse_stored(s["end"])


def fmt_br(dt):
    return dt.strftime("%d/%m/%Y %H:%M")


def overlaps(a_start, a_end, b_start, b_end):
    return a_start < b_end and b_start < a_end


def find_conflicts(db, start, end, exclude_id=None):
    hits = []
    for s in db["schedules"]:
        if s["id"] == exclude_id:
            continue
        if overlaps(start, end, s_start(s), s_end(s)):
            hits.append(public(s))
    hits.sort(key=lambda s: (s["start"], s["id"]))
    return hits


def ceil_minute(dt):
    if dt.second or dt.microsecond:
        return dt.replace(second=0, microsecond=0) + timedelta(minutes=1)
    return dt.replace(second=0, microsecond=0)


def build_suggestions(db, start, end, exclude_id=None):
    """Ate 2 horarios livres da mesma duracao.

    Varredura para frente, passo de 15 min, do proposto (ou de agora, se o
    proposto ja passou), com horizonte de 3 dias. Sem filtro de madrugada:
    qualquer hora livre e valida; quem decide e o usuario. Se o proposto
    estiver livre, ele e a primeira sugestao.
    """
    duration = end - start
    begin = max(start, ceil_minute(now_local(db["config"])))
    horizon = begin + SUGGEST_HORIZON
    suggestions = []
    cur = begin
    while cur + duration <= horizon and len(suggestions) < 2:
        if not find_conflicts(db, cur, cur + duration, exclude_id):
            suggestions.append({"start": cur.strftime(FMT),
                                "end": (cur + duration).strftime(FMT)})
        cur += SUGGEST_STEP
    return suggestions


def parse_range(args, require_end):
    """(start, end) estritos para conflict/suggest (`add` usa normalize)."""
    if not present(args, "start_time"):
        die("Informe 'start_time' (AAAA-MM-DD HH:MM).")
    st = parse_time(args["start_time"], "start_time")
    if present(args, "end_time"):
        et = parse_time(args["end_time"], "end_time")
    elif require_end:
        die("Informe 'end_time' (AAAA-MM-DD HH:MM).")
    else:
        et = st + timedelta(hours=1)  # mesmo default do add: 1 hora
    if et <= st:
        die("O fim (%s) deve ser depois do início (%s)."
            % (et.strftime(FMT), st.strftime(FMT)))
    return st, et


# ---------------------------------------------------------------- comandos
def cmd_config(db, args):
    cfg = db["config"]
    actor = parse_actor(args)
    allowed = {"timezone", "reminder_minutes", "actor"}
    extra = sorted(set(args) - allowed)
    if extra:
        die("Chaves nao suportadas em 'config': %s. Use: timezone, "
            "reminder_minutes." % ", ".join(extra))
    changed = {}
    if "timezone" in args:
        raw = args["timezone"]
        if not isinstance(raw, str) or not raw.strip():
            die("'timezone' deve ser uma string IANA nao-vazia "
                "(ex.: America/Sao_Paulo).")
        tz = raw.strip()
        try:
            from zoneinfo import ZoneInfo
            ZoneInfo(tz)
        except Exception:
            die("Timezone invalida: %r. Use um nome IANA valido." % raw)
        changed["timezone"] = tz
    if "reminder_minutes" in args:
        changed["reminder_minutes"] = int_param(
            args, "reminder_minutes", cfg["reminder_minutes"], 1, MAX_REMINDER)
    if not changed:
        die("Informe 'timezone' e/ou 'reminder_minutes' para alterar.")
    cfg.update(changed)
    save_db(db)
    payload = {"status": "ok", "config": dict(cfg)}
    return payload, {"op": "config", "actor": actor, **changed}


def cmd_time(db, args):
    cfg = db["config"]
    payload = {"status": "ok", "module_version": MODULE_VERSION,
               "now": now_local(cfg).strftime(FMT),
               "timezone": cfg.get("timezone") or DEFAULT_CONFIG["timezone"],
               "timezone_fallback": bool(db.get("_tz_fallback", False))}
    if payload["timezone_fallback"]:
        payload["timezone_configured"] = db.get("_tz_configured")
    return payload, None


def cmd_add(db, args):
    if "created_by" in args:
        die("'created_by' nao e argumento: informe 'actor' com o principal "
            "do canal (omitido se indisponivel).")
    actor = parse_actor(args)
    title = opt_str(args, "title", MAX_TITLE, required=True)
    if not present(args, "start_time"):
        die("O campo 'start_time' e obrigatorio (AAAA-MM-DD HH:MM).")
    st = parse_time(args["start_time"], "start_time")
    if present(args, "end_time"):
        et = parse_time(args["end_time"], "end_time")
    else:
        et = st + timedelta(hours=1)  # duracao padrao: 1 hora
    if et <= st:
        die("O fim (%s) deve ser depois do início (%s)."
            % (et.strftime(FMT), st.strftime(FMT)))
    location = opt_str(args, "location", MAX_SHORT) or ""
    description = opt_str(args, "description", MAX_DESC) or ""
    conflicts = find_conflicts(db, st, et)  # ANTES de gravar qualquer coisa
    start_s, end_s = st.strftime(FMT), et.strftime(FMT)
    if conflicts and not accept_conflict(args):
        return {"status": "conflict", "saved": False,
                "schedule": candidate_public(title, start_s, end_s, location,
                                             description, actor),
                "conflicts": conflicts,
                "suggestions": build_suggestions(db, st, et),
                "message": "Conflito de horario: nada foi salvo. Escolha "
                           "uma sugestao, 'manter' (accept_conflict=true) "
                           "ou cancele."}, None
    sid = db["next_id"]
    db["next_id"] = sid + 1
    rec = {"id": sid, "title": title, "start": start_s, "end": end_s,
           "location": location, "description": description,
           "created_by": actor, "reminded": False}
    db["schedules"].append(rec)
    save_db(db)
    payload = {"status": "ok", "schedule": public(rec), "conflicts": conflicts}
    if conflicts:
        payload["suggestions"] = build_suggestions(db, st, et, exclude_id=sid)
    return payload, {"op": "add", "actor": actor, "id": sid}


def find_by_id(db, sid):
    sid = validate_id(sid)
    for s in db["schedules"]:
        if s["id"] == sid:
            return s
    die("Nenhum compromisso com id %s." % sid)


def cmd_get(db, args):
    rec = find_by_id(db, args.get("id"))
    return {"status": "ok", "schedule": public(rec)}, None


def cmd_list(db, args):
    lo = parse_time(args["start_after"], "start_after") if present(args, "start_after") else None
    hi = parse_time(args["start_before"], "start_before") if present(args, "start_before") else None
    if lo is not None and hi is not None and lo > hi:
        die("'start_after' deve ser <= 'start_before'.")
    limit, offset = page_params(args)
    rows = []
    for s in sorted(db["schedules"], key=lambda s: (s["start"], s["id"])):
        st = s_start(s)  # filtro apenas pelo INICIO (contrato documentado)
        if lo is not None and st < lo:
            continue
        if hi is not None and st > hi:
            continue
        rows.append(public(s))
    page = paginate(rows, limit, offset)
    return {"status": "ok", "count": len(rows), "returned": len(page),
            "limit": limit, "offset": offset, "schedules": page}, None


def cmd_update(db, args):
    if "reminded" in args:
        die("'reminded' nao pode ser definido por 'update' (use "
            "ack_reminders apos a entrega do lembrete).")
    actor = parse_actor(args)
    change_keys = [k for k in ("title", "start_time", "end_time", "location",
                               "description") if present(args, k)]
    if "title" in args and args["title"] is None:
        die("O campo 'title' nao pode ficar vazio.")
    if not change_keys:
        die("Informe ao menos uma alteracao: title, start_time, end_time, "
            "location ou description.")
    rec = find_by_id(db, args.get("id"))
    previous = public(rec)  # completo, ANTES de mutar
    cand = dict(rec)
    if "title" in args:
        cand["title"] = opt_str(args, "title", MAX_TITLE, required=True)
    time_changed = False
    has_s, has_e = present(args, "start_time"), present(args, "end_time")
    if has_s or has_e:
        old_st, old_et = s_start(rec), s_end(rec)
        duration = old_et - old_st
        if has_s and has_e:  # os dois: usar os dois
            st = parse_time(args["start_time"], "start_time")
            et = parse_time(args["end_time"], "end_time")
        elif has_s:          # so o inicio: manter a duracao
            st = parse_time(args["start_time"], "start_time")
            et = st + duration
        else:                # so o fim
            st, et = old_st, parse_time(args["end_time"], "end_time")
        if et <= st:
            die("O fim (%s) deve ser depois do inicio (%s)."
                % (et.strftime(FMT), st.strftime(FMT)))
        time_changed = (st, et) != (old_st, old_et)
        cand["start"], cand["end"] = st.strftime(FMT), et.strftime(FMT)
    if "location" in args:
        cand["location"] = opt_str(args, "location", MAX_SHORT) or ""
    if "description" in args:
        cand["description"] = opt_str(args, "description", MAX_DESC) or ""
    conflicts = []
    if time_changed:  # conflito so e (re)cheado quando o horario muda
        conflicts = find_conflicts(db, s_start(cand), s_end(cand),
                                   exclude_id=rec["id"])
    if conflicts and not accept_conflict(args):
        return {"status": "conflict", "saved": False,
                "schedule": public(cand), "previous": previous,
                "conflicts": conflicts,
                "suggestions": build_suggestions(db, s_start(cand),
                                                 s_end(cand),
                                                 exclude_id=rec["id"]),
                "message": "Conflito de horario: nada foi salvo. Escolha "
                           "uma sugestao, manter (accept_conflict=true) ou "
                           "desista."}, None
    if time_changed:
        cand["reminded"] = False  # horario mudou: lembrete volta a valer
    rec.update(cand)
    save_db(db)
    payload = {"status": "ok", "schedule": public(rec),
               "previous": previous, "conflicts": conflicts}
    if conflicts:
        payload["suggestions"] = build_suggestions(
            db, s_start(rec), s_end(rec), exclude_id=rec["id"])
    return payload, {"op": "update", "actor": actor, "id": rec["id"]}


def cmd_delete(db, args):
    actor = parse_actor(args)
    rec = find_by_id(db, args.get("id"))
    deleted = public(rec)
    db["schedules"] = [s for s in db["schedules"] if s["id"] != rec["id"]]
    save_db(db)
    return {"status": "ok", "deleted": deleted,
            "remaining": len(db["schedules"])}, \
        {"op": "delete", "actor": actor, "id": rec["id"]}


def fold_text(s):
    """casefold + sem acentos (NFKD sem marcas combinantes)."""
    decomposed = unicodedata.normalize("NFKD", s or "")
    return "".join(c for c in decomposed if not unicodedata.combining(c)).casefold()


def cmd_search(db, args):
    kw_raw = args.get("keyword")
    if not isinstance(kw_raw, str) or not kw_raw.strip():
        die("Informe 'keyword' (string nao-vazia) para a busca.")
    kw_raw = kw_raw.strip()
    if len(kw_raw) > 200:
        die("'keyword' excede 200 caracteres.")
    kw = fold_text(kw_raw)
    m = re.fullmatch(r"#?(\d{1,18})", kw_raw)
    id_match = int(m.group(1)) if m else None
    only_id = kw_raw.startswith("#")
    limit, offset = page_params(args)
    rows = []
    for s in sorted(db["schedules"], key=lambda s: (s["start"], s["id"])):
        hit = (id_match is not None and s["id"] == id_match) or (
            not only_id and (kw in fold_text(s["title"])
                             or kw in fold_text(s.get("description"))
                             or kw in fold_text(s.get("location"))))
        if hit:
            rows.append(public(s))
    page = paginate(rows, limit, offset)
    return {"status": "ok", "count": len(rows), "returned": len(page),
            "limit": limit, "offset": offset, "keyword": kw_raw,
            "schedules": page}, None


def cmd_conflict(db, args):
    st, et = parse_range(args, require_end=False)
    return {"status": "ok", "conflicts": find_conflicts(db, st, et)}, None


def cmd_suggest(db, args):
    st, et = parse_range(args, require_end=False)
    return {"status": "ok",
            "suggestions": build_suggestions(db, st, et)}, None


def cmd_upcoming(db, args):
    raw = args.get("hours", 24)
    if raw is None:
        raw = 24
    if isinstance(raw, bool) or not isinstance(raw, (int, float)) \
            or not math.isfinite(raw) or not 0 < raw <= 720:
        die("'hours' deve ser um numero finito entre 0 e 720.")
    limit, offset = page_params(args)
    now = now_local(db["config"])
    horizon = now + timedelta(hours=raw)
    rows = []
    for s in sorted(db["schedules"], key=lambda s: (s["start"], s["id"])):
        if s_end(s) > now and s_start(s) <= horizon:  # inclui em andamento
            rows.append(public(s))
    page = paginate(rows, limit, offset)
    return {"status": "ok", "now": now.strftime(FMT), "hours": raw,
            "count": len(rows), "returned": len(page),
            "limit": limit, "offset": offset, "schedules": page}, None


def cmd_due_soon(db, args):
    """PEEK de lembretes: nunca marca `reminded` (quem marca e o ack)."""
    cfg = db["config"]
    minutes = int_param(args, "minutes", cfg.get("reminder_minutes", 15),
                        0, MAX_REMINDER)
    now = now_local(cfg)
    horizon = now + timedelta(minutes=minutes)
    due = []
    for s in sorted(db["schedules"], key=lambda s: (s["start"], s["id"])):
        st, et = s_start(s), s_end(s)
        if s.get("reminded"):
            continue
        if st <= horizon and et > now:  # catch-up: ja iniciados contam
            due.append(s)
    if not due:
        return {"status": "no_upcoming"}, None
    lines = []
    for s in due:
        st = s_start(s)
        title = collapse_ws(s["title"])
        if st > now:
            delta = (st - now).total_seconds()
            when = ("começa agora" if delta <= 45
                    else "em %d min" % max(1, round(delta / 60)))
            lines.append("\U000023f0 Compromisso #%s \"%s\" começa às %s (%s)"
                         % (s["id"], title, fmt_br(st), when))
        else:
            lines.append("\U000023f0 Compromisso #%s \"%s\" já começou às %s "
                         "(termina às %s)"
                         % (s["id"], title, fmt_br(st), fmt_br(s_end(s))))
        loc = collapse_ws(s.get("location") or "")
        if loc:
            lines.append("   Local: %s" % loc)
    return {"status": "reminders_due",
            "due_ids": [s["id"] for s in due],
            "message": "\n".join(lines)}, None


def cmd_ack_reminders(db, args):
    """Marca reminded=true DEPOIS da entrega. Idempotente."""
    actor = parse_actor(args)
    ids = args.get("ids")
    if not isinstance(ids, list) or not ids or len(ids) > 500:
        die("Informe 'ids': lista nao-vazia de inteiros (ate 500).")
    acked, missing, changed = [], [], False
    seen = set()
    for raw_id in ids:
        rid = validate_id(raw_id)
        if rid in seen:
            continue
        seen.add(rid)
        rec = next((s for s in db["schedules"] if s["id"] == rid), None)
        if rec is None:
            missing.append(rid)
        else:
            acked.append(rid)
            if not rec.get("reminded"):
                rec["reminded"] = True
                changed = True
    if changed:
        save_db(db)
    payload = {"status": "ok", "acked_ids": acked, "missing_ids": missing}
    audit = {"op": "ack_reminders", "actor": actor, "ids": acked} if changed else None
    return payload, audit


def cmd_reset(db, args):
    """Apaga todos os compromissos. Mantem config E next_id (monotonico)."""
    if args.get("confirm") is not True:
        die('Para apagar tudo, envie {"confirm": true} -- somente apos a '
            "confirmacao explicita do usuario (ver fluxo 'Apagar tudo').")
    actor = parse_actor(args)
    removed = len(db["schedules"])
    db["schedules"] = []
    save_db(db)
    return {"status": "ok", "removed_count": removed,
            "message": "Todos os compromissos foram apagados."}, \
        {"op": "reset", "actor": actor, "removed_count": removed}


COMMANDS = {
    "config": cmd_config,
    "time": cmd_time,
    "add": cmd_add,
    "get": cmd_get,
    "list": cmd_list,
    "update": cmd_update,
    "delete": cmd_delete,
    "search": cmd_search,
    "conflict": cmd_conflict,
    "suggest": cmd_suggest,
    "upcoming": cmd_upcoming,
    "due_soon": cmd_due_soon,
    "ack_reminders": cmd_ack_reminders,
    "reset": cmd_reset,
}


def main():
    try:
        command, args = parse_args()
        handler = COMMANDS.get(command)
        if handler is None:
            die("Comando desconhecido: %r. Comandos: %s"
                % (command, ", ".join(sorted(COMMANDS))))
        with db_lock():  # load->modify->save sempre sob o mesmo lock
            db = load_db()
            payload, audit = handler(db, args)
            if audit is not None:
                append_audit(db, audit)
        out(payload)
    except Die as exc:
        # Erros tratados sao JSON com exit 0: o canal sempre ve o `message`,
        # sem depender de como o host trata exit != 0.
        try:
            out({"status": "error", "message": str(exc)})
        except (BrokenPipeError, OSError):
            pass
    except BrokenPipeError:
        pass
    except Exception as exc:  # nunca vazar traceback/caminhos
        try:
            out({"status": "error",
                 "message": "Erro interno inesperado (%s). Nenhuma gravacao "
                            "adicional foi aplicada apos a falha."
                            % type(exc).__name__})
        except (BrokenPipeError, OSError):
            pass


if __name__ == "__main__":
    main()
```

## Solução de problemas

- **Intérprete**: `python3: command not found` → detecte no início (`python3`
  → `python` → `py`) com `time`, uma vez por sessão ("Instalação").
- **`status: error` sobre formato/argumentos** → confira `AAAA-MM-DD HH:MM`
  estrito e reescreva `agenda/args.json` via `file_write` completo (títulos
  com apóstrofo/aspas são seguros nesse transporte; nunca JSON inline no
  shell). Leia sempre o `status` — erro chega como JSON mesmo com exit 0.
- **Arquivo corrompido/ilegível** → o script falha com `message` e **não**
  renomeia, apaga nem sobrescreve nada: peça ao operador backup válido ou
  inspeção manual assistida (o erro lista os problemas, ex.: ids duplicados).
- **Fuso errado/inválido** → `config {"timezone": "<IANA>"}` é validado na
  escrita e rejeitado se inexistente; confira com `time`
  (`timezone_fallback: true` = config legada saneada). Trocar o fuso
  reinterpreta horários gravados ("Contrato").
- **`status: conflict` ao salvar** → esperado: nada foi gravado. Reenvie com
  uma `suggestions` ou `"accept_conflict": true`, só conforme a escolha
  expressa do usuário para aquele candidato ("Fluxos obrigatórios").
- **Lembrete repetido a cada ciclo** → job anterior ao v1.1.0 sem `ack`:
  `cron_list` → `cron_update` com o payload vigente. Lembrete que nunca chega
  → confira se `ack_reminders` foi chamado **antes** da entrega (não deve) e
  se o evento já terminou (janela é `end > now`).
- **Script antigo no workspace** → `time` sem `module_version: 1.1.0` (ou
  versão diferente) = instalação desatualizada: recopie o bloco e rode o
  smoke test ("Instalação").
- **Horário de verão**: horários são ingênuos no fuso configurado; um horário
  inexistente na virada de DST não é detectado. Limitação conhecida —
  migrar para datetimes com fuso por evento é mudança de formato (major),
  fora do escopo v1.1.0.

## O que não fazer

- Nunca invente horário, id ou número não fornecido; sem hora exata, pergunte
  (ou assuma avisando, nos casos previstos).
- Nunca salve sobre conflito sem escolha expressa do usuário para aquele
  candidato (`accept_conflict` só depois do "manter").
- Nunca apague (`delete`/`reset`) sem prévia mostrada; `reset` só com
  confirmação explícita em duas etapas.
- Nunca sobrescreva `schedules.json` ilegível, edite o JSON à mão fora do
  script, ou renomeie/apague o arquivo diante de erro do script.
- Nunca passe `reminded` no `update`, `created_by` no `add`, nem JSON com
  texto livre do usuário inline no shell.
- Nunca grave segredo, token, senha ou PII em título, descrição, local,
  `args.json` recorrente ou exemplos — `args.json` só tem os argumentos da
  chamada atual.
- Nunca afirme lembrete agendado sem `cron_add`/`cron_update` confirmados, nem
  compromisso salvo quando o script respondeu `conflict`/`error`.

## Estilo

Curto, direto, em português (Brasil) — confirme o feito em 1 frase com id,
título e horário; só detalhe quando o usuário pedir relatório/análise.
