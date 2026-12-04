# AUDIT.md — spec vs. repo

**Source of truth:** `chat-architectural-review-amc-agen-google-ai-studio-2026-12-04-1139.md` — the architectural review / Master PRD export. Specifically the "Repository Layout (locked V1 blueprint)" tree, the §4.1 PRD tree, the embedded `AGENTS.md` body, and the explicit artifact comments on every line.
**Method:** every path, skill and field the blueprint names was checked against the working tree by hand and then pinned by an assertion in `tests/verify.mjs` so the finding cannot silently regress.
**Result:** 0 blueprint artifacts missing. 12 consistency discrepancies found; 11 fixed in the repo, 1 left as a user decision (A12). Suite: **137 checks, all passing.**

**Update (public site round):** the owner asked for a landing page mirroring the sister product, Title-Agent-Kit. That is an addition outside the blueprint, recorded in §6 and delivered in §10.

Audit date: 2026-12-04 · Kit version: `v0.1.0-experimental`

---

## 1. Repository artifacts named by the blueprint

| Blueprint path | Status | Notes |
|---|---|---|
| `README.md` | present | zip/local quickstart, `<REPO_URL>` placeholder, 10–15 min setup, upgrade guide, pilot KPIs |
| `AGENTS.md` | present | persona, AIR + redaction, read-fresh SoR, injection defense, START/STUCK/FINISHED, log spec |
| `SKILLS.md` | present | the nine skills, exactly |
| `TOOLS.md` | present | connector discovery, 4-tier waterfall, write-before-send, `dry_run` |
| `.gitignore` | present | ignores `/workspace/`; verified via `git check-ignore` |
| `portals/train-my-portal.md` | present | 4 steps, CSV/iframe/tab checks, paste fallback |
| `portals/portal-playbook.template.md` | present | internal vs. client-visible note rules in §4 |
| `tools/dom-extractors.js` | present | table-to-JSON + form-field snapshot, `[AMC-KIT]` logs |
| `templates/ops-profile.template.json` | present | role, triggers, email/send-as, bidding, hours, approval mode, channels |
| `templates/order-state.template.json` | present | `access_contact`, 4 milestones, `intent_log`, code scrubbing |
| `templates/bids.template.json` | present | quote comparison + objective scoring, coordinator-only |
| `templates/jobs.template.json` | present | Job Ledger, `QUEUED` / `HANDED_OFF` / `COMPLETED` |
| `templates/outreach-scripts.md` | present | `[AMC-ID]` copy, `#hash` link builder, AIR-safe bid templates |
| `templates/operator-composer.html` | present | zero-CDN desktop fallback over `maillayer.js` |
| `docs/schedule.html` | present | mobile slot picker, OS-aware `sms:`/`mailto:`, stale-link timestamp |
| `vendor/maillayer.js` | present | zero-CDN webmail/mailto/copy helper |
| `workspace/` (created by `/setup`) | present | produced by `tools/init-workspace.mjs`; see §2 |

## 2. `workspace/` state files the blueprint lists

| Blueprint file | Produced by | Status |
|---|---|---|
| `ops-profile.json` | scaffolder + `/setup` | present |
| `portal-playbook.md` | scaffolder (copied from `portals/portal-playbook.template.md`) + `/setup train` | present |
| `panel.json` | scaffolder (`templates/panel.template.json`) + `/setup` | present |
| `jobs.json` | scaffolder (`templates/jobs.template.json`) | present |
| `bids.json` | scaffolder (`templates/bids.template.json`) | present |
| `do-not-contact.json` | scaffolder (inline shape) | present |
| `action-queue.md` | scaffolder (inline format) | present |
| `orders/active/<order_id>.json` | `/sweep` from `order-state.template.json` | directory present |
| `orders/archive/YYYY-MM/<order_id>.json` | `/sync` + archive step | `orders/archive/` present; `YYYY-MM/` created on demand |
| `logs/audit-YYYY-MM.jsonl` | every skill, append-only | `logs/` present; file created on first run |

## 3. Skills named by the blueprint

`/setup`, `/sweep`, `/dispatch`, `/bids`, `/chase`, `/sync`, `/escalate`, `/report-issue`, `/scrub-playbook` — **nine, all present**, each with preconditions, steps, outputs and STUCK triggers. No tenth command exists; portal training is `/setup train` and selector re-verification is `/setup verify`.

## 4. Cross-file contracts the blueprint pins

| Contract | Status |
|---|---|
| `role` value read from `ops-profile.json` by the AIR lock; exactly `LENDER_PROCESSOR` / `AMC_COORDINATOR` | consistent in AGENTS, SKILLS, template, scaffolder |
| `panel.json` keyed by `appraisers[]`; path `workspace/panel.json` | consistent in template, profile, `/setup`, `/bids` |
| Job ledger statuses = 3 | consistent in template, counters, AGENTS §7, TOOLS §3, workspace README |
| `ops-profile` field paths named in docs match the schema | fixed (A3) |
| `dry_run` defaults true and is read by every skill | consistent |
| npm scripts → real entry points (`setup`, `migrate`, `test`) | verified |
| Zero-CDN pages; all local assets resolve | verified |
| `.gitignore` matches what README tells the user | verified via `git check-ignore` |

## 5. Discrepancies found and fixed

| # | Discrepancy | Fix |
|---|---|---|
| A1 | Repo shipped **ten** skill contracts; blueprint names exactly nine (`/train` was an invented tenth command). | Folded training into `/setup train` and selector re-verification into `/setup verify`; removed the standalone contract; updated README, SKILLS, TOOLS, AGENTS, portal docs, scaffolder hint. Nothing became unreachable: `portals/train-my-portal.md` is routed from `/setup`. |
| A2 | Job ledger carried a fourth status, `FAILED`; blueprint scopes three. | Removed `failed` from `jobs.template.json` counters, `buildJobs()`, AGENTS §7, TOOLS §3, workspace README, todo. `FAILED` now belongs only to `intent_log` records, which the blueprint's own §6.4 requires. |
| A3 | AGENTS §6.5 and SKILLS `/chase` named `desk_timezone`, `nudge_interval_business_hours`, `max_nudges_per_stage` as if top-level; the schema nests them under `operator` / `nudge_policy`. | Docs now name the exact paths; a check forbids the bare names. |
| A4 | `scheduling.confirmed_requires_both_parties` and `scheduling.allow_window_as_confirmation` turned the locked both-parties rule into a user setting — contradicting AGENTS §1.3/§6.2. `bidding.requires_role` did the same for the AIR role lock. | Removed all three fields. AGENTS §6.2 now states explicitly that the rule has no config field and none may be added. |
| A5 | Dead config: `nudge_policy.quiet_hours_respected`, `notifications.digest_time` (no skill reads either), and `scheduling.schedule_link_stale_hours`, which duplicated the hardcoded 72h in `docs/schedule.html` and contradicted README's "edit `STALE_HOURS`". | Removed all three; the page constant is the single source of truth. |
| A6 | Blueprint-required `triggers`, `approval_mode`, `default_slot_minutes`, `operator.signature`, `business_hours.holidays`, `min_quotes_for_recommendation`, `client_fee_cap_default` existed but no skill step honored them — config that looked alive and was not. | Routed each into the skill that must obey it: `/sweep` (triggers), `/dispatch` (approval gate, slot length), `/bids` (fee cap, min quotes, weights), `/chase` (holidays, cadence, `allow_sms`), outreach §10 (`operator.signature`). |
| A7 | `/bids` never mentioned `panel.json` although `/setup` populates it and `panel.use_panel_file` switches it on. | `/bids` step 2 selects candidates from the panel when the flag is true and explicitly does not read the file when it is false. |
| A8 | `docs/schedule.html` showed an SMS button on desktop; the blueprint specifies OS-aware `sms:`/`mailto:` on mobile, helper on desktop. | Added a coarse-pointer/UA check: SMS is hidden off-mobile, the hint changes, and the "no windows work" fallback uses `mailto:` on desktop. |
| A9 | `portals/train-my-portal.md` lacked the "tab checks" its blueprint comment names. | Added an explicit single-tab check to Step 1. |
| A10 | `client_fee_cap` (bid window) vs `client.fee_cap` (order) — same concept, two names, no statement of which wins. | Documented the copy relationship in `bids.template.json` and `/bids` step 1: the order is authoritative, the window is a snapshot. |
| A11 | README named an identifier that does not exist (`staleAfterHours`; the code says `STALE_HOURS`). | README corrected to `STALE_HOURS`, with a check that the name and the `72` value stay in sync. |
| A12 | **User decision, left alone:** whether portal training should be a first-class `/train` command after all. | Folded into `/setup train` to match the blueprint's nine-skill list. Reverting is a policy edit to `SKILLS.md` + `AGENTS.md` §1 table, not a code change. Flagged here rather than silently kept. |

## 6. Deliberate additions beyond the blueprint

These are build/verification tooling and project records, not product features. They add no operational capability and change no guardrail.

| Addition | Why |
|---|---|
| `tools/init-workspace.mjs` | The blueprint says `workspace/` is "created locally by `/setup`". A model hand-writing eight state files is how the `role` lock silently breaks; one idempotent script now owns that shape. |
| `templates/panel.template.json` | `workspace/panel.json` is in the blueprint's tree but had no schema. |
| `tests/verify.mjs` | The mission requires a test step; the repo had no way to prove any of the above. |
| `todo.md`, `history.md`, `AUDIT.md` | Project records requested by the mission. |
| `package.json` | Exists only to expose `npm run setup` / `npm run migrate` / `npm test`. No dependencies. |
| `index.html`, `llms.txt`, `robots.txt`, `sitemap.xml` | Public front door, requested by the owner and mirroring the sister kit's site pattern. The blueprint scopes `docs/` only as "GitHub Pages static site"; it does not name a landing page. See §10. |
| `.github/workflows/pages.yml`, `.github/workflows/ci.yml` | Pages publication of public assets only, and CI running the suite. The blueprint says nothing about CI; the sister repo has both. Not runtime features. |

## 7. Additive structure inside `AGENTS.md`

`AGENTS.md` §0 (mission and non-goals) and §9 (failure-precedence order) are not in the blueprint's text. They add no permission and relax no rule: §1.3 still locks §2–§5, and the AIR, injection, danger-zone and SoR text is the blueprint's, unedited in substance. Recorded here so the divergence is visible rather than assumed.

## 8. Present but not verifiable on this machine

Labelled untestable in `README.md` and `todo.md`; repeated here so this audit is not read as a claim of coverage.

| Item | Why untestable here |
|---|---|
| `/setup train`, `/sweep`, `/dispatch`, `/chase`, `/sync` against a live portal | No AMC portal access, no credentials, and the kit intentionally ships no playbook. Contracts and dry-run behavior are specified; live behavior is unproven. |
| `docs/schedule.html` visual layout | Compiles and is logic-checked; never rendered in a browser. |
| GitHub Pages hosting | Requires the repo owner to enable Pages (root `/`, not `/docs`). |
| Real Email/SMS connectors | No connector bound in this environment; the `mailto:`/`sms:` fallback is what is exercised. |

## 9. How this audit is enforced

`tests/verify.mjs` now carries a `spec consistency` section (12 checks) covering: role spelling, no locked-rule config switches, no dead config fields, every documented `ops-profile` path existing in the schema, no nested field named bare, panel shape agreement, no route to a removed `/train`, npm scripts resolving, no dead artifact, the OS-aware picker, the `STALE_HOURS` identifier, and the training tab check.

A second section, `landing page (seo + aeo)` (11 checks), pins the public site: the JSON-LD graph is parsed as JSON and must contain the `WebSite`, `Person`, `SoftwareApplication` (`price: "0"`, MIT, free) and `FAQPage` nodes; **every FAQ answer must also be visible text on the page**, so structured data cannot claim anything a reader cannot see; canonical/OG/Twitter/robots metadata must be present; exactly one `h1`; the install prompt must contain the real install commands and the page must not link a release asset the repo does not publish; no remote scripts, styles, fonts or iframes; internal anchors resolve; `robots.txt` and `sitemap.xml` agree with the canonical URL and exclude the `noindex` picker; the Pages workflow's `cp` sources all exist and it publishes nothing internal; and the README names the site and every metadata file. Run `npm test`.

## 10. Public site (added after the audit, at the owner's request)

Compared against `github.com/Spuds0588/Title-Agent-Kit` at `de505e8`. Mirrored: root `index.html`, `llms.txt`, `robots.txt`, `sitemap.xml`, a Pages workflow that assembles a `_site/` from public assets only, and a site test section that parses JSON-LD instead of regex-matching it.

Deliberate divergences, both recorded rather than accidental:

* The sister page omits `FAQPage` structured data because it has no FAQ section. Ours renders six visible Q&As and declares them, which satisfies the same principle (nothing in structured data that a reader cannot see) and is the whole point of AEO.
* The sister page links a release asset built by a tagging workflow. This repo publishes no releases, so the install prompt points at the branch archive and a test forbids a `releases/latest/download` URL. Adopting semver tags plus a release-zip workflow is a user decision, not something to invent here.

Not mirrored: the browser extension, the Python RPA packs and recorder, the county coverage packs, and the release workflow — none of them are in this kit's scope, and the kit is deliberately zero-Python.
