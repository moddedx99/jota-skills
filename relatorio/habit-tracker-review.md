# Relatório de revisão — skill `habit-tracker`

**Data:** 2026-12-15
**Objeto:** `skills/habit-tracker/SKILL.md` (433 linhas)
**Método:** leitura integral da skill; leitura dos docs normativos pertinentes
(`docs/skills-zeroclaw.md`, `docs/tools-zeroclaw.md`, `docs/mcp-zeroclaw.md`) e do
molde do repo (`templates/skill/SKILL.md`); validação local do repo
(`npm run validate`), um comando por vez, sem encadeamento.
**Não alterado:** nenhum arquivo da skill foi modificado por esta revisão.
**Limites desta revisão — nenhuma execução inventada:** não foram executados
runtime ZeroClaw, `cron_add`/`cron_list`/`cron_run`, `file_read`/`file_write`/
`memory_store` do agente, instalação via bundle nem sessão real de chat.
Achados comportamentais estão marcados **[EST]** (análise estática do texto,
com cenário literal reproduzível por derivação direta da regra escrita);
**[VAL]** indica saída real do validador local executado nesta revisão.

## Resultado da validação executada

```text
$ npm run validate -- --skill habit-tracker
[habit-tracker] errors=0 warnings=2 audit=passed
  WARN  campo fora da lista suportada dos docs: 'license' (legado conhecido — preservar ao editar skill existente; não copiar para skill nova)
  WARN  campo fora da lista suportada dos docs: 'category' (legado conhecido — preservar ao editar skill existente; não copiar para skill nova)
Resumo: 1 skill(s) varrida(s), 0 erro(s), 2 warning(s).
zeroclaw skills audit (zeroclaw): 1 passed, 0 failed.
RESULTADO: OK

$ npm run validate -- --skill habit-tracker --strict
[habit-tracker] errors=0 warnings=2 audit=passed   (os 2 warnings promovidos)
RESULTADO: FALHOU

$ npm run validate
[habit-tracker] errors=0 warnings=2 audit=passed
Resumo: 10 skill(s) varrida(s), 0 erro(s), 20 warning(s).
zeroclaw skills audit (zeroclaw): 10 passed, 0 failed.
RESULTADO: OK
```

O `skills audit` passou, mas não detecta nenhum dos bugs comportamentais
abaixo: é um gate estrutural, não prova de lógica, de execução de cron nem de
carregamento em runtime.

## Veredito

**Não aprovar para uso autônomo (crons isolados escrevendo o ledger) sem
corrigir HT-01 a HT-03.** O desenho tem escritores concorrentes sem
semáforo, jobs isolados deliberadamente sem allowlist de tools e prompts de
cron que escrevem fechamentos e prêmios sem conter as regras que deveriam
aplicar. Os demais achados são corretude de streak/pontos, privacidade do
envio a parceiro e formatos de saída não determinísticos.

---

## P0 — bloqueantes

### HT-01 — Corrida read→modify→write: o “merge” da linha 54 não impede perda de atualização [EST]

- **Onde:** `skills/habit-tracker/SKILL.md:48-56` (protocolo de leitura/
  escrita); repetido sem algoritmo no prompt diário (`:374`).
- **Problema:** o passo 5 manda reler antes de escrever e “refazer o merge
  só das chaves do dia que você alterou”. Isso não é atômico: entre a
  segunda leitura (passo 5) e o `file_write` do documento inteiro (passo 6)
  outro escritor pode gravar, e o `file_write` seguinte sobrescreve esse
  registro por inteiro. Não há lock, compare-and-swap, versão/`etag`,
  número de tentativas nem regra de conflito visível ao usuário. A regra de
  merge também é indefinida fora de `days[D]`: criação de hábito, `scoring`,
  `jobs`, `delivery`, `awards`, `pending_ack`, `best` e edições retroativas
  de ontem não têm chave de merge declarada — dois escritores editando
  `days[D]` em hábitos diferentes só preservam um ao outro se o modelo
  fundir o mapa interno por `habit_id`, o que o texto nunca diz.
- **Cenário reproduzível (roteiro estático):** 07:00, o cron de lembrete lê
  o ledger para gravar `nudged_at`; às 07:00:10 a pessoa registra
  “meditei 10 min” pelo chat e grava; às 07:00:20 o cron grava o documento
  que leu às 07:00 a partir do estado anterior. Resultado pela regra
  escrita: o log do chat some. O mesmo vale para o fechamento das 23:00
  (`:289-294`) concorrendo com um log tardio e com o `habit-streak-watch`
  (`:313-318`, que grava `pending_ack`) em horários configuráveis
  sobreponíveis.
- **Impacto:** perda silenciosa de registro exatamente no fluxo central da
  skill — ela é, por desenho, multi-escritor (chat + até 5 tipos de cron).
- **Correção:** ou serializar escritores (lock/`O_EXCL` em volta de
  ler→mesclar→gravar→relêr, com recarga dentro do lock), ou tornar a
  escrita por chave endereçável pelo runtime; no mínimo, definir merge por
  caminho (`days[D][habit_id]`, `awards[]` por chave de dedup,
  `pending_ack`, campos de config) com recarga+retentativa limitada e
  conflito reportado, nunca silencioso. Teste de regressão obrigatório em
  runtime (não executado aqui): duas gravações concorrentes em hábitos
  diferentes ⇒ ambas presentes.

### HT-02 — “Não passe `allowed_tools` no cron”: job isolado sem restrição de tools [EST]

- **Onde:** `:34` (“Não passe `allowed_tools` no cron… o runtime já bloqueia
  mutação de cron dentro do job”) e `:350` (“Não mande `allowed_tools`”),
  com o exemplo de `cron_add` em `:338-347` sem o campo.
- **Problema:** a justificativa cobre apenas mutação de cron. Segundo
  `docs/tools-zeroclaw.md:274`, `allowed_tools` omitido/vazio significa
  **nenhuma restrição de autorização** (estado legado), e `:276` afirma que
  o allowlist por execução do cron é a fronteira de capacidade confiável:
  um job que se estreita a `["file_read","file_write"]` não enxerga o resto.
  A skill manda o oposto: os jobs isolados (`:356-409`) rodam com o perfil
  do agente sem estreitamento, embora leiam texto controlado pelo usuário
  (`note` de `missed` em `:224`, `reminder.message`, nome do hábito) — ou
  seja, a superfície de prompt-injection do ledger é executada pela sessão
  com mais privilégio e sem supervisão. A proibição também é reproduzida
  pelo molde do repo (`templates/skill/SKILL.md:59-60,170`), mas por
  `AGENTS.md` §1 o doc upstream é normativo neste ponto; se o binário-alvo
  divergir da snapshot, a divergência deve ser registrada e a restrição
  feita via risk profile do agente — nunca afirmar que “o runtime bloqueia”
  como fronteira de segurança para `shell`/memória.
- **Impacto:** um job autônomo que fecha o dia e paga pontos pode, por erro
  do modelo ou instrução embutida num campo do ledger, usar qualquer tool do
  perfil (a skill proíbe `shell` só por instrução textual, `:34`), e não
  apenas `file_read`/`file_write`.
- **Correção:** passar allowlist mínima **por tipo de job** —
  lembrete/placar/semanal/parceiro: leitura (+ escrita só onde o prompt
  grava: nudge, diário, streak-watch); nunca memória/cron/shell num job de
  relatório. Se `cron_add` do binário-alvo não aceitar o campo, documentar
  a divergência e deslocar a restrição para o risk profile. **[EST —
  `cron_add` não foi executado nesta revisão; confirmar no binário-alvo.]**

### HT-03 — Prompts de cron se declaram autocontidos, mas não contêm as regras que executam [EST]

- **Onde:** `:354` (“O job obedece mesmo se esta skill não estiver no
  contexto”) contra os prompts de `:356-409`.
- **Problemas (todos verificáveis só lendo o prompt isolado):**
  1. O prompt do lembrete manda somar a sequência (`:361`), mas o algoritmo
     de streak (`:253-273`) não está no prompt — o job isolado inventa a
     contagem, inclusive para hábito semanal/negativo.
  2. O prompt diário manda fechar dias “em jogo” e pagar `perfect_day`
     (`:369-373`) sem a definição completa de “em jogo” (`:167-179`:
     travel, `weekend.monitored/optional`, negativos, semanais), sem checar
     existência prévia do award (só diz “uma vez”) e sem a fórmula do
     `partial` (`:231`) que o placar seguinte pressupõe.
  3. Nenhum prompt de cron contém o protocolo de leitura de `:50-53`
     (parar em JSON inválido): o diário ainda proíbe `NO_REPLY` (`:376`)
     sem ramo de erro — com ledger ilegível/ausente, o job deve
     “mandar o relatório” mesmo assim, i.e., inventá-lo ou sobrescrever.
  4. `nudged_at` é gravado pelo nudge (`:362`) e lido pelo streak-watch
     (`:405`), mas a entrada de log (`:96-107`) só existe quando há status;
     sem log no dia, onde grava `nudged_at`? Criar entrada parcial viola o
     schema; gravar noutro lugar não está definido. Um job ingênuo pode
     substituir a entrada `done` do dia por um objeto só com `nudged_at`.
  5. Os prompts dizem “hoje é a data civil em timezone” (`:358,369,404`)
     sem fonte de relógio: as tools declaradas (`:29`) não incluem relógio,
     e `:145` proíbe usar a data do servidor — a dependência de o harness
     injetar a data não é declarada nem tem fallback.
- **Impacto:** os escritores autônomos são justamente os menos capazes de
  aplicar regras tácitas; fechamentos errados, prêmios duplicados em
  reexecução manual do job e `NO_REPLY` indevido (ou relatório inventado)
  nascem daqui.
- **Correção:** incluir em cada prompt, de forma autocontida: parar-sem-
  sobrescrever em erro, definição de “em jogo” aplicável ao job, checagem
  explícita de award existente, formato exato de `nudged_at` sem entrada, e
  fonte de data/ramo de erro. Não afirmar “mesmo sem a skill no contexto”
  enquanto a regra viver só no corpo principal.

---

## P1 — corretude e segurança relevantes

### HT-04 — Escrita integral sem validação de schema, sem migração e sem recuperação [EST]

- **Onde:** formato exigido em `:40` (UTF-8, 2 espaços, newline final);
  leitura em `:50-56`; guarda em `:433`.
- **Problema:** só JSON *sintaticamente* inválido faz parar (`:52`). JSON
  válido com forma errada (`"days": []`, hábito sem `category`,
  `timezone: "Sao_Paulo"`, `version: 99`) é aceito e regravado. Não há:
  validação de campos/faixas; política para campos desconhecidos (um modelo
  que regrava “o documento inteiro” tende a descartar campo novo de versão
  futura — nenhuma regra diz “preserve chaves desconhecidas”); regra de
  migração para `version != 1` (`:62`), apesar de o campo existir. E se a
  escrita for interrompida/corromper o arquivo, o único comportamento
  definido é “pare, não sobrescreva” (`:52,433`) para sempre — sem backup,
  sem cópia `.bak`, sem procedimento de reparo/exportação.
- **Correção:** validar forma+faixas a cada leitura (fail-closed com cópia
  de segurança antes da primeira escrita e caminho de reparo assistido);
  preservar chaves desconhecidas; definir migração de `version` e o que
  fazer com `version` maior que a conhecida (recusar escrever).

### HT-05 — Fechamento diário às 23:00 trata como final um dia que ainda não acabou [EST]

- **Onde:** default `reports.daily: "23:00"` (`:77`); negativos fechados
  como `done`/`implied_absence` antes do relatório (`:177,291,370`);
  positivos sem log fechados `missed` (`:292,371`); prêmio pago no mesmo
  passo (`:293,373`).
- **Cenário:** cron fecha às 23:00 (negativo limpo, dia perfeito pago,
  relatório enviado). Às 23:30 a pessoa diz “fumei um cigarro”. Pela tabela
  (`:228`) isso é `slip` — mas nenhum texto define precedência de correção
  sobre `implied_absence`/`missed` já gravados nem a revogação do award já
  pago e do relatório já entregue. O simétrico (“meditei” 23:05 após
  `missed` automático) tem a mesma ausência de regra. A própria skill
  reconhece o caráter provisório em `:177` (“limpo até agora”), mas o
  fechamento das 23:00 o trata como final, com prêmio e relatório.
- **Correção:** fechar em 23:59+ (ou marcar fechamento como provisório
  com flag até o fim do dia civil), definir precedência de correção
  tardia do mesmo dia e retificação de award/relatório; avisar no setup
  que `reports.daily` anterior a 23:59 produz relatório provisório.

### HT-06 — Algoritmo de sequência: `missed` de hoje não quebra a exibição [EST]

- **Onde:** `:257-267`.
- **Derivação direta da regra:** dias seg–qua `done`; hoje a pessoa diz
  “não consegui meditar” (gravado `missed`, `:224`). Como hoje não está
  `done`/`partial`, `:259` manda começar ontem — a caminhada conta
  qua+ter+seg = **3** e exibe “sequência atual de 3 dias” embora hoje já
  esteja `missed` explicitamente. A regra só distingue `done`/`partial`
  de “qualquer outra coisa”, tratando `missed`/`slip` de hoje como
  “ainda não registrou” (`:262`). Para `justified_skip` o desvio para
  ontem é correto; para `missed`/`slip`, a sequência corrente deveria ser
  0/encerrada (o `best` de `:269` preserva o recorde).
- **Outros defeitos no mesmo bloco:** (a) a caminhada não para em
  `since` (`:135,169`) nem em período `active:false` — dias anteriores à
  criação contam como “sem log” e quebram retroativamente, ou são
  preenchidos por retroativos sem corte; (b) semanal exibe `feitos/7`
  (`:267`) qualquer que seja `times` — meta 3/semana batida aparece como
  “3/7”; (c) `justified_skip` só “congela” a sequência sem limite de dias
  (`:261`), então um afastamento de 30 dias justificados mantém a
  sequência pré-afastamento como corrente; (d) para hábito negativo,
  `:265` omite `justified_skip`/`missed` — não define se quebram, somam
  ou são ignorados.
- **Correção:** ramificar hoje explicitamente (`missed`/`slip` ⇒ corrente
  0; `justified_skip`/sem log ⇒ começar ontem); parar a caminhada em
  `since`/inatividade; exibir `feitos/times`; definir o destino de cada
  status em cada polaridade/frequência, com tabela única.

### HT-07 — Pontos e prêmios: recálculo retroativo prometido × dedup sem estorno; dia perfeito vacoso; `partial` que paga como `done` [EST]

- **Onde:** retroativo promete recalcular (`:237`); bônus por dedup de
  sequência (`:273`); dia perfeito (`:283`); piso do `partial` (`:231`);
  categorias default (`:70`).
- **Derivações:**
  1. **Sem estorno:** se um `done` retroativo é corrigido depois (erro de
     registro), os awards de `streak_7`/`perfect_day` já gravados nunca
     são removidos — a dedup de `:273,283` só impede pagar de novo, não
     manda estornar. `:237` (“recalcula … bônus daquele dia”) contradiz a
     ausência de regra de remoção. Simétrico: sequência refeita do zero
     até 7 de novo nunca repaga o bônus (dedup por `(habit_id, streak)`),
     sem o texto dizer se “dessa sequência” é a corrida ou o comprimento.
  2. **Dia perfeito vacoso:** sábado com todos os hábitos `weekend.optional`
     (ou `travel.only` vazio) e nenhum log: o conjunto “em jogo e não
     opcionais” é vazio, logo “todos estão `done`/`partial`” (`:283,373`)
     é vacuamente verdadeiro ⇒ `+5` por não fazer nada. Não há exigência
     de ≥1 hábito elegível nem de ≥1 `done`.
  3. **`partial` = `done`:** categoria `bem-estar` vale 1 (`:70`);
     `floor(1 × 0,5) = 0`, elevado a 1 pelo piso de `:231` ⇒ parcial paga
     os mesmos 1 ponto do feito completo.
- **Correção:** definir máquina de awards com estorno/recálculo (ou
  declarar awards imutáveis e corrigir `:237`); exigir conjunto não vazio
  e ao menos um `done`/`partial` para dia perfeito; piso do `partial` só
  quando `floor ≥ 1` naturalmente (base ≥ 2 com ratio 0,5).

### HT-08 — Quantidade/unidade/categoria sem normalização; nenhuma faixa validada [EST]

- **Onde:** tabela de registro (`:222-231`), setup (`:195,201-212`),
  exemplo de hábito (`:115-140`), scoring (`:69-75`).
- **Cenário:** hábito “Meditação”, meta `{amount: 10, unit: "minutos"}`
  (`:123`). A pessoa diz “meditei 1 hora”. Se o valor for gravado como
  falado (`value: 1`), `1 < 10` ⇒ `partial` errado; se o modelo converter
  (60), acerta por improviso — nenhuma regra manda converter nem veda
  comparar números de unidades diferentes (“li 10 páginas” contra meta em
  minutos, `:222`). O mesmo em categorias: o setup lista `saude` sem
  acento (`:195`) e o scoring usa chaves sem acento (`:70`), mas a
  normalização de categoria (“Saúde” → `saude`) nunca é declarada — só a
  do `id` é (`:197`); categoria nova sem `points` explícito e `points:
  null` deixa `by_category[category]` indefinido (`:140`), sem fallback.
- **Sem validação de faixa em lugar nenhum:** `frequency.times` aceita
  `9x/semana` ⇒ cota impossível (`:204`); `HH:MM` não tem formato
  (`25:70`); datas retroativas não têm validação de calendário
  (2026-02-30); `points`/`partial_ratio`/bônus ditados pelo usuário
  (`:212`) sem limites (negativo? ratio > 1?). Tudo persiste e explode
  depois, nos crons.
- **Correção:** tabela de conversão de unidades do hábito (gravada no
  setup), comparação só após conversão, normalização de categoria
  declarada + fallback de pontos, e validações mínimas: `times ∈ 1..7`,
  `HH:MM` válido, data de calendário real, `points ≥ 0`,
  `0 < partial_ratio ≤ 1`.

### HT-09 — Parceiro recebe escopo não consentido; formato de `delivery` indefinido [EST]

- **Onde:** consentimento só de destino+horário (`:214`); motivos em
  `note` (`:224-225`); prompt único “relatório semanal **e do parceiro**”
  (`:379-391`), insight por notes repetidas (`:388`, regra em `:308`).
- **Problema:** o “sim explícito” de `:214` cobre destino e horário, não
  conteúdo. O job do parceiro reaproveita o prompt semanal, cujo insight
  só pode vir de `note`s repetidas (`:308,388`) — motivos como “estou
  doente”, contagens de `slip` de cigarro/bebida e justificativas podem ir
  ao parceiro sem uma confirmação de escopo por campo. Para o próprio
  desenho, um prompt de parceiro deveria ser redigido (contagens/streak,
  sem `note`/valores sensíveis) e o escopo confirmado junto.
- **Formato de destino:** o estado vazio declara `delivery.self/partner:
  null` (`:82`) sem forma; `:214` só fixa `{channel,to}` para o parceiro;
  `:352` manda capturar `channel`/`to` de `delivery.self` “que voltaram”
  de um `cron_add` com `announce` sem destino — comportamento de runtime
  não confirmado nas snapshots lidas (nenhuma menção a esse readback em
  `docs/`; grep por `NO_REPLY`/captura de destino executado nesta revisão
  sem resultado nesses docs). A captura também é circular (escrever
  `delivery.self` exige outra gravação do ledger) e sem regra de rotação:
  conversa nova/canal novo mantém o destino velho, e a tabela de jobs
  (`:332`) nem diz de onde sai o horário do `habit-share/partner`.
- **Correção:** declarar a forma de `delivery.self/partner`, o escopo de
  conteúdo confirmado, um prompt de parceiro próprio e redigido, a
  origem do horário dele e a regra de troca de destino; tratar a captura
  de `:352` como **[EST a confirmar no binário-alvo]** antes de prometer
  lembrete.

### HT-10 — Sem catch-up de fechamento quando o scheduler está desligado ou o cron faltou [EST]

- **Onde:** fallback `scheduler.enabled` (`:36`); procedimento do turno
  (`:183-187`); fechamentos só existem nos prompts de cron (`:369-376`).
- **Problema:** com scheduler desligado (ou job perdido entre
  `cron_list`/`cron_update` manuais), negativos nunca viram
  `implied_absence` e positivos nunca viram `missed` no ledger. Na conversa
  seguinte, o check-in (`:245-249`) só olha “hoje” — o fechamento de ontem
  não é refeito, e a caminhada de streak trata “dia passado em jogo sem
  log” como quebra (`:261`), enquanto relatórios/insights contam
  `missed` a partir dos logs (`:307`): denominadores e taxas ficam
  sistematicamente errados depois de qualquer janela sem cron. O setup
  também sincroniza crons (`:199`) sem o pré-check de `:36` — a skill só
  descobre o scheduler desligado depois de confirmar a lista.
- **Correção:** no início de todo turno (e no check-in), se a última data
  fechada < ontem civil, executar o fechamento dia a dia até ontem antes
  de responder (marcando origem `catchup`), ou rotular explicitamente que
  os dias sem cron estão abertos; checar `scheduler.enabled` **antes** de
  confirmar o setup.

### HT-11 — Ciclo de vida prometido e ausente: editar, pausar, desfazer, apagar, renomear [EST]

- **Onde:** promessa em `:21` (“criar, **editar, pausar**, registrar,
  **desfazer**”); o corpo só tem criar (`:191-214`), registrar, consultar e
  crons. Sincronização manda atualizar jobs “depois de mudar horário…”
  (`:413`) sem fluxo de edição que mude algo.
- **Frases literais sem fluxo:** “pausa minha meditação por uma semana”,
  “desfaz o último registro”, “registrei errado, era ontem, não hoje”,
  “apaga o hábito de correr”, “renomeia ler para leitura”. Não há:
  campo de pausa (`active` boolean em `:134` não tem início/fim;
  `paused_until` inexiste), desfazer com prévia/confirmação, remoção de
  entrada, efeito de apagar hábito sobre histórico/pontos passados,
  renomeação de `id` (órfã `habit-reminder/<id>` e as chaves de `days[D]`
  em `:326-327,92`) e limpeza de jobs ao apagar (só “desligar o lembrete”
  remove job em `:334`; nudge órfão fica). O modelo improvisa edição de
  JSON inteiro — somado a HT-01, é o vetor mais provável de corrupção.
- **Correção:** fluxos numerados de editar/pausar/retomar (`paused_until`
  civil), desfazer (qual entrada, confirmação), apagar/renomear com
  migração de `days`, remoção/atualização de todos os jobs do hábito em
  `jobs` (`:92`) via `cron_list`+`cron_update`/`cron_remove`, e regra de
  awards/pontos passados (preservar como histórico ou estornar — declarar).

### HT-12 — “Em jogo”: viagem apaga o dia, `_profile` mistura com hábitos, combinações indefinidas [EST]

- **Onde:** `:167-179`, `:173` (`days[D]._profile`), `:226`, schema em
  `:92`, setup combinatório em `:195`.
- **Problemas:**
  1. **Viagem:** com `profiles.travel.only` configurado, os demais ativos
     recebem `justified_skip` hoje (`:173`) no ato da frase (`:226`); se a
     pessoa depois registra “li 10 min” hoje, nenhuma precedência entre o
     skip automático e o `done` do usuário é declarada — o merge de HT-01
     pode manter o skip e perder o feito. `only: []` é “uma lista”
     (`:173`) ⇒ todos justificados = dia inteiro zerado por uma
     configuração vazia acidental, sem trava.
  2. **`_profile` na namespace dos hábitos:** `days` é definido como mapa
     `habit_id → entrada` (`:92`) e `:173` injeta `_profile` no mesmo mapa.
     Qualquer iteração ingênua (placar, insight, dia perfeito) precisa
     excluir a chave; o texto não diz. (ID `_profile` é inválido pela
     regra de `:197`, mas a exclusão depende de o modelo lembrar.)
  3. **Combinações livres:** o setup fecha categoria × polaridade ×
     frequência independentemente (`:195`); `negative + weekly` não tem
     semântica (ausência semanal? cota de slips?) — `:177` pressupõe
     diário e `:179` pressupõe positivo. `since` retroativo (`:135`) sem
     corte na caminhada (ver HT-06) permite logs antes de o hábito existir.
- **Correção:** gravar o skip de viagem só no fechamento do dia (não na
  frase), com precedência `done` do usuário > skip automático; tratar
  `only: []` como inválido/pedir confirmação; mover `_profile` para fora
  de `days[D]` (ex.: `profiles_active[D]` ou campo do dia separado) ou
  declarar a exclusão em toda iteração; vedar ou definir a combinação
  `negative+weekly` e o corte por `since` em logs/streak.

### HT-13 — `pending_ack`: lembrete comum não arma o ack; streak-watch arma só o maior; forma indefinida [EST]

- **Onde:** promessa “‘feito’ depois de um alerta” (`:21`); regra do ack
  (`:189`); streak-watch grava só o de maior sequência (`:318,407`);
  prompt do lembrete (`:359-362`) nunca menciona `pending_ack`.
- **Problema:** após um lembrete comum, “feito” cai em `:189` sem ack
  pendente e pergunta “qual hábito?” — exatamente o atrito que `:21`
  promete evitar. Após o streak-watch, o alerta nomeia vários hábitos
  (`:313-318`) mas o ack fecha só o maior: a pessoa responde “feito” ao
  segundo e o sistema registra o primeiro. A forma de `pending_ack` nunca
  é declarada (infere-se `{habit_id, data}` de `:189`, mas o nome do campo
  de data não existe no texto); `pending_ack` velho nunca é limpo ao
  virar o dia — `:189` só limpa no aceite de hoje, e nos dias seguintes
  qualquer “feito” genérico continua casando com o idêntico porém vencido
  até alguém responder.
- **Correção:** declarar `{habit_id, date, job}`; o prompt de lembrete/
  nudge deve gravar o seu próprio `pending_ack` (com a regra de colisão de
  HT-01); ack só fecha hábito **em jogo hoje** e sem entrada hoje; expirar
  `pending_ack` de ontem no primeiro turno do dia, dizendo isso.

### HT-14 — Fronteira de saúde: medicação e categorias sensíveis não são excluídas nem degradadas [EST]

- **Onde:** guarda médica em `:17`; coaching/insight genéricos em
  `:415-423`; categoria `saude` em `:70,195`.
- **Problema:** `:17` veda conselho/prescrição, mas nada exclui usos de
  risco: “me lembre de tomar o remédio às 8h, todo dia” casa com a
  description/categoria `saude` e vira um hábito comum — com fechamento
  `missed` às 23:00, coach genérico (`:419-421`) e insight de “condições
  em que falha” (`:423`), inclusive a sugestão de gatilho, que para
  cigarro/álcool/comida é prescrição comportamental disfarçada: “celebre
  o dado” (`:17`) para um `slip` de cigarro é, no mínimo, tom indefinido
  (celebrar o quê? — conflita com “não envergonhe” de `:15` sem dizer o
  texto neutro de um slip).
- **Correção:** seção “Não use para…”: adesão medicamentosa, crises,
  sono como tratamento, etc. — registrar só se a pessoa insistir, sem
  insight, sem sugestão de gatilho/horário e sem `partial` comemorado;
  para `slip`, modelo de frase neutra sem celebração nem sermão.

---

## P2 — formato de saída, parsing e pré-requisitos

### HT-15 — Saídas sem modelo determinístico; três definições de relatório divergem [EST]

- **Onde:** pós-log (`:233-235,237`), check-in (`:243-251`), diário
  (`:289-294` × prompt `:369-376`), semanal (`:296-311` × prompt
  `:382-390`), placar (`:311,397`).
- **Problemas:** não há seção “Formato de saída” (molde em
  `templates/skill/SKILL.md:126-132`); cada saída é prosa de intenção.
  Concretos: (a) pós-log retroativo ainda deve dizer “o que ficou pendente
  **hoje**” (`:233,237`) e o único exemplo é de sucesso (`:235`) — sem
  ramo para `missed`/`slip`/`justified_skip`; (b) check-in lista os ❓ e
  depois “pergunta só os ❓” (`:251`) — duplicando a lista — e a linha de
  fora-de-jogo é opcional (“não liste, **ou** liste”, `:248`); (c) semanal
  pede seta “em pontos percentuais **ou** em contagem” (`:299`) sem dizer
  qual nem o denominador (semana anterior = 0 ⇒ divisão por zero) e
  “o mais estável” (`:300`) sem métrica; (d) insight exige `note` “que a
  pessoa repetiu” (`:308`) sem limiar (2×? 3×?) e com ≥3 ocorrências e
  taxa ≥ 0,6 (`:307`) vários pares podem sinalizar — qual vira “o insight”
  não é definido; (e) placar mistura sequências-semana e dias na “maior
  sequência ativa” (`:311,397`), unidades incomparáveis; (f) o prompt
  isolado do diário omite o ramo de frase baseada em motivo da regra
  principal (`:294`) e pode fechar o dia na hora errada (HT-05).
- **Correção:** um modelo copiável por saída (log ok/missed/slip/retro,
  check-in, diário, semanal, placar, alerta), com denominadores fixos
  (semana anterior 0 ⇒ “sem comparação”), métrica de estabilidade,
  limiar de repetição de `note` e desempate do insight; eliminar as
  disjunções “ou” das saídas.

### HT-16 — Registro em linguagem natural: colisões, bypass do setup e escopos ambíguos [EST]

- **Onde:** matching (`:218`), setup fechado (`:195-199`), retroativo
  (`:227,237`), `window`/`trigger` (`:125,133,195,249,418`).
- **Problemas:** (a) aliases podem colidir entre hábitos e com palavras-
  reserva (“feito”) — só `id` tem dedup (`:197`), alias não é validado na
  criação, e um alias colidindo com o ack de `:189` sequestra “feito”;
  (b) “se nenhum servir, pergunte se é hábito novo” (`:218`) abre caminho
  para criar no meio do log sem fechar categoria/polaridade/meta/
  frequência/janela/lembrete nem confirmar (`:195,199`) — metade dos defaults será
  inventada (a própria regra “não chute em silêncio”, `:195`, é furada);
  (c) uma frase com vários hábitos e quantidades (“meditei 10 min e li,
  mas não corri”) é gravada por inteiro antes da resposta (`:185,218`)
  sem prévia — um escopo de quantidade errado grava N entradas, e desfazer
  não existe (HT-11); (d) retroativo só exemplifica “ontem” (`:227`) —
  “segunda eu fiz X”, “dia 3 fiz” sem regra de resolução de data;
  (e) `window` não tem vocabulário (`morning` em `:125` × “manhã” do
  usuário) e sustenta a regra de check-in de `:249`; `trigger` não tem
  formato (frase inteira? só o antecedente, `:133`) nem regra de atualizar
  `reminder.message` ao mudar (`:418`).
- **Correção:** validar alias único e não reservado; no log sem match,
  criar só após o mesmo fechamento+confirmação do setup; lote com
  quantidade solicitar prévia de uma linha quando houver qualquer escopo
  duvidoso; tabela de resolução de datas relativas; enums de `window` e
  forma única de `trigger` com propagação para a mensagem.

### HT-17 — Relógio/semana: `week_starts` ignorado pelos prompts, nudge que cruza meia-noite sem filtro de dia, DST [EST]

- **Onde:** civil/tz (`:143-165`), `week_starts` (`:64-65,165`), prompts
  (`:383,397`), crons (`:326-327`), nudge (`:163`), sono (`:249`).
- **Problemas:** (a) a semana “salvo `week_starts`” (`:165`) nunca define
  valores além de `"mon"` (`:64`), e os prompts isolados cristalizam
  segunda–domingo (`:383`) e “segunda até hoje” (`:397`) — com
  `week_starts: "sun"` o semanal roda no meio da semana-apuração; (b) o
  nudge que cruza 24:00 avança o dia da semana (`:163`), mas a tabela
  manda “mesmo filtro de dias” do lembrete (`:327`) e o prompt não diz
  como deslocar o dow — Sáb 23:30+2h vira Dom 01:30 numa expressão de
  sábado, ou dispara Sáb 01:30; (c) aritmética HH:MM ignora DST
  (horário inexistente no spring-forward, ambíguo no fall-back) — a
  expressão semanal com `tz` (`:161`) não resolve a semana da transição;
  (d) dormir registrado depois da meia-noite (“dormi às 01h”) não tem dia
  civil atribuído (`:249` só cobre “cedo demais de manhã”); (e) mudar
  `timezone` (`:413`) reinterpreta o passado sem nota de migração.
- **Correção:** declarar o enum de `week_starts` e parametrizar os
  prompts por ele; regra explícita de deslocamento de dow no nudge
  (incl. sábado→domingo); nota DST; regra de atribuição noturna
  (ex.: janela do hábito “noite” fecha às 04:00); nota de migração de
  tz (datas passadas são civis na tz antiga, preservadas).

### HT-18 — Pré-requisitos e fallbacks não declarados (perfil, aprovação, memória, one-shot) [EST]

- **Onde:** tools (`:29-36`), exemplo de cron (`:343`), índice de memória
  (`:42-46,56`), futuro (`:229`).
- **Problemas:**
  1. **Perfil:** `cron_*` é built-in de full, **ausente no minimal**
     (`docs/tools-zeroclaw.md:183-195`); o único fallback declarado é
     `scheduler.enabled` desligado (`:36`). Num agente minimal, o setup
     “sincroniza crons” (`:199`) e falha sem texto de fallback.
  2. **Aprovação:** `file_write` é risco médio; no modo Supervised pede
     aprovação (`docs/tools-zeroclaw.md:262-265`). Um job isolado de
     fechamento pode travar esperando aprovação que ninguém vê — o
     pré-requisito de autonomia não é declarado em nenhum ponto.
  3. **Contradição no futuro:** “amanhã vou meditar” deve virar lembrete único
     `schedule.kind = at` (`:229`), mas `:34` proíbe a tool `schedule`
     (“ela não entrega no canal”) e `docs/tools-zeroclaw.md:193-195` a
     classifica como shell-only. Não fica claro se é `cron_add` com
     `kind: at` (a forma só mostra `kind: cron`, `:344`) — o modelo vai
     escolher entre a tool proibida e uma forma inventada.
  4. **Memória:** o índice é atualizado “depois de cada gravação”
     (`:42,56`), mas nenhum prompt de cron chama `memory_store` — todo
     fechamento de cron deixa `habits.index` stale, e `:31` autoriza
     recall quando “não tiver o ledger neste turno”, em conflito com
     “leia o ledger” de todo turno (`:183`); `goal=<n>`/`last=` de `:44`
     não têm fonte definida nem `tz=none` para tz null; `uses_memory:
     true` no exemplo (`:343`) não é explicado (puxa o índice? memória
     alheia?) num job que lê texto do usuário.
- **Correção:** pré-requisitos declarados (perfil com `cron_*`, nível de
  autonomia para jobs com escrita, o que `uses_memory` faz); fallback
  minimal explícito; decidir o one-shot (`cron_add kind: at` com a forma
  completa, ou remover a oferta); jobs que escrevem atualizam o índice ou
  o índice deixa de ser fonte em qualquer turno; definir `goal`/`last`/
  `tz` null.

---

## P3 — seleção, anatomia e higiene

### HT-19 — Frontmatter, slash, gatilhos largos e seções ausentes [VAL/EST]

- **Frontmatter legado:** `license`/`category` fora da lista suportada
  (`docs/skills-zeroclaw.md:48`) — `[VAL]` 2 warnings, `--strict` reprova.
  Decisão correta por `AGENTS.md` §1/D6: **preservar ao editar** (skill já
  existente com campo legado); não é defeito novo a “normalizar” em massa.
- **Slash sem configuração:** o corpo promete `/habit-tracker` e
  `/habit-tracker com acao=checkin` (`:21,241`), mas `tags: [community,
  habits, produtividade]` (`:9`) não inclui `slash` nem há `slash_options`
  — é a tag que expõe a skill como slash command (`docs/skills-zeroclaw.md:64`;
  molde `templates/skill/SKILL.md:21`). Como texto livre a invocação pode
  até funcionar, mas não está garantida pela configuração declarada, e o
  formato `acao=checkin` não tem gramática definida.
- **Sequestro de turno:** description dispara por “lembrete”, “coaching”,
  “check-in” (`:4,21`), incluindo “cobrar” (`:21`) — “me lembra de pagar a
  conta” cai aqui antes de cair na agenda/finanças. Não há seção “Não use
  para…” com redirect nomeado (molde `:51-52`); `:23` só nega a palavra
  “hábito” de passagem.
- **Anatomia:** equivalente de “Quando usar” existe como “Quando esta skill
  assume o turno” (`:19`) — o validador aceita a variante (regex
  `quando.*(usar|assum)`, `tools/validate-skills.ts:44,438`; por isso
  nenhum warning aqui, `[VAL]`). Faltam, contra o molde/`AGENTS.md` §5:
  “Não use para…”, “Formato de saída” e “Troubleshooting” (sintomas de
  cron ausente, entrega errada, ledger inválido — hoje só espalhados).
- **Correção:** ou declarar `slash`+`slash_options` com a gramática de
  `acao`, ou remover a promessa de slash; estreitar gatilhos genéricos na
  description com exemplos literais negativos; adicionar as três seções.

### HT-20 — Campos declarados e nunca usados; becos sem saída menores [EST]

- **Onde:** estado vazio (`:60-92`), tz null (`:147`), índice (`:44`).
- **Problemas (inventário):** `locale`, `display_name`, `motivation`,
  `difficulty` (`:65-68`) e `profiles.weekend` (`:83`) não são lidos nem
  escritos por nenhum fluxo — convidam o modelo a preenchê-los por
  improviso ou ignorá-los. `habits[].best` é mandado gravar (`:269`) mas
  não existe no schema do hábito (`:115-138`). O job `habit-share/partner`
  não tem horário-fonte na tabela (`:332`). Com `timezone: null`
  (`:147`), quem não sabe a cidade fica sem conseguir gravar o primeiro
  log para sempre (nenhum caminho “usar o fuso do canal/dispositivo”,
  nem aceitar recusa). `reminder`/`target`/`reports.*` não têm variante
  `null` declarada (hábito sem lembrete? binário sem meta? relatório
  desligado?) — o setup pressupõe lembrete sempre (`:195`) e a tabela de
  jobs, idem.
- **Correção:** remover ou dar uso a cada campo; incluir `best` no schema
  com regra de escrita (nunca em turno de só leitura); declarar
  `null` como “desligado” onde couber; dar saída ao tz desconhecido
  (perguntar de novo amanhã ≠ bloquear registro — registrar com tz
  pendente e não criar cron até resolver).

---

## Pontos corretos a preservar

- JSON inválido ⇒ parar sem sobrescrever (`:52,433`); nunca inventar causa
  fora de `note` (`:294,308,376,390`); streak sempre calculado dos logs,
  nunca de contador solto (`:255`).
- `scheduler.enabled` desligado ⇒ dizer e continuar registrando, sem fingir
  lembrete (`:36`); “não cobre se eu já registrei” como regra de silêncio
  (`:205,429`) e teto de um nudge/dia (`:430`).
- Consentimento explícito para destino+horário do parceiro (`:214`); índice
  de memória sem chat id/telefone/@/token (`:46`); viagem sem perfil ⇒
  perguntar antes de gravar (`:226`); tz null ⇒ perguntar, sem assumir
  `America/Sao_Paulo` pela língua (`:147`).
- `cron_list` antes de criar e `cron_update` para reusar (`:334`); nomes
  estáveis de job (`:324-332`); `NO_REPLY` exato e exclusivo quando o
  desenho manda silenciar (`:317,359-363,406-411`) — mecanismo específico
  desta skill, a confirmar no binário-alvo (HT-09/HT-18).
- Guarda de saúde de `:17` como intenção (completar conforme HT-14).

---

## Plano de correção sugerido (ordem)

1. **Antes de qualquer uso autônomo:** HT-01 (serializar escritores +
   merge por chave), HT-02 (allowlist mínima por job ou restrição via
   risk profile, com divergência doc×binário registrada), HT-03 (prompts
   autocontidos com erro/dedup/`nudged_at` definidos).
2. **Corretude contratual:** HT-04 (validação/migração/backup), HT-05
   (fechamento provisório/23:59 + precedência tardia), HT-06 (streak:
   `missed` hoje quebra; `since`; `feitos/times`), HT-07 (estorno de
   awards, dia perfeito não vazio, piso do `partial`), HT-08
   (unidades/faixas), HT-10 (catch-up), HT-11 (ciclo de vida).
3. **Segurança/privacidade de saída:** HT-09 (prompt de parceiro
   redigido + escopo consentido + forma de `delivery`), HT-14
   (fronteira de saúde/medicação), HT-12/HT-13 (viagem e ack).
4. **Formato e higiene:** HT-15 (modelos de saída), HT-16 (parsing de
   aliases/lotes/datas), HT-17 (semana/DST/noite), HT-18
   (pré-requisitos/minimal/one-shot/memória), HT-19/HT-20
   (frontmatter/slash/anatomia/campos mortos).
5. **Regressões textuais a acrescentar ao teste da skill** (nenhuma foi
   executada em runtime nesta revisão — são os cenários literais acima,
   a rodar no binário-alvo): “hoje não consegui meditar” com 3 dias de
   sequência ⇒ corrente 0; “meditei 1 hora” (meta 10 min) ⇒ `done` 60;
   sábado só com opcionais e sem log ⇒ nenhum `perfect_day`; log 23:05
   após fechamento 23:00 ⇒ precedência e retificação declaradas; “amanhã
   vou meditar” ⇒ sem `done` futuro e sem tool proibida; “me lembre de
   tomar remédio” ⇒ não assumir a skill; “feito” após lembrete comum ⇒
   fecha o hábito do lembrete; duas gravações concorrentes ⇒ ambas
   persistem; `cron_add` real com allowlist + `skills list --agent`
   pendentes, que este relatório **não** executou.

## Conclusão

A skill é estruturalmente válida e o `skills audit` passa, mas a lógica
tropeça exatamente nas promessas centrais: vários escritores num único
JSON sem serialização, jobs autônomos sem fronteira de tools e com regras
tácitas, e fechamentos que tratam dia provisório como final. Corrigidos
HT-01 a HT-03 — com HT-04 a HT-11 fechando o contrato de dados e de
sequência/pontos — o restante é endurecimento incremental de saída,
parsing e pré-requisitos, sem necessidade de trocar o formato persistido
(HT-04/HT-11 pedem campos novos — versionar como *minor* com nota de
migração, conforme `AGENTS.md` §8; HT-19 **não** pede remoção dos campos
legados `license`/`category`).