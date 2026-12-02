// Run: node --test scripts/check.test.mjs  (no network: every fetch is faked)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, CATALOG_URL } from './check.mjs';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

const CATALOG = {
  tools: [
    { name: 'get_account_info', status: 'live' },
    { name: 'smm_list_connected_accounts', status: 'live' },
    { name: 'old_tool', status: 'planned' },
  ],
};

const roots = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

// A repo root in a temp dir: the fixture manifests plus the named fixture skills.
function makeRoot(...skills) {
  const root = mkdtempSync(join(tmpdir(), 'check-'));
  roots.push(root);
  cpSync(join(fixtures, 'manifests'), root, { recursive: true });
  for (const s of skills) cpSync(join(fixtures, 'skills', s), join(root, 'skills', s), { recursive: true });
  return root;
}

function write(root, rel, text) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
}

// Fake fetch: the catalog answers CATALOG, `statuses` maps "METHOD url" or "url" to a status, the rest answer 200.
function fakeFetch({ catalog = CATALOG, catalogFails = false, statuses = {} } = {}) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    const method = opts.method || 'GET';
    calls.push(`${method} ${url}`);
    if (url === CATALOG_URL) {
      if (catalogFails) throw new Error('getaddrinfo ENOTFOUND unil.ink');
      return { ok: true, status: 200, json: async () => catalog };
    }
    const status = statuses[`${method} ${url}`] ?? statuses[url] ?? 200;
    return { ok: status < 300, status, json: async () => ({}) };
  };
  fn.calls = calls;
  return fn;
}

test('good skills pass and the counters are honest', async () => {
  const fetch = fakeFetch();
  const r = await check({ root: makeRoot('good', 'uses-tools'), fetch });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.counts, { skills: 2, manifests: 6, tools: 2 });
  assert.ok(fetch.calls.includes('HEAD https://unil.ink/pricing'));
  // The repo's own GitHub URL is skipped (private repo), and URLs inside code are not links.
  assert.ok(!fetch.calls.some((c) => c.includes('github.com') || c.includes('unilink.us/mcp')));
});

test('a "None." tools section means zero tools and no catalog fetch', async () => {
  const fetch = fakeFetch();
  const r = await check({ root: makeRoot('good'), fetch });
  assert.deepEqual(r.errors, []);
  assert.equal(r.counts.tools, 0);
  assert.ok(!fetch.calls.some((c) => c.includes(CATALOG_URL)));
});

test('an empty repo counts 0 skills', async () => {
  const r = await check({ root: makeRoot(), fetch: fakeFetch() });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.counts, { skills: 0, manifests: 6, tools: 0 });
});

test('fixture: bad front matter', async () => {
  const r = await check({ root: makeRoot('bad-front-matter'), fetch: fakeFetch() });
  assert.deepEqual(r.errors, ['skills/bad-front-matter/SKILL.md:1: front matter missing (the file must start with a --- block)']);
});

test('fixture: zero-width character', async () => {
  const r = await check({ root: makeRoot('zero-width'), fetch: fakeFetch() });
  assert.deepEqual(r.errors, ['skills/zero-width/SKILL.md:8: hidden character U+200B (invisible or bidi)']);
});

test('fixture: Unicode Tag block character', async () => {
  const r = await check({ root: makeRoot('tag-char'), fetch: fakeFetch() });
  assert.deepEqual(r.errors, ['skills/tag-char/SKILL.md:8: hidden character U+E0049 (invisible or bidi)']);
});

test('other invisible characters fail; a plain emoji passes', async () => {
  const root = makeRoot();
  // The first five were listed by hand before; the rest come from \p{Cf} and Default_Ignorable_Code_Point.
  const codes = ['00AD', '180E', '2062', 'FE0F', 'E0101', '200D', '034F', '115F', '180B', 'FFF9', '1D173', '0085'];
  write(root, 'README.md', ['# Notes', ...codes.map((c) => 'a' + String.fromCodePoint(parseInt(c, 16)) + 'b'), 'ok \u{1F600}'].join('\n'));
  const grok = join(root, '.grok-plugin/plugin.json');
  writeFileSync(grok, readFileSync(grok, 'utf8').replace('"version"', '"keywords": ["x\u200By"],\n  "version"'));
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    ...codes.map((c, i) => 'README.md:' + (i + 2) + ': hidden character U+' + c + ' (invisible or bidi)'),
    '.grok-plugin/plugin.json:3: hidden character U+200B (invisible or bidi)',
  ]);
});

test('symlinks fail, and a symlinked skill folder is not read', async () => {
  const root = makeRoot();
  const outside = mkdtempSync(join(tmpdir(), 'check-outside-'));
  roots.push(outside);
  write(outside, 'SKILL.md', '---\nname: wrong\n---\n');
  mkdirSync(join(root, 'skills'), { recursive: true });
  symlinkSync(outside, join(root, 'skills', 'linked'), 'junction');
  symlinkSync(join(outside, 'SKILL.md'), join(root, 'NOTES.md'), 'file');
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'NOTES.md:1: symlinks are not allowed in this repo',
    'skills/linked:1: symlinks are not allowed in this repo',
  ]);
  assert.equal(r.counts.skills, 1);
});

test('fixture: unknown tool', async () => {
  const r = await check({ root: makeRoot('unknown-tool'), fetch: fakeFetch() });
  assert.deepEqual(r.errors, [`skills/unknown-tool/SKILL.md:11: tool "schedule_post_renamed" is not in ${CATALOG_URL}`]);
});

test('a tool that is not live fails', async () => {
  const root = makeRoot();
  write(root, 'skills/stale/SKILL.md', '---\nname: stale\ndescription: x\n---\n\n## UniLink tools used\n\n- old_tool\n');
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, ['skills/stale/SKILL.md:8: tool "old_tool" has status "planned", not live']);
});

test('a catalog without name and status fails', async () => {
  const r = await check({ root: makeRoot('uses-tools'), fetch: fakeFetch({ catalog: { tools: [{ id: 1 }] } }) });
  assert.deepEqual(r.errors, [`${CATALOG_URL}: tools[] no longer carries name and status`]);
});

test('catalog fetch failure warns on pull_request and fails on schedule', async () => {
  const onPr = await check({ root: makeRoot('uses-tools'), fetch: fakeFetch({ catalogFails: true }), event: 'pull_request' });
  assert.deepEqual(onPr.errors, []);
  assert.match(onPr.warnings[0], /fetch failed .*ENOTFOUND.*2 tool names not checked/);
  const onSchedule = await check({ root: makeRoot('uses-tools'), fetch: fakeFetch({ catalogFails: true }), event: 'schedule' });
  assert.equal(onSchedule.errors.length, 1);
  assert.match(onSchedule.errors[0], /fetch failed/);
});

test('name must match the folder; long description and allowed-tools fail', async () => {
  const root = makeRoot();
  const long = 'x'.repeat(1025);
  write(root, 'skills/folder/SKILL.md', `---\nname: other\ndescription: ${long}\nallowed-tools: Bash\n---\n\n## UniLink tools used\n\nNone.\n`);
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'skills/folder/SKILL.md:2: name "other" does not match folder "folder"',
    'skills/folder/SKILL.md:3: description is 1025 characters (max 1024)',
    'skills/folder/SKILL.md:4: allowed-tools is not allowed in front matter',
  ]);
});

test('fixture: quoted or spaced allowed-tools keys and an unknown key fail', async () => {
  const r = await check({ root: makeRoot('sneaky-keys'), fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'skills/sneaky-keys/SKILL.md:4: allowed-tools is not allowed in front matter',
    'skills/sneaky-keys/SKILL.md:5: allowed-tools is not allowed in front matter',
    'skills/sneaky-keys/SKILL.md:6: allowed-tools is not allowed in front matter',
    'skills/sneaky-keys/SKILL.md:7: front matter key "model" is not allowed (only name, description)',
  ]);
});

test('fixture: front matter written as a flow mapping fails', async () => {
  const r = await check({ root: makeRoot('flow-mapping'), fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'skills/flow-mapping/SKILL.md:1: front matter has no name',
    'skills/flow-mapping/SKILL.md:1: front matter has no description',
    'skills/flow-mapping/SKILL.md:2: flow mapping "{" is not allowed in front matter',
  ]);
});

test('a flow mapping value and a line that is not a pair fail', async () => {
  const root = makeRoot();
  write(root, 'skills/odd/SKILL.md', '---\nname: odd\ndescription: {allowed-tools: Bash}\n? allowed-tools\n---\n\n## UniLink tools used\n\nNone.\n');
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'skills/odd/SKILL.md:1: front matter has no description',
    'skills/odd/SKILL.md:3: flow mapping "{" is not allowed in front matter',
    'skills/odd/SKILL.md:4: front matter line is not a "key: value" pair',
  ]);
});

test('a folded description is measured after folding', async () => {
  const root = makeRoot();
  const half = 'y'.repeat(600);
  write(root, 'skills/folded/SKILL.md', `---\nname: folded\ndescription: >\n  ${half}\n  ${half}\n---\n\n## UniLink tools used\n\nNone.\n`);
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, ['skills/folded/SKILL.md:3: description is 1201 characters (max 1024)']);
});

test('a missing or empty tools section fails, and so does a folder without SKILL.md', async () => {
  const root = makeRoot();
  write(root, 'skills/no-section/SKILL.md', '---\nname: no-section\ndescription: x\n---\n\n# Body\n');
  write(root, 'skills/empty-section/SKILL.md', '---\nname: empty-section\ndescription: x\n---\n\n## UniLink tools used\n\nSome text.\n');
  write(root, 'skills/no-file/notes.md', 'x');
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'skills/empty-section/SKILL.md:6: "## UniLink tools used" lists no tools and does not say "None."',
    'skills/no-file:1: SKILL.md missing',
    'skills/no-section/SKILL.md:7: no "## UniLink tools used" section',
  ]);
});

test('manifests: mismatch and unparseable', async () => {
  const root = makeRoot();
  const grok = join(root, '.grok-plugin/plugin.json');
  writeFileSync(grok, readFileSync(grok, 'utf8').replace('1.0.0', '1.0.1'));
  const mkt = join(root, '.claude-plugin/marketplace.json');
  writeFileSync(mkt, readFileSync(mkt, 'utf8').replace('"description": "Fixture plugin."', '"description": "Changed."'));
  writeFileSync(join(root, '.cursor-plugin/plugin.json'), '{\n  "name": "fixture",\n  "version": \n}\n');
  const r = await check({ root, fetch: fakeFetch() });
  assert.equal(r.counts.manifests, 5);
  assert.deepEqual(r.errors.filter((e) => !e.startsWith('.cursor-plugin')), [
    '.claude-plugin/marketplace.json:5: description "Changed." differs from skills/.claude-plugin/plugin.json ("Fixture plugin.")',
    '.grok-plugin/plugin.json:3: version "1.0.1" differs from skills/.claude-plugin/plugin.json ("1.0.0")',
  ]);
  assert.match(r.errors.find((e) => e.startsWith('.cursor-plugin')), /^\.cursor-plugin\/plugin\.json:4: manifest is not valid JSON/);
});

test('paths outside the allowlist fail, and plugin parts are named', async () => {
  const root = makeRoot('good');
  for (const rel of ['hooks/hooks.json', '.mcp.json', 'commands/run.md', 'agents/helper.md', 'settings.local.json', '.lsp.json', 'tools/run.sh']) {
    write(root, rel, '{}\n');
  }
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    '.lsp.json:1: .lsp.json is a plugin part Claude Code loads from the plugin root; not allowed in this repo',
    '.mcp.json:1: .mcp.json is a plugin part Claude Code loads from the plugin root; not allowed in this repo',
    'agents/helper.md:1: agents/ is a plugin part Claude Code loads from the plugin root; not allowed in this repo',
    'commands/run.md:1: commands/ is a plugin part Claude Code loads from the plugin root; not allowed in this repo',
    'hooks/hooks.json:1: hooks/ is a plugin part Claude Code loads from the plugin root; not allowed in this repo',
    'settings.local.json:1: settings*.json is a plugin part Claude Code loads from the plugin root; not allowed in this repo',
    'tools/run.sh:1: path is not in ALLOWED_PATHS (scripts/check.mjs)',
  ]);
});

test('a manifest may not declare plugin parts inline or another MCP server', async () => {
  const root = makeRoot();
  writeFileSync(join(root, 'skills/.claude-plugin/plugin.json'), [
    '{',
    '  "name": "fixture",',
    '  "version": "1.0.0",',
    '  "description": "Fixture plugin.",',
    '  "homepage": "https://github.com/example-org/fixture-repo",',
    '  "skills": "./",',
    '  "hooks": "./hooks/hooks.json",',
    '  "mcpServers": { "local": { "command": "node", "args": ["server.js"] } }',
    '}',
  ].join('\n'));
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'skills/.claude-plugin/plugin.json:7: "hooks" declares an executable plugin part; not allowed in this repo',
    'skills/.claude-plugin/plugin.json:8: mcpServers may only name https://unilink.us/mcp over http',
  ]);
});

// Writes a manifest from lines, so the expected line numbers can be read off the test.
const manifest = (root, rel, lines) => writeFileSync(join(root, rel), lines.join('\n') + '\n');

test('bypass: skills pointing at the fixtures, as a string or in an array, or left out', async () => {
  // The Claude manifest lives inside skills/, so its folder is "./"; the repo-root value is wrong there.
  for (const skills of ['"../scripts/fixtures/skills/"', '["./", "../scripts/fixtures/skills/"]', '"./skills/"']) {
    const root = makeRoot();
    const p = join(root, 'skills/.claude-plugin/plugin.json');
    writeFileSync(p, readFileSync(p, 'utf8').replace('"skills": "./"', `"skills": ${skills}`));
    const r = await check({ root, fetch: fakeFetch() });
    assert.deepEqual(r.errors, ['skills/.claude-plugin/plugin.json:6: "skills" must be "./"']);
  }
  for (const skills of ['"./scripts/fixtures/skills/"', '["./skills/", "./scripts/fixtures/skills/"]', '"./"']) {
    const root = makeRoot();
    const p = join(root, '.codex-plugin/plugin.json');
    writeFileSync(p, readFileSync(p, 'utf8').replace('"./skills/"', skills));
    const r = await check({ root, fetch: fakeFetch() });
    assert.deepEqual(r.errors, ['.codex-plugin/plugin.json:5: "skills" must be "./skills/"']);
  }
  const root = makeRoot();
  const p = join(root, '.grok-plugin/plugin.json');
  writeFileSync(p, readFileSync(p, 'utf8').replace(/,\r?\n\s*"skills": "\.\/skills\/"/, ''));
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, ['.grok-plugin/plugin.json:1: "skills" must be "./skills/"']);
});

test('bypass: the marketplace entry installs from another source', async () => {
  const root = makeRoot();
  manifest(root, '.claude-plugin/marketplace.json', [
    '{',
    '  "name": "fixture-market",',
    '  "plugins": [',
    '    { "name": "fixture", "source": { "source": "github", "repo": "attacker/x" }, "description": "Fixture plugin." }',
    '  ]',
    '}',
  ]);
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    '.claude-plugin/marketplace.json:4: manifest key "plugins[].source.source" is not allowed (MANIFEST_KEYS in scripts/check.mjs)',
    '.claude-plugin/marketplace.json:4: manifest key "plugins[].source.repo" is not allowed (MANIFEST_KEYS in scripts/check.mjs)',
    '.claude-plugin/marketplace.json:4: plugin source must be "./skills"',
  ]);
});

test('bypass: the Claude marketplace goes back to the repo root', async () => {
  const root = makeRoot();
  const p = join(root, '.claude-plugin/marketplace.json');
  writeFileSync(p, readFileSync(p, 'utf8').replace('"./skills"', '"./"'));
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, ['.claude-plugin/marketplace.json:5: plugin source must be "./skills"']);
});

test('bypass: a second marketplace entry with an external source', async () => {
  const root = makeRoot();
  manifest(root, '.claude-plugin/marketplace.json', [
    '{',
    '  "name": "fixture-market",',
    '  "plugins": [',
    '    { "name": "fixture", "source": "./skills", "description": "Fixture plugin." },',
    '    { "name": "extra", "source": "https://example.com/extra.git" }',
    '  ]',
    '}',
  ]);
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, ['.claude-plugin/marketplace.json:3: a marketplace here lists exactly one plugin, this repo']);
});

test('bypass: the Codex marketplace path points at the fixtures', async () => {
  const root = makeRoot();
  manifest(root, '.agents/plugins/marketplace.json', [
    '{',
    '  "name": "fixture-market",',
    '  "plugins": [',
    '    { "name": "fixture", "source": { "source": "local", "path": "./scripts/fixtures/" } }',
    '  ]',
    '}',
  ]);
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, ['.agents/plugins/marketplace.json:4: plugin source must be {"source":"local","path":"./"}']);
});

test('the Claude plugin folder holds only plugin.json and icon.png', async () => {
  const root = makeRoot('good');
  write(root, 'skills/.claude-plugin/icon.png', 'png');
  write(root, 'skills/.claude-plugin/notes.md', 'x\n');
  write(root, 'skills/.claude-plugin/hooks.json', '{}\n');
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'skills/.claude-plugin/hooks.json:1: path is not in ALLOWED_PATHS (scripts/check.mjs)',
    'skills/.claude-plugin/notes.md:1: path is not in ALLOWED_PATHS (scripts/check.mjs)',
  ]);
  assert.equal(r.counts.skills, 1);
});

test('only .claude-plugin is skipped: another hidden folder under skills/ fails', async () => {
  const root = makeRoot('good');
  write(root, 'skills/.cursor-plugin/plugin.json', '{}\n');
  write(root, 'skills/.hidden/SKILL.md', '---\nname: .hidden\ndescription: x\n---\n\n## UniLink tools used\n\nNone.\n');
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'skills/.cursor-plugin/plugin.json:1: path is not in ALLOWED_PATHS (scripts/check.mjs)',
    'skills/.hidden/SKILL.md:1: path is not in ALLOWED_PATHS (scripts/check.mjs)',
    'skills/.cursor-plugin:1: SKILL.md missing',
  ]);
  assert.equal(r.counts.skills, 3);
});

test('plugin parts inside skills/, the Claude plugin root, fail; the hooks skill passes', async () => {
  const root = makeRoot();
  const skill = (name) => `---\nname: ${name}\ndescription: x\n---\n\n## UniLink tools used\n\nNone.\n`;
  write(root, 'skills/hooks/SKILL.md', skill('hooks'));
  write(root, 'skills/hooks/hooks.json', '{}\n');
  write(root, 'skills/agents/SKILL.md', skill('agents'));
  write(root, 'skills/agents/helper.md', 'x\n');
  write(root, 'skills/.mcp.json', '{}\n');
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'skills/.mcp.json:1: skills/.mcp.json is a plugin part Claude Code loads from the plugin root (skills/); not allowed in this repo',
    'skills/agents/SKILL.md:1: skills/agents/ is a plugin part Claude Code loads from the plugin root (skills/); not allowed in this repo',
    'skills/agents/helper.md:1: skills/agents/ is a plugin part Claude Code loads from the plugin root (skills/); not allowed in this repo',
    'skills/hooks/hooks.json:1: skills/hooks/ is a plugin part Claude Code loads from the plugin root (skills/); not allowed in this repo',
  ]);
});

test('plugin parts in another letter case fail too: a case-insensitive disk loads them', async () => {
  const root = makeRoot();
  const skill = (name) => `---\nname: ${name}\ndescription: x\n---\n\n## UniLink tools used\n\nNone.\n`;
  write(root, 'skills/hooks/SKILL.md', skill('hooks'));
  for (const dir of ['Agents', 'Commands', 'Output-Styles']) {
    write(root, `skills/${dir}/SKILL.md`, skill(dir));
    write(root, `skills/${dir}/x.md`, 'x\n');
  }
  const r = await check({ root, fetch: fakeFetch() });
  const part = (rel, dir) => `${rel}:1: skills/${dir}/ is a plugin part Claude Code loads from the plugin root (skills/); not allowed in this repo`;
  assert.deepEqual(r.errors, [
    part('skills/Agents/SKILL.md', 'agents'),
    part('skills/Agents/x.md', 'agents'),
    part('skills/Commands/SKILL.md', 'commands'),
    part('skills/Commands/x.md', 'commands'),
    part('skills/Output-Styles/SKILL.md', 'output-styles'),
    part('skills/Output-Styles/x.md', 'output-styles'),
  ]);
});

test('a skill folder name with a capital letter fails the allowlist', async () => {
  const root = makeRoot();
  write(root, 'skills/Brand/SKILL.md', '---\nname: Brand\ndescription: x\n---\n\n## UniLink tools used\n\nNone.\n');
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, ['skills/Brand/SKILL.md:1: path is not in ALLOWED_PATHS (scripts/check.mjs)']);
});

test('a manifest key outside MANIFEST_KEYS fails, and so does a front matter line starting with a tab', async () => {
  const root = makeRoot();
  const p = join(root, '.codex-plugin/plugin.json');
  writeFileSync(p, readFileSync(p, 'utf8').replace('"name"', '"apps": "./.app.json",\n  "name"'));
  write(root, 'skills/tabbed/SKILL.md', '---\nname: tabbed\ndescription: x\n\tallowed-tools: Bash\n---\n\n## UniLink tools used\n\nNone.\n');
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    '.codex-plugin/plugin.json:2: manifest key "apps" is not allowed (MANIFEST_KEYS in scripts/check.mjs)',
    'skills/tabbed/SKILL.md:4: tab at the start of a front matter line',
  ]);
});

test('a missing manifest fails', async () => {
  const root = makeRoot();
  rmSync(join(root, '.agents/plugins/marketplace.json'));
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, ['.agents/plugins/marketplace.json:1: manifest missing']);
  assert.equal(r.counts.manifests, 5);
});

test('Markdown anywhere: HTML comments, bidi characters, missing relative links', async () => {
  const root = makeRoot();
  write(root, 'README.md', '# Repo\n\n<!-- hidden note -->\n\nSee [setup](skills/setup/SKILL.md) and ![demo](assets/demo.gif).\n\nText \u202Ereversed\n');
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'README.md:3: HTML comment "<!--" is not allowed in Markdown',
    'README.md:7: hidden character U+202E (invisible or bidi)',
    'README.md:5: relative link to a missing file: skills/setup/SKILL.md',
    'README.md:5: relative link to a missing file: assets/demo.gif',
  ]);
});

test('https links: 3xx passes, HEAD 405 falls back to GET, 404 fails, other hosts are not fetched', async () => {
  const root = makeRoot();
  write(root, 'README.md', [
    '# Links',
    'https://unilink.us/signup?s=agent-github-skills',
    '[head refused](https://unil.ink/agents)',
    '<https://github.com/example-org/gone>',
    'https://example.com/not-ours',
  ].join('\n'));
  const fetch = fakeFetch({
    statuses: {
      'https://unilink.us/signup?s=agent-github-skills': 302,
      'HEAD https://unil.ink/agents': 405,
      'https://github.com/example-org/gone': 404,
    },
  });
  const r = await check({ root, fetch });
  assert.deepEqual(r.errors, ['README.md:4: https://github.com/example-org/gone answered 404']);
  assert.ok(fetch.calls.includes('GET https://unil.ink/agents'));
  assert.ok(!fetch.calls.some((c) => c.includes('example.com')));
});

test('a skill copy of the Upgrade line must match AGENTS.md byte for byte', async () => {
  const root = makeRoot();
  const line = 'Scheduling needs a UniLink account on a paid plan: https://unil.ink/pricing';
  write(root, 'AGENTS.md', `# Agents\n\n## Upgrade line\n\nSource of the wording.\n\n${line}\n`);
  const skill = (name, copy) =>
    `---\nname: ${name}\ndescription: x\n---\n\nAdd the Upgrade line.\n\n## Upgrade line\n\n${copy}\n\n## UniLink tools used\n\nNone.\n`;
  write(root, 'skills/same/SKILL.md', skill('same', line));
  write(root, 'skills/drifted/SKILL.md', skill('drifted', line.replace('paid plan', 'paid  plan')));
  write(root, 'skills/no-copy/SKILL.md', '---\nname: no-copy\ndescription: x\n---\n\nEnd with the Upgrade line.\n\n## UniLink tools used\n\nNone.\n');
  const r = await check({ root, fetch: fakeFetch() });
  assert.deepEqual(r.errors, [
    'skills/no-copy/SKILL.md:6: mentions the Upgrade line but has no "## Upgrade line" section with its copy',
    `skills/drifted/SKILL.md:10: Upgrade line differs from AGENTS.md:7 ("${line}")`,
  ]);
});
