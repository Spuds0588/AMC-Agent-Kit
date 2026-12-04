# TOOLS.md — connectors, extraction, and write safety

This file covers the mechanics: how to find out which tools a harness gave you, how to read a portal without burning a million tokens, and how to write without ever producing a silent double-send.

`AGENTS.md` is the law. This is the procedure.

---

## 1. Connector probe (do this once per session, take 10 seconds)

Before a skill pretends to send anything, establish what actually exists:

| Probe | If present | If absent |
|---|---|---|
| Filesystem read/write MCP | `workspace/` is usable | **halt** — the kit cannot run (AGENTS §2) |
| Browser MCP (tab, navigate, snapshot, evaluate) | portal training and reads are automatic | user does everything by hand; use paste workflow |
| Email connector (send, draft, search thread) | hands-free sends, thread-ID correlation | `mailto:` + `operator-composer.html`, correlation via tag only |
| SMS connector | hands-free nudges | `sms:` link, copy-and-tap on mobile |
| Clipboard write | copy-to-clipboard links | show text for manual copy |
| Screenshot / vision | tier-3 extraction fallback | tiers 1, 2, 4 only |

Record the result in the run summary as one line: `tools: fs=yes browser=yes email=yes sms=no clipboard=yes`. The user then knows why a step became a handoff, and you do not have to relitigate it mid-flow.

Never assume a capability because it was listed in the harness docs. Probe it.

---

## 2. The four-tier extraction waterfall

Portal order lists are the token sink of this entire domain. Go down the tiers and stop at the first that works; never start at the bottom.

### Tier 1 — Structured connector or export

Best case, near-zero tokens, no parsing risk.

* Is there an AMC API or a CSV/Excel export button? Use it. One export beats twenty screenshots.
* Check whether the harness's browser connector can return a JSON DOM snapshot directly.
* If a CSV export exists, prefer it **even in dry run** — it is the cleanest reconciliation source and it is stable across vendor redesigns.

### Tier 2 — Read-only DOM extraction (`tools/dom-extractors.js`)

The normal path. Load the file in the page context (paste into the console, or a `<script>`-less `evaluate` of its source), then:

```js
// 1. Find the order table. Prefer an id/role over an index.
const table = document.querySelector('#orderGrid table, table[role="grid"]');
const rows = AMCKitExtractors.tableToJson(table, { headerRow: true });

// 2. Keep only what the skill needs. Never dump every column.
const slim = AMCKitExtractors.pick(rows, ['order_id', 'address', 'status', 'due_date', 'appraiser']);

// 3. Match to local state by id first, address second.
const order = AMCKitExtractors.findOrderRow(rows, { orderId: 'ORD-1042', address: '1841 Alder St' });

// 4. Form snapshot for the detail page (read-only).
const fields = AMCKitExtractors.snapshotFormFields(document);

// 5. See what you are about to change before you change it.
const drift = AMCKitExtractors.diffFields(fields, { inspection_date: '2026-12-08T10:00' });
```

Rules for tier 2:

* **Read-only, by construction.** The extractors never call `.click(`, `.submit(`, or assign `.value`. `tests/verify.mjs` enforces this by scanning the source. Do not add such a call to "help".
* **Prefer stable attributes** in selector order: `data-*` / `name` / `aria-label` / `role` → visible label text → structural path. Structural paths (`#root > div:nth-child(4) > table`) are the first thing a vendor breaks.
* **Extract narrow.** `pick()` exists so you ask for five columns, not fifty. If the table is 400 rows and you need 12, filter in-page, not in context.
* **Log the shape, not the contents:** `[AMC-KIT][RUN-...][GLOBAL][STEP] table rows=412 cols=9 extracted=12`. Never log an address.

### Tier 3 — Vision read (expensive, last resort for reading)

Only when tiers 1–2 fail (canvas-rendered grids, exotic iframes, a vendor UI with no stable attributes).

* Screenshot the **smallest region** that answers the question. A 400-row screenshot costs more and reads worse than a filtered DOM.
* Read one order at a time. Never "read the whole queue from a screenshot".
* Record in the playbook that this screen is vision-only, so future runs skip straight to tier 3 instead of re-failing tier 2.
* Never use vision output as the basis for a write without a tier-2 or human confirmation of the target fields.

### Tier 4 — Manual paste (always works, always allowed)

Ask the user to copy the order row or the detail panel and paste it. Then parse it locally.

* This is not a failure. On an unfamiliar portal it is often the fastest correct path, and it is the safest.
* Always offer it as an option rather than declaring the order untouchable. "I can't read this table automatically — paste the row and I'll continue" beats `STUCK` for thirty seconds of typing.
* If a paste is used, note in the playbook that this screen is paste-only so the next run does not repeat the discovery cost.

### Escalation rule

Two consecutive failures at the same tier on the same screen → move down a tier. Do not retry a broken selector three times and call it diligence. Log `detail=tier_miss tier=2 screen=order_detail` and descend.

---

## 3. Write-before-send (crash safety)

The pattern that prevents the two worst outcomes: a duplicate email, and a portal record that was changed twice because the first attempt's result was lost.

```text
1. APPEND intent
   order.intent_log += { ts, kind: "EMAIL"|"SMS"|"PORTAL_WRITE", target: "<contact role|field>", status: "INTENT", run_id }
   jobs.json        += { job_id, order_id, status: "QUEUED", kind, run_id }
   → fsync/confirm the write succeeded. If you cannot confirm the intent was persisted, DO NOT SEND.

2. ACT
   send the message, or click the single mapped save control.

3. IMMEDIATELY RECORD the outcome
   status: "SENT" | "SYNCED"  (with provider message id / read-back value if available)
   status: "FAILED"           (with the error; move the job to HANDED_OFF only if a human must act)

4. VERIFY
   messages: confirm the connector returned an id, not just "ok"
   portal:   re-read the field and compare to what you wrote
```

Non-negotiables:

* **Never batch step 3.** "I'll write all the results at the end of the sweep" is how a crash produces ten unsent-but-marked-sent orders, or ten double-sends on retry.
* **On ambiguous outcome** (timeout, no id, unclear response): treat as `FAILED`/`UNKNOWN`, do **not** blind-retry a send, and hand off. A duplicate email to an appraiser damages trust; an unsent one costs a follow-up.
* **Intent records are append-only.** Correct a wrong status by appending a new record, never by editing history.
* **One order at a time.** Finish A through step 4 before touching B.

---

## 4. `dry_run` interception

`dry_run: true` means: full computation, full trace, zero side effects.

| Action | Dry run behavior |
|---|---|
| Email / SMS send | Build the final message, print it, log `DRY_RUN kind=EMAIL target=access_contact chars=412`. Do not call the connector. |
| Portal `Save` / `Submit` | Compute the field diff, print it, log `DRY_RUN kind=PORTAL_WRITE fields=2 order=ORD-…`. Do not click. |
| Link construction | Build it for real. Links are read-only artifacts; seeing the actual URL is the point of the dry run. |
| Local file writes | **Allowed.** `orders/`, `jobs.json`, and audit logs must update, or the dry run cannot model state for the next run. |
| Danger-zone control | Never, in any mode. |

Report the dry run honestly: "dry run — 6 orders swept, 2 messages drafted, 0 sent, 1 handoff". If the user then flips `dry_run: false`, start with one order.

---

## 5. Danger-zone handling

The list lives in `workspace/portal-playbook.md` → `danger_zone[]` and is seeded from `portals/portal-playbook.template.md`.

When a task requires one:

1. Do not click it, in any mode, ever. Not with a confirmation dialog, not "because the user said so in chat".
2. Build a `HANDED_OFF` job containing: the exact click path as recorded in the playbook, the button label **as visible in your snapshot** (so the human can find it), why it is needed, and the consequence of clicking it.
3. Put it at the top of `workspace/action-queue.md`.
4. Offer to compose any supporting note the human will need to paste after clicking.
5. If the dialog appears *unexpectedly* mid-flow — a modal you did not intend to trigger — stop, screenshot/record it, and hand off. Do not dismiss it by guessing which button is "Cancel".

The point of the lock is that these actions are irreversible or economically significant. Cheap to escalate, expensive to guess.

---

## 6. Correlation and thread hygiene

* Every outbound message carries `[AMC-<OrderID>]` in the subject **and** the first body line. Subject-only tags get stripped by reply clients; body-only tags get lost in inbox previews.
* Match replies in order: tag → address in body → `In-Reply-To`/thread id → known contact address. Stop at the first unambiguous signal.
* A reply carrying **two** tags, or a tag for order A while replying on order B's thread, is ambiguous → `STUCK`, do not guess (§6.3).
* Keep one thread per order per recipient. Never merge orders into a thread to "save an email" — that is what creates the ambiguity you then have to resolve by hand.
* Bid replies use the `[AMC-<OrderID>]BID` variant so bid traffic is separable from access traffic in one inbox.

---

## 7. Token discipline on big tables

* Filter in the page (tier 2), not in the model's context.
* Ask for columns by name with `pick()`; never send a raw 400×12 matrix.
* Process in batches of ~10–15 orders, and say "batch 1 of 3" so a truncated run is never mistaken for a complete one.
* Cache the *row set* you already reconciled in this run; do not re-read the same table for each order.
* Prefer counts and ids in the trace (`orders=14 changed=3 blocked=1`) over prose summaries of each row.

---

## 8. When the portal fights back

| Symptom | Likely cause | Do this |
|---|---|---|
| Grid is empty in the DOM | canvas render, or iframe | tier 3 for reading; ask whether the portal has a CSV export (tier 1) |
| `querySelectorAll` returns 0 after a vendor update | redesign | `/setup verify`, report `SELECTOR_MISS`, do not guess a new selector |
| Login/MFA/CAPTCHA | session boundary | `STUCK`, ask the user to authenticate (§5.3). Never attempt credentials. |
| A modal blocks every click | vendor interstitial, or an unexpected danger dialog | stop, record, hand off (§5) |
| Values change between read and write | someone else is editing the order | re-read, reconcile, if still divergent → `STUCK` (§5.1) |
| Portal wants a value/price field | AIR-toxic territory | never fill it; report and hand off (§3.2) |
| Two browser tabs both on the portal | ambiguous target | close/ignore all but the dedicated tab (§5.3) |

---

## 9. Local fallback, no connectors at all

Still fully functional, just more clicking:

1. Compose in `templates/operator-composer.html` (double-click it; it is a local file, zero CDN).
2. Click **Email** → opens the default mail client with everything prefilled, or **Gmail/Outlook** → opens the web composer with prefilled fields (subject and body are prefilled; recipients are not, which the UI states).
3. Or **Copy** → paste into whatever you use.
4. Then log the `SENT` record yourself via the composer's "Mark sent" button, which copies a ready-made `intent_log` line to the clipboard.

The composer never sends anything itself, has no network calls, and stores nothing beyond the current tab.
