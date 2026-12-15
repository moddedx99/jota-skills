# AGENTS.md — criar, corrigir e atualizar skills ZeroClaw neste repo

Este arquivo é o manual operacional para qualquer agente que trabalhe com as
skills em `skills/`. Ele operacionaliza os snapshots em `docs/` com as
convenções locais deste repo. Em conflito entre este arquivo e um `docs/`,
vale o `docs/` no que é normativo do upstream e vale este arquivo no que é
convenção local (família `financas/`, anatomia das skills, rigor de validação).

## 1. Mapa do repo e autoridade das fontes

```
docs/     snapshots upstream (somente leitura — nunca editar)
skills/   fonte das skills: skills/<nome>/SKILL.md (flat)
templates/skill/SKILL.md   molde para skill nova (fora de skills/, invisível ao ZeroClaw)
tools/validate-skills.ts   validador local TypeScript (sem deps em runtime)
package.json, tsconfig.json
```

| Tópico | Fonte normativa |
|---|---|
| Formatos `SKILL.md`/`SKILL.toml`/`manifest.toml`, frontmatter suportado, precedência de fontes, `always`, comandos `skills add/audit/test/list/install/remove` e `bundle add`, bloqueio de scripts | `docs/skills-zeroclaw.md` |
| Bundle-plugin (`manifest.toml`, `capabilities=["skill"]`, plugin host) | `docs/skill-bundles-zeroclaw.md` |
| Execução Python em 3 camadas (audit × `allowed_commands` × sandbox), padrões inline bloqueados | `docs/python-skills-zeroclaw.md` |
| Catálogo de tools, perfis full/minimal/shell-only, `allowed_tools`/`excluded_tools`, `builtin_skills`/`read_skill` | `docs/tools-zeroclaw.md`, `docs/tool-set-zeroclaw.md` |
| Scoping MCP (`mcp_bundles`) e exceção `<server>__<tool>` sob `allowed_tools` não-vazio | `docs/mcp-zeroclaw.md` |
| Memória relacional (`[knowledge] enabled=true`, nós/relações, privacidade) | `docs/relationship-memory-zeroclaw.md`, `docs/relationship-memory-skill-template-zeroclaw.md` |
| Autorização de canal, `trusted_groups`, pairing (só se a skill tocar Telegram) | `docs/telegram-zeroclaw.md` |
| Opt-in `browser.automation_enabled` (só se a skill usar browser) | `docs/browser-automation-zeroclaw.md` |

Regras de autoridade:

- `skills/` é a fonte. `templates/` e `tools/` são tooling do repo, não skills.
- **Nunca edite `docs/`** (são snapshots; ao divergirem do binário-alvo,
  registre a divergência no relatório da tarefa em vez de "corrigir" a doc).
- Em conflito doc × binário instalado no host-alvo, **vale o comportamento do
  binário-alvo** (hooks de plugin, `SKILL.toml` etc. são version-dependent).
- Divergências legadas **não** se quebram nem se normalizam em massa:
  frontmatter extra (`license`, `category`, `permissions`), autores mistos
  (`jota`/`user`/`zeroclaw_user`/`zeroclaw-labs`), `version` com/sem aspas,
  `tags` inline ou em bloco, skills PT-BR e EN coexistindo, nomes de tool
  divergentes entre docs/skills (ex.: `web_search_tool` nos docs ×
  `web_search` em `skills/web-researcher/SKILL.md`). O idioma de cada skill
  segue o público dela; este arquivo e o template são PT-BR (D5).

## 2. Regra zero — inventário antes de criar

Antes de criar qualquer skill:

1. Liste `skills/` e leia as descriptions/tags existentes (grep por
   palavra-chave do domínio na description, nas tags e no corpo).
2. Se já existe skill dona do formato ou irmã do tema, **edite nela ou crie
   irmã referenciando** — nunca duplique o modelo de dados. Exemplo canônico:
   a família `financas/` — `controle-gastos` é dona de `financas/config.json`,
   `financas/gastos.csv` e das regras de cron; as irmãs
   (`controle-receitas`, `contas-a-vencer`, `diagnostico-gastos`,
   `consultor-financas`, `manutencao-controle`) dizem explicitamente
   "formatos na skill `controle-gastos`" e mapeiam o que **não** fazem para a
   irmã certa nas linhas "Não use para…". `manutencao-controle` é a única
   autorizada a reescrever `financas/` em lote.
3. Só crie skill nova se o inventário provar que nada existente cobre o
   gatilho — e registre no relatório por que as candidatas foram descartadas.

## 3. Árvore de decisão de formato (D2)

- **`SKILL.md` flat em `skills/<nome>/` — default.** Instruções + metadados
  simples. É o formato de todas as skills atuais e o único necessário para
  autoria local típica.
- **`SKILL.toml`** — só quando houver prompt/tool definition estruturada
  (`kind=shell|http|script`). Exige `[skill]` com `name`+`description`
  não-vazios; HTTP só `http/https` público, timeout 30s, corpo ≤ 1 MiB
  (`docs/skills-zeroclaw.md`).
- **`scripts/`/Python** — só exceção com os pré-requisitos do
  `docs/python-skills-zeroclaw.md`: `skills.allow_scripts` revisado (scripts
  `.sh/.ps1`/shebang são bloqueados por padrão; `.py` passa pela auditoria,
  mas a execução ainda depende de `allowed_commands` no risk profile e do
  runtime sandbox/docker), sem `python -c`/`-m` inline sob política restrita.
- **Bundle-plugin (`manifest.toml` com `capabilities=["skill"]`)** — só com
  plugin host confirmado no binário-alvo (ausente em ARM32/Android/builds
  source default), nomes com namespace `plugin:<bundle>/<skill>` e
  `name`+`description` obrigatórios na descoberta.

Publicação canônica (D2): fonte `SKILL.md` flat em `skills/<nome>/`;
publicação via **bundle nativo compartilhado** (§10).

## 4. Contrato de autoria — frontmatter

Campos suportados pelos docs: `name`, `description`, `author`, `version`,
`tags`, `always`, `slash_options`. O template (`templates/skill/SKILL.md`)
já nasce só com eles; não copie `license`/`category`/`permissions` de skills
existentes para skills novas (preserve quando **editar** uma que já os tem).

- `name` = nome do diretório, kebab minúsculo ASCII (`[a-z0-9-]`).
- `description` é **gatilho**, não resumo: o que é + "Usar sempre que…" /
  "Use when…" com exemplos literais entre aspas + o que não é. É a partir dela
  que a skill é selecionada (progressive disclosure: nome+description vão
  para o prompt; o corpo só carrega sob demanda via `read_skill`).
- Skill nova começa em `version: 0.1.0` (sem aspas), com `author` e `tags`.
- `always: true` só para política/segurança que precisa estar sempre visível
  ao modelo (docs), nunca para workflow de rotina.
- Sem frontmatter, o 1º parágrafo não-título vira description — não dependa
  disso: toda skill deste repo tem frontmatter explícito na linha 1.

## 5. Anatomia obrigatória do corpo

Espelhe a anatomia das skills locais (template em
`templates/skill/SKILL.md`, destilado de `controle-gastos`, `agenda-compartilhada` e
`habit-tracker`):

1. **Pitch** (1 parágrafo): o que você é. Se houver família, declare aqui a
   relação dono/irmã e o escopo de leitura/escrita (ex.: abertura de
   `diagnostico-gastos`: "Skill irmã da `controle-gastos`… **Somente
   leitura**").
2. **Idioma/formato**: linha explícita no início (ex.: "Sempre responda em
   português (Brasil), R$ 1.234,56, DD/MM/AAAA").
3. **"Quando usar"** com exemplos literais entre aspas + **"Não use para…"**
   com redirect nomeado para a skill certa.
4. **Ferramentas assumidas/proibidas desta skill** — não existe catálogo
   único no repo; cada skill declara o seu e **não** se "corrige" a divergência
   alheia. Exemplos: `agenda-compartilhada` prescreve `shell`+`file_write`+`cron_add`
   (módulo Python embutido na própria skill, sem `jq`);
   `habit-tracker` proíbe `shell` e `schedule` e proíbe passar
   `allowed_tools` no cron; `web-researcher` usa `web_search` (docs dizem
   `web_search_tool`). Inclua o **fallback** quando uma tool essencial não
   existir (padrão `controle-gastos`: sem cron, avisar em vez de fingir;
   `habit-tracker`: sem `scheduler.enabled`, dizer e continuar registrando).
5. **Fonte de verdade/dados**: arquivo(s) do workspace, modelo canônico exato
   ("não invente campos" — padrão `agenda-compartilhada`), ler antes, regravar completo,
   validar depois de gravar.
6. **Fluxos numerados** (uma operação por fluxo; nunca inventar número/dado).
7. **Formato de saída** (modelo copiável da resposta típica).
8. **Automação/cron** quando aplicável: **prompt pronto copiável** em bloco
   de código, nome de job estável (ex.: `habit-reminder/<id>`,
   `<skill>/lembrete`), `cron_list` antes de criar / `cron_update` para
   reutilizar, fuso vindo do config (`America/Sao_Paulo` nas skills locais) e
   regra de silêncio quando o job não deve responder (ex.: `NO_REPLY` exato
   do `habit-tracker` é específico dele — não generalize).
9. **Troubleshooting** e **"O que não fazer"** (guards repetidos no repo:
   nunca inventar número, nunca sobrescrever ledger ilegível, prévia +
   confirmação antes de bulk, zero segredo/PII).
10. **Estilo** (fechamento curto e direto, no idioma do público).

## 6. Workflow CRIAR

1. **Intake mínimo**: nome em kebab (= diretório), público/idioma da skill,
   gatilhos (exemplos literais) e não-usos com redirect, fonte de verdade +
   formato de dados, tools assumidas/proibidas + fallbacks, saídas,
   automações. Se faltar intake, pergunte — não invente domínio.
2. **Dedup** (§2): inventário + grep; conclua "nova", "irmã de X" ou "edição
   em X" antes de escrever qualquer linha.
3. Copie `templates/skill/SKILL.md` para `skills/<nome>/SKILL.md`.
4. Preencha substituindo **todos** os `<placeholders>` (procure por `<` ao
   terminar) e **apague todos os comentários-guia** `<!-- ... -->` — eles não
   podem ir para a skill publicada.
5. Defina família, se houver: dona do formato × irmãs, quem lê/escreve, e
   atualize as tabelas de irmãs/`Não use para…` das skills vizinhas (§8).
6. Valide (§9): `npm run validate -- --skill <nome>`.
7. `version` inicial `0.1.0`. Publique (§10) ou marque explicitamente
   **pendente de publicação** no relatório.

## 7. Workflow CORRIGIR

1. **Reproduza com exemplo literal**: pegue a frase real do usuário que
   falhou (gatilho errado, dado errado, tool errada) — sem exemplo literal,
   não há correção verificável.
2. Leia a skill **inteira** + as irmãs/dona do formato + o doc pertinente em
   `docs/` (§1). Correção em skill da família `financas/` sem ler a dona
   quebra o contrato de dados.
3. Faça a **menor correção** que resolve o exemplo. **Proibido reformatar ou
   "aproveitar para normalizar" partes não tocadas** (D6) — incluindo
   divergências legadas de §1.
4. Registre o exemplo de regressão no prompt de teste da tarefa (a frase
   literal que falhou vira o caso que precisa passar).
5. Bump `version` **patch** (§8) e valide (§9).

## 8. Workflow ATUALIZAR

- Mudança de contrato (campo de arquivo de dados, tool assumida, prompt de
  cron, formato de arquivo) **propaga para a dona do formato e para todas as
  irmãs que a consomem**: atualize tabelas de irmãs, `Não use para…` e
  cross-references nos dois sentidos (padrão: `controle-gastos:434-446` ×
  `contas-a-vencer:83-90`).
- Nunca duplique o modelo: a irmã referencia ("formatos na skill X"); quem
  muda o formato é a dona.
- `version`: **patch** = texto/regra sem mudar fluxo; **minor** = fluxo ou
  campo novo (compatível); **major** = quebra de formato de dados persistido.
- Se o formato persistido mudar, deixe **nota de migração na própria skill**
  (o que muda, como o dado antigo é tratado na próxima leitura/escrita —
  padrão `agenda-compartilhada`: "repair fields outside the set on next write").

## 9. Validação

Gate local (D3/D6/D7) — rode **um comando por vez**, sem `;`, `|`, `&`,
redireções ou `$(...)` (o shell deste host Windows/OneDrive é restrito;
comandos compostos são negados):

```
npm install
npm run build
npm run validate -- --skill <nome>
npm run validate
npm run validate -- --strict
npm run audit
```

- `npm run validate -- --skill <nome>` é **obrigatório** para skill tocada;
  depois rode a suite completa (`npm run validate`) para pegar quebra de
  irmã/contrato. Substitua `<nome>` pelo slug real (sem os `<>`).
- Severidade: **error** = só o que quebra carga/validação (sem `SKILL.md`,
  frontmatter ausente/não fechado/fora da linha 1, `name`/`description`
  vazios, `name` ≠ diretório ou fora de `[a-z0-9-]`, segredo aparente, link
  relativo quebrado); resto é **warning** (campo legado fora da lista dos
  docs, `author`/`version`/`tags` ausentes, `version` não-semver,
  description sem gatilho, `always:true` sem tag de política/segurança,
  "Quando usar" ausente em skill PT-BR, irmã inexistente, `SKILL.toml`/
  `scripts/`). `--strict` promove warnings a erro (exit 1) — use para provar
  que warning é promovível ou para gate duro de skill nova; na baseline das
  10 skills atuais, warnings legados são **relatório**, não mass-fix (D6).
- **Audit oficial integrado ao validador** (D7): com `zeroclaw` no `PATH`,
  `npm run validate` roda `zeroclaw skills audit <dir>` **por skill, no mesmo
  comando** — o resultado aparece na linha da skill (`audit=passed|failed`);
  falha vira **warning da skill** (conta no total e reprova com `--strict`).
  Modos: padrão = oportunístico (roda se houver binário, só avisa se não
  houver); `npm run audit` (= `validate -- --audit`) **exige** o binário e
  sai com erro se ele faltar — use como gate duro quando o host tiver o
  binário; `--no-audit` pula a checagem explicitamente. Rodar
  `zeroclaw skills audit ./skills/<nome>` na mão continua válido para
  one-off; `skills test` segue oportunístico. Ausência do binário **nunca**
  autoriza afirmar "instalada/carregando em runtime" — escreva
  "publicação/runtime não testados".
- Nunca conclua "pronto" com error aberto. Warnings abertos precisam estar
  listados no relatório com a decisão (legado preservado × corrigido).

## 10. Publicação em runtime (só no host-alvo, com binário presente)

Ordem canônica via **bundle nativo compartilhado** (D2):

```
zeroclaw skills bundle add <alias>
zeroclaw skills install ./skills/<nome> --bundle <alias>
zeroclaw skills list --agent <alias>
```

1. Crie o bundle se não existir: `zeroclaw skills bundle add <alias>`.
2. Instale a partir da fonte local: `zeroclaw skills install ./skills/<nome> --bundle <alias>`.
3. Garanta `agents.<alias>.skill_bundles` na config do agente (sem isso o
   bundle não é carregado).
4. Reinicie a sessão e prove com `zeroclaw skills list --agent <alias>` —
   **audit verde não prova carregamento**; quem prova é `list --agent` +
   sessão real com smoke test usando dado placeholder.
5. **Nunca** trate o diretório global (`<install>/data/skills/`) como
   "publicado": nenhum agente o carrega automaticamente. Workspace do agente
   (`<install>/agents/<alias>/workspace/skills/<name>/`) e bundle-plugin
   (§3) são vias alternativas, não o default deste repo.

## 11. Segurança e privacidade

- Zero segredo/PII em skill, exemplos, prompts de cron, arquivos de dados de
  exemplo ou memória/grafo de conhecimento (`docs/relationship-memory-*.md`:
  captura explícita, nada de segredo/PII no grafo; `[knowledge]
  enabled=true` é pré-requisito). Exemplos sempre com placeholder neutro.
- Scripts só sob revisão (§3): `allow_scripts` desligado por padrão não é
  obstáculo a contornar sem registrar a exceção.
- Respeite `allowed_tools`/`excluded_tools` e as políticas de rede dos docs
  (`docs/tools-zeroclaw.md`, `docs/tool-set-zeroclaw.md`,
  `docs/mcp-zeroclaw.md`); tool divergente entre docs e skill existente não
  é bug a "corrigir" em massa (§1/§5).
- O validador reprova padrão de segredo aparente (chave privada, atribuição
  `senha/token/api_key = …`, `sk-…`, `ghp_…`, AKIA…, Bearer, connection
  string com credencial, JWT) com linha — corrigiu, substitua por placeholder.

## 12. Definition of done

### Criar (§6)

- [ ] Inventário feito; decisão registrada (nova / irmã de X / edição em X)
- [ ] Nome kebab = diretório; frontmatter só com campos dos docs; `version: 0.1.0`
- [ ] Description com gatilho + exemplos literais; "Quando usar" + "Não use para…"
- [ ] Fonte de verdade, fluxos, saída, automação e fallback declarados; tools assumidas/proibidas declaradas
- [ ] Todos os `<placeholders>` substituídos; comentários-guia apagados
- [ ] Irmãs/dona atualizadas nos dois sentidos, se houver família
- [ ] `npm run validate -- --skill <nome>` e `npm run validate` sem errors
- [ ] Audit oficial (§9): `audit=passed` na skill tocada (com binário presente) ou indisponibilidade registrada explicitamente
- [ ] Publicação (§10) feita **ou** marcada pendente/não testada explicitamente

### Corrigir (§7)

- [ ] Exemplo literal que falhava reproduzido antes da correção
- [ ] Skill inteira + irmãs/dona + doc pertinente lidos
- [ ] Menor correção aplicada; nenhuma parte não tocada reformatada
- [ ] Exemplo de regressão registrado e passando
- [ ] Bump patch; validação (§9) sem errors e sem falha de audit aberta

### Atualizar (§8)

- [ ] Contrato propagado para dona + irmãs consumidoras (tabelas/cross-refs)
- [ ] Bump coerente (patch/minor/major); nota de migração se formato persistido mudou
- [ ] Validação da skill tocada **e** da suite completa sem errors e sem falha de audit aberta
