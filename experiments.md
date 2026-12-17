# Keel experiments

## Tried and settled

Read this index first. Use one stable ID per causal hypothesis, even when the knob or wording changes. Append a superseding row when the disposition changes. The latest row per ID governs. Search the history by hypothesis, stage and lever before acting. Never delete a prior entry.

| Hypothesis ID | Stage and mechanism | Last attempt | Failures | Disposition | Evidence or reopening decision |
| --- | --- | --- | --- | --- | --- |

## Active work

Read the latest state line and its referenced attempt. Use UTC timestamps and link every PR. Pending changes and pending reversions occupy the experiment slot. A fresh file does not establish that nothing is active. Check existing PRs, the previous ledger and #1883 before the first entry.

## Append-only history

Append events below the divider. Copy only the relevant pattern. Never edit an earlier prediction to fit the result. Use the snapshot ID to join `metrics.jsonl` and the effective value and change time in `knobs.json`. If an hourly run repeats, reuse its ID and avoid duplicate entries.

### Event patterns

**Observe or hold** — `<UTC> | <snapshot> | <6 h vs 24 h, sample sizes> | <band or target and miss count> | <constraint or none> | <no change and why> | <next check>`

**Propose** — `<UTC> | <hypothesis ID>/<attempt> | pending | <issue and PR>`

- Evidence and prior attempts — <snapshot IDs, matched baseline, search references or “never tried”, failures so far, material difference if retrying>
- Mechanism — <if this one change happens, which delay falls and why should delivery improve?>
- Change — <one knob or behavior, old → new, last change UTC, cooldown check, approval link if needed>
- Prediction — <metric, units, baseline, minimum improvement, comparison window, expected effect on shipments and cycle time>
- Guardrails — <quality, downstream age, hosting, resource limits, owner load, immediate revert condition>
- Judgment — <activation evidence required, waiting rule, scheduled judge time or merge trigger, absolute UTC deadline, how to revert>

**Activate** — `<UTC> | <ID/attempt> | active | <effective SHA and dispatcher observation> | <baseline snapshot> | <judge UTC> | <cooldown until UTC>`

**Judge** — `<UTC> | <ID/attempt> | <observed vs predicted, samples, downstream and quality evidence> | <confounders or none> | <keep or revert and why> | <failure count> | <follow-up or revert PR>`

**Resolve** — `<UTC> | <ID/attempt> | <kept, reverted, closed or owner-reopened> | <effective SHA or decision> | <verified value> | <cooldown until UTC> | <index entry> | <lesson or playbook PR>`

**Emergency** — `<UTC> | <incident ID> | <failure or stall evidence> | <latest applied Keel change and prior log entry> | <revert PR or concrete blocker> | <Tower handoff> | <recovery evidence when available>`

**State** — `<UTC> | <idle, pending, active, reverting or incident> | <ID/attempt or none> | <next check and deadline>`

At judgment, a missing expected effect triggers reversion. Keep the slot occupied until the effective reversal is verified. Index failed attempts even when evidence was inconclusive. Close the hypothesis after two failures unless David reopens it.

### Recorded events

---
