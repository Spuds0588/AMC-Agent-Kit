#!/usr/bin/env node
/*
 * tests/verify.mjs — dependency-free verification for amc-agent-kit
 *
 *   node tests/verify.mjs
 *
 * What this proves, and what it deliberately does not:
 *   - every JSON template parses and carries the keys the skills depend on
 *   - no template ships a real-looking email, phone number, or AIR-toxic field
 *   - the AIR field guard actually throws (the guardrail is in code, not prose)
 *   - the schedule-link codec round-trips and rejects unknown/forbidden keys
 *   - the DOM extractors parse a synthetic table and never read a password field
 *   - the HTML pages are genuinely zero-CDN and every local asset resolves
 *   - every relative Markdown link resolves
 *   - /workspace/ is git-ignored
 *
 * It cannot test a real AMC portal. Nothing here replaces `/setup train` against a
 * live portal; see README "Honest limitations".
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

let passed = 0;
const failures = [];
const sectionTotals = {};

let currentSection = 'general';

function section(name) {
  currentSection = name;
  if (!sectionTotals[name]) sectionTotals[name] = 0;
}

function check(name, fn) {
  try {
    fn();
    passed += 1;
    sectionTotals[currentSection] += 1;
  } catch (err) {
    failures.push({ section: currentSection, name, message: err && err.message ? err.message : String(err) });
  }
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function exists(rel) {
  return fs.existsSync(path.join(ROOT, rel));
}

function loadScript(rel) {
  const source = read(rel);
  const sandbox = { console: { log() {} }, module: { exports: {} } };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: rel });
  return sandbox;
}

function json(rel) {
  return JSON.parse(read(rel));
}

/* WCAG 2.x relative luminance and contrast ratio. Pure arithmetic over the
 * palette in index.html: this checks the colours the page declares, not the
 * pixels a browser painted. */
function luminance(hex) {
  const full = hex.replace('#', '').replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3');
  const [r, g, b] = full.match(/../g).map((pair) => {
    const v = parseInt(pair, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fg, bg) {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

function landingTokens() {
  const block = read('index.html').match(/:root\s*\{([\s\S]*?)\}/);
  if (!block) throw new Error('index.html lost its :root palette');
  const tokens = {};
  for (const m of block[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,6})/g)) tokens[m[1]] = m[2];
  return tokens;
}

/* ------------------------------------------------------------------ */
section('manifest');

const MANIFEST = [
  'README.md',
  'AGENTS.md',
  'SKILLS.md',
  'TOOLS.md',
  'todo.md',
  'history.md',
  'AUDIT.md',
  '.gitignore',
  'package.json',
  'index.html',
  'llms.txt',
  'robots.txt',
  'sitemap.xml',
  '.github/workflows/pages.yml',
  '.github/workflows/ci.yml',
  'portals/train-my-portal.md',
  'portals/portal-playbook.template.md',
  'tools/dom-extractors.js',
  'tools/init-workspace.mjs',
  'templates/ops-profile.template.json',
  'templates/order-state.template.json',
  'templates/bids.template.json',
  'templates/jobs.template.json',
  'templates/panel.template.json',
  'templates/outreach-scripts.md',
  'templates/operator-composer.html',
  'docs/schedule.html',
  'vendor/maillayer.js',
  'tests/verify.mjs'
];

for (const rel of MANIFEST) {
  check(`exists: ${rel}`, () => {
    if (!exists(rel)) throw new Error('missing file');
  });
}

check('package.json declares the test script', () => {
  const pkg = json('package.json');
  if (pkg.scripts?.test !== 'node tests/verify.mjs') throw new Error('scripts.test is not wired');
  if (pkg.version !== '0.1.0-experimental') throw new Error('version drifted from the release tag');
});

/* ------------------------------------------------------------------ */
section('json templates');

const REQUIRED_KEYS = {
  'templates/ops-profile.template.json': [
    'role', 'dry_run', 'operator', 'business_hours', 'nudge_policy', 'bidding', 'notifications', 'scheduling'
  ],
  'templates/order-state.template.json': [
    'order_id', 'portal', 'property', 'access_contact', 'client', 'appraiser',
    'stage', 'milestones', 'precheck', 'access_details', 'intent_log'
  ],
  'templates/bids.template.json': ['windows'],
  'templates/jobs.template.json': ['runs', 'jobs', 'counters'],
  'templates/panel.template.json': ['appraisers']
};

for (const [rel, keys] of Object.entries(REQUIRED_KEYS)) {
  check(`parses and is shaped: ${rel}`, () => {
    const doc = json(rel);
    for (const key of keys) {
      if (!(key in doc)) throw new Error(`missing key "${key}"`);
    }
  });
}

check('ops-profile ships with dry_run true', () => {
  const doc = json('templates/ops-profile.template.json');
  if (doc.dry_run !== true) throw new Error('dry_run must default to true');
  if (!['LENDER_PROCESSOR', 'AMC_COORDINATOR'].includes(doc.role)) throw new Error('role default is not a valid mode');
  if (doc.role !== 'LENDER_PROCESSOR') throw new Error('the restrictive role must be the default');
});

check('order-state carries the four scheduling milestones', () => {
  const doc = json('templates/order-state.template.json');
  for (const m of ['acceptance', 'proposal', 'confirmation', 'sync']) {
    if (!doc.milestones[m]) throw new Error(`missing milestone "${m}"`);
  }
  if (!('confirmed_by_appraiser' in doc.milestones.confirmation)) throw new Error('confirmation must track both parties');
  if (!('confirmed_by_access_contact' in doc.milestones.confirmation)) throw new Error('confirmation must track both parties');
});

check('order-state stores no AIR-toxic value fields', () => {
  const raw = read('templates/order-state.template.json').toLowerCase();
  for (const bad of ['"loan_amount"', '"purchase_price"', '"contract_price"', '"ltv"', '"estimated_value"']) {
    if (raw.includes(bad)) throw new Error(`state file must not store ${bad}`);
  }
});

check('job ledger vocabulary is exactly the blueprint\'s three statuses', () => {
  const raw = read('templates/jobs.template.json');
  for (const status of ['QUEUED', 'HANDED_OFF', 'COMPLETED']) {
    if (!raw.includes(status)) throw new Error(`missing status ${status}`);
  }
  if (/"failed"\s*:/.test(raw)) throw new Error('jobs counters carry a fourth status; blueprint scopes three');
  if (/`FAILED` is for tool errors/.test(read('AGENTS.md'))) {
    throw new Error('AGENTS.md still describes FAILED as a job status (it belongs to intent_log records)');
  }
});

check('bid recommendation starts pending human confirmation', () => {
  const doc = json('templates/bids.template.json');
  const status = doc.windows[0].recommendation.status;
  if (status !== 'PENDING_COORDINATOR_CONFIRMATION') throw new Error(`recommendation status is ${status}`);
  if (doc.windows[0].awarded_to !== null) throw new Error('a template must never ship a pre-awarded bid');
});

/* ------------------------------------------------------------------ */
section('pii and air hygiene');

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /\b\d{3}[-.\s)]?\d{3}[-.\s]\d{4}\b/g;
const ALLOWED_DOMAIN = /@example\.(invalid|com)$/i;

for (const rel of Object.keys(REQUIRED_KEYS)) {
  check(`no real contact data in ${rel}`, () => {
    const raw = read(rel);
    const emails = (raw.match(EMAIL_RE) || []).filter((e) => !ALLOWED_DOMAIN.test(e));
    if (emails.length) throw new Error(`email-like value: ${emails[0]}`);
    const phones = raw.match(PHONE_RE) || [];
    if (phones.length) throw new Error(`phone-like value: ${phones[0]}`);
  });
}

check('portal playbook template contains no concrete addresses or codes', () => {
  const raw = read('portals/portal-playbook.template.md');
  const emails = (raw.match(EMAIL_RE) || []).filter((e) => !ALLOWED_DOMAIN.test(e));
  if (emails.length) throw new Error(`email-like value: ${emails[0]}`);
});

/* ------------------------------------------------------------------ */
section('maillayer: air guard');

const mailCtx = loadScript('vendor/maillayer.js');
const MAIL = mailCtx.MAILlayer;

check('maillayer exposes its API', () => {
  for (const fn of [
    'guardAirFields', 'checkAirText', 'buildMailtoLink', 'buildSmsLink', 'buildWebmailLink',
    'buildScheduleLink', 'buildScheduleHash', 'parseScheduleHash', 'buildReplyLinks', 'compose'
  ]) {
    if (typeof MAIL[fn] !== 'function') throw new Error(`missing ${fn}`);
  }
});

check('AIR guard rejects loan_amount / value / contract_price / ltv', () => {
  const cases = [{ loan_amount: 1 }, { value: 'x' }, { contract_price: 400000 }, { LTV: 0.8 }, { loanAmount: 2 }];
  for (const obj of cases) {
    let threw = false;
    try {
      MAIL.guardAirFields(obj);
    } catch (err) {
      threw = err.code === 'AIR_FIELD_BLOCKED';
    }
    if (!threw) throw new Error(`guard allowed ${Object.keys(obj)[0]}`);
  }
});

check('AIR guard reaches nested objects', () => {
  let threw = false;
  try {
    MAIL.guardAirFields({ payload: { meta: { purchase_price: 1 } } });
  } catch (err) {
    threw = err.code === 'AIR_FIELD_BLOCKED';
  }
  if (!threw) throw new Error('nested toxic field was allowed');
});

check('AIR guard allows ordinary operational keys', () => {
  MAIL.guardAirFields({ orderId: 'ORD-1', address: '1 Main St', slots: ['a'], replyTo: 'x@example.invalid' });
});

check('checkAirText flags value language and clears neutral copy', () => {
  const bad = MAIL.checkAirText('Please note the contract price and the LTV before you go.');
  if (bad.ok) throw new Error('failed to flag value language');
  if (!bad.hits.includes('contract price')) throw new Error(`hits were ${JSON.stringify(bad.hits)}`);
  const good = MAIL.checkAirText('The appraiser can do Tuesday 10-12. Does that work?');
  if (!good.ok) throw new Error(`false positive: ${JSON.stringify(good.hits)}`);
});

/* ------------------------------------------------------------------ */
section('maillayer: links');

check('mailto encodes subject and body', () => {
  const url = MAIL.buildMailtoLink({ to: 'a@example.invalid', subject: '[AMC-1] Access', body: 'Hi there & thanks' });
  if (!url.startsWith('mailto:')) throw new Error(url);
  if (!url.includes('subject=%5BAMC-1%5D%20Access')) throw new Error('subject not encoded');
  if (!url.includes('%26')) throw new Error('body ampersand not encoded');
});

check('sms link works with and without a recipient', () => {
  const withTo = MAIL.buildSmsLink({ to: '(555) 010-0100', body: 'hi' });
  if (!withTo.startsWith('sms:5550100100')) throw new Error(withTo);
  const without = MAIL.buildSmsLink({ body: 'hi' });
  if (!without.startsWith('sms:?&body=')) throw new Error(without);
});

check('normalizePhone strips formatting and keeps a leading plus', () => {
  if (MAIL.normalizePhone('(555) 010-0100') !== '5550100100') throw new Error('formatting not stripped');
  if (MAIL.normalizePhone('+1 555 010 0100') !== '+15550100100') throw new Error('plus not preserved');
});

check('schedule link round-trips', () => {
  const slots = ['2026-12-08T10:00/2026-12-08T12:00', '2026-12-09T14:00/2026-12-09T16:00'];
  const link = MAIL.buildScheduleLink({
    base: 'https://example.invalid/docs/schedule.html',
    orderId: 'ORD-1042',
    address: '1841 Alder St',
    slots,
    replyTo: 'coord@example.invalid',
    ts: 1765000000000
  });
  if (!link.startsWith('https://example.invalid/docs/schedule.html#')) throw new Error('fragment not used');
  const parsed = MAIL.parseScheduleHash(link.split('#')[1]);
  if (!parsed) throw new Error('parse returned null');
  if (parsed.orderId !== 'ORD-1042') throw new Error(parsed.orderId);
  if (parsed.address !== '1841 Alder St') throw new Error(parsed.address);
  if (parsed.slots.length !== 2) throw new Error(`slots ${parsed.slots.length}`);
  if (parsed.slots[0].start !== '2026-12-08T10:00') throw new Error('slot start drifted');
  if (parsed.slots[1].end !== '2026-12-09T16:00') throw new Error('slot end drifted');
  if (parsed.replyTo !== 'coord@example.invalid') throw new Error(parsed.replyTo);
  if (parsed.ts !== 1765000000000) throw new Error(`ts ${parsed.ts}`);
});

check('schedule hash rejects keys outside the allowlist', () => {
  let threw = false;
  try {
    MAIL.buildScheduleHash({ orderId: 'ORD-1', clientName: 'Smith' });
  } catch (err) {
    threw = /not an allowed schedule-link field/.test(err.message);
  }
  if (!threw) throw new Error('unknown key was accepted into a public fragment');
});

check('schedule hash enforces start/end windows', () => {
  let threw = false;
  try {
    MAIL.buildScheduleHash({ orderId: 'ORD-1', slots: ['Tuesday afternoon'] });
  } catch (err) {
    threw = /expected "YYYY-MM-DDTHH:MM/.test(err.message);
  }
  if (!threw) throw new Error('a loose window was accepted as a slot');
});

check('a malformed or payload-less fragment yields null, not a crash', () => {
  if (MAIL.parseScheduleHash('') !== null) throw new Error('empty fragment should be null');
  if (MAIL.parseScheduleHash('#') !== null) throw new Error('bare hash should be null');
  if (MAIL.parseScheduleHash('#a=1') !== null) throw new Error('fragment without an order should be null');
});

check('stale detection uses a 72h default', () => {
  const now = Date.now();
  if (MAIL.isStale(now - 10 * 3600 * 1000) !== false) throw new Error('fresh link flagged stale');
  if (MAIL.isStale(now - 100 * 3600 * 1000) !== true) throw new Error('old link not flagged');
});

check('reply links carry the order tag', () => {
  const links = MAIL.buildReplyLinks({
    orderId: 'ORD-1042',
    address: '1841 Alder St',
    chosenSlot: '2026-12-08T10:00/2026-12-08T12:00',
    replyTo: 'coord@example.invalid'
  });
  if (!links.text.includes('[AMC-ORD-1042]')) throw new Error('tag missing from reply body');
  if (!links.mailto.startsWith('mailto:')) throw new Error('mailto missing');
  if (!links.sms.startsWith('sms:')) throw new Error('sms missing');
});

/* ------------------------------------------------------------------ */
section('maillayer: source safety');

check('maillayer makes no network calls and stores nothing', () => {
  const src = read('vendor/maillayer.js');
  for (const banned of [/\bfetch\s*\(/, /XMLHttpRequest/, /localStorage/, /sessionStorage/, /document\.cookie/, /cdn\./]) {
    if (banned.test(src)) throw new Error(`banned token ${banned}`);
  }
});

/* ------------------------------------------------------------------ */
section('dom extractors');

const domCtx = loadScript('tools/dom-extractors.js');
const EX = domCtx.AMCKitExtractors;

const cell = (text) => ({ textContent: text, innerText: text });
const row = (...texts) => ({ cells: texts.map(cell) });
const makeTable = (rows) => ({ rows });

check('tableToJson maps headers to slugged keys and drops blank rows', () => {
  const rows = EX.tableToJson(
    makeTable([
      row('Order #', 'Property Address', 'Status'),
      row('ORD-1042', '1841 Alder St', 'Active'),
      row('', '', ''),
      row('ORD-1043', '22 Birch Rd', 'On Hold')
    ]),
    { headerRow: true }
  );
  if (rows.length !== 2) throw new Error(`expected 2 rows, got ${rows.length}`);
  if (rows[0].order_id !== 'ORD-1042') throw new Error(`keys: ${Object.keys(rows[0])}`);
  if (rows[1].property_address !== '22 Birch Rd') throw new Error(rows[1].property_address);
});

check('tableToJson honours maxRows and canonical column names', () => {
  const rows = EX.tableToJson(
    makeTable([row('A', 'B'), row('1', '2'), row('3', '4'), row('5', '6')]),
    { headerRow: true, maxRows: 2, columns: ['order_id', 'address'] }
  );
  if (rows.length !== 2) throw new Error(`maxRows ignored: ${rows.length}`);
  if (!('order_id' in rows[0])) throw new Error('columns override ignored');
});

check('tableToJson degrades safely on a non-table', () => {
  if (EX.tableToJson(null).length !== 0) throw new Error('null table should yield []');
  if (EX.tableToJson({}).length !== 0) throw new Error('table without rows should yield []');
});

check('pick narrows to requested columns', () => {
  const slim = EX.pick([{ order_id: 'a', address: 'b', noise: 'c' }], ['order_id', 'address']);
  if ('noise' in slim[0]) throw new Error('pick leaked a column');
  if (slim[0].order_id !== 'a') throw new Error('pick dropped a column');
});

function fieldEl({ tag = 'input', type = 'text', name = '', id = '', value = '', label = '', checked = false }) {
  return {
    tagName: tag,
    name,
    id,
    value,
    checked,
    disabled: false,
    readOnly: false,
    labels: label ? [{ textContent: label }] : [],
    getAttribute(key) {
      if (key === 'type') return type;
      return null;
    }
  };
}

const formScope = {
  querySelectorAll() {
    return [
      fieldEl({ name: 'txtInspectionDate', id: 'date1', value: '12/08/2026', label: 'Inspection Date' }),
      fieldEl({ type: 'password', name: 'pwField', value: 'hunter2-secret' }),
      fieldEl({ type: 'hidden', name: '__VIEWSTATE', value: 'opaque-token' }),
      fieldEl({ tag: 'textarea', name: 'accessNotes', value: 'Lockbox by the gate', label: 'Access Instructions' }),
      fieldEl({ tag: 'select', name: 'statusSelect', value: 'Active', label: 'Status' }),
      fieldEl({ type: 'checkbox', name: 'confirmBox', checked: true, label: 'Confirmation sent' })
    ];
  }
};

check('snapshotFormFields reads labels and values', () => {
  const fields = EX.snapshotFormFields(formScope);
  if (fields.length !== 4) throw new Error(`expected 4 fields, got ${fields.length}`);
  const dateField = fields.find((f) => f.name === 'txtInspectionDate');
  if (!dateField) throw new Error('date field missing');
  if (dateField.label !== 'Inspection Date') throw new Error(dateField.label);
  const notes = fields.find((f) => f.name === 'accessNotes');
  if (!notes || notes.value !== 'Lockbox by the gate') throw new Error('textarea value missing');
});

check('snapshotFormFields never reads a password or hidden field', () => {
  const fields = EX.snapshotFormFields(formScope);
  const serialized = JSON.stringify(fields);
  if (serialized.includes('hunter2-secret')) throw new Error('password value leaked into the snapshot');
  if (fields.some((f) => f.name === 'pwField')) throw new Error('password field present');
  if (fields.some((f) => f.name === '__VIEWSTATE')) throw new Error('hidden field present');
});

check('snapshotFormFields handles a missing scope', () => {
  if (EX.snapshotFormFields({}).length !== 0) throw new Error('should return [] without querySelectorAll');
});

const orderRows = [
  { order_id: 'ORD-1042', address: '1841 Alder St', status: 'Active' },
  { order_id: 'ORD-1043', address: '22 Birch Rd', status: 'On Hold' },
  { order_id: 'ORD-1044', address: '1841 Alder St Unit 2', status: 'Active' }
];

check('findOrderRow matches by normalized order id', () => {
  const hit = EX.findOrderRow(orderRows, { orderId: 'ord 1042' });
  if (!hit || hit.order_id !== 'ORD-1042') throw new Error('id match failed');
});

check('findOrderRow matches by address when the id is unknown', () => {
  const hit = EX.findOrderRow(orderRows, { address: '22 birch rd.' });
  if (!hit || hit.order_id !== 'ORD-1043') throw new Error('address match failed');
});

check('findOrderRow refuses to guess on ambiguous addresses', () => {
  const rows = [
    { order_id: 'A1', address: '1841 Alder St' },
    { order_id: 'A2', address: '1841 Alder St' }
  ];
  if (EX.findOrderRow(rows, { address: '1841 Alder St' }) !== null) throw new Error('ambiguous match was resolved by guessing');
});

check('findOrderRow is exact on the house number', () => {
  const rows = [{ order_id: 'A1', address: '1842 Alder St' }];
  if (EX.findOrderRow(rows, { address: '1841 Alder St' }) !== null) throw new Error('house number was treated fuzzily');
});

check('findOrderRow returns null for no match', () => {
  if (EX.findOrderRow(orderRows, { orderId: 'ORD-9999' }) !== null) throw new Error('phantom match');
  if (EX.findOrderRow([], {}) !== null) throw new Error('empty input produced a row');
});

check('normalizeAddress folds case, punctuation and unit designators', () => {
  const a = EX.normalizeAddress('1841  Alder St.');
  const b = EX.normalizeAddress('1841 alder st');
  if (a !== b) throw new Error(`${a} !== ${b}`);
  if (EX.houseNumber('1841 Alder St') !== '1841') throw new Error('house number extraction failed');
});

check('diffFields separates changed, unchanged and missing', () => {
  const snapshot = EX.snapshotFormFields(formScope);
  const diff = EX.diffFields(snapshot, {
    txtInspectionDate: '12/09/2026',
    accessNotes: 'Lockbox by the gate',
    notAField: 'x'
  });
  if (diff.changed.length !== 1) throw new Error(`changed=${diff.changed.length}`);
  if (diff.changed[0].from !== '12/08/2026') throw new Error('from value wrong');
  if (diff.unchanged.length !== 1) throw new Error(`unchanged=${diff.unchanged.length}`);
  if (diff.missing.length !== 1) throw new Error(`missing=${diff.missing.length}`);
});

check('extractors are read-only by construction', () => {
  const src = read('tools/dom-extractors.js');
  for (const banned of [/\.click\s*\(/, /\.submit\s*\(/, /\.value\s*=(?!\s*=)/, /dispatchEvent/, /fetch\s*\(/, /XMLHttpRequest/]) {
    if (banned.test(src)) throw new Error(`mutation token present: ${banned}`);
  }
});

/* ------------------------------------------------------------------ */
section('workspace scaffolder');

const INIT = path.join(ROOT, 'tools', 'init-workspace.mjs');
const tempRoots = [];

function runInit(args) {
  return execFileSync(process.execPath, [INIT, ...args], { cwd: ROOT, encoding: 'utf8' });
}

function tempRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amc-kit-'));
  tempRoots.push(dir);
  return dir;
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, out);
    else out.push(abs);
  }
  return out;
}

const SCAFFOLDED = [
  'README.md', 'ops-profile.json', 'portal-playbook.md', 'panel.json',
  'jobs.json', 'bids.json', 'do-not-contact.json', 'action-queue.md'
];
const SCAFFOLDED_DIRS = ['orders/active', 'orders/archive', 'logs'];

check('scaffolds a complete, empty, valid workspace', () => {
  const root = tempRoot();
  runInit(['--root', root]);
  const ws = path.join(root, 'workspace');

  for (const rel of SCAFFOLDED) {
    if (!fs.existsSync(path.join(ws, rel))) throw new Error(`missing workspace/${rel}`);
  }
  for (const rel of SCAFFOLDED_DIRS) {
    if (!fs.existsSync(path.join(ws, rel))) throw new Error(`missing directory workspace/${rel}`);
  }

  const profile = JSON.parse(fs.readFileSync(path.join(ws, 'ops-profile.json'), 'utf8'));
  if (profile.dry_run !== true) throw new Error('dry_run must scaffold as true');
  if (profile.role !== 'LENDER_PROCESSOR') throw new Error('scaffold must default to the restrictive role');
  if ('$template' in profile || '_readme' in profile) throw new Error('template metadata leaked into live state');
  if (!profile.operator || !profile.scheduling) throw new Error('profile is not shaped from the template');
  if (!profile.profile_created) throw new Error('profile_created not stamped');

  const jobs = JSON.parse(fs.readFileSync(path.join(ws, 'jobs.json'), 'utf8'));
  if (jobs.jobs.length !== 0 || jobs.runs.length !== 0) throw new Error('job ledger should start empty');
  if ('jobs' in jobs === false) throw new Error('job ledger shape missing');

  const bids = JSON.parse(fs.readFileSync(path.join(ws, 'bids.json'), 'utf8'));
  if (bids.windows.length !== 0) throw new Error('bid windows should start empty');

  const panel = JSON.parse(fs.readFileSync(path.join(ws, 'panel.json'), 'utf8'));
  if (panel.appraisers.length !== 0) throw new Error('panel should start empty');

  const dnc = JSON.parse(fs.readFileSync(path.join(ws, 'do-not-contact.json'), 'utf8'));
  if (dnc.contacts.length !== 0) throw new Error('opt-out registry should start empty');
});

check('scaffolded state carries no credentials or contact data', () => {
  const root = tempRoot();
  runInit(['--root', root]);
  const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const PHONE = /\b\d{3}[-.\s)]?\d{3}[-.\s]\d{4}\b/g;
  const SECRET = /(api[_-]?key|password|secret|token|bearer)\s*[:=]\s*\S{6,}/i;
  for (const file of walk(path.join(root, 'workspace'))) {
    const raw = fs.readFileSync(file, 'utf8');
    const emails = (raw.match(EMAIL) || []).filter((e) => !/@example\.(invalid|com)$/i.test(e));
    if (emails.length) throw new Error(`${path.basename(file)}: email-like value`);
    if ((raw.match(PHONE) || []).length) throw new Error(`${path.basename(file)}: phone-like value`);
    if (SECRET.test(raw)) throw new Error(`${path.basename(file)}: credential-shaped value`);
  }
});

check('re-running never overwrites user state or a trained playbook', () => {
  const root = tempRoot();
  runInit(['--root', root]);
  const ws = path.join(root, 'workspace');
  const profilePath = path.join(ws, 'ops-profile.json');

  const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
  profile.role = 'AMC_COORDINATOR';
  profile.dry_run = false;
  profile.operator.desk_timezone = 'America/Denver';
  fs.writeFileSync(profilePath, `${JSON.stringify(profile, null, 2)}\n`);

  const playbookPath = path.join(ws, 'portal-playbook.md');
  fs.writeFileSync(playbookPath, '# trained\norder_list.selector = #orderGrid\n');

  runInit(['--root', root]);
  runInit(['--root', root, '--migrate']);

  const after = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
  if (after.role !== 'AMC_COORDINATOR') throw new Error('role was reset by a re-run');
  if (after.dry_run !== false) throw new Error('dry_run was forced back on');
  if (after.operator.desk_timezone !== 'America/Denver') throw new Error('an operator value was overwritten');
  if (!fs.readFileSync(playbookPath, 'utf8').includes('#orderGrid')) {
    throw new Error('a trained playbook was overwritten — the most expensive possible data loss');
  }
});

check('--migrate restores missing fields and leaves values alone', () => {
  const root = tempRoot();
  runInit(['--root', root]);
  const profilePath = path.join(root, 'workspace', 'ops-profile.json');

  const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
  profile.role = 'AMC_COORDINATOR';
  delete profile.scheduling;
  delete profile.bidding.scoring_weights;
  fs.writeFileSync(profilePath, `${JSON.stringify(profile, null, 2)}\n`);

  const out = runInit(['--root', root, '--migrate']);
  const after = JSON.parse(fs.readFileSync(profilePath, 'utf8'));

  if (!after.scheduling) throw new Error('top-level field not restored');
  if (!after.bidding || !after.bidding.scoring_weights) throw new Error('nested field not restored');
  if (after.role !== 'AMC_COORDINATOR') throw new Error('migrate clobbered an existing value');
  if (!/added fields/.test(out)) throw new Error('migrate did not report which keys it added');
});

check('--migrate reports a corrupt state file instead of repairing it', () => {
  const root = tempRoot();
  runInit(['--root', root]);
  const jobsPath = path.join(root, 'workspace', 'jobs.json');
  fs.writeFileSync(jobsPath, '{ this is not json');

  const out = runInit(['--root', root, '--migrate']);
  if (fs.readFileSync(jobsPath, 'utf8') !== '{ this is not json') throw new Error('corrupt file was rewritten');
  if (!/not valid JSON/.test(out)) throw new Error('corruption was not reported to the operator');
});

check('--dry-run writes nothing', () => {
  const root = tempRoot();
  const out = runInit(['--root', root, '--dry-run']);
  if (fs.existsSync(path.join(root, 'workspace'))) throw new Error('dry run created the workspace');
  if (!/would create/.test(out)) throw new Error('dry run did not report planned writes');
});

check('refuses to scaffold at a filesystem root', () => {
  let refused = false;
  try {
    runInit(['--root', '/']);
  } catch (err) {
    refused = err.status === 1;
  }
  if (!refused) throw new Error('a filesystem root was accepted as an install target');
});

check('--help does not touch the filesystem', () => {
  const out = runInit(['--help']);
  if (!/--migrate/.test(out)) throw new Error('help text is missing options');
});

/* ------------------------------------------------------------------ */
section('spec consistency');

const PROFILE_PATH = 'templates/ops-profile.template.json';

check('role values are spelled identically everywhere they are read', () => {
  const profile = json(PROFILE_PATH);
  const roles = ['LENDER_PROCESSOR', 'AMC_COORDINATOR'];
  if (!roles.includes(profile.role)) throw new Error(`unexpected default role: ${profile.role}`);
  const agents = read('AGENTS.md');
  for (const role of roles) {
    if (!agents.includes(`\`${role}\``)) throw new Error(`AGENTS.md never names ${role}`);
  }
  if (/AMC-COORDINATOR|LENDER-PROCESSOR/.test(agents + read('SKILLS.md'))) {
    throw new Error('a hyphenated role variant exists; only the underscored constants are valid');
  }
});

check('ops-profile exposes no switch for a locked rule', () => {
  const flat = JSON.stringify(json(PROFILE_PATH));
  for (const banned of ['confirmed_requires_both_parties', 'allow_window_as_confirmation', 'requires_role']) {
    if (flat.includes(banned)) throw new Error(`${banned} turns a locked statutory/safety rule into a setting`);
  }
});

check('ops-profile carries no field that nothing reads', () => {
  const flat = JSON.stringify(json(PROFILE_PATH));
  for (const dead of ['quiet_hours_respected', 'digest_time', 'schedule_link_stale_hours']) {
    if (flat.includes(dead)) throw new Error(`${dead} is read by no skill step and documented nowhere`);
  }
});

check('every ops-profile path the docs name exists in the schema', () => {
  const profile = json(PROFILE_PATH);
  const paths = [
    'role', 'dry_run',
    'operator.name', 'operator.email', 'operator.send_as', 'operator.send_as_verified',
    'operator.desk_timezone', 'operator.signature',
    'business_hours.start', 'business_hours.end', 'business_hours.days', 'business_hours.holidays',
    'triggers.auto_sweep_interval_minutes', 'triggers.new_order_lookback_hours',
    'triggers.auto_start_on_new_order', 'triggers.sweep_requires_confirmation',
    'nudge_policy.nudge_interval_business_hours', 'nudge_policy.max_nudges_per_stage',
    'nudge_policy.approval_mode', 'nudge_policy.allow_sms',
    'bidding.enabled', 'bidding.closeout_hours', 'bidding.client_fee_cap_default',
    'bidding.min_quotes_for_recommendation', 'bidding.scoring_weights.fee_vs_cap',
    'bidding.scoring_weights.turn_time', 'bidding.scoring_weights.panel_tier',
    'panel.use_panel_file', 'panel.panel_file',
    'notifications.channel', 'notifications.on_start', 'notifications.on_stuck',
    'notifications.on_finished', 'notifications.recipients',
    'scheduling.default_slot_minutes'
  ];
  for (const dotted of paths) {
    let node = profile;
    for (const part of dotted.split('.')) {
      if (node === null || typeof node !== 'object' || !(part in node)) {
        throw new Error(`ops-profile is missing ${dotted}`);
      }
      node = node[part];
    }
  }
});

check('docs never name a nested field as if it were top-level', () => {
  for (const rel of ['AGENTS.md', 'SKILLS.md', 'TOOLS.md', 'README.md']) {
    const raw = read(rel);
    for (const bare of ['desk_timezone', 'nudge_interval_business_hours', 'max_nudges_per_stage']) {
      if (raw.includes(`\`${bare}\``)) {
        throw new Error(`${rel} names \`${bare}\` without its ops-profile path`);
      }
    }
  }
});

check('panel.json shape agrees between template, profile and skills', () => {
  const panel = json('templates/panel.template.json');
  if (!Array.isArray(panel.appraisers)) throw new Error('panel must key its list as "appraisers"');
  const profile = json(PROFILE_PATH);
  if (profile.panel.panel_file !== 'workspace/panel.json') throw new Error('panel_file path drifted from the workspace tree');
  if (!read('SKILLS.md').includes('workspace/panel.json')) throw new Error('no skill routes to panel.json');
  if (!read('templates/bids.template.json').includes('panel_tier')) {
    throw new Error('bids must record panel_tier, which is the panel field the scoring reads');
  }
});

check('portal training is routed only through /setup, never a removed command', () => {
  const docs = ['README.md', 'SKILLS.md', 'TOOLS.md', 'AGENTS.md', 'portals/train-my-portal.md', 'portals/portal-playbook.template.md']
    .map(read).join('\n');
  /* Match the command form only: the filename `portals/train-my-portal.md`
   * legitimately contains "/train-" and must not trip this. */
  if (/`\/train`|run \/train/.test(docs)) throw new Error('a doc still routes to /train; training is `/setup train`');
  if (!/`\/setup train`/.test(docs)) throw new Error('/setup train is never named, so training is unreachable');
});

check('every npm script points at a file that exists', () => {
  const pkg = json('package.json');
  for (const [name, cmd] of Object.entries(pkg.scripts)) {
    const found = cmd.match(/(?:tools|tests|docs|vendor|templates)\/[\w./-]+\.(?:mjs|js|html)/);
    if (!found) throw new Error(`script "${name}" has no local entry point: ${cmd}`);
    if (!exists(found[0])) throw new Error(`script "${name}" points at missing ${found[0]}`);
  }
});

check('no dead artifact: every shipped helper, template and page is referenced', () => {
  /* Directories (docs/evidence) and binaries are covered by their own checks;
   * this one is about text artifacts nothing points at. */
  const shipped = ['templates', 'tools', 'portals', 'vendor', 'docs']
    .flatMap((dir) =>
      fs
        .readdirSync(path.join(ROOT, dir), { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => `${dir}/${entry.name}`)
    );
  const corpus = [
    'AGENTS.md', 'SKILLS.md', 'TOOLS.md', 'README.md', 'package.json',
    'tools/init-workspace.mjs', 'tests/verify.mjs', 'docs/schedule.html', 'templates/operator-composer.html'
  ].map(read).join('\n');
  for (const file of shipped) {
    if (!corpus.includes(path.basename(file))) throw new Error(`${file} is referenced by nothing`);
  }
});

check('schedule page is OS-aware, as the blueprint specifies', () => {
  const raw = read('docs/schedule.html');
  if (!/pointer:\s*coarse/.test(raw)) throw new Error('no coarse-pointer check');
  if (!/el\('smsBtn'\)\.hidden = !isMobile/.test(raw)) throw new Error('the sms button is not gated on device');
});

check('README names the real stale-link constant', () => {
  const readme = read('README.md');
  if (!/STALE_HOURS/.test(readme)) throw new Error('README does not name STALE_HOURS');
  if (/staleAfterHours/.test(readme)) throw new Error('README names an identifier that does not exist');
  if (!/STALE_HOURS\s*=\s*72/.test(read('docs/schedule.html'))) throw new Error('schedule.html changed the constant the README documents');
});

check('portal training includes the tab check the blueprint names', () => {
  if (!/exactly one portal tab/.test(read('portals/train-my-portal.md'))) throw new Error('no tab check in training step 1');
});

/* ------------------------------------------------------------------ */
section('landing page (seo + aeo)');

const INDEX_PATH = 'index.html';
const SITE_URL = 'https://spuds0588.github.io/AMC-Agent-Kit/';

check('structured data parses and describes only what the page shows', () => {
  const html = read(INDEX_PATH);
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (!blocks.length) throw new Error('no JSON-LD block');
  const graph = [];
  for (const block of blocks) {
    const data = JSON.parse(block[1]); // throws if the metadata is malformed
    graph.push(...(data['@graph'] || [data]));
  }
  const byType = {};
  for (const node of graph) byType[node['@type']] = node;

  for (const type of ['WebSite', 'Person', 'SoftwareApplication', 'FAQPage']) {
    if (!byType[type]) throw new Error(`missing ${type} node in @graph`);
  }
  const app = byType.SoftwareApplication;
  if (app.offers.price !== '0') throw new Error('offers.price must be "0"');
  if (app.offers.priceCurrency !== 'USD') throw new Error('offers.priceCurrency must be USD');
  if (app.applicationCategory !== 'BusinessApplication') throw new Error('applicationCategory drifted');
  if (app.isAccessibleForFree !== true) throw new Error('isAccessibleForFree must be true');
  if (!/MIT/.test(app.license)) throw new Error('license must point at MIT');
  if (byType.Person.name !== 'Corey Burns') throw new Error('author credit missing from Person');
  if (!byType.Person.sameAs.includes('https://github.com/Spuds0588')) throw new Error('Person.sameAs missing GitHub');

  /* The rule inherited from the sister kit: structured data may only describe
   * content a reader can actually see. Every FAQ entry is rendered. */
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, '');
  const faq = byType.FAQPage.mainEntity;
  if (!Array.isArray(faq) || faq.length < 5) throw new Error('FAQPage needs at least five questions');
  for (const entry of faq) {
    if (!visible.includes(entry.name)) throw new Error(`FAQ question not rendered: ${entry.name}`);
    if (!visible.includes(entry.acceptedAnswer.text.slice(0, 60))) {
      throw new Error(`FAQ answer not rendered for: ${entry.name}`);
    }
  }
});

check('required SEO metadata is present', () => {
  const html = read(INDEX_PATH);
  const patterns = [
    /<title>[^<]{20,}<\/title>/,
    /<meta name="description" content="[^"]{80,}"/,
    new RegExp(`<link rel="canonical" href="${SITE_URL.replace(/[.]/g, '\\.')}"`),
    /<meta property="og:title"/,
    /<meta property="og:description"/,
    /<meta property="og:url"/,
    /<meta name="twitter:card"/,
    /<meta name="robots" content="index/,
    /<html lang="en">/,
    /<meta name="author" content="Corey Burns"/,
    /<meta name="audience" content="[^"]+"/
  ];
  for (const pattern of patterns) {
    if (!pattern.test(html)) throw new Error(`missing: ${pattern}`);
  }
});

check('the page has one h1 and stays small', () => {
  const html = read(INDEX_PATH);
  const h1s = (html.match(/<h1/gi) || []).length;
  if (h1s !== 1) throw new Error(`expected exactly one h1, found ${h1s}`);
  if (html.length > 40000) throw new Error(`landing page grew to ${html.length} bytes`);
});

check('the only install step is a prompt that fetches the repository', () => {
  const html = read(INDEX_PATH);
  const prompt = html.match(/<pre class="code" id="setup-prompt">([\s\S]*?)<\/pre>/);
  if (!prompt) throw new Error('the setup prompt is missing');
  for (const needle of [
    'archive/refs/heads/main.zip',
    'unzip',
    'AGENTS.md',
    'tools/init-workspace.mjs',
    '/setup',
    'dry_run'
  ]) {
    if (!prompt[1].includes(needle)) throw new Error(`setup prompt is missing ${needle}`);
  }
  if (/Download ZIP/i.test(html)) throw new Error('a manual-download instruction contradicts the one-prompt install');
  if (/releases\/latest\/download/.test(html)) {
    throw new Error('the page points at a release asset this repository does not publish');
  }
});

check('page is self-contained: no remote scripts, styles, fonts or iframes', () => {
  const html = read(INDEX_PATH);
  if (/<script[^>]+src=/i.test(html)) throw new Error('remote script tag');
  if (/<link[^>]+rel="stylesheet"[^>]+href="https?:/i.test(html)) throw new Error('remote stylesheet');
  if (/https?:\/\/fonts\./i.test(html)) throw new Error('third-party webfont');
  if (/<iframe/i.test(html)) throw new Error('iframe');
});

check('internal anchors resolve', () => {
  const html = read(INDEX_PATH);
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const match of html.matchAll(/href="#([^"]+)"/g)) {
    if (!ids.has(match[1])) throw new Error(`dead anchor #${match[1]}`);
  }
});

check('llms.txt names the author, the repo and the limits', () => {
  const text = read('llms.txt');
  for (const needle of [
    'Corey Burns',
    'https://www.linkedin.com/in/coreytburns/',
    'https://github.com/Spuds0588/AMC-Agent-Kit',
    'not an appraisal',
    'not legal advice',
    'MIT'
  ]) {
    if (!text.includes(needle)) throw new Error(`llms.txt is missing ${needle}`);
  }
});

check('robots.txt and sitemap.xml agree with the canonical URL', () => {
  const robots = read('robots.txt');
  if (!/^Allow: \/$/m.test(robots)) throw new Error('robots.txt does not allow the site');
  if (!robots.includes(`${SITE_URL}sitemap.xml`)) throw new Error('robots.txt points at the wrong sitemap');
  if (!/Disallow: \/docs\/schedule\.html/.test(robots)) throw new Error('the shared-link picker is not excluded');

  const sitemap = read('sitemap.xml');
  if (!sitemap.startsWith('<?xml')) throw new Error('sitemap has no XML declaration');
  if (!sitemap.includes('urlset')) throw new Error('sitemap has no urlset');
  if (!sitemap.includes(`<loc>${SITE_URL}</loc>`)) throw new Error('sitemap omits the landing page');
  if (/<loc>[^<]*schedule\.html/.test(sitemap)) throw new Error('a noindex page is in the sitemap');
});

check('pages workflow publishes only public assets, and every copy resolves', () => {
  const workflow = read('.github/workflows/pages.yml');
  const copies = [...workflow.matchAll(/cp\s+(\S+)\s+_site\/(\S+)/g)];
  if (copies.length < 7) throw new Error(`expected the full public site, found ${copies.length} copies`);
  for (const [, source] of copies) {
    if (!exists(source)) throw new Error(`workflow copies a missing file: ${source}`);
  }
  for (const action of ['configure-pages', 'upload-pages-artifact', 'deploy-pages']) {
    if (!workflow.includes(action)) throw new Error(`workflow missing ${action}`);
  }
  for (const forbidden of ['_site/workspace', '_site/AGENTS.md', '_site/SKILLS.md', '_site/tests', '_site/portals']) {
    if (workflow.includes(forbidden)) throw new Error(`workflow publishes internal content: ${forbidden}`);
  }
  if (!/grep -q "coreytburns"/.test(workflow)) throw new Error('workflow does not assert the author credit before publishing');
});

check('ci workflow runs the suite on main and on pull requests', () => {
  const ci = read('.github/workflows/ci.yml');
  if (!/npm test/.test(ci)) throw new Error('ci does not run the suite');
  if (!/branches: \[main\]/.test(ci)) throw new Error('ci is not wired to main');
  if (!/pull_request/.test(ci)) throw new Error('ci does not run on pull requests');
});

check('README points at the published site and every metadata file', () => {
  const readme = read('README.md');
  for (const needle of ['index.html', 'llms.txt', 'robots.txt', 'sitemap.xml', '.github/workflows/pages.yml']) {
    if (!readme.includes(needle)) throw new Error(`README repo map omits ${needle}`);
  }
  if (!readme.includes(SITE_URL)) throw new Error('README omits the canonical site URL');
});

/* ------------------------------------------------------------------ */
section('landing page (rendered legibility)');

check('every text pair clears WCAG AA on the surface it sits on', () => {
  const t = landingTokens();
  const missing = ['ink', 'ink-soft', 'muted', 'paper', 'wash', 'accent', 'accent-ink', 'ok', 'focus']
    .filter((key) => !t[key]);
  if (missing.length) throw new Error(`:root lost tokens the page styles rely on: ${missing.join(', ')}`);
  const pairs = [
    ['body copy', t.ink, t.paper],
    ['lede and card text', t['ink-soft'], t.paper],
    ['disclaimer on the hero wash', t['ink-soft'], t.wash],
    ['table caption', t.muted, t.paper],
    ['note, table head and stacked labels', t.muted, t.wash],
    ['eyebrow', t.accent, t.wash],
    ['links', t['accent-ink'], t.paper],
    ['copy button label', t.paper, t.accent],
    ['copy button on hover', t.paper, t['accent-ink']],
    ['copy status', t.ok, t.wash],
    ['footer text', '#cfdcd8', t.ink],
    ['footer links', '#eaf3f0', t.ink]
  ];
  for (const [what, fg, bg] of pairs) {
    const ratio = contrast(fg, bg);
    if (ratio < 4.5) throw new Error(`${what}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, below AA 4.5`);
  }
});

check('the focus ring is declared and clears 3:1 on every surface', () => {
  const css = read('index.html');
  const rule = css.match(/:focus-visible\s*\{([^}]*)\}/);
  if (!rule) throw new Error('no :focus-visible rule, so keyboard focus is invisible');
  if (!/outline:\s*3px solid var\(--focus\)/.test(rule[1])) throw new Error('the focus outline drifted from 3px solid var(--focus)');
  if (!/outline-offset:\s*[2-9]px/.test(rule[1])) throw new Error('the focus ring sits flush against the control');
  const t = landingTokens();
  for (const surface of ['paper', 'wash', 'ink']) {
    const ratio = contrast(t.focus, t[surface]);
    if (ratio < 3) throw new Error(`focus ring on ${surface} is ${ratio.toFixed(2)}:1, below the 3:1 floor`);
  }
});

check('controls declare a hit area big enough to tap', () => {
  const css = read('index.html');
  const required = [
    ['copy button', /\.copy\s*\{[^}]*min-height:\s*44px/],
    ['header nav links', /\.site-head nav a\s*\{[^}]*min-height:\s*44px/],
    ['brand link', /\.brand\s*\{[^}]*min-height:\s*44px/],
    ['footer links', /footer a\s*\{[^}]*padding-block:\s*\.?[\d]+/]
  ];
  for (const [what, pattern] of required) {
    if (!pattern.test(css)) throw new Error(`${what} lost its hit area`);
  }
});

check('the four feature cards form whole rows, never three plus an orphan', () => {
  const css = read('index.html');
  const grid = css.match(/\.grid\s*\{([^}]*)\}/);
  if (!grid) throw new Error('the feature grid is gone');
  const min = grid[1].match(/minmax\(([\d.]+)rem/);
  if (!min) throw new Error('the grid has no minmax minimum');
  const wrap = css.match(/width:\s*min\((\d+)rem/);
  if (!wrap) throw new Error('the page width token moved');
  const gap = grid[1].match(/gap:\s*([\d.]+)rem/);
  const gapRem = gap ? Number(gap[1]) : 0;
  const tracks = Math.floor((Number(wrap[1]) + gapRem) / (Number(min[1]) + gapRem));
  if (tracks < 1 || 4 % tracks !== 0) {
    throw new Error(`minmax(${min[1]}rem) gives ${tracks} tracks at ${wrap[1]}rem for 4 cards, leaving an orphan row`);
  }
});

check('inline code cannot split at a hyphen mid-sentence', () => {
  if (!/code\s*\{[^}]*white-space:\s*nowrap/.test(read('index.html'))) {
    throw new Error('[AMC-order] can break across lines again');
  }
});

check('the role table keeps readable columns above the breakpoint only', () => {
  const css = read('index.html');
  if (!/\.roles-table\s*\{[^}]*table-layout:\s*fixed/.test(css)) {
    throw new Error('the role table is back to auto layout, which collapses the first column');
  }
  const wide = css.match(/@media \(min-width: 40\.0625rem\)\s*\{([\s\S]*?)\n  \}/);
  if (!wide) throw new Error('column widths are not scoped to the wide layout');
  if (!/\.roles-table td:first-child\s*\{[^}]*width:\s*22%/.test(wide[1])) {
    throw new Error('the first column lost its declared width');
  }
  /* Percentage widths at top level outrank `.roles-table td { width: auto }`
   * in the stacked layout, crushing every mobile cell to 22% of the card. */
  const unscoped = css.replace(/@media[^{]*\{[\s\S]*?\n  \}/g, '');
  if (/\.roles-table td:first-child\s*\{[^}]*width:/.test(unscoped)) {
    throw new Error('column widths escape their media query and crush the stacked layout');
  }
});

check('the role table stacks below 40rem instead of clipping', () => {
  const css = read('index.html');
  const block = css.match(/@media \(max-width: 40rem\)\s*\{([\s\S]*?)\n  \}/);
  if (!block) throw new Error('no 40rem breakpoint for the role table');
  if (!/\.roles-table td::before\s*\{[^}]*content:\s*attr\(data-label\)/.test(block[1])) {
    throw new Error('stacked cells render without their column labels');
  }
  if (!/\.roles-table thead\s*\{[^}]*position:\s*absolute/.test(block[1])) {
    throw new Error('the header row is not visually hidden when stacked');
  }
});

check('stacked role cards reuse the real column headers as labels', () => {
  const html = read(INDEX_PATH);
  const table = html.match(/<table class="roles-table">([\s\S]*?)<\/table>/);
  if (!table) throw new Error('the roles table lost its class, so the stacked layout has no target');
  /* `\s` after `th` matters: without it `<thead>` matches and the first
   * "header" swallows the whole head row. */
  const headers = [...table[1].matchAll(/<th\s[^>]*>([\s\S]*?)<\/th>/g)].map((m) => m[1].trim());
  if (headers.length !== 3) throw new Error(`expected 3 column headers, found ${headers.length}`);
  let labelled = 0;
  for (const row of table[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row[1].matchAll(/<td data-label="([^"]*)"/g)];
    if (!cells.length) continue;
    if (cells.length !== headers.length) throw new Error('a row has a different cell count than the header');
    cells.forEach((cell, i) => {
      if (cell[1] !== headers[i]) throw new Error(`cell label "${cell[1]}" does not match header "${headers[i]}"`);
      labelled += 1;
    });
  }
  if (labelled !== 9) throw new Error(`expected 9 labelled cells, found ${labelled}`);
});

check('the rendered evidence is committed and cited', () => {
  const audit = read('AUDIT.md');
  const shots = ['docs/evidence/landing-1280.png', 'docs/evidence/landing-375.png', 'docs/evidence/focus-copy.png'];
  for (const rel of shots) {
    if (!exists(rel)) throw new Error(`${rel} is missing`);
    const head = fs.readFileSync(path.join(ROOT, rel)).subarray(0, 4);
    if (head[0] !== 0x89 || head.toString('latin1', 1, 4) !== 'PNG') throw new Error(`${rel} is not a PNG`);
    if (!audit.includes(path.basename(rel))) throw new Error(`AUDIT.md does not cite ${path.basename(rel)}`);
  }
});

/* ------------------------------------------------------------------ */
section('html: zero cdn and asset resolution');

const HTML_FILES = ['docs/schedule.html', 'templates/operator-composer.html'];

for (const rel of HTML_FILES) {
  check(`${rel} has no remote assets`, () => {
    const raw = read(rel);
    const attrs = raw.match(/(?:src|href)\s*=\s*"([^"]*)"/g) || [];
    for (const attr of attrs) {
      const value = attr.replace(/^.*?=\s*"/, '').replace(/"$/, '');
      if (/^https?:\/\//i.test(value)) throw new Error(`remote asset: ${value}`);
      if (/^\/\//.test(value)) throw new Error(`protocol-relative asset: ${value}`);
    }
  });

  check(`${rel} local references exist`, () => {
    const raw = read(rel);
    const dir = path.posix.dirname(rel);
    const attrs = raw.match(/(?:src|href)\s*=\s*"([^"]*)"/g) || [];
    for (const attr of attrs) {
      const value = attr.replace(/^.*?=\s*"/, '').replace(/"$/, '');
      if (!value) continue;
      if (/^(#|mailto:|sms:|data:|https?:|\/\/)/i.test(value)) continue;
      if (value.includes('${') || value.includes('{{')) continue;
      const target = path.posix.normalize(path.posix.join(dir, value.split('#')[0].split('?')[0]));
      if (!exists(target)) throw new Error(`unresolved asset: ${value}`);
    }
  });

  check(`${rel} declares charset and viewport and stores nothing`, () => {
    const raw = read(rel);
    if (!/<meta charset="utf-8">/i.test(raw)) throw new Error('missing charset');
    if (!/name="viewport"/i.test(raw)) throw new Error('missing viewport');
    for (const banned of [/localStorage/, /sessionStorage/, /document\.cookie/, /fetch\s*\(/]) {
      if (banned.test(raw)) throw new Error(`storage/network token: ${banned}`);
    }
  });
}

for (const rel of HTML_FILES) {
  check(`${rel} inline scripts compile`, () => {
    const raw = read(rel);
    const blocks = [...raw.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
    if (!blocks.length) throw new Error('no inline script found — expected the page logic');
    for (const block of blocks) {
      try {
        new vm.Script(block[1], { filename: `${rel}:inline` });
      } catch (err) {
        throw new Error(`syntax error in inline script: ${err.message}`);
      }
    }
  });
}

check('schedule page loads the shared link module and no other script', () => {
  const raw = read('docs/schedule.html');
  const scripts = raw.match(/<script[^>]*src="[^"]*"/g) || [];
  if (scripts.length !== 1) throw new Error(`expected 1 external script, found ${scripts.length}`);
  if (!scripts[0].includes('../vendor/maillayer.js')) throw new Error('does not load the shared module');
});

check('schedule page honours the stale window and cannot exceed it silently', () => {
  const raw = read('docs/schedule.html');
  if (!/STALE_HOURS\s*=\s*72/.test(raw)) throw new Error('stale threshold is not 72h');
  if (!/isStale/.test(raw)) throw new Error('stale check not wired');
});

/* ------------------------------------------------------------------ */
section('markdown links');

const MD_FILES = [
  'README.md', 'AGENTS.md', 'SKILLS.md', 'TOOLS.md', 'todo.md', 'history.md',
  'portals/train-my-portal.md', 'portals/portal-playbook.template.md', 'templates/outreach-scripts.md'
];

for (const rel of MD_FILES) {
  check(`${rel}: relative links resolve`, () => {
    const raw = read(rel).replace(/```[\s\S]*?```/g, '');
    const links = raw.match(/\[[^\]]*\]\(([^)\s]+)\)/g) || [];
    const dir = path.posix.dirname(rel);
    for (const link of links) {
      const target = link.replace(/^\[[^\]]*\]\(/, '').replace(/\)$/, '');
      if (/^(https?:|mailto:|sms:|#|\/\/)/i.test(target)) continue;
      if (target.includes('{{') || target.includes('{')) continue;
      const clean = target.split('#')[0].split('?')[0];
      if (!clean) continue;
      const resolved = path.posix.normalize(path.posix.join(dir, clean));
      if (!exists(resolved)) throw new Error(`broken link: ${target}`);
    }
  });
}

/* ------------------------------------------------------------------ */
section('governance');

const agents = read('AGENTS.md');

check('AGENTS.md keeps its locked sections in order', () => {
  const headings = [
    '## 2. Step-0 Environment & Workspace Isolation',
    '## 3. Appraiser Independence Requirements',
    '## 4. Indirect Prompt Injection & Spoofing Defense',
    '## 5. System of Record (SoR) & Portal Safety Rules',
    '## 6. Operational State, Coordination & Data Hygiene'
  ];
  let last = -1;
  for (const heading of headings) {
    const at = agents.indexOf(heading);
    if (at === -1) throw new Error(`missing heading: ${heading}`);
    if (at < last) throw new Error(`heading out of order: ${heading}`);
    last = at;
  }
});

check('AGENTS.md states the immutability rule explicitly', () => {
  if (!agents.includes('MUST NOT relax, bypass, or override')) throw new Error('immutability clause missing');
  if (!agents.includes('12 CFR § 1026.42')) throw new Error('statutory citation missing');
});

check('AGENTS.md enumerates the AIR-toxic fields', () => {
  for (const phrase of ['Purchase / contract price', 'Loan amount or LTV', 'Estimated, target, or prior appraised value']) {
    if (!agents.includes(phrase)) throw new Error(`missing toxic field: ${phrase}`);
  }
});

check('AGENTS.md enumerates the danger-zone controls', () => {
  for (const control of ['Cancel Order', 'Reassign Appraiser', 'Approve Fee Increase', 'Extend Client Due Date']) {
    if (!agents.includes(control)) throw new Error(`missing danger-zone control: ${control}`);
  }
});

check('AGENTS.md requires both parties for a confirmation', () => {
  if (!agents.includes('A window is not a date')) throw new Error('confirmation doctrine missing');
  if (!agents.includes('confirm the same specific date/time')) throw new Error('both-party rule missing');
});

check('AGENTS.md defines the trace format and lifecycle', () => {
  for (const token of ['START', 'STUCK', 'FINISHED', 'DRY_RUN', 'INTENT', 'SYNCED']) {
    if (!agents.includes(token)) throw new Error(`missing lifecycle token: ${token}`);
  }
  if (!agents.includes('[AMC-KIT][')) throw new Error('log format missing');
});

check('README discloses the untested status', () => {
  const readme = read('README.md');
  if (!readme.includes('0.1.0-experimental')) throw new Error('version missing');
  if (!/untested/i.test(readme)) throw new Error('untested disclosure missing');
  if (!readme.includes('12 CFR § 1026.42')) throw new Error('AIR citation missing');
});

check('every skill has a contract and is listed in the README', () => {
  /* Exactly the nine the blueprint's SKILLS.md comment names — no tenth. */
  const skills = ['/setup', '/sweep', '/dispatch', '/bids', '/chase', '/sync', '/escalate', '/report-issue', '/scrub-playbook'];
  const skillDoc = read('SKILLS.md');
  const readme = read('README.md');
  for (const skill of skills) {
    if (!skillDoc.includes(`## \`${skill}\``)) throw new Error(`SKILLS.md missing contract for ${skill}`);
    if (!readme.includes(skill)) throw new Error(`README missing ${skill}`);
  }
  const contracts = (skillDoc.match(/^## `\/[a-z-]+`/gm) || []).length;
  if (contracts !== skills.length) {
    throw new Error(`SKILLS.md has ${contracts} skill contracts, blueprint scopes ${skills.length}`);
  }
});

check('/workspace/ is git-ignored', () => {
  const ignore = read('.gitignore');
  if (!/^\/workspace\/$/m.test(ignore)) throw new Error('/workspace/ is not ignored');
});

check('git ignores workspace/, so user state cannot be committed by accident', () => {
  /*
   * Probe a file *inside* the directory. `git check-ignore workspace` fails
   * when the directory does not exist yet, because git treats a nonexistent
   * path as a file and `.gitignore` matches `/workspace/` only as a directory.
   */
  try {
    execFileSync('git', ['check-ignore', '-q', 'workspace/ops-profile.json'], { cwd: ROOT, stdio: 'ignore' });
  } catch (err) {
    /* git missing, or not a repository: this specific check cannot run here. */
    if (err && (err.code === 'ENOENT' || err.status === 128)) return;
    throw new Error('git does not ignore paths inside workspace/');
  }
});

check('todo.md does not claim unverified work', () => {
  const todo = read('todo.md');
  if (!todo.includes('GitHub Pages enabled')) throw new Error('Pages caveat missing');
  if (!/cannot be done here/i.test(todo)) throw new Error('portal-training limitation missing');
});

/* ------------------------------------------------------------------ */
for (const dir of tempRoots) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (err) {
    /* temp cleanup must never fail the suite */
  }
}

const total = passed + failures.length;
console.log('');
console.log('  amc-agent-kit · verify');
console.log('  ' + '-'.repeat(52));
for (const [name, count] of Object.entries(sectionTotals)) {
  console.log('  ' + name.padEnd(30) + String(count).padStart(4) + ' passed');
}
console.log('  ' + '-'.repeat(52));

if (failures.length) {
  console.log(`\n  ${failures.length} of ${total} checks FAILED\n`);
  for (const failure of failures) {
    console.log(`  ✗ [${failure.section}] ${failure.name}`);
    console.log(`      ${failure.message}`);
  }
  console.log('');
  process.exit(1);
}

console.log(`\n  ${passed} of ${total} checks passed.\n`);
