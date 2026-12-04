# portals/train-my-portal.md — teach the kit your AMC portal once

The kit ships **no** portal playbook, because portal DOMs are proprietary, change without notice, and are not something the maintainers can legally or practically verify. Training takes 10–20 minutes once. Everything after that is reusable until the vendor redesigns.

You need: your portal open in the dedicated tab, one real active order, and the ability to log in yourself (the kit will not touch credentials).

> Do this with `dry_run: true`. Training reads; it never writes. If a step seems to want a write, stop — that is a bug in the kit, not a step you should skip.

---

## Step 1 — Probe the environment

**Goal:** know which extraction tier this portal supports before you spend 20 minutes on the wrong one.

1. Log in yourself. When the **order queue** is on screen, confirm in your harness that the browser connector can see the page.
   Then check the tab: there must be exactly one portal tab, and it must be the one the agent will use. If other authenticated portal tabs are open, name them and ask which to use — two tabs on the same order is how a write lands in a session the user forgot about. The agent never closes a tab the user opened.
2. Check for a structured path first:
   * Is there a **CSV / Excel export** on the queue screen? If yes, you have tier 1. Export one file, note the column headers, and skip to Step 2's export branch.
   * Can the connector return a DOM snapshot as JSON? Then tier 2 is viable.
3. Check the **iframe** question, because it decides everything downstream. In the page console:
   ```js
   document.querySelectorAll('iframe').length
   ```
   * `0` → the page is directly addressable. Tier 2 works.
   * `> 0` → inspect whether the order grid lives inside one:
     ```js
     [...document.querySelectorAll('iframe')].map(f => (f.src || '(inline)'))
     ```
     If the grid is inside a **cross-origin** iframe, the console cannot reach it. You are a tier-3/paste shop. That is fine — go to §5 (paste workflow) and record `iframe: "cross-origin"` in the playbook.
4. Record what you learned in the run summary line: `probe: export=yes iframe=none tier=2`.

**Anti-pattern:** assuming the grid is directly addressable because the *surrounding chrome* is. Half of these portals wrap the grid.

---

## Step 2 — Map the order queue (read-only)

**Goal:** a stable way to enumerate orders and their ids, addresses, statuses, and due dates.

**Export branch (tier 1).**
1. Export the queue. Note: exact header names, the id column, the address column, status vocabulary (`Active`, `On Hold`, `Cancelled`, `Completed`, …), and date format (`MM/DD/YYYY` vs `YYYY-MM-DD`).
2. Put the header mapping in the playbook's `order_list.columns`. This mapping is what `/sweep` uses; a wrong status vocabulary means silently missing holds.

**DOM branch (tier 2).**
1. In the console:
   ```js
   const t = document.querySelector('table');           // refine until it is the ORDER table
   console.log(t.rows.length, [...t.rows[0].cells].map(c => c.innerText.trim()));
   ```
   Iterate the selector until `rows.length` matches what you can count on screen and the header row reads like an order table.
2. Extract:
   ```js
   AMCKitExtractors.tableToJson(t, { headerRow: true }).slice(0, 3)
   ```
   Confirm you get `order_id`, `address`, `status`, `due_date` (whatever their real names are).
3. Test the classifier:
   ```js
   AMCKitExtractors.findOrderRow(rows, { orderId: '<a real id you can see>', address: '<its address>' })
   ```
   It must return exactly that row. If it returns the wrong row, **stop and fix the column mapping** — this function gates every reconcile.
4. Note whether rows are links to the detail page, and whether the link carries the id in the URL. A stable detail-URL pattern is worth a lot: it lets `/sync` navigate directly instead of hunting rows.

**Record in the playbook** (`workspace/portal-playbook.md`):
* `order_list.selector`, `order_list.row_selector`, `order_list.columns{order_id,address,status,due_date,appraiser}`, `order_list.status_vocabulary`, `order_list.pagination` (and how to advance it), `order_list.detail_url_pattern`.

---

## Step 3 — Map one order detail + the scheduling fields

**Goal:** the fields you will read and, later, the exact three or four you will write.

1. Open **one** order (pick a boring one: active, no blockers).
2. Snapshot the form:
   ```js
   AMCKitExtractors.snapshotFormFields(document).map(f => ({ name: f.name, type: f.type, label: f.label }))
   ```
   For each field you care about, note `name`/`id` and its visible label, because label text is your fallback when `name` is auto-generated (`ctl00$ctl12$txt7`).
3. Identify and record:
   * **Scheduling date + time fields** (one combined datetime, or separate date and time inputs? A separate field pair needs a documented composition rule.)
   * **Access-notes field** — and critically, whether it is visible to the lender/client.
   * **Internal / AMC-only note field**, if one exists. If it does not exist, record that fact explicitly as `internal_note: "NONE"`. `/sync` will then refuse to write fee or chasing notes at all, which is the correct behavior.
   * **Status/milestone control** (dropdown? radio set? "Mark Inspection Scheduled" button?) and its option values.
4. Verify the screen carries **both** the order id and the street address in visible text — `/sync` needs both to verify-before-write. If the address is only in a tooltip or an iframe, note where it is reachable. If it is nowhere on screen, `/sync` cannot run safely on this portal; record `verify_before_write: "UNAVAILABLE"` and say so to the user.

**Record:** `order_detail.*` including `fields{}` and `verify_before_write`.

---

## Step 4 — Map the write targets and the danger zone

**Goal:** know exactly which control saves, and which controls are forbidden forever.

1. Identify the **save/submit** control for each write you intend (`/sync` milestone, date, note). Record its label, `name`/`id`, and whether it produces a confirmation dialog.
2. Enumerate every **danger-zone** control you can see, verbatim as labeled. Typical: `Cancel Order`, `Reassign Appraiser`, `Approve Fee Increase`, `Extend Client Due Date`, `Delete`, `Place on Hold`, `Decline Order`. Add any portal-specific one.
3. Check for **surprise side effects** on save: does saving the date auto-notify the client? Does it lock the field? Does it start a timer? Record under `side_effects[]`. An auto-notify on save changes when it is safe to save.
4. Note any field the portal asks for that is AIR-toxic territory (value, price, loan amount). Record it as `air_blockers[]` — `/sync` will refuse those fields rather than fill them.
5. **Do not click save during training.** You are mapping, not writing. If you need to know what happens on save, ask the user — do not discover it with a live order.

**Record:** `write_targets{}`, `danger_zone[]`, `side_effects[]`, `air_blockers[]`.

---

## §5 — The paste workflow (tier 4, always available)

When the grid is in a cross-origin iframe, rendered to canvas, or otherwise unreachable:

1. Ask for **one order's row**, not the whole queue: *"Paste the row for the order you want me to work — id, address, status, due date."*
2. Parse it locally and echo back exactly what you understood before acting on it.
3. For a detail screen: ask for the fields you need (`scheduled date`, `access notes`, `internal notes`), not a screenshot of the whole page.
4. Record in the playbook: `extraction_tier: 4`, and the field order you expect, so the next paste can be parsed without a round of questions.
5. For **writes**, the paste workflow means the human does the write and you produce the exact values to paste plus the post-write expectation. That is a legitimate v0.1 mode: it is still faster than doing it blind.

---

## §6 — Smoke test in dry run

Before you flip `dry_run` to `false`:

1. `/sweep` → expect: a drift table where every row is `known-active` (or honest `new`/`missing` rows), zero sends, a trace line per order.
2. `/dispatch` on **one** order → expect: the full message text printed, `DRY_RUN kind=EMAIL`, no connector call, `INTENT` then `DRY_RUN` in `intent_log`.
3. `/sync` on an order that is genuinely `CONFIRMED_SCHEDULED` → expect: address + id verification printed, the field diff printed, `DRY_RUN kind=PORTAL_WRITE`, no click.
4. If any of those read wrong, fix the playbook. Fixing a playbook costs minutes; a wrong live email costs an appraiser relationship.

Then: flip `dry_run: false`, and run `/sync` on **one** order with the human watching the tab. If that works, `/dispatch` on one order. Only then let a full sweep run live.

---

## Playbook hygiene, forever

* Re-run `/setup verify` after any portal release note, any `SELECTOR_MISS`, or any run where more than 20% of rows fail extraction.
* `/scrub-playbook` monthly: sample values drift into playbooks and stay there.
* If a selector requires an order id inside it (e.g. `#ctl00_ORDER_1042_pnl`), that is a **map defect** — replace it with a relative selector and note it. Otherwise the map only works for one order.
* Treat `workspace/portal-playbook.md` as the crown jewel of the install. Back it up with `workspace/`; it is the expensive part.
