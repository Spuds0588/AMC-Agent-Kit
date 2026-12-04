#!/usr/bin/env node
/*
 * tools/init-workspace.mjs — deterministic workspace scaffolding
 * amc-agent-kit v0.1.0-experimental
 *
 *   node tools/init-workspace.mjs                 # scaffold ./workspace/
 *   node tools/init-workspace.mjs --root <dir>    # scaffold <dir>/workspace/
 *   node tools/init-workspace.mjs --migrate       # add keys a newer kit introduced
 *   node tools/init-workspace.mjs --dry-run       # report, write nothing
 *
 * Why this exists: the blueprint says `workspace/` is "created locally by
 * /setup". If an agent hand-writes eight state files against a schema that
 * every other skill trusts, one typo becomes a silent `role: undefined` and
 * the AIR role lock has nothing to lock against. This script is the single
 * place that shape is produced, and it is idempotent.
 *
 * Two guarantees, both enforced in code rather than in prose:
 *   1. It never overwrites an existing file. Not the profile, and especially
 *      not portal-playbook.md, which is the most expensive artifact in an
 *      install and cannot be regenerated.
 *   2. It never writes a credential, and it never invents a role. Unknown
 *      state is left unknown so a human resolves it.
 *
 * Dependency-free: node:fs, node:path, node:url only.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT_VERSION = '0.1.0-experimental';

/*
 * Keys beginning with `_` or `$` are commentary for maintainers, not state.
 * The templates keep the explanation; the live workspace keeps only data, so a
 * skill reading a live file never has to skip documentation keys.
 */
function isMetaKey(key) {
  return key.startsWith('_') || key.startsWith('$');
}

function usage() {
  return [
    'amc-agent-kit — workspace scaffolding',
    '',
    '  node tools/init-workspace.mjs [options]',
    '',
    'Options:',
    '  --root <dir>   install root; workspace/ is created inside it (default: kit root)',
    '  --migrate      add fields introduced by a newer kit version, never overwrite values',
    '  --dry-run      report planned actions without writing anything',
    '  --help, -h     show this text',
    '',
    'Exit codes: 0 success, 1 error.'
  ].join('\n');
}

function parseArgs(argv) {
  const out = { root: KIT_ROOT, migrate: false, dryRun: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--root') {
      const value = argv[i + 1];
      if (!value) throw new Error('--root needs a directory');
      out.root = path.resolve(value);
      i += 1;
    } else if (arg === '--migrate') out.migrate = true;
    else if (arg === '--dry-run') out.dryRun = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return out;
}

let OPTIONS;
let WORKSPACE;
let RUN_ID;

const stats = { created: 0, kept: 0, wouldCreate: 0, addedKeys: 0, dirs: 0 };

function log(event, message, detail) {
  let line = `[AMC-KIT][${RUN_ID}][GLOBAL][${event}] ${message}`;
  if (detail) line += ` | detail=${detail}`;
  console.log(line);
}

function rel(absPath) {
  const relative = path.relative(OPTIONS.root, absPath);
  return relative || '.';
}

function ensureDir(absPath, label) {
  if (fs.existsSync(absPath)) return false;
  if (OPTIONS.dryRun) {
    stats.wouldCreate += 1;
    log('DRY_RUN', 'would create directory', label || rel(absPath));
    return false;
  }
  fs.mkdirSync(absPath, { recursive: true });
  stats.dirs += 1;
  log('STEP', 'created directory', label || rel(absPath));
  return true;
}

function writeIfAbsent(absPath, content, label) {
  if (fs.existsSync(absPath)) {
    stats.kept += 1;
    log('STEP', 'kept existing file', label || rel(absPath));
    return false;
  }
  if (OPTIONS.dryRun) {
    stats.wouldCreate += 1;
    log('DRY_RUN', 'would create file', label || rel(absPath));
    return false;
  }
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, content, 'utf8');
  stats.created += 1;
  log('STEP', 'created file', label || rel(absPath));
  return true;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function stripTemplateMeta(doc) {
  for (const key of Object.keys(doc)) {
    if (isMetaKey(key)) delete doc[key];
  }
  return doc;
}

function serialize(doc) {
  return `${JSON.stringify(doc, null, 2)}\n`;
}

function loadTemplate(relativePath) {
  const abs = path.join(KIT_ROOT, relativePath);
  if (!fs.existsSync(abs)) throw new Error(`kit is incomplete: missing ${relativePath}`);
  return JSON.parse(fs.readFileSync(abs, 'utf8'));
}

/*
 * Adds keys that exist in the template but not in the live file. Existing
 * values are never touched, arrays are treated as leaves, and nothing is
 * removed: a field the user deliberately deleted stays deleted unless the
 * template has it and they deleted it by accident — in which case they can
 * delete it again, which is the safe direction.
 */
function addMissingKeys(target, defaults, prefix, added) {
  for (const [key, value] of Object.entries(defaults)) {
    if (isMetaKey(key)) continue;
    if (!(key in target)) {
      target[key] = clone(value);
      added.push(`${prefix}${key}`);
      continue;
    }
    if (isPlainObject(value) && isPlainObject(target[key])) {
      addMissingKeys(target[key], value, `${prefix}${key}.`, added);
    }
  }
  return target;
}

/* ---------- file contents ---------- */

function buildProfile() {
  const doc = stripTemplateMeta(loadTemplate('templates/ops-profile.template.json'));
  doc.kit_version = KIT_VERSION;
  doc.profile_created = new Date().toISOString();
  doc.profile_updated = doc.profile_created;
  /* dry_run must never be scaffolded off, whatever the template says. */
  doc.dry_run = true;
  return doc;
}

function buildJobs() {
  const doc = stripTemplateMeta(loadTemplate('templates/jobs.template.json'));
  doc.kit_version = KIT_VERSION;
  doc.runs = [];
  doc.jobs = [];
  doc.counters = { queued: 0, handed_off: 0, completed: 0, failed: 0 };
  return doc;
}

function buildBids() {
  const doc = stripTemplateMeta(loadTemplate('templates/bids.template.json'));
  doc.kit_version = KIT_VERSION;
  doc.windows = [];
  return doc;
}

function buildPanel() {
  const doc = stripTemplateMeta(loadTemplate('templates/panel.template.json'));
  doc.kit_version = KIT_VERSION;
  doc.updated_at = new Date().toISOString();
  doc.appraisers = [];
  return doc;
}

function buildDoNotContact() {
  return {
    kit_version: KIT_VERSION,
    _readme:
      'Permanent opt-out registry (AGENTS.md §6.5). Checked before every Email/SMS, across all orders ' +
      'and channels. An entry is only removed by the contact reversing it themselves.',
    updated_at: null,
    contacts: []
  };
}

function buildActionQueue() {
  return [
    '# action-queue.md — human handoffs',
    '',
    'Newest first. Every entry is a job that is `HANDED_OFF` in `jobs.json` and needs a person,',
    'not another agent attempt. `/escalate` appends here; clear an entry by doing the thing and',
    'marking the job `COMPLETED`.',
    '',
    'Format per entry:',
    '',
    '```text',
    '## JOB-0001 · ORD-1042 · 2026-12-04 14:20',
    '**Order:** ORD-1042 — {street address}',
    '**Blocked on:** {what stopped it, in one line}',
    '**Tried:** {what the agent already did, so nobody repeats it}',
    '**Do this:** {exact click path from portal-playbook.md}',
    '**Done looks like:** {the observable end state}',
    '```',
    '',
    '---',
    '',
    '_(no open handoffs)_',
    ''
  ].join('\n');
}

function buildWorkspaceReadme() {
  return [
    '# workspace/ — your data, not the kit\'s',
    '',
    'Everything in this folder belongs to you. Kit files (`AGENTS.md`, `SKILLS.md`, `TOOLS.md`,',
    '`portals/`, `tools/`, `templates/`, `vendor/`, `docs/`) are replaced on upgrade; this folder is not.',
    '',
    '| File | What it holds |',
    '|---|---|',
    '| `ops-profile.json` | role, hours, nudges, channels, `dry_run` |',
    '| `portal-playbook.md` | your trained portal map — the most valuable file here |',
    '| `panel.json` | optional local appraiser panel |',
    '| `jobs.json` | job ledger: `QUEUED` / `HANDED_OFF` / `COMPLETED` / `FAILED` |',
    '| `bids.json` | open bid windows and objective scores (`AMC_COORDINATOR` only) |',
    '| `do-not-contact.json` | permanent opt-outs, honored across all orders |',
    '| `action-queue.md` | human handoffs, newest first |',
    '| `orders/active/` | one JSON per live order |',
    '| `orders/archive/YYYY-MM/` | closed orders, with codes redacted on archive |',
    '| `logs/audit-YYYY-MM.jsonl` | append-only audit trail |',
    '',
    'This folder is git-ignored. Never commit it, never sync it to a shared drive, and back it up',
    'somewhere you trust — it is effectively your desk\'s operational record.',
    '',
    'Never put a password, API key, session token, or MFA code in here. The kit will not ask for one.',
    ''
  ].join('\n');
}

/* ---------- main ---------- */

function scaffold() {
  ensureDir(WORKSPACE, 'workspace/');
  ensureDir(path.join(WORKSPACE, 'orders'), 'workspace/orders/');
  ensureDir(path.join(WORKSPACE, 'orders', 'active'), 'workspace/orders/active/');
  ensureDir(path.join(WORKSPACE, 'orders', 'archive'), 'workspace/orders/archive/');
  ensureDir(path.join(WORKSPACE, 'logs'), 'workspace/logs/');

  writeIfAbsent(path.join(WORKSPACE, 'README.md'), buildWorkspaceReadme(), 'workspace/README.md');
  writeIfAbsent(
    path.join(WORKSPACE, 'ops-profile.json'),
    serialize(buildProfile()),
    'workspace/ops-profile.json'
  );
  writeIfAbsent(
    path.join(WORKSPACE, 'portal-playbook.md'),
    fs.readFileSync(path.join(KIT_ROOT, 'portals', 'portal-playbook.template.md'), 'utf8'),
    'workspace/portal-playbook.md'
  );
  writeIfAbsent(path.join(WORKSPACE, 'panel.json'), serialize(buildPanel()), 'workspace/panel.json');
  writeIfAbsent(path.join(WORKSPACE, 'jobs.json'), serialize(buildJobs()), 'workspace/jobs.json');
  writeIfAbsent(path.join(WORKSPACE, 'bids.json'), serialize(buildBids()), 'workspace/bids.json');
  writeIfAbsent(
    path.join(WORKSPACE, 'do-not-contact.json'),
    serialize(buildDoNotContact()),
    'workspace/do-not-contact.json'
  );
  writeIfAbsent(path.join(WORKSPACE, 'action-queue.md'), buildActionQueue(), 'workspace/action-queue.md');
}

const MIGRATABLE = [
  { file: 'ops-profile.json', template: 'templates/ops-profile.template.json' },
  { file: 'jobs.json', template: 'templates/jobs.template.json' },
  { file: 'bids.json', template: 'templates/bids.template.json' },
  { file: 'panel.json', template: 'templates/panel.template.json' },
  { file: 'do-not-contact.json', template: null }
];

function migrate() {
  for (const entry of MIGRATABLE) {
    const abs = path.join(WORKSPACE, entry.file);
    if (!fs.existsSync(abs)) {
      log('STEP', 'absent, will scaffold instead', `workspace/${entry.file}`);
      continue;
    }
    if (!entry.template) continue;

    let live;
    try {
      live = JSON.parse(fs.readFileSync(abs, 'utf8'));
    } catch (err) {
      log('STUCK', 'not valid JSON, left untouched', `workspace/${entry.file}`);
      console.error(`  ${entry.file}: ${err.message}`);
      continue;
    }

    const defaults = stripTemplateMeta(loadTemplate(entry.template));
    const added = [];
    addMissingKeys(live, defaults, '', added);

    if (!added.length) {
      log('STEP', 'already current', `workspace/${entry.file}`);
      continue;
    }
    stats.addedKeys += added.length;
    if (OPTIONS.dryRun) {
      log('DRY_RUN', 'would add fields', `file=${entry.file} count=${added.length} keys=${added.join(',')}`);
      continue;
    }
    fs.writeFileSync(abs, serialize(live), 'utf8');
    log('STEP', 'added fields', `file=${entry.file} count=${added.length} keys=${added.join(',')}`);
  }

  /* portal-playbook.md is never migrated, only created when missing. A
   * regenerate would destroy the trained selectors that cost a human 20
   * minutes to produce, so the script cannot do it even on request. */
  if (!fs.existsSync(path.join(WORKSPACE, 'portal-playbook.md'))) {
    writeIfAbsent(
      path.join(WORKSPACE, 'portal-playbook.md'),
      fs.readFileSync(path.join(KIT_ROOT, 'portals', 'portal-playbook.template.md'), 'utf8'),
      'workspace/portal-playbook.md'
    );
  } else {
    stats.kept += 1;
    log('STEP', 'left portal playbook untouched', 'workspace/portal-playbook.md');
  }
}

function main() {
  OPTIONS = parseArgs(process.argv.slice(2));
  if (OPTIONS.help) {
    console.log(usage());
    return 0;
  }

  const now = new Date();
  const stamp =
    now.getFullYear().toString() +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0') +
    '-' +
    String(now.getHours()).padStart(2, '0') +
    String(now.getMinutes()).padStart(2, '0') +
    String(now.getSeconds()).padStart(2, '0');
  RUN_ID = `RUN-${stamp}`;
  WORKSPACE = path.join(OPTIONS.root, 'workspace');

  if (OPTIONS.root === path.parse(OPTIONS.root).root) {
    throw new Error('refusing to scaffold at a filesystem root; pass a real install directory');
  }
  if (fs.existsSync(WORKSPACE) && !fs.statSync(WORKSPACE).isDirectory()) {
    throw new Error(`${WORKSPACE} exists and is not a directory`);
  }

  log('START', OPTIONS.migrate ? 'migrating workspace' : 'scaffolding workspace', `root=${OPTIONS.root}`);
  if (OPTIONS.dryRun) log('DRY_RUN', 'no files will be written');

  /*
   * Migrate existing files, then scaffold anything absent. Scaffolding writes
   * a complete file from the template, so a second migrate pass would only
   * re-read and re-log work that is already done.
   */
  if (OPTIONS.migrate) migrate();
  scaffold();

  log(
    'FINISHED',
    'workspace ready',
    `created=${stats.created} kept=${stats.kept} added_keys=${stats.addedKeys} dirs=${stats.dirs}` +
      (OPTIONS.dryRun ? ` would_create=${stats.wouldCreate}` : '')
  );

  if (!OPTIONS.dryRun) {
    const profile = path.join(WORKSPACE, 'ops-profile.json');
    let role = 'unset';
    try {
      role = JSON.parse(fs.readFileSync(profile, 'utf8')).role || 'unset';
    } catch (err) {
      role = 'unreadable';
    }
    console.log('');
    console.log(`  workspace: ${rel(WORKSPACE)}`);
    console.log(`  role:      ${role}`);
    console.log('  dry_run:   true (stays true until the first sweep reads correctly)');
    console.log('');
    console.log('  Next: run /setup to fill in ops-profile.json, then /train against your portal.');
    console.log('  Nothing here sends, clicks, or phones home.');
    console.log('');
  }
  return 0;
}

try {
  process.exitCode = main();
} catch (err) {
  console.error(`[AMC-KIT][GLOBAL][STUCK] ${err && err.message ? err.message : err}`);
  process.exitCode = 1;
}
