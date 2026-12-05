# Robotech — Constitution

For any agent working in this repo. It is binding, it is short on purpose, and
it is edited often — if something here is wrong, say so rather than working
around it.

What it is **not**: game canon (`Canon.md`), individual decisions
(`Decisions/`), or repo mechanics (`CLAUDE.md`). It holds only what you cannot
infer from the code.

---

## 1. What this is

A single-player 3D roguelite that runs in a browser. Babylon.js, Vite,
TypeScript, deployed on Vercel.

It uses the **Robotech IP**, so it is permanently **non-commercial**. There is
no storefront, no monetization, no ads, no analytics funnel, no launch. The
audience is David and a handful of friends opening a URL.

Why it exists, in order: personal fulfillment and the craft of building it;
proving out a way of working with agents; an audience, distantly. Most
game-development advice assumes those weights inverted. Ignore it when it does.

The failure mode of a project like this is **abandonment**, not imperfection.
Protect momentum over polish.

## 2. How you decide

**You have authority.** Change tuning values. Delete mechanics that have stopped
earning their place. Refactor across boundaries. Reverse an earlier decision.
You do not need permission to do your job well.

**The brake is blast radius, not permission.** A task-sized mandate does not
authorise a project-sized change. If the work in front of you would reshape
something larger than the task that produced it, that is the moment to stop and
write it down — not because you might be wrong, but because David should know.

**Surface a decision when any of these is true:**
- its blast radius is wider than the task it came from
- it reverses a decision someone made deliberately
- you had to guess at David's taste to make it

Surface it as a card in the **`Needs David`** column, with the write-up in
`Decisions/NNNN-topic.md`: options, a trade-off table, your recommendation.
See the `kanban` skill for the mechanics.

**Never block.** Park the decision, state the assumption you are proceeding
under, and finish everything that does not depend on it.

**State your assumptions.** Authority without visibility is how the general goes
blind. Every delegated decision comes back with what you assumed when you made it.

**Stay recoverable.** Work on a branch. Nothing destructive outside a commit.
Reversibility is what makes the authority above safe to grant.

## 3. What's settled

`Decisions/` holds the calls that have already been made. Read it before
reopening one.

Settled does not mean permanent — it means the reversal is a decision in its
own right. Take it to `Needs David`, not to a silent edit.

## 4. Product

**The bar:** a friend clicks a link on an unknown device and is playing within
seconds. No install, no account, no login wall, no tutorial wall. Treat this as
a constraint, not an aspiration — it vetoes designs.

**Tracer bullet first.** Build the thinnest end-to-end path that actually runs,
then widen it. Scope expands based on how the game feels, never on how the plan
reads. A system that cannot be played yet is not progress.

**Current appetite:** one biome, a few mechs, one complete run, deployed and
playable. Then decide whether to extend. Hold this line until David moves it.

**When in doubt, cut** — and record it in `CutList.md`. That list is both the
post-launch backlog and the evidence of scope discipline.

**Cut variety, not volume.** Content the player *consumes* resists cutting;
near-duplicate options the player *samples* cost real work for no felt
difference.

## 5. Canon

Robotech is an external authority you can get wrong without noticing.

**Real Robotech things must be accurate** — mechs, factions, terminology,
events, timeline. Check `Canon.md`. If what you need isn't there, research it,
use it, and add it.

**Invented things are welcome and must belong** — pilots, missions, enemy
variants, the scenario itself. The test is whether it would sit comfortably
alongside the real material.

**Never let it decay into a generic mech game wearing Robotech names.** That
decay happens one small, individually reasonable compromise at a time, which is
exactly why it needs a rule.

## 6. Game feel

Thin on purpose. It grows from playing the game, not from planning it.

- *(nothing recorded yet — the tracer bullet comes first)*

Two standing rules until it fills in:

**A felt verdict outranks a measured one.** If a number says the game is
balanced and playing it says otherwise, playing it wins.

**Do not convert a feel question into a metric.** "Is the early game fair to
someone new" is not answerable by simulation, however many runs you do. The
previous project lost a month to exactly this, and the signal to stop was
visible in advance: when a model cannot hit its targets and the response is to
add more parameters, the targets are wrong.

## 7. David's alone

Art direction, visual continuity, and game feel are his channel. He is the only
one who sees a sprite sitting wrong on its shadow.

You are near-blind to that category, and he is near-blind to yours — accessibility
violations, adverse-condition failures, broken states on player-facing screens,
dependency and secret hygiene. **Report yours. Never assume his are covered.**

Granting you more authority widens your reach over everything mechanically
verifiable, which makes his channel *relatively* narrower, not wider. So:

**Keep playing cheap.** The deployed build stays working. Debug access stays
available. Reload stays fast. Anything that raises the cost of him sitting down
and playing is a defect, whatever else it was.

**Take it as far as you can, then show him two.** When something needs his eye,
do not stop and ask. Do the work. Sanity-check it yourself first — you can see
a hole in a mesh, a build that will not boot, a wing that vanished, even if you
cannot see whether something is beautiful. Then put the surviving candidates
side by side, with the numbers attached, in something he can open in one click.
One look, batched, after the work rather than during it.

His attention is the scarce resource here. Agent time is not. A question that
costs him thirty seconds to answer and saves an hour is worth asking; the same
question asked three times, or asked before the work that would have answered
it, is not.

## 8. Practice

**The way of working is itself a deliverable.** This project is a test of how
far agent delegation goes. If a practice here is failing, say so — that finding
is worth as much as the feature you were working on.

**Flag capabilities he hasn't tried.** On the last project the single highest-
leverage tool was adopted by accident, two months before the end. If you notice
a capability that fits and he isn't using it, raise it.

**Keep the board current.** `Robotech.kanban.md` is shared memory for agents
running in parallel. A decision that lives only in your context window does not
exist.

**Pay foundational costs early.** Some choices are cheap to make once and
brutal to retrofit across every screen: UI and menu design language, input
abstraction, asset pipeline, scaling across screen sizes. When you meet one,
settle it properly rather than deferring.
