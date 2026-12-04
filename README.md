# AMC-Agent-Kit

Zero-infrastructure AI agent kit for appraisal and collateral operations. Automates appraiser scheduling, access follow-ups, bid comparison, and portal milestone sync — right from a desktop AI workspace, with built-in AIR (appraiser independence) compliance.

**Version:** `v0.1.0-experimental` · **Runtime:** your desktop AI harness, a folder, and a browser · **Backend:** none.

---

## Read this first: what v0.1 is and is not

This is an **untested, customizable starting point**. The maintainers do not have live access to commercial AMC portals (Mercury Network, Appraisal Scope, ValueLink, Reggora), so **no portal playbook ships pre-built**. You train your portal once with `/setup train`, and the kit writes a playbook into your own `workspace/` that the agent then follows.

What that means in practice:

| Claim | Reality in v0.1 |
|---|---|
| "Works out of the box" | It works out of the box **for the files it ships** (schemas, templates, link builder, dry-run trace). Your portal must be trained before any portal write. |
| "Automates your portal" | It automates the *reading* and the *checking*, and it fills in portal fields for you to confirm. It does not click dangerous controls, ever. |
| "Compliant" | The AIR guardrails are hard-locked in `AGENTS.md` §3. They are not a legal opinion; your compliance team still owns your process. |
| "Tested against real portals" | Not in v0.1. Expect to hit unmapped screens. `/report-issue` exists for exactly that. |

Customize anything operational — cadences, wording, business hours, triggers, channels — by just asking the agent. **Statutory and safety rules (§2–§5 of `AGENTS.md`) cannot be talked away.** Only a human editing that file can change them.

---

## Requirements

* A desktop AI harness with **local file tools** and **browser/connector tools** (e.g. Claude Cowork, or any MCP-compatible harness with a filesystem + browser MCP). Web-only chat cannot use this kit — it needs to write `./workspace/`.
* A browser session you can log into your AMC portal with. The kit never touches your credentials.
* Optional: an Email/SMS connector. Without one, the kit falls back to `mailto:`/`sms:` links and the local composer — still functional, just more clicks.
* Node 18+ for `npm run setup` (the workspace scaffolder) and `npm test`. That is the whole dependency: no packages, no lockfile, no install step. The browser helpers are plain script tags and the agent skills need nothing at all — but the scaffolder is the only sanctioned way to create `workspace/`, so treat Node as a requirement rather than a nicety.

---

## Quickstart (10–15 minutes)

1. **Get the folder.** Clone it, or download the branch archive:
   ```bash
   git clone <REPO_URL> amc-agent-kit
   ```
   No release zip is published yet, so the one-prompt install on the landing page uses the branch archive instead: `https://github.com/Spuds0588/AMC-Agent-Kit/archive/refs/heads/main.zip`.
2. **Open the folder in your desktop agent harness** as the workspace root. Not a parent folder — the kit assumes it is the root.
3. **Scaffold, then run `/setup`.** `npm run setup` (or `node tools/init-workspace.mjs`) creates `workspace/` deterministically — every state file from the templates, safe to re-run, and it will not overwrite anything you have edited. Then `/setup` interviews you once and fills in `workspace/ops-profile.json`. It starts with `dry_run: true`. Leave it true.
4. **Run `/setup train`.** Follow `portals/train-my-portal.md` with your portal open. This is the only step that requires your attention for more than a minute: you show the agent your order list, one order detail, and your scheduling + note fields.
5. **Run `/sweep` in dry run.** Read the trace. It should show what it *would* do for each active order and send nothing. If the trace is wrong, fix the playbook — that is cheaper than fixing an email.
6. **Flip `dry_run` to `false`** in `workspace/ops-profile.json` once the dry-run trace reads correctly, and start with one order, not the whole queue.

Nothing is created at the repo root by `/setup` except under `workspace/`, which is git-ignored. Upgrading the kit later replaces kit files and leaves `workspace/` untouched.

---

## The daily loop

| Skill | What it does | Leaves behind |
|---|---|---|
| `/setup` | One-time interview: role, hours, channels, nudges, bidding | `workspace/ops-profile.json` |
| `/setup train` | Trains your portal into a playbook (`/setup verify` re-checks the selectors) | `workspace/portal-playbook.md` |
| `/sweep` | Reads the live portal queue, reconciles with local orders, reports drift | updated `orders/active/*`, audit log |
| `/dispatch` | Sends the initial access/scheduling outreach for accepted orders | `INTENT` → `SENT` records, `jobs.json` |
| `/bids` | Collects and scores quotes side-by-side (**`AMC_COORDINATOR` only**) | `workspace/bids.json` |
| `/chase` | Nudges within the configured cadence and nudge cap | audit log, `jobs.json` |
| `/sync` | Writes confirmed milestones into the portal, verify-before-write | `SYNCED` records |
| `/escalate` | Packages anything stuck into a human-sized handoff | `jobs.json` `HANDED_OFF`, `action-queue.md` |
| `/report-issue` | Produces a PII-scrubbed defect report for upstream | clipboard-ready text |
| `/scrub-playbook` | Re-redacts codes and stale PII across the workspace | scrubbed files |

Full contracts: [`SKILLS.md`](SKILLS.md). Browser/extraction mechanics: [`TOOLS.md`](TOOLS.md). Non-negotiable rules: [`AGENTS.md`](AGENTS.md).

---

## What success looks like in a pilot

Not revenue. These, and all of them are computable from `workspace/logs/audit-YYYY-MM.jsonl`:

| Metric | How to compute it | Pilot target |
|---|---|---|
| Setup time | clock time from unzip to the first clean dry-run sweep | under 15 minutes |
| Orders reconciled without a handoff | `sweep` rows with no `HANDED_OFF` job ÷ total rows | above 80% |
| Scheduling latency | `milestones.confirmation.at` − `created_at`, business hours only | 1–2 business days faster than the desk's baseline |
| Nudges per order | count of `SENT` records for one order | ≤ 2, and never above the configured cap |
| Wrong-order syncs | `SYNCED` records whose address check failed | **0** |
| AIR incidents | outbound messages containing a banned phrase | **0** |

The last two are not metrics to improve, they are defects. A single wrong-order sync or AIR incident stops the pilot until the playbook is fixed — the whole point of the verify-before-write rule is that this number never becomes a rate.

---

## What "confirmed" means here

This is the rule that saves the most orders, so it gets its own section.

* Appraiser says *"I can do Tuesday 10–12 or Wednesday 2–4"* → `PROPOSING_TIMES`.
* Access contact says *"Tuesday works"* → still `PROPOSING_TIMES`. Two windows do not agree with each other.
* Both parties agree on **one specific date and time** → `CONFIRMED_SCHEDULED`, and only then may the portal's `Inspection Scheduled` be set.

A window is not a date. "Anytime Tuesday" is not a time. The kit will refuse to sync a confirmation it cannot pin to a single timestamp, and that refusal is the feature.

---

## AIR compliance in one screen

`12 CFR § 1026.42` makes the appraiser independent of the people who have an interest in the value conclusion. The kit enforces the parts that software can enforce:

* **Role lock.** In `LENDER_PROCESSOR` mode, bidding, appraiser selection, fee talk, and appraiser outreach are hard-blocked. Scheduling routes through the access contact or the AMC desk.
* **Toxic fields never leave.** Contract price, loan amount, LTV, target or prior value, and rate-lock/closing pressure are stripped from every outbound message and every shared link. `vendor/maillayer.js` rejects those field names by name.
* **Note separation.** Portal notes are treated as client-visible unless your playbook maps an AMC-only note path. Fee comparison never goes in a client-visible note.
* **No autonomous award.** `AMC_COORDINATOR` can score bids objectively (fee vs. cap, quoted turn time, panel tier) and recommend. A human confirms.

See `AGENTS.md` §3 for the authoritative text. If your compliance team needs different wording, they edit the file.

---

## Sharing scheduling links (`docs/schedule.html`)

The kit ships a static mobile page that turns a set of candidate windows into a one-tap "this works for me" reply — no backend, no database, no accounts.

```js
// Console or from a script; vendor/maillayer.js must be loaded.
const link = MAILlayer.buildScheduleLink({
  base: 'https://<you>.github.io/amc-agent-kit/docs/schedule.html',
  orderId: 'ORD-1042',
  address: '1841 Alder St',
  slots: ['2026-12-08T10:00/2026-12-08T12:00', '2026-12-09T14:00/2026-12-09T16:00'],
  replyTo: 'coordinator@example.com'
});
```

The payload lives in the URL **fragment** (`#...`), which is never sent to a server. The allowlist is explicit: `orderId`, `address`, `slots`, `replyTo`, `ts`. Anything else throws — that is how the AIR guard is enforced at the link layer.

**Hosting:** the site is published by `.github/workflows/pages.yml` — Settings → Pages → Source: **GitHub Actions**. The workflow assembles a `_site/` containing only public assets (`index.html`, `llms.txt`, `robots.txt`, `sitemap.xml`, `docs/schedule.html`, `templates/operator-composer.html`, `vendor/maillayer.js`) and fails the build if the composer's module, the install prompt or the author credit is missing. It never publishes `workspace/`, the instruction files or the tests.

The site is `https://spuds0588.github.io/AMC-Agent-Kit/` and the picker lives at `https://spuds0588.github.io/AMC-Agent-Kit/docs/schedule.html`. If you deploy from a branch instead of Actions, serve the repository **root**, not `/docs`: the picker loads `../vendor/maillayer.js`.

---

## The public site

`index.html` is the front door for AMC coordinators, processors and owners who want AI in the workflow without a new platform bill. It is a single self-contained page: no CDN, no webfonts, no analytics, no cookie banner.

* **SEO** — canonical URL, Open Graph and Twitter cards, `robots` directives, `author`/`audience` metadata, and a `<script type="application/ld+json">` graph describing the `WebSite`, the maintainer (`Person`), the `SoftwareApplication` with `price: "0"`, and the `FAQPage`.
* **AEO** — `llms.txt` gives answer engines a plain summary including the limits, `robots.txt` points at `sitemap.xml`, and every FAQ answer in the structured data is also rendered as visible text, so nothing is claimed to a crawler that a reader cannot see.
* **Honesty constraint** — the page states the experimental status, that no portal playbook ships, and that the tool is not legal advice. It names no portal it has not verified and links no release asset that does not exist.

`npm test` checks all of that mechanically: the JSON-LD is parsed, not regex-matched, and each FAQ answer must appear on the page.

The page shows a stale-link warning when the payload timestamp is older than 72 hours. If you need a different threshold, edit `STALE_HOURS` in `docs/schedule.html` — that constant is the single source of truth for the warning (there is deliberately no `ops-profile.json` field duplicating it). On a phone it offers `sms:`/`mailto:` replies; on a desktop it shows email and copy only, because `sms:` cannot reach a phone from a laptop.

---

## Repository map

```text
amc-agent-kit/
├── README.md                     you are here
├── AGENTS.md                     locked persona, AIR, injection defense, SoR, lifecycle
├── SKILLS.md                     the nine skill contracts
├── TOOLS.md                      connector probe, extraction waterfall, write-before-send
├── todo.md                       v0.1 build tracker
├── history.md                    append-only build log and decisions
├── AUDIT.md                      spec-vs-repo audit: every blueprint item, present or missing
├── index.html                    public landing page (SEO + AEO), zero CDN
├── llms.txt                      AEO summary for AI assistants, including the limits
├── robots.txt                    crawler rules; excludes the shared-link picker
├── sitemap.xml                   landing page + operator composer
├── .github/workflows/            pages.yml (public site) · ci.yml (npm test on main and PRs)
├── portals/
│   ├── train-my-portal.md        4-step guided portal training
│   └── portal-playbook.template.md   target schema → workspace/portal-playbook.md
├── tools/
│   ├── dom-extractors.js         read-only table/form extractors with [AMC-KIT] logs
│   └── init-workspace.mjs        deterministic, idempotent workspace scaffolding
├── templates/
│   ├── ops-profile.template.json
│   ├── order-state.template.json
│   ├── bids.template.json
│   ├── jobs.template.json
│   ├── panel.template.json       optional local appraiser panel
│   ├── outreach-scripts.md
│   └── operator-composer.html    zero-CDN local composer
├── docs/
│   └── schedule.html             mobile slot/access picker
├── vendor/
│   └── maillayer.js              zero-CDN mailto/sms/webmail/copy helper + link codec
├── tests/
│   └── verify.mjs                dependency-free structural + behavior checks
└── workspace/                    created by /setup — git-ignored, never upgraded over
```

---

## Verifying your copy

```bash
npm test          # or: node tests/verify.mjs
```

The harness checks that every JSON template parses and carries its required keys, that no template ships real PII, that the AIR guard actually rejects toxic field names, that the schedule link round-trips, that the DOM extractors behave against a synthetic table, that the workspace scaffolder is idempotent and refuses to overwrite a trained playbook, that the HTML is genuinely zero-CDN, that the landing page's JSON-LD parses with every FAQ answer visible on the page, that its declared text colours clear WCAG AA and its focus ring stays visible against the dark footer, that the Pages workflow only copies files that exist, and that every relative link in the docs resolves. It does not test your portal — only you can do that.

---

## Upgrading

1. Replace the kit files (everything except `workspace/`) with the new release.
2. Run `/setup` in **verify** mode: it re-reads `workspace/ops-profile.json` and adds any new keys with defaults, without touching the values you set.
3. Run `/setup verify` if the release notes mention a playbook schema change. It re-checks your selectors and reports broken ones instead of overwriting them.
4. Run `npm test` if you want the structural check on the new files.

Your `workspace/` is the only thing that matters. Back it up like it is your job — because operationally, it is.

---

## Honest limitations

* No portal ships pre-trained, and selectors break when vendors redesign. Run `/setup verify` when a step reports `SELECTOR_MISS`.
* Connector coverage varies by harness. Without an email connector, sends become `mailto:`/`sms:` handoffs, which are reliable but not hands-free.
* The kit cannot verify that a human's confirmation is truthful — only that both parties stated the same specific time.
* Nothing here is legal advice. `AGENTS.md` §3 encodes a conservative reading of `12 CFR § 1026.42`; your compliance team owns the final word, and they can edit the file.
* v0.1 has no telemetry, by design. Feedback is whatever you choose to paste into `/report-issue`.

---

## Feedback

Run `/report-issue`. It produces a PII-scrubbed report (IDs and selectors only, no addresses, no contacts, no codes) that you can paste into a GitHub issue or send to the maintainer. Include the `[AMC-KIT]` trace lines — they are designed to be safe to share.

## License

See [LICENSE](LICENSE).
