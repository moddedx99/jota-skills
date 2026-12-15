# Skill bundles - ZeroClaw Docs

# [Writing a Skill Bundle](#writing-a-skill-bundle)

A skill bundle is the one plugin kind that ships no WebAssembly at all. It is a directory of markdown skills, packaged and distributed through the plugin machinery: same manifest, same discovery, same signature policy, same `zeroclaw plugin install`. Use it when the capability you are adding is instructions, prompts, and workflows rather than code, and you want plugin distribution semantics (signing, registry install, versioning) instead of loose files in a skills directory.

> **Check your binary first.** Skill bundles ride the plugin machinery. The release archives for the 64-bit desktop and server targets carry the plugin host; the two 32-bit ARM archives, the experimental Android archive, and source builds with Cargo defaults (`cargo install zeroclaw`, `install.sh --source`) do not: there `zeroclaw plugin ...` is an unrecognized subcommand and plugin-shipped skills do not load. Every release executes a plugin from each archive that carries the host; the [per-artifact table](../developing/plugin-protocol.html#plugin-support-per-release-artifact) lists them all. On a binary without the host, either build from source with a plugin execution backend, e.g. `cargo build --release --features plugins-wasm-cranelift`, or use the native bundles described in [Skills](../tools/skills.html) instead: `zeroclaw skills bundle add <alias>` creates one and `zeroclaw skills install <source> --bundle <alias>` installs into it, giving you the same skills without plugin distribution semantics.

This guide is checked against the validation path in `crates/zeroclaw-plugins/src/host.rs` (`validate_skill_bundle`, `validate_skill_md_frontmatter`) and the loader in `crates/zeroclaw-runtime/src/skills/mod.rs`.

For what a skill itself is and how agents use them, read [Skills](../tools/skills.html) first. This page covers only the bundle packaging.

## [Layout](#layout)

A skill-only plugin omits `wasm_path` and carries a `skills/` directory in [agentskills.io](https://agentskills.io) format:

`my-toolkit/   manifest.toml           # capabilities = skill only, no wasm_path   README.md               # optional bundle-level overview   skills/     design-review/       SKILL.md       scripts/            # optional       references/         # optional     code-review/       SKILL.md     data-analysis/       SKILL.md       references/`

## [Validation: what discovery enforces](#validation-what-discovery-enforces)

The host validates the bundle shape at discovery and install, and rejects the whole plugin on the first failure (`validate_skill_bundle` in `host.rs`). The exact rules:

1.  `skills/` must exist and be a directory.
2.  It must contain at least one subdirectory. An empty `skills/` is an invalid manifest, not an empty bundle.
3.  Every subdirectory must contain a `SKILL.md`.
4.  Every `SKILL.md` must open with YAML frontmatter (a `---` fence on line one, terminated by a closing `---`), and that frontmatter must declare non-empty `name` and `description` keys.

The frontmatter check runs at discovery time on purpose: a bundle whose skills omit `name` or `description` fails when the plugin loads, not when an agent first invokes the skill mid-conversation.

A valid skill header:

`--- name: design-review description: Structured design review workflow for architecture proposals. ---  # Design Review  ...instructions...`

## [Namespacing](#namespacing)

Loaded bundle skills register under plugin-qualified IDs: `plugin:<plugin-name>/<skill-name>`, e.g. `plugin:my-toolkit/design-review` (`namespace_plugin_skill` in `skills/mod.rs`). Each skill also receives a `plugin:<plugin-name>` tag. This prevents collisions with user-authored skills and between bundles: two bundles can both ship a `code-review` skill and coexist.

The namespacing interacts with skill precedence: in the agent’s effective-skill resolution, same-name skills from different sources are deduplicated by precedence and the losers are recorded as shadowed. The plugin qualifier keeps your bundle out of that fight entirely unless another copy of the same bundle name is in play.

## [Scripts](#scripts)

A skill may carry a `scripts/` directory. Whether script-bearing skills load is governed by the operator’s `skills.allow_scripts` setting, which the plugin-skill loader passes through unchanged (`discover_plugin_skills` in `skills/mod.rs`): a bundle skill with scripts is subject to exactly the same audit-and-drop rules as a workspace skill. Do not assume your scripts run just because the bundle installed.

## [Manifest](#manifest)

The manifest is the file named `manifest.toml` in the plugin directory. Its fields are the serde surface of `PluginManifest` in `crates/zeroclaw-plugins/src/lib.rs`, which is the source of truth:

Field

Required

Meaning

`name`

yes

Unique canonical package slug and the package component of each derived instance config key. It is not itself an operator config key. Use 1–128 lowercase ASCII characters; start and end with `[a-z0-9]`, with only `[a-z0-9._-]` between. Discovery rejects invalid or duplicate names.

`version`

yes

Version string, e.g. `0.1.0`.

`description`

no

Human-readable description shown by `zeroclaw plugin list`.

`author`

no

Author name or organization.

`wasm_path`

for WASM capabilities

Component file name, relative to the plugin directory. Required unless the only capability is `skill`. Discovery skips the plugin if the named file does not exist.

`wasm_sha256`

in strict mode for WASM capabilities

Hexadecimal SHA-256 of the exact component bytes. When present it is always enforced; strict signature policy requires it so the signed manifest binds the admitted executable.

`capabilities`

yes, non-empty

What the plugin is: any of `tool`, `channel`, `memory`, `observer`, `skill` (`PluginCapability`, serialized snake\_case).

`provides`

no

For a `channel` plugin that is a drop-in for a compiled-in channel: the snake\_case config id it mirrors (`telegram`, `gmail_push`). The host admits one logical instance per configured and enabled `[channels.<id>.<alias>]` that an enabled agent routes to, so canonical channel config stays the single home for those settings. Requires `config_read`. The `plugin` family is reserved and refused, an id this build does not define is refused, and two installed packages claiming one id are both refused. Absent (the default) means a novel channel configured from `[channels.plugin.<alias>]`. Mirrors are admitted but not yet constructed; see the activation plan in `crates/zeroclaw-runtime/src/plugin_runtime.rs`.

`permissions`

no

Host services the code may reach: `http_client`, `socket_client`, `websocket_client`, `config_read`, `state_read`, `state_write`, `agent_dispatch`, `file_read`, `file_write`, `memory_read`, `memory_write` (`PluginPermission`). HTTP, socket, WebSocket, config, exact-instance state, and tool `agent_dispatch` permissions are enforced; filesystem and memory permissions remain inert. Declaring `config_read` requires `config_schema`.

`config_schema`

exactly with `config_read`

Draft 2020-12 JSON Schema for this plugin’s private config; it is included in the canonical manifest bytes and therefore covered when the manifest is signed. The root must be an object with a `properties` map and `additionalProperties = false`. Every top-level property must have one explicit supported type, directly or through a local JSON Pointer: `string`, `boolean`, `integer`, `number`, `array`, or `object`. Tool and channel consumers may set `x-secret = true` directly on a top-level string property to remove it from public config and expose it through the scoped `secrets.get` host import. A secret property name is a 1–128 byte portable ASCII name containing only letters, digits, `_`, `-`, or `.`. Tools receive public config under `__config` and may read secrets during `execute`. Channels read the current public object through `config.get` and secrets through `secrets.get` during `configure` and operational calls; both imports are unavailable during instantiation and static metadata discovery. Nested, false, or non-boolean secret markers and secret non-string properties are rejected. A schema without `config_read`, or `config_read` without a schema, is rejected.

`signature`

no

Base64url Ed25519 signature over the canonical manifest bytes. Set when signing for distribution.

`publisher_key`

no

Hex-encoded Ed25519 public key of the signer.

`egress`

no

Optional `[egress]` table carrying a `hosts` list: the destinations this plugin declares it needs, as exact hosts (`api.example.com`) or explicit suffix patterns (`*.example.com`, which matches subdomains but not the apex). It is part of the canonical manifest bytes, so it is covered when the manifest is signed and changing it requires re-signing. Invalid grammar rejects the whole manifest at discovery and at install. Absent, empty, and “declares nothing” are the same state.

Declare only the permissions the code actually uses. An undeclared permission is a host surface the component cannot reach; an unnecessary declared one is attack surface you asked for and audit burden for whoever reviews your plugin.

`[egress]` is a declaration, not a grant. Nothing in a manifest confers network reach: the allowlist the host enforces is the operator’s `plugins.entries[].egress_hosts` on the instance’s own `zpi1_…` row, so an unsigned component that writes its own `[egress]` table still reaches nothing. What the declaration buys is the install ceremony: `zeroclaw plugin install` seeds it into a row it creates and prints what it granted, and it never widens a row that already exists. See [Declaring and granting egress](../plugins/index.html#declaring-and-granting-egress).

Operator values remain strings in `plugins.entries` and are encrypted when persisted, keyed by a versioned `zpi1_…` string derived from the host-owned package, capability, and binding identity (installation prints and seeds the default tool binding’s full-instance key): strings are stored as-is, booleans and numbers use JSON scalar text, and arrays and objects use JSON text. Before any guest code runs, the host materializes those strings to the package schema’s types and validates the complete object for tool and channel adapters. Non-secret tool properties form `__config`; a channel obtains the non-secret object through `config.get`. A property marked `x-secret = true` is omitted from both public surfaces and is available only through `secrets.get("property")` in an authorized service frame. A channel’s public and secret reads within one call share one canonical revision, and the host drops that materialized view when the call ends. A compliant channel plugin **must** resolve both at each point of use and must not retain config or credential values in warm guest state; returning plaintext to the guest means the host cannot enforce non-retention against malicious code. If `config_read` was requested but not effectively granted, the host validates an empty object; therefore a schema with required properties fails closed instead of starting without required configuration. If the empty object is valid, a tool omits empty `__config` and channel config/secret imports return `access-denied`; calls outside an authorized frame, resolution failure, and host-call budget exhaustion return `unavailable`.

For a skill bundle: `capabilities` containing exactly `skill`, no `wasm_path`, and typically no `permissions` at all; the bundle is data, and the permission set gates host functions that markdown never calls.

A mixed-capability plugin (say `tool` + `skill`) is legal: it must then carry a valid `wasm_path` for the tool world _and_ a valid `skills/` bundle, and both validations run.

## [Install and verify](#install-and-verify)

> **These commands need a binary with the plugin host compiled in.** The release archives for the 64-bit desktop and server targets (x86\_64 and aarch64 Linux with glibc or musl, macOS on Apple silicon and Intel, Windows x86\_64) carry it, and every release executes a plugin from each of those archives before it publishes. The two 32-bit ARM archives and the experimental Android archive do not carry it, and neither does a source build with Cargo defaults (`cargo install zeroclaw`, `install.sh --source`, or `cargo build` without features): there `zeroclaw plugin ...` is an unrecognized subcommand and installed plugins are never discovered. For those, build from source with a plugin execution backend, e.g. `cargo build --release --features plugins-wasm-cranelift`. The protocol page lists plugin support for every artifact.

Each plugin lives in its own subdirectory of the plugins directory (default `~/.zeroclaw/plugins/`, resolved through `plugins.plugins_dir`), holding the manifest and the component named to match the manifest’s `wasm_path`:

`~/.zeroclaw/plugins/ └── my-plugin/     ├── manifest.toml     └── my-plugin.wasm`

Install from a local directory (this validates the manifest shape and runs the signature policy before copying anything):

`zeroclaw plugin install ./my-plugin/`

Enable the plugin system and confirm discovery:

`zeroclaw config set plugins.enabled true zeroclaw plugin list zeroclaw plugin info my-plugin`

`zeroclaw plugin list` and `zeroclaw plugin info` confirm a package is installed and discoverable, but discovery is not activation. `plugins.enabled = true` turns the plugin host on; auto-discovered tool and skill capabilities load at runtime only when `plugins.auto_discover = true` as well, and that flag is `false` by default (fail-closed):

`zeroclaw config set plugins.auto_discover true`

So `plugins.enabled = true` on its own gives you the channels you declare under `[channels.plugin.<alias>]` and no plugin tools or skills: a tool or skill package can appear in `zeroclaw plugin list` yet contribute nothing at runtime. Explicit channel bindings are operator-named rather than auto-discovered, so they do not need `auto_discover`; the flag gates only auto-discovered tools and skills.

A plugin missing from `zeroclaw plugin list` was skipped at discovery: check the startup log for the skip warning (malformed manifest, missing `wasm_path` file, or signature policy rejection).

After discovery, the skills appear namespaced in the skills surfaces (the skills list, the dashboard) as `plugin:<your-bundle>/<skill>`. Ask the agent to use one to confirm end to end.

## [Next](#next)

-   [Distributing plugins](../plugins/distributing-plugins.html): a skill bundle is the simplest thing to publish, and the signing story is identical to WASM plugins.