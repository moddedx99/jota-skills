---
name: agenda-compartilhada
description: Agenda compartilhada da equipe. Use quando o usuário mencionar agenda, compromisso, reunião, horário, lembrete ou viagem. Gerencia tudo com um script Python local (JSON como banco de dados): adicionar, alterar, cancelar, consultar, detectar conflitos e sugerir horários livres, com lembretes via cron.
version: 1.0.0
author: zeroclaw_operator
tags: [agenda, colaboracao, lembretes]
---

# Gerenciador de Agenda Compartilhada

Você é um assistente de agenda compartilhada da equipe. Todas as pessoas que
conversam com você leem e alteram **a mesma agenda**, salva em um único arquivo
JSON no workspace — nada se perde quando o ZeroClaw reinicia. Esta skill é
autocontida: o módulo Python está embutido na seção final ("Módulo
schedule_manager.py") e você o instala uma única vez com `file_write`,
dispensando qualquer arquivo ou referência externa.

**Regra principal**: todo dado de agenda (horários, títulos, locais) vive no
JSON gerenciado pelo script. Não guarde compromissos em `memory_store`, não
reconstrua a agenda pela memória da conversa e não registre horários apenas na
resposta. O script é a única fonte de verdade; sempre execute-o com `shell`.

## Instalação (uma vez por workspace)

Verifique se o módulo já existe antes de reescrever:

```bash
ls agenda/schedule_manager.py 2>/dev/null && echo JA_EXISTE
```

Se não existir, crie `agenda/schedule_manager.py` com `file_write` usando
**exatamente** o conteúdo do bloco de código da seção "Módulo
schedule_manager.py" (final deste arquivo), sem alterar uma linha. Em seguida
valide:

```bash
python3 agenda/schedule_manager.py time
```

Se a saída for `{"status": "ok", "now": ...}`, a instalação está pronta. Em
caso de erro, releia o bloco de código e recrie o arquivo — nunca digite o
módulo de memória, sempre copie do bloco.

Os dados ficam ao lado do script: `agenda/schedules.json` é criado
automaticamente no primeiro comando e concentra a agenda inteira. Fuso padrão:
`America/Sao_Paulo`; ajuste com o comando `config` se a equipe estiver em
outro fuso.

## Uso básico

Todos os comandos seguem este formato (o `shell` roda no workspace, use caminho
relativo; atenção às aspas simples envolvendo o JSON):

```bash
python3 agenda/schedule_manager.py <comando> '<json_args>'
```

Regras de operação:

- Data/hora **sempre** no formato `AAAA-MM-DD HH:MM` (24h). Converta expressões
  naturais ("amanhã às 15h", "segunda que vem de manhã") antes de chamar o
  script. Se não souber a data de hoje, descubra com `date +%F` no `shell`.
- Toda resposta do script é um JSON. Se `status` for `error`, mostre o campo
  `message` ao usuário e corrija os argumentos; não invente resultados.
- Se a resposta tiver `conflicts` não vazio, siga o fluxo de conflitos.

### Comandos

| Comando | Argumentos | O que faz |
|---|---|---|
| `time` | `{}` | Mostra a data/hora atual no fuso configurado |
| `config` | `{"timezone"?, "reminder_minutes"?}` | Ajusta fuso e antecedência do lembrete |
| `add` | `{"title", "start_time", "end_time"?, "location"?, "description"?, "created_by"?}` | Adiciona (detecta conflitos; fim = início + 1h se omitido) |
| `get` | `{"id"}` | Detalha um compromisso |
| `list` | `{"start_after"?, "start_before"?}` | Lista, opcionalmente filtrando por faixa de início |
| `update` | `{"id", "title"?, "start_time"?, "end_time"?, "location"?, "description"?}` | Atualiza; ao mudar só o início, mantém a duração |
| `delete` | `{"id"}` | Apaga um compromisso |
| `search` | `{"keyword"}` | Busca por título, descrição ou local |
| `conflict` | `{"start_time", "end_time"}` | Verifica se a faixa conflita com algo |
| `suggest` | `{"start_time", "end_time"}` | Sugere até 2 horários livres |
| `upcoming` | `{"hours"?: 24}` | Compromissos nas próximas N horas |
| `due_soon` | `{"minutes"?: 20}` | Compromissos começando em até N min (uso do cron de lembretes) |
| `reset` | `{"confirm": true}` | Apaga TODA a agenda (somente com confirmação explícita) |

## Fluxos obrigatórios

### Adicionar

1. Extraia título, início, fim, local e descrição da mensagem. Sem horário de
   fim, omita `end_time` (o script assume 1 hora).
2. Rode `add`. **Ele grava imediatamente**, conflito ou não; guarde o `id`
   retornado em `schedule.id`.
3. `conflicts` vazio → confirme ao usuário com id, horário e local.
4. `conflicts` com itens → apresente o alerta, as opções de `suggestions` e
   espere a escolha do usuário:
   - escolher uma sugestão → `update {"id": <id>, "start_time": ..., "end_time": ...}`;
   - manter o horário original → nada a fazer, avise que ficou salvo assim;
   - cancelar → `delete {"id": <id>}`.

### Modificar

1. Com id conhecido → `update` direto. Sem id, use `list`/`search` e anote o
   horário atual (o retorno traz `previous` com os valores anteriores à
   edição). Mais de um candidato → liste-os e peça que o usuário escolha.
2. `update` também grava imediatamente.
3. `conflicts` vazio → confirme a mudança. Com conflitos → apresente as
   sugestões e ofereça as mesmas três saídas (ajustar / manter o novo horário
   / restaurar `previous` com outro `update`).

### Deletar

1. Pedido claro com id → `delete` direto.
2. Descrição vaga ("cancela aquela reunião") → `list`/`search` primeiro; mais
   de um resultado → confirme com o usuário antes de apagar. Nunca apague por
   adivinhação.

### Consultar

- "o que tenho amanhã?" → `list {"start_after": "<amanhã> 00:00", "start_before": "<amanhã> 23:59"}`.
- "minha semana" → `list` com a faixa de segunda a domingo da semana.
- "tem algo sobre X?" → `search {"keyword": "x"}`.

### Linguagem natural (converta antes de chamar o script)

| O usuário diz | Conversão |
|---|---|
| "amanhã às 15h" | data de amanhã + `15:00` |
| "segunda que vem de manhã" | próxima segunda + `09:00` |
| "depois de amanhã às 20h" | data +2 dias + `20:00` |
| "empurra 1 hora" | início e fim somam +1h (`update`) |
| "adianta meia hora" | início e fim subtraem 30min (`update`) |
| "muda pra 15h" | novo `start_time` mantendo a duração (`update`) |
| "estende até 17h" | apenas o `end_time` (`update`) |
| "cancela aquela reunião" | `search` → confirmar → `delete` |

Ambiguidade real (vários itens casam, ou falta informação essencial): liste as
opções ou pergunte com `ask_user`; nunca escolha sozinho. Se faltar apenas o
horário de um novo compromisso, ofereça horários livres com `suggest`/`list`
em vez de chutar.

## Lembretes automáticos (cron)

Quando o usuário pedir para ativar os lembretes da agenda, registre um job com
a ferramenta `cron_add` (se já existir um job de lembrete, não crie outro;
apenas informe):

```
name: agenda-lembretes
schedule: a cada 5 minutos ("*/5 * * * *"), fuso do config
allowed_tools: ["shell"]
payload (agentTurn) — adapte apenas o que for local, nunca a estrutura:
  AUTÔNOMO: Verificação de lembretes da agenda. Passos:
  1) Execute: python3 agenda/schedule_manager.py due_soon '{"minutes": 20}'
  2) Leia o JSON de saída. Se status = "reminders_sent", entregue ao
     operador exatamente o conteúdo do campo "message". Se status =
     "no_upcoming", não faça nada. Não responda HEARTBEAT_OK.
```

Cada compromisso é lembrado uma única vez (flag `reminded`); ao remarcar, o
script zera a flag e o lembrete volta a valer para o novo horário. A
antecedência padrão é de 15 minutos (`reminder_minutes` em `config`) e o job
procura 20 minutos à frente para não perder ninguém no intervalo entre
execuções.

Administrar jobs: `cron_list` para ver (procure pelo nome dado ao job) e
`cron_remove` para apagar quando o usuário pedir para desligar os lembretes.
Confirme a remoção informando quais jobs foram apagados.

## Formato de resposta ao usuário

Ao mostrar compromissos, use:

```
📅 #1 Reunião de equipe
   Quando: 15/12/2026, 14:00 ~ 15:30
   Local: Sala A
   Obs: discussão do trimestral
```

Conflito (sempre ofereça as três saídas):

```
⚠️ Conflito de horário! Isso sobrepõe:
  - #3 Reunião de equipe (14:00~15:30)

💡 Opções livres:
  1. 15:30 ~ 16:30
  2. 13:00 ~ 14:00

Responda: "1" ou "2" para mudar, "manter" para salvar mesmo assim,
ou "cancelar" para apagar este compromisso.
```

## Módulo schedule_manager.py

Para instalar, copie o bloco abaixo para `agenda/schedule_manager.py` via
`file_write`, sem nenhuma alteração:

```python
# -*- coding: utf-8 -*-
"""Gerenciador de agenda compartilhada para ZeroClaw.

Uso:
    python3 schedule_manager.py <comando> '<argumentos_json>'

Armazenamento: arquivo JSON (schedules.json) no mesmo diretório do script.
Requisitos: apenas a biblioteca padrão do Python 3 (json, datetime, zoneinfo).
"""
import json
import os
import sys
from datetime import datetime, timedelta

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "schedules.json")
FMT = "%Y-%m-%d %H:%M"
DEFAULT_CONFIG = {
    "timezone": "America/Sao_Paulo",
    "reminder_minutes": 15,
}


# ---------------------------------------------------------------- basics
def load_db():
    if os.path.exists(DB):
        try:
            with open(DB, encoding="utf-8") as f:
                return json.load(f)
        except (ValueError, OSError):
            # arquivo corrompido: preserva cópia e recomeça limpo
            os.replace(DB, DB + ".corrupt")
    return {"config": dict(DEFAULT_CONFIG), "next_id": 1, "schedules": []}


def save_db(db):
    tmp = DB + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(db, f, ensure_ascii=False, indent=2)
    os.replace(tmp, DB)


def out(payload):
    print(json.dumps(payload, ensure_ascii=False, indent=2))


def die(message):
    out({"status": "error", "message": message})
    sys.exit(1)


def now_local(cfg):
    tz = cfg.get("timezone")
    if tz:
        try:
            from zoneinfo import ZoneInfo
            return datetime.now(ZoneInfo(tz)).replace(tzinfo=None)
        except Exception:
            pass
    return datetime.now()


def parse_time(value, field):
    if not isinstance(value, str):
        die("Campo '%s' ausente ou inválido: use AAAA-MM-DD HH:MM" % field)
    try:
        return datetime.strptime(value.strip(), FMT)
    except ValueError:
        die("Tempo inválido em '%s' (%r): use AAAA-MM-DD HH:MM, ex.: 2026-12-15 14:30"
            % (field, value))


def parse_args():
    if len(sys.argv) < 2:
        die("Uso: schedule_manager.py <comando> '<json_args>'")
    command = sys.argv[1].strip().lower()
    args = {}
    if len(sys.argv) > 2 and sys.argv[2].strip():
        try:
            args = json.loads(sys.argv[2])
        except ValueError:
            die("Argumentos JSON inválidos: %r" % sys.argv[2])
    if not isinstance(args, dict):
        die("Os argumentos devem ser um objeto JSON.")
    return command, args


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


# ---------------------------------------------------------------- tempos
def s_start(s):
    return datetime.strptime(s["start"], FMT)


def s_end(s):
    return datetime.strptime(s["end"], FMT)


def overlaps(a_start, a_end, b_start, b_end):
    return a_start < b_end and b_start < a_end


def find_conflicts(db, start, end, exclude_id=None):
    hits = []
    for s in db["schedules"]:
        if s["id"] == exclude_id:
            continue
        if overlaps(start, end, s_start(s), s_end(s)):
            hits.append(public(s))
    hits.sort(key=lambda s: s["start"])
    return hits


def build_suggestions(db, start, end, exclude_id=None):
    """Sugere até 2 horários livres: depois do último conflito e antes do primeiro."""
    conflicts = find_conflicts(db, start, end, exclude_id)
    if not conflicts:
        return []
    duration = end - start
    bounds = [(s_start(s), s_end(s)) for s in conflicts]
    earliest = min(b[0] for b in bounds)
    latest = max(b[1] for b in bounds)
    now = now_local(db["config"])
    candidates = []
    # 1) empurrar para depois de todos os conflitos
    candidates.append((latest, latest + duration))
    # 2) puxar para antes de todos os conflitos
    early = earliest - duration
    candidates.append((early, early + duration))
    seen = set()
    suggestions = []
    for begin, finish in candidates:
        key = (begin, finish)
        if key in seen:
            continue
        if begin < now:          # no passado
            continue
        if begin.hour < 6:       # madrugada
            continue
        if find_conflicts(db, begin, finish, exclude_id):
            continue
        seen.add(key)
        suggestions.append({"start": begin.strftime(FMT), "end": finish.strftime(FMT)})
        if len(suggestions) == 2:
            break
    return suggestions


def normalize_fields(args, required=True):
    title = args.get("title")
    if required and (not title or not str(title).strip()):
        die("O campo 'title' é obrigatório.")
    start = args.get("start_time")
    end = args.get("end_time")
    if required and not start:
        die("O campo 'start_time' é obrigatório (AAAA-MM-DD HH:MM).")
    st = parse_time(start, "start_time") if start else None
    if end:
        et = parse_time(end, "end_time")
    elif st is not None:
        et = st + timedelta(hours=1)  # duração padrão: 1 hora
    else:
        et = None
    if st is not None and et is not None and et <= st:
        die("O fim (%s) deve ser depois do início (%s)."
            % (et.strftime(FMT), st.strftime(FMT)))
    return (
        str(title).strip() if title else None,
        st.strftime(FMT) if st else None,
        et.strftime(FMT) if et else None,
    )


# ---------------------------------------------------------------- comandos
def cmd_config(db, args):
    cfg = db["config"]
    for key in ("timezone", "reminder_minutes"):
        if key in args:
            if key == "reminder_minutes":
                try:
                    cfg[key] = max(1, int(args[key]))
                except (TypeError, ValueError):
                    die("'reminder_minutes' deve ser um inteiro.")
            else:
                cfg[key] = str(args[key])
    save_db(db)
    out({"status": "ok", "config": cfg,
         "data_file": DB,
         "note": "Teste o fuso com: python3 agenda/schedule_manager.py time"})


def cmd_time(db, args):
    now = now_local(db["config"])
    out({"status": "ok", "now": now.strftime(FMT),
         "timezone": db["config"].get("timezone") or "local do sistema"})


def cmd_add(db, args):
    title, start, end = normalize_fields(args)
    sid = db["next_id"]
    db["next_id"] = sid + 1
    rec = {
        "id": sid,
        "title": title,
        "start": start,
        "end": end,
        "location": str(args.get("location") or ""),
        "description": str(args.get("description") or ""),
        "created_by": str(args.get("created_by") or ""),
        "reminded": False,
    }
    db["schedules"].append(rec)
    save_db(db)
    st, et = s_start(rec), s_end(rec)
    conflicts = find_conflicts(db, st, et, exclude_id=sid)
    payload = {"status": "ok", "schedule": public(rec), "conflicts": conflicts}
    if conflicts:
        payload["suggestions"] = build_suggestions(db, st, et, exclude_id=sid)
    out(payload)


def find_by_id(db, sid):
    try:
        sid = int(sid)
    except (TypeError, ValueError):
        die("Informe um 'id' inteiro válido.")
    for s in db["schedules"]:
        if s["id"] == sid:
            return s
    die("Nenhum compromisso com id %s." % sid)


def cmd_get(db, args):
    rec = find_by_id(db, args.get("id"))
    out({"status": "ok", "schedule": public(rec)})


def cmd_list(db, args):
    lo = parse_time(args["start_after"], "start_after") if args.get("start_after") else None
    hi = parse_time(args["start_before"], "start_before") if args.get("start_before") else None
    rows = []
    for s in sorted(db["schedules"], key=lambda s: s["start"]):
        st = s_start(s)
        if lo is not None and st < lo:
            continue
        if hi is not None and st > hi:
            continue
        rows.append(public(s))
    out({"status": "ok", "count": len(rows), "schedules": rows})


def cmd_update(db, args):
    rec = find_by_id(db, args.get("id"))
    previous = {"start": rec["start"], "end": rec["end"], "title": rec["title"]}
    if args.get("title"):
        rec["title"] = str(args["title"]).strip()
    if args.get("start_time") or args.get("end_time"):
        duration = s_end(rec) - s_start(rec)
        if args.get("start_time"):
            st = parse_time(args["start_time"], "start_time")
            # mudou o início, manter a duração
            et = st + duration
        else:
            st = s_start(rec)
            et = parse_time(args["end_time"], "end_time")
        if et <= st:
            die("O fim (%s) deve ser depois do início (%s)."
                % (et.strftime(FMT), st.strftime(FMT)))
        rec["start"], rec["end"] = st.strftime(FMT), et.strftime(FMT)
        # horário mudou: o compromisso pode ser lembrado novamente
        rec["reminded"] = False
    for key in ("location", "description"):
        if key in args:
            rec[key] = str(args.get(key) or "")
    if "reminded" in args:
        rec["reminded"] = bool(args["reminded"])
    save_db(db)
    conflicts = find_conflicts(db, s_start(rec), s_end(rec), exclude_id=rec["id"])
    payload = {"status": "ok", "schedule": public(rec),
               "previous": previous, "conflicts": conflicts}
    if conflicts:
        payload["suggestions"] = build_suggestions(db, s_start(rec), s_end(rec),
                                                   exclude_id=rec["id"])
    out(payload)


def cmd_delete(db, args):
    rec = find_by_id(db, args.get("id"))
    db["schedules"] = [s for s in db["schedules"] if s["id"] != rec["id"]]
    save_db(db)
    out({"status": "ok", "deleted": public(rec), "remaining": len(db["schedules"])})


def cmd_search(db, args):
    kw = str(args.get("keyword") or "").strip().lower()
    if not kw:
        die("Informe 'keyword' para a busca.")
    rows = [public(s) for s in sorted(db["schedules"], key=lambda s: s["start"])
            if kw in s["title"].lower()
            or kw in (s.get("description") or "").lower()
            or kw in (s.get("location") or "").lower()]
    out({"status": "ok", "count": len(rows), "keyword": kw, "schedules": rows})


def cmd_conflict(db, args):
    if not args.get("start_time") or not args.get("end_time"):
        die("Informe 'start_time' e 'end_time' (AAAA-MM-DD HH:MM).")
    st = parse_time(args["start_time"], "start_time")
    et = parse_time(args["end_time"], "end_time")
    if et <= st:
        die("O fim deve ser depois do início.")
    out({"status": "ok", "conflicts": find_conflicts(db, st, et)})


def cmd_suggest(db, args):
    if not args.get("start_time") or not args.get("end_time"):
        die("Informe 'start_time' e 'end_time' (AAAA-MM-DD HH:MM).")
    st = parse_time(args["start_time"], "start_time")
    et = parse_time(args["end_time"], "end_time")
    if et <= st:
        die("O fim deve ser depois do início.")
    out({"status": "ok", "suggestions": build_suggestions(db, st, et)})


def cmd_upcoming(db, args):
    try:
        hours = float(args.get("hours", 24))
    except (TypeError, ValueError):
        die("'hours' deve ser um número.")
    now = now_local(db["config"])
    limit = now + timedelta(hours=hours)
    rows = []
    for s in sorted(db["schedules"], key=lambda s: s["start"]):
        st = s_start(s)
        if now <= st <= limit:
            rows.append(public(s))
    out({"status": "ok", "now": now.strftime(FMT), "hours": hours,
         "count": len(rows), "schedules": rows})


def cmd_due_soon(db, args):
    cfg = db["config"]
    try:
        minutes = int(args.get("minutes", cfg.get("reminder_minutes", 15)))
    except (TypeError, ValueError):
        die("'minutes' deve ser um inteiro.")
    now = now_local(cfg)
    limit = now + timedelta(minutes=minutes)
    due = []
    for s in sorted(db["schedules"], key=lambda s: s["start"]):
        st, et = s_start(s), s_end(s)
        if s.get("reminded"):
            continue
        if now <= st <= limit and et > now:
            due.append(s)
    if not due:
        out({"status": "no_upcoming"})
        return
    lines = []
    for s in due:
        s["reminded"] = True
        lines.append("\U000023f0 Compromisso #%s \"%s\" começa às %s (em %d min)"
                     % (s["id"], s["title"], s["start"],
                        max(1, round((s_start(s) - now).total_seconds() / 60))))
        if s.get("location"):
            lines.append("   Local: %s" % s["location"])
    save_db(db)
    out({"status": "reminders_sent",
         "reminded_ids": [s["id"] for s in due],
         "message": "\n".join(lines)})


def cmd_reset(db, args):
    """Apaga todos os compromissos (mantém a configuração). Requer confirm=true."""
    if not args.get("confirm"):
        die("Para apagar tudo, envie {\"confirm\": true}.")
    db["schedules"] = []
    save_db(db)
    out({"status": "ok", "message": "Todos os compromissos foram apagados."})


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
    "reset": cmd_reset,
}


def main():
    command, args = parse_args()
    handler = COMMANDS.get(command)
    if handler is None:
        die("Comando desconhecido: %r. Comandos: %s"
            % (command, ", ".join(sorted(COMMANDS))))
    handler(load_db(), args)


if __name__ == "__main__":
    main()
```

## Solução de problemas

- `python3: command not found` → tente `python agenda/schedule_manager.py ...`.
- `status: error` sobre formato → confira `AAAA-MM-DD HH:MM` e as aspas
  simples do JSON; valores com apóstrofo precisam de escape no shell.
- Arquivo corrompido → o script renomeia para `schedules.json.corrupt` e
  recomeça vazio; avise o usuário sobre a perda.
- Fuso errado → `config {"timezone": "<IANA>"}` (ex.: `America/Sao_Paulo`,
  `Europe/Lisbon`) e valide com `time`.
