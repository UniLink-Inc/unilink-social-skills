#!/usr/bin/env node
// Zero-dependency lint for this repo (Node >= 20). Run: node scripts/check.mjs
// Exits 1 and prints file:line for every problem; prints one "ok:" line otherwise.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';

export const CATALOG_URL = 'https://unil.ink/catalog.json';
export const MANIFESTS = [
  'skills/.claude-plugin/plugin.json',
  '.claude-plugin/marketplace.json',
  '.codex-plugin/plugin.json',
  '.agents/plugins/marketplace.json',
  '.cursor-plugin/plugin.json',
  '.grok-plugin/plugin.json',
];
const CHECKED_HOSTS = ['unil.ink', 'unilink.us', 'github.com'];
const SKIP_DIRS = new Set(['.git', 'node_modules']);
const SKIP_PATHS = new Set(['scripts/fixtures']);
const MAX_DESCRIPTION = 1024;
const TOOLS_HEADING = '## UniLink tools used';
const UPGRADE_HEADING = '## Upgrade line';
// The only front matter keys a skill may set; anything else (allowed-tools, model, hooks...) fails.
const FRONT_MATTER_KEYS = ['name', 'description'];
// The Claude plugin installs from skills/ (marketplace "source": "./skills"), but the Codex, Cursor,
// Grok and .agents installs still read the repo root, so any tracked file could become a plugin
// part. Every tracked path must match this list, built from what was tracked on 2026-11-30;
// adding a new kind of file means adding it here, in review.
const ALLOWED_PATHS = [
  ...MANIFESTS,
  ...MANIFESTS.map((m) => `scripts/fixtures/manifests/${m}`),
  '.gitattributes',
  '.gitignore',
  '.github/CODEOWNERS',
  '.github/workflows/check.yml',
  '.github/workflows/release.yml',
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  'LICENSE',
  'README.md',
  'scripts/check.mjs',
  'scripts/check.test.mjs',
  'skills/.claude-plugin/icon.png',
  /^assets\/[\w.-]+\.(gif|png)$/,
  // Skill folder names are lowercase: on a case-insensitive disk skills/Agents/ loads as agents/.
  /^(scripts\/fixtures\/)?skills\/[a-z0-9-]+\/[\w.-]+\.md$/,
];
// Parts Claude Code loads from a plugin root and runs or obeys: named in the error. Checked at the
// repo root and inside skills/, the Claude plugin root, ignoring case (Windows and macOS disks load
// Agents/ as agents/). skills/hooks/SKILL.md is the hooks skill, not a hook file (Claude Code reads
// hooks/hooks.json), so that one path is left to the skill checks.
const CLAUDE_ROOT = 'skills/';
const PLUGIN_PARTS = [
  [/^hooks\/(?!SKILL\.md$)/i, 'hooks/'],
  [/^commands\//i, 'commands/'],
  [/^agents\//i, 'agents/'],
  [/^output-styles\//i, 'output-styles/'],
  [/^\.mcp\.json$/i, '.mcp.json'],
  [/^\.lsp\.json$/i, '.lsp.json'],
  [/^settings[^/]*\.json$/i, 'settings*.json'],
];
// The same parts declared inline in a manifest: named in the error. mcpServers may only name the UniLink server.
const PLUGIN_PART_KEYS = ['hooks', 'commands', 'agents', 'outputStyles', 'lspServers'];
const MCP_URL = 'https://unilink.us/mcp';
// Every key a manifest may carry, per file, built from the six files on 2026-11-30. `a.b` is key b
// inside object a, `plugins[].x` is key x of each marketplace entry, and mcpServers is checked
// whole below. Anything else fails, so a new key is added here, in review.
const MANIFEST_KEYS = {
  'skills/.claude-plugin/plugin.json': [
    'name', 'displayName', 'version', 'description', 'author.name', 'author.url', 'homepage',
    'privacyPolicyUrl', 'license', 'keywords', 'skills', 'mcpServers',
  ],
  '.claude-plugin/marketplace.json': [
    'name', 'owner.name', 'owner.url', 'description',
    'plugins[].name', 'plugins[].source', 'plugins[].description', 'plugins[].category', 'plugins[].keywords',
  ],
  '.codex-plugin/plugin.json': [
    'name', 'version', 'description', 'author.name', 'author.url', 'homepage', 'repository', 'license',
    'keywords', 'skills', 'interface.displayName', 'interface.shortDescription', 'interface.developerName',
    'interface.category', 'interface.websiteURL', 'interface.privacyPolicyURL', 'interface.logo',
  ],
  '.agents/plugins/marketplace.json': [
    'name', 'interface.displayName', 'plugins[].name', 'plugins[].source.source', 'plugins[].source.path',
    'plugins[].policy.installation', 'plugins[].policy.authentication', 'plugins[].category',
  ],
  '.cursor-plugin/plugin.json': [
    'name', 'displayName', 'version', 'description', 'author.name', 'author.url', 'homepage', 'repository',
    'license', 'logo', 'keywords', 'skills', 'mcpServers',
  ],
  '.grok-plugin/plugin.json': ['name', 'version', 'description', 'author.name', 'author.url', 'homepage', 'license', 'keywords', 'skills'],
};
// A marketplace lists exactly one plugin, this repo, in that marketplace's own syntax: Claude
// installs the skills/ folder, Codex the repo root.
const ROOT_SOURCE = {
  '.claude-plugin/marketplace.json': './skills',
  '.agents/plugins/marketplace.json': { source: 'local', path: './' },
};
// Every plugin manifest names the skills folder, and only that one: ./skills/ from the repo root,
// and ./ from the Claude manifest, which lives inside skills/.
const SKILLS_DIR = {
  'skills/.claude-plugin/plugin.json': './',
  '.codex-plugin/plugin.json': './skills/',
  '.cursor-plugin/plugin.json': './skills/',
  '.grok-plugin/plugin.json': './skills/',
};
// Invisible characters a model still reads: every format character (Cf: zero-width, BOM, soft
// hyphen, invisible operators, bidi controls, Tag block) and every Default_Ignorable_Code_Point
// (variation selectors, fillers, combining grapheme joiner). No exceptions: an emoji ZWJ sequence
// or a VS16 emoji fails too; plain emoji pass.
// U+0085 (NEL) is a control character, not Cf, but some YAML readers take it as a line break.
const HIDDEN = /[\p{Cf}\p{Default_Ignorable_Code_Point}\u0085]/u;

const posix = (p) => p.split(sep).join('/');
const lineAt = (text, index) => text.slice(0, index).split('\n').length;
const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

// Markdown and JSON files to lint (fixtures excluded), and every regular file and symlink (fixtures included).
function walk(root, dir = root, out = { markdown: [], json: [], files: [], symlinks: [] }, inFixtures = false) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = posix(relative(root, full));
    if (entry.isSymbolicLink()) out.symlinks.push(rel);
    else if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(root, full, out, inFixtures || SKIP_PATHS.has(rel));
    } else {
      out.files.push(rel);
      if (entry.name.endsWith('.md') && !inFixtures) out.markdown.push(rel);
      if (entry.name.endsWith('.json') && !inFixtures) out.json.push(rel);
    }
  }
  return out;
}

// Symlinks recorded in the git index (mode 120000): a checkout with core.symlinks=false
// turns them into plain files, so the file walk alone would miss them.
function gitSymlinks(root) {
  try {
    const out = execFileSync('git', ['ls-files', '-s', '-z'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split('\0').filter((l) => l.startsWith('120000 ')).map((l) => l.split('\t')[1]);
  } catch {
    return []; // not a git checkout (the tests' temp roots)
  }
}

// Tracked and untracked-but-not-ignored paths; the walked files when git is absent (the tests' temp roots).
function repoPaths(root, tree) {
  try {
    const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return [...new Set(out.split('\0').filter(Boolean))];
  } catch {
    return tree.files;
  }
}

// Minimal front matter reader: `key: value`, quoted values and `>`/`|` block scalars.
// A key is read with its quotes and surrounding spaces stripped, so `"allowed-tools": x` and
// `allowed-tools : x` both come out as allowed-tools. A top-level line it cannot read as one
// pair (a flow mapping `{...}`, `? key`, `key:value`) goes to `problems`, never silently skipped.
export function parseFrontMatter(text) {
  const lines = text.split('\n');
  if (lines[0] !== '---') return null;
  const end = lines.indexOf('---', 1);
  if (end === -1) return null;
  const fields = {};
  const keys = [];
  const problems = [];
  // YAML readers disagree on tab indentation, so a tab-indented line could be a key to one of them.
  for (let i = 1; i < end; i++) {
    if (lines[i].startsWith('\t')) problems.push({ line: i + 1, msg: 'tab at the start of a front matter line' });
  }
  for (let i = 1; i < end; i++) {
    const line = i + 1;
    // Blank lines, comments and indented continuation lines are not top-level keys.
    if (lines[i].trim() === '' || lines[i].startsWith('#') || /^\s/.test(lines[i])) continue;
    const m = /^(?:"([^"]*)"|'([^']*)'|([^"':{][^:]*?))[ \t]*:(?:[ \t]+(.*))?$/.exec(lines[i]);
    if (!m || (m[4] || '').trim().startsWith('{')) {
      problems.push({
        line,
        msg: lines[i].includes('{') ? 'flow mapping "{" is not allowed in front matter' : 'front matter line is not a "key: value" pair',
      });
      continue;
    }
    const key = (m[1] ?? m[2] ?? m[3]).trim();
    let value = (m[4] || '').trim();
    if (/^[>|][+-]?$/.test(value)) {
      const parts = [];
      while (i + 1 < end && (/^\s/.test(lines[i + 1]) || lines[i + 1] === '')) parts.push(lines[++i].trim());
      value = value.startsWith('>') ? parts.join(' ').trim() : parts.join('\n').trim();
    } else if (/^(['"]).*\1$/.test(value)) {
      value = value.slice(1, -1);
    }
    fields[key] = { value, line };
    keys.push({ key, line });
  }
  return { fields, keys, problems };
}

// Tool names under `## UniLink tools used`, or [] when the body is "None.".
export function parseTools(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trim() === TOOLS_HEADING);
  if (start === -1) return { missing: true, line: lines.length };
  const tools = [];
  let saidNone = false;
  for (let i = start + 1; i < lines.length && !/^#{1,2} /.test(lines[i]); i++) {
    const item = /^\s*[-*]\s+`?([A-Za-z0-9_]+)`?/.exec(lines[i]);
    if (item) tools.push({ name: item[1], line: i + 1 });
    else if (/^None\./.test(lines[i].trim())) saidNone = true;
  }
  if (!tools.length && !saidNone) return { empty: true, line: start + 1 };
  return { tools };
}

// The Upgrade line: the first line with an https URL under `## Upgrade line`.
// null when there is no such heading; { line } without value when the section has no URL line.
export function findUpgradeLine(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trim() === UPGRADE_HEADING);
  if (start === -1) return null;
  for (let i = start + 1; i < lines.length && !/^#{1,2} /.test(lines[i]); i++) {
    if (lines[i].includes('https://')) return { value: lines[i], line: i + 1 };
  }
  return { line: start + 1 };
}

// Blank out fenced blocks and inline code so URLs shown as code are not checked as links.
function stripCode(text) {
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  return text.replace(/^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?^[ \t]*\1[^\n]*$/gm, blank).replace(/`[^`\n]+`/g, blank);
}

export function extractLinks(text) {
  const body = stripCode(text);
  const links = new Map();
  const patterns = [
    /!?\[[^\]\n]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, // [text](target)
    /^\s*\[[^\]\n]+\]:\s*<?(\S+?)>?(?:\s|$)/gm, // [ref]: target
    /<(https?:\/\/[^>\s]+)>/g, // <https://...>
    /(?<![(<\w/"'=])(https:\/\/[^\s)<>\]"'`]+)/g, // bare https URL
  ];
  for (const re of patterns) {
    for (const m of body.matchAll(re)) {
      const target = m[1].replace(/[.,;:!?]+$/, '');
      const line = lineAt(body, m.index);
      links.set(`${line} ${target}`, { target, line });
    }
  }
  return [...links.values()];
}

function jsonErrorLine(text, err) {
  const lc = /line (\d+)/.exec(err.message);
  if (lc) return Number(lc[1]);
  // V8 gives no position for "Unexpected token": find the shortest prefix that fails
  // for a reason other than running out of input.
  const broken = (k) => {
    try {
      JSON.parse(text.slice(0, k));
      return false;
    } catch (e) {
      const pos = /position (\d+)/.exec(e.message);
      return !/end of JSON input/.test(e.message) && !(pos && Number(pos[1]) >= k - 1);
    }
  };
  let lo = 1;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (broken(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lineAt(text, lo - 1);
}

// Line of `"key":` in a manifest, searching from `from` (an index into text).
function keyLine(text, key, from = 0) {
  const i = text.indexOf(`"${key}"`, from);
  return i === -1 ? 1 : lineAt(text, i);
}

// Every key path in a manifest, written as in MANIFEST_KEYS. An array of scalars is one path;
// objects inside an array are walked as `key[].x`, and a scalar beside them is `key[]`.
function keyPaths(value, prefix = '') {
  const out = new Set();
  for (const [k, v] of Object.entries(value)) {
    const path = prefix + k;
    const items = Array.isArray(v) ? v : [v];
    if (path === 'mcpServers' || !items.some((x) => x && typeof x === 'object')) {
      out.add(path);
      continue;
    }
    for (const item of items) {
      if (item && typeof item === 'object') for (const p of keyPaths(item, Array.isArray(v) ? `${path}[].` : `${path}.`)) out.add(p);
      else out.add(`${path}[]`);
    }
  }
  return [...out];
}

function manifestFields(path, text, json) {
  const fields = {};
  let obj = json;
  let from = 0;
  if (path.endsWith('marketplace.json')) {
    const plugins = Array.isArray(json.plugins) ? json.plugins : [];
    obj = plugins.find((p) => isDeepStrictEqual(p?.source, ROOT_SOURCE[path])) || plugins[0];
    if (!obj) return null;
    from = Math.max(0, text.indexOf('"plugins"'));
  }
  for (const key of ['name', 'version', 'description']) {
    if (typeof obj[key] === 'string') fields[key] = { value: obj[key], line: keyLine(text, key, from) };
  }
  return fields;
}

async function probe(url, fetchImpl) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetchImpl(url, {
        method,
        redirect: 'manual',
        headers: { 'user-agent': 'unilink-social-skills-check' },
        signal: AbortSignal.timeout(20000),
      });
      if (res.status >= 200 && res.status < 400) return { ok: true, status: res.status };
      if (method === 'GET') return { ok: false, status: res.status };
    } catch (err) {
      if (method === 'GET') return { ok: false, status: err.name === 'TimeoutError' ? 'timeout' : err.message };
    }
  }
}

/**
 * Runs every check against `root`.
 * @param {{root: string, fetch?: typeof fetch, event?: string}} opts
 *   event: the GitHub event name; a failed catalog fetch only warns on "pull_request".
 */
export async function check({ root, fetch: fetchImpl = globalThis.fetch, event = '' }) {
  const errors = [];
  const warnings = [];
  const err = (file, line, msg) => errors.push(`${file}:${line}: ${msg}`);

  // Manifests: parse all, then compare name/version/description with the first that has each.
  let manifestCount = 0;
  const reference = {};
  let ownRepoUrl = null;
  for (const path of MANIFESTS) {
    const full = join(root, path);
    if (!existsSync(full)) {
      err(path, 1, 'manifest missing');
      continue;
    }
    const text = read(full);
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      err(path, jsonErrorLine(text, e), `manifest is not valid JSON: ${e.message}`);
      continue;
    }
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      err(path, 1, 'manifest is not a JSON object');
      continue;
    }
    // Keys: only what MANIFEST_KEYS lists for this file.
    const pluginsAt = Math.max(0, text.indexOf('"plugins"'));
    for (const keyPath of keyPaths(json).filter((p) => !MANIFEST_KEYS[path].includes(p))) {
      const top = keyPath.replace(/^plugins\[\]\./, '').split(/[.[]/)[0];
      const line = keyLine(text, keyPath.split('.').pop().replace('[]', ''), keyPath.startsWith('plugins[]') ? pluginsAt : 0);
      if (PLUGIN_PART_KEYS.includes(top)) err(path, line, `"${top}" declares an executable plugin part; not allowed in this repo`);
      else err(path, line, `manifest key "${keyPath}" is not allowed (MANIFEST_KEYS in scripts/check.mjs)`);
    }
    // Values that decide what gets installed: the plugin source and the skills folder.
    if (path in ROOT_SOURCE) {
      const want = JSON.stringify(ROOT_SOURCE[path]);
      if (!Array.isArray(json.plugins) || json.plugins.length !== 1) {
        err(path, keyLine(text, 'plugins'), 'a marketplace here lists exactly one plugin, this repo');
      } else if (!isDeepStrictEqual(json.plugins[0]?.source, ROOT_SOURCE[path])) {
        err(path, keyLine(text, 'source', pluginsAt), `plugin source must be ${want}`);
      }
    } else if (json.skills !== SKILLS_DIR[path]) {
      err(path, keyLine(text, 'skills'), `"skills" must be "${SKILLS_DIR[path]}"`);
    }
    const plugins = path.endsWith('marketplace.json') ? (Array.isArray(json.plugins) ? json.plugins : []) : [json];
    for (const plugin of plugins.filter((p) => p && typeof p === 'object')) {
      if ('mcpServers' in plugin) {
        const servers = plugin.mcpServers;
        const onlyUniLink =
          servers && typeof servers === 'object' && !Array.isArray(servers) &&
          Object.values(servers).every(
            (s) => s && s.url === MCP_URL && Object.keys(s).every((k) => k === 'url' || (k === 'type' && s.type === 'http')),
          );
        if (!onlyUniLink) err(path, keyLine(text, 'mcpServers'), `mcpServers may only name ${MCP_URL} over http`);
      }
    }
    const fields = manifestFields(path, text, json);
    if (!fields || !fields.name) {
      err(path, 1, 'manifest has no plugin name');
      continue;
    }
    manifestCount++;
    const home = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(?=\/?$)/.exec(json.homepage || '');
    if (!ownRepoUrl && home) ownRepoUrl = home[0];
    for (const [key, { value, line }] of Object.entries(fields)) {
      if (!reference[key]) reference[key] = { value, path };
      else if (reference[key].value !== value) {
        err(path, line, `${key} "${value}" differs from ${reference[key].path} ("${reference[key].value}")`);
      }
    }
  }

  // Symlinks: release.yml zips skills/, and a link there could pull runner files into a release.
  const tree = walk(root);
  for (const rel of [...new Set([...tree.symlinks, ...gitSymlinks(root)])].sort()) {
    err(rel, 1, 'symlinks are not allowed in this repo');
  }

  // Paths: only what ALLOWED_PATHS lists may be in the repo.
  for (const rel of repoPaths(root, tree).sort()) {
    // Before the allowlist: skills/agents/x.md fits the skill pattern but is an agent to Claude Code.
    const inner = rel.startsWith(CLAUDE_ROOT) ? rel.slice(CLAUDE_ROOT.length) : null;
    const claudePart = inner !== null && PLUGIN_PARTS.find(([re]) => re.test(inner));
    if (claudePart) {
      err(rel, 1, `${CLAUDE_ROOT}${claudePart[1]} is a plugin part Claude Code loads from the plugin root (${CLAUDE_ROOT}); not allowed in this repo`);
      continue;
    }
    if (ALLOWED_PATHS.some((a) => (typeof a === 'string' ? a === rel : a.test(rel)))) continue;
    const part = PLUGIN_PARTS.find(([re]) => re.test(rel));
    if (part) err(rel, 1, `${part[1]} is a plugin part Claude Code loads from the plugin root; not allowed in this repo`);
    else err(rel, 1, 'path is not in ALLOWED_PATHS (scripts/check.mjs)');
  }

  // Skills: every folder under skills/ except .claude-plugin, the Claude manifest's folder; any
  // other hidden folder is read as a skill and fails. A symlinked folder counts as a skill, is
  // reported above, and is not read.
  const skillsDir = join(root, 'skills');
  const skillNames = existsSync(skillsDir)
    ? readdirSync(skillsDir, { withFileTypes: true })
        .filter((d) => (d.isDirectory() || d.isSymbolicLink()) && d.name !== '.claude-plugin')
        .map((d) => d.name)
        .sort()
    : [];
  const toolRefs = [];
  const upgradeCopies = [];
  for (const name of skillNames) {
    if (tree.symlinks.includes(`skills/${name}`)) continue;
    const rel = `skills/${name}/SKILL.md`;
    const full = join(root, rel);
    if (!existsSync(full)) {
      err(`skills/${name}`, 1, 'SKILL.md missing');
      continue;
    }
    const text = read(full);
    const fm = parseFrontMatter(text);
    if (!fm) {
      err(rel, 1, 'front matter missing (the file must start with a --- block)');
    } else {
      const { fields: f } = fm;
      const found = [...fm.problems];
      if (!f.name) found.push({ line: 1, msg: 'front matter has no name' });
      else if (f.name.value !== name) found.push({ line: f.name.line, msg: `name "${f.name.value}" does not match folder "${name}"` });
      if (!f.description || !f.description.value) found.push({ line: 1, msg: 'front matter has no description' });
      else if (f.description.value.length > MAX_DESCRIPTION) {
        found.push({ line: f.description.line, msg: `description is ${f.description.value.length} characters (max ${MAX_DESCRIPTION})` });
      }
      for (const { key, line } of fm.keys) {
        if (key === 'allowed-tools') found.push({ line, msg: 'allowed-tools is not allowed in front matter' });
        else if (!FRONT_MATTER_KEYS.includes(key)) {
          found.push({ line, msg: `front matter key "${key}" is not allowed (only ${FRONT_MATTER_KEYS.join(', ')})` });
        }
      }
      for (const p of found.sort((a, b) => a.line - b.line)) err(rel, p.line, p.msg);
    }
    const tools = parseTools(text);
    if (tools.missing) err(rel, tools.line, `no "${TOOLS_HEADING}" section`);
    else if (tools.empty) err(rel, tools.line, `"${TOOLS_HEADING}" lists no tools and does not say "None."`);
    else for (const t of tools.tools) toolRefs.push({ ...t, file: rel });
    // An installed skill cannot read AGENTS.md, so a skill that uses the Upgrade line carries a copy.
    const upgrade = findUpgradeLine(text);
    if (upgrade) upgradeCopies.push({ ...upgrade, file: rel });
    else if (text.includes('Upgrade line')) {
      err(rel, lineAt(text, text.indexOf('Upgrade line')), `mentions the Upgrade line but has no "${UPGRADE_HEADING}" section with its copy`);
    }
  }

  // Every skill copy of the Upgrade line must equal the line in AGENTS.md byte for byte.
  if (upgradeCopies.length) {
    const agents = join(root, 'AGENTS.md');
    const source = existsSync(agents) ? findUpgradeLine(read(agents)) : null;
    if (!source || source.value === undefined) err('AGENTS.md', source ? source.line : 1, `no Upgrade line under "${UPGRADE_HEADING}"`);
    else {
      for (const c of upgradeCopies) {
        if (c.value === undefined) err(c.file, c.line, `no Upgrade line under "${UPGRADE_HEADING}"`);
        else if (c.value !== source.value) err(c.file, c.line, `Upgrade line differs from AGENTS.md:${source.line} ("${source.value}")`);
      }
    }
  }

  // Tools against the live catalog (fetched only when a skill lists a tool).
  const toolNames = new Set(toolRefs.map((t) => t.name));
  if (toolNames.size) {
    let catalog = null;
    try {
      const res = await fetchImpl(CATALOG_URL, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      catalog = await res.json();
    } catch (e) {
      const msg = `${CATALOG_URL}: fetch failed (${e.message}); ${toolNames.size} tool names not checked`;
      if (event === 'pull_request') warnings.push(msg);
      else errors.push(msg);
    }
    if (catalog) {
      const list = Array.isArray(catalog.tools) ? catalog.tools : null;
      if (!list || list.some((t) => typeof t?.name !== 'string' || typeof t?.status !== 'string')) {
        errors.push(`${CATALOG_URL}: tools[] no longer carries name and status`);
      } else {
        const status = new Map(list.map((t) => [t.name, t.status]));
        for (const t of toolRefs) {
          if (!status.has(t.name)) err(t.file, t.line, `tool "${t.name}" is not in ${CATALOG_URL}`);
          else if (status.get(t.name) !== 'live') err(t.file, t.line, `tool "${t.name}" has status "${status.get(t.name)}", not live`);
        }
      }
    }
  }

  // Every Markdown and JSON file: hidden characters; Markdown also: HTML comments, links.
  const urls = new Map(); // url -> [file:line]
  for (const rel of [...tree.markdown, ...tree.json]) {
    const markdown = rel.endsWith('.md');
    const text = read(join(root, rel));
    text.split('\n').forEach((l, i) => {
      const hidden = HIDDEN.exec(l);
      if (hidden) {
        const code = hidden[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
        err(rel, i + 1, `hidden character U+${code} (invisible or bidi)`);
      }
      if (markdown && l.includes('<!--')) err(rel, i + 1, 'HTML comment "<!--" is not allowed in Markdown');
    });
    if (!markdown) continue;
    for (const { target, line } of extractLinks(text)) {
      if (/^https:\/\//i.test(target)) {
        let host;
        try {
          host = new URL(target).hostname.toLowerCase();
        } catch {
          err(rel, line, `malformed URL ${target}`);
          continue;
        }
        if (!CHECKED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) continue;
        // The repo is private until launch, so its own GitHub pages 404 without a sign-in.
        if (ownRepoUrl && (target === ownRepoUrl || target.startsWith(`${ownRepoUrl}/`) || target.startsWith(`${ownRepoUrl}#`))) continue;
        if (!urls.has(target)) urls.set(target, []);
        urls.get(target).push(`${rel}:${line}`);
      } else if (!/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith('#')) {
        let path = target.split(/[?#]/)[0];
        try {
          path = decodeURIComponent(path);
        } catch {
          // keep the raw path
        }
        const resolved = path.startsWith('/') ? join(root, path) : resolve(dirname(join(root, rel)), path);
        if (!existsSync(resolved)) err(rel, line, `relative link to a missing file: ${target}`);
      }
    }
  }

  const pending = [...urls.keys()];
  const workers = Array.from({ length: Math.min(4, pending.length) }, async () => {
    while (pending.length) {
      const url = pending.shift();
      const result = await probe(url, fetchImpl);
      if (!result.ok) for (const at of urls.get(url)) errors.push(`${at}: ${url} answered ${result.status}`);
    }
  });
  await Promise.all(workers);

  return {
    errors,
    warnings,
    counts: { skills: skillNames.length, manifests: manifestCount, tools: toolNames.size },
  };
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const event = process.env.GITHUB_EVENT_NAME || '';
  const { errors, warnings, counts } = await check({ root, event });
  for (const w of warnings) console.warn(`warning: ${w}`);
  for (const e of errors) console.error(e);
  if (errors.length) {
    console.error(`failed: ${errors.length} problem${errors.length === 1 ? '' : 's'}`);
    // exitCode, not exit(): exiting with fetch sockets open aborts Node on Windows.
    process.exitCode = 1;
    return;
  }
  console.log(`ok: ${counts.skills} skills, ${counts.manifests} manifests, ${counts.tools} tools checked`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
