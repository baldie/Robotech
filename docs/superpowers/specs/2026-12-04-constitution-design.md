# Design — Project constitution

**Date:** 2026-12-04 · **Status:** approved

## Intent

A short, durable document that lets agents work autonomously for long stretches
and make decisions David would recognise as his own. It exists because the
alternative is either agents guessing at his taste, or David staying on the
critical path — and this project is explicitly an attempt to move him from
"sergeant in the field" to "general with trusted lieutenants."

## Goals

- An agent with no prior context can act decisively after reading it.
- It is found automatically, not discovered in month five.
- Short enough to sit in every context window without apology.
- Cheap to edit weekly while it settles.

## Non-goals

- Not game canon. Robotech world facts live in `Canon.md`.
- Not a decision log. Individual decisions live in `Decisions/NNNN-topic.md`.
- Not repo mechanics. Build commands and conventions live in `CLAUDE.md`.
- Not common sense. "Write good tests" is true and does not need writing down.

## Anti-goals

Two ways this fails even if it technically works:

1. **It gets demoted.** The PocketSquire PRD went stale, survived as a to-do
   list, then was withdrawn from agent context entirely. A constitution that
   accumulates churning detail earns the same fate.
2. **It is too vague to act on.** Agents have been granted real authority here.
   "Make it feel good" licenses anything. Every line must be specific enough
   that two agents at 3am reach the same call.

## Constraints

- Loaded into many context windows, so length is a real cost.
- Agents may be running in parallel, so it must not assume a conversation.
- The project has no code yet; sections about game feel will start thin.

## Approaches considered

| Approach | Trade-off |
|---|---|
| **`CONSTITUTION.md` at root, `@`-imported by `CLAUDE.md`** (chosen) | Automatic inclusion with no agent decision required, while keeping stable principles out of the file that churns. Costs context on every session. |
| Constitution inside `CLAUDE.md` | Equally automatic, but mixes weekly-churning build mechanics with the stable document — anti-goal 1 in miniature. |
| Split across `docs/` with an index | Scales, but an agent loads one file and misses the rest. Fragmentation is exactly the neglect we are designing against. |

## Decided in conversation

- **Authority model:** agents decide, including reversing prior decisions. The
  brake is blast radius, not permission. Notable calls surface to the board.
- **Surfacing mechanism:** a `Needs David` column holding decisions to review
  and decisions to make, with full write-ups in `Decisions/`. Chosen over an
  append-only log after inspecting how the MD Kanban extension renders cards.
- **Appetite:** tracer bullet — a thin end-to-end playable path first, scope
  expanded based on how it feels.
- **Canon fidelity:** real Robotech things must be accurate; invented content is
  welcome and must belong. Depends on `Canon.md` existing from day one.
- **Sections:** what this is · how you decide · what's settled · product ·
  canon · game feel · David's alone · practice.

## Left to the builder

- Exact wording and ordering within sections.
- A `Canon.md` stub, so the constitution's pointer is not dangling on day one.
