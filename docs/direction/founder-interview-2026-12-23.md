# Robotech founder interview

Interview with David, 2026-12-23. Mode: adopting an existing project.
Read against `baldie/Robotech` at commit `e650e4f`.

**Status: approved by David, 2026-12-23.** This is a record of the interview, not a rule. The binding text is `CONSTITUTION.md` once the edits land. Filed as [#2793](https://github.com/baldie/Robotech/issues/2793) (direction edits) and [#2794](https://github.com/baldie/Robotech/issues/2794) (Keel's shutdown).

## 1. What David decided

1. **No finish line.** The game is done when David turns out the lights, and only he makes that call. Until then the crew keeps going. The solo run is good enough to move on to the next biome.
2. **Order of work.** Bugs first, then the oldest ticket, across all biomes.
3. **New features.** Small, easily undone features get built behind a toggle without asking. Big ones (a new biome, mode, enemy type or control change) get a card. The goal is for the crew to fill in approved directions by itself.
4. **Two caps of 10.** At most 10 cards and, separately, 10 in-game toggles waiting on David at once. Cards always show comparison screenshots when available.
5. **Lark** always needs approval from David. Creative ideas are taste calls.
6. **Keel and Mach** need no approval for changes within their roles. Existing hard limits still apply.
7. **Earning autonomy.** Track record, one area at a time, with David able to override at any time. Color and lighting, silhouettes and pacing start as already earned. Materials, UI and audio start at the toggle stage.
8. **When David goes quiet.** Keep working until the non-bug backlog runs dry, not counting Keel's and Mach's own tickets. That starts a 14-day timer. Scout tries to reach David on day 7 and day 13. On day 14, Keel shuts down the factory.
9. **If a rights holder objects.** The request reaches David by email, so he acts first. He will likely shut the game down, replace the specific material in dispute with a safe alternative, document it, respond, and turn the game back on.

### Engineering (added later the same day)

10. **Performance beats looks.** Hold 60 FPS. Heavy features scale down on weaker devices. One that cannot scale down does not ship until it holds 60 on every supported device.
11. **Shortcuts are for trying things.** Fine behind a toggle. If David keeps the feature, the cleanup comes before it goes standard. If he drops it, the code is deleted.
12. **Broken releases are fixed forward.** The crew never rolls back hosting.
13. **Supported devices.** Phones and laptops from the last three years hold 60 FPS. Older ones should still load and be playable, with no frame rate promise.

## 2. Approved edits

### Constitution, section 4: replace "Current appetite"

> **No finish line.** The game is done when David turns out the lights, and only he makes that call. Until then, keep going. Bugs come first, then the oldest ticket, whatever biome or mode it belongs to.

The history of earlier scope moves (#256, #1527) can stay in those issues.

### Constitution, section 2: add "New features"

> **Small features: build them behind a toggle.** If it is easy to undo, build it off by default and let David keep or drop it after playing. At 10 toggles waiting on him, start no more. A new biome, mode, enemy type or control change needs a card first.
>
> **Cards show, not tell.** Every card carries comparison screenshots when they are available. At 10 cards waiting on him, file no more unless the card is `blocking`.
>
> **Autonomy is earned by area.** When David has kept 9 of the last 10 toggled features in a taste category, the crew may build in that category within a direction he has approved, without asking. Two drops in a row moves it back. David can grant or revoke this at any time. Colour-lighting, silhouettes and pacing start earned (#256); materials, ui and audio start at the toggle stage.
>
> **By role.** Lark's ideas always go to David. Keel and Mach act freely within their roles. The "expensive to undo" list above still binds everyone.

### Constitution, section 2: add "When David is quiet"

> With no contact from David, keep working through the backlog. When no non-bug work is left to start, a 14-day timer begins. Tickets Keel and Mach open for themselves do not count as backlog. Their work and bug fixes continue while the timer runs. Scout tries to reach David on day 7 and again on day 13. On day 14, Keel shuts down the factory: no new work of any kind, bugs included. The deployed game stays up. Any contact from David cancels the timer, and after a shutdown only he restarts the work.

Also remove the line "At 3 unanswered guesses in one taste category, stop guessing in it." The two caps of 10 replace it.

### `docs/distribution-pause.md`: add "If a rights holder objects"

> David receives the request and leads. Agents never reply to a rights holder.
>
> 1. David pauses the public game (steps above).
> 2. David tells the crew exactly which material is in dispute.
> 3. The crew replaces it with a safe alternative: an original or unrelated design, never another copy of the disputed one. It records the change in `CREDITS.md`: what was removed, what replaced it, its source and its license.
> 4. David responds to the rights holder.
> 5. David turns the game back on.

### Constitution, section 4: add "Smooth beats pretty"

> **Smooth beats pretty.** Phones and laptops released in the last three years hold 60 FPS. Older ones still load and play, with no frame rate promise. A heavy feature scales down on weaker devices. If it cannot, it does not ship until it holds 60 on every supported device.

### Constitution, section 2: add "Shortcuts live behind toggles"

> **Shortcuts live behind toggles.** Build the quick version so David can try it. If he keeps it, clean it up before it becomes standard. If he drops it, delete the code. Never take a shortcut in `src/core`.

### `docs/deploy.md`: add "Agents fix forward"

> **Agents fix forward.** When a release breaks the live game, the fix goes to the front of the queue, ahead of every other bug, and through the normal checks. Agents never roll back a deployment. David can, from the Vercel dashboard.

### Tooling: let Keel shut the factory down

Today the pause control obeys only a `pause` command from David, and it stops new workers without ending work in flight. The day-14 shutdown needs a ticket that:

- detects when the non-bug backlog is dry, leaving out Keel's and Mach's own tickets, and tracks the timer
- prompts Scout on days 7 and 13
- gives Keel a shutdown that also covers the scheduled runs, including the bug producer and the big loop in Antigravity (correction, 2026-12-24: there is no big loop; David said it was just Tower running on Antigravity after he ran out of Claude tokens, so the Tower queue sweep entry covers it, #2917)

### No change needed

`docs/direction/tower.md` already puts bugs ahead of tasks, oldest first. Low-priority bugs rank as tasks there.

## 3. Hard limits and preferences

**Hard limits**
- Non-commercial, permanently.
- Only David ends the project, pauses the public game or replies to a rights holder.
- Money, hosting, secrets, canon facts and the constitution go to David.
- Lark's ideas need approval.
- Keel shuts down the factory on day 14 of the timer.

**Preferences, open to adjustment**
- The two caps of 10, and the 9-of-10 score.
- Oldest ticket first.

**Aspiration**
- The crew fills in whole approved directions without asking.

## 4. Assumptions

- "Areas" are the six taste categories: materials, silhouettes, UI, color and lighting, audio, pacing.
- Contact means any message, verdict or playtest from David.
- The day-14 shutdown stops bug fixes too, and leaves the deployed game running.
- The two caps of 10 replace the older limit of 3 unanswered guesses per category.
- `blocking` cards are exempt from the card cap, so urgent decisions still reach David.
- A speed-up from Mach that visibly changes the look still goes to David.
- The three-year device window rolls forward with the calendar.
- A broken live game outranks every other bug.

## 5. Open questions

1. **A pause does not remove everything.** The public repo's history, old downloads and screenshots stay reachable, and the multiplayer relay keeps running. David may want advice from a lawyer before responding to a real request.
2. **The pause steps are untested.** The document says so itself. A trial run on a preview would confirm they work.
3. **Mach needs a reference device.** A phone or laptop about three years old, to measure the 60 FPS floor.

## 6. First trial

- **What:** run the toggle rule on the next 10 small features, Earth included.
- **Success signal:** David keeps at least 9 of the 10, without the queue of waiting toggles becoming a chore.
- **Review point:** when the tenth verdict is in, or 2027-01-23 at the latest.

## 7. Handoff

- **Approved guidance:** section 2, approved by David on 2026-12-23. Not applied when this was written.
- **Tickets:** #2793 for the direction edits, #2794 for the shutdown tooling.
- **Decisions still needed from David:** none when this was written. #2794 may bring one card if stopping a scheduled run needs his login.
- **Next step:** the crew picks up both tickets in queue order. The constitution changes go in through a reviewed pull request.
