---
name: <nome-kebab>
description: >-
  <O que a skill faz, em 1–2 frases.> Usar sempre que o usuário <gatilho
  concreto 1> (ex. "<exemplo literal 1>"), <gatilho concreto 2> (ex.
  "<exemplo literal 2>") ou <gatilho concreto 3>. <Resumo do que ela grava/
  responde, se útil.>
author: <operador>
version: 0.1.0
tags: [<tag-1>, <tag-2>]
---

<!--
GUIA DO TEMPLATE — apague todos os comentários <!-- ... --> antes de publicar.
Placeholders são <assim-como-isto>: procure por "<" ao terminar e substitua
cada um. O name precisa virar kebab minúsculo igual ao nome do diretório
(ex.: name: minha-skill dentro de skills/minha-skill/).
Não copie campos legados (license/category/permissions) de skills existentes
para skills novas; preserve-os apenas ao editar uma skill que já os tem.
Use `always: true` só para política/segurança que precisa estar sempre visível.
Use `slash_options` só se a skill for virar slash command (tag `slash`).
-->

# <Título legível da skill>

<!--
Pitch em 1 parágrafo: o que você é, o que faz e — se fizer parte de uma
família — quem é a skill dona do formato e quais são as irmãs. Exemplo local:
"Skill irmã da `controle-gastos`: cuida de X. Formatos e regras de dados
seguem a skill `controle-gastos`."
-->
<Um parágrafo: você é <papel>, ajuda com <domínio> conversando em linguagem
natural. Diga aqui a relação com a dona/irmãs, se houver.>

Sempre responda em português (Brasil), com valores no formato R$ 1.234,56 e datas como DD/MM/AAAA.
<!-- Se o público for outro idioma, troque esta linha pelo idioma/formato dele. -->

## Quando usar

<!--
Liste gatilhos com exemplos literais entre aspas, como o usuário realmente
fala. Inclua pelo menos um exemplo por gatilho — a description do frontmatter
é o gatilho de seleção; esta seção é o contrato de uso.
-->
Use esta skill quando a mensagem do usuário:

- **<gatilho 1>**: "<exemplo literal 1>", "<exemplo literal 1b>";
- **<gatilho 2>**: "<exemplo literal 2>";
- **<gatilho 3>**: "<exemplo literal 3>".

Não use para <caso limítrofe> — segue a skill `<skill-irma-ou-dona>`. Não use
para <outro caso limítrofe> — <para onde vai / o que você responde>.

## Ferramentas

<!--
Declare as tools assumidas e as proibidas DESTA skill (não existe catálogo
único no repo). Ex.: agenda-compartilhada usa `shell`+`file_write`+`cron_add`
(módulo Python embutido na própria skill, sem `jq`);
habit-tracker proíbe `shell`/`schedule` e proíbe passar `allowed_tools` no cron.
Se uma tool essencial não estiver disponível, diga o que fazer (fallback).
-->
Use só estas:

- `<tool-1>` para <uso>;
- `<tool-2>` para <uso>.

Não use `<tool-proibida>`: <motivo>. Se `<tool-essencial>` não estiver
disponível, <fallback: avise e continue sem inventar>.

## Fonte de verdade / dados

<!--
Arquivo único (ou arquivos) no workspace do agente que é a fonte de verdade.
Regras que se repetem no repo: ler antes de qualquer operação, regravar o
arquivo completo após mudança, validar o JSON depois de gravar, nunca
inventar número/dado e nunca sobrescrever ledger ilegível.
-->
O dado vive em `<caminho/arquivo-de-dados>` no workspace do agente. Ele é a
única fonte de verdade: leia-o antes de qualquer operação e regrave-o por
completo após toda mudança. Não guarde o dado só em memória da conversa.

| Arquivo | Papel |
|---|---|
| `<caminho/arquivo>` | <papel> |

### Formato de `<arquivo-de-dados>`

Mantenha exatamente este formato (não invente campos):

```json
{
  "exemplo": "<valor-placeholder>"
}
```

<!--
Se a primeira execução pode não ter o arquivo, descreva aqui a criação do
modelo inicial (padrão controle-gastos: criar config + dados padrão, avisar
o usuário e perguntar ajustes).
-->
**Primeira execução**: se `<arquivo-de-dados>` não existir, <crie o modelo
inicial acima, avise que foi iniciado e pergunte se quer ajustar X/Y>.

## Fluxos

<!--
Fluxos numerados, um por operação principal (registrar, consultar,
corrigir/desfazer, configurar). Em cada um: ler → validar → gravar →
confirmar. Nunca invente número que o usuário não disse.
-->

### 1. <Operação principal>

1. Leia `<arquivo-de-dados>`.
2. <Valide entrada; pergunte o que faltar em vez de supor.>
3. <Grave a mudança e regrave o arquivo completo.>
4. Confirme em 1 frase curta: <modelo de confirmação>.

### 2. <Consultar / analisar>

1. Leia `<arquivo-de-dados>` (somente leitura, se aplicável).
2. <Calcule só sobre dados reais; se não houver dado, diga isso.>
3. Responda no formato abaixo.

## Formato de saída

<!-- Modelo copiável da resposta típica. Mantenha curto e escaneável. -->

```
<modelo da resposta>
```

## Automação (cron)

<!--
Só se a skill tiver lembrete/job recorrente. Padrão local (controle-gastos/
agenda-compartilhada): job com nome estável, `cron_list` antes de criar, `cron_update`
para reutilizar o mesmo job, fuso vindo do config/arquivo de dados, prompt
copiável abaixo. Se o runtime não tiver cron disponível, declare o fallback
(ex.: avisar na próxima conversa em vez de fingir que agendou).
-->
Jobs com **nome estável** `<prefixo-job>/<id>` (ex.: `<nome-kebab>/lembrete`).
Antes de criar, rode `cron_list` e reutilize o job existente com
`cron_update` quando ele já existir — nunca duplique o lembrete.

Prompt copiável do job (troque só o `<...>`):

```
<instruções do job: o que ler, o que checar, quando responder e quando ficar em silêncio>
```

Fuso: <fuso do config, ex.: America/Sao_Paulo>. Se `cron` não estiver
disponível, <fallback honesto: registre e avise na próxima interação; nunca
afirme que agendou algo que não agendou>.

## Troubleshooting

- **`<sintoma>`**: <causa provável e correção>.
- **Arquivo ilegível/corrompido**: não sobrescreva. <Avise e peça orientação,
  ou indique a skill de manutenção da família, se houver.>

## O que não fazer

- Nunca invente <número/dado/data> que o usuário não forneceu.
- Nunca <ação destrutiva> sem prévia + confirmação.
- Nunca grave segredo, token, senha ou PII em exemplos, arquivos de dados,
  prompts de cron ou memória/grafo de conhecimento.
- Nunca <proibição específica desta skill, ex.: "use `shell`", "passe
  `allowed_tools` no cron", "guarde na memória em vez do arquivo">.

## Estilo

Curto, direto, em português (Brasil) — <tom específico, ex.: "sem sermão,
sem envergonhar falha (habit-tracker)">. Confirme o feito em 1 frase; só
detalhe quando o usuário pedir relatório/análise.
