# todo.md — v0.1 build tracker

Scope: `v0.1.0-experimental`. The rule for this file is that an item is only checked when it exists on disk **and** the check that proves it ran. Anything checked without a proof line is a lie in a text file, which is the worst kind.

Legend: `[x]` done and checked · `[~]` done, deliberately limited · `[ ]` not done.

---

## Milestone 1 — Core governance and instructions

- [x] `AGENTS.md` — persona, release policy, §2 environment, §3 AIR locks, §4 injection defense, §5 SoR and danger zone, §6 operational state, §7 START/STUCK/FINISHED, §8 log format, §9 failure posture.
  - Proof: `tests/verify.mjs` asserts the locked section headings exist, that the AIR toxic-field list is present, and that the mutable/locked table is present.
- [x] `README.md` — untested disclosure, requirements, 10–15 min quickstart, daily loop table, "what confirmed means", AIR summary, Pages hosting, repo map, upgrade path, honest limitations.
- [x] `.gitignore` — `/workspace/` ignored; proof asserted in verify.
- [x] `SKILLS.md` — nine skill contracts with preconditions, steps, outputs, STUCK triggers.
- [x] `TOOLS.md` — connector probe, 4-tier extraction waterfall, write-before-send, dry-run interception, danger-zone handling.
- [x] `todo.md`, `history.md` — this tracker and the append-only build log.

## Milestone 2 — Portal training and extraction

- [x] `portals/train-my-portal.md` — 4-step walkthrough, CSV export check, iframe check, selector re-verify, manual paste fallback, dry-run smoke test.
- [x] `portals/portal-playbook.template.md` — target schema including internal vs. client-visible note paths and the danger-zone list.
- [x] `tools/dom-extractors.js` — `tableToJson`, `snapshotFormFields`, `findOrderRow`, `diffFields`, all read-only, `[AMC-KIT]` logs, no clicks and no form submission.
  - Proof: verify runs the extractors against a synthetic DOM stub and asserts row parsing, form snapshot, address/order matching, and that no extractor function calls `.click(` or `.submit(`.
- [x] `tools/init-workspace.mjs` — deterministic, idempotent workspace scaffolding (`--root`, `--migrate`, `--dry-run`), wired as `npm run setup` / `npm run migrate` and called by `/setup`.
  - Proof: 8 checks scaffold into a temp dir and assert the full tree, `dry_run: true`, the restrictive role default, empty ledgers, no credentials/PII, no clobbering of a trained playbook across two runs, `--migrate` restoring only missing fields, corrupt-file reporting, `--dry-run` writing nothing, and refusal to target a filesystem root.

## Milestone 3 — Schemas and communication templates

- [x] `templates/ops-profile.template.json` — role, hours, triggers, nudges, bidding, notifications, `dry_run`.
- [x] `templates/order-state.template.json` — `access_contact`, four milestones, `intent_log`, code fields.
- [x] `templates/bids.template.json` — quotes, objective scoring weights, recommendation pending human confirmation.
- [x] `templates/jobs.template.json` — `QUEUED` / `HANDED_OFF` / `COMPLETED` (exactly the blueprint's three; `SENT`/`SYNCED`/`FAILED` live on `intent_log` records).
- [x] `templates/panel.template.json` — optional local appraiser panel (tier is a coverage fact, not a quality opinion).
- [x] `templates/outreach-scripts.md` — `[AMC-ID]` tags, mobile-first copy, scheduler link builder, AIR-safe bid and chase templates, STOP handling, banned-language checklist.
  - Proof: verify parses all four JSON templates, checks required keys, and asserts no template contains a real-looking email/phone/code.

## Milestone 4 — Zero-CDN web helpers

- [x] `vendor/maillayer.js` — `buildMailtoLink`, `buildSmsLink`, `buildWebmailLink`, `buildReplyLinks`, `buildScheduleLink`, `buildScheduleHash`, `parseScheduleHash`, `guardAirFields`, `copyText`, `compose`. Classic script, no imports, no CDN, no network calls.
  - Proof: verify exercises link encoding, the AIR field guard (must throw on `loan_amount`, `value`, `contract_price`, `ltv`), and a hash round-trip.
- [x] `docs/schedule.html` — mobile-first picker, OS-aware `sms:`/`mailto:`, stale-link banner at 72h, no backend, no external assets.
  - Proof: verify asserts zero `http(s)://` in `src`/`href` asset references and that referenced local files exist.
- [x] `templates/operator-composer.html` — desktop fallback composer over the same vendor module.

## Milestone 5 — Verification and release

- [x] `tests/verify.mjs` — dependency-free: JSON schema shape, PII scan, AIR guard behavior, hash codec, DOM extractors, HTML zero-CDN + local asset resolution + inline-script compilation, markdown link resolution, `.gitignore` coverage, and a spec-consistency section.
- [x] `npm test` green on this machine (Node 20.19.2): **137 of 137 checks, exit 0**.
  - Proof: `node --check` clean on all three scripts; harness found and I fixed 3 defects in the first round, 2 in the scaffolding round, and 11 spec discrepancies in the audit round (`history.md`, `AUDIT.md`).
- [x] `AUDIT.md` — spec-vs-repo audit: every blueprint artifact, state file and skill marked present/missing, all 12 discrepancies recorded, untestable items labelled.

## Milestone 6 — Public site (owner-requested, beyond the blueprint)

- [x] `index.html` — self-contained landing page for AMC coordinators, processors and owners: SEO metadata, JSON-LD graph (`WebSite`, `Person`, `SoftwareApplication` at `price: 0`, `FAQPage`), six visible FAQs, one-prompt install, "what it will not do" list.
  - Proof: 11 `landing page` checks parse the JSON-LD as JSON and require every FAQ answer to be visible text on the page.
- [x] `llms.txt`, `robots.txt`, `sitemap.xml` — AEO summary with the limits stated; robots excludes the shared-link picker; sitemap lists only indexable pages.
- [x] `.github/workflows/pages.yml` — publishes only public assets; fails the build if the module, install prompt or author credit is missing. Verified by executing its `run` block verbatim into a temp dir (`RUN_BLOCK_OK`) and confirming both pages resolve `../vendor/maillayer.js` inside `_site/`.
- [x] `.github/workflows/ci.yml` — runs `npm test` on `main` and on pull requests.
- [x] Landing page rendered and inspected — full-page captures at 1280px, 768px, 641px and 375px with the machine's own `google-chrome --headless=new`. Committed as `docs/evidence/landing-1280.png`, `docs/evidence/landing-375.png`, and `docs/evidence/focus-copy.png` (the focus ring at 2×).
  - Fixed what looking found: the fourth feature card orphaned on its own row → 2 × 2; the role table clipping 27px and crushing cells to 16 lines at 375px → stacked labelled cards; `[AMC-order]` splitting at the hyphen → `code { white-space: nowrap }`; 24px nav and 17px footer link targets → 44px; the focus ring at 2.84:1 on the dark footer → `--focus: #c2650f` (3.87 paper / 3.59 wash / 4.40 ink).
  - Two regressions I introduced and caught by rendering again: `overflow-wrap: anywhere` collapsed the table's first column at 768px, then unscoped percentage widths outranked the stacked `width: auto` at 375px.
  - Measured in the rendered DOM, not eyeballed: 71 text nodes checked, none below AA; no element past the viewport; no horizontal page scroll; every control ≥ 24px; grid exactly two tracks; mobile role cells 286px in a 320px wrap.
  - Still unseen: hover and active styling, the page under user text scaling, screen-reader output, the printed page.
- [x] `npm test` green: **146 of 146 checks, exit 0** — 137 → 146 with the new `landing page (rendered legibility)` section.
- [ ] GitHub Pages enabled — **requires the repo owner**: Settings → Pages → Source: GitHub Actions.
- [x] Manual end-to-end scaffold into a temp root: 8 files + 5 directories created, second run kept all 8 (`created=8 kept=0`, then `kept=8`).
- [x] Commit and push `main` to `origin` (`Spuds0588/AMC-Agent-Kit`).
- [~] GitHub Pages enabled for `docs/schedule.html` — **requires the repo owner**; the page is verified structurally, not hosted. Steps are in `README.md`.
- [ ] Live portal training against a real AMC portal — **cannot be done here** (no portal access, no credentials, and by design the kit ships none).

---

## Post-v0.1 backlog

Ordered by observed pain, not by ambition.

- [ ] Portal playbook packs for Mercury Network, Appraisal Scope, ValueLink, Reggora — **only** from a trained playbook a user chooses to share, scrubbed.
- [ ] `panel.json` importer for CSV exports from common AMC panel screens.
- [ ] iCal handoff (`docs/schedule.html` → `.ics`) so access contacts can drop a window into a calendar without a reply.
- [ ] Multi-order digest: one email per contact when a contact has several active orders, instead of N emails with the ambiguity risk that implies.
- [ ] `workspace/` backup helper (zip with codes already redacted).
- [ ] Optional `/audit` skill: replay `logs/audit-*.jsonl` into a weekly KPI sheet.
- [ ] Locale/timezone edge cases: DST boundaries on confirmed times, 24h display for non-US desks.

## Open questions for real users

1. Does your AMC portal expose an internal-only note field? If not, where do fee conversations live today?
2. Who actually holds the lockbox on your purchase orders — listing agent, title, or the AMC desk?
3. Which cadence causes more damage on your desk: a nudge too early, or a follow-up too late?
4. Do access contacts reply to email or SMS in your market? This decides whether the `sms:` fallback matters.

Answers to these change defaults in `ops-profile.template.json`. They are not cosmetic questions.
