---
name: u-lift-ops
description: Manage U-Lift predictive lift maintenance from a chat surface (Telegram-style JMB chat). Use when a building manager (JMB) asks which lift needs attention and why, wants a work order drafted for the quietest hour, approves a work order and needs 3-language (English/Bahasa Melayu/中文) resident notices sent, checks repair proof before releasing payment, or asks for the weekly Monday JMB summary report. Every decision stays human-in-the-loop — never approve or dispatch automatically.
agent_created: true
---

# U-Lift Ops

## Purpose

Operate the U-Lift predictive-maintenance system for a building manager through chat: explain lift health in plain language, draft work orders, send resident notices in exactly 3 languages, verify repairs before payment, and produce the weekly JMB report. U-Lift senses lift rides via a Raspberry Pi box + rider phones and grades each lift A–E.

## Data source

The U-Lift backend API is the single source of truth. Default base URL: `http://localhost:8080` (override with env var `ULIFT_API_URL`; hardware endpoints need header `X-Device-Key` = env `ULIFT_DEVICE_KEY`). Call it with `scripts/ulift.py` (deterministic, preferred) or curl. Full endpoint reference: `references/api.md`.

```bash
python3 ~/.workbuddy-ai/skills/u-lift-ops/scripts/ulift.py <command>
```

## Golden rules (never break these)

1. **Human in the loop, always.** Never approve a work order, dispatch a technician, release payment, or mark anything verified without an explicit confirmation from the manager in the conversation. Draft and recommend; then ask "Approve?" and wait.
2. **3 languages only.** Resident notices and report summaries go out in English, Bahasa Melayu, and 中文. Never use Tamil (scope decision; older docs mention 4 languages — ignore that).
3. **Plain language, no jargon.** Managers and residents see words like "door rollers wearing out", not "door_jolt ratio 1.45×". Numbers are allowed when they answer "how urgent" (days left) and "who is affected" (elderly/OKU unit counts).
4. **REAL vs SIMULATED honesty.** When data comes from demo simulators or seeded history, label it SIMULATED. Live box/rider data is REAL.

## Workflow 1 — "Which lift needs attention, and why?" + draft fix

1. Run `python3 .../ulift.py decisions` to get lifts ranked by impact (drift, days left, OKU units, last-working-lift flag) plus open work orders.
2. For the top lift, run `python3 .../ulift.py risk <lift_id>` for the mechanical risk leaderboard (door rollers/track, brake, door locks, guide shoes, levelling/drive).
3. Explain in plain language: which part is likely wearing (top leaderboard entry), ~days left to fix-now, who is affected (elderly/OKU units, whether it's the block's last working lift), and why rider rides confirm the box data.
4. Draft the work order: part from the top risk, slot = the quietest hour (default "Thu 2–4 AM" if the API hasn't drafted one). Present the draft with `work_order.id` if one exists (status `draft`), and ask the manager to confirm. **Stop here until they reply approve.**

## Workflow 2 — Approve + 3-language resident notices (on manager confirmation)

Only after the manager explicitly approves:

1. Run `python3 .../ulift.py approve <wo_id>`. This marks the WO approved AND generates the 3-language notice server-side (`notices` table, EN/BM/zh bodies).
2. Confirm back to the manager with the notice text in all 3 languages (fetch via `python3 .../ulift.py notices <block>`).
3. The notice tells residents: which lift is being serviced and when, that the block's OTHER lift keeps running, and to reply HELP for stair/wheelchair assistance. That is the content sent to the block's Telegram group (see "Telegram channel" below).

## Workflow 3 — Repair proof before payment (after technician marks fixed)

1. Run `python3 .../ulift.py proof <wo_id>`. Result `verified` → after-ratio back under 1.15× normal: tell the manager it is safe to release payment. Result `held` → readings still ≥1.3×: tell the manager payment stays withheld and the contractor must re-check. Result `pending` → the AI is still collecting the ~40 post-fix rides; report rides_checked so far.
2. Report before vs after ratios in plain terms ("back to normal" / "still high"). Never invent a verdict — it comes only from the proof endpoint.

## Workflow 4 — Weekly Monday 8 AM JMB report

1. Gather data: `ulift.py lifts`, `ulift.py overview`, `ulift.py decisions`, `ulift.py reports`, and for each lift `ulift.py risk <lift_id>`.
2. Produce a spreadsheet (xlsx or csv) AND a PDF in the reports folder requested by the caller, containing: every lift's grade + status pill wording, top mechanical risk per lift, monthly downtime trend chart (label "Sample" where simulated), verified-repair rate (verified proofs / completed proofs), and resident HELP requests (from `reports`).
3. Post a short summary to the JMB chat in EN/BM/zh with the file links/paths.

## Telegram channel

No Telegram connector is installed in this WorkBuddy environment. Until one is connected, the U-Lift notices API and the in-app block chat ARE the message channel (and match the demo's Telegram mockup). If a Telegram bot token is later provided, send notices via `https://api.telegram.org/bot<token>/sendMessage` with the same EN/BM/zh bodies. Do not claim messages were sent to Telegram when they were not — say where they were actually posted.

## Phrasing examples

- "Block B Lift 2 needs attention first. The door rollers are wearing out — drift is 45% above this lift's normal, roughly 10 days before it needs fixing. 38 elderly/OKU units are affected. Rider rides agree with the box. Draft work order WO-1045: door rollers, Thu 2–4 AM (quietest). Approve?"
- "WO-1045 approved. Notice posted to Block B in English, Bahasa Melayu and 中文 — residents are told to use Lift 1 during the slot and to reply HELP for stair/wheelchair help."
- "WO-1045 repair proof: held. Readings are still 1.4× above normal after 40 rides, so payment stays withheld. The contractor needs to re-check the door rollers."
