# Relatório de revisão — skill `agenda-compartilhada`

**Data:** 2026-12-15
**Objeto:** `skills/agenda-compartilhada/SKILL.md` (630 linhas)
**Método:** leitura integral da skill; leitura dos docs normativos pertinentes
(`docs/skills-zeroclaw.md`, `docs/python-skills-zeroclaw.md`, `docs/tools-zeroclaw.md`);
extração do módulo Python embutido (420 linhas) para diretório temporário e execução
com o Python 3.11.9 do host, incluindo teste com 8 processos `add` simultâneos;
validação local do repo (`npm run validate`), uma execução por comando.
**Não alterado:** nenhum arquivo da skill foi modificado (conferido com
`git status --porcelain` vazio ao final).
**Limites desta revisão:** não foram executados instalação via bundle no runtime
ZeroClaw, a ferramenta `shell` do ZeroClaw com o payload real, nem o job
`cron_add`. Achados nesses pontos estão marcados como **[EST]** (análise estática
do texto/código); **[EXEC]** indica comportamento observado em execução real do
módulo extraído; **[VAL]** indica saída do validador local.

## Resultado da validação executada

```
npm run validate -- --skill agenda-compartilhada
[agenda-compartilhada] errors=0 warnings=1 audit=passed
  WARN  seção 'Quando usar' ausente em skill PT-BR
RESULTADO: OK          (com --strict: RESULTADO: FALHOU)
```

O `zeroclaw skills audit` passou, mas não detectou nenhum dos bugs comportamentais
abaixo: é um gate estrutural, não prova de lógica nem de carregamento em runtime.

## Veredito

**Não aprovar para uso compartilhado em produção sem corrigir P0/P1.** Há perda
silenciosa de dados sob concorrência, lembrete que se perde no Windows, gravação
antes da resolução de conflito e um `update` que ignora metade dos argumentos.

---

## P0 — bloqueantes

### AG-01 — Corrida entre processos: `add`s simultâneos perdem registros e duplicam ids [EXEC]

- **Onde:** premissa multiusuário nas linhas 11–13; `load_db`/`save_db` sem lock
  (224–239), arquivo temporário de nome fixo `DB + ".tmp"` (236); `cmd_add` lê
  `next_id`, acrescenta e regrava o arquivo inteiro (408–423).
- **Reprodução:** 8 processos `add` disparados em barreira sobre o mesmo
  `schedules.json` vazio. Resultado observado: **3 registros gravados** (ids
  `[1,2,3]`, `next_id=4`), 5 títulos perdidos, ids repetidos nas respostas `ok`.
- **Impacto:** exatamente o cenário anunciado pela skill ("todas as pessoas leem
  e alteram a mesma agenda", com o cron de lembretes escrevendo em paralelo,
  551–580). Perda silenciosa + ids duplicados corrompem `get`/`update`/`delete`
  (que operam no primeiro match, 432–440; `delete` apaga todos com o id, 499).
- **Correção:** lock exclusivo em torno de load→modify→save (arquivo de lock com
  `fcntl`/`msvcrt` por plataforma ou spin-lock com `O_CREAT|O_EXCL`), recarregar
  o DB dentro do lock, tmp único por processo (pid/uuid) + `os.replace`.
  Teste de regressão obrigatório: N adds paralelos ⇒ N registros, ids únicos.

### AG-02 — `due_soon` quebra no Windows (encoding) depois de marcar `reminded=true`: lembrete perdido [EXEC]

- **Onde:** emoji `⏰` em 572; `out()` com `ensure_ascii=False` (242–243);
  marcação e `save_db` em 570–577 **antes** de imprimir (578).
- **Reprodução (host Windows, Python 3.11.9, stdout cp1252):** evento em 5 min ⇒
  `UnicodeEncodeError: 'charmap' codec can't encode character '\u23f0'`, rc=1,
  saída vazia — e `reminded=true` já persistido. O cron (141–157) nunca recebe a
  mensagem e nunca tentará de novo.
- **Impacto:** perda silenciosa de lembrete em todo host cuja codificação de
  saída não seja UTF-8; o desenho "marcar antes de entregar" (159) torna
  qualquer falha de entrega irreversível.
- **Correção:** remover o emoji ou usar `ensure_ascii=True` /
  `sys.stdout.reconfigure(encoding="utf-8")`; separar `due_soon` em *peek*
  (não marca) + comando de *ack* chamado após a entrega confirmada ao canal.
  Em erro de saída, não persistir a flag.

### AG-03 — `add`/`update` gravam antes de detectar conflito e antes de validar o DB existente [EXEC]

- **Onde:** fluxo "ele grava imediatamente, conflito ou não" (91–98, 105–108);
  `save_db` em 423 antes de `find_conflicts` (425); idem no update (487–488);
  `s_start`/`s_end` (301–306) sem tratamento.
- **Reproduções:**
  1. DB pré-existente com um registro `start:"lixo"` + `add` válido ⇒ rc=1
     `ValueError: time data 'lixo'...`, mas o novo evento **já está no DB**
     (títulos finais `['Ruim', 'Novo valido']`). Retry duplicaria o compromisso.
  2. `add` conflitante que começa em 10 min ⇒ já consta em `schedules.json` na
     resposta, e um `due_soon` executado em seguida enviou lembrete dos **dois**
     eventos antes de o usuário escolher manter/mudar/cancelar.
- **Impacto:** evento provisório visível a toda a equipe e elegível a lembrete
  antes da decisão; qualquer exceção pós-save vira "parece que falhou, mas
  gravou" (duplicidade em retry).
- **Correção:** fluxo em duas fases — `conflict`/`suggest` primeiro (já
  existem, 515–532), `add` só após aceite; no script, calcular
  conflitos/sugestões **antes** de `save_db` e validar o DB inteiro antes de
  qualquer escrita. Se persistir o desenho atual, gravar com estado `pending`
  excluído de `list`/`due_soon` até a escolha.

---

## P1 — corretude e segurança relevantes

### AG-04 — `update` com `start_time` e `end_time` ignora silenciosamente o fim [EXEC]

- **Onde:** 467–479 — com `start_time`, `et = st + duration` sempre; o
  `end_time` recebido é descartado. Contradiz a tabela (76, "ao mudar **só** o
  início mantém a duração") e o próprio fluxo de sugestão, que envia os dois (96).
- **Reprodução:** evento de 1h; pedido
  `{"start_time":"…15:00","end_time":"…17:00"}` ⇒ gravado `15:00 ~ 16:00`, rc=0.
- **Impacto:** a frase literal *"muda pra 15h–17h"* produz horário errado
  confirmado ao usuário; conflitos são calculados sobre o fim errado. (As
  linhas 130–131, "empurra/adianta", funcionam hoje por acidente, porque a
  duração preservada compensa.)
- **Correção:** três ramos explícitos — ambos ⇒ usar ambos; só início ⇒
  início+duração; só fim ⇒ início+fim. Regressão: o exemplo acima deve gravar
  15:00–17:00.

### AG-05 — Quoting de shell/injeção e Unix-only num host Windows [EST — não executado no shell do ZeroClaw]

- **Onde:** formato `python3 agenda/schedule_manager.py <cmd> '<json>'` (51–56),
  com título/local/descrição vindos do usuário; `ls … 2>/dev/null` (27–29);
  `date +%F` (62); `python3` no fluxo principal e no cron (37, 153) — o fallback
  `python` só aparece no troubleshooting (624), depois do erro.
- **Problema:** aspas simples em volta de JSON montado pelo modelo: um título
  com `'` quebra o comando (a própria skill admite em 626, sem ensinar *como*
  escapar) e, num shell POSIX, conteúdo controlado pelo usuário fora das
  aspas vira comando. Não há regra de escape, transporte alternativo
  (stdin/arquivo/heredoc) nem ramificação PowerShell × bash;
  `ls`/`date +%F`/`2>/dev/null` não são o shell deste host.
- **Correção:** passar argumentos por arquivo temporário ou stdin (o script lê
  `sys.stdin` quando não há argv[2]); instrução explícita por plataforma;
  detecção `python3`→`python` no início do fluxo, não no troubleshooting;
  substituir `ls`/`date` por operações equivalentes via o próprio script
  (`time` já existe).

### AG-06 — Instalação aceita qualquer arquivo pré-existente e nunca atualiza [EST]

- **Onde:** 23–42 — basta existir `agenda/schedule_manager.py` ("JA_EXISTE")
  para pular a escrita; nenhuma checagem de conteúdo, versão ou hash;
  validação pós-install é só `time` (37–40), que não exercita save/conflitos;
  "copie exatamente, sem alterar uma linha" de um bloco de 420 linhas via
  `file_write` do modelo, sem checksum.
- **Impacto:** script plantado/adulterado/antigo no workspace é executado para
  sempre; erro de transcrição sutil passa no `time` e quebra comandos
  seguintes; atualização da skill nunca chega ao workspace.
- **Correção:** publicar SHA-256 do módulo no `SKILL.md` e conferir após
  escrever (reinstalar se divergir); marcador de versão no script
  (`__version__`) comparado ao da skill; smoke test real pós-install
  (add→get→delete em DB temporário); instrução de criar `agenda/` antes do
  `file_write`.

### AG-07 — Banco corrompido/schema errado: fail-open destrutivo e traceback sem JSON [EXEC]

- **Onde:** 224–232 (só captura `ValueError/OSError` do parse; `os.replace`
  dentro do `except` sem proteção; recomeça vazio); `public`/`s_start` assumem
  chaves/tipos (287–306); `main` sem guarda (609–615) — apesar de a skill
  prometer "toda resposta é JSON" (63).
- **Reproduções:**
  1. DB `{}` ⇒ `time`/`list`/`add` morrem com `KeyError` (traceback, rc=1), não
     `{"status":"error"}`.
  2. Um registro com data inválida derruba `list`/`search`/`conflict` inteiros.
  3. Corrupção sobrescreve `schedules.json.corrupt` anterior (sentinela
     `BACKUP-ANTIGO` foi substituída) e segue com a agenda vazia.
- **Impacto:** erro transitório de leitura (lock de antivírus/sincronização,
  arquivo truncado por terceiro) apaga a agenda silenciosamente; o restante da
  operação vira vazamento de traceback/caminhos em vez do contrato de erro
  documentado. Contraria o padrão do repo ("nunca sobrescrever ledger
  ilegível", `templates/skill/SKILL.md:74-77`).
- **Correção:** validar o schema na carga (chaves, tipos, datas parseáveis,
  `end>start`) e falhar **sem tocar no arquivo**; `die()` com mensagem JSON
  para qualquer exceção inesperada (try/except em `main`); backup com nome
  único serial (nunca sobrescrever); quarentena/reporte por registro inválido
  em vez de crash global.

### AG-08 — Timezone inválida é aceita e o `time` mente sobre o fuso efetivo [EXEC]

- **Onde:** `cmd_config` grava qualquer string (395) ou `str(None)`;
  `now_local` cai para o horário do sistema em silêncio (251–259); `cmd_time`
  reporta o valor configurado (404–405).
- **Reprodução:** `config {"timezone":"Fuso/Inexistente"}` ⇒ `status ok`;
  `time` em seguida responde `"timezone": "Fuso/Inexistente"` calculando com o
  relógio do sistema. Com `null`: grava `"None"` e reporta `"None"` como fuso.
- **Impacto:** lembretes/sugestões/`upcoming` passam a usar outro fuso sem
  aviso; trocar o fuso global também **reinterpreta** todos os horários
  ingênuos já gravados (não há nota de migração).
- **Correção:** validar com `ZoneInfo` antes de persistir (rejeitar
  não-string/vazia com erro JSON); `time` deve reportar o fuso **efetivo** e
  sinalizar fallback; documentar (ou implementar) o efeito da troca sobre
  eventos existentes. Limitar também `reminder_minutes` (hoje sem teto, 391:
  `99999999` faz `due_soon` marcar eventos distantes prematuramente).

### AG-09 — Cron de lembretes: contrato quebrado em cinco pontos [EXEC + EST]

- **Onde:** 141–167 e 551–580.
- **Evidências:**
  1. O payload fixa `due_soon '{"minutes": 20}'` (153), ignorando
     `reminder_minutes` do config: com config=60 e evento em 30 min, a
     chamada do job retornou `no_upcoming`; sem `minutes`, retornou
     `reminders_sent`. A antecedência configurável (72, 161–163) é inócua no
     caminho real. [EXEC — com `PYTHONIOENCODING=utf-8` externo apenas para
     isolar a lógica do bug AG-02]
  2. Janela `now <= st` (564): evento iniciado há 1 min (ou 10 min) ⇒
     `no_upcoming` permanente; atraso do cron além do início perde o lembrete
     sem catch-up. [EXEC]
  3. O payload só trata `reminders_sent`/`no_upcoming` (154–156); num
     `status:"error"`/exit 1 o comportamento (spam a cada 5 min ou silêncio)
     fica indefinido. [EST]
  4. "Se já existir job, não crie outro; apenas informe" (143–145) **sem**
     `cron_update`: payload/fuso desatualizados nunca são corrigidos; trocar
     o fuso via `config` não atualiza o job. [EST]
  5. Silêncio sem token exato: "não faça nada / não responda HEARTBEAT_OK"
     (156) não define o que o turno deve retornar — risco de posts vazios a
     cada 5 min, conforme o runtime. [EST]
  - Bônus: os parâmetros do `cron_add` (148–151) são prosa ("name:",
    "schedule:", "allowed_tools:"), não um schema literal — o modelo precisa
    adivinhar campos.
- **Correção:** o job chama `due_soon` **sem** `minutes` (usa o config) ou lê
  o config no payload; janela com catch-up para eventos já iniciados e não
  lembrados; ramo de erro no payload; `cron_list` → `cron_update` para
  reaproveitar/atualizar (como no template); fuso do job derivado do config e
  atualizado na troca; token de silêncio exato conforme o runtime-alvo;
  exemplo de chamada `cron_add` literal.

### AG-10 — Modelo de confiança de agenda compartilhada sem autorização nem trilha [EST]

- **Onde:** 11–21 (todos leem/alteram tudo); `created_by` aceito do chamador
  (73, 419); `reminded` aceito no `update` sem constar da tabela (485–486);
  `reset` só na tabela (83) — **não há fluxo** de reset em 85–139, e o script
  só exige `{"confirm": true}`, que o próprio modelo fornece (583–589);
  `delete` permanente sem undo (497–501); nenhum aviso sobre segredo/PII em
  título/descrição persistidos e devolvidos por `list`/`search` a qualquer
  membro.
- **Impacto:** qualquer pessoa com acesso ao canal pode apagar a agenda
  inteira, mudar fuso/antecedência de todos, suprimir lembretes
  (`reminded:true`), falsificar autoria (`created_by:"chefia"`) — e não há
  registro de quem fez o quê. Uma única mensagem maliciosa/injetada vira ação
  destrutiva.
- **Correção:** prévia + confirmação em duas etapas para `delete`/`reset`
  (contagem e ids antes); `created_by` derivado do principal do canal, nunca
  de argumento; retirar `reminded` da API pública de `update` (ou restringir a
  admin); log append-only de mutações (quem/quando/operação); aviso explícito
  "não registre senhas/links com token na agenda".

### AG-11 — `previous` incompleto torna "restaurar" incorreto [EXEC]

- **Onde:** `previous` só com start/end/title (464); o fluxo promete restaurar
  com outro `update` (102–108); `location`/`description` só mudam se presentes
  (482–484).
- **Reprodução:** `update` de horário+`location` (Sala A→B) retornou
  `previous` sem `location`; "restaurar" manteria Sala B. Efeito colateral:
  restaurar também zera `reminded` (480–481), podendo re-disparar lembrete de
  evento já avisado.
- **Correção:** `previous = public(rec)` completo antes de mutar; incluir
  `reminded` na restauração ou documentar o reset.

---

## P2 — robustez e formato de saída

### AG-12 — Validações de tipo/limite frouxas com efeitos silenciosos [EXEC]

- `get {"id":1.9}` e `{"id":true}` retornam o compromisso #1 (432–436:
  `int()` truncado/bool). Aceitar apenas `int` não-bool > 0.
- `update {"title":"   "}` grava título **vazio**; `update {"title":""}` e
  `update {}` retornam `status ok` sem mudar nada (465–466) — o modelo
  confirma uma edição que não houve.
- `add` com `location:["Sala","A"]` / `description:{...}` grava repr Python
  `"['Sala', 'A']"` (417–419); ids numéricos viram título `"123"`. Sem tetos
  de tamanho em nenhum campo (shell/DB/contexto incham sem limite).
- `upcoming {"hours":Infinity}` ⇒ `OverflowError` traceback (537–541);
  `due_soon {"minutes":-30}` ⇒ `no_upcoming` silencioso (553–558).
  `parse_time` aceita `2027-1-23 9:05` apesar do formato estrito prometido
  (262–269); `end_time:""` cai no default de 1h em vez de erro (368).
- **Correção:** validadores estritos por campo (tipos, regex
  `^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$`, não-vazio pós-strip, limites de tamanho,
  números finitos com faixa, erro JSON em violação).

### AG-13 — `suggest` promete "até 2 horários livres" e frequentemente devolve nenhum [EXEC]

- **Onde:** 80; algoritmo de apenas 2 candidatos (336–339), filtro
  `begin.hour < 6` (348), sem horizonte nem iteração; sem conflito, retorna
  `[]` (327–328) — embora o fluxo mande oferecer horários livres com
  `suggest` (138).
- **Reprodução:** eventos 06–07, 07–08, 08–20, 20–21; proposta 06:30–07:30 ⇒
  `suggestions: []`, apesar de 21:00–22:00 livre no mesmo dia (o candidato
  "depois" cai dentro do bloco 08–20; o "antes" 05:00 é filtrado pela hora).
- **Correção:** varrer slots (passo = duração ou 15/30 min) dentro de um
  horizonte explícito (ex.: mesmo dia + 2 dias) até achar 2 livres; regra de
  madrugada por janela configurável, não `hour<6`; tratar `[]` no fluxo e no
  template de conflito (186–192 pressupõe opções).

### AG-14 — Semântica de `list`/`upcoming` oculta exclui eventos relevantes; saída ilimitada [EXEC]

- **Onde:** filtro só por **início** (452–457); `upcoming` exige
  `now <= start` (545); fim inclusivo não documentado; "semana" sem fronteira
  definida (120); sem paginação.
- **Reproduções:** evento 00:00–02:00 de hoje não aparece no `list` do dia
  (count=0, pois começou ontem às 23:00); evento iniciado há 10 min e
  terminando em 50 min ⇒ `upcoming` count=0 e `due_soon` idem. Faixa
  invertida (`start_after > start_before`) retorna vazio silencioso. Agenda
  grande despeja JSON ilimitado no contexto (o teto de saída do shell trunca,
  e o modelo tende a completar com o que não viu).
- **Correção:** documentar "filtrado por início" ou oferecer filtro por
  sobreposição; `upcoming` incluir eventos em andamento; validar
  `lo<=hi`; `limit/offset` com default; fronteira da semana explícita
  (segunda 00:00 a domingo 23:59 **ou** segunda seguinte 00:00).

### AG-15 — Escolha pós-conflito depende só da memória da conversa, num canal multiusuário [EST]

- **Onde:** 91–98 ("guarde o `id`"), template "Responda 1 ou 2 / manter /
  cancelar" (190–191). O script é stateless: nada persiste a decisão
  pendente.
- **Problema:** se outro membro interfere, ou há dois conflitos pendentes, um
  "1" pode ser aplicado ao compromisso errado; não há expiração nem vínculo
  com o autor.
- **Correção:** template com o id em cada opção
  (`#5: 1=…, 2=…, manter, cancelar`); estado pendente persistido no DB
  (`{event_id, suggestions, author, expires_at}`); exigir id quando houver
  mais de um pendente.

### AG-16 — Busca não dobra acentos nem acha por id [EXEC]

- **Onde:** 504–512 (só `lower()` + substring em título/descrição/local).
- **Reprodução:** título "Reunião"; `search "reuniao"` ⇒ count 0;
  `"reunião"` ⇒ 1. Buscar "3"/"#3" não encontra o compromisso #3, embora toda
  a saída use esse formato.
- **Correção:** `casefold` + remoção de acentos via
  `unicodedata.normalize("NFKD")`; match exato de `#<id>`; `limit`; ecoar a
  keyword original (hoje sai lowercased, 512).

### AG-17 — Formato de saída: lembrete impreciso e templates que não cobrem os dados [EST, deduzido do código]

- "em %d min" (572–574): evento começando agora ⇒ "em 1 min"
  (`max(1, round(0))`); 30s ⇒ 1 min. Usar "começa agora"/arredondamento
  consistente.
- O template de exibição (174–178) só tem data única: eventos multi-dia
  (aceitos pelo `add`) perdem a data do fim; linhas Local/Obs aparecem mesmo
  vazias, sem regra de omissão. A confirmação de add (93) pede
  id/horário/local e omite o título, divergindo do template.
- `config` devolve o caminho absoluto do DB (`data_file`, 398) — vazamento
  desnecessário para o usuário final.
- Newlines em título/local não são sanitizados: quebram o template e permitem
  forjar linhas ("Local: …") na mensagem que o cron entrega "exatamente"
  (155, 572–576). Sanitizar `[\r\n]` em campos curtos ou escapar na
  renderização.
- **Correção:** helpers de formatação (data de fim quando difere, omissão de
  campos vazios, "começa agora"), templates exatos por operação
  (add/update/delete/conflict), remoção de `data_file` da resposta ao
  usuário.

### AG-18 — Conversão de linguagem natural inventa horário e não declara limitações [EST]

- **Onde:** 123–139 — "de manhã" ⇒ `09:00` fixo (128) sem avisar a presunção;
  "segunda que vem" sem regra para hoje-ser-segunda; sem tratamento para
  recorrência ("toda segunda às 10h" vira um evento único silenciosamente),
  dia inteiro, nem viagem multi-dia (gatilho da description, 3; sem fim ⇒
  1h, 89–90). "Só falta o horário" usa `suggest`, que exige fim (526).
- **Correção:** declarar limitações ("Não use para recorrentes/dia inteiro
  — …"); presumir avisando ("interpretei 'de manhã' como 09:00; ok?") ou
  perguntar via `ask_user`; defaults de `conflict`/`suggest` iguais aos do
  `add` (1h), documentados.

---

## P3 — seleção, anatomia e higiene

### AG-19 — Frontmatter/anatomia fora do padrão do repo [VAL]

- A description (3) dispara por palavras soltas ("horário", "viagem") sem
  exemplos literais nem negativos; faltam as seções "## Quando usar"/"Não use
  para…", linha de idioma/formato, declaração de ferramentas
  assumidas/proibidas com fallback (ex.: `ask_user` sem `choices`, `cron_*`
  indisponível) e "O que não fazer"/"Estilo" exigidos pelo `AGENTS.md` §5 —
  o validador confirma com o warning da seção ausente (strict reprova).
- **Correção:** reescrever a description como gatilho com exemplos literais
  entre aspas + não-usos com redirect; adicionar as seções faltantes;
  declarar fallback quando `shell`/`cron_*`/`ask_user` não existirem (nunca
  afirmar lembrete agendado sem registrar).

### AG-20 — Menores e divergências doc×código [EXEC/EST]

- "`schedules.json` é criado no primeiro comando" (44–45) é falso para
  comandos de leitura (`time`/`list`/`search`): `load_db` não grava
  (224–232). [EXEC por leitura do fluxo: a validação de instalação (37) não
  cria o arquivo.]
- A tabela diz `due_soon` default 20 (82); o código usa
  `reminder_minutes`=15 (554) e o texto diz 15/20 (161–163) — três versões da
  verdade.
- `created_by` consta da tabela (73), mas nenhum fluxo o preenche (89–92):
  na prática nasce `""` sempre, e o template nem o exibe.
- `reset` não reinicia `next_id` [EXEC: add após reset ⇒ id 2] —
  comportamento defensável (ids monotônicos), mas não documentado; usuários
  verão "#47" numa agenda "zerada".
- `parse_args` ignora `argv[3:]` silenciosamente (277–281) e `die()` sai com
  código 1 (246–248): se o host tratar exit≠0 como falha de tool sem corpo, a
  orientação "mostre `message`" (63–64) não se cumpre — confirmar no
  binário-alvo ou padronizar erro com exit 0. [EST — runtime não executado]
- Diretórios vazios `assets/`, `references/`, `scripts/` (0 entradas cada,
  conferidos) dentro da skill: resíduo de scaffold; confundem a auditoria e a
  leitura ("autocontida" × `scripts/`). Remover.
- Sem `fsync`/permissão restritiva no save (235–239) e relógios ingênuos
  aceitam horário inexistente em troca de DST (251–269) — registrar como
  limitação ou tratar.

## Pontos corretos a preservar

- `os.replace` atômico na intenção (235–239).
- `next_id` monotônico, sem reuso após `delete`.
- Conflito exclui o próprio evento (425, 488).
- Recusa de `end<=start` nos caminhos principais.
- `previous` como conceito (falta completude — ver AG-11).
- Dependência só da biblioteca padrão.
- Nenhum segredo no arquivo da skill.

---

## Plano de correção sugerido (ordem)

1. **Antes de qualquer novo uso compartilhado:** AG-01 (lock + tmp único),
   AG-02 (encoding + ack de entrega), AG-03 (conflito antes de gravar).
2. **Corretude contratual:** AG-04 (update em 3 ramos), AG-07 (schema
   fail-closed + erro JSON sempre), AG-08 (validar fuso), AG-09 (cron usa
   config, catch-up, `cron_update`, token de silêncio), AG-12 (validadores).
3. **Segurança/UX:** AG-05 (transporte de args), AG-06 (hash + smoke test),
   AG-10 (autorização, prévia/confirmação, trilha), AG-11, AG-15 (pendente
   persistido), AG-16/17 (busca e templates).
4. **Fechamento:** AG-13/14/18/19/20 + suíte de regressão com os casos
   executados aqui (update 15:00–17:00; 8 adds paralelos; `due_soon` sob
   cp1252; DB `{}`; fuso inválido; cenário de `suggest` 21:00; "reuniao";
   evento atravessando meia-noite) e os testes de runtime pendentes (shell
   PowerShell do binário-alvo, `cron_add`/`cron_list` reais,
   `skills list --agent`), que este relatório **não** executou.

## Conclusão

A skill é estruturalmente válida e o `skills audit` passa, mas a lógica
sustenta mal exatamente as promessas centrais — agenda compartilhada
concorrente, lembretes confiáveis e conflitos resolvidos com segurança.
Corrigidos AG-01 a AG-03 e AG-09, com a regressão acima verde, o restante é
tratável como endurecimento incremental sem mudar o formato de dados
persistido (exceto AG-03/AG-15, que pedem estado pendente — versionar como
*minor* com nota de migração, conforme `AGENTS.md` §8).
