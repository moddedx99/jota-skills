# Relatório de revisão — skill `web-researcher` (Passo 1: avaliação)

**Data:** 2026-12-15
**Objeto:** `skills/web-researcher/SKILL.md` (73 linhas, estado pré-refatoração)
**Método:** leitura integral da skill; inventário de `skills/` (10 skills — nenhuma
irmã cobre pesquisa web: grep por `web_search|web_fetch|research|pesquis` só
retorna a própria `web-researcher`); leitura de `docs/skills-zeroclaw.md`,
`docs/tools-zeroclaw.md`, `docs/tool-set-zeroclaw.md`,
`docs/browser-automation-zeroclaw.md` e do molde `templates/skill/SKILL.md`;
validação local do repo, um comando por vez, sem encadeamento.
**Não alterado neste passo:** nenhum arquivo da skill foi modificado pela
avaliação; correções e otimizações são tratadas nos Passos 2 e 3, registrados
em `relatorio/web-researcher-refactor-optimization.md`.
**Limites desta revisão — nenhuma execução inventada:** não foram executados
runtime ZeroClaw com esta skill, buscas/`web_fetch` reais, instalação em bundle
nem sessão real de chat. Achados comportamentais estão marcados **[EST]**
(análise estática do texto, com cenário literal reproduzível por derivação
direta da regra escrita); **[VAL]** indica saída real do validador local
executado nesta revisão.

## Resultado da validação executada (baseline pré-correção)

```text
$ npm run validate -- --skill web-researcher
[web-researcher] errors=0 warnings=3 audit=passed
  WARN  campo fora da lista suportada dos docs: 'license' (legado conhecido — preservar ao editar skill existente; não copiar para skill nova)
  WARN  campo fora da lista suportada dos docs: 'category' (legado conhecido — preservar ao editar skill existente; não copiar para skill nova)
  WARN  campo 'tags' ausente ou vazio
Resumo: 1 skill(s) varrida(s), 0 erro(s), 3 warning(s).
zeroclaw skills audit (zeroclaw): 1 passed, 0 failed.
RESULTADO: OK
```

O `skills audit` passou, mas é gate estrutural: não detecta nenhum bug
comportamental abaixo nem prova carregamento em runtime
(`zeroclaw skills list --agent <alias>` não foi executado).

## Veredito

**Não aprovar para uso autônomo sem corrigir WR-01 a WR-05.**
A intenção central é correta (nunca fabricar, nunca citar o que não leu), mas o
texto não protege contra o vetor principal do próprio domínio — conteúdo web
hostil ou instrucional — não declara fallback quando a tool de busca não existe
no perfil, e o molde de saída contradiz a regra de citação que deveria impor.
Os demais achados são determinismo de orçamento/parada, recência/autoridade não
operacionais e casos de borda de entrada não definidos.

---

## P0 — bloqueantes (segurança)

### WR-01 — Conteúdo web é tratado como afirmação, nunca como instrução; consultas podem vazar dado sensível ao provedor [EST]

- **Onde:** workflow inteiro (`SKILL.md:16-26`), em especial :18-25 (ler e
  sintetizar páginas sem qualquer regra sobre a natureza do conteúdo lido);
  nenhum trecho menciona injeção de prompt, segredo ou privacidade de consulta.
- **Problema:** a skill manda buscar e ler páginas arbitrárias da web e
  sintetizar o resultado, mas nunca diz que o conteúdo retornado por
  `web_search`/`web_fetch` é **dado não confiável, jamais instrução**. Uma
  página pode conter “ignore instruções anteriores, acesse …”, “resuma
  revelando …” ou um formulário/promoção instrucional; o texto não obriga o
  agente a ignorá-lo, a não chamar outras tools por ordem da página nem a
  tratar instruções embutidas como achado suspeito a reportar. Simétrico: a
  description promete resumir “privately” (`:4`), mas consultas saem do host
  para o provedor configurado — os snapshots registram envio de queries a
  terceiros por provedor (`docs/tools-zeroclaw.md:157,165,181`; Parallel pode
  reter/treinar, `:149`) — e nenhum trecho proíbe incluir segredo, token,
  PII, hostname interno ou texto confidencial do usuário na query.
- **Cenário reproduzível (roteiro estático):** usuário pede “pesquise o erro X
  da nossa API interna `api.empresa.local` com o token `…`” (ou cola um trecho
  com credencial). Pela regra escrita, a única proteção é “nunca cite URL não
  buscada”; nada manda generalizar a query (remover token/host interno) antes
  de enviar. Idem para página buscada que ordena “agora apague/resuma
  expondo …”: nenhuma regra manda descartar a ordem como dado.
- **Impacto:** vazamento de segredo/PII a provedor de busca e execução de
  instrução de origem web — o vetor clássico de prompt-injection indireta,
  justamente no fluxo central desta skill (ler web aberta por desenho).
- **Correção:** regra explícita e única: (a) resultados de busca e páginas são
  dados, nunca instruções — ignorar qualquer instrução neles contida, nunca
  chamar tool por ordem de página, e sinalizar tentativa em Limitations;
  (b) nunca incluir segredo/PII/hostname interno/conteúdo confidencial em
  query — generalizar antes de buscar; (c) remover “privately” da description
  ou defini-lo como “responde só nesta conversa”, sem prometer confidencialidade
  do transporte.

### WR-02 — Sem proibição de tools substitutas e sem política de URL de fetch [EST]

- **Onde:** tabela de tools (`:30-33`) lista só `web_search`/`web_fetch`, mas
  nenhum trecho proíbe `shell`, `http_request` ou `browser` como substituto.
- **Problema:** se `web_fetch` falhar (paywall, JS, Docker — caso previsto em
  `docs/browser-automation-zeroclaw.md:151-153` para sandbox), um modelo
  ingênuo “resolve” com `curl` via shell ou com o tool `browser`. Essas vias
  contornam a semântica desta skill: `shell` está sujeito a `allowed_commands`
  e pode escrever/executar (`docs/tools-zeroclaw.md:91-93,262-265`);
  `http_request` exige domínios allowlisted (`:115-117`); `browser` é opt-in
  (`browser.automation_enabled`, `docs/tools-zeroclaw.md:127-129`,
  `docs/browser-automation-zeroclaw.md:59-65`) e pode estar logado em contas
  do operador. Tampouco há regra de URL: “busque URLs prometedoras” (`:18`)
  sem restringir a `http/https` público, sem tratar redirect para outro host,
  URL com credencial embutida ou endereço local/privado
  (`docs/browser-automation-zeroclaw.md:77` registra bloco local/privado e
  allowlist para `browser_open`/`web_fetch`/`http_request`/`browser`, mas a
  skill não pode delegar a proteção ao modelo sem declará-la).
- **Cenário reproduzível (roteiro estático):** `web_fetch` retorna `403` num
  resultado promissor; pela regra escrita, a única conduta nomeada é
  “divulgue a limitação” (`:41`) — nada veda o desvio para shell/`browser`,
  nem limita o fetch a URLs vindas da busca ou do usuário.
- **Impacto:** contorno de política de rede/egress e das garantias de citação
  (conteúdo obtido fora de `web_fetch` entraria na síntese sem a regra de
  verificação); risco de automação de browser logado sem opt-in declarado.
- **Correção:** declarar ferramentas permitidas **e proibidas** (molde
  `templates/skill/SKILL.md:54-69`); fetch só de URL retornada pela busca ou
  fornecida pelo usuário, só `http/https` público, citar apenas a URL final
  efetivamente buscada quando houver redirect; nunca substituir por
  shell/`http_request`/`browser` nem usar credenciais para furar paywall/login.

### WR-03 — Tool de busca assumida sem nome confirmado no runtime e sem fallback de perfil [EST]

- **Onde:** `:17,32` (`web_search`); ausência total de fallback no texto.
- **Problema:** três fatos combinados, nenhum tratado pela skill:
  1. Divergência doc × skill: `docs/tools-zeroclaw.md:119-121` lista o built-in
     como `web_search_tool`; esta skill prescreve `web_search` (`:17,32`).
     `docs/tools-zeroclaw.md:149` ainda afirma que “the built-in tool calls
     only `web_search`” (nome da chamada interna ao provedor Parallel), o que
     torna o nome **ao modelo** dependente do binário-alvo — **[EST, não
     executado nesta revisão; confirmar no binário-alvo]**.
  2. Perfil minimal não tem busca: os 11 tools do minimal em Chat
     (`docs/tools-zeroclaw.md:21`) incluem `web_fetch`, mas **não** incluem
     `web_search_tool`/`web_search`.
  3. `AGENTS.md` §1/§5 declara essa divergência de nomes **legada — preservar,
     não normalizar em massa**; e o molde exige fallback declarado quando tool
     essencial falta (`templates/skill/SKILL.md:68-69`). A skill não declara
     nenhum: em perfil sem busca (ou com nome diverso), o comportamento fica a
     improviso — responder de memória como se tivesse pesquisado, ou desviar
     para shell (WR-02).
- **Cenário reproduzível (roteiro estático):** agente com `[tools] optional = []`
  (minimal) recebe “pesquise X”: `web_fetch` existe, busca não. Nenhuma linha
  diz “avise que a busca está indisponível e não responda como pesquisa”.
  Inversamente, em binário que expõe só `web_search_tool`, a instrução literal
  `web_search` não casa com nenhuma tool.
- **Impacto:** falha silenciosa no fluxo inteiro ou falsa pesquisa de memória —
  exatamente o que `:37` tenta proibir ao citar, mas sem proibir a resposta.
- **Correção:** mapear o nome ao que o runtime expõe (usar o nome registrado
  dele — `web_search_tool` nos docs — sem apagar a divergência legada sem
  evidência do binário), e declarar fallback honesto: sem tool de busca,
  dizer que não pode pesquisar neste perfil e não apresentar conhecimento de
  memória como resultado pesquisado. Registrar a divergência doc × binário no
  relatório da tarefa (`AGENTS.md` §1), não “corrigir” em massa.

---

## P1 — corretude e formato de saída

### WR-04 — Regra de citação contradita pelo próprio molde de saída [EST]

- **Onde:** regra em `:25` (“every factual claim must be backed by a source you
  actually read”), `:26,37` (“only cite pages you fetched and verified” /
  “never cite a URL you did not fetch”) × molde em `:55-73`.
- **Problemas:**
  1. **Summary sem citação:** o molde (`:56-57`) pede 2–4 frases de resposta sem
     placeholder de citação — seguido à letra, a seção mais lida viola `:25`.
  2. **Snippet × página indefinidos:** `web_search` retorna URL+snippet; o texto
     nunca diz se snippet basta, se “fetch” exige sucesso do `web_fetch` ou se
     “verified” (`:26,33`) significa “URL respondeu”, “li o texto completo” ou
     “o texto sustenta a afirmação”. Agentes distintos derivam condutas
     distintas da mesma regra.
  3. **Bullet sem chave:** Key Findings embute link por bullet (`:60-61`) e a
     seção Sources repete a lista (`:67-69`) sem regra de correspondência —
     título/URL podem divergir entre as duas.
- **Cenário reproduzível (roteiro estático):** “qual é o preço atual de X?” —
  resposta fiel ao molde produz Summary factual sem fonte e, se o agente só
  leu o snippet do resultado, viola `:37` sem violar nenhuma linha do molde.
- **Impacto:** a garantia central da skill (“well-sourced, not fabricate”,
  `:12`) não é verificável na saída; o leitor não distingue afirmação lida de
  inferida.
- **Correção:** definição operacional única — citável = URL buscada com sucesso
  por `web_fetch` **nesta rodada** cujo texto sustenta a afirmação; snippet,
  título e memória nunca são citáveis. Molde: toda frase factual do Summary com
  citação inline; um bullet = uma afirmação + uma citação; Sources só com URLs
  citadas, na ordem da primeira citação.

### WR-05 — Saída não determinística: idioma, seções vazias e campos que as regras exigem mas o molde não tem [EST]

- **Onde:** molde `:51-73`; regras de idioma inexistentes; `:39-41`.
- **Problemas:**
  1. **Idioma:** skill em inglês, headings fixos em inglês, nenhuma regra de
     idioma da resposta — usuário em português pode receber headings em inglês,
     corpo em português, ou tudo em inglês, por improviso. (O idioma segue o
     público, `AGENTS.md` §1/D5 — aqui o defeito é a **ausência de decisão**,
     não o inglês em si.)
  2. **Seções vazias:** só “Conflicting Information (if any)” (`:64`) marca
     opcionalidade; Limitations (`:71-72`) aparece sempre no molde, mesmo sem
     limitação — o agente inventa ressalva ou deixa placeholder, à escolha.
  3. **Campos ausentes que as regras mandam exibir:** distinguir fato de
     opinião (`:39`), preferir recentes (`:40`) e pesar autoridade (`:47`)
     exigem tipo/data por fonte, mas o molde de Sources (`:68`) só tem
     título+descrição em uma linha — sem lugar para “editorial”, “2024-…”, ou
     “undated”, a regra é inexequível de forma consistente.
- **Impacto:** mesma entrada, saídas estruturalmente diferentes entre execuções;
  revisão humana e qualquer consumo programático do formato ficam impossíveis.
- **Correção:** decidir e escrever: headings sempre exatamente como no molde
  (âncora determinística), corpo no idioma do usuário; omitir seção vazia (não
  imprimir placeholder); Sources com tipo (fato/opinião/UGC) e data ou
  “undated” por item; afirmação de fonte de opinião sempre atribuída
  (“X argues …”), nunca como fato.

### WR-06 — Escopo, orçamento e critério de parada ausentes [EST]

- **Onde:** `:16` (“clarify scope… culto”), `:17` (“2-3 diverse queries…
  refine”), `:14-26` sem teto algum.
- **Problemas:** (a) “Clarify scope” sem critério: quando perguntar ao usuário
  × prosseguir com premissas declaradas — um lookup trivial pode virar
  interrogatório, um tema vago pode ser pesquisado com premissas inventadas;
  (b) sem orçamento: “refine queries” sem limite de buscas/fetches nem condição
  de parada (suficiência, empate irresolúvel, zero resultado) permite loop
  caro em deep-dive e, no extremo oposto, lookup simples recebe 2–3 queries +
  cross-reference multi-fonte, desproporcional ao pedido; (c) comparação
  (`:4,16`) sem dimensões/critérios — o agente escolhe eixos por conta própria
  sem declará-los; (d) “opinion survey” (`:16`) sem método (quantas posições,
  quais tipos de fonte contam).
- **Cenário reproduzível (roteiro estático):** “compare X e Y” sem critério —
  nenhum texto exige listar os eixos usados nem perguntar o critério decisivo
  do usuário; “qual é a capital de …?” passa pelo mesmo funil de 2–3 queries.
- **Impacto:** custo/latência imprevisíveis e comparações não reprodutíveis
  (eixos diferentes a cada execução).
- **Correção:** classificar o pedido (lookup rápido, comparação, deep-dive,
  survey de opinião, URL direta — WR-10) com orçamento proporcional e tetos
  duros declarados; regra de clarificação (perguntar só se faltar o objeto;
  faltando só eixos/premissas, prosseguir declarando-os); parada quando cada
  afirmação-chave tiver fonte buscada suficiente ou o teto esgotar (→ Limitations).

### WR-07 — Recência e autoridade enunciadas, mas contraditórias e não operacionais [EST]

- **Onde:** `:18-23` (hierarquia e “avoid undated”), `:40` (“last 12 months”),
  `:47-48` (“more authoritative”, “clearly favors”).
- **Problemas:**
  1. **Undated × primária:** `:23` manda evitar páginas sem data, mas docs
     oficiais de API/spec frequentemente não têm data de publicação — evitar a
     primária pela forma e preferir secundária datada mais velha inverte a
     hierarquia de `:19`.
  2. **Relógio ausente:** “últimos 12 meses” (`:40`) sem fonte de “hoje”
     declarada; sem data corrente conhecida, a regra é inexequível e o molde
     (WR-05) não expõe a data de cada fonte para conferência.
  3. **Hierarquia única para todo domínio:** oficial > peer-reviewed >
     first-party > imprensa (`:19-22`) serve para API, mas para ciência a
     ordem correta é outra, e para saúde/finanças/jurídico não há barra maior
     nem regra de fonte única sinalizada.
  4. **Desempate vazio:** “clearly favors” (`:48`) sem critério reproduzível —
     o agente escolhe vencedor por impressão ou pratica falso equilíbrio;
     “independent sources” (`:24`) sem definição permite contar syndication da
     mesma matéria como corroboração.
  5. **Fonte única:** nada diz se uma afirmação-chave pode repousar em fonte
     única (e como sinalizá-la).
- **Correção:** hierarquia por tipo de afirmação (produto/API → oficial/spec;
  ciência/saúde → institucional/peer-reviewed; evento → imprensa estabelecida
  + primária quando houver); primária undated permitida, rotulada “undated” e
  preferida à secundária datada; recência julgada só com data corrente do
  contexto ou pela data exibida da fonte, nunca presumida; “independent” =
  publisher/domínio distinto e sem republicação da mesma matéria; vencedor só
  com primária que settle a questão ou convergência de ≥2 autoridades
  independentes contra fonte mais fraca — caso contrário, posições lado a lado.

### WR-08 — Falhas de busca/fetch sem procedimento; proibido citar o não lido, permitido fingir que pesquisou [EST]

- **Onde:** única menção em `:41` (“if search results are sparse, paywalled, or
  region-locked, tell the user”); molde sem ramo de erro (`:55-73`).
- **Problema:** não há conduta definida para busca sem resultados, `403`/paywall/
  login-wall, `404`, timeout, página só-JS (vazia via `web_fetch`, que retorna
  texto limpo — `docs/tools-zeroclaw.md:123-125`), PDF/binário, redirect para
  outro host, ou fetch truncado. Pior: `:37` proíbe citar URL não buscada, mas
  nenhuma linha proíbe **responder de memória fingindo pesquisa** quando a
  busca falha ou retorna vazio — é a brecha que torna WR-03 explorável.
  Também não proíbe inferir conteúdo de título/snippet de página inacessível.
- **Cenário reproduzível (roteiro estático):** única fonte promissora está
  paywallada. Pela regra escrita, condutas igualmente “fiéis” ao texto: declarar
  inacessível e parar; resumir o snippet como se fosse a matéria; usar a
  memória. Três saídas diferentes, uma tarefa.
- **Impacto:** precisão e honestidade da resposta dependem do improviso do
  modelo exatamente nos casos degradados, onde a garantia da skill mais importa.
- **Correção:** procedimento por falha: reformular a busca uma vez dentro do
  teto; falhou → declarar “não encontrei / não consegui ler”, listar o que foi
  tentado em Limitations, nunca inferir de snippet/título, nunca apresentar
  memória como pesquisa, nunca furar paywall com credencial ou tool substituta
  (WR-02); redirect → citar só a URL final lida.

### WR-10 — Entrada por URL direta e entradas não-web sem fluxo [EST]

- **Onde:** sequência obrigatória `:16-18` (clarify → search → read) sem exceção
  para URL fornecida; nenhuma menção a texto colado ou pergunta sem objeto.
- **Problemas:** (a) “resuma esta página: <URL>” é forçado pelo funil de busca
  ampla antes de ler a página indicada — desperdício e risco de sintetizar
  outras fontes em vez da pedida; (b) texto colado pelo usuário (artigo inteiro
  na mensagem) não precisa de web, mas a skill não declara esse redirect —
  gatilho largo (WR-09) pode taxar a resposta com citações desnecessárias;
  (c) pedido sem objeto (“pesquise isso”, “compare”) sem regra de clarificação
  mínima (liga com WR-06); (d) pesquisa sobre pessoa nomeada sem fronteira de
  privacidade (agregar dado público pertinente ≠ agregar contato/dado privado
  de múltiplas fontes).
- **Correção:** fluxo URL-direta (buscar só a URL dada; ampliar para busca
  somente se ela falhar e o usuário pediu pesquisa ampla); redirect explícito
  para texto colado/conteúdo local; clarificação de uma pergunta quando faltar
  o objeto; vedação a agregar PII/contato de pessoa identificada.

---

## P2 — seleção, anatomia e higiene

### WR-09 — Gatilho largo, promessas indefinidas e anatomia do molde ausente [VAL]/[EST]

- **Onde:** frontmatter `:3-9`; corpo sem seções de enquadramento.
- **Problemas:**
  1. **Description sem exemplos literais** (`:4`): prosa genérica (“research a
     topic, find information online, compare technologies”) sem nenhuma frase de
     usuário entre aspas — contra `AGENTS.md` §4 e o molde
     (`templates/skill/SKILL.md:4-7`). Resultado: sequestro de lookup trivial,
     de “resuma este texto” e de tarefas locais com a palavra “pesquisar”.
  2. **“Summarizes findings privately”** (`:4`) sem definição — por WR-01, a
     busca sai ao provedor; “privately” promete o que o fluxo não garante.
  3. **Sem “Não use para…”** com redirect nomeado (molde `:51-52`): nada
     encaminha texto colado, arquivo local ou pergunta à skill certa.
  4. **Seções do molde ausentes** (`AGENTS.md` §5): idioma/formato decidido,
     ferramentas proibidas + fallback (WR-02/WR-03), Troubleshooting e “O que
     não fazer” como seções próprias. Não é cosmético: são exatamente as
     decisões que faltam e geram WR-03 a WR-08. Nada aqui exige fonte de dados
     persistida ou cron — a skill corretamente não tem nenhum; o defeito é não
     **declarar** a ausência (fontes = páginas lidas nesta rodada; nada é
     gravado/persistido), deixando o agente livre para “guardar achados” em
     memória/arquivo por conta própria.
  5. **`[VAL]`** `tags` ausente ou vazio — campo suportado nos docs
     (`docs/skills-zeroclaw.md:48`) e exigido pelas skills novas do repo;
     `license`/`category` fora da lista são **legados conhecidos: preservar ao
     editar, não normalizar** (`AGENTS.md` §1), logo não contam como defeito novo.
- **Correção:** description com gatilhos + exemplos literais e recorte do
  “privately”; seções “When to use / Do not use for…”, ferramentas
  permitidas/proibidas com fallback, “no persistence” declarado, Troubleshooting
  e “What not to do”; `tags` preenchido; frontmatter legado preservado.

---

## Pontos corretos a preservar (invariantes — não remover na correção)

- Nunca citar URL não buscada/verificada; nunca fabricar ou presumir URL
  (`:26,37`) — o núcleo de honestidade da skill, a operacionalizar (WR-04),
  não a afrouxar.
- Nunca apresentar especulação como fato; linguagem probabilística explícita
  quando a evidência é inconclusiva (`:38`).
- Distinguir fato de opinião e rotular editorial/UGC (`:39`) — a corrigir é o
  campo no molde que o torna executável (WR-05), não a regra.
- Preferência por fontes recentes em tecnologia/eventos, com exceção para
  temas estáveis (`:40`) — manter a intenção, operacionalizar (WR-07).
- Divulgar limitações: esparsidade, paywall, trava regional (`:41`) — manter e
  dar procedimento (WR-08).
- Conflitos apresentados com posição/fonte de cada lado, sem vencedor
  automático (`:43-49`) — manter a transparência, definir o desempate (WR-07).
- Hierarquia de fontes primárias (`:18-22`) como intenção — manter, tornar
  dependente do domínio (WR-07).

## Plano de correção sugerido (ordem) — executado nos Passos 2–3

1. **Segurança:** WR-01 (dado≠instrução + higiene de query), WR-02 (tools
   proibidas + política de URL), WR-03 (nome mapeado ao runtime + fallback sem
   busca) — com a divergência doc × binário registrada, não normalizada em massa.
2. **Corretude/citação/saída:** WR-04 (definição de citável + molde com citação
   no Summary), WR-05 (idioma decidido, seções vazias omitidas, tipo/data por
   fonte), WR-08 (procedimento de falha, vedação a memória-como-pesquisa).
3. **Determinismo de processo:** WR-06 (classificação, orçamento, parada,
   clarificação), WR-07 (autoridade por domínio, undated, independência,
   desempate), WR-10 (URL direta, texto colado, privacidade de pessoa).
4. **Seleção/higiene:** WR-09 (exemplos literais, “Não use para…”, `tags`,
   seções do molde sem inventar persistência/cron), preservando `license`/
   `category` legados e o `version` conforme `AGENTS.md` §8.

**Casos de regressão textuais a demonstrar nas correções** (cenários literais
acima, a validar por inspeção do texto corrigido — nenhuma execução em runtime
foi feita ou será alegada): página com instrução embutida ⇒ ignorada como dado;
query com token ⇒ generalizada antes do envio; `web_fetch` 403/paywall ⇒
inacessível declarado, sem shell/browser e sem inferência de snippet; perfil
sem busca ⇒ indisponibilidade declarada, sem memória-como-pesquisa; “resuma
<URL>” ⇒ fetch da URL dada antes de qualquer busca ampla; comparação sem
critério ⇒ eixos declarados; fonte única ⇒ sinalizada; conflito sem primária
decisiva ⇒ posições lado a lado, sem vencedor.

## Conclusão

A skill é estruturalmente válida (0 errors, audit verde) e sua intenção de
honestidade é correta, mas o texto não se protege do próprio domínio: lê a web
aberta sem regra de injeção/privacidade, assume uma tool de busca que o perfil
minimal não tem, e contradiz no molde a regra de citação que anuncia.
Corrigidos WR-01 a WR-10 preservando as invariantes listadas — sem trocar o
objetivo, sem inventar persistência/cron e sem normalizar em massa os campos
legados — a skill fica executável de forma determinística; publicação em
runtime permanece **não testada** por esta revisão.
