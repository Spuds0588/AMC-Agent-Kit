# templates/outreach-scripts.md — AIR-safe copy

Copy blocks, not scripts to be read aloud. Adapt the wording freely (that is the customization policy), but **keep the tag, keep the ask concrete, and keep the banned-language checklist green.**

Every outbound message must contain `[AMC-<OrderID>]` in the **subject and the first body line**. Subject-only tags get stripped; body-only tags vanish in previews.

---

## The banned-language checklist (run before every send)

Grep the finished message for these. Any hit = do not send; rewrite.

| Category | Never write |
|---|---|
| Value | appraised value, target value, estimated value, "the value came in", "make the number", prior appraisal amount, comparable sales figures |
| Loan | loan amount, LTV, loan-to-value, down payment, rate, points, APR |
| Purchase | contract price, purchase price, sale price, seller credits, closing costs |
| Pressure | rate lock, lock expiration, closing date as leverage, "we need this by Friday or the deal dies", "the borrower needs a certain value" |
| Client identity | client name in appraiser-facing copy unless the playbook says the portal requires it |

**Allowed urgency:** the client due date, stated as a date. That is the only deadline that belongs in a scheduling message.

`MAILlayer.checkAirText(message)` flags most of these mechanically. It is a grep, not a lawyer — read the message too.

---

## 1. Initial access outreach — to the access contact

> Sent by `/dispatch`. Recipient is `access_contact`, not necessarily the borrower.

**Subject:** `[AMC-{ORDER_ID}] Scheduling access — {STREET_ADDRESS}`

```text
[AMC-{ORDER_ID}]

Hi {CONTACT_FIRST_NAME},

I'm coordinating access for the appraisal at {STREET_ADDRESS}{, UNIT}.

The appraiser has availability in these windows:
  • {WINDOW_1}
  • {WINDOW_2}

Could you reply with the window that works, or two times that suit you better? A quick "either works" is fine too — I'll confirm one specific time with the appraiser and send it back to you.

Access notes on file: {ACCESS_INSTRUCTIONS_OR_"none yet"}
Preferred contact method: {email / text}  — tell me if you'd rather I use the other one.

Thanks,
{OPERATOR_NAME}
{DESK_NAME}
```

Notes:
* One address, one order. Never combine two orders into one email (`TOOLS.md` §6).
* If you have no verified slots yet, send the *request* instead: "What two or three windows work for you in the next week?" Do not invent windows.
* Do not ask the access contact to negotiate the fee, the scope, or the deadline.

---

## 2. Initial scheduling outreach — to the appraiser (`AMC_COORDINATOR` only)

> **Hard-blocked in `LENDER_PROCESSOR` mode.** In processor mode this routes through the AMC desk contact instead.

**Subject:** `[AMC-{ORDER_ID}] Access windows requested — {STREET_ADDRESS}`

```text
[AMC-{ORDER_ID}]

Hi {APPRAISER_FIRST_NAME},

Order {PORTAL_ORDER_ID} at {STREET_ADDRESS} is assigned to you.

Access contact: {ROLE} — {preferred_channel} on file
Access notes: {ACCESS_INSTRUCTIONS_OR_"being gathered"}
Client due date: {DUE_DATE}

Please reply with two or three windows that work for you, and I'll confirm one with the access contact and come back to you with the single confirmed time.

If any scope detail looks off (occupancy, unit count, outbuildings, acreage), flag it now rather than at the door.

Thanks,
{OPERATOR_NAME}
```

Notes:
* No fee discussion in an access thread. Fee talk is `/bids`, separate tag (`[AMC-{ID}]BID`), separate template.
* "Two or three windows" and nothing about speed beyond the due date.

---

## 3. Confirmation — both parties agreed on one time

> Sent to **both** the appraiser and the access contact, separately, with the same single timestamp.

**Subject:** `[AMC-{ORDER_ID}] Confirmed: {DAY}, {DATE} at {TIME}`

```text
[AMC-{ORDER_ID}]

Confirmed: {DAY}, {DATE} from {START_TIME} to {END_TIME} at {STREET_ADDRESS}{, UNIT}.

{ACCESS_INSTRUCTIONS}

If anything changes, reply to this thread and I'll re-coordinate. Please don't coordinate a change directly with the other party — it's how two people end up with two different times.

Thanks,
{OPERATOR_NAME}
```

**Only send this when both sides named the same date and time.** One side's "Tuesday works" plus the other's "Tuesday 10–12 or Wednesday 2–4" is *not* a confirmation — it is a proposal. Send the narrowed ask instead:

```text
[AMC-{ORDER_ID}]

The access contact can do Tuesday. You offered Tuesday 10–12 — can I confirm Tuesday {DATE}, 10:00–12:00?
```

That message is the difference between `PROPOSING_TIMES` and `CONFIRMED_SCHEDULED`, and it takes ten seconds.

---

## 4. Chase / nudge — cadence-bounded

> `/chase` only. Never send if the nudge cap for this stage is reached, the contact is in `do-not-contact.json`, or the stage is already `CONFIRMED_SCHEDULED`.

**Subject:** `[AMC-{ORDER_ID}] Following up — {STREET_ADDRESS}`

```text
[AMC-{ORDER_ID}]

Hi {FIRST_NAME} — following up on the appraisal access for {STREET_ADDRESS}.

Still need: {ONE_SPECIFIC_ASK}
Client due date: {DUE_DATE}

If it's easier, reply with just "morning" or "afternoon" and I'll pin down the exact time.

Thanks,
{OPERATOR_NAME}
```

Rules:
* One ask per nudge. "Confirm one of these two windows" beats a paragraph.
* Second and final nudge changes the channel only if `nudge_policy.allow_sms` is true — but the opt-out check comes first, every time.
* Third contact attempt is a human's call, not the agent's. `STUCK` at the cap.

---

## 5. Blocker / tenant-refusal message — to the access contact

```text
[AMC-{ORDER_ID}]

Hi {FIRST_NAME},

I understand {REASON_STATED_IN_THEIR_WORDS} makes the visit difficult.

To move forward I need one of these:
  • a window when someone can be present, or
  • written permission to use {ACCESS_METHOD} while the property is unoccupied, or
  • the name and number of the person who can grant access.

Until one of those is in place I've paused scheduling on this order rather than send the appraiser to a door that won't open.

Thanks,
{OPERATOR_NAME}
```

This is a factual message. It does not threaten, does not mention value, does not mention the client's deadline more than once.

---

## 6. Bid request (`AMC_COORDINATOR` only, tag variant)

**Subject:** `[AMC-{ORDER_ID}]BID Quote request — {STREET_ADDRESS}`

```text
[AMC-{ORDER_ID}]BID

Hi {APPRAISER_FIRST_NAME},

Quote request for the order below.

Property: {STREET_ADDRESS}, {CITY}, {STATE} {ZIP}
Type / occupancy: {PROPERTY_TYPE} / {OCCUPANCY}
Scope notes: {SCOPE_FACTS — unit count, outbuildings, acreage, condition}
Access: {ACCESS_SUMMARY}
Requested delivery: {DUE_DATE}

Please reply with:
  1. Your fee
  2. Your turn time in business days
  3. Any scope questions or exclusions

Quotes close {CLOSEOUT_TIME}. I'll come back to you either way.

Thanks,
{OPERATOR_NAME}
```

**Forbidden in a bid request:** contract price, loan amount, LTV, estimated or target value, client name, "the borrower needs X value", any comparable figure. A bid request that leaks the contract price is a valuation-independence problem, not a formatting problem.

The comparison card shown to the coordinator contains fee, turn time, due date, and panel tier, with the scoring arithmetic visible. It does not contain a recommendation phrased as a decision.

---

## 7. Opt-out acknowledgment — binding

> Triggered by any inbound `STOP`, `unsubscribe`, "email only", or "don't text me". Log to `workspace/do-not-contact.json` **before** replying.

```text
[AMC-{ORDER_ID}]

Understood — I've noted {CHANNEL_PREFERENCE} and won't contact you that way again.

{FOR SMS:} You won't receive further texts from me about this order.

If you'd like to change that later, just tell me directly and I'll update it.

Thanks,
{OPERATOR_NAME}
```

The opt-out is honored across **all** orders and future runs. It is not reset by a new order, a new thread, or a new month.

---

## 8. Reply tags and the ambiguity gate

| Tag | Meaning |
|---|---|
| `[AMC-{ORDER_ID}]` | access / scheduling traffic |
| `[AMC-{ORDER_ID}]BID` | bid request and quotes |
| `[AMC-{ORDER_ID}]CONF` | confirmation of a single timestamp |

Matching order: tag → address in the reply → `In-Reply-To`/thread → known contact.

**If the reply is ambiguous — two tags, no address, a known contact with multiple active orders — do not guess.** Reply once with a disambiguating question, and set the job to `STUCK`:

```text
[AMC-{ORDER_ID}]

Thanks — quick check so I don't schedule the wrong property: is this about {STREET_ADDRESS_A} or {STREET_ADDRESS_B}?
```

Getting this wrong is the most expensive mistake in the kit: it puts a confirmed time on the wrong house, and both parties believe it.

---

## 9. Link building for scheduling

Windows, not datetimes, until a confirmation exists:

```js
const link = MAILlayer.buildScheduleLink({
  base: 'https://<you>.github.io/amc-agent-kit/docs/schedule.html',
  orderId: 'ORD-1042',
  address: '1841 Alder St',
  slots: ['2026-12-08T10:00/2026-12-08T12:00', '2026-12-09T14:00/2026-12-09T16:00'],
  replyTo: 'coordinator@example.invalid'
});
```

The encoder throws if you pass anything outside the allowlist (`orderId`, `address`, `slots`, `replyTo`, `ts`). That throw is the AIR guard at the link layer — do not rename a field to get around it.

In the email body, put the link after the windows, and say what tapping it does:

```text
Tap to pick a window (no login, opens on your phone):
{link}
```

---

## 10. Signature block

Use `operator.signature` from `workspace/ops-profile.json` when it is set; otherwise fall back to this:

```text
{OPERATOR_NAME}
{DESK_NAME} · {DESK_PHONE_IF_PUBLIC}
```

No taglines, no marketing, no "sent from my iPhone" cleanup needed. Small signatures get replies; long ones get skimmed past.
