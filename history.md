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
