# jota-skills

Coleção de skills ZeroClaw de autoria local (`SKILL.md` flat), com validador
TypeScript, template de criação e manual operacional em `AGENTS.md`.

- **Fonte das skills:** `skills/<nome>/SKILL.md`
- **Snapshots upstream (somente leitura):** `docs/` — nunca editar
- **Manual para agentes:** [`AGENTS.md`](./AGENTS.md) — workflows de criar,
  corrigir e atualizar skills, contrato de autoria e definição de pronto
- **Template para skill nova:** [`templates/skill/SKILL.md`](./templates/skill/SKILL.md)
- **Validador local:** [`tools/validate-skills.ts`](./tools/validate-skills.ts)

## Estrutura

```
docs/                      snapshots upstream ZeroClaw (somente leitura)
skills/                    uma pasta por skill, cada uma com SKILL.md
templates/skill/SKILL.md   molde para skill nova (fora de skills/)
tools/validate-skills.ts   validador local (sem dependências em runtime)
AGENTS.md                  manual operacional (criar/corrigir/atualizar)
package.json, tsconfig.json
```

## Skills

| Skill | O que faz |
|---|---|
| `agenda-compartilhada` | Agenda compartilhada da equipe em JSON (módulo Python embutido): compromissos, conflitos de horário e lembretes via cron |
| `controle-gastos` | Controle de gastos pessoais em linguagem natural — **dona da família `financas/`** (`financas/config.json`, `financas/gastos.csv`, regras de cron) |
| `controle-receitas` | Receitas, estornos/reembolsos e sobra do mês (irmã de `controle-gastos`) |
| `contas-a-vencer` | Agenda de contas a vencer, gastos fixos e parcelamentos (irmã) |
| `diagnostico-gastos` | Panorama do orçamento, drill-down de categoria e projeção — somente leitura (irmã) |
| `consultor-financas` | Fechamento mensal/anual, padrões de gasto e consultoria — somente leitura (irmã) |
| `manutencao-controle` | Categorias, palavras-chave e histórico em lote do controle — única irmã autorizada a reescrever `financas/` em massa, com prévia + confirmação |
| `habit-tracker` | Rastreador de hábitos por chat: check-ins, streaks, lembretes e relatórios (ledger `habits/state.json`) |
| `telegram-assistant` | Overlay de resposta no canal Telegram já roteado/autorizado: mídia endereçada e grupos; inline só com handler real do deployment (EN) |
| `web-researcher` | Pesquisa web profunda com citação de fontes — nunca cita URL não lida (EN) |

Cada skill segue o idioma do seu público (PT-BR ou EN) e declara as próprias
tools assumidas/proibidas com fallback — não existe catálogo único no repo.

## Como validar

Requer Node.js. Rode **um comando por vez**:

```powershell
npm install
npm run build
npm run validate -- --skill <nome>
npm run validate
npm run validate -- --strict
npm run audit
```

- `npm run validate -- --skill <nome>` é obrigatório para cada skill tocada;
  depois rode a suite completa para pegar quebra de irmã/contrato.
- Severidade: **error** só no que quebra carga/validação (sem `SKILL.md`,
  frontmatter inválido, `name` ≠ diretório, segredo aparente, link quebrado);
  o resto é **warning** (legados preservados — ver `AGENTS.md` §9). `--strict`
  promove warnings a erro.
- Com o binário `zeroclaw` no `PATH`, o validador roda
  `zeroclaw skills audit <dir>` por skill no mesmo comando (`audit=passed|failed`;
  falha vira warning). `npm run audit` **exige** o binário. Binário:
  [releases oficiais](https://github.com/zeroclaw-labs/zeroclaw/releases)
  (Windows: extrair `zeroclaw.exe` para `~\.zeroclaw\bin` e pôr no `PATH`).

## Criar, corrigir e atualizar skills

Fluxo completo em [`AGENTS.md`](./AGENTS.md). Resumo:

1. **Regra zero:** inventarie `skills/` antes de criar — se já há dona/irmã
   do tema, edite nela ou crie irmã referenciando (nunca duplique o modelo
   de dados; a família `financas/` é o exemplo canônico).
2. **Criar:** copie `templates/skill/SKILL.md` para `skills/<nome>/SKILL.md`,
   substitua todos os `<placeholders>`, apague os comentários-guia e valide.
3. **Corrigir:** reproduza com a frase literal que falhou, faça a menor
   correção (sem reformatar o resto) e bump patch em `version`.
4. **Atualizar contrato:** propague a mudança para a dona do formato e para
   as irmãs que a consomem; bump patch/minor/major conforme o impacto.

## Publicação em runtime

Fonte neste repo; publicação no host-alvo via **bundle nativo compartilhado**
(detalhes no `AGENTS.md` §10):

```powershell
zeroclaw skills bundle add <alias>
zeroclaw skills install ./skills/<nome> --bundle <alias>
zeroclaw skills list --agent <alias>
```

Audit verde não prova carregamento — quem prova é `list --agent` + sessão
real. O diretório global (`<install>/data/skills/`) nunca é carregado
automaticamente por nenhum agente.

## Notas

- `docs/` são snapshots: divergências com o binário-alvo se registram no
  relatório, não se "corrigem" na doc.
- Zero segredo/PII em skills, exemplos ou prompts de cron. `.kilo/` (config
  local do Kilo, pode conter credenciais) está no `.gitignore` — nunca
  commitar.
- Divergências legadas (frontmatter extra, autores mistos, skills PT-BR e EN)
  são preservadas — não normalizar em massa.
