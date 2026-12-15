# Telegram - ZeroClaw Docs

# [Telegram](#telegram)

Run a ZeroClaw agent as a Telegram bot over long polling. No public URL or webhook is required. This guide starts with the runtime wiring, then walks from bot creation through the first authorized conversation.

## [How the current implementation is wired](#how-the-current-implementation-is-wired)

Telegram setup has separate sources of truth. The channel block owns the Telegram connection, the agent block owns routing, peer groups own sender authorization, and the optional `trusted_groups` list adds group- or topic-level admission:

authorized ChannelMessage

channels.telegram.home  
token and channel behavior

TelegramChannel  
alias = home

matching peer groups  
authorized Telegram identities

channels.telegram.home.trusted\_groups  
trusted group or topic scopes

Telegram Bot API  
getUpdates long poll

AgentRouter

agents.primary  
channels includes telegram.home

agent turn and Telegram reply

`collect_configured_channels` constructs one `TelegramChannel` for every enabled, agent-owned alias. The channel resolves matching peer-group members from the shared `Config` when each message arrives. It accepts either the sender’s numeric Telegram user ID or username, then hands an authorized `ChannelMessage` to the shared channel dispatch and agent-turn lifecycle.

There is no `allowed_users` field under `[channels.telegram.<alias>]`. Sender authorization lives in [Peer Groups](./peer-groups.html); that page is the canonical reference for peer-group fields, matching, and multi-agent behavior. Telegram also supports an opt-in group- or topic-level grant, `trusted_groups`, described below.

## [1\. Create a Telegram bot](#1-create-a-telegram-bot)

1.  Open [@BotFather](https://t.me/BotFather) in Telegram.
2.  Send `/newbot` and follow the prompts for a display name and username.
3.  Copy the bot token. Telegram’s [official tutorial](https://core.telegram.org/bots/tutorial#obtain-your-bot-token) covers the same flow.

Treat the token like a password. Anyone who has it can control the bot. Do not paste it into `config.toml`, logs, screenshots, or source control.

## [2\. Configure an alias and attach it to an agent](#2-configure-an-alias-and-attach-it-to-an-agent)

This guide uses `home` as the channel alias and `primary` as the agent alias. The alias is ZeroClaw’s local name for this bot instance; it does not have to match the Telegram bot username.

Set the token through the masked secret prompt, then enable the channel:

`zeroclaw config set channels.telegram.home.bot_token zeroclaw config set channels.telegram.home.enabled true`

List your agent aliases, then add `telegram.home` to the intended agent’s existing channel list. Omitting the value opens the list editor, so you can add the new entry without discarding other channel bindings:

`zeroclaw agents list zeroclaw config set agents.primary.channels`

Afterward, the relevant non-secret structure is equivalent to:

``[channels.telegram.home] enabled = true # bot_token is stored encrypted after the masked `config set` prompt  [agents.primary] channels = ["telegram.home"]``

Replace `primary` with an existing agent that already has a working model provider and risk profile. Once any agent in the config declares a `channels` list, a channel that is enabled but not present in an enabled agent’s `channels` list is not started. If no agent declares any channel bindings, ZeroClaw falls back to legacy routing instead: every enabled channel is started and served by the resolved default enabled agent. Declare explicit bindings as shown above so an unlisted bot is genuinely inactive rather than silently running under the default agent.

### [Tables and rich messages](#tables-and-rich-messages)

Telegram HTML has no table tag. Markdown tables are sent as preformatted text so a grid stays together instead of being split mid-row or read as inline HTML. A table longer than one Telegram message continues on the next message with its header repeated.

Set `rich_messages = true` on the channel alias to send final replies with Bot API `sendRichMessage`. Headings, lists, quotes, and tables then render natively. Some clients still show those messages as unsupported, so leave the flag off unless every client in use can render them.

`[channels.telegram.home] rich_messages = true`

Tables wider than 20 columns stay fenced as code, which is the Bot API column limit. A fenced table longer than one rich message continues as code: each piece closes the fence, and the next piece opens it again, so the text after the table stays outside the block. If `sendRichMessage` fails, the reply is sent as HTML. A retry continues after the HTML pieces Telegram already accepted. Draft updates while a reply is still being written stay plain text.

Inbound updates that carry only `rich_message` (including a reply to one of those messages) are projected to GitHub-flavored markdown before the agent sees them. The same markdown is what the WebUI chat already renders for assistant messages: headings, lists, quotes, tables, and fenced code. A Telegram client that does not implement Bot API 10.1 still shows its own “message is not supported” placeholder for the native rich bubble; that placeholder is client-side and is not the text ZeroClaw stores.

## [3\. Choose how the first users are authorized](#3-choose-how-the-first-users-are-authorized)

Choose one of the following paths before starting the bot.

### [Pair the first user with a one-time code](#pair-the-first-user-with-a-one-time-code)

For a private first run, leave the resolved external-peer set empty. In particular, no peer group whose `channel` is either `telegram` or `telegram.home` may contribute any `external_peers` entries. A matching group that carries only other settings while contributing no external peers does not affect pairing.

When `TelegramChannel` is constructed with no resolved peers, it creates a one-time pairing code and writes it to the foreground output and structured logs. The first approved user redeems it from Telegram with `/bind`.

### [Pre-authorize known users](#pre-authorize-known-users)

If you already know the numeric Telegram user IDs, authorize them before startup. A numeric ID is preferable to a username because it remains stable if the user renames their account. This is the minimal alias-scoped example:

`[peer_groups.telegram_home] channel = "telegram.home" external_peers = ["111111111", "222222222"]`

Use a type-wide `channel = "telegram"` only when the same identities should be accepted by every configured Telegram alias. For the complete schema and resolution rules, see [Peer Groups](./peer-groups.html).

Any non-empty resolved external-peer set disables first-user pairing for that channel instance. This includes a wildcard peer group.

> Caution
> 
> `external_peers = ["*"]` accepts every Telegram sender who can reach the bot and disables the one-time pairing flow. Those senders can drive the agent and any tools its risk profile permits. Use a wildcard only for a deliberately public bot with a suitably restricted agent; it is not a shortcut for private setup.

### [Trust a group or specific topics](#trust-a-group-or-specific-topics)

`trusted_groups` is a group- or topic-level grant: messages from a listed group or supergroup are accepted from **any** member, even when that sender has no peer-group entry. Groups and topics without a matching entry keep using the normal sender allowlist.

`[channels.telegram.home] trusted_groups = [   "-1001234567890",     # whole group: every topic and the general chat   "-1009876543210:42",  # topic 42 only in another supergroup ]`

A plain entry is a negative numeric group/supergroup `chat.id` and grants every message in that group. An entry with one `:` is `<chat_id>:<thread_id>` and grants only the exact forum topic, where `thread_id` is the positive numeric `message_thread_id`. Topic entries require `is_topic_message = true`; a general chat message without a thread, and an ordinary reply-thread that only carries `message_thread_id`, is not covered by a topic entry. User IDs, usernames, positive chat IDs, wildcards, and entries with more than one `:` are rejected by config validation.

A group with one or more topic entries and no whole-group entry is in **topic-only mode**. Only the listed topics are active; every other message in that group, including the general chat and ordinary reply-threads, is ignored silently for every sender, including peer-authorized members. No agent turn and no unauthorized notice is sent. Add the plain `chat_id` entry to trust the whole group and disable topic-only mode; the whole-group entry always wins over topic entries for the same chat.

The grant applies to text, voice, attachments, and media groups; direct messages are unaffected. A media group must keep one chat, sender, and topic, so an album cannot mix messages from different topics. `trusted_groups` does not count as a peer grant for startup pairing, so DM pairing behavior is unchanged.

`trusted_groups` does **not** bypass `mention_only`, and `ignore` deny entries still win. It also does not grant approval authority: a trusted-group or trusted-topic member can talk to the agent, but operations that require approval must still be approved by a sender authorized through peer groups in the same chat. The non-approval model picker follows the grant, but only in the same topic.

> Caution
> 
> Every member of a trusted group or topic can drive the agent and any tools its risk profile permits. A topic is not a separate membership list: anyone who can write in that topic gets access. Enable it only for groups and topics whose membership you control, and consider `mention_only = true` plus a restricted agent/tool profile. There is no wildcard in this version; list each group or topic explicitly.

### [What an unauthorized sender is told](#what-an-unauthorized-sender-is-told)

A sender outside the resolved peer set receives a notice instead of an agent reply. The built-in text follows the authorization path in use. While a one-time pairing code is still outstanding and no effective grant authorizes a peer, it carries the operator `zeroclaw channel bind-telegram` command. Once that code is redeemed or an effective grant authorizes a peer, the notice names the identity to authorize instead. Deny-only lists and grants shadowed by denies keep recovery pairing available.

Set `unauthorized_message` to replace that text, for example when the bot faces end users who need to contact support:

`[channels.telegram.home] unauthorized_message = """ This assistant only replies to approved contacts. Ask our support team to release access for {identity}. """`

`{identity}` expands to the sender’s Telegram user ID, or the username when no ID is available; `{bind_command}` expands to the bind command for this alias. Unset or blank keeps the built-in notice. The notice is always sent as a text message: a URL, a file path, or an attachment marker in it reaches the sender as written, never as a document or a voice note.

The notice reads the daemon’s published configuration when it is sent. Changes published through its shared config authority reach the next notice. Edits made only to disk, including `config.toml` edits and `zeroclaw config set`, need a daemon reload or process restart; see [Restart and persistence behavior](#restart-and-persistence-behavior).

## [4\. Start the channel and inspect it](#4-start-the-channel-and-inspect-it)

Use the full daemon for normal operation, the channel-only process for a foreground diagnostic run, or the installed service for long-running use:

`zeroclaw daemon  # Alternative foreground diagnostic: starts all configured channels. zeroclaw channel start  # If ZeroClaw is installed as a managed service. zeroclaw service restart`

Telegram uses `getUpdates` long polling, so it does not need an inbound port or public callback URL. In another terminal, check connectivity and follow logs:

`zeroclaw channel doctor zeroclaw service logs --follow`

With an empty peer set, look for `Telegram pairing required; one-time bind code issued`. The structured event includes the channel alias and `pairing_code`. Foreground `zeroclaw daemon` and `zeroclaw channel start` runs also print the code directly. Treat the code and log output as sensitive until the code is consumed.

## [5\. Pair the first user with `/bind`](#5-pair-the-first-user-with-bind)

Send the printed code to the bot from the Telegram account you want to approve:

`/bind 123456`

The authorization path is:

yes

no

no

yes, startup pairing available

yes, but pairing is over

no

yes

Telegram update arrives

Read username and numeric user ID

Either identity matches  
the resolved peer set?

Dispatch ChannelMessage to the owning agent

Message is /bind code?

Reply with the notice for the authorization path in use

One-time code is valid?

Reply that pairing is not active

Reject; repeated failures can lock out retries

Add numeric user ID to peer\_groups.telegram\_home

Save config.toml and accept subsequent messages

On success, ZeroClaw prefers the stable numeric sender ID, adds it to `[peer_groups.telegram_home]` for `telegram.home`, and saves `config.toml`. The running channel’s peer resolver reads that shared config, so the user can send the next message immediately without a restart.

The code is one-time. On later restarts the saved grant keeps pairing disabled and no replacement code is issued. An effective grant that arrives in the live peer set while the channel runs ends pairing at once: an outstanding code stops being redeemable without waiting for a restart. Binding consumes the code only after the config write succeeds. If persistence fails, nothing is bound and the code remains available; fix the reported config permission or write error and retry.

## [6\. Bind another user from the operator CLI](#6-bind-another-user-from-the-operator-cli)

The operator runs `bind-telegram` on the ZeroClaw host with the identity to approve. While startup pairing is available, an unauthorized user who messages the bot receives this command with their numeric ID filled in. Once an effective grant authorizes a peer, the built-in notice names that ID instead, and the operator composes the command. For the `home` alias it has this form:

`zeroclaw channel bind-telegram 111111111 --alias home`

You can also bind a Telegram username without its leading `@`:

`zeroclaw channel bind-telegram example_user --alias home`

`--alias` must match the key in `[channels.telegram.<alias>]`. The CLI defaults to `default`, so only omit the flag when the configured channel really is `[channels.telegram.default]`:

`zeroclaw channel bind-telegram 111111111`

The command rejects an unknown alias instead of creating a peer group that no running channel would read. For a valid alias it creates or updates `[peer_groups.telegram_<alias>]`, scopes the group to `telegram.<alias>`, and saves the identity idempotently.

## [Restart and persistence behavior](#restart-and-persistence-behavior)

Change

When the running channel sees it

Successful `/bind <code>` in Telegram

Immediately; the channel updates the shared in-process config and saves it.

`zeroclaw channel bind-telegram ...` with a detected running systemd, OpenRC, or launchd service

The CLI saves the config and restarts the managed service automatically.

`bind-telegram` while `zeroclaw daemon` or `zeroclaw channel start` is running in another terminal

After you stop and restart that foreground process. The CLI process changed the file, not the other process’s in-memory config.

Direct `config.toml` edit or standalone `zeroclaw config set` change

After a daemon reload or process restart. Saving alone does not rebuild long-running listeners.

`trusted_groups` changed through the running config authority

On the next message; the channel resolves the grant from live config.

Restart with no matching peers

A new one-time pairing code is generated.

Restart after a peer was saved

The peer remains authorized and startup pairing is not activated.

If automatic reload fails, the bind command keeps the saved change and tells you to restart manually:

`zeroclaw service stop zeroclaw service start`

## [Switching models from the chat (`/model`)](#switching-models-from-the-chat-model)

Authorized senders can switch the active model interactively, without leaving Telegram.

-   `/model` (no argument) opens an inline picker with provider categories and model options built from configured `[[model_routes]]`. Pages navigate via inline keyboard buttons; ✗ cancels.
-   Selecting an option applies it to the **sender’s session scope**, the same behavior as the text form `/model <hint>` on this sender. The picker never creates user- or agent-scoped overrides.
-   Route hints that would collide with the command flag syntax (`--user`, `--agent`, or any `--flag`) are filtered out of the picker. The text command is not a fallback for them: `/model --user <hint>` and `/model --agent <hint>` are broader-scope commands, and any other leading `--flag` opens the help response. Rename or fix the hint in `config.toml` instead, and use `/model <hint>` only for hints that round-trip through the parser without being read as scope syntax. Unselectable options are also skipped when the provider or target no longer resolves, and so is a hint that an earlier route already claims (the same hint in a different case, or a hint equal to an earlier route’s model identifier): `/model <hint>` would resolve to that earlier route first. Every route the picker leaves out is reported in the daemon log with its reason, so check the log when an expected option is missing.
-   The text alternatives remain available: `/model <hint>` for a session-scoped route, `/model --user <hint>` / `/model --agent <hint>` for the broader scopes (if permitted), and `/models <provider>` to list models of a provider.

## [Logs and troubleshooting](#logs-and-troubleshooting)

For an installed service:

`zeroclaw service logs --lines 200 zeroclaw service logs --follow`

For a foreground run, read the process output. When persistent structured logging is enabled, events are also written under the install directory at `data/state/runtime-trace.jsonl`; see [Observability](../ops/observability.html).

Symptom

Cause and fix

`Telegram channel alias 'default' is not configured`

The channel uses another alias. Re-run the bind with the matching `--alias`, such as `--alias home`.

No pairing code appears

A matching peer group already resolves at least one peer, possibly `"*"`. Pairing is intentionally inactive; use the operator bind command or correct the peer group and restart.

The bot still asks for operator approval after `bind-telegram`

The running foreground process has not reloaded, or the identity was bound to the wrong alias. Restart it and verify the `--alias` value.

The bot is silent

Confirm `enabled = true`, confirm an enabled agent owns `telegram.<alias>`, run `zeroclaw channel doctor`, then inspect logs.

`Telegram polling conflict (409)`

More than one process is using the same bot token. Stop the duplicate daemon or channel process.

Group messages are ignored

With `mention_only = true`, mention the bot or reply directly to one of its messages. If the sender has no peer-group entry, add the group’s negative `chat.id` (or one topic as `<chat_id>:<thread_id>`) to `channels.telegram.<alias>.trusted_groups` or authorize the sender. Direct messages are still processed.

Draft edits report `Too Many Requests`

Increase `channels.telegram.<alias>.draft_update_interval_ms` or disable streaming.

Teammates in one group or forum topic do not see each other’s context

Group sessions are keyed per sender by default. Set `channels.telegram.<alias>.per_user_session = false` to share one session per chat (and per forum topic, when present). The shared session shares its controls: any member’s `/new` resets the conversation for the whole group/topic, and a session-level `/model` override applies to every member, while `/stop` stays personal to each sender. Direct messages are unaffected.

The full Telegram field list is generated from the live configuration schema:

`ack_reactions` `bool?` · default `null`

Override for the top-level `ack_reactions` setting. When `None`, the channel falls back to `[channels].ack_reactions`. When set explicitly, it takes precedence.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.ack_reactions` field.

In the **Config** pane, set the `channels.telegram.<alias>.ack_reactions` field.

`zeroclaw config set channels.telegram.<alias>.ack_reactions <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__ack_reactions=`
`api_base_url` `string` · default `"https://api.telegram.org"`

Telegram Bot API base URL. Defaults to the official Telegram endpoint; set to a local Bot API server URL when self-hosting Telegram’s bot API.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.api_base_url` field.

In the **Config** pane, set the `channels.telegram.<alias>.api_base_url` field.

`zeroclaw config set channels.telegram.<alias>.api_base_url <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__api_base_url=`
`approval_timeout_secs` `integer` · default `120`

How long (seconds) to wait for the operator to tap an inline-keyboard button on a tool approval prompt before auto-denying. Default: 120.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.approval_timeout_secs` field.

In the **Config** pane, set the `channels.telegram.<alias>.approval_timeout_secs` field.

`zeroclaw config set channels.telegram.<alias>.approval_timeout_secs <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__approval_timeout_secs=`
`bot_token` 🔑 `secret` · default `""`

Telegram Bot API token (from @BotFather). `#[serde(default)]` so a config that omits or later has it pruned (e.g. a freshly created alias with an empty token, stripped by `prune_empty_leaves` before write) still deserializes as an empty string - instead of failing with `missing field 'bot_token'` and getting dropped by the resilient salvage pass. `validate_bot_token` below still requires a real token once `enabled = true`.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.bot_token` field.

In the **Config** pane, set the `channels.telegram.<alias>.bot_token` field.

`zeroclaw config set channels.telegram.<alias>.bot_token    # masked input, stored encrypted`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__bot_token=`
`debounce_ms` `integer?` · default `null`

Inbound message debounce window in milliseconds for this Telegram alias. When set, overrides the global `[channels].debounce_ms` for this channel only. `0` or unset falls back to the global value.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.debounce_ms` field.

In the **Config** pane, set the `channels.telegram.<alias>.debounce_ms` field.

`zeroclaw config set channels.telegram.<alias>.debounce_ms <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__debounce_ms=`
`draft_update_interval_ms` `integer` · default `1000`

Minimum interval (ms) between draft message edits to avoid rate limits.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.draft_update_interval_ms` field.

In the **Config** pane, set the `channels.telegram.<alias>.draft_update_interval_ms` field.

`zeroclaw config set channels.telegram.<alias>.draft_update_interval_ms <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__draft_update_interval_ms=`
`excluded_tools` `string[]` · default `[]`

Tools excluded from this channel’s tool spec. When set, these tools are not exposed to the model when responding via this channel.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.excluded_tools` field.

In the **Config** pane, set the `channels.telegram.<alias>.excluded_tools` field.

`zeroclaw config set channels.telegram.<alias>.excluded_tools <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__excluded_tools=`
`interrupt_on_new_message` `bool` · default `false`

When true, a newer Telegram message from the same sender in the same chat cancels the in-flight request and starts a fresh response with preserved history.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.interrupt_on_new_message` field.

In the **Config** pane, set the `channels.telegram.<alias>.interrupt_on_new_message` field.

`zeroclaw config set channels.telegram.<alias>.interrupt_on_new_message <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__interrupt_on_new_message=`
`mention_only` `bool` · default `false`

When true, only respond to messages that @-mention the bot in groups. Direct messages are always processed.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.mention_only` field.

In the **Config** pane, set the `channels.telegram.<alias>.mention_only` field.

`zeroclaw config set channels.telegram.<alias>.mention_only <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__mention_only=`
`multi_message_delay_ms` `integer` · default `800`

Minimum delay (ms) between successive multi\_message narration messages (and before the approval prompt) for one recipient. Does not apply to the fixed pacing between physical fragments of a single over-4096-character message. Only used when `stream_mode = "multi_message"`.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.multi_message_delay_ms` field.

In the **Config** pane, set the `channels.telegram.<alias>.multi_message_delay_ms` field.

`zeroclaw config set channels.telegram.<alias>.multi_message_delay_ms <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__multi_message_delay_ms=`
`passive_group_context` `bool` · default `false`

When true in Telegram group chats, unaddressed messages that pass sender/chat authorization are recorded as passive conversation context without starting an agent turn. Lets the bot follow the discussion and answer with full context when later @-mentioned. Default: `false`. Recording passive messages requires `mention_only = true`: with the default `mention_only = false` the bot already answers every authorized group message, so no unaddressed message is left to record. Shared history is not gated that way. Enabling this flag puts every group/topic message on one shared session, the way `per_user_session = false` does, whatever `mention_only` says and whatever `per_user_session` says, because an observation filed in the observed member’s own session could never answer the participant who later @-mentions the bot. Members therefore share conversation context and the session-scoped controls that come with it, so any member’s `/new` resets the history for the whole group/topic. Scheduling stays personal: message debouncing, `/stop` and interruption still key on the sender.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.passive_group_context` field.

In the **Config** pane, set the `channels.telegram.<alias>.passive_group_context` field.

`zeroclaw config set channels.telegram.<alias>.passive_group_context <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__passive_group_context=`
`per_user_session` `bool` · default `true`

When `true` (default), group-chat sessions key on the sender, so distinct members of the same group (or forum topic) each get an isolated conversation context (matches the existing behavior). When `false`, all members of a group chat share one session scoped to the chat (and forum topic, when present), so the agent keeps full conversation context regardless of which member writes. Sharing the session shares its session-scoped controls too: any member’s `/new` resets the shared history for the whole group/topic, and a member’s session-level `/model` route override applies to everyone in it, while `/stop` and message debouncing stay personal to each sender. 1-on-1 chats are unaffected (chat\_id is already unique per user-bot pair).

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.per_user_session` field.

In the **Config** pane, set the `channels.telegram.<alias>.per_user_session` field.

`zeroclaw config set channels.telegram.<alias>.per_user_session <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__per_user_session=`
`proxy_url` `string?` · default `null`

Per-channel proxy URL (http, https, socks5, socks5h). Overrides the global `[proxy]` setting for this channel only.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.proxy_url` field.

In the **Config** pane, set the `channels.telegram.<alias>.proxy_url` field.

`zeroclaw config set channels.telegram.<alias>.proxy_url <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__proxy_url=`
`reply_min_interval_secs` `integer` · default `0`

Per-(channel, recipient) outbound pacing floor in seconds. Range: `0..=REPLY_MIN_INTERVAL_MAX_SECS` (0 disables).

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.reply_min_interval_secs` field.

In the **Config** pane, set the `channels.telegram.<alias>.reply_min_interval_secs` field.

`zeroclaw config set channels.telegram.<alias>.reply_min_interval_secs <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__reply_min_interval_secs=`
`reply_queue_depth_max` `integer` · default `0`

Per-(channel, recipient) outbound pacing queue depth. Range: `0..=REPLY_QUEUE_DEPTH_CEILING`. When `reply_min_interval_secs > 0` and this value is `0`, the pacing wrapper substitutes `DEFAULT_REPLY_QUEUE_DEPTH` (16). When the queue is full, the newest send is dropped and a `WARN` is logged.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.reply_queue_depth_max` field.

In the **Config** pane, set the `channels.telegram.<alias>.reply_queue_depth_max` field.

`zeroclaw config set channels.telegram.<alias>.reply_queue_depth_max <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__reply_queue_depth_max=`
`rich_messages` `bool` · default `false`

Send replies with Bot API rich messages (native tables, headings, lists, and quotes). Some Telegram clients still show rich messages as unsupported, so this stays off until every client in use can render them. With it off, tables are delivered as preformatted text.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.rich_messages` field.

In the **Config** pane, set the `channels.telegram.<alias>.rich_messages` field.

`zeroclaw config set channels.telegram.<alias>.rich_messages <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__rich_messages=`
`stream_mode` `StreamMode` · default `"off"`

Streaming mode for progressive response delivery via message edits.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.stream_mode` field.

In the **Config** pane, set the `channels.telegram.<alias>.stream_mode` field.

`zeroclaw config set channels.telegram.<alias>.stream_mode <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__stream_mode=`
`trusted_groups` `string[]` · default `[]`

Telegram group/supergroup scopes whose member messages are authorized without a matching peer-group sender entry. Each entry is either a negative numeric `chat.id`, which grants every message in that group, or `"<chat_id>:<thread_id>"`, which grants only that exact forum topic. Topic entries require a positive numeric `message_thread_id` and `is_topic_message = true` on the update, so a general chat message or an ordinary reply-thread is not covered. Positive user IDs, usernames, wildcards, and malformed entries are rejected by config validation. Topic entries put a group into topic-only mode unless the same group also has a whole-group entry. In topic-only mode, messages outside the listed topics, including the general chat, are ignored silently for every sender, including peer-authorized senders. Add the plain `chat.id` entry to trust the whole group and disable topic-only mode. Groups and topics without a matching entry keep using the normal peer-group sender allowlist, so for whole-group entries this remains an additional grant, not a restriction. The grant does not bypass `mention_only` within an allowed topic, does not override `ignore` deny entries, and does not grant approval authority. It applies to text, voice, attachment, and media-group updates from groups and supergroups only; direct messages are unaffected.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.trusted_groups` field.

In the **Config** pane, set the `channels.telegram.<alias>.trusted_groups` field.

`zeroclaw config set channels.telegram.<alias>.trusted_groups <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__trusted_groups=`
`unauthorized_message` `string?` · default `null`

Notice sent to a sender this channel has not authorized. `{identity}` expands to the sender’s Telegram user ID (or username when no ID is available) and `{bind_command}` to the `zeroclaw channel bind-telegram` invocation for this alias, so a deployment that authorizes from configuration can drop the operator-terminal instruction the built-in notice carries. Unset or blank keeps the built-in notice.

**Set it on any surface:**

Open [`/config/channels/telegram`](http://127.0.0.1:42617/config/channels/telegram) and set the `channels.telegram.<alias>.unauthorized_message` field.

In the **Config** pane, set the `channels.telegram.<alias>.unauthorized_message` field.

`zeroclaw config set channels.telegram.<alias>.unauthorized_message <value>`

Export the override (POSIX shells; drop into `~/.bashrc`, `~/.zshrc`, `.env`, or a Dockerfile). Replace `<alias>` with the literal alias:

`export ZEROCLAW_channels__telegram__<alias>__unauthorized_message=`

## [See also](#see-also)

-   [Peer Groups](./peer-groups.html): canonical inbound authorization schema
-   [Channel runtime lifecycle](../architecture/channel-runtime-lifecycle.html)
-   [Service management](../setup/service.html)
-   [Observability](../ops/observability.html)