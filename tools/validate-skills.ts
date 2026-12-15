/**
 * Validador local de skills ZeroClaw (repo jota-skills).
 *
 * Parser mínimo de frontmatter YAML (sem dependência runtime): escalares,
 * folded/literal (`>-`, `>`, `|-`, `|`), listas inline `[a, b]` e em bloco
 * (`- item`), escalares com aspas. Quando uma linha não casa com o formato
 * esperado, vira warning — nunca crash silencioso (plano §4/§9).
 *
 * Severidade (D6): error só no que quebra carga/validação; resto é warning.
 * `--strict` promove warnings a erro. `templates/` nunca é varrido: a
 * varredura padrão é `skills/` (ou `--root <dir>` para fixtures de teste).
 *
 * Audit oficial integrado (D7): com o binário `zeroclaw` no PATH, o validador
 * roda `zeroclaw skills audit <dir>` por skill no mesmo comando — o resultado
 * entra na linha da skill (`audit=passed|failed`); falha vira warning (e
 * reprova com `--strict`). `--audit` exige o binário (exit 1 se ausente);
 * `--no-audit` pula a checagem. Sem o binário, o modo padrão apenas avisa.
 *
 * Uso:
 *   npm run build
 *   npm run validate [-- --skill <nome>] [-- --strict] [-- --root <dir>]
 *                    [-- --audit | -- --no-audit]
 *   npm run audit   (atalho de validate com --audit)
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { spawnSync } from "node:child_process";

const SUPPORTED_FIELDS = new Set([
  "name",
  "description",
  "author",
  "version",
  "tags",
  "always",
  "slash_options",
]);

const SEMVER_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const NAME_RE = /^[a-z0-9-]+$/;
const TRIGGER_RE = /usar sempre que|usar quando|use when|use quando/i;
const PT_MARKER_RE =
  /português|usuário|usar sempre|use quando|quando usar|\bnão\b/i;
const QUANDO_HEADING_RE = /^#{1,6}\s+.*quando.*(usar|assum)/im;
const PLACEHOLDER_RE = /<[a-z][^>\n]*>|\{\{[^}]+\}\}/i;

interface Issue {
  level: "error" | "warning";
  message: string;
}

type AuditStatus = "passed" | "failed" | "unavailable" | "skipped" | "off";

interface SkillResult {
  dir: string;
  errors: Issue[];
  warnings: Issue[];
  audit: AuditStatus;
}

interface Frontmatter {
  fields: Map<string, string | string[]>;
  parseWarnings: string[];
}

function unquote(value: string): string {
  const v = value.trim();
  if (v.length >= 2) {
    const first = v[0];
    const last = v[v.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return v.slice(1, -1);
    }
  }
  return v;
}

function parseFrontmatter(
  lines: string[]
): { fm: Frontmatter | null; fatal?: string } {
  if (lines.length === 0 || lines[0].trim() !== "---") {
    return {
      fm: null,
      fatal: "frontmatter ausente: o arquivo deve começar com '---' na linha 1",
    };
  }
  let closeIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      closeIdx = i;
      break;
    }
  }
  if (closeIdx === -1) {
    return { fm: null, fatal: "frontmatter não fechado: falta o '---' de encerramento" };
  }

  const body = lines.slice(1, closeIdx);
  const fields = new Map<string, string | string[]>();
  const warnings: string[] = [];

  const put = (key: string, value: string | string[]): void => {
    if (fields.has(key)) {
      warnings.push(`campo duplicado no frontmatter: '${key}' (vale a última ocorrência)`);
    }
    fields.set(key, value);
  };

  let i = 0;
  while (i < body.length) {
    const raw = body[i];
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      i++;
      continue;
    }
    if (/^\s/.test(raw)) {
      warnings.push(`linha de continuação órfã no frontmatter (ignorada): '${trimmed.slice(0, 60)}'`);
      i++;
      continue;
    }
    const m = raw.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!m) {
      warnings.push(`linha não reconhecida no frontmatter (ignorada): '${trimmed.slice(0, 60)}'`);
      i++;
      continue;
    }
    const key = m[1];
    const rest = (m[2] ?? "").trim();

    if (/^[>|][+-]?$/.test(rest)) {
      // Folded/literal: junta as linhas indentadas seguintes com espaço.
      const parts: string[] = [];
      let j = i + 1;
      while (j < body.length && /^\s+\S/.test(body[j])) {
        parts.push(body[j].trim());
        j++;
      }
      put(key, parts.join(" "));
      i = j;
      continue;
    }

    if (rest === "") {
      // Lista em bloco (`- item`) ou escalar vazio.
      const items: string[] = [];
      let j = i + 1;
      while (j < body.length) {
        const mm = body[j].match(/^\s*-\s+(.*)$/);
        if (!mm) break;
        items.push(unquote(mm[1]));
        j++;
      }
      if (items.length > 0) {
        put(key, items);
        i = j;
      } else {
        put(key, "");
        i++;
      }
      continue;
    }

    if (rest.startsWith("[") && rest.endsWith("]")) {
      const inner = rest.slice(1, -1).trim();
      const items =
        inner === ""
          ? []
          : inner.split(",").map((s) => unquote(s.trim())).filter((s) => s !== "");
      put(key, items);
      i++;
      continue;
    }

    put(key, unquote(rest));
    i++;
  }

  return { fm: { fields, parseWarnings: warnings } };
}

const SECRET_VALUE_OK = (v: string): boolean => {
  if (v.length < 8) return false;
  if (/<|>|^\.\.\./.test(v)) return false;
  if (/^(seu|sua|exemplo|example|your|xxxx|changeme|placeholder|todo|none|null|true|false)/i.test(v)) {
    return false;
  }
  if (/^\*+$/.test(v) || /^-+$/.test(v)) return false;
  // Segredo real costuma misturar dígito/pontuação ou ser bem longo; palavra
  // comum isolada em prosa (ex.: "nem token nesse índice") não casa aqui
  // porque a regra exige atribuição `chave = valor` / `chave: valor`.
  return /[0-9]/.test(v) || /[_.\-]/.test(v) || v.length >= 20;
};

interface SecretRule {
  label: string;
  re: RegExp;
  valueGroup?: number;
}

const SECRET_RULES: SecretRule[] = [
  { label: "chave privada", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  {
    label: "atribuição de credencial (senha/token/chave/secret)",
    re: /\b(password|passwd|senha|secret|segredo|api[_-]?key|chave[_-]?api|access[_-]?token|auth[_-]?token|token)\b\s*[:=]\s*["']?([^\s"']{8,})/i,
    valueGroup: 2,
  },
  { label: "chave de API (sk-…)", re: /\bsk-[A-Za-z0-9_\-]{16,}/ },
  { label: "token GitHub (ghp_…)", re: /\bghp_[A-Za-z0-9]{20,}/ },
  { label: "token GitHub fine-grained", re: /\bgithub_pat_[A-Za-z0-9_]{20,}/ },
  { label: "access key AWS (AKIA…)", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: "Bearer token", re: /\bBearer\s+[A-Za-z0-9_\-\.]{16,}/ },
  {
    label: "connection string com credencial",
    re: /\b(postgres(ql)?|mysql|mongodb(\+srv)?|redis|amqp):\/\/[^\s:@/]+:[^\s@/]+@/i,
  },
  {
    label: "JWT aparente",
    re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  },
];

function scanSecrets(content: string, lineOf: (index: number) => number): Issue[] {
  const issues: Issue[] = [];
  const found = new Set<string>();
  for (const rule of SECRET_RULES) {
    const flags = rule.re.flags.includes("g") ? rule.re.flags : rule.re.flags + "g";
    const re = new RegExp(rule.re.source, flags);
    let match: RegExpExecArray | null;
    while ((match = re.exec(content)) !== null) {
      if (rule.valueGroup !== undefined) {
        const value = match[rule.valueGroup] ?? "";
        if (!SECRET_VALUE_OK(value)) continue;
      }
      const key = `${rule.label}:${match.index}`;
      if (found.has(key)) continue;
      found.add(key);
      issues.push({
        level: "error",
        message: `padrão de segredo (${rule.label}) na linha ${lineOf(match.index)} — remova o valor e use placeholder`,
      });
      if (match[0].length === 0) re.lastIndex++;
    }
  }
  return issues;
}

function scanRelativeLinks(
  content: string,
  skillDir: string,
  lineOf: (index: number) => number
): Issue[] {
  const issues: Issue[] = [];
  const re = /\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    let target = match[2].trim();
    if (target.startsWith("<") && target.endsWith(">")) target = target.slice(1, -1);
    if (/^(https?:|mailto:|data:|\/\/)/i.test(target)) continue;
    if (target.startsWith("#")) continue;
    if (target === "URL") continue; // placeholder de exemplo (web-researcher)
    const pathPart = target.split("#")[0].split("?")[0];
    if (pathPart === "") continue;
    // Só caminhos com cara de arquivo/relative path; palavra solta é exemplo.
    const looksLikePath =
      pathPart.startsWith("./") ||
      pathPart.startsWith("../") ||
      pathPart.includes("/") ||
      /\.[a-z0-9]+$/i.test(pathPart);
    if (!looksLikePath) continue;
    let decoded = pathPart;
    try {
      decoded = decodeURIComponent(pathPart);
    } catch {
      // mantém como está
    }
    const resolved = path.resolve(skillDir, decoded);
    if (!fs.existsSync(resolved)) {
      issues.push({
        level: "error",
        message: `link relativo quebrado: '(${target})' na linha ${lineOf(match.index)} → '${decoded}' não existe`,
      });
    }
  }
  return issues;
}

function scalarOf(fields: Map<string, string | string[]>, key: string): string {
  const v = fields.get(key);
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.join(", ");
  return "";
}

function validateSkill(
  dirName: string,
  skillDir: string,
  knownDirs: Set<string>
): SkillResult {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const skillFile = path.join(skillDir, "SKILL.md");

  if (!fs.existsSync(skillFile)) {
    errors.push({ level: "error", message: "diretório sem SKILL.md" });
    return { dir: dirName, errors, warnings, audit: "skipped" };
  }

  let content: string;
  try {
    content = fs.readFileSync(skillFile, "utf8");
  } catch (err) {
    errors.push({
      level: "error",
      message: `não foi possível ler SKILL.md: ${err instanceof Error ? err.message : String(err)}`,
    });
    return { dir: dirName, errors, warnings, audit: "skipped" };
  }
  if (content.charCodeAt(0) === 0xfeff) content = content.slice(1);
  const lines = content.split(/\r?\n/);
  const lineOf = (index: number): number => content.slice(0, index).split("\n").length;

  // Segredos e links valem para o arquivo inteiro (frontmatter + corpo).
  errors.push(...scanSecrets(content, lineOf));
  errors.push(...scanRelativeLinks(content, skillDir, lineOf));

  // SKILL.toml / scripts/ são exceção (D2): revisar docs/ antes de publicar.
  if (fs.existsSync(path.join(skillDir, "SKILL.toml"))) {
    warnings.push({
      level: "warning",
      message: "presença de SKILL.toml (exceção D2 — revisar docs/ antes de publicar)",
    });
  }
  const scriptsDir = path.join(skillDir, "scripts");
  if (fs.existsSync(scriptsDir)) {
    let hasFiles = false;
    try {
      hasFiles = fs.readdirSync(scriptsDir).length > 0;
    } catch {
      hasFiles = true;
    }
    if (hasFiles) {
      warnings.push({
        level: "warning",
        message: "presença de scripts/ (exceção D2 — exige skills.allow_scripts revisado; ver docs/python-skills-zeroclaw.md)",
      });
    }
  }

  const { fm, fatal } = parseFrontmatter(lines);
  if (!fm) {
    errors.push({ level: "error", message: fatal ?? "frontmatter inválido" });
    return { dir: dirName, errors, warnings, audit: "skipped" };
  }
  const fields = fm.fields;
  for (const w of fm.parseWarnings) {
    warnings.push({ level: "warning", message: w });
  }

  // Campos fora da lista suportada (docs/skills-zeroclaw.md) — legados conhecidos.
  for (const key of fields.keys()) {
    if (!SUPPORTED_FIELDS.has(key)) {
      warnings.push({
        level: "warning",
        message: `campo fora da lista suportada dos docs: '${key}' (legado conhecido — preservar ao editar skill existente; não copiar para skill nova)`,
      });
    }
  }

  const name = scalarOf(fields, "name").trim();
  if (name === "") {
    errors.push({ level: "error", message: "campo 'name' ausente ou vazio no frontmatter" });
  } else {
    if (!NAME_RE.test(name)) {
      errors.push({
        level: "error",
        message: `name '${name}' fora de [a-z0-9-] minúsculo`,
      });
    }
    if (name !== dirName) {
      errors.push({
        level: "error",
        message: `name '${name}' ≠ diretório '${dirName}'`,
      });
    }
  }

  const description = scalarOf(fields, "description").trim();
  if (description === "") {
    errors.push({ level: "error", message: "campo 'description' ausente ou vazio no frontmatter" });
  } else {
    if (PLACEHOLDER_RE.test(description)) {
      warnings.push({
        level: "warning",
        message: "description ainda contém placeholder (<...> ou {{...}}) — substitua antes de publicar",
      });
    }
    if (!TRIGGER_RE.test(description)) {
      warnings.push({
        level: "warning",
        message: "description sem gatilho explícito ('Usar sempre que…' / 'Use when…' / 'Use quando…')",
      });
    }
  }

  if (scalarOf(fields, "author").trim() === "") {
    warnings.push({ level: "warning", message: "campo 'author' ausente ou vazio" });
  }

  const version = scalarOf(fields, "version").trim();
  if (version === "") {
    warnings.push({ level: "warning", message: "campo 'version' ausente ou vazio" });
  } else if (!SEMVER_RE.test(version)) {
    warnings.push({ level: "warning", message: `version '${version}' não é semver (esperado X.Y.Z)` });
  }

  const tagsRaw = fields.get("tags");
  const tags: string[] = Array.isArray(tagsRaw)
    ? tagsRaw
    : typeof tagsRaw === "string" && tagsRaw.trim() !== ""
      ? [tagsRaw.trim()]
      : [];
  if (tags.length === 0) {
    warnings.push({ level: "warning", message: "campo 'tags' ausente ou vazio" });
  }

  if (scalarOf(fields, "always").trim().toLowerCase() === "true") {
    const tagText = tags.join(" ").toLowerCase();
    if (!/(policy|seguran|politic|safety)/.test(tagText)) {
      warnings.push({
        level: "warning",
        message: "'always: true' sem tag de política/segurança (docs: reservar para política/segurança)",
      });
    }
  }

  const head = content.slice(0, 4000);
  if (PT_MARKER_RE.test(head) && !QUANDO_HEADING_RE.test(content)) {
    warnings.push({
      level: "warning",
      message: "seção 'Quando usar' ausente em skill PT-BR (esperado heading '## Quando usar …')",
    });
  }

  // Menção a skill irmã inexistente — escopo estreito p/ não gerar
  // falso-positivo com tools/chaves JSON em prosa (ex.: `timezone`, `shell`):
  // só referências adjacentes ("skill `x`", "irmã da `x`", "segue a `x`"),
  // linhas "Não use para…" (só slugs com hífen) e linhas de tabela sob um
  // heading de irmãs.
  const sisterCandidates = new Map<string, number>();
  const addCandidate = (candidate: string, index: number): void => {
    if (candidate === dirName) return;
    if (!sisterCandidates.has(candidate)) sisterCandidates.set(candidate, lineOf(index));
  };
  const refRes: RegExp[] = [
    /skills?\s+`([a-z0-9-]+)`/gi,
    /irmãs?\s+(?:da|de|do)\s+`([a-z0-9-]+)`/gi,
    /(?:segue|seguem|siga|consulte)\s+(?:a\s+)?(?:skill\s+)?`([a-z0-9-]+)`/gi,
  ];
  for (const re of refRes) {
    let sm: RegExpExecArray | null;
    while ((sm = re.exec(content)) !== null) {
      addCandidate(sm[1], sm.index);
    }
  }
  let offset = 0;
  let inSisterSection = false;
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) {
      inSisterSection = /(irmãs|irmas|sisters?)/i.test(heading[1]);
    } else if (/não use para|nao use para/i.test(line)) {
      const btRe = /`([a-z0-9]+(?:-[a-z0-9]+)+)`/g;
      let bm: RegExpExecArray | null;
      while ((bm = btRe.exec(line)) !== null) {
        addCandidate(bm[1], offset + bm.index);
      }
    } else if (inSisterSection && line.trim().startsWith("|")) {
      const btRe = /`([a-z0-9-]+)`/g;
      let bm: RegExpExecArray | null;
      while ((bm = btRe.exec(line)) !== null) {
        addCandidate(bm[1], offset + bm.index);
      }
    }
    offset += line.length + 1;
  }
  for (const [candidate, lineNo] of sisterCandidates) {
    if (!knownDirs.has(candidate)) {
      warnings.push({
        level: "warning",
        message: `menção a skill irmã inexistente: '${candidate}' (linha ${lineNo})`,
      });
    }
  }

  return { dir: dirName, errors, warnings, audit: "skipped" };
}

interface CliOpts {
  skill?: string;
  strict: boolean;
  root?: string;
  auditMode: "auto" | "required" | "off";
  help: boolean;
}

function parseArgs(argv: string[]): CliOpts | { error: string } {
  const opts: CliOpts = { strict: false, auditMode: "auto", help: false };
  let auditFlagSeen = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--strict") {
      opts.strict = true;
    } else if (arg === "--audit" || arg === "--no-audit") {
      if (auditFlagSeen) {
        return { error: "--audit e --no-audit são mutuamente exclusivos (use no máximo um)" };
      }
      auditFlagSeen = true;
      opts.auditMode = arg === "--audit" ? "required" : "off";
    } else if (arg === "--skill") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) return { error: "--skill exige um valor (nome da skill)" };
      opts.skill = next;
      i++;
    } else if (arg.startsWith("--skill=")) {
      opts.skill = arg.slice("--skill=".length);
    } else if (arg === "--root") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) return { error: "--root exige um valor (diretório com as skills)" };
      opts.root = next;
      i++;
    } else if (arg.startsWith("--root=")) {
      opts.root = arg.slice("--root=".length);
    } else if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else {
      return { error: `argumento desconhecido: ${arg}` };
    }
  }
  return opts;
}

const USAGE = [
  "Uso: npm run validate [-- --skill <nome>] [-- --strict] [-- --root <dir>] [-- --audit | -- --no-audit]",
  "     npm run audit    (atalho: validate com --audit)",
  "",
  "  --skill <nome>  valida só skills/<nome>/",
  "  --strict        promove warnings a erro (exit 1)",
  "  --root <dir>    varre <dir> em vez de skills/ (fixtures de teste fora de skills/)",
  "  --audit         exige zeroclaw no PATH e roda 'zeroclaw skills audit' por skill (exit 1 se ausente)",
  "  --no-audit      não roda o audit oficial mesmo com o binário presente",
  "  (padrão)        audit oportunístico: roda se o binário existir, só avisa se não existir (D7)",
  "  --help          mostra esta ajuda",
].join("\n");

// Resolve o comando do binário no PATH ("zeroclaw" ou, no Windows, o
// "zeroclaw.exe" explícito). Retorna null se nenhum responder ao --version.
function resolveZeroclaw(): string | null {
  for (const candidate of ["zeroclaw", "zeroclaw.exe"]) {
    const res = spawnSync(candidate, ["--version"], { encoding: "utf8", timeout: 15000 });
    if (!res.error) return candidate;
  }
  return null;
}

function runZeroclawAudit(
  command: string,
  skillDir: string
): { status: number; output: string } | null {
  const res = spawnSync(command, ["skills", "audit", skillDir], {
    encoding: "utf8",
    timeout: 30000,
  });
  if (res.error) return null;
  const out = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim();
  return { status: res.status ?? 1, output: out };
}

function main(): number {
  const parsed = parseArgs(process.argv.slice(2));
  if ("error" in parsed) {
    console.error(`Erro: ${parsed.error}\n\n${USAGE}`);
    return 1;
  }
  const opts = parsed;
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }

  const repoRoot = path.join(__dirname, "..");
  const scanRoot = opts.root ? path.resolve(opts.root) : path.join(repoRoot, "skills");

  if (!fs.existsSync(scanRoot) || !fs.statSync(scanRoot).isDirectory()) {
    console.error(`Erro: diretório de skills não encontrado: ${scanRoot}`);
    return 1;
  }

  let allDirs: string[];
  try {
    allDirs = fs
      .readdirSync(scanRoot, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
  } catch (err) {
    console.error(`Erro: não foi possível listar ${scanRoot}: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }

  const knownDirs = new Set(allDirs);

  if (opts.skill !== undefined && !knownDirs.has(opts.skill)) {
    console.error(
      `Erro: skill '${opts.skill}' não encontrada em ${scanRoot}. Disponíveis: ${allDirs.join(", ") || "(nenhuma)"}`
    );
    return 1;
  }

  const dirsToValidate = opts.skill !== undefined ? [opts.skill] : allDirs;

  console.log(`Validador de skills ZeroClaw`);
  console.log(`Raiz varrida: ${scanRoot}${opts.root ? "" : " (templates/ excluído por construção)"}`);
  console.log("");

  // Audit oficial integrado (D7): resolvido uma vez; por skill roda junto
  // com a validação local e o resultado entra na linha da própria skill.
  const zeroclawCmd = opts.auditMode === "off" ? null : resolveZeroclaw();

  const results: SkillResult[] = [];
  let totalErrors = 0;
  let totalWarnings = 0;

  for (const dirName of dirsToValidate) {
    const skillDir = path.join(scanRoot, dirName);
    const result = validateSkill(dirName, skillDir, knownDirs);

    if (opts.auditMode === "off") {
      result.audit = "off";
    } else if (zeroclawCmd === null) {
      result.audit = "unavailable";
    } else if (!fs.existsSync(path.join(skillDir, "SKILL.md"))) {
      result.audit = "skipped";
    } else {
      const audit = runZeroclawAudit(zeroclawCmd, skillDir);
      if (audit !== null && audit.status === 0) {
        result.audit = "passed";
      } else if (audit !== null) {
        result.audit = "failed";
        const excerpt = audit.output.replace(/\s+/g, " ").slice(0, 300);
        result.warnings.push({
          level: "warning",
          message: `'zeroclaw skills audit' falhou (exit=${audit.status})${excerpt ? `: ${excerpt}` : ""}`,
        });
      } else {
        result.audit = "unavailable";
      }
    }

    results.push(result);
    totalErrors += result.errors.length;
    totalWarnings += result.warnings.length;
    console.log(
      `[${dirName}] errors=${result.errors.length} warnings=${result.warnings.length} audit=${result.audit}`
    );
    for (const issue of result.errors) {
      console.log(`  ERROR ${issue.message}`);
    }
    for (const issue of result.warnings) {
      const tag = opts.strict ? "WARN(strict→error)" : "WARN ";
      console.log(`  ${tag} ${issue.message}`);
    }
  }

  let auditNote: string;
  if (opts.auditMode === "off") {
    auditNote = "zeroclaw skills audit pulado via --no-audit.";
  } else if (zeroclawCmd === null) {
    auditNote =
      opts.auditMode === "required"
        ? "ERRO: --audit exigido, mas 'zeroclaw' não foi encontrado no PATH — instale o binário ou rode sem --audit (modo oportunístico, D7)."
        : "audit oficial indisponível — validador local assumiu (D7). Publicação/runtime não testados.";
  } else {
    const passed = results.filter((r) => r.audit === "passed").length;
    const failedAudits = results.filter((r) => r.audit === "failed").length;
    const notRun = results.length - passed - failedAudits;
    auditNote =
      `zeroclaw skills audit (${zeroclawCmd}): ${passed} passed, ${failedAudits} failed` +
      `${notRun > 0 ? `, ${notRun} não auditada(s) (sem SKILL.md)` : ""}` +
      `${failedAudits > 0 ? " — falhas viraram warning por skill; --strict reprova." : "."}`;
  }

  console.log("");
  console.log(
    `Resumo: ${results.length} skill(s) varrida(s), ${totalErrors} erro(s), ${totalWarnings} warning(s)` +
      `${opts.strict ? " (--strict: warnings contam como erro)" : ""}.`
  );
  console.log(auditNote);

  const failed =
    totalErrors > 0 ||
    (opts.strict && totalWarnings > 0) ||
    (opts.auditMode === "required" && zeroclawCmd === null);
  console.log(failed ? "RESULTADO: FALHOU" : "RESULTADO: OK");
  return failed ? 1 : 0;
}

process.exit(main());
