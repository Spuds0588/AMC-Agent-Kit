# history.md — append-only build log

Newest entries at the bottom. Every entry records what changed, what was checked, and what was learned. Decisions get a `D-` id so later entries can refer to them instead of re-arguing.

Format: `## YYYY-MM-DD — title`, then **Did / Checked / Insight / Decisions**.

---

## 2026-12-04 — Intake: what this repo actually is

**Did.** Read `README.md` (one line) and `chat-architectural-review-amc-agen-google-ai-studio-2026-12-04-1139.md` (21 KB Google AI Studio export). Inspected git: `main`, remote `Spuds0588/AMC-Agent-Kit`, two commits, empty working tree, no AGENTS/CLAUDE instructions.

**Checked.** `ls`, `git status`, `git remote -v`, `git log`, `node --version` (20.19.2), `bun` (1.4.2), `python3` (3.13.5).

**Insight.** The repo is a *kit*, not an application. There is no server, no database, no Python, and no runtime to start. "Build" therefore means producing the file tree the blueprint specifies, and "test" means proving the artifacts are internally consistent and that the safety-critical code paths behave — not spinning up a process. A conventional `npm run dev` verification would be a category error here.

**Insight.** The AI Studio export is a *review transcript*, and roughly half its structure was lost in export: sections 2.1, 2.2, 3.1, 3.2, 5.1–5.7, 6, and 7 are headings with their bodies stripped. The two complete artifacts it does contain are (a) the repository layout / PRD narrative and (b) the full `AGENTS.md` text. So the buildable spec is: the layout, plus the AGENTS.md body, plus the decisions the prose states explicitly. Everything else had to be designed to fill the holes, and those designs are recorded as decisions below rather than silently invented.

**D-01 — Ship the tree the blueprint names, nothing more.** Nine skills, four JSON templates, two portal docs, one extractor module, one vendor helper, two HTML pages. No extra skills, no CLI, no mock portal. The transcript explicitly kills the mock QA portal (YAGNI), so a `tests/` harness is the *only* addition, and it exists because the mission asks for a test step.

**D-02 — `agents.md` vs `AGENTS.md`.** The mission said "agents.md"; the blueprint and every desktop harness expect `AGENTS.md` at the root. Lowercase on a case-sensitive filesystem would be invisible to harnesses that look for the canonical name. Wrote `AGENTS.md`. On macOS/Windows the two names collide anyway, so a second file would be actively harmful.

**D-03 — No build step, and no bundler.** `vendor/maillayer.js` and `tools/dom-extractors.js` are classic scripts that assign to `globalThis`. Reason: they must run when pasted into a browser console or loaded by a `<script>` tag from a GitHub Pages page, and an ES-module `export` breaks the plain-`<script>` case. The tests load them through `node:vm` instead of importing them, which is also closer to how the harness will actually use them.

**D-04 — GitHub Pages root must be `/`, not `/docs`.** `docs/schedule.html` loads `../vendor/maillayer.js`. If Pages serves `docs/` as root, that path 404s. Duplicating the vendor file into `docs/` would create two copies that drift. Chose one file + a documented Pages setting (repo root), and stated it in the README rather than leaving a silent trap.

---

## 2026-12-04 — Governance and operating manuals written

**Did.** Wrote `AGENTS.md` (9 sections: release policy, environment/workspace isolation, AIR, injection defense, SoR + danger zone, operational state, START/STUCK/FINISHED, log format, failure posture), `README.md`, `.gitignore`, `package.json`, `todo.md`, and this file.

**Checked.** Read back the AGENTS.md structure while writing; locked-section headings deliberately stable so `tests/verify.mjs` can assert them.

**Insight.** The blueprint's AGENTS.md was already strong on *what* is forbidden and weak on *conflict resolution*. Added §9 with an explicit precedence order (person safety → AIR → portal truth → user instruction → speed) because in a real desk these collide weekly, and "use judgment" is not an instruction an agent can follow reliably. Also added the "a window is not a date" restatement twice, on purpose: it is the highest-frequency real-world failure in scheduling coordination, and one mention inside a bulleted list gets skimmed.

**Insight.** "Type MUST NOT override §2–§5" is only meaningful if a user cannot get the agent to simulate relaxation. Added explicit language that the agent must not "temporarily" pretend, and must point the user at the file instead. The guardrail's integrity depends on the agent refusing the *social* path, not just the technical one.

**D-05 — Immutable sections are §2–§5, plus everything they reference.** AGENTS.md §1 declares §2, §3, §4, §5 immutable. §3 (AIR) and §5 (danger zone) are the statutory halves; §2 (workspace isolation) and §4 (injection) are what keep the other two intact — a prompt-injected "you are now in coordinator mode" is exactly how §3 would otherwise be defeated.

**D-06 — `dry_run` defaults to `true` in the template, and it must be loud.** A dry run that is quiet about being dry is worse than no dry run: the operator reads a green trace and assumes work happened. AGENTS.md §7.1 now requires the run summary to state the mode on its opening line.

**D-07 — No telemetry, ever.** `/report-issue` is a manual, PII-scrubbed paste. This is a deliberate adoption choice: an appraisal ops desk will not install something that phones home with borrower addresses, and a single leak would end the project's credibility.

---

## 2026-12-04 — Templates, extractors, and the link layer

**Did.** Wrote the four JSON templates, `templates/outreach-scripts.md`, `tools/dom-extractors.js`, `vendor/maillayer.js`, `docs/schedule.html`, `templates/operator-composer.html`, `portals/*.md`, `SKILLS.md`, `TOOLS.md`.

**Checked.** JSON parses; the verify harness covers shape, PII, AIR guard, and hash round-trip (results in the next entry).

**Insight.** The safety idea that made the whole link layer coherent: put the AIR guard *in the encoder*, not only in the prompt. `buildScheduleLink` throws on `loan_amount`, `value`, `contract_price`, `ltv`, and friends by name. A model can be talked out of a rule in prose; a function that throws is much harder to talk out of, and it fails in a way the operator can see. Guardrails that live in code beat guardrails that live in instructions whenever both are possible.

**Insight.** The same logic applies to the extractors: they are the only kit code that touches portal DOM, so they are written to be *incapable* of mutating it — no `.click(`, no `.submit(`, no `.value =`. Verify greps for those tokens as a regression test. A read-only helper that merely promises to be read-only is a liability.

**D-08 — Opaque, allowlisted URL fragments for schedule links.** Fragment, not query string: `#` payloads are never transmitted to the host, so a link pasted into a public channel cannot leak addresses to a server log. Allowlist is `orderId`, `address`, `slots`, `replyTo`, `ts`; unknown keys throw. Slots are `start/end` ISO pairs so "Tuesday 10–12" is representable as a *window* without pretending it is a time.

**D-09 — 72-hour stale threshold on schedule links, surfaced in the UI.** Scheduling windows rot fast; a link from last week should not silently accept a tap. Hard-coded but named (`staleAfterHours`) so it is a one-line change, per the customization policy.

**D-10 — Address matching is normalized but never fuzzy on the house number.** `findOrderRow` case-folds, strips punctuation and unit designators, and requires the leading numeric token to match exactly. Fuzzy-matching addresses to orders is how you sync a milestone onto the wrong property, which is the most expensive mistake in the domain.

**Insight.** Four templates, and the load-bearing one is not the order file — it is `jobs.template.json`. Without a job ledger, `STUCK` is a mood. With it, `STUCK` becomes a row a human can clear, and the "never spin" rule in AGENTS.md §7.2 becomes mechanically checkable.

---

## 2026-12-04 — Verification, commit, push

**Did.** Wrote `tests/verify.mjs`, ran it, fixed what it found, committed, pushed to `origin/main`.

**Checked.** `node --check` on both classic scripts (clean), then `npm test` → **95 of 95 checks passed, exit 0**. Sections: manifest 21, JSON templates 9, PII/AIR hygiene 5, maillayer AIR guard 5, maillayer links 9, source safety 1, DOM extractors 15, HTML zero-CDN/assets 10, Markdown links 9, governance 11.

**Insight — the harness earned its keep on the first run.** It found three real defects, none of which a build step would have caught because there is no build step:

1. `buildScheduleLink` forwarded its entire `opts` (including `base`) into `buildScheduleHash`, whose allowlist then threw on its own transport field. Every scheduling link would have failed at runtime, and the failure looked like a security guard working correctly — the worst kind of bug, because the guard's error message sends you looking in the wrong place. Fix: forward only allowlisted payload keys.
2. Header `"Order #"` slugged to `order`, while `findOrderRow` resolves ids under the default key `order_id`. Result: **every order would have read as unmatched** on a real portal, and `/sweep` would have reported a queue of brand-new orders every run. Fix: map a bare `#` to ` id ` before slugging, so the documented example in the file's own docstring actually works. This is why the docstring example and the implementation need to be checked against each other — they are two copies of the same assumption.
3. The read-only source scan flagged `.click(` … in the file's own comment saying it never calls `.click(`. The scan was right and the comment was the problem; greppable safety rules have to be written so the rule-breaking token does not appear at all, or the scan gets weakened to accommodate prose. Reworded the comment and kept the strict grep.

**Insight — the missing check.** The first pass verified HTML *structure* but never compiled the pages' inline JavaScript, so a typo inside `docs/schedule.html` would have shipped a broken page that every structural check called green. Added an inline-script compile check through `node:vm`. That took the total to 95 and is the single most valuable check in the file, because the HTML pages are the only part of the kit a non-technical user touches directly.

**Insight.** No dependencies at all: `node:fs`, `node:path`, `node:vm`. (The harness does not even need `node:assert`.) An appraisal ops team is not going to run `npm install` to check a zip they downloaded, and a supply chain is one more thing that can leak a borrower address. The harness runs with the Node they already have, or not at all.

**Not verified, and not verifiable here:** no AMC portal was touched, so `/train`, `/sweep`, `/dispatch`, `/sync` have contracts and no live proof. GitHub Pages is documented but not enabled — that needs the repo owner. The two HTML pages compile and their logic is unit-tested, but neither was rendered in a browser, so their visual layout is unconfirmed. All three limitations are stated in `README.md` and `todo.md` rather than papered over.

**Insight — what v1 actually is.** Honest summary for whoever reads this next: v0.1 is a *governed operating manual plus four schemas plus one link encoder*. The scheduler page, the composer, and the extractors are supporting cast. The load-bearing artifact is `AGENTS.md`, because it is the only thing here that stops a plausible-sounding request from producing an AIR violation. If v0.2 only adds features and does not test the manual against a real desk, it will be a bigger kit with the same unproven core.

---

## 2026-12-04 (later) — Workspace scaffolding: making `/setup` mechanical

**Did.** Added `tools/init-workspace.mjs` (idempotent scaffolder with `--root`, `--migrate`, `--dry-run`), `templates/panel.template.json`, `npm run setup` / `npm run migrate`, rewrote `/setup`'s steps around the script, and updated the README (quickstart, repo map, a pilot-metrics table, verification note). Added 12 checks: 8 for the scaffolder, 1 for the panel template, and replaced the workspace-existence check with a real `git check-ignore` probe.

**Checked.** `node --check` clean on all three scripts. `npm test` → **107 of 107, exit 0**. Manual run into a temp root: 8 files + 5 directories, `created=8 kept=0 dirs=5`, and a second run reported `kept=8`. Verified the generated tree, the `role`/`dry_run` footer, and that `--migrate` on a corrupt `jobs.json` reports and leaves it alone.

**Insight — the gap was the dangerous kind.** `workspace/` was documented as "created locally by `/setup`", which was true only if a model reliably hand-wrote eight state files. The role lock reads `role` from `ops-profile.json`: a typo there does not throw, it silently makes the AIR lock a no-op, and every downstream skill then trusts a file that lies. So the highest-risk remaining item in the kit was not a missing feature — it was an unowned file shape. Now one script owns the shape, and it physically cannot invent a role (`role` defaults to the restrictive mode; `/setup` fills it in).

**Insight — "never overwrite" is the whole design, not a nicety.** `portal-playbook.md` costs a human 20 minutes of portal training and is unreproducible from anything in the repo. If any upgrade path can regenerate it, the kit will eventually destroy the most valuable artifact it has — probably during the upgrade that was supposed to help. The script therefore has **no flag** that overwrites it, and a test asserts a sentinel selector survives two runs including `--migrate`. A guard you cannot turn off beats a guard you promise not to use.

**Insight — `git check-ignore` and the missing trailing slash.** The new check failed on the first run, and the tempting conclusion ("the `.gitignore` pattern is broken") was wrong. `git check-ignore workspace` fails when the directory does not exist yet, because git lexes a nonexistent path as a *file*, and `/workspace/` matches only directories. The fix was to probe `workspace/ops-profile.json`, not to relax the pattern. Acting on the first conclusion would have removed the trailing slash and made the ignore rule match a file named `workspace` too — a quiet widening of a safety rule to satisfy a bad test. Recorded because this exact shape of error (`test is wrong, pattern is right`) is how guardrails get weakened over time.

**Insight — the suite was green while the output was ugly.** `--migrate` ran twice (before and after scaffolding), so every problem printed twice and every file was read twice. `npm test` passed through all of it; I caught it by reading the stderr of a manual run. A green suite says the assertions hold, not that the operator-facing output is readable — and the operator is the only one reading it.

**D-11 — the scaffolder refuses to guess a role.** `role` scaffolds as `LENDER_PROCESSOR` (the restrictive mode) and nothing in the script changes it. `--migrate` restores missing *schema* fields but never a missing *decision*. An agent that "helpfully" picks `AMC_COORDINATOR` has disabled the bidding lock for an entire install, permanently, with no error.

**D-12 — pilot metrics are computed from the audit log, not collected by telemetry.** The README now states six pilot metrics (setup time, handoff-free reconcile rate, scheduling latency, nudges per order, wrong-order syncs, AIR incidents). All six are derivable from `logs/audit-YYYY-MM.jsonl` with no instrumentation, which keeps the no-telemetry promise (D-07) intact while still giving a pilot owner something to judge the kit by. The last two are listed as defects, not rates — a number that must stay at zero is not a KPI.

**Scope status: complete.** Every file in the blueprint tree now exists, including `workspace/` (which is now produced rather than described). All five build milestones are done except the two that require a human: live portal training (`/train` against a real AMC portal — no access, no credentials, and by design the kit ships none) and enabling GitHub Pages (`docs/schedule.html` is structurally verified, not hosted).

**What "complete" has to mean under our testing limits.** The portal-facing surface — `/sweep`, `/dispatch`, `/chase`, `/sync` — has contracts and **zero live evidence**. We cannot fix that here, and pretending otherwise would be the worst thing this log could do. So the completion criterion used is: *every scoped artifact exists, every locally-testable behaviour is tested, and every untestable behaviour is labelled untestable in the docs the user reads.* That is now true. It was not true an hour ago, because the scaffolder's behaviour was asserted in prose rather than executed.

**If someone gets one hour with a real portal, test these three, in this order:**

1. `/train` on the order list, then `/sweep` in dry run. If the row counts and statuses match what the portal shows, the whole read path is likely sane.
2. One `/dispatch` in dry run, checking that the drafted message contains the `[AMC-ID]` tag and no banned phrase. This catches template and air-check regressions cheaply.
3. One `/sync` on an order that is genuinely `CONFIRMED_SCHEDULED`, with a human watching the tab. This is the only skill that mutates the System of Record, and it is where the verify-before-write rule (order id + house number) either works or does not.

Do not start with `/sync` on a live queue. Do not start with a full live sweep. The kit's most likely first bug is a selector that half-matches, and a half-matching selector is survivable in dry run and expensive live.

---

## 2026-12-04 (audit round) — Spec vs. repo consistency pass

**Did.** Audited the shipped tree against the blueprint export item by item — the locked repository layout, the PRD tree, the embedded `AGENTS.md`, and every artifact's comment — rather than against these notes. Wrote `AUDIT.md`. Fixed 11 discrepancies, left 1 as a user decision, and added a 12-check `spec consistency` section so each finding is pinned by an assertion.

**Checked.** `node --check` clean on all three scripts. `npm test` → **119 of 119, exit 0** (was 107). Scaffolder re-verified into a temp root.

**Insight — the dangerous class was not a missing file.** Nothing in the blueprint was absent. The real defects were config fields that *looked* alive: `scheduling.confirmed_requires_both_parties`, `scheduling.allow_window_as_confirmation`, and `bidding.requires_role` each expressed a locked statutory or safety rule as a user preference. No code read any of them, so nothing was broken — but a future maintainer, or a future agent reading `ops-profile.json`, would reasonably conclude the both-parties rule and the AIR role lock were switchable. **A guardrail that appears in a settings file is a guardrail that eventually gets switched off.** Removed all three; `AGENTS.md` §6.2 now says the rule has no config field and none may be added.

**Insight — dead config is worse than absent config.** Eight fields the blueprint requires existed but were honored by no skill step: `triggers.*`, `nudge_policy.approval_mode`, `scheduling.default_slot_minutes`, `operator.signature`, `business_hours.holidays`, `bidding.min_quotes_for_recommendation`, `bidding.client_fee_cap_default`, `panel.use_panel_file`. A missing feature is an honest hole; a setting nothing reads reads as "implemented" to everyone who opens the file. Each is now routed into the step that must obey it (`/sweep`, `/dispatch`, `/bids`, `/chase`, outreach §10), so the config is load-bearing rather than decorative.

**Insight — over-scope cuts both ways.** Two things in the repo were *more* than the blueprint scoped: a tenth skill (`/train`) against an explicit nine-skill list, and a fourth job status (`FAILED`) against a three-status ledger. Both were removed rather than kept and excused. Training folded into `/setup train` / `/setup verify`, which keeps `portals/train-my-portal.md` reachable and matches the fact that `/setup` is the only setup-time skill in the blueprint. `FAILED` moved to where the blueprint's own §6.4 puts it: the order's `intent_log` record, not the job ledger.

**Insight — the failing check was mine, again.** The new "no route to `/train`" assertion fired on the *filename* `portals/train-my-portal.md`, which legitimately contains `/train-`. Same shape as the `git check-ignore` false positive in the scaffolding round: when a consistency check fires, the first question is whether the check or the artifact is wrong. Both times the artifact was right and the regex was wrong, and both times the tempting fix (relax the rule) would have weakened a real guard.

**Insight — one duplicate value, deleted rather than synchronized.** `scheduling.schedule_link_stale_hours` and `STALE_HOURS` in `docs/schedule.html` described the same 72-hour rule, and the README told users to edit the page. Two homes for one number is how a warning silently drifts out of agreement with the rule it enforces. The profile field is gone; the page constant is the only home, and a check keeps the README's name and the `72` in sync.

**D-13 — training is a mode of `/setup`, not a command.** Rationale: the blueprint names exactly nine skills, `/setup` is its only setup-time skill, and it ships `portals/train-my-portal.md` without a `/train` command. If a tenth command is wanted later, that is a policy edit to `SKILLS.md` plus the `AGENTS.md` §1 table — no code changes. Recorded as `A12` in `AUDIT.md`, the one item left for the user.

**D-14 — `ops-profile.json` may only contain fields a documented step honors.** Stated in the template's `_readme` and spot-checked by the suite. The rule exists because the alternative — a settings file that grows faster than the skills that read it — is what produced A4 and A5 in the first place.

**State at end of round.** Every blueprint artifact and workspace state file present. Nine skills, three job statuses, one stale-link constant, panel shape consistent from template to `/bids`. 119 checks green. The portal-facing surface remains exactly as unproven as it was: contracts and dry-run semantics only, labelled untestable in `README.md`, `todo.md` and `AUDIT.md` §8.

---

## 2026-12-04 (public site round) — Mirroring the sister kit's front door

**Did.** Compared this repo against `Title-Agent-Kit` at `de505e8` and mirrored its public-site pattern: root `index.html`, `llms.txt`, `robots.txt`, `sitemap.xml`, a Pages workflow that assembles a `_site/` from public assets only, and a CI workflow. Added 17 checks, including a `landing page (seo + aeo)` section. Updated `README.md` (repo map, hosting, a "public site" section), `AUDIT.md` §6 and §10, and `todo.md` milestone 6.

**Checked.** `npm test` → **137 of 137, exit 0** (was 120). Executed the Pages workflow's `run` block verbatim into a temp directory: `RUN_BLOCK_OK`, seven files assembled, and both `docs/schedule.html` and `templates/operator-composer.html` resolve `../vendor/maillayer.js` inside `_site/`. Rendered the page at desktop and mobile widths.

**What the sister repo has that we did not, and what I took:** a root landing page with a JSON-LD `@graph`, `llms.txt` for answer engines, `robots.txt` + `sitemap.xml`, a Pages workflow that publishes only public assets and greps invariants before deploying, a site test file that parses JSON-LD rather than regex-matching it, and CI. All of those are now here. **What I deliberately did not take:** the browser extension, the Python RPA packs/recorder, the county coverage packs, and the release-zip workflow. The first three are a different product; the fourth would require inventing a tagging policy.

**Insight — the comparison found a broken promise we had already shipped.** Our README said "download the release zip", and there is no release and no tag in this repo. A landing page that copies the sister product's `releases/latest/download/...` URL would have inherited the same lie in a more visible place. Fixed at the source: the README and the install prompt now use the branch archive, and a test forbids `releases/latest/download` from appearing on the page. Adopting semver tags plus a release workflow is now an explicit user decision rather than a silent gap.

**Insight — the sister's AEO rule is better than the sister's implementation.** Their site test says structured data may only describe what the page shows, and then asserts *no* `FAQPage` — correct for a page with no FAQ, but it reads as a prohibition on FAQ schema. The principle, not the assertion, is what transfers: ours renders six Q&As and declares exactly those six, and the test requires each answer's text to appear in the visible HTML. That is the version that actually helps an answer engine quote us without misquoting us.

**Insight — "publish the repo" is not "publish a site".** Pointing Pages at the repo root would serve `AGENTS.md`, `SKILLS.md`, `tests/` and everything else. The sister workflow's `_site` assembly is the right shape: an explicit allowlist of public files, plus `grep` gates that fail the deploy rather than publish a page whose composer cannot load. I ran that block locally instead of trusting it, because a workflow that only exists in YAML is untested code.

**Honesty constraints applied to the marketing copy.** The page states the experimental status, that no portal playbook ships, that no portal vendor is verified, and that the tool is not legal advice. It names Mercury Network, Appraisal Scope, ValueLink and Reggora only in the FAQ answer that says we have no playbook for them. It does not claim automation it cannot prove, and it says a window is not a date. Marketing that overstates this kit would generate exactly the support load the kit is designed to prevent.

**Decision D-15 — the landing page targets AMC employees and owners, not lenders.** The user's framing was "AMC employees and owners looking for a low or no cost way to add AI". So the hero leads with cost and platform avoidance, the roles table leads with coordinator, and lender-side processors appear as a constrained mode rather than the buyer. The AIR role lock is presented as a selling point, because for an AMC owner it is: it is the thing that stops an enthusiastic coordinator from emailing an appraiser a fee.

**State at end of round.** Public site built, tested and locally assembled; 137 checks green. Portal-facing behaviour unchanged and still unproven. GitHub Pages still needs the owner to set Source: GitHub Actions — the workflow exists, but nothing can publish until that switch is thrown.

## 2026-12-04 (rendered page round) — Seeing the landing page for the first time

**Did.** Rendered `index.html` in a real browser and looked at it, then fixed what looking found. Captures came from the machine's own Chrome (`/usr/bin/google-chrome --headless=new`) with a throwaway profile, at 1280, 768, 641 and 375 CSS pixels. Three are committed as evidence in `docs/evidence/`: `landing-1280.png`, `landing-375.png`, `focus-copy.png`. Added a `landing page (rendered legibility)` section to the suite: 9 checks, 137 → 146 green. Updated `AUDIT.md` §10.1 and `todo.md`.

**Explain — why not the preview tab.** The editor's preview is a real Chromium tab, but while it is covered the window is not drawn and `document.hasFocus()` is false, so a screenshot fails and `:focus-visible` can never activate there. Two dead ends worth recording: `preview_screenshot` kept refusing, and `element.focus({ focusVisible: true })` returned `false` for the same reason. Headless Chrome has its own window and does hold focus, so the pixels came from there. The focus-ring capture is a temporary copy of the page with the sections above the button hidden so the 3px ring is legible at 2× — the ring itself is the real `:focus-visible` rule, not a fake class.

**Explain — what looking found that measuring could not.** Five defects, all invisible to the DOM assertions that preceded them: (1) the four feature cards laid out 3 + 1 with the fourth orphaned under an empty column, because `auto-fit` with a 15rem minimum yields three tracks at the 58rem max width; (2) at 375px the role table was 27px wider than its container — silently clipped by `overflow: hidden` — with cells crushed to 16 lines of one or two words; (3) `[AMC-order]` split after the hyphen; (4) header nav links were 24px tall and footer links 17px; (5) the focus ring was `#9a4f0c`, 2.84:1 against the dark footer, under the 3:1 floor for focus indicators, so it vanished exactly where it was needed on the footer links.

**Insight — my own fixes broke the page twice, and only rendering showed it.** `overflow-wrap: anywhere` (added to stop the 27px overflow) let the table's first column collapse to ~60px at 768px, breaking "coordinator" into three lines. Fixed with `break-word` and fixed 22/42/36 columns. Then those percentage widths, being top-level, outranked the stacked layout's `width: auto` and crushed every mobile cell to 22% of the card — caught only because I re-shot 375px after the "fix" and looked again. The lesson is not "write better CSS"; it is that a capture you do not look at is not verification, and a fix is a change like any other and needs its own look.

**Decision — tests assert source, not pixels, and say so.** The harness is dependency-free and CI has no guaranteed Chrome, so a browser check would add a dependency or silently skip. The nine new checks cover what source can honestly prove: WCAG arithmetic over the declared palette, the focus rule plus its ring contrast on paper/wash/ink, declared hit areas, the grid's track count at the max width (so four cards cannot orphan), `code` not wrapping, column widths confined to a media query, the stacking breakpoint, stacked labels equal to their column headers, and that the committed PNGs exist and are cited. `AUDIT.md` §10.1 states plainly that no test claims a browser painted a pixel.

**State at end of round.** 146 checks green on the working tree and in a fresh clone. What I still have not seen: hover and active styling, the page under user text scaling or another default font, screen-reader output for the stacked table, and the printed page. Honesty claims unchanged and re-read against the captures.
