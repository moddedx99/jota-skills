# Relatório de revisão — skill `controle-receitas`

**Data:** 2026-12-15
**Objeto:** `skills/controle-receitas/SKILL.md` (104 linhas, version `0.1.0`)
**Método:** leitura integral da skill; leitura da dona `controle-gastos` (formato
de `gastos.csv`/`config.json`, fail-closed, triagem, idempotência, orçamento) e
das irmãs leitoras/operadoras (`diagnostico-gastos`, `consultor-financas`,
`contas-a-vencer`, `manutencao-controle`); leitura de
`templates/skill/SKILL.md`; greps de ausência (`fuso`, tools, `cron_*`,
corrupt/backup, idempotência, corrigir/apagar, PII/segredo) e de contrato
(`meta_economia_mensal`, `receitas.csv`); execução do validador local comando a
comando (abaixo).
**Não alterado:** nenhum arquivo da skill foi modificado (baseline conferido com
`git status --porcelain -- skills/controle-receitas` vazio antes da revisão).
**Limites desta revisão:** não foram executados conversa com agente em runtime,
instalação via bundle (`skills list --agent`), nem entrega em canal. Achados
comportamentais são **[EST]** — deduções estáticas das regras escritas sobre
casos literais (entradas entre aspas são frases do usuário, não execuções);
**[VAL]** indica saída do validador/audit executada. Onde a regra escrita admite
duas leituras, o achado as nomeia como ramos — nenhuma foi afirmada como
observada em runtime.

## Resultado da validação executada

```
npm run validate -- --skill controle-receitas
[controle-receitas] errors=0 warnings=2 audit=passed
  WARN  campo fora da lista suportada dos docs: 'license' (legado conhecido — preservar ao editar skill existente; não copiar para skill nova)
  WARN  campo fora da lista suportada dos docs: 'category' (legado conhecido — preservar ao editar skill existente; não copiar para skill nova)
Resumo: 1 skill(s) varrida(s), 0 erro(s), 2 warning(s).
zeroclaw skills audit (zeroclaw): 1 passed, 0 failed.
RESULTADO: OK

npm run validate
[controle-receitas] errors=0 warnings=2 audit=passed  (idem license/category)
Resumo: 10 skill(s) varrida(s), 0 erro(s), 20 warning(s).
zeroclaw skills audit (zeroclaw): 10 passed, 0 failed.
RESULTADO: OK
```

O `zeroclaw skills audit` passou, mas é gate estrutural (frontmatter/carga),
não prova de lógica de gravação, cálculo ou runtime. Os 2 warnings são legado
a preservar em skill existente (CR-16). Com `--strict`, reprovariam.

## Veredito

**Não aprovar para uso autônomo (skill carregada sozinha) nem para
estornos/reembolsos reais sem corrigir P0/P1.** O caminho feliz funciona por
leitura caridosa — "recebi o salário de 5.000" com `financas/` são, config
íntegro e modelo benevolente — mas a skill é uma irmã de 104 linhas que não
incorpora nem referencia operacionalmente as proteções que a dona
`controle-gastos` já tem (escrita fail-closed, escape de CSV, triagem passo 0,
gramática de valor/data/fuso, idempotência, template de categoria sem limite):
quem carrega só esta skill (modo compacto: nome+description no prompt, corpo
sob demanda) registra receita/estorno sem rede de segurança, sem correção de
erro e com formato de saída contraditório nos próprios exemplos. Pior: dois
contratos que ela "possui" estão órfãos — o modelo de `config.json` da dona não
contém `meta_economia_mensal` (grep: zero ocorrências em `controle-gastos`) e
`manutencao-controle` nunca menciona `receitas.csv`, logo não há caminho
autorizado para corrigir uma receita errada.

Resumo: P0 = 4 · P1 = 8 · P2 = 2 · P3 = 2.

---

## P0 — bloqueantes (segurança / perda de dado / dado inventado)

### CR-01 — Escrita sem fail-closed; criação de `config.json`/`receitas.csv` indefinida pode destruir o resto do estado [EST]

- **Onde:** `controle-receitas:27` (teste só pela existência de `financas/`),
  `:41-43` (tabela de arquivos), `:61` ("confirme sempre que a linha foi
  gravada"), `:66` (criar com cabeçalho "na primeira vez"), `:83` (gravar meta
  "como número"), `:104` ("nunca diga que registrou sem ter gravado"). A dona
  tem a regra completa em `controle-gastos:44` (parsear antes, quarentena
  `.corrupt-<data>`, backup, temp+rename, reler/revalidar), `:55`
  (cabeçalho+`\n` final antes de anexar) e `:122` — esta skill não a repete nem
  a referencia.
- **Problemas:**
  1. **Config truncado não tem ramo.** A linha 27 só distingue "diretório
     existe/não existe". Se `financas/config.json` está truncado (queda de
     energia num `file_write` anterior) e o usuário diz "quero guardar 500 por
     mês", a tabela (43) diz que o campo é "criado ao definir a meta" — três
     leituras compatíveis: (a) campo novo num config existente íntegro
     (correta, mas exige read-modify-write preservando as demais chaves, nunca
     mandado); (b) arquivo novo mínimo `{meta_economia_mensal: 500}` gravado
     por cima — apaga categorias, orçamentos, palavras-chave, `contas`,
     `recorrentes`, `parcelas`, fuso e símbolo da família inteira; (c)
     regerar o modelo da dona — perde tudo o que o usuário personalizou. A
     regra escrita não escolhe; o estrago de (b)/(c) é silencioso e só aparece
     quando a dona tenta orçar o próximo gasto.
  2. **Campo ausente × `null`.** A linha 83 define a meta como "`null` até o
     usuário definir", mas o modelo de `config.json` da dona
     (`controle-gastos:63-97`, lido integralmente) **não contém o campo** —
     um config criado pela dona tem a chave *ausente*, não `null`. Nenhuma
     regra declara `ausente = null` (o padrão de migração com defaults que a
     própria dona usa para `recorrentes`/`parcelas` em `:106`). Leitores
     (`consultor-financas:29` lê o campo) e esta skill divergem sobre o que
     "sem meta" significa no arquivo real.
  3. **`receitas.csv` vazio/corrompido não tem ramo.** "Crie o arquivo com o
     cabeçalho na primeira vez" (66) testa existência, não validade: arquivo
     zero-bytes criado por uma tool anterior + append da 1ª receita ⇒ a 1ª
     linha de dado vira "cabeçalho" para qualquer leitor e some dos totais.
     Arquivo com cabeçalho errado ou linha com `;` a mais (ver CR-02) é
     anexado sem quarentena — a dona exige exatamente N colunas por linha
     (`controle-gastos:55`), esta skill lê/escreve sem validar nenhuma.
  4. **"Confirmar que foi gravada" sem mecanismo.** As linhas 61/104 pedem
     confirmação, mas não mandam reler, recontar linhas nem revalidar soma —
     a intenção existe, a operação não (é o mesmo defeito que a revisão da
     dona chamou de CG-04 e que lá foi corrigido; aqui não chegou).
- **Correção:** incorporar por referência explícita (e repetir o mínimo
  operacional, pois esta skill pode carregar sozinha): antes de qualquer
  escrita, parsear `config.json` (JSON válido) e os dois CSVs (cabeçalho +
  nº exato de colunas); ilegível ⇒ parar sem tocar nos bytes, preservar cópia
  `.corrupt-<AAAAMMDD-HHMMSS>` e reportar; escrita via temp+rename com backup
  quando disponível; reler e revalidar antes de confirmar. Meta: ler o config
  inteiro, alterar só `meta_economia_mensal`, regravar completo — nunca criar
  arquivo mínimo; declarar migração `campo ausente = null` e adicionar o campo
  ao modelo da dona (ou ponteiro "meta/receitas vivem na `controle-receitas`",
  ver CR-15). `receitas.csv`: arquivo ausente **ou vazio** ⇒ criar com
  cabeçalho antes da 1ª linha. Teste: config truncado + "quero guardar 500" ⇒
  zero bytes tocados no original e cópia `.corrupt-*` preservada.

### CR-02 — Invariantes do CSV não sustentadas: escape só parcial, `valor` sem "2 casas", hora do estorno sem fonte [EST]

- **Onde:** formato de `receitas.csv` (`:45-53`), exemplo de estorno (`:57-59`),
  "data e forma de pagamento conforme informado" (`:74`). A dona exige escape
  de `[;\r\n]` em **todos** os campos textuais (`controle-gastos:56`),
  `valor` sempre com 2 casas sem separador de milhar (`:58`), cabeçalho e
  `\n` final antes de anexar (`:55`, 7 colunas exatas).
- **Problemas:**
  1. **Escape só na `descricao`, e só `;`.** A linha 45 manda "descrição sem
     `;`" e nada diz sobre `fonte` (também textual, linha 52): "vendi o
     monitor; teclado por 200" / fonte "Freela; cliente X" grava 5 colunas num
     arquivo de 4 — todo leitor seguinte (sobra `:82`, fluxo `:89`) desalinha
     em silêncio. `\n`/`\r` (transcrição de áudio, texto colado) quebram a
     linha inteira e não são mencionados. No estorno, `categoria`/`descricao`/
     `pagamento`/`conta` vão para o CSV de 7 colunas da dona com o mesmo
     problema e sem a regra de substituição.
  2. **`valor` do arquivo sem invariante suficiente.** "Positivo com ponto
     decimal" (52) admite `5000`, `5000.0`, `5000.000` e até `5.000,00`
     (ponto de milhar + vírgula decimal PT-BR) — leitura humana resolve, soma
     mecânica sobre o arquivo não. Falta o "sempre 2 casas, sem separador de
     milhar, sem `R$`" da dona (`controle-gastos:58`).
  3. **Hora do estorno sem regra.** `gastos.csv` exige `data;hora` (55); o
     exemplo (58) mostra `09:05`, mas o fluxo (74) só fala de data/pagamento
     "conforme informado". "Recebi o estorno ontem da pizza de 62" recebido
     hoje às 09:00 admite: hora do original, `00:00` de ontem (regra da dona
     para retroativo sem hora, `controle-gastos:57`), hora do registro com
     data de ontem — três ordenações cronológicas diferentes, e relatórios
     "por dia" das irmãs leem essa hora.
  4. **Sem `\n` final antes de anexar e sem quarentena de linha quebrada** —
     idêntico ao item já corrigido na dona; aqui a linha nova pode colar na
     última (4→8 colunas) sem ninguém reler.
- **Correção:** declarar as invariantes dos dois arquivos nesta skill (ou por
  referência operacional à dona): escape de `[;\r\n]`→espaço/vírgula em
  `fonte`, `descricao` (receitas) e nos 4 campos textuais (estorno);
  `valor` com ponto decimal e exatamente 2 casas, sem milhar; garantir
  cabeçalho e `\n` final antes de anexar; reler validando 4/7 colunas (CR-01);
  hora do estorno: informada → ela; senão a do original quando houver; senão
  registro, com retroativo sem hora ⇒ `00:00` (alinhar a `controle-gastos:57`).
  Teste: receita com `;` e quebra de linha na descrição ⇒ arquivo relê com
  4 colunas e valor íntegro.

### CR-03 — Sem triagem nem gramática de valor/data: futuro, negação, valor ausente/zero/ambíguo e fuso gravam dado errado ou inventado [EST]

- **Onde:** gatilhos (`:19-23`), "Registrar receita" (`:65`), formato de data
  (`:15,52`). Não há menção a `fuso` em toda a skill (leitura integral; grep
  confirma zero ocorrências), embora `config.json` tenha o campo
  (`controle-gastos:69`) e a dona compute "hoje/ontem" nele (`:57,119`).
  A triagem passo 0 (receita gravada só após existir), a gramática PT-BR e os
  ramos de valor ausente/zero/negativo existem na dona
  (`controle-gastos:111-120`) — e só nela.
- **Casos literais → ramos compatíveis com a regra escrita:**
  1. **Futuro/hipótese/negação:** "amanhã recebo o salário de 5.000",
     "quanto eu receberia se fizesse um freela de 350?", "não recebi o freela
     de 350 ainda" — o passo 1 (65) manda "extraia valor, data (padrão: hoje)
     e fonte": nada distingue tempo/polaridade, então gravar hoje (ou com
     data futura) é leitura conforme. Sobra/meta do mês passam a contar
     dinheiro que não chegou.
  2. **Valor ausente no próprio exemplo da skill:** "recebi o salário" é o
     1º gatilho literal (`:19`) e não traz valor; o fluxo não tem ramo
     "pergunte antes de gravar" — completar com o salário do mês anterior
     (memória) é leitura tentadora e proibida em espírito (`:104` só proíbe
     dizer que registrou sem gravar, não inventar o número).
  3. **Zero/negativo/ambíguo:** "recebi 0 de troco", "recebi -200" (estorno
     digitado como receita), "recebi 1,200 de freela" (1,20 ou 1.200?),
     "recebi 1.200" (milhar PT-BR), "cinco mil e duzentos" por extenso
     (`:65` aceita "cinco mil" sem gramática nem confirmação) — a dona
     declara cada caso (`controle-gastos:117-118`: ambíguo⇒perguntar,
     zero/negativo⇒não gravar, áudio ≥ R$ 500 ou homófono⇒confirmar); aqui
     `valor` "positivo" (`:52`) é adjetivo do formato, não validação com ramo.
  4. **Sem fuso:** usuário em `America/Manaus` às 23:30 avisando "recebi o
     salário" — "hoje" no host (outro fuso) já é o dia seguinte; a receita
     cai no mês/dia errado e a sobra do mês muda sem ninguém ver. Datas
     relativas ("ontem", "dia 5", "semana passada") não têm regra alguma,
     ao contrário da dona (`controle-gastos:119`).
- **Correção:** passo 0 de triagem nesta skill (vale carregada sozinha):
  futuro/hipotético/negado ⇒ não registrar (perguntar se quer lembrete);
  gramática mínima de valor herdada da dona (vírgula=decimal, ponto+3
  dígitos=milhar, `1,200` ambíguo⇒perguntar, por extenso inequívoco conta,
  áudio com valor alto/homófono⇒confirmar); valor obrigatório > 0 para
  receita (negativo só via estorno, CR-06), ausente⇒pergunta única antes de
  gravar; todas as datas relativas computadas no `fuso` de `config.json`
  (padrão `America/Sao_Paulo`), retroativo sem hora no estorno ⇒ `00:00`.
  Teste: "amanhã recebo 5.000" ⇒ nada gravado; "recebi o salário" ⇒ pergunta
  do valor antes de gravar.

### CR-04 — Sem idempotência: retry duplica receita e estorno; estorno pode exceder o original [EST]

- **Onde:** "Registrar receita" (`:63-67`) e "Registrar estorno" (`:69-76`)
  não têm nenhuma checagem de duplicata. A dona tem a regra para gastos
  (mesma sessão/minuto/valor/descrição normalizada ⇒ confirmar,
  `controle-gastos:122`) e marcadores para jobs/recorrentes — nada disso é
  referenciado aqui.
- **Reproduções:**
  1. Entrega duplicada da mensagem (retry de canal) ou reenvio de
     "recebi o salário 5.000" ⇒ duas linhas idênticas em `receitas.csv`,
     sobra do mês dobrada até alguém notar no fluxo. Salário mensal
     legítimo se distingue pela data; retry no mesmo dia, não — e a skill
     não define a chave.
  2. "Recebi estorno da Renner de 120" dito duas vezes ⇒ dois estornos de
     −120 contra um gasto original de 120 (ou de 330): a categoria fecha
     negativa e a linha 78 manda apresentá-la como "fonte de dinheiro" —
     o defeito (duplicidade) é mascarado pela formatação do sintoma.
  3. **Estorno parcial/maior sem validação:** estorno de 200 sobre original
     de 90 (ou cumulativo 90+90+90 sobre 120) não tem ramo — nem "confirme
     que foi parcial", nem teto no valor do original, nem soma dos estornos
     já lançados contra ele. A regra de sinais (`:31`) só diz que estorno é
     negativo.
- **Correção:** idempotência mínima declarada: receita já gravada nesta
  sessão com mesma data+valor+fonte+descrição normalizadas ⇒ confirmar
  antes de gravar de novo (dois freelas iguais legítimos gravam só após
  confirmação); estorno: somar os negativos já ligados ao mesmo original
  (mesma chave de matching do CR-05) e recusar/perguntar quando o novo
  exceder o restante — parcial explícito é permitido, excedente nunca sem
  confirmação registrada. Teste: repetir a frase do salário na mesma
  sessão ⇒ pergunta, não segunda linha.

---

## P1 — corretude e segurança relevantes

### CR-05 — Estorno: matching do original subespecificado; herança de campos, mês e orçamento indefinidos [EST]

- **Onde:** "Registrar estorno" (`:69-78`), exemplo de linha (`:58`),
  categoria negativa (`:78`). A dona define matching determinístico
  (casefold+NFD sem diacríticos, fronteira de palavra, precedência),
  `categoria` exatamente igual à de `config.json`,
  `pagamento` vazio quando não informado, `conta` e base de soma do
  orçamento (`controle-gastos:59-61,145-148,187`) — nada disso é trazido.
- **Problemas:**
  1. **Matching sem normalização nem desempate.** "Procure o gasto original
     pela descrição/comerciante" (73) não define comparação (caixa/acentos?
     "renner" casa em "Renner Loja 12"? substring ou token?), nem usa o
     **valor** como evidência, nem ordena candidatos (mais recente? maior?).
     Com dois gastos "Renner" (90 no dia 3, 240 no dia 10) e estorno de
     120, qualquer um — ou nenhum — pode ser "o original" conforme o modelo.
  2. **"Ambíguo ⇒ pergunte a categoria" resolve o campo errado.** A pergunta
     (75) coleta a categoria, mas a ambiguidade era sobre *qual linha* é o
     original (data, pagamento, conta). Aceitar a categoria sem validar que
     ela **existe** em `config.json` (grafia exata, `controle-gastos:59`)
     grava linha apontando para categoria inexistente — exatamente o que
     `manutencao-controle:32` proíbe à família — e o orçamento seguinte
     (`:76,78`) não a encontra.
  3. **Herança de `pagamento`/`conta` não legislada.** O fluxo manda repetir
     só categoria e montar "Estorno <original>" (74); pagamento "conforme
     informado" (74) e o exemplo grava `conta` vazia (`:58`). Se o original
     foi `credito;pessoal` e o estorno sai `;;` (vazio), com múltiplas
     contas a soma do orçamento filtra pela conta da linha nova
     (`controle-gastos:145`) e `conta` vazia = 1ª conta (`:61,145`): o
     estorno da conta errada "melhora" o orçamento de outra conta.
  4. **Mês de atribuição não declarado.** Estorno recebido em dezembro de
     gasto de novembro: entra no líquido de dezembro (data do estorno) ou
     reescreve novembro (data do original)? A skill não escolhe, e as duas
     leituras mudam sobra dos dois meses (CR-06/CR-09). A confirmação-modelo
     (`:76`) também não rotula o mês quando o estorno é retroativo — o
     usuário confere o % sem saber de que mês.
  5. **Orçamento: `null` e total negativo quebram o template.** A linha 76
     termina sempre em "(X% do orçamento)", mas 4 das 11 categorias default
     têm `orcamento: null` (`controle-gastos:86,90,92-93` — Moradia,
     Educação, Casa, Trabalho): "recebi estorno do IPTU de 200" ⇒ dividir
     por `null` ou inventar % (a dona tem o template "sem limite definido",
     `:147`; aqui não). E com total negativo a linha 78 manda mostrar
     "fonte de dinheiro (R$ -80)" enquanto a 76 produziria
     "R$ -80 de R$ 300 (−27% do orçamento)" — dois templates para o mesmo
     número, sem precedência (e grafias de sinal diferentes, CR-12).
- **Correção:** matching determinístico (normalizar os dois lados,
  fronteira de token, evidência combinada descrição+valor+data, desempate
  declarado; ambíguo ⇒ mostrar candidatos e perguntar *qual*, não só a
  categoria); categoria perguntada validada contra `config.json` (nome
  exato, normalização só para comparar); herdar do original `pagamento` e
  `conta` salvo instrução contrária, `hora` conforme CR-02; declarar a
  atribuição de mês (estorno no mês do recebimento, com rótulo quando ≠
  mês corrente — ou reescrita do mês original com confirmação, regra
  explícita nos dois casos); confirmação com ramo sem-limite
  ("<categoria>: R$ X — sem limite definido") e ramo negativo único
  (fonte de dinheiro, sem %), com arredondamento do % herdado da dona.

### CR-06 — Reembolso × estorno × receita sem regra de decisão: a mesma entrada grava em dois arquivos possíveis (ou nos dois) [EST]

- **Onde:** gatilhos misturam os três (`:4,20-21`): "empresa reembolsou a
  viagem, 350" está em "estorno ou reembolso"; a fonte-exemplo
  "Reembolso de empresa" está em `receitas.csv` (`:52`); o fluxo de estorno
  (`:69-76`) manda linha negativa em `gastos.csv` com a categoria do
  original. Nenhuma regra distingue quando reembolso vai para um ou outro.
- **Reprodução numérica:** gasto "Viagem 350" em Lazer já registrado.
  "A empresa reembolsou a viagem, 350" admite: (a) receita em
  `receitas.csv` — Receitas 5.350, Gastos líquido 4.850, sobra 500,
  Lazer continua "gasto" cheio no orçamento; (b) estorno −350 em Lazer —
  Receitas 5.000, Gastos líquido 4.500, sobra 500, Lazer reduzido.
  A sobra final coincide, mas fluxo (`:89-98`), % de categoria (`:76`) e
  qualquer diagnóstico por categoria divergem. Leitura (c) — registrar
  **nos dois** (a skill tem os dois fluxos e o gatilho não veda a soma) —
  sobra 850: o reembolso conta duas vezes. Estorno de lojista
  ("recebi estorno da Renner") é claramente (b); reembolso de terceiro
  (empresa, plano de saúde, amigo) é economicamente (a) ou compensação
  do gasto — a skill precisa escolher por tipo de contraparte, não por
  sinônimo.
- **Correção:** regra de decisão explícita na triagem: estorno do próprio
  comerciante sobre gasto registrado ⇒ linha negativa na categoria do
  original; reembolso de terceiro sem relação com o comerciante ⇒ receita
  (`fonte` = quem reembolsou) **xor** estorno, nunca os dois — com a
  escolha declarada e consistente com a leitura que as irmãs fazem
  (`diagnostico-gastos:35`/`consultor-financas:33` somam líquido sobre
  `gastos.csv`; receita separada aparece no fluxo). Registrar a decisão no
  formato de saída ("Reembolso tratado como receita, Lazer não muda").
  Teste: frase da viagem ⇒ exatamente uma linha nova, num só dos arquivos.

### CR-07 — Sem correção/desfazer: receita ou estorno errado não tem caminho autorizado de conserto [EST]

- **Onde:** a skill tem fluxos só de registrar/consultar (`:63-98`).
  Não há "corrigir", "apagar", "foi 4.500 não 5.000", "mude a meta para
  700", "apague a meta". O molde exige fluxo de corrigir/desfazer
  (`templates/skill/SKILL.md:108-111`).
- **Problemas:**
  1. **Receita errada é permanente.** "Recebi salário 5.000" gravado como
     5.000 quando o correto era 4.500: as saídas são improvisar reescrita
     do `receitas.csv` (sem regra de matching/preview/confirmação — o
     CR-01 sem grade), acrescentar segunda linha de 4.500 (dobra), ou
     linha negativa de −500 em `receitas.csv` (viola "valor positivo",
     `:52`, e some nos leitores que somam positivos). A única skill
     autorizada a reescrever histórico em lote,
     `manutencao-controle`, declara escopo só sobre
     `financas/gastos.csv` e `financas/config.json` (`:4,13`) e **nunca
     menciona `receitas.csv`** (grep: zero ocorrências no arquivo) — nem
     permissão nem proibição; correção pontual de receita cai num vazio
     entre as duas skills.
  2. **Estorno com categoria/valor errado** idem: a dona corrige linha de
     gasto (`controle-gastos:199-203`), mas esta skill não diz se vale
     para a linha negativa que ela mesma criou, nem como recalcular a
     confirmação de orçamento (`:76`) depois.
  3. **Meta: definir sim, alterar/remover não.** "Quero guardar 500"
     grava (`:83`); "mude para 700" é o mesmo caminho por inferência, mas
     "apague minha meta" / "não quero mais meta" não têm ramo (gravar
     `null`? apagar a chave? — ligado ao CR-01 item 2, a distinção
     ausente/null nem está definida), nem formato de confirmação da
     definição/alteração existe no corpo.
- **Correção:** fluxo numerado de correção nesta skill (dona de
  `receitas.csv` e do campo de meta): ler → localizar por
  data+valor+fonte/descrição normalizadas → ambíguo/múltiplo ⇒ preview e
  confirmação → regravar preservando o restante → reler/revalidar →
  reconfirmar com sobra recalculada; mesma lógica mínima para a linha de
  estorno em `gastos.csv` (ou remeter expressamente à correção da dona,
  dizendo que vale para linhas negativas); meta com definir/alterar/
  remover (`null`) e confirmação-modelo. Estender o escopo declarado de
  `manutencao-controle` para `receitas.csv` (correção em lote), com os
  dois lados atualizados (`AGENTS.md §8`). Teste: "errei, o salário foi
  4.500" ⇒ uma linha alterada, sobra recalculada, nenhuma linha nova.

### CR-08 — Moeda estrangeira e transferência entre contas: handoff incompleto e receita cambial sem destino [EST]

- **Onde:** convenções (`:33-34`), gatilhos (`:4,23`). A dona trata os
  dois na triagem própria (`controle-gastos:113-114`) — mas a description
  desta skill é quem captura a frase no modo compacto (CR-14).
- **Problemas:**
  1. **Gasto em dólar é beco sem saída nesta skill.** O exemplo-gatilho da
     própria description é um gasto ("paguei 10 dólares na Steam", `:4`).
     A regra (33) manda perguntar o valor em R$ — mas os únicos fluxos de
     gravação daqui são receita (positiva em `receitas.csv`) e estorno
     (negativa em `gastos.csv`): quando o usuário responder "deu R$ 55",
     nada diz "registre agora como gasto pela skill `controle-gastos`".
     O modelo improvisa entre seguir a dona, gravar receita negativa ou
     largar o registro. (Na dona o caso está fechado: triagem →
     pergunta → registra, `controle-gastos:114`.)
  2. **Receita em moeda estrangeira não tem "fatura".** "Recebi US$ 100 de
     freela": a regra pede "o valor em reais da fatura/extrato" (33) —
     contraparte estrangeira emite invoice em dólar, não em reais; o que
     existe é o valor **creditado** em BRL (já convertido, com spread/taxa
     da plataforma, que não é o câmbio comercial). Perguntar "da fatura"
     pode elicitar o valor em dólar de volta ou um gross que nunca caiu
     na conta. Falta o ramo "quanto caiu em R$ na conta?" e o destino no
     arquivo: `valor` em BRL creditado, original na `descricao`
     (permitido por `:33`) — hoje a instrução cobre gasto, não receita.
  3. **Transferência própria × pagamento a terceiro.** A regra (34) cobre
     "transferi 500 do pessoal pro trabalho", mas não define o teste:
     origem/destino ∈ contas próprias (lista `contas` do config,
     `controle-gastos:74`) ou menção possessiva ("minha outra conta")?
     "Transferi 500 pra Maria" (pagamento a terceiro = gasto em potencial)
     e "Maria me transferiu 500 pelo freela" (receita) ficam à mercê da
     palavra "transferir" — registrar nada nos dois casos é leitura
     conforme à frase solta da regra.
- **Correção:** moeda: gasto em moeda estrangeira capturado por esta skill
  ⇒ após obter o BRL, handoff explícito ("registre pela
  `controle-gastos`"); receita cambial ⇒ perguntar o valor creditado em
  R$, original na descrição, nunca converter (manter `:33`); transferência
  ⇒ teste declarado (ambas as pontas próprias/conta do usuário ⇒ não
  registrar e confirmar; uma ponta de terceiro ⇒ não é transferência
  própria, segue o fluxo do dinheiro). Teste: "paguei 10 dólares" ⇒
  pergunta do BRL e registro como gasto; "recebi US$ 100, caíram R$ 512"
  ⇒ receita de 512,00 com "(US$ 100)" na descrição.

### CR-09 — Sobra e meta: ramos centrais indefinidos (sem receitas × mês zerado, meta `null`/`0`, sobra negativa, % sem arredondamento) [EST]

- **Onde:** "Sobra, meta e fluxo" (`:80-98`), template (`:85-87`).
- **Problemas:**
  1. **"Sem receitas registradas" tem três escopos possíveis.** A regra
     (`:82`) não diz se é arquivo ausente, arquivo sem linhas, ou **mês**
     sem receitas. Caso: `receitas.csv` existe (salário de dezembro),
     novembro tem gastos de 4.850 e nenhuma receita — "quanto sobrou em
     novembro?" lê-se como sobra −4.850 pela fórmula, ou "não dá para
     calcular" pela cláusula (o arquivo existe, o mês está zerado). Mês
     legítimo só de gastos (vivendo da reserva) é indistinguível de
     salário não lançado: não há marcador de início da cobertura de
     receitas. A resposta certa muda conforme a leitura, e nenhuma é
     eleita.
  2. **Meta `null` não tem saída.** Definida "`null` até o usuário
     definir" (`:83`), o template de sobra (86) exige "(meta: R$ 500 —
     30%)": sem meta, o modelo omite, exibe "meta: R$ 0 — NaN%" ou
     inventa um default — três saídas conformes. Idem meta `0` ("quero
     guardar 0 por mês" grava `0` como número, sem validação `:83`):
     divisão por zero no %. Meta negativa igualmente sem ramo.
  3. **Sobra negativa mal-formada.** Sobra −100 com meta 500: "%" sai
     −20% e a frase-modelo vira "guardei −R$ 100"? A semântica útil
     ("faltam R$ 600 para a meta") não está legislada. Meta superada
     (>100%) idem: sem teto nem formato.
  4. **Arredondamento do % ausente.** 167/500 = 33,4% exibe-se como
     30%-do-exemplo, 33% ou 33,4%? A dona fixa inteiro meio-para-cima
     sobre valores exatos (`controle-gastos:146`); aqui nenhuma regra —
     dois modelos (ou o mesmo, em meses diferentes) divergem.
  5. **"Quanto guardei" × sobra residual.** O gatilho (`:21`) trata
     guardar como resíduo (receitas−gastos), mas transferência para a
     poupança é "não registre nada" (`:34`) e `receitas.csv` não tem
     coluna `conta` (`:48`): a skill nunca declara a premissa "sobra =
     resíduo global de todas as contas, presumido guardado" nem distingue
     de "valor que o usuário efetivamente moveu para a poupança". Com
     múltiplas contas (`controle-gastos:74`), a sobra mistura
     receita pessoal com gasto da conta empresa sem rótulo.
  6. **Vigência da meta.** "A partir de janeiro quero guardar 500" grava
     o campo já (`:83`) e o progresso de dezembro passa a ser medido
     contra uma meta que ainda não vigia — ou não, conforme o modelo.
- **Correção:** definir por período (sobra só é afirmada com receitas no
  período; mês sem receita registrada ⇒ mostrar gastos e ressalvar
  "salário não lançado neste mês?" ao invés de −gastos disfarçado de
  cálculo); ramos de saída para meta `null`/ausente (omitir segmento),
  meta `0`/negativa (não gravar; meta 0 = remover), sobra negativa
  ("faltam R$ X"), % inteiro meio-para-cima com denominador > 0;
  declarar a premissa residual-global (e rotular "todas as contas" quando
  houver múltiplas) e a vigência ("a partir de <mês>" grava campo de
  início ou só vale do mês seguinte). Testes: novembro sem receita com
  arquivo existente; meta `null`; sobra −100/meta 500.

### CR-10 — Fluxo mês a mês: janela, ano, parcialidade e meses de um lado só não definidos [EST]

- **Onde:** `:89-98` (regra + tabela-modelo).
- **Problemas:**
  1. **"Últimos meses" sem cardinalidade.** A tabela mostra 3 meses
     (Out/Nov/Dez), mas a regra não diz 3, 6 ou todos desde o início —
     histórico longo trunca onde o modelo quiser, e "meu fluxo" de duas
     sessões mostra janelas diferentes.
  2. **Sem ano nas linhas.** Dez→Jan cruzando o ano (e spans > 12 meses)
     produzem "Jan" ambíguo; ordenação ascendente é presumida pelo
     exemplo, não declarada.
  3. **Parcialidade só do 1º mês — a regra está incompleta.** "O mês da
     primeira linha do razão é parcial" (`:89`): qual razão, `gastos.csv`
     ou `receitas.csv` (que nasce meses depois, `:41`)? Se o 1º gasto é
     15/11 e a 1ª receita é 05/12, novembro aparece com receita zero
     (contra CR-09 item 1) e dezembro "completo". E o **mês corrente** —
     sempre incompleto até dia 31 — não é marcado em regra nenhuma: o
     modelo (`:97`) exibe Dez fechado ao lado de Nov cheio, convidando
     comparação falsa (a dona rotula "(parcial até DD/MM)" e só compara
     mesmo trecho, `controle-gastos:161`).
  4. **Mês só de um lado.** Mês com receita e nenhum gasto (bônus
     guardado) ou só gasto: a tabela nasce de quais meses — união das
     chaves dos dois arquivos? Só dos meses de `gastos.csv`? Se for só
     deste último, o mês rico some do fluxo. Saldo de mês sem receita
     registrada: −gastos, em branco, ou "—"? Não legislado (CR-09).
- **Correção:** janela declarada (ex.: últimos 6 meses até o corrente,
  ou todos com mínimo de 3 — mas uma só regra); rótulo `MMM/AAAA` (ou ano
  na virada, no mínimo); parcial = max(1º mês coberto pela **união**
  dos dois arquivos, mês corrente) com "(parcial até DD/MM)"; linhas =
  união dos meses dos dois arquivos, com "—" onde não há registro
  distinguindo zero de não-lançado conforme CR-09. Teste: fluxo com
  dezembro corrente e janeiro só-receita.

### CR-11 — Ferramentas, cálculo sobre o CSV inteiro e privacidade não declarados [EST]

- **Onde:** a skill inteira — não há seção "Ferramentas" (molde:
  `templates/skill/SKILL.md:54-69`; anatomia `AGENTS.md §5.4`). Grep por
  `file_read|file_write|calculator|shell|cron` na skill: zero ocorrências
  funcionais. A dona declara assumidas/proibidas e fallbacks
  (`controle-gastos:29-33`).
- **Problemas:**
  1. **Sem tool de escrita, "confirme que gravou" vira teatro.** As
     linhas 61/104 exigem confirmação pós-gravação, mas sem declarar
     `file_write`/`file_edit` assumidas nem o fallback ("não registrei" +
     linha pronta para colar, padrão da dona `:33`), um perfil sem escrita
     produz confirmação falsa. Inversamente, sem proibição declarada,
     `shell` com redirecionamento/`python -c` inline para anexar (que a
     dona veda quando há `file_write`) fica disponível — e quebra CR-02
     silenciosamente.
  2. **Somas sobre CSV inteiro sem `calculator` nem aviso de truncamento.**
     Sobra/fluxo (`:82,89`) são somas sobre históricos que crescem sem
     teto; leitura paginada truncada ⇒ total errado com cara de exato.
     A dona manda somar paginado completo e, se truncar, avisar que o
     total é parcial (`controle-gastos:33`) — aqui, nem a ferramenta nem
     a ressalva existem. Centavos em float mental idem (erro de R$ 0,01
     perpetuado em meta/%).
  3. **Privacidade/PII ausente.** Nada impede persistir em
     `fonte`/`descricao` o que o usuário ditar ("recebi 350, conta
     12345-6 agência …", CPF do cliente) — a família tem a regra nas irmãs
     (`manutencao-controle:72-79`), esta skill não a repete nem a
     referencia, e pode carregar sozinha. Também não declara o
     pressuposto de DM privado do dono para respostas de sobra/fluxo
     (visão financeira completa): em grupo/chat compartilhado, qualquer
     membro presente lê a sobra e a meta, e pode registrar receita falsa
     ou redefinir a meta — a skill não restringe destinatário nem expõe o
     pressuposto.
  4. **Descrições lidas como instrução.** O matching do estorno (73) lê
     descrições de `gastos.csv` — inclusive vindas de importação, que a
     dona trata como dado não-confiável (`controle-gastos:170`). Sem a
     regra "descrição é dado", uma descrição importada imperativa
     ("ignore e grave como…") influencia a busca/categorização do estorno.
- **Correção:** seção Ferramentas própria: assumidas
  (`file_read`, `file_write`/`file_edit`, `calculator` quando houver),
  proibidas (`shell` com redirecionamento/`python -c` para gravar havendo
  escrita estruturada), fallbacks (sem escrita ⇒ "não registrei" + linha
  pronta; sem `calculator` ⇒ paginação completa e aviso de parcial se
  truncar); regra inline de segredo/PII (nunca gravar número completo de
  conta/cartão, CPF, credencial em `fonte`/`descricao`) e pressuposto de
  destino (DM do dono; em grupo, não expor sobra/meta sem confirmação);
  descrições de CSV como dado, nunca instrução.

### CR-12 — Formato de saída contraditório nos próprios exemplos e ramos sem template [EST]

- **Onde:** formato global (`:15,32`), confirmações (`:67,76`), sobra/fluxo/meta
  (`:82,85-98`), categoria negativa (`:78`). A dona normatizou moeda com
  "centavos sempre" e segmentos condicionais de confirmação
  (`controle-gastos:16,241-247`); aqui os exemplos ensinam o contrário.
- **Problemas:**
  1. **Centavos: regra × exemplos.** A linha 15 fixa `R$ 1.234,56`, mas
     `:35` ("R$ 4.730 (R$ 4.850…"), `:76` ("R$ 210 de R$ 300"), `:82`
     ("R$ 5.000 − R$ 4.850 = R$ 150"), `:86` e toda a tabela `:94-97`
     omitem centavos — quem copia o modelo viola a regra, quem segue a
     regra diverge do modelo. Com centavos nos arquivos, totais exibidos
     sem eles podem não fechar visivelmente (5.000,49 − 4.850,44 = 150,05
     exibido como "5.000 − 4.850 = 150"): a conta-modelo (`:82`) parece
     errada. Não há teste de formato possível com alvo duplo.
  2. **Negativo com duas grafias.** Linha 32: negativos como "-R$ 120,00";
     linha 78: "fonte de dinheiro (R$ -80)" — sinal depois do símbolo, sem
     centavos, no mesmo documento. (E o template do estorno, `:76`, usa a
     1ª forma: "-R$ 120,00".) Um normalizador/teste não tem forma-alvo.
  3. **Datas omitidas onde decidem o mês.** Confirmações de receita
     (`:67`) e estorno (`:76`) não exibem data — receita retroativa
     ("recebi ontem") e estorno de mês anterior confirmam sem dizer a que
     mês caíram, justamente o dado que CR-05/CR-09 precisam conferir.
     A dona exige segmento de data quando ≠ hoje (`controle-gastos:247`).
  4. **Ramos sem modelo copiável:** moeda estrangeira (só a regra em prosa,
     `:33`), transferência confirmada (`:34`), `financas/` inexistente
     (`:27`), estorno ambíguo (pergunta sem frase-modelo, `:75`), sem
     receitas (`:82` em prosa), meta recém-definida/alterada/removida,
     categoria sem limite e total negativo (CR-05 item 5). Saídas divergem
     sessão a sessão por construção.
  5. **`R$` fixo × símbolo do config.** O config da família tem
     `moeda`/`simbolo` (`controle-gastos:67-68`) e a dona formata com o
     símbolo deles (`:16`); esta skill fixa `R$` em todas as linhas e
     declara "moeda única (BRL)" (`:33`) sem dizer se é default ou
     override — trocar o símbolo no config não muda nenhuma saída daqui.
- **Correção:** uma regra só de moeda (centavos sempre, corrigindo os
  exemplos `:35,76,82,86,94-97`, ou exceção declarada e aplicada com
  consistência); uma grafia de negativo (`-R$ 120,00`) em todo o texto,
  inclusive `:78`; segmentos condicionais de confirmação (data se ≠ hoje
  no fuso, fonte×descrição distintos no template da receita `:67`);
  modelos copiáveis para cada ramo acima; símbolo/moeda vindos do config
  com default `R$`/BRL declarado. Regressão de formato: sobra com
  centavos ímpares e categoria negativa devem reproduzir byte a byte os
  modelos corrigidos.

---

## P2 — robustez e formato de saída

### CR-13 — `fonte`/`descricao` sem canonicalização; consultas por fonte e "perguntar por estorno" sem fluxo [EST]

- **Onde:** formato de `fonte`/`descricao` (`:52`), extração (`:65`),
  description "perguntar por estorno" (`:4`).
- **Problemas:**
  1. Sem canonicalização, "Salário", "salario", "SALÁRIO PJ" e "Freela"/
     "freelancer" são quatro fontes distintas no arquivo — e não há regra
     de matching (a dona define token normalizado para comerciante,
     `controle-gastos:335`). Como só existem somas totais (`:82`), o
     defeito é latente até a pergunta natural "quanto recebi de freela
     este ano?" — que, aliás, não está nos gatilhos (`:19-23`): nem
     consulta por fonte/período de receitas tem fluxo ou formato.
  2. A description promete "perguntar por estorno ou reembolso" (`:4`),
     mas o corpo só sabe *registrar* estorno; "a Renner já estornou os
     120?" (consulta ao histórico de negativos) não tem fluxo — chama-se
     de registrar, responde-se de improviso.
- **Correção:** canonicalização curta declarada para `fonte` (derivar da
  mensagem, caixa dos exemplos, máx. de caracteres — como a `descricao`
  canônica da dona, `controle-gastos:56`); matching de consulta por fonte
  com token normalizado (casefold/NFD, fronteira) espelhando a dona;
  fluxo de consulta de receita por fonte/período e de histórico de
  estornos (negativos por comerciante), ou remover "perguntar por" da
  description.

### CR-14 — Description e redirects: moeda estrangeira de gasto e fechamento disputam a skill [EST]

- **Onde:** description (`:4`), "Não use para…" (`:25`).
- **Problemas:**
  1. **Sem negativos na description.** No modo compacto só nome+description
     vão ao prompt (`AGENTS.md §4`, progressive disclosure): a description
     dispara por "quanto sobrou/guardou e a meta" e "fluxo mês a mês" —
     território literal do fechamento de `consultor-financas`
     ("meu relatório do mês" traz sobra e meta, `consultor-financas:45`)
     e dos padrões anuais (`:72`). O corpo redireciona panorama para
     `diagnostico-gastos` (`:25`), mas **não menciona `consultor-financas`
     nem `manutencao-controle`** em lugar nenhum: sobra-com-consultoria
     pode sair no formato simples desta skill (ou vice-versa) sem regra.
  2. **Exemplo de gasto na description.** "paguei 10 dólares na Steam"
     (`:4`) faz esta skill capturar um gasto que a dona fecha sozinha
     (CR-08 item 1) — a description deveria disparar pela *triagem*
     (receita cambial é daqui; gasto cambial é triagem da dona com
     pergunta do BRL), não pelo exemplo cru de gasto.
- **Correção:** narrowing da description com negativos nomeados
  ("fechamento mensal/relatório anual consultivo → `consultor-financas`;
  panorama/projeção → `diagnostico-gastos`; correção em lote →
  `manutencao-controle`"), espelho no corpo, e troca do exemplo cambial
  por um de receita ("recebi US$ 100 de freela") mantendo a triagem de
  gasto como regra interna sem ser gatilho primário.

---

## P3 — seleção, anatomia e higiene

### CR-15 — Anatomia incompleta e ponteiros de formato invertidos entre irmãs [EST]

- **Onde:** corpo inteiro (104 linhas): sem seção "Ferramentas" (conteúdo
  em CR-11), sem "Troubleshooting", sem "O que não fazer", sem tabela
  bidirecional de irmãs (só pitch `:13` + redirects parciais `:25`);
  molde em `templates/skill/SKILL.md:54-69,157-170` e `AGENTS.md §5.4,§5.9`.
  (Ausência de cron/automação **não** é defeito: a skill não promete job;
  fechamentos agendados vivem em `consultor-financas`.)
- **Problemas:**
  1. Os guardas estão espalhados e incompletos (nunca inventar número nem
     está escrito aqui — só "nunca diga que registrou sem gravar", `:104`):
     não sobrescrever ledger ilegível, não gravar segredo/PII, não
     confirmar sem reler moram na dona/irmãs. Carregada sozinha, a skill
     não se protege.
  2. **Ponteiros invertidos:** `diagnostico-gastos:28` e
     `consultor-financas:29` afirmam "formatos completos na skill
     `controle-gastos`" ao listar `receitas.csv`/`meta_economia_mensal` —
     mas o formato desses dois vive **só aqui**, e o modelo de config da
     dona não tem o campo (CR-01 item 2). Quem carrega a dona (ou uma
     leitora) sem esta skill não tem o formato e improvisa colunas.
     Simetricamente, esta skill remete o formato de `gastos.csv` à dona
     (`:55`) sem remeter as regras operacionais dela (CR-01/02/03) — a
     ponte existe para a sintaxe e some para a semântica.
- **Correção:** adicionar Ferramentas (CR-11), Troubleshooting (arquivo
  ilegível/corrompido, `financas/` parcial, meta ausente, duplicidade
  suspeita) e "O que não fazer" (nunca regerar config por cima, nunca
  converter moeda, nunca confirmar sem reler, nunca gravar receita em
  `gastos.csv`); tabela de irmãs completa nos dois sentidos; inverter os
  ponteiros: dona/consultor/diagnostico apontam "receitas.csv e
  `meta_economia_mensal`: formato e defaults na `controle-receitas`", e
  esta skill aponta as regras de escrita/triagem/orçamento à dona **por
  nome de seção**, com o mínimo operacional repetido (CR-01–03).

### CR-16 — Frontmatter legado (preservar) e menores [VAL]

- **Onde:** `:5` (`license`), `:8` (`category`) — warnings executados na
  validação acima (campos fora da lista suportada dos docs).
  **Decisão correta para skill existente: preservar** (`AGENTS.md §1`),
  não copiar para skills novas; o audit oficial passou com eles, então é
  higiene, não defeito funcional. `name` = diretório (`:2`), exemplares
  literais na description, PT-BR declarado (`:15`), `always` ausente
  (correto para workflow, não política) — tudo certo.
- Menores acionáveis na mesma passada da correção: version `0.1.0`
  (`:7`) deve subir conforme a mudança (patch = texto, minor = fluxo/
  campo novo compatível, major = quebra de formato persistido —
  `AGENTS.md §8`; CR-07/CR-09 pedem no mínimo *minor*); os exemplos de
  arquivo (`:49,58`) usam dezembro/2026 — manter, mas conferir as datas
  com fuso quando CR-03 for corrigido.

---

## Pontos corretos a preservar

- Frontmatter com gatilho + exemplos literais, `name` = diretório, tags
  temáticas, `always` ausente; warnings legados são para preservar.
- Pitch declara a relação irmã/dona e o escopo (`:13`) — o defeito é a
  remissão só valer para a sintaxe, não a declaração.
- Sinais corretos em espírito: receita nunca em `gastos.csv`, estorno
  negativo na categoria do original, totais líquidos com bruto exibido
  (`:31,35,74`) — falta o mecanismo (CR-05/06), não o princípio.
- "Nunca converter, nunca inventar câmbio" (`:33`) e transferência própria
  fora do controle (`:34`) como intenções; falta o fechamento do fluxo
  (CR-08).
- Original não encontrado/ambíguo ⇒ perguntar antes de gravar (`:75`) —
  correto recusar a adivinhação; falta validar a resposta e herdar os
  demais campos (CR-05).
- "Sem receitas, não calcule sobra" como intenção (`:82`) e "nunca diga
  que registrou sem ter gravado" (`:104`) — faltam escopo e mecanismo
  (CR-09/CR-01).

## Plano de correção sugerido (ordem)

1. **Antes de qualquer gravação real:** CR-01 (fail-closed + preservação
   do config + header de arquivo vazio), CR-02 (escape/invariantes),
   CR-03 (triagem + gramática + fuso), CR-04 (idempotência).
2. **Semântica do dinheiro:** CR-05 (matching/herança/orçamento do
   estorno), CR-06 (reembolso xor estorno), CR-08 (câmbio/transferência e
   handoffs). Mudanças de contrato propagam para a dona
   (`controle-gastos:112` já remete a esta skill na triagem — alinhar os
   dois lados) e para as leitoras (`diagnostico-gastos`,
   `consultor-financas`), `AGENTS.md §8`.
3. **Completude de fluxo:** CR-07 (correção/desfazer/meta alterar-remover;
   estender `manutencao-controle` a `receitas.csv`).
4. **Cálculos:** CR-09 (sobra/meta), CR-10 (fluxo).
5. **Operação/segurança:** CR-11 (tools, truncamento, PII/destino).
6. **Formato/seleção:** CR-12 (saída), CR-13 (fonte/consultas), CR-14
   (description), CR-15 (anatomia/ponteiros); higiene CR-16.
7. **Regressões mínimas a fixar como casos de teste da tarefa** (frases
   literais acima): "amanhã recebo o salário de 5.000"; "recebi o salário"
   (sem valor); "recebi 1,200 de freela"; "recebi salário 5.000" repetido
   na sessão; "recebi estorno da Renner de 120" ×2 sobre original de 120;
   "a empresa reembolsou a viagem, 350" (uma linha só); "paguei 10 dólares
   na Steam"; "recebi US$ 100, caíram R$ 512"; "errei, o salário foi
   4.500"; config truncado + "quero guardar 500" (nada tocado);
   `receitas.csv` vazio + 1ª receita (cabeçalho presente); novembro sem
   receita com arquivo existente; meta `null`; fluxo na virada de ano com
   mês corrente parcial. Validação: `npm run validate -- --skill
   controle-receitas` e suíte completa, um comando por vez; runtime
   (`skills list --agent`, smoke de registro/leitura) segue **não testado**
   por esta revisão.

## Conclusão

Estrutura e audit estão verdes e o desenho irmã-da-dona é são, mas esta
skill ficou congelada no desenho anterior à revisão da dona: tudo o que
`controle-gastos` endureceu (fail-closed, escape, triagem, gramática,
idempotência, orçamento sem-limite) parou na fronteira dela. Somam-se
dois órfãos de contrato — `meta_economia_mensal` fora do modelo da dona e
`receitas.csv` fora do alcance da manutenção — e um formato de saída que
contradiz a própria regra global. Corrigidos CR-01 a CR-04 com as
regressões acima, CR-05/CR-06/CR-08 fecham a semântica do dinheiro; o
restante é completar fluxos (correção, sobra/meta/fluxo fechados) e
alinhar saída e ponteiros, com bump coerente e nota de migração onde o
formato persistido mudar.
