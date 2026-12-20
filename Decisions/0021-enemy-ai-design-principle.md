# 0021 — Enemy AI design principle

**Status:** decided · **Date:** 2026-12-20 · **Decided by:** David, in the
discussion behind [#2133](https://github.com/baldie/Robotech/issues/2133) ·
**Recorded:** 2026-12-20 ([#2180](https://github.com/baldie/Robotech/issues/2180))

## Decision

**Program competence. Provide knowledge. Reward outcomes. Let tactics emerge.**

This is the standing principle for ground and airborne enemies. Before
hard-coding a tactic, identify whether the unit lacks a capability, legitimate
information, or an opportunity to learn from consequences.

## Boundary example

- **Competence (programmed):** the controller knows how to move and aim within
  physical limits.
- **Knowledge (provided):** the unit knows its own shield status and recharge
  mechanics.
- **Tactics (emergent):** the choice of when to disengage, where to move, and
  whether to fire can be learned.

## Guidelines

- Support combinations appropriate to each vehicle.
- Preserve sensory limits, orders, curiosity, familiarity, and fun, imperfect
  opponents.
- Authored demonstrations can teach basics. Evaluate tactics against outcomes
  without rewarding imitation itself.

## Scope

Existing gameplay and fallback rules remain intact.
[#2133](https://github.com/baldie/Robotech/issues/2133) is the first training
experiment.
