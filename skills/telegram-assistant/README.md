# telegram-assistant

Response overlay (EN) for a ZeroClaw Telegram channel: concise mobile
replies and addressed-media handling for turns the channel already routed
and authorized. The channel owns Bot API polling, sender authorization,
mention routing, delivery, pacing, and retries — see the Prerequisites
section in `SKILL.md` before publishing.

## Prerequisites (operator, on the target host)

- A bot token from BotFather, set via the masked config prompt — never
  paste it into chat, logs, or source control.
- The channel enabled and attached to an agent with a model provider and
  risk profile (e.g. `channels.telegram.home` in the agent's `channels`).
- Sender authorization decided up front: explicit numeric `peer_groups`
  entries, or `trusted_groups` only for groups/topics whose membership the
  operator controls. `external_peers = ["*"]` makes a public bot and
  requires a restricted agent profile.

## Install (canonical bundle publication)

Replace `alias` with your bundle/agent alias:

```bash
zeroclaw skills bundle add <alias>
zeroclaw skills install ./skills/telegram-assistant --bundle <alias>
zeroclaw skills list --agent <alias>
```

Ensure `agents.<alias>.skill_bundles` lists the bundle, then prove loading
with `skills list --agent` plus a real chat turn. Installing without
`--bundle` lands in the global skill directory, which no agent loads
automatically.
