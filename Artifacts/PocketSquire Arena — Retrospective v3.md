# PocketSquire Arena — Retrospective v3

**Two audiences. Part 1 is for you. Part 2 is for an agent you hand this to later.**

*To make these actual Doc tabs: select all of Part 2, cut, then Insert → Tab and paste.*

---

---

# PART 1 — FOR DAVID

## The short version

You shipped a solo game to three platforms in fifteen languages in six months, alongside a day job, for under \$600. That's the headline and it should stay the headline, because the failure mode of solo game projects is abandonment, not bad execution.

The rest of this is about one thing you'd want to know next time.

## What actually happened in the last six weeks

Around June 23 you thought you were done and just needed polish. You weren't. That final month delivered a town tutorial, an early-game difficulty pass, gamepad and screen-reader navigation, photosensitivity mitigation, leaderboard OAuth, achievement sync, save/resume reliability, a shop double-charge bug, and translation QA.

None of that is polish. Those are features and whole compliance categories, and every one of them was predictable in February.

Your retrospective guess was 3–4 months. That's roughly the project *minus this month* — which tells you the month was invisible to you even after living it.

## The one pattern

Almost everything that went wrong has the same shape.

Two hours of managing agents against known bugs gives you a pile of closed issues. Two hours of playing your own game gives you one fuzzy feeling. Both are valuable. Only one looks like progress.

So the second one kept losing. You said it yourself, and it's the sharpest thing in the interview: *playing didn't feel like progress.*

Look at what that explains:

- Testers arrived eight days before launch  
- You never did a full playthrough until very late — almost all your play was one or two monsters through debug tools  
- Balance became a math problem, because a simulator is the legible instrument for an illegible question  
- The overnight agent loop showed up in the last two months, and only because you were curious about `/loop`  
- `/goal` reshaped your specs into checklists, because that's the only shape it can verify  
- The busy-work backlog was infinitely fed and always satisfying

And both of your final-month blockers land here too. Brutal early-game difficulty: you trusted the simulator. Tester-found bugs from heavy play: you'd never sat down and played it with fresh eyes.

That's one root cause with two symptoms, which is actually good news.

## The signal you can catch

You already found it and described it precisely. The optimizer couldn't hit your targets with the knobs you'd given it, so you added more knobs. Runs got slower. Targets still weren't met.

**That's the tell.** Not vague diminishing returns — the specific move of expanding the parameter space to rescue a model that won't converge. It means the targets are wrong, not the knobs insufficient.

A few others in the same family:

- "I'll re-bake the test." Twice is a pattern — the test was written before the numbers stopped moving.  
- "I've stopped giving the agents the PRD." A document you've quietly demoted is telling you something.  
- "I'll build the tester distribution rig once I've made more progress." That cost only goes up, and it comes due under launch pressure.

## Keep these

**The Unity-free Core.** `noEngineReferences: true` gave you testable POCOs and let the simulator reuse real game code with zero drift. Best architectural call of the project.

**The editor — as a place, not a tool.** This is the underrated one. You didn't build it for reuse and it didn't start with the things that made it valuable. Build pre-flight with auto-upload and signing, the localization sink with build-all, the tuner tab — they accreted into it. The lesson isn't "reuse the editor," it's *stand up the container early and let tools collect in it.*

**Delegate the decision, require the assumptions.** Granting agents authority and asking them to surface every assumption afterward kept you off the critical path without going blind. Pure process, works anywhere.

**Your verification discipline.** 90% of agent changes accepted provisionally with a note to check in Unity later — that could have become a bottomless debt pile. It didn't. You burned down the easy items before starting new work, and none of the late blockers came from that list. Genuinely well run.

## Fix these

**Menus and input abstraction.** You volunteered this late in the interview and it might be the most expensive avoidable thing on the project. Redoing menus repeatedly across font sizes, screen sizes, and four input types is foundational work — cheap up front, brutal to retrofit, and it multiplies across every screen.

**Asset post-processing.** The generation loop was tooled; your review judgment is irreducible. But background removal, resizing, naming, and Unity import config by hand in paint.net across 500+ assets is pure mechanical loss and it's a batch script.

**The simulator's ceiling.** Coarse-grain only. Monster stat magnitudes, HP scale, economy sanity — yes. "Does the early game feel fair to someone who just started" — no, and no amount of iterations fixes that, because the thing it models is a flattened archetype and not a person.

**The five-minute audit you skipped.** "Does every offensive attribute have a defensive counterpart I can tune against?" Multi-hour sim runs found the DEX gap the expensive way. Inspecting the model beats sampling its outputs.

**Store submission \#1.** Steam's rejection loop cost roughly a week per round trip and you can't buy that back. Assume the reviewer needs to reach every advertised feature in minutes with no skill: debug build, written path to the debug menu, short video walkthrough — all in the first submission.

**Near-duplicate classes.** Fighter/Warrior, Bowman/Archer. Worth separating from monster count: monsters are content the player *consumes*, so 75 was justified — 40 would have read as repetition. Classes are variety the player *samples*, and near-duplicates cost two art sets each plus balance surface across three archetypes, for no felt difference.

**Clobbering** I used a local development process where agents all edited in the same folder, this was because Unity Editor was pointing to local and I needed a quick try and verify in-game loop of changes. As a result the agents often clobbered each other's code and merging was difficult. I adding in worktrees which helped but only for cases that did not need visual verification.

## On rules

You said you want the discipline of a rule but not at the cost of redirecting effort toward whatever's most impactful in the moment. That's the right instinct — calendar rules break exactly when a project gets interesting.

So the idea worth *testing* is a gate rather than a schedule. Something like: no new system starts until the last one has been played in a full session. It keeps your freedom about what to work on, while making the illegible work a precondition instead of a competitor for time.

Same shape for the others: distribution rig exists before you need it. Content pipeline scripted before it scales past twenty assets. Menu language locked before the second screen. Canon.md on day one.

Treat all of that as a hypothesis. You'll know more than this document does.

## What you cut

Portrait mode, built and disabled because it wasn't good enough. Monsters using items. Buying weapons. Breath attacks. Seasonal background animations. Skippable interstitials between arenas. Level-up backgrounds shifting with the season. And more.

None of this was in your original retro, which made your scope discipline invisible. Keep the cut list as a running document next time — it's the ledger that proves you managed scope, and it doubles as your post-launch content backlog.

## Post-launch, verified

- **Android target SDK: compliant, nothing to do.** You're at 36; the Aug 31 2026 requirement is 36 for updates and 35 as the floor for un-updated apps.  
- **Next escalator is \~Aug 2027** (API 37, floor rises to 36). Not urgent.  
- **One thing to grep once:** `USE_FULL_SCREEN_INTENT` is required under API 36 for full-screen or lock-screen notifications. Almost certainly N/A for you.  
- Everything else — Play policy notices, Vitals, Steam and Apple deprecations — arrives with lead time. Nothing needs a calendar entry.

*(My first version of this advice was wrong. I read the playbook's general note about the annual escalator and inferred an obligation without checking the actual value sitting in your repo. Same error as the DEX one: I sampled a general rule instead of inspecting the specific artifact.)*

## The thing worth being proud of

You set out to finish something notoriously hard to finish, without knowing how to do most of it, and you landed it — cutting scope and accepting good-enough along the way. The diagnosis above is what a *successful* project's retro looks like. Don't let its length imply otherwise.

---

---

# PART 2 — FOR A FUTURE AGENT

## What this is

A record of how PocketSquire Arena actually went, written by the assistant that interviewed David immediately after he shipped it in July 2026\. It exists so that you can advise him with real history rather than generic priors.

**Read it as observation, not instruction.** You will have more context than I do — a different project, later tools, possibly capabilities I don't have. I have one thing you don't: a fresh, first-hand account of a completed six-month project, taken while it was still sharp in his memory. That's what I'm trying to hand over. What you do with it is yours.

Where I record a conclusion, I try to mark how well-supported it is. Where he corrected me, I've kept the correction, because being wrong in a legible way is more useful to you than a clean narrative.

## Who you're advising

**Motivation, in his own weighting:** 60% personal fulfillment, 30% proving he could ship, 10% audience and revenue. He volunteered this unprompted and it held up consistently across the interview. It matters because most indie-launch advice is written for people with inverted weights, and following it would have cost him the thing he actually wanted. He also deliberately declined to total up his costs against revenue so as not to worry about ROI on the 10% — that's a considered choice, not avoidance.

**What energizes him.** Engineering. He said "I love engineering" plainly. Specific highs: getting dangerous enough in Unity to see progress; getting comfortable maximizing token usage; running four models in parallel with strong direction on independent problems while at his day job or asleep. Also — and this surprised me — localization and accessibility sat in the *fulfilling* column, not the chore column, because they extend reach. Don't classify those as launch overhead when talking to him.

**What drains him.** Asset generation, including music. Store pages and compliance paperwork. He automated the latter aggressively (agents driving Chrome to fill in store descriptions) precisely because it was the least interesting part.

**How he works.** Spec-driven development. Multiple parallel agents. A standing supervisor agent over a non-urgent backlog. Remote unblocking from his phone via Claude Code remote and Chrome Remote Desktop — he described slipping into conference rooms at his day job to answer agent questions. Per-folder `CLAUDE.md`, plus `AGENTS.md`, `memory.md`, lessons files, a late `Canon.md`, and a specs folder with some stale entries.

**Boundaries actually held.** Sleep, gym, food, dog park, family time all preserved. The thing that got taxed was day-job attention. He initially described it as "every waking free hour" and then walked that back himself when pressed — worth noting as a calibration data point in both directions.

**He pushes back well, and he's usually right when he does.** Twice in the interview I asserted something and he corrected me with specifics. Both times I had inferred from a general pattern instead of checking an artifact. Details in the final section — I think the pattern is more useful to you than the individual errors.

## Ground truth

|  |  |
| :---- | :---- |
| Duration | \~6 months, solo, alongside full-time work |
| Kickoff estimate | none made |
| Retrospective estimate | 3–4 months, "if I saw the end product" |
| "Done, just polish" moment | \~June 23, one month before ship |
| First external player | July 11, eight days before launch |
| Ship | Steam, iOS, Android; premium; 15 languages; v1.6 by \~July 19 |
| Content | 75 monsters (multi-frame), bosses, 18 classes × 2 genders, 32 perks, 5 arenas × 9 fights \= 45-fight run, prestige classes, cutscenes, leaderboards, achievements |
| Assets | \~500–600 sprites |
| Cash cost | under \~\$600, estimated, not reconciled |
| Effort on store/platform/launch | \~25% self-estimated, "feels like more because it's less interesting" |

The gap between the 3–4 month retrospective estimate and the 6-month actual is *approximately the final month*. That month was not polish — it was first-run experience, platform integration, and accessibility, three categories that were fully predictable at kickoff and all deferred to the end.

## The central dynamic

I'd put this at high confidence, because he arrived at the key formulation himself rather than accepting mine.

Legible progress systematically displaced illegible progress. Not through indiscipline — through measurement. Agent supervision against known defects produces a visible burndown; playing the game produces one soft verdict. His words: managing agents felt "more productive," and playing "didn't feel like progress."

What makes this more than a truism is that **his tooling amplified it.** He had excellent instrumentation for mechanically-verifiable work and essentially none for judgment work, so the tools kept converting the second kind into the first:

- The **simulator** turned "is the early game fun" into an optimization problem over JSON parameters.  
- **`/goal`** requires a completion condition a fast evaluator can verify from the transcript. Agents, having seen him use it, reflexively shaped *every* spec into `/goal`\-completable checklist form. He named this himself as over-indexing. The consequence is subtle: work whose success criterion is "does this feel right" either fell out of specs or got coerced into a checkbox.  
- The **busy-work backlog** with its supervisor agent triaged for whether work was worth doing, and had no mechanism to ask whether it was worth doing *yet*. It was also infinitely fed — cleanup and hardening never run out.  
- The **balance targets** were quantitative by construction, so the tool could only ever answer quantitative questions.

Downstream consequences, all traceable to this one dynamic: testers at day −8; no full playthroughs (almost all his play was one or two monsters via in-game debug tools, testing functionality in isolation); worktrees adopted late; `Canon.md` written late; and the overnight agent loop arriving in the last two months.

**The adoption story for that loop deserves attention.** He built it because he wanted to experiment with how `/loop` worked and this seemed like a good use case — not because he'd identified a need. Before that he ran repeated one-off full-codebase scans (static analysis, targeted audits) with nothing autonomously recurring. So his highest-leverage tool was adopted essentially by accident. It could as easily have been month one, or never. If you notice him near a capability he hasn't tried, that history is relevant.

## The three detection channels

This is one of the more transferable findings and it came from him directly: **defect type correlated almost perfectly with discoverer.**

- **Human testers:** balance feel; comprehension gaps ("what does this thing do?", "I didn't know you could do XYZ"); bugs surfaced by heavy sustained play.  
- **AI agents:** translation gaps; accessibility violations; adverse-condition failures across player-facing screens (save corruption, cloud-sync failure, missing asset, modal/scene transition overlap); dependency CVEs and licenses; secrets and PII in logs; God-class detection.  
- **David himself:** visual and continuity defects — his example was a monster sprite not sitting correctly on its shadow; art direction; game feel.

Each channel was near-blind to the others' categories. He ran one of the three for five and a half of six months.

A secondary observation worth holding: he had decided in advance that he wanted testers for bugs and balance only, and that direction, music, and NPC naming were "not on my radar." The value they returned landed substantially outside the categories he'd asked about. That's the usual shape — known questions are predictable, and the reason for early contact is the unknown ones.

## Case records

### Simulator over-reach — the largest single loss

Month 4 went almost entirely to the optimizer, simulator, and balance work. Substantially discarded. He described it as helping "in broad strokes" but suffering from over-reliance and a pursuit of unreachable precision.

His own diagnosis, which I'd rate as sound: archetypes and play-style policies flatten real player behavior, so millions of runs were confidently measuring a model he was least sure of. And the metric under optimization — survivability across a 45-fight run — was never the metric that failed. What failed was new-player frustration tolerance, which he identified as being far lower than that of an invested player, and structurally unavailable to a simulator.

When he finally played the "perfectly balanced" build, it still felt far too difficult for a beginner.

**The catchable signal, in his words:** the optimizer couldn't reach his targets with the knobs provided, so he provided more knobs; runs got slower; targets still weren't met. He now believes that was the moment to stop, because he already knew that playing and tweaking would get there faster. I'd sharpen it to: expanding the parameter space to rescue a non-converging model means the *targets* are wrong. He also notes real learning gained here — monotonicity, optimization techniques — so the month wasn't a total write-off in his own accounting.

### A structural gap found by sampling instead of inspection

Balancing three archetypes surfaced that monsters could be made vulnerable to magic while resistant to melee and vice versa, but there was no single attribute to tune against ranged/DEX builds. Discovering this consumed multi-hour simulation runs. It was answerable by inspecting the attribute table: *does every offensive attribute have a defensive counterpart?*

**The resolution he shipped**, worth preserving because it's good design: STR scales damage on top of the target's DEF; DEX erodes the target's DEF, until at sufficiently high DEX defense is effectively ignored. STR+DEX is the optimal pairing. Pure DEX survives but is suboptimal.

He also made a point about the *texture* of balance work that I think is important: unlike closing a bug or landing a feature, it yields no immediately experienceable result — only a hope that the game plays better because numbers moved slightly in a JSON file. That's the illegibility problem in its purest form.

### Premature guard tests

The busy-work stream produced unit, property, and mutation tests, including baked-output tests intended to guard balance — so that fat-fingering 600 STR onto a monster instead of 60 would be caught. Useful in principle, and he now calls it "possibly premature."

Because balance was still shifting, nearly every change "broke" them, with messages inviting a re-bake. He eventually had them marked IGNORE.

The mechanism is worth naming precisely: guard tests written before the guarded values stabilize generate noise, train an override habit, then get disabled — and the genuine protection departs with the false alarms. The 600-vs-60 case they existed for ended up unprotected.

### The busy-work stream

Real output: Unity Project Audit triage, dependency CVE and license audit, secrets/PII-in-logs scan, God-class split sweep, namespace cleanup, per-screen audits against adverse conditions, monkey testers v1 and v2. He ran a dedicated agent window tagged "Busy Work Champion" that read the backlog, proposed prioritization, wrote specs, and supervised sub-agents.

Good machinery with one blind spot: it optimized for whether work was worth doing, never whether it was worth doing *yet*.

**Where the cost actually landed:** not schedule — it ran in parallel on agents. A couple of instances required halting or sequencing to land cross-cutting work. The dominant cost was **his attention at merge time**, mostly agents clobbering each other in local before worktrees. He deliberately avoided putting two agents on the same feature or mechanic simultaneously, but some changes were horizontal by nature. Merge attention is the genuinely scarce resource in a solo project and the one thing agents can't absorb.

### Verification loop — a success, not a debt

Roughly 90%+ of agent changes were accepted provisionally, each generating a note for him to verify in Unity by eye — typically a list of \~6 items to confirm to his satisfaction. Screenshots for visual changes became standard only after Fable's release, late in the project.

I expected this to be an unbounded debt pile and probed for it. It wasn't. He consistently burned down easily-verifiable items before starting new work, and stated clearly that **none of the final-month blockers were holdovers from that list.** Credit where due — the loop stayed tight while the agent pipeline ran wide.

The structural constraint worth noting: Unity validation was single-threaded through him. Agents parallelized the writing; every change funneled back through one person and one editor to be confirmed real. This is also why he didn't always want worktrees even after adopting them — he needed to validate changes inside Unity before signing off.

### Asset production

The pipeline: describe a monster to an LLM, reject iterations until an acceptable base idle frame emerged, then use that as source for hit/defend/attack/special frames, each possibly needing iteration. He had semi-automation including an auto-generate-all button once the idle frame was set. **I initially assumed this work was untooled and he corrected me — worth noting, because the correction changes the lesson.** The irreducible cost was the sheer volume of review and prompt re-running, which is his judgment and doesn't delegate.

What *was* pure mechanical loss: post-processing entirely by hand in paint.net across 500–600 assets — background removal, resizing, file naming — plus Unity import configuration.

He deferred this work for a long time and played against a single monster for months. His stated reason was not wanting throwaway work by reusing art across monster types. I hypothesized that the simulator was a substitute for a playable build and he rejected that — there was a period after all art landed and before the balance grind. The real reason he didn't play was the progress-legibility issue, not the absence of content. His correction here was better than my hypothesis and I'd trust his version.

### Menus, input, and scaling

He raised this himself, late, and it wasn't in the original retro. Menus were redone repeatedly and adjusted for varying font sizes, varying screen sizes, and four input types (mouse, keyboard, gamepad, touch). No menu design language was locked early.

Related: mobile was the primary target, desktop the bonus. The aesthetic suffers somewhat on desktop. Portrait mode was built and shipped disabled because he wasn't proud of it. His stated fix on reflection: design background art to scale gracefully from the start, including portrait. He attributes the gap to this being his first game and having no preparation for how drastically identical content behaves across screen sizes.

Both of these are foundational-choice work — settled once, cheaply, or retrofitted expensively across every screen.

### Store review

Steam rejected the build citing inability to verify content advertised on the store page — the class roster and the arenas — and requested save files or a debug build. He supplied a debug build. Six days later the identical message arrived with no additional detail. It cleared only after he explicitly documented the steps to reach the in-game debug menu (grants money, invincibility). iOS and Android were markedly easier.

The cost was loop latency of roughly a week per round trip, which is unrecoverable. First-submission completeness has outsized leverage here specifically because the feedback loop is slow and low-bandwidth.

### Scope

He would cut classes, not monsters, and the reasoning is worth carrying: the game is somewhat repetitive by nature, so 40 monsters would produce visible repeat appearances and a worse experience. Classes are different — several are close in feel to neighbors (Fighter/Warrior, Bowman/Archer). Each redundant class cost two full art sets plus balance surface across three archetypes for no felt difference.

Generalized: content the player *consumes* resists cutting; variety the player *samples* tolerates it.

### Knowledge management

Per-folder `CLAUDE.md`, `AGENTS.md`, `memory.md`, lessons files. A `Canon.md` added late to codify game-world knowledge so agents could make independent decisions — arguably the highest-value document in the repo for a successor project, and it arrived last. A specs folder with stale entries. A PRD that went stale early, survived as a to-do list, and was eventually withdrawn from agent context entirely.

He ran a monthly cleanup pass where an agent cross-referenced these files against the codebase and removed claims that no longer reflected reality. **His honest assessment: it felt good, and he could not say with any confidence that agent behavior improved.** Keep that calibration — the practice is cheap and prevents rot, but there's no evidence it improved outcomes, and he knows it.

## Things he declined, on purpose

Don't relitigate these without new information; he understood the arguments and chose otherwise.

- **Tester suggestions rejected for artistic reasons:** giving NPCs names; dropping the player straight into a battle as a tutorial rather than starting in town. He explicitly said he understood the merit and his artistic direction wanted different. Understanding an idea and declining it is a design act.  
- **Not reusing art across monster types** to avoid throwaway work, accepting the schedule cost.  
- **Not totaling project costs** against revenue.  
- **Portrait mode shipped disabled** rather than shipped mediocre.  
- **A perk design point:** he deliberately made an HP-boosting upgrade activate only in the arena rather than on equip, so players don't also get free HP from equipping it. He'd argued with an agent that wanted to change it. He was aware it needs better player communication. Treat that asymmetry as intentional.

## Where his self-assessment was calibrated, and where it wasn't

Useful for weighting what he tells you.

**Well calibrated:** the simulator diagnosis (he identified the archetype-flattening and new-player-sensitivity problems unprompted, and correctly identified his own stopping signal); the class-vs-monster cut distinction; the tooling value of the editor; the honest verdict that doc hygiene showed no measurable effect.

**Overstated, then self-corrected:** "every waking hour" for six months — he walked this back to something healthier when pressed, and the corrected version was accurate.

**Understated:** the cost of the menu/input problem, which he raised only when directly asked about structural changes; and the value of his own cut list, which was absent from the retro entirely, making his scope discipline invisible.

**A tension worth holding lightly:** he's proud of cutting scope and accepting good-enough, and that's true — the cut list is real and substantial. It sits alongside a discarded month on the optimizer, premature test infrastructure, and an infinitely-fed cleanup stream. Both things are true. He cut *features* well and *engineering appetite* less well.

## On rules and gates

I proposed gates rather than calendar rules — preconditions like "no new system starts until the last one has been played in a full session" — on the theory that a schedule breaks precisely when a project gets interesting, while a gate preserves in-the-moment flexibility about what to work on.

**He was appropriately skeptical of rules generally**, and I want you to have his actual position rather than my recommendation. His words: he appreciates the discipline of a rule whose purpose is shipping efficiently, but having the flexibility to pivot toward whatever is most impactful in the moment, given information not available ahead of time, seems the more effective approach — and he couldn't picture a rule preserving that.

That's a real objection and I don't think I fully answered it. **None of the gates have been tested.** I'd treat them as hypotheses generated from a single project's failure modes, and I'd rather you reason from the underlying dynamic than enforce my instruments. If you find a better mechanism for making judgment work non-optional without constraining his responsiveness, that's more valuable than anything I proposed.

## On my own errors in this interview

Two, both the same shape, and I think the shape is the useful part.

**One:** I assumed asset generation was untooled and built an argument about him tooling the work he enjoyed while leaving the work he hated manual. He corrected me — there was semi-automation with an auto-generate-all button. The real gap was narrower: post-processing only.

**Two:** I told him to set a calendar reminder for the Google Play target-SDK deadline. He asked where I was getting that from and pointed at his repo: `AndroidTargetSdkVersion: 36`, `AndroidMinSdkVersion: 28`. I'd read a general note in his release playbook about the annual escalator and inferred an obligation without checking the specific value, which was sitting right there. On verification: the Aug 31 2026 requirement is API 36 for new apps and updates, with API 35 as the floor for un-updated existing apps — he was already compliant, a month out, nothing to do. Next escalator roughly Aug 2027\.

Both errors were *sampling a general rule instead of inspecting the specific artifact* — which is the same failure as the DEX/attribute-table case in his own project. The repo, and his own account, are the authority. Documents like this one are a prompt to go look.

## What I'm not telling you

Gaps you should fill rather than assume:

- **No revenue or analytics data.** He's deliberately not reconciling costs against sales, and plans weekly leaderboard and analytics checks "mostly for fun, not to optimize."  
- **No token spend or agent-hour figures.** He described maximizing token usage and running four models in parallel; the \~\$600 is a rough all-in estimate including tools and platform fees.  
- **No repo or git history access.** My view was a partial snapshot: `balance_tuner_requirements.md`, the release playbook, a research report, and scattered source files (`PerkProcessor.cs`, `ProgressionLogic.cs`, `ItemAction.cs`, asmdefs). I could not date the auto-heal script or verify anything about commit history.  
- **No post-launch player data.** This was written ten days after ship. Review sentiment, retention, language-mix analytics — all unknown, and several of his open scoping questions (language count especially) depend on them.  
- **Next project undecided.** He expects something similar because this was fun and fulfilling. Open questions he named: how many languages; how many platforms and whether to plan the mobile/desktop compromise deliberately; fewer and more differentiated classes; whether to build a simulator at all.

