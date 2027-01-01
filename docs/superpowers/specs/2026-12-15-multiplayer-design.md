# Multiplayer: audit, design and phased plan

Date: 2026-12-15. Issue [#1527](https://github.com/baldie/Robotech/issues/1527). Written by a Tower cloud builder on Claude Fable 5.2 (run `ov-1527`), as David asked: "dispatch a fable level model and have it write up a spec on how we should approach multiplayer. It should audit the existing system and put together a plan that has multiple phases."

Read from the code at `0d41174` (the audited files are unchanged at `3348511`, the branch point). It is a spec: no game code is in this PR. An Opus reviewer attacks it next (#1527, step 2), so every place I am guessing says so.

How the audit was made: I read `src/core/net`, `core/loop.ts`, Decision 0019, #835 and the plan myself. Three read-only audit passes read `run.ts`, `main.ts`, the render side, the arrival, the waves, `Canon.md` and `Taste.md`; I spot-checked twenty of their citations against the files and found none wrong. I ran nothing: sizes and frame costs below are estimates until a phase measures them, except the two figures the reviewer measured.

**Revised 2026-12-15 after the adversarial review** ([its comment on PR #1533](https://github.com/baldie/Robotech/pull/1533#issuecomment-7727954989)). I re-opened the code behind its findings and took all 25. Two of its numbers were measured and replace my guesses: one seat's `stepRun` in the city costs **1.46 ms** warm on a 2.1 GHz Xeon in Node, and one step as JSON is **about 17 KB**, 11.7 KB of it the missile pool.

**Removed 2026-12-23 (#2847, David on #2811; Decision 0019 as amended).** Single player's Web Worker and its `netpipe` switch are gone: the local server runs on the page's own thread. Wherever this spec offers single player "the Worker", `netpipe` or `core/net/predictClient`, read the loopback. Co-op's SharedWorker is a different thing and stays.

**Revised again 2026-12-15, follow-up run `fu-1533`.** The first revision took every finding as written and could not run anything. This pass installed the packages, opened every file and line the review cites, and re-ran its measurements with a throwaway Vitest file (deleted, nothing committed). All of its code citations hold. Its two measurements reproduce. Five of its proposed revisions do not survive the check as written and are narrowed or rebutted, and the check turned up four things neither of us had seen. The last section, "Adversarial review: disposition", lists every finding, what was done and where. Measured here, on a 2.1 GHz Xeon, 3,600 ticks, the `cityRules.test.ts` device:

| | |
|---|---|
| `stepRun` warm, city, with the arrival | 1.10 to 1.37 ms (the review: 1.46) |
| `stepRun` warm, a city visit with no arrival | 0.87 ms |
| the same with `&enemy=off` or `&waves=off` | 0.79 to 0.88 ms: the foes are not the cost |
| the same with `&guardian=off` (the fighter only) | **0.09 ms** |
| `citySim` build | 1.3 to 2.6 s (the test file's "most of a second" is low) |
| One step as JSON, city visit | 16.7 KB: missiles 11.4, supplies 2.1 (the review's 17) |
| One step as JSON, while `run.arrival` is held | **34.9 KB**: the arrival record is another 16.3 |
| Top speed over 600 ticks, plain record against `speedBonus: 50` | 297 m/s against **14,517 m/s** |

So about nine tenths of a step is what Guardian's kit adds for the one player (its ground and street contact, the gun), and that part is per player. I did not check which foes stood during the scripted run, so the foes' share may be understated; the 0.09 ms floor is not.

## 0. The short version

- **The seam is real, the second seat is not.** #835 gave the game one protocol, one server module and a pluggable pipe. But the server holds one run, the run holds one player, the client waits for each reply on the same thread, and the snapshot is the whole run every tick. The Worker pipe exists and is not used by the game.
- **Multiplayer is three pieces of work, not one.** (1) A hosted server with rooms, a join protocol and a client that no longer waits. (2) Splitting `Run` into a world and its players, so one `stepRun` steps several. (3) Everything a player sees of the others: models, colours, names, chat, the list.
- **Phase 1 is deliberately a stepping stone.** Two windows on one machine, then two browsers, see each other fly in the city, with names and colours, before the split in (2) exists. Each player's own page runs their craft, as single player does, and a room relays poses. The room, its messages and its tests are kept; the relay is replaced by one shared world in phase 4.
- **Single player never depends on the server.** The title stays as it is today, click or Space to launch, with a row of world buttons under it (#1546). The row asks the server; the launch does not, and the page never waits on the network to start.
- **My recommendation for the run** (David asked me to propose): a shared world is **endless**, waves climb for as long as anyone is alive in it, a player who goes MIA comes back at the next wave, and the world ends when everyone is down at once. Single player gets the same endless mode as an Experimental toggle and keeps David's three waves and Victory as the default (section 8). **Decided** (#1548 B, #1549 C) for shared worlds; single player instead offers endless at Victory (#1554, #1590).
- **Ten calls for David**, section 13, one choice each. **All ten are answered** (#1546 to #1555, recorded in section 13 by #1579): single player as today with a row of world buttons; the relay on Google Cloud Run; endless shared worlds where everyone down at once ends the world; the helmet stripe and every red part of the Veritech take the player's colour; one way from space to the city.
- **Two hosts, two moments.** A step is about 1 ms a seat and nine tenths of it is the player's own machine, so a full world is some 400 ms of CPU a second: no free tenth of a core can step one. But phases 1b to 3 are a relay that steps nothing, and any free host can carry that. Call 2 was the relay's host: Google Cloud Run (#1547, #1586). The host that steps worlds is a second card after phase 4a measures `stepWorld` for eight players.

## 1. Intent and David's requirements

His words, from #1527, kept verbatim where they are his.

**Colour**
- "Each joining player gets a colour: the first five in order are **red, blue, green, yellow, purple**. After five, generate colours at random. They should be distinct from those already in play (spec's call how)."
- "Single player is red-based today. Every red part of the player's texture is recoloured to the player's colour, on **the pilot (on foot) and their Veritech in every mode**. Parked and spare Veritechs keep today's red until claimed."

**Title and join**
- "The loading screen offers **Single player** or **Multiplayer**. The Multiplayer button shows **how many people are playing now, across all worlds**."
- His answer to call 1 (#1546, 2026-12-15): "It should be **single player as it is today and a row of multiplayer buttons below**. Each button shows # of players, biome, ping, wave etc"

**Server list** (2026-12-15)
- "Before joining, the player picks a world from a list. Each row shows its **wave, biome, players out of 8, and the player's ping** to it. Sort by lowest wave first."
- "A full world shows **8/8, locked**: it can't be selected."
- "**Players can't create worlds.** The server keeps at least one fresh, low-wave world open on its own (the spec proposes the threshold, around wave 5). When every world is past that or full, it opens a new one at wave 1. Empty worlds close."
- "On one free-tier server, worlds are rooms in one process. Every world shares the same ping until there's more than one region, and extra regions are a later phase."
- "Picking Multiplayer opens one window: enter a **name**, saved in local storage and pre-filled next time; **choose a colour** there too, if you're among the first five and it isn't taken."

**Arrival**
- "**City:** the alarm goes off and the player comes in through the original breach as in single player, but **with no explosion**. The doors open, the Veritech flies in, and the doors close."
- "**Space:** the player appears at a random spot, with no ceremony."

**In play**
- "**Names above each character.**"
- "**Chat:** a button (Enter on desktop) starts typing, and a typing marker shows above the head; on send, a **chat bubble** shows the message above the head; plus **quick phrases** (a few preset lines, handy on phones)."

**His answers to the twelve questions**, in short: a list of worlds, 8 players each; co-op, no friendly fire, "shots pass through teammates"; a free-tier host running one small Node server that reuses the core server module, "David creates the account; agents never sign up or spend"; the run's shape is the spec's to propose; anyone in any biome, "the server runs city and space together, and players move between them freely"; getting into another player's Veritech is not allowed ("it invites griefing"); bubbles plus quick phrases; names up to 16 characters, duplicates numbered ("Rick 2"), chat up to 80 characters at about one message a second, a small word filter, no accounts; an endless wave mode "for both single player and multiplayer. Let Fable think it through and propose"; recolour the pilot and their Veritech.

**Test-driven, strictly.** "Tests first, every time. Write the test and run it. Confirm it **fails for the right reason**, then write the code until it passes. Each PR body shows the failing run before the code and the passing run after." Desync, lag and packet-loss cases "are tested on a simulated transport, not left for play."

**Constraints he set.** Decision 0019 holds ("one code path, never a second sim"). The #813 loop rules hold. Single player still starts in seconds with no account, even if the server is down. Keep canon. Changing the first screen is a blocking call.

## 2. Goals, non-goals, anti-goals

**Goals**
1. Up to 8 friends in one world, co-op, in the city and in space, joining and leaving at any time.
2. One sim. The hosted server runs `src/core` as the local server does; a rule changes in one place.
3. A friend goes from the link to flying beside someone in under a minute, typing nothing but a name.
4. Every phase is playable, behind its own switch, and leaves single player exactly as fast.
5. Every line of multiplayer code is written test-first, and lag, loss and desync are tested on a simulated pipe.

**Non-goals** (not now; each is a later decision, and goes in `CutList.md` when phase 1 lands)
- Accounts, friends lists, invites, persistent progress, leaderboards.
- More than one region or more than one server process.
- Voice. Text chat only.
- Player-versus-player.
- Player-made worlds, private worlds, passwords.
- A spatial interest grid. Eight players and a handful of foes do not need one (section 4.6).
- An unreliable transport (WebTransport, WebRTC). WebSocket first; revisit only if phase 8's measurements say so.
- Host migration. If the server dies, worlds die; players go back to the list.

**Anti-goals** (never)
- A second sim, or a rule that lives only on the server or only on the client.
- A login wall, an account, or any network wait in front of single player.
- Anything that costs money without David choosing it. Agents never sign up or spend.
- Trusting a client about the world. A client sends input and words, nothing else.
- A generic lobby. The breach, the alarm and the doors are the SDF-1's own, and stay the way in.

## 3. Audit

### 3.1 What #835 built, and how far it goes

| Piece | Where | State |
|---|---|---|
| Wire messages, plain data | `src/core/net/messages.ts:20-98` | Five client kinds (`input`, `world`, `start`, `clear`, `act`), one server kind (`tick`). No player or client id anywhere. `NET_VERSION = 1` (`:20`). |
| Input as a per-tick record | `messages.ts:27-60`, `src/core/net/input.ts:29-94` | `PRESSES` edges, the stick, the held levels. `sampleInput` reads the devices in `stepRun`'s order; the server latches presses until a step reads them. Solid, and reusable per player as it stands. |
| The server module | `src/core/net/server.ts:48-99` | One `run`, one `rules`, one latch, one `tick`. It steps **when an input arrives** (`:76-83`): the one client is its clock. Any client's `start` replaces the run (`:65-68`). |
| The pipes | `src/core/net/transport.ts:15-56`, `src/core/net/port.ts:79-121` | Loopback and a message-port pipe. "A WebSocket to the hosted server later" (`transport.ts:4-5`) is not written. |
| The client | `transport.ts:92-145` | `step` sends a record and **throws without a reply before `send` returns** (`:123-133`). It "needs a transport that answers at once (the loopback)" (`:84-87`). |
| The Worker | `src/core/net/server.worker.ts:1-27` | Builds rules from data, loads only core (`server.worker.test.ts` proves it). "Not started by the game yet" (`:7`). |
| What the game runs | `src/main.ts:1076`, `:3256` | `createNetClient(createLoopback())`, stepped synchronously inside the render loop. Over the loopback the page holds **the server's own `Run` object**, not a copy (`transport.ts:22-30`), because "the page's render side tells some things apart by reference". |
| Rules from data | `src/core/net/rules.ts:57-66, 166-191`, `cityRules.ts` | Rules are code and never cross; both sides build them from `RulesData`. The city's data carries the page's whole query string (`search`) and `lowPower`, which "leaves the pavement's small things out, and with them their boxes" (`rules.ts:171-172`). |
| Runs and changes as data | `src/core/net/start.ts:75-88`, `src/core/net/acts.ts:17-88` | The page never writes the run: it sends a `RunStart` or a `RunAct`. `PROBE_ACTS` are marked "for a hosted server to refuse" (`acts.ts:53-59`). |
| Wire check | `port.ts:49-65` | Shallow: an input's `stick` and `held` only have to be objects (`:62-64`). A stranger can send `NaN` in a stick. |
| Determinism proof | `src/core/net/net.test.ts:275-304` | The same seed and inputs give the same run, direct and through the loopback. |

**What the plan still lists as not done** (`docs/superpowers/plans/2026-12-13-835-local-server.md:192-209`): the client that stops waiting and "draws from the latest snapshot, predicting its own craft"; the stick's tap and hold timers moving off the device into the run; `footSteer` and the lift ride moving into the step; a phone measurement; record and replay; server-side pause; and "snapshots become deltas ... when slice 2's message sizes say so, not before". Multiplayer needs the first of these outright and inherits the rest.

**Prediction and reconciliation today: none.** The only smoothing is drawing between the last two sim states, both carried in the snapshot (`run.craftBefore` to `run.craft`, `src/main.ts:3806-3807`; the pilot at `:3857-3858`).

### 3.2 The run is one player's world

`Run` (`src/core/run.ts:759-902`) is a flat record with exactly one player written into its top-level fields. There is no array of players and no player id.

| | Fields | Verdict |
|---|---|---|
| The player's | `craft`, `craftBefore`, `mode`, `gear`, `boost`, `wheels`, `intro`, `autopilot`, `arrival`, `shield`, `death`, `alarmAt`, `gun`, `missiles`, `meters`, `foot`, `footBefore`, `drive`, `tramRide`, `look`, `hangar` (part: see below), `noise`, `wallet`, `windowCut`, `spacy` (since #1771, as section 4.2 says) | Become one record per player. |
| The world's | `clock`, `lead`, `waves`, `raid`, `supplies`, `broken`, `cars`, `smashed`, `carStrikes`, `dolls`, `cassette`, `beacon`, `repair`, `hand` | Stay on the world. The held items (`cassette`, `beacon`, `repair.toolkit`) are world objects with one holder each, and need a holder id. |
| Mixed | `mission` (the space chase: one `player` position for the portal test, a route built from the player's pose, `sequencer.ts:76-99, 449-520`) | Single-player shaped. Section 7.2. |

**Updated by the #1942 audit** (read at `bf3e44d`, [the audit comment on #1942](https://github.com/baldie/Robotech/issues/1942); findings ECO-1, OWN-1, OWN-2, OWN-5). The table above first listed `spacy` as the world's, which contradicted section 4.2, and left out `wallet`, `windowCut` and `dolls`; it now files them. Three fields split further than one row can say:

- **`hangar` mixes three owners.** `spares` is the player's; `firedAt`, `untouched` and `bay` belong to the machine; `wreck` is the world's. Phase 4a item 5 splits it along those lines.
- **`death.hits` is the machine's**, not the player's: the hull that took the hits is the machine. The rest of `death` stays with the player.
- **The repair kit is not one world object.** Each depot has its own rack, so the kit in hand is per player, and the world's `Repair` keeps only `gone` (which racks are empty). The "one holder" rule above applies to the cassette and the beacon; the kit is a player's.

What follows from that:

- **`stepRun(run, input, rules)`** takes one input (`run.ts:1348`). `stepReads` (`:1336-1346`) tells the one client what to sample from the one run.
- **Death and victory freeze the whole world** (`run.ts:1350-1351`). So do the raid cutscene (`:1353`), the Destroid cutscene (`:1355-1357`) and the cassette. In a shared world none of these may stop anyone else.
- **The parked machine and the spare are the same record as the craft.** While the pilot is out, `run.craft` is the parked machine (`run.ts:814-818`); `raiseSpare` overwrites `run.craft` at a bay (`:3651-3711`). There is never a second Veritech in the world, so "another player's Veritech" and "spares keep today's red until claimed" have no data to stand on yet.
- **Damage has a single victim.** `Victim` is `foe | intruder | machine | pilot` (`run.ts:3294-3298`), the last two with no id. Foe fire is resolved by nearness to the one craft or pilot (`reckon`, `:3516-3584`). Projectiles carry no owner (`missile.ts:97-122`, `gun.ts:96-105`).
- **Friendly fire cannot happen today**, by construction: a player's rounds can only land on the target handed to `stepGun` and `stepMissiles`. One self-harm path exists, a dumbfire's backblast on its own firer (`run.ts:3857-3897`).
- **`RunStep` is not an event list.** It is some two dozen optional bags (`run.ts:953-1137`). Only the foes' `BodyEvent` is a typed union carrying who and where (`src/core/body/events.ts:17-27, 95-105`). The player's events (`gun`, `missiles`, `foot`, `hit`, `death`, `alarm`) carry no actor and often no position; the page fills in "the player" (`main.ts:3546-3549`, `:3328-3330`).
- **Foe ids are slot indices**, and an escort is promoted to lead when the lead falls. An index is not a stable id for a delta or an event.
- **Some of the world is not in the run at all.** Breakables, glass and falling buildings are mutable objects made by render kits (`src/render/city/breakablesView.ts:171`, `ruinView.ts:168`, `glassView.ts:636`), stepped by the page (`main.ts:2221-2262`), reaching the sim as that client's acts (`acts.ts:17-25`). Two clients would each knock down their own city. This is the largest hidden cost in the whole plan.
- **Protoculture is the page's too.** The page's pickup kit raises `collected` and sends `collect` (`main.ts:762-767`); `collectProtoculture` ignores the id (`run.ts:3980`). Who took which crystal is not sim state.
- **The page bends the sim's time.** A hit-stop freezes the feed of steps (`main.ts:3235-3237`), MIA slows it (`dt * miaSimScale(dying)`, `main.ts:3254`) and a hidden tab stops it (`main.ts:3233`). These are rules about time that live only on the client. A shared world cannot stop for one player's hit.
- **The input record trusts the client.** `InputIntent.speedBonus` is on the wire (`src/core/input/intent.ts:11`); the run overwrites it only while a slipstream wake is live (`run.ts:4622-4625`), and the flight model multiplies speed by it (`src/core/flight/arcade.ts:26`). The stick's axes are not clamped there (`arcade.ts:17-25`). `held.aim` is a whole `Sight` with the client's own `limits`, `reach` and `cone` (`src/core/gun/aim.ts:94-101`). Harmless on a loopback; a speed hack and an aim override on a socket. Measured: a record with `speedBonus: 50` reaches 14,517 m/s where a plain one reaches 297. The review named those two. The record's on-foot half carries more of the same: `FootIntent.warp` sets the pilot down at any `x, y, z` the record names (`src/core/onfoot/pilot.ts:173-177`, read at `run.ts:5207-5209`), and `ride` and `taken` are the page's findings about a lift (`pilot.ts:171-183`). The page fills them in the render kit `footStage` (`src/render/city/footStage.ts:483-487`, fed from `core/city/lifts.ts`), through the foot sampler at `main.ts:1068-1071`. (`footSteer`, beside it, is the headless check's hook and returns null in production, `main.ts:2398-2399`.) The #835 plan already lists the lift's ride as still to move into the step. On a socket `warp` is a teleport. `forward` and `right` are clamped in the pilot's step (`pilot.ts:287-288`); the flight axes are not.
- **Hidden state outside the run.** The supply seed is a closure in the rules that advances on every `createRun` (`cityRules.ts:157, 199, 232`). The missile pool is mutated in place and shared by every `Run` of a pass (`run.ts:798-803`). The learned minds hear car alarms through a callback into the page (`mind/cityLearned.ts:27-30`). The run holds `Infinity` in a few fields (`death.hitAt`, `hangar.firedAt`), which plain JSON turns into `null`.

### 3.3 How foes pick targets

The #813 rule is already followed inside the AI: no module under `ai/`, `mind/`, `foes/`, `guide/` or `waves/` reads the run. The target is an argument, a `Quarry` (`src/core/guide/roam.ts:927-944`) in the city and a `PlayerPose` in space (`mission/tactics.ts:241-257`), and `stepBoss` even documents it as "passed in: never 'the player'" (`foes/bossMoves.ts:327-341`).

The single-player assumption is one layer up, in `run.ts`:

- `quarryOf(run)` (`run.ts:4093-4110`) builds the one quarry; its five call sites (`:2821, 2869, 4125, 4134, 4162`) hand the same one to every foe.
- Each foe has **one** `Alert` (`guide/alert.ts:136-158`), one parked-machine sighting and one boss lock.
- `run.noise` is "what the player made heard" (`run.ts:846-851`); a raid's landing keeps 300 m from the one player (`:3186-3205`); the shield's calm, the supplies and the lift all read the one craft.

So multi-target AI is a change to who builds the quarry and how a foe chooses among several, not a rewrite of the minds.

### 3.4 The run's life, the waves, the biomes

- **A page opens in space**, on the title, with the run already made (`main.ts:1431-1435`). Launching is a sim press, not a page change.
- **Space to city is one way.** The space run ends at the hull breach; the page loads the city under black, swaps the rules and starts a new run `from: 'arrival'` (`main.ts:1000-1023`, `arrival/flow.ts:46-108`). Only one biome is ever simulated. There is no way back but a replay.
- **Space has one foe**, the intruder, which cannot die and exists to lead the player to the breach. Space has no bounds ("an outer leash is a later slice", `world/space.ts:17-25`).
- **Waves are a table of three** (`src/core/waves/waves.ts:57-68`): one tactical pod; an officer and two; the boss and two officers. Strength is only count and tier (`TIERS = { grunt: 6, heavy: 18, leader: 60 }`, `combat/damage.ts:47`). After the third, `phase: 'won'` and a Victory stamp. Nothing is endless, and nothing scales with the number of players.
- **The HUD shows pips, one per wave**, not a number (`src/ui/hud/waveHud.ts:5-25`).
- **Pause is the client's**: it stops feeding steps (`main.ts:3239`). There is no server-side pause.

### 3.5 The breach, the alarm and the doors

There are two sets of doors, and David's "doors open, the Veritech flies in, and the doors close" is the second.

- **The hull breach, in space.** It is torn open once (`mission.opened`, "set once, never unset", `sequencer.ts:91-96`). The **explosion is here and only here**: the page derives it by comparing two runs (`breachTorn`, `src/core/audio/film.ts:545-550`) and fires the explosion clip, the alarm twice, the spark shower and four fireballs (`main.ts:3655-3678`). The hull doors then close behind the craft as a pure function of time (`mission/doors.ts:13-25`).
- **The city's wall doors.** The craft comes through an opening in the hold's end wall on rails (`run.arrival`, `src/core/arrival/arrival.ts:68-116, 203-231`): about 440 m at 120 to 180 m/s, then 900 ms of handover. Whether the doors should be open is derived from sim state by `doorsWanted(breach, arrival, craft, foes)` (`src/core/arrival/doors.ts:38-54`): open 1600 ms, shut 2200 ms, held until the last one through is 45 m in (`:21-28`). **How far open they are is the view's**, eased on frame time in `src/render/arrival/index.ts:120-143`. Through the wall there is no debris: "the fighter flies through an open door, it does not break one" (`arrival/debris.ts:33-39`).
- **The alarm** is the film clip `sdf1_alarm`, played twice; `alarmDue` fires it as the arrival starts (`film.ts:531-539`, played at `main.ts:3654`).
- **It can replay.** The wall doors already reopen for every wave that walks through them. What happens once per run is the craft's own arrival, because `run.arrival` is one field for the one craft and `doorsWanted` takes one arrival.

So the city arrival David describes is **already what the city side does**. A joiner skips the whole space run and its `breachTorn` branch, and gets `createArrival` plus `stepArrival` on their own craft. What must change: `arrival` becomes per player, `doorsWanted` takes every arriving craft, and the page's black cover is skipped for the others watching.

### 3.6 Title, loading, menu

- The first paint is static HTML (`index.html:22-39`): the eyebrow "SDF-1 · Prometheus flight deck", `Robotech`, "Veritech launch", a progress bar and a prompt. **There are no buttons.** The whole section is the click target; `src/ui/intro.ts:78-113` arms a click, Space or Enter (`src/core/input/bindings.ts:73`) or a pad button once loading is done.
- The only menu is the pause dialog (`index.html:142-225`): Settings, Experimental, Controls.
- Experimental entries are one record each in `EXPERIMENTS` (`src/core/experiments.ts:22-70`), stored under `robotech.experiments` (`:243`) and turned into URL words at boot. Other stored keys follow the same naming: `robotech.mute`, `robotech.controls`, `robotech.skipIntro`.
- The first-play byte and time budget (`npm run budget`) is a CI gate. Net code in the boot chunk counts against it.

### 3.7 Radar and HUD

The radar (`src/ui/hud/radar.ts`) is **on foot only** and centred on the one pilot, heading up (`:391-402`). Foes arrive as a bare list of positions (`main.ts:3998-4007`); the spare is `run.craft.position`. Its kinds are a closed table (`RadarKind`, `src/core/onfoot/loot.ts:32`) where every new kind forces a decision. A teammate is a new kind.

Two of David's verdicts bind here. **Red on the radar and the HUD is for enemies only** (Taste #1138: "that color should only be for enemies"). And marks over the scene stay bare and ink-outlined (#469). Both matter for a red player's name tag (call 7, decided on #1552: section 7.3).

### 3.8 One craft in the scene

`createScene` (`src/render/scene.ts:239-612`) holds one craft rig in a closure: one pivot, one transform view, one cockpit, one burner set. `render(pose, ...)` poses that craft and the one camera (`:552-610`; the one call site, `main.ts:4675-4720`). Scene-wide registers assume it: `setCraftMeshes` (`src/render/casters.ts:14-23`), the reticle's stencil mark and the shadow stand-in (`scene.ts:420-424`). The pieces underneath are per-instance factories and can be reused: `createCraftSnapshot` (`src/render/craftSnapshot.ts:73-78`), `watchPose`, `createTransformView` (`src/render/transform.ts:187`), `createPilotView` (`src/render/city/pilotView.ts:301-370`). Instancing a model several times is already done for foes and the hangar's dressing.

One listener, one camera, and local feedback (the gun's kick, the pickup chime, HUD words) applied to whoever is watching, whatever the event was about (`main.ts:3270-3325, 3549`).

### 3.9 Where the red is

The hero is the `vermillion` model (`src/core/craft.ts:77-90, 142`), one mesh set posed through all three modes, so a recolour applies to Fighter, Guardian and Battloid alike. It is drawn with the loader's stock materials and no colour hook. Its red is baked, in three forms (`public/assets/vermillion/*/scene.gltf`):

| Red | Form | Size in `slice` |
|---|---|---|
| The painted trim | a tiling red texture, material `housing2.004_3` | 1,316 triangles |
| The UN Spacy kite | a red-and-white texture, `housing2.004_5`; a dark red `housing2.004_7` | 274 and 99 triangles |
| Flat panels | material colours `Red.001`, `Red.004` (`slice/scene.gltf:2955, 3208`) | 293 and 34 triangles |

In the low-power variants the flat colours are folded into **vertex colours** (`tools/assets/config.ts:56-63`), so the same red is a material colour on a desktop and a vertex colour on a phone.

**The pilot.** The default pilot is David's TRELLIS model: one primitive on one 1024 atlas (`assets/source/pilot-trellis/README.md`), with no slots. `Canon.md:679-688` describes the pilot as "an off-white flight suit with navy panels, a white helmet with an orange stripe": by that description the pilot has no red, only the orange stripe. The older pilot (`?pilot=old`) does have `accent` and `squadron` slots tinted by a uniform, written "so a player's colours can go on them when there is multiplayer" (`src/render/city/pilotGeometry.ts:5-10`, `pilotView.ts:132`), but it is not the default. I did not open the atlas; the recolour work must look before it recolours anything (open call 5).

**A hook exists.** `BodyFadePlugin` (`src/render/bodyFadePlugin.ts:1-30`) already injects shader code into the hero's own materials. A recolour is the same kind of plugin.

### 3.10 What supports multiplayer, what assumes one player

**Already there**
- One wire protocol of plain data, with a validated boundary.
- Input as per-tick records with latched press edges.
- An engine-free server module that builds its rules from data and already runs in a Worker.
- Runs and world changes as data, never page writes; the probes marked for a hosted server to refuse.
- AI that takes its target as an argument, with per-foe seeds and no global random or wall clock in the sim.
- A determinism test, and a generic fingerprint (`src/core/world/fingerprint.ts:1-18`) that can hash a run.
- Render pieces that are factories; model instancing in use; a shader hook on the hero.
- The Experimental registry, for shipping behind a switch.

**Assumes one player** (each has to change)
- `Run`, `stepRun`, `stepReads`, `RunStep`: one player, one input, anonymous events.
- The server: one run, one latch, clocked by its client; a client can replace the run.
- The client: blocks on the reply, shares the server's object, no prediction.
- The snapshot: the whole run, every tick.
- The world's breakables and protoculture pickups: owned by one client's render kits.
- Time: hit-stop, MIA slow motion and a hidden tab change the step rate from the page.
- The input record: carries derived values (`speedBonus`, the sight's limits and cone, the pilot's `warp`, `ride` and `taken`) the server would have to trust.
- Death, victory and cutscenes: freeze everything.
- The craft, the parked machine and the spare: one record.
- The scene: one craft, one camera, one listener; the radar centred on one pilot.
- The biome: one at a time, swapped for the whole run.
- The title: one click target, no choice.
- The wire check: shallow.
- `search` and `lowPower` in the rules' data: two clients with different links or devices would build different worlds.

## 4. Architecture

### 4.1 The shape

```
  browser A ──┐                         ┌── room "world 1" ── core: stepWorld
  browser B ──┼── WebSocket ── Node ────┼── room "world 2" ── core: stepWorld
  browser C ──┘      (one process)      └── room "world 3" ── core: stepWorld

  single player:  browser ── loopback or Worker ── the same room, one seat
```

One Node process holds a **directory** of rooms. A room is exactly the thing the local server is today, grown to several seats: it owns one world, steps it with core, and sends each seat its view. Decision 0019 asks for this and nothing more: "the only difference from multiplayer is where the server runs".

Three layers, each testable without the one above:

| Layer | Lives in | Knows about |
|---|---|---|
| **Sim**: `stepWorld(world, inputs, rules)` | `src/core` | Players, foes, the world. No sockets, no clocks but the sim's. |
| **Room**: seats, input queues, snapshots, chat, the join rules | `src/core/net` | Player ids, ticks, messages. Engine-free and socket-free: a room takes messages and returns messages, as `LocalServer.receive` does today. |
| **Host**: sockets, the directory, HTTP, timers | `src/server` (new, Node only) | `ws`, the wall clock, the process. Never imported by the page. |

**The world's seed is room state** (#1753). Everyone in a room builds the same city, so the city seed, and anything else the city's layout depends on, is the room's and handed out in every `welcome`; no client ever picks it. A hosted world's room is made with its seed (`createRoom({ seed })`) and never takes one from a client. Phase 1b's server (`src/server`, #1799) rolls its one room's seed once at start, in the range a page rolls its own, and keeps it for the process's life; `startMpServer({ seed })` pins it (the tests do). The two-tab tracer's room has no say of its own, so it keeps the first `hello`'s seed (the first window's `?cityseed=` pin or fresh roll) for its life, host gone or not, and every window that joins builds from the welcome's seed before it builds anything else. The supplies' seeds follow it (#619): every seat finds the same supplies. Single player is unchanged: a new city each visit.

Everything a test needs to prove about join, leave, full worlds, reconnect, lag and loss sits in the Room layer, in plain node, with no socket. The Host layer is thin and gets a handful of real-socket tests.

### 4.2 The world and its players (the split)

`Run` becomes a world holding its players by id, plain records as #813 asks:

```ts
interface World {
  clock: number;
  zones: { city: Zone; space: Zone };        // each: its foes, waves, pickups, damage
  players: Record<PlayerId, Player>;         // craft, mode, shield, death, gun, meters, foot, zone, ...
  machines: Record<MachineId, Machine>;      // every Veritech: owner or reservedFor, parked or flown
}
stepWorld(world, inputs: Record<PlayerId, RunInput>, rules): WorldStep
```

The U.N. Spacy hangar's lift (#1771) is per-player state: its door, deck, lights and ride live on the `Player`, not in a zone, and which hangar instance a player is in is a field there, set when their ride down starts. The static hangar (walls, floor, dressing) stays shared data. Every depot whose lot takes one has its hangar (#1771), so the record is the lift of the hangar the player is at (`SpacyLift.hangar`), which moves to the nearest only while it stands idle at the street, with every hangar's lamps as that player sees them (`lights`); the instance is `SpacyLift.inside`, set on the tick a ride down starts and cleared on the tick a ride up stops at the street (`spacyInstance`, core/spacy/lift). The passage on foot from the depot's room (#1773) has its door on the same record (`SpacyLift.passage`, core/spacy/passage): it opens only for that player's pilot, and crossing its threshold, or standing in the hall, sets `inside` as the ride does; on foot anywhere else clears it.

- **Single player is a world with one player.** There is no single-player `Run` beside it. That is the whole point of Decision 0019, and it is why the split is a refactor of `run.ts` and not a new file next to it.
- **Machines become records of their own.** A player flies one, parks one, loses one; a spare is a machine `reservedFor` a player until they board it. This is what makes "no entering another player's Veritech" a one-line rule (`canBoard` checks the owner) and "spares keep today's red until claimed" drawable.
- **Stable ids.** Players, machines and foes get ids that survive promotion and reordering. Events name their actor by id.
- **Events become one typed list**, each with `who` and `at`, as `BodyEvent` is today and as the #835 plan already intends. The page decides what is local feedback (my gun kicks my camera) by comparing `who` with its own id.
- **Per-player freezes.** MIA holds that player's view, not the world. Cutscenes that take control (the raid, the Destroid, the cassette) become per-player or lose their hold in a shared world (section 7.4).
- **Hidden state moves in.** The supply seed's position, the missile pool and anything else a snapshot must carry become fields. The breakables, glass and ruins move from render kits into core state stepped by `stepWorld`, and the protoculture pickups move with them, and the `through`, `fell` and `collect` acts go away. CLAUDE.md already forbids adding to those kits; this removes them.

The split is phase 4a, and it is the riskiest piece of the plan. Its safety net is a golden: before the first line moves, a test pins the hash of a fixed projection of long scripted single-player runs at fixed ticks (phase 4a, item 1), and every PR of the split keeps those hashes. The projection, not the run: a hash of the run's own JSON would change with every field the split renames.

### 4.3 The tick and the input queue

- **A hosted room owns its clock**: 60 Hz, from the host's timer through the same accumulator (`core/loop.ts`). A local room keeps today's rule (it steps when its one client sends a record), so single-player pause, replay and determinism are unchanged. The room has one method, `tick(inputs)`; who calls it is the driver's business. Tests call it by hand.
- **Each seat has a small input queue.** A client makes one `InputRecord` per client tick, numbered, and sends them **three to a message, 20 messages a second**. On a pipe that can lose a message (the simulated pipe's drop cases, an unreliable transport later) each message also repeats the records the room has not acknowledged. A WebSocket is ordered and reliable, so there a repeat is bytes for nothing: the unacknowledged records are sent again once, after a reconnect. Whether to repeat is the transport's flag (`lossy`), not the client's guess. Each server tick the room takes one record per seat. An empty queue repeats the last record's levels with no presses.
- **The room never steps a seat twice in a tick.** A queue longer than six is shortened by skipping its oldest record: the skipped record's presses go into the latch, its levels are discarded. Anything beyond twenty is dropped the same way. A client that sends faster gains nothing; a client that keeps its queue long gains nothing.
- **A hosted room's rate never varies.** One player's hit-stop, MIA slow motion or hidden tab changes nothing for the room (call 8, decided #1553 B: hit-stop and MIA slow motion are screen-only everywhere).
- **Press edges cannot be lost or doubled**: the per-seat latch from `input.ts` is kept as it is.
- **Pause** in a shared world pauses nobody else. Opening the menu sends `suspend` (the stick lets go); the craft stays in the world. **The page steps on behind its menu** (#3029), a hands-off record a tick (no stick, no presses, whatever the devices say), so the room steps the same and the two never part: a Fighter flies on level at its cruising speed, a car rolls to a stop, a pilot on foot stands. It is not a stall (#3011), so the craft does not wait. Closing the menu gives the stick back with nothing to correct. Single player pauses as today.

### 4.4 Messages (protocol 2)

Additions to `messages.ts`; everything stays plain data and every message is checked at the door.

| Client to server | |
|---|---|
| `hello { v, name, colour?, token? }` | First message. `token` asks for a held seat back. |
| `join { world }` | Take a seat in a world from the list. |
| `input { records }` | Up to six numbered `InputRecord`s (section 4.3), each carrying only what the hands did. |
| `say { text }` or `say { phrase }` | Chat. A quick phrase is an id. |
| `typing { on }` | The typing marker. |
| `ping { t }` | Latency. |

| Server to client | |
|---|---|
| `welcome { you, token, world, rules, roster, tick }` | The seat, the world's `RulesData` (the seed), who is here. |
| `refused { why }` | `full`, `version`, `closed`, `busy`. |
| `snap { tick, ack, you, players, machines, foes, events }` | Section 4.5. |
| `roster { joined / left }`, `chat`, `typing`, `pong`, `bye { why }` | A name is fixed for the life of a seat. |

- **The record carries only what the player's hands did.** `speedBonus` leaves the wire type: it is derived, and the step computes it. The aim crosses as a point only; the room builds the sight's `limits`, `reach` and `cone` from its rules and the seat's lens. On foot, `warp`, `ride` and `taken` leave the wire type too: the lift's ride moves into the step (phase 4a, item 8) before any room steps a pilot. **When each part lands:** the wire type, its key-list test and the clamps in phase 1a; `warp`, `ride` and `taken` off the local record in 4a; the server-built sight and the ignored `speedBonus` enforced in 4b, where a room first steps a seat. Until 4b nothing steps a stranger's record, so nothing is exposed in between. Every axis is clamped at the door, in the room and in the local server alike, so single player and a hosted world clamp the same way: `pitch`, `yaw`, `roll`, `ground.turn`, `ground.strafe`, `look`, `forward` and `right` to [-1, 1], the throttle to [0, 1], and the pilot's `turn` and `tilt` to half a turn a step. Those two are not stick axes: the look adds up mouse and thumb travel with no ceiling (`src/core/input/foot.ts:61-73`, added straight to the yaw at `src/core/onfoot/pilot.ts:283`), so their bound is only a guard against nonsense, set where no real device reaches it, and a recorded fast mouse flick must pass the door unchanged. The wire type is its own interface, not `InputIntent` with fields hidden, so a field added to the intent later does not reach the wire by accident; a test compares the two key lists and fails on a new one until someone decides.
- **The clamps on the local server too** (#1942 audit, NET-8 / PRS-13). At `bf3e44d` only the room clamps (`clampWire`); the local server that single player runs through passes a record unclamped, and a record's `speedBonus` still passes when no wake is live (`run.ts:4905-4911`). The clamps above apply on the local server as well; #1977, filed with the audit, builds that.
- **A hosted room refuses** `world`, `start`, `clear` and every act but `suspend`: the server builds its own rules and runs, and (after the split) the world's breakables are its own. A local room keeps accepting what it accepts today until the split removes the need.
- **The rules' data comes from the server.** A world's `search` is empty and its `lowPower` is fixed, so every seat builds the same city whatever its link or device. A switch tagged `sim` is the server's; a switch tagged `view` stays the player's. (CLAUDE.md already requires the tag; this is what it was for.) The low-power question, whether a phone can afford the full pavement's boxes in its prediction, is measured in phase 4.
- **Versions.** `NET_VERSION` is bumped for protocol 2. A stale tab meeting a newer server gets `refused: version` and a "Reload to update" line. The page and the server deploy separately, so this will happen.
- **The wire check gets deep**: every number finite and in range, every string bounded, unknown kinds dropped, a size cap per message, a rate cap per socket. A bad message is dropped and counted; a socket that keeps sending them is closed.

### 4.5 Snapshots and deltas

- **Rate.** The room steps at 60 Hz and sends at 20 Hz (every third tick). Events ride on the next snapshot, never dropped.
- **Content.** Per player: pose, velocity, mode and its progress, gear, boost, shield, a few flags, and on foot the pilot's pose and stance (crouched or in the air, #2348: the walk and run are worked out from the drawn motion on each page, never sent). Per machine: pose, form, owner. Per foe: pose, health, the state its animation needs. Your own record is fuller (meters, gun, lock), because the client predicts it.
- **Two views, not one.** A client does not get a `World`. It gets a `View`: the drawable state above. The page's render reads a view; in single player the view is made from the local room the same way. This replaces "the page holds the server's own object", which cannot survive a socket.
- **Deltas are against the last snapshot the client acknowledged**, as Quake 3's are. The client's input messages carry the tick of the last snapshot it applied; the room keeps a short history per seat and sends a keyframe when the acknowledged one has aged out, and on join and reconnect. This does not lean on the pipe being reliable, so the lossy cases in the tests are honest and an unreliable pipe later needs no redesign.
- **Your own record is sent whole and unquantised**, always. Prediction compares it exactly; quantising applies to everyone else.
- **Encoding.** JSON first, measured in phase 1 and again in phase 4. Binary, quantised (positions to a centimetre, rotations to smallest-three) when the numbers say so: the plan's own rule ("not before"). Measured by the reviewer and again by me: one player's whole step is about 17 KB of JSON today, most of it the missile pool (11.4 KB) and the supplies (2.1 KB), and 35 KB for as long as the run holds its arrival record (16.3 KB of rails). So a view must be a projection written for the wire, never the run serialised, and the pool has to become a value with only live missiles in it. My earlier 2 to 3 KB for a keyframe was a guess and is withdrawn until phase 1 measures a real view. Up: a record is a few hundred bytes as JSON, so 60 a second is 15 to 25 KB/s; batching, sending the aim as a point and quantising the axes are what bring it down. Budgets, each a failing test with a threshold from the phase that introduces it (section 11): **10 KB/s down and 3 KB/s up per client at 8 players** by phase 8, about 300 MB an hour for a full world. The phase 1 thresholds are looser and are set from its first measurement.
- **The static world never crosses.** Both sides build the city from the seed. A joiner gets the world's damage so far as a list (broken ids, fallen buildings) in the keyframe.

### 4.6 Interest for eight

Eight players and a handful of foes in a hold 2.4 km long do not need a grid. Three cheap rules do the work:

1. **By zone.** A player in space gets no city entities, and the other way round. Everyone gets the roster (name, colour, zone, alive, ping).
2. **By distance, for decoration only.** Footfalls, tracers and small sparks further than 800 m are not sent. State is never culled by distance: at eight players it costs less than getting it wrong.
3. **By rate.** A player further than 600 m is sent at 10 Hz.

4. **By instance** (#1771). A player down in their own U.N. Spacy hangar (the shaft from the moment their deck leaves the street, the hall, #1773's hallway) is sent to nobody but the roster and a radar ring pinned at their lift, and is sent no other player. Until phase 4a this is a view rule on each page, from position through the place lookup (`core/net/mp/hangarView`).

If the cap ever rises past 8, this section is the one to redo.

### 4.7 Prediction and reconciliation

- **Your own player is predicted.** The client steps its own player on its own input with the same core function the room uses (`stepPlayer`, the per-player part of `stepWorld`, against the static world and the latest view of everything else). It keeps the unacknowledged records and the state it predicted for each.
- **Reconciled on every snapshot.** `snap.ack` names the last record the room used; `snap.you` is the truth at that tick. If the prediction for that tick differs by more than an epsilon, the client takes the server's state and replays the unacknowledged records on top. The correction is drawn eased over 100 ms, never as a jump, unless it is more than 5 m.
- **Everyone else is interpolated**, drawn 100 ms in the past between two snapshots, with at most 150 ms of extrapolation when a snapshot is late and a held pose after that. The buffer grows when the pipe is jittery.
- **Hits are the server's.** Your gun's tracers and kick are predicted; whether a round landed is not. At 100 ms this is fine against pods that walk; nothing here does lag compensation, and I do not think eight co-op players need it. If hits feel late in play, that outranks this paragraph (constitution §6).
- **Why reconcile at all when the sim is deterministic.** Two reasons. Other players and foes are not in your prediction, so a bump against one differs. And floating point is not the same everywhere: `Math.sin` in Safari and in Node are allowed to differ in the last bit, which a chaotic flight model will amplify. The client and server will drift, and the design must not care.
- **In single player** the same client code runs against the local room. Over the loopback the reply is immediate, the prediction always agrees, and reconciliation is a no-op. One client, three pipes.
- **Replay has a cost, and it is most of the step.** At a 300 ms round trip a correction replays about 18 steps. I had hoped `stepPlayer` would be far cheaper than the whole `stepRun`. The measurement says otherwise: of 0.87 ms a step, 0.78 is what Guardian's kit adds for the one player, which is exactly the part a prediction replays. Eighteen of those is 14 ms on a desktop core and several times that on a phone: a dropped frame or three for every correction. So the first PR that predicts anything profiles that 0.78 ms and brings it down, or the replay is spread over frames, or phones correct by easing without a replay. Which one is that PR's to find; the replay's cost has a budget from that PR on (section 11, rule 6), and the missile pool becomes a value in it: a pool the past shares cannot be rolled back.
- **Desync is detected, not hoped away.** In tests, on one engine and a perfect pipe, the room sends an exact hash of your player's record every second, the client compares its own at that tick, and the count of mismatches must be zero. In play there is no hash. Safari against Node would mismatch an exact one nearly every time, and the review's fix, a hash of values rounded to centimetres and milliradians, does not tolerate anything: two values a micron apart on either side of a rounding edge (0.49999 cm and 0.50001 cm) round apart and hash apart. A tolerance needs numbers, and the client already has them: `snap.you` is whole and unquantised, and reconciliation measures the error against it on every snapshot. The in-play desync count is the number of snapshots whose error passed the tolerance (a centimetre, a milliradian), with the largest error beside it, on the debug HUD and in the crash log.

### 4.8 The host process

- `src/server/`: a Node entry that makes the directory, an HTTP listener and a `ws` server. It imports `src/core/net` and nothing from `src/render`, `src/ui` or Babylon; a test walks its imports (`src/server/guard.test.ts`).
- One new dependency, `ws`, used only by the server bundle. The page uses the browser's `WebSocket`.
- **HTTP**: `GET /worlds` returns the list and the total playing (for the title's count and the list), `GET /health` for the host. CORS allows the game's own origins only.
- **Sockets**: an `Origin` check on upgrade, a per-address connection cap of 8 (a world's worth: four friends behind one home router, or a phone carrier's shared address, must all get in), a payload cap (4 KB), a per-socket message rate cap, a heartbeat that drops dead sockets after 10 s.
- **Whose address.** Behind a host's proxy every socket arrives from the proxy, so a cap counted on the socket's own address would seat eight players on the whole server and refuse the ninth. The cap counts the address in the host's forwarded header, named per host in one constant (`FORWARDED_HEADER`, `src/server/address.ts`: on Cloud Run the last hop of `X-Forwarded-For`). With no such header (local development) there is no per-address cap at all: the room cap and the rate caps still hold.
- **Allowed origins** are a named list: the game's domain, the Vercel deployment, and `localhost` on 5173, 4173 and 4180. An unknown origin is refused by `GET /worlds` and by the socket.
- **The page finds the server** from one constant in `src/core/net/host.ts` (a public URL, not a secret). `npm run mp:server` runs it locally on a pinned port for development and for phase 1.
- **CPU is the limit, not memory.** One seat's step is 0.9 to 1.5 ms on a desktop core, so 50 to 90 ms of CPU a second at 60 Hz. The step length is fixed (`const clock = run.clock + STEP_MS`, `run.ts:4612`; `STEP_MS = 1000 / 60`, `loop.ts:15`), so a room cannot tick slower to save CPU without becoming a different sim. My first revision hoped a shared world would cost less per seat than a run each, with one set of foes and one city. The measurement says no: turning the foes or the waves off moves the step by under 0.1 ms, and turning the player's Guardian kit off takes it from 0.87 to 0.09. The cost is the player's, so it multiplies by seats: about **0.8 ms a player a step, some 400 ms of CPU a second for a full world** on this Xeon, before any optimising. A benchmark of a run per seat would only repeat that sum, so phase 1b does not run one; the number that matters is `stepWorld` for 1 and 8 scripted players, and it exists in phase 4a. **Measured (#2429, `npm run budget:world`, bundled, on a cloud Xeon): 2.39 ms a tick for one player, 13.8 ms for eight (some 828 ms of CPU a second), and 56 MB of heap a world.** That is about twice the estimate above: a full world wants most of one core of that machine to itself. Two thirds of it is Guardian's and Battloid's collision with the city (`core/collision/reach` `reachOf`, `core/guardian/headroom`), so that is where to look before the host is chosen.
- **Memory.** Each room holds a city's sim data. How many relay rooms fit in 256 or 512 MB is measured in phase 1b, and how many stepped worlds in phase 4a; the directory has a room cap and reports `busy` beyond it.
- **A deploy or a crash ends every world.** Clients get `bye`, see "The server restarted", and go back to the list. No save, no migration.

## 5. The world list, and worlds players ask for

**Changed 2027-01-01 (#4494, David).** The fresh-world rule, which always kept one empty world open, is gone. A new world is an offer on the list, and runs only once a player asks for it.

Pure functions in core, `core/net/mp/worlds.ts`, unit-tested without a server; the server is `src/server/host.ts`:

- **Asking for one.** `hello.create` names the biome; whoever asked is its host, and the world begins in its lobby (6.4). City only: Earth is listed as coming soon until its co-op is built (#3434).
- **Closing.** A world nobody is in, its lobby or its game, closes after 60 s. Nothing is kept open for nobody.
- **The cap.** At most 3 worlds, lobbies and games together, and no new one while 8 or more play in those there are. Past either: "All servers are busy. Join one, or try again soon." Measured 2027-01-01 on a 4-core cloud machine, in the third wave, of the 16.7 ms a tick has: 1 player 1.9 ms, 2 players 2.6, 3 players 5.7, 4 players 6.2, 8 players 13.7. A lobby steps nothing, and its city holds about 58 MB of the relay's 512. Two full worlds still do not fit: three that open small and all fill up would fall behind. A second server costs money, so it is David's call.
- **Opening one holds the others up** for the 2 to 3 s its city takes to build, as the first join of a world always has. Starting again after a game does not: it is the same city.
- **An old page** is still listed something to join, and told "A new version is out" when it does.
- **Order**: lowest wave first, then most players, then oldest. Full worlds sort where their wave puts them and are locked.
- **A row**: wave (or "In lobby", #4494), biome, players out of 8, ping. **Through phase 6 every world is a city world** and every row reads City: space has no waves and no foe of its own until phase 7, so a space row's wave would mean nothing. From phase 7 the biome shown is where most of a world's players are (a tie reads City), which is also where a joiner arrives. That is my reading of "wave, biome" for a world that holds both zones; David can overrule it (section 12, assumption 3).
- **Empty** means no seated player and no held seat (section 6.3). A world whose players all dropped at once stays open until their holds run out.
- **Ping** is measured by the client: three `ping` round trips on the list's socket, the median shown. One process, so every row shows the same number until there are regions; the row still carries it so the layout does not change later.
- **Races.** The list is a few seconds old. Joining a world that filled meanwhile gets `refused: full`; the client marks the row locked and stays on the list.
- **The count over the title's row** ("MULTIPLAYER · 9 playing", section 6.1) is the sum of seated players across worlds, from `GET /worlds`.

## 6. Join flow and screens

Text mock-ups. The look is Decision 0011's (the Cel cockpit tokens in `src/ui/theme.css`, spaced capitals, 44 px targets); these show layout and words only. Each screen is a `<dialog>` like the pause menu, keyboard and pad reachable, checked by `npm run a11y`.

### 6.1 The title (call 1, decided: #1546)

David's answer (#1546, 2026-12-15): "It should be single player as it is today and a row of multiplayer buttons below. Each button shows # of players, biome, ping, wave etc". The card's options A, B and C (two equal buttons; a launch line with one smaller Multiplayer button; no change) are all overtaken by it: there is no Multiplayer button. Each world is its own button.

Today, loaded:

```
            SDF-1 · PROMETHEUS FLIGHT DECK
                    R O B O T E C H
                    Veritech launch
              ━━━━━━━━━━━━━━━━━━━━━━━━━━
              Click or press Space to launch
```

Decided, with the row (phase 2's `mpjoin` switch on, then standard when the phase lands):

```
            SDF-1 · PROMETHEUS FLIGHT DECK
                    R O B O T E C H
                    Veritech launch
              ━━━━━━━━━━━━━━━━━━━━━━━━━━
              Click or press Space to launch          ← single player, exactly as today

        MULTIPLAYER · 9 playing
        [ City · wave 3 · 4/8 · 42 ms ]  [ City · wave 7 · 5/8 · 60 ms ]  [ City · wave 12 · 8/8 · full 🔒 ]
```

- **Single player is unchanged.** Click or Space launches, as today, with no delay from the list. Enter and a pad button launch as they do today. A click on a world button is a click on that button, not a launch.
- **Each world is its own button**: biome, wave, players `n/8`, ping, in that order. Lowest wave first (section 5, already decided). A full world shows `8/8 · full` with the lock (the word since #3023), and cannot be pressed, except by a page whose own seat it is keeping (6.3): that one reads `8/8 · your seat is held` and opens (#4429).
- **Choosing a world that is still in its lobby, or a new server, goes straight to the lobby** (6.4, #4494). Until the new title (#4495) the row ends with a "New server · City" button.
- **Choosing a world whose game is on** opens the name and colour window (6.2) for that world, pre-filled from `robotech.name`; its Join joins that world.
- **The heading** "MULTIPLAYER · N playing" sits over the row: N is the sum of seated players across worlds (section 5). There is no separate Multiplayer button (assumption 16).
- **The list is fetched once the page is loaded and idle**, with a 2 s limit, and never delays anything; after the first answer it refreshes every 3 s while the title shows. This is new: a single-player visit now contacts the game server (and, on a host that sleeps, wakes it). No name, no id, nothing stored. His answer decides this: a row that shows players, wave and ping on the first screen has to ask before anything is pressed. It is assumption 13.
- **The row's quiet states.** It never grows into a wall of text, and single player is never delayed by any of them:

```
  MULTIPLAYER · 9 playing  [ … ]  [ … ]   the server answered
  MULTIPLAYER · No worlds yet             it answered with none
  MULTIPLAYER · waking up…                no answer yet (a host that sleeps)
  Multiplayer offline                     no answer in time; it tries again on the next refresh
```

- **On a phone** the buttons wrap under the launch line, with at most four visible and the rest scrolled inside the row (assumption 18). Each button is a 44 px target.
- **Keyboard and pad.** Space still launches single player. Tab reaches each world button in list order; Enter on a focused button chooses that world. The row is a list of `<button>`s, checked by `npm run a11y`.
- **Until phase 2 lands**, the row exists only with the `mpjoin` switch on. The first screen does not change for anyone who has not turned it on.

### 6.2 The join window

One window, opened by choosing a world on the title (6.1): the name and colour for that world. The worlds themselves are the title's row, not a list in here.

```
┌─ MULTIPLAYER · City · wave 3 · 4/8 ─────────────────────────┐
│                                                             │
│  NAME    [ Rick____________ ]   4/16                        │
│                                                             │
│  COLOUR  (■ RED)  (■ BLUE)  (■ GREEN)  (■ YELLOW)  (■ PURPLE)│
│           taken    ◉ yours                         taken    │
│                                                             │
│  [ BACK ]                                        [ JOIN ]   │
└─────────────────────────────────────────────────────────────┘
```

- **Name**: pre-filled from `localStorage` key `robotech.name`, saved on Join. Empty is "Pilot". Storage that throws (private mode) is ignored: the field starts empty and the game still joins.
- **Colour**: the five swatches are the chosen world's, because colours are taken per world, and refresh with the title's list while the window is open. A taken swatch is disabled and says so in words, not by colour alone. With no pick, the server gives the first free of the five. **A join is never refused over a colour**: the list is a few seconds old, so if the pick has gone the server gives the lowest free one and the window says "Blue was taken: you're Green". In a world where all five are taken the row reads "A colour will be chosen for you".
- **Join** is ready at once: the name is pre-filled and a colour is optional, so a friend can choose a world and press Join.
- **Back** closes the window and returns focus to the world button that opened it.
- **Failures stay in the window**:

```
  That world just filled.  [ BACK ]          (Back returns to the title with the row locked)
  The server is waking up… (about a minute)
  Can't reach the server.  [ RETRY ]   [ PLAY SINGLE PLAYER ]
  A new version is out.    [ RELOAD ]
```

- **A link can carry a world** (`?world=<id>`): the title opens this window for it once the list has answered, or its lobby if its game has not started (#4494). No invites beyond that.

### 6.3 Joining and leaving

- **Join** loads what the zone needs under the existing load bar (the city is already a streamed load in single player), then the arrival (section 7.1).
- **The pause menu** gains one row in a shared world: "Leave world", back to the title.
- **Dropped connection**: the craft holds its last input for 2 s (in a shared world it waits where it is, still to be hit, #3011), then the seat is **held for 30 s**, or **120 s when the page went hidden first** (iOS drops a socket as soon as someone switches to a message). A held craft leaves every target list, cannot be hit, and is drawn faded: nobody comes back MIA. The client retries with its token (kept in `sessionStorage`) and gets its seat, name and colour back. When the hold runs out the seat is freed. The player sees "Reconnecting…", then the list.
- **A stall** (#3049; David, #3040 B): a player in a shared world from whom nothing has come for about a second is drawn faded, as a held one is, in whatever they are in, and is back to normal with their page's next record. Only the look changes: they wait where they are, still to be hit (#3011). The room says so in its roster (`stalled`). A page with its menu open steps on (#3029), so it has not stalled; a hidden one has. One who stalled before their connection dropped stays faded through the 2 s.
- **A hidden tab** sends `suspend` (the stick lets go) and the craft stays in the world. The browser stops its page, so in a shared world it waits where it is (#3011), where one with its menu open flies on (4.3, #3029). If the socket then drops, the hold above applies.
- **Leaving and coming back** to the same world inside the same wave gives the same seat state: a player who was MIA is still MIA (section 8.2). The token decides, not the name.
- **Idle**: no input for 3 minutes frees the seat, with a warning line at 2:30. An open menu does not stop that clock: its hands-off records are no input (#3029). The throttle is a lever that stays where it was left, so it is input only while it moves (#3216). In a shared world the page says the warning, in the menu while that is open and over the game while it is not, and a page whose seat was freed stands still and asks for a new seat once when the menu closes or somebody takes the controls. If the world has filled meanwhile (`refused: full`), the page stays still, stops asking until a fresh touch or menu close, and says the world is full so the player can leave it or try again once a place opens (#3802).
- **A driven car is parked on leave** (#1942 audit, OWN-11; phase 2): a player who leaves or is freed while driving leaves the car parked where it stopped, with no driver. *Done in the relay with #2489 (`core/net/mp/cars`): a driven car rides its driver's pose, the room keeps every moved car nobody drives, and the first in a car has it. Since #2490 a car seats two, each seat first in: the passenger is carried by the driver's page, gets out alone, and has the car if left alone in it.*

### 6.4 The lobby (#4494)

David, 2027-01-01: "in this screen, the level loads in the background while the player waits. It has a list of players who are connected, and the existing controls to type. If there is more than 1 player, the person who started the server can elect to start." His answers are on the ticket; the numbers marked † are Tower's or the builder's guesses.

The rules are `core/net/mp/lobby.ts`, stepped on the room's tick: **the room decides, a page only asks**. No clock, wave or enemy runs in a lobby, and nobody is in the world until the game begins.

- **The page** (`ui/mp/lobby.ts`): where it is; everybody's name, colour, host mark and whether their level has loaded; your name and colour; the chat of 7.3 with six phrases of its own; Start and Leave. Full screen over the level, which starts loading as the page opens.
- **Start** is the host's with two or more there. Alone it is offered after 60 s as "Start alone", and the world stays on the list. If the host leaves, it passes to whoever has waited longest. If they do nothing for 2 minutes with others waiting, it is everybody's, until they stir. Any press, chat or change of name or colour is doing something.†
- **Somebody still loading at Start** is waited for, up to 20 s†, then arrives as a late joiner does.
- **Name and colour** change for everybody at once. A taken colour cannot be picked. Both are settled once the game begins.
- **A dropped connection** keeps its place, name and colour as a seat is held in a game (6.3), and the page goes straight back to it.
- **Idle**: the 3 minutes of 6.3 do not apply. Nobody at the page for 10 minutes†, warned half a minute before, and the place is given up, so a forgotten tab does not use up one of the few worlds.
- **Every way in**: a keyboard, a gamepad or a finger alone does all of it. Arrows or the stick move one marker, Enter or A presses; on the name a pad's A takes hold of it and up and down turn its letters. Esc and B go to Leave and press nothing.

On the wire (version 31): `hello.create`, `me`, `loaded`, `here` and `start` up; `lobby` down, and in the `welcome`, null once the game begins.

## 7. In the world

### 7.1 Colours

- **The five**, in join order: red, blue, green, yellow, purple. A joiner may pick a free one of the five; otherwise, or if the pick was taken in the meantime, the lowest free one. Two joins asking for the same colour in one tick are both seated, with different colours. A colour is freed when its seat is.
- **After five**: at most three more are ever needed (seats 6, 7, 8). The server draws 24 candidate hues from the world's seed and the join count, at a fixed lightness and chroma in OKLCH, and takes the one whose smallest distance (ΔE in OKLab) to every colour in play is largest. Random, repeatable in a test, and distinct by construction. A candidate within ΔE 20 of the foe red-pink `#ff5a6e` is thrown out.
- **Red is today's red.** The red player's recolour is the identity: a single-player frame does not change by a pixel. A visual baseline holds that.
- **The recolour is a material plugin**, as `BodyFadePlugin` is: on the hero's red materials it replaces the hue and keeps the lightness and the texture's grain, so the panel wear survives. The same maths runs on the flat red materials and, in the low-power variants, on red vertex colours. The colour maths is one pure function in core with unit tests; the shader mirrors it.
- **Which materials** is a named list (`housing2.004_3`, `housing2.004_7`, `Red.001`, `Red.004`), not a hue test over the whole craft, so skin, the seated pilot and the yellow accents never shift.
- **The kite.** `housing2.004_5` is the UN Spacy kite insignia, red and white. I had recommended it stay red on every craft. **Decided (#1551 A): everything red takes the player's colour, the kite included**, so `housing2.004_5`'s red joins the named list.
- **In every mode**: one mesh set, so Fighter, Guardian and Battloid follow for free. Parked machines keep their owner's colour. A spare is today's red until its pilot boards it.
- **The pilot.** By `Canon.md:679-688` the default pilot has an orange helmet stripe and no red. **Decided (#1550 A): the helmet stripe takes the player's colour**, orange staying single player's; built in #1578.
- **Not canon liveries.** The five colours are player marks. They are not named after, or painted as, any pilot from the show (`Canon.md:679-688`: "never dress them as a named character").

### 7.2 Arrivals and moving between zones

- **City.** The joiner's craft starts on the arrival's rails outside the wall doors. The alarm sounds for everyone in the city (the event that `alarmDue` derives today becomes a core event with a position). The doors open (1600 ms), the Veritech flies in, the stick comes back over 900 ms, the doors shut behind it (2200 ms). **No explosion, no debris**: none exists on this route today, and the space-side `breachTorn` branch is never reached. The joiner does not get the black cover; the others see the doors open from wherever they are, which is the landmark David kept in #594.
- **Door state moves into core.** `doorsWanted` takes every arriving craft and every foe; how far open the doors are becomes a sim value stepped on the tick, because two clients must agree and a foe waits on it (`waves.ts:514-515`). The view only draws it.
- **Several at once.** Arrivals queue 2 s apart on the same rails; the doors stay open across the queue.
- **Shielded on the way in.** A craft on the rails cannot be hit and is not a target until the handover ends, so nobody dies before they have the stick.
- **Space.** The joiner appears at a seeded random point in a shell 1.5 to 3 km off the hull, clear of the hull's boxes and 300 m from anyone, nose toward the ship, at cruise speed. No ceremony, as David asked.
- **Space to city**: fly into the hull breach, as in single player. The autopilot takes the craft in; the hull doors open for it and close behind it; it arrives through the city's wall doors as above. In a shared world the breach is already there: nothing is torn, nothing explodes.
- **City to space: none. Decided (#1555 C): one way only, as today, space to city.** No wall-door exit and no "Go to space" row in the pause menu. A player in the city stays in the city; "move between them freely" is narrowed by David's own verdict.
- **The space mission** (the chase that leads a new player to the breach) is single player's. A shared world's space zone has no intruder to follow. What space players fight is section 8.4.
- **Loading.** A player crossing zones loads the other zone's assets under the doors' closing, as single player does today under black. Space keeps no bounds today; a shared space needs the outer leash the code already calls "a later slice", or players can fly out of the others' sight for ever.

### 7.3 Names, chat, the filter

**Name tags**
- Above each other player's pilot or machine: the name, in the HUD's type, ink-outlined, on the HUD layer (the `#alert-mark` pattern, `src/ui/hud/alertMark.ts`), not in the 3D scene.
- A fixed size on screen out to 150 m, then fading to a small pip by 600 m. Shown through walls: finding a friend matters more than realism. Hidden for a player in the other zone.
- Your own name is not drawn.
- **Colour** (decided on #1552, David 2026-12-15): name tags are white, with the player's colour as a dot beside the name (#1592). Red stays the enemy's (#1138).
- David asked for names above characters; that outranks the general "no text callouts over the scene" (#187), which was about cues.

**Chat**
- **Enter** (desktop) or a chat button (touch) opens a one-line field at the bottom. While it is open, game keys go to the field and the stick lets go; Escape closes it. Enter also launches on the title (`bindings.ts:73`), which is before any world, so they do not collide.
- **The typing marker**: three dots above the head, from the first keystroke until send, cancel or 10 s of nothing.
- **The bubble**: the message above the head for 4 s plus 50 ms a character, at most one bubble a head (a new one replaces the old). The last eight lines also sit in a small log at a screen edge, since a bubble behind a building is unread.
- **Quick phrases**: a row of six on touch, the number keys while the field is open on desktop. Proposed: "Follow me", "Need help", "On my way", "Watch out", "Nice shot", "Thanks". Sent as ids, so they need no filter.
- **Chat is not sim state.** It rides the room's messages beside the snapshots and never touches `stepWorld`.

**The filter and limits**, all enforced by the server and all pure functions in core:
- **Names**: Unicode-normalised (NFKC), control, zero-width and direction-override characters removed, whitespace collapsed, cut to 16 characters. Empty becomes "Pilot". A duplicate in the world gets a number: "Rick", "Rick 2", "Rick 3"; the number is freed with the seat. Duplicates are compared on a look-alike skeleton (a small table folding Latin, Cyrillic and Greek twins, so "Rіck" with a Cyrillic і is "Rick 2"), and letters outside those scripts, digits, spaces and a few marks are removed. A name is fixed for the life of its seat.
- **Chat**: the same cleaning, cut to 80 characters. A token bucket of one message a second with a burst of two; over it, the message is dropped and the sender sees "Slow down". `typing` is sent on its edges only (started, stopped) and has its own cap of two a second.
- **The word list**: small, in one data file. It matches whole words after folding case and common look-alikes (0 for o, 1 for i, and so on), and stars them out. Whole words only, so "Scunthorpe" passes. A name that is nothing but a listed word becomes "Pilot". It will not stop a determined person, and is not meant to; the audience is friends with a link.
- **Rendering**: names and chat are only ever set as text (`textContent`), never as HTML.
- **Mute**: each player can mute another from the roster in the pause menu. Local only.

### 7.4 Co-op rules

- **No friendly fire, with one exception: the beacon's Destroid barrage** (David, 2026-12-15, #1618). It hurts any player in its zone, after a fair warning: from the plant to its first round, a siren round the zone, a red ring on the ground, and a HUD alert for anyone inside a building there (`core/beacon/barrage`; never under `warnMs`, 5 s). Its rounds kill any player on foot in their reach and **also damage a teammate's Veritech caught in the zone, as they do a foe's machine** (David, #1976 A, 2026-12-22), and a building it brings down harms everyone under it (`core/worldStep` `fellHarms`), as a foe's does; the planter is safe on their own roof, which no round lands near. Everything below is about players' own fire.
- **No friendly fire.** A player's rounds and missiles are tested against foes and the world only: "shots pass through teammates". The dumbfire's backblast keeps hurting its own firer and nobody else. Blast damage from a player's weapons skips every player but the firer.
- **The world does not carry friendly fire either.** A building one player brings down harms no other player (the barrage's is the world's, above): today `buildingDownAt` kills whoever is on foot under it (`src/core/worldStep.ts:177-188`), and in a shared world a building a player's fire brings down checks only that player. One a foe brings down is the world's hazard and checks everyone under it, as today. A car a player is driving is theirs, as a Veritech is: other players' rounds and blasts pass through it (`movedStruck` spares only the one `driving` id today, `run.ts:1516-1549`). One driver a car, first in wins; an empty car anyone may shoot or take. Trams and lifts carry anyone at once and belong to nobody, except the U.N. Spacy hangar's lift (#1771): each player has their own copy of every hangar (its door, deck, lights, hall and what is parked there), the lift answers only its owner, and nothing shared (foes, empty cars, debris, crates) rides it or falls into its shaft: to the world its door is solid street. The hangar is sealed both ways: a building falling over the hall or the shaft kills nobody below.
- **Time is nobody's to stop.** Hit-stop and MIA slow motion never change a shared world's step rate. **Decided (#1553 B): they are screen-only everywhere**, single player included; the single-player change is #1604.
- **Players bump softly outside U.N. Spacy grounds, and pass through each other on them** (David, 2026-12-16, #1788: "Yes they should but no damage to prevent griefing - just to make the world feel a bit more real. To prevent door blocking it should be a soft collision so you can squeeze by"; and #1771: no collisions between players on U.N. Spacy grounds or in the instanced hangars). In a machine or on foot, each body its own radius. Soft is resistance, never a shove: moving into another player slows you to no less than half speed, by how much of your own motion closes on them and how deep you overlap, and you keep going until you are past. Nobody is ever moved by anyone else, so nobody can be pushed off a roof or out of cover, and nobody can block a door, a stair, a lift or a street (several overlaps take the strongest slow, never the product). Walking alongside or ahead of a chaser slows nothing. Fighters in flight pass through each other with a harmless shield flash. A car another player drives harms no player's machine (#1510 stands for your own machine and foes'). No damage, ever. U.N. Spacy grounds are every depot's lot and the hangar's hall below, with the bump fading in over 2 m past the lot line. Decided in core on the tick from both players' records (`core/net/mp/bump`); `?bump=off` (sim) passes everyone through. (Assumption 4.)
- **Each Veritech is its pilot's alone.** `canBoard` checks the owner; another player's machine gives no prompt. A spare rises reserved for the pilot who lost theirs and can be boarded by nobody else. Each player keeps their own spare count.
- **A parked machine is a target**, as today. Foes that destroy it bring that pilot's spare up.
- **Pickups** go to whoever takes them. Supplies and protoculture are not duplicated per player; the endless mode's wave budget brings more (section 8.3).
- **The world's single objects** (the cassette, the beacon, the repair kit) have one holder at a time. A held item drops where its holder goes MIA or leaves.
- **A repair kit mends anyone's Veritech**, not only its holder's own (David, #1976 A, 2026-12-22). Holding the kit is the only condition. Ownership (`canBoard`) is about who may fly a machine, not who may fix it.
- **After the wave 3 boss nobody chooses in a shared world: the waves go on** (David, #1976 A, #1548). No Victory screen, no "Go for high score" or "Continue" prompt, no client's `endless` or `quit` act can end or fork a shared world. Single player keeps its choice (#1554).
- **Cutscenes do not take anyone's stick in a shared world.** The raid's wall blast happens live; the Destroid's strike happens live for everyone, warned first and hurting anyone caught in it (#1618, above), but may still frame itself for the player who called it, only if they are safe. The cassette's watching beat is skipped. **No wave cut scenes in multiplayer** (David, 2026-12-15, #1599). (Single player keeps all of them as they are.)
- **Restart pass never appears in multiplayer** (David, 2026-12-15, #1597).
- **MIA** is per player: section 8.2.
- **The radar** shows teammates as one new kind, a small fighter plan like the spare's, plus a rim pip beyond range. **Decided (#1552, David 2026-12-15): players are white rings with their colour as a centre dot** (#1592). Off-screen enemy darts go red (#1591).
- **Sound.** One listener each; other players' guns, engines and footfalls are positional from their events. The alarm, the doors and a wave's rumble are heard by everyone in the zone.

### 7.5 Multi-target AI

The minds already take a quarry. What changes is who they are given.

- **`quarriesOf(world, zone)`** replaces `quarryOf(run)`: one `Quarry` per player in the zone (the pilot if on foot, with their parked machine; else the machine), each with its own noise. A player on the arrival's rails or MIA is not in the list.
- **Each foe senses all of them** and keeps what it knows per target: its `Alert` becomes a small map by player id, capped at four entries (the nearest and loudest), so memory and step time stay bounded.
- **It commits to one.** A foe picks its target by a score: seen beats heard, near beats far, a pilot on foot beats a machine when the foe is close, and the target it already has gets a bonus so it does not flip every look. It re-scores at its existing 10 Hz look, and switches at once when hit by someone else for more than a threshold. The functions it already calls (`stepRoam`, `stepAlert`, `stepLearned`, `stepBoss`) are still handed one quarry: the chosen one.
- **Squads spread.** Officers' callouts and the boss's sweep (`flankOrders`, `spacingOrders`) take the list, and a simple cap (no more than half a wave on one player while another is visible) stops eight foes mobbing the newest arrival.
- **Placement avoids everyone.** A raid's landing and a spare's bay keep their distances from every player, not one.
- **In space** the tactics take the nearest craft as their `PlayerPose`.
- **In single player** the list has one entry and every choice is the one it is today. The golden test holds that.
- All of it is seeded per foe, on the sim clock, per #813.

## 8. The run in a shared world, and endless waves

David asked me to think both through and propose. They are one question: his world list shows a wave number, sorts by it, and worries about "player 16 on wave 27". A world whose waves stop at three has nothing to show.

### 8.1 What a run becomes: options

| | A. Three waves, then Victory | B. Endless, nobody is ever out | C. Endless, out until the next wave; all down ends it |
|---|---|---|---|
| What it is | Today's run, shared. The world ends at Victory. | Waves climb for ever. MIA brings you back in 10 s. The world ends when empty. | Waves climb. MIA holds you until the wave is cleared, then you fly back in through the doors. Everyone down at once ends the world. |
| Fits the world list | No: every world is wave 1 to 3 | Yes | Yes |
| Stakes | A boss, an ending | None: death costs ten seconds | Real: the last one standing carries the wave |
| A newcomer | Arrives for the last two minutes | Always welcome | Always welcome; never locked out longer than one wave |
| Griefing | None | None | Some, each with a rule in 8.2: budget padding, hiding to keep a world alive, leaving to dodge MIA |
| Cost | Smallest | Small | Small, plus a spectate view while down |
| Roguelite | Yes | No | Yes: a world is a run that the group loses together |

**I recommend C.** It is the only one that both feeds the list and keeps a death meaning something, and it turns "the wave" into the shared score David's list already assumes. On the cards this is two choices: endless or three waves (call 3), and what MIA means (call 4).

**Decided: C.** #1548 B: a shared world runs endless, waves climbing for as long as anyone in it is alive, reusing the endless generator built for single player in #1590. #1549 C: an MIA player is back when the wave is cleared or after 45 s; a world ends only when empty, and everyone down at once ends the world.

### 8.2 C in detail

- **MIA is yours.** Your view holds on the MIA stamp, as today, then follows a teammate (tap to change). The world goes on.
- **You come back when the wave is cleared**, or after 45 s if it drags, in a fresh Veritech through the doors with the alarm. With one player in the world, the wave cannot clear without them, so their MIA ends the world: a solo shared world is a single-player run.
- **All down at once**: the game ends. Everyone sees "World lost at wave 12" with the score they made together, and then the same players are back in the world's lobby (6.4, #4494), its host still the host, to start again at wave 1 in the same city.
- **Leaving is not dying, and not an escape.** A player who leaves or drops is not counted as down. One who rejoins the same world in the same wave gets their seat back as it was, MIA included. When the last player up leaves, or their seat is held after a drop, whoever is down waits for no wave: they are back at once, each behind the other (#3648). Only the last one *dying* ends the world.
- **Only active seats count.** A seat with no input for 20 s is not counted toward the wave's budget or the alive cap, and does not keep a world alive: a world whose every active player is down ends, whoever is idling in a corner. The budget is recounted when a seat leaves, so joining before a wave and leaving after it inflates nothing.
- **A newcomer's strength.** What a player gains over a run is their wallet: Protoculture and the upgrade levels bought with it (#1616, #1822). A joiner at wave 12 starts with the levels of whichever living player has spent least on upgrades, and that player's Protoculture (`core/economy` `joinerWallet`), so they are not a liability and not a gift. Not their bought missiles or beacon. With nobody living, they start with nothing, as on wave 1.
- **What a death costs** (#1688, #1822). Taken at the return: one level of each upgrade line, and the bought missiles still in the bay of whichever machine you come back in. The Protoculture stays. A beacon you bought and have not planted goes home as you are lost. Dying never restocks: with the economy on, the bay you return with holds no more than you died with, in a fresh Veritech too.
- **Wave pips** become a number in a shared world: "WAVE 12". The pips are a count of a known three.

### 8.3 Endless waves: the generator

- **David's three waves stay the first three**, exactly. They are his lineup (#447) and the boss on three is his.
- **From wave 4, a wave is bought with a budget.** A grunt costs 1, an officer 3, a boss 10 (roughly their hit points, 6, 18 and 60). By those prices David's wave 3 costs 16 (the boss and two officers). `budget(n) = 16 + 3 × (n − 3)`: wave 4 has 19, wave 5 has 22 (a boss and four officers' worth), wave 13 has 46, about three times wave 3. A test holds `budget(n + 1) > cost(wave n)` from wave 3 on. (My first formula started at 9 and made wave 4 easier than wave 3; the reviewer caught it.)
- **More players, more budget**: times `0.5 + 0.5 × active players` (section 8.2), counted when the wave starts and again when a seat leaves. One player gets the plain budget.
- **A boss every fifth wave** (5, 10, 15), with escorts from what is left. Other waves are bought as officers and grunts in a seeded mix.
- **At most N alive at once** (start at 6, and 10 for five or more players; the AI's step cost decides the real number, from `npm run ai:bench`). The rest of the wave arrives as the first fall, through raid holes and the doors as today.
- **Stronger, slowly.** From wave 6 each tier's hits rise 6% a wave, and the grunt's skill levers (`guide/skill.ts`) ease toward the officer's by wave 15. Counts carry most of the difficulty; the multipliers are there so wave 30 is not only a crowd.
- **Supplies scale with the budget**, so more foes bring more crates.
- **Canon.** The wave-three boss is Miriya Parina Sterling's own red Queadluun-Rau (`Canon.md:268-284`). She cannot die on wave 3 and again on wave 5. Later boss waves are led by a Quadrono ace in the battalion's **blue** armour (`Canon.md:80-83`), and Miriya is the wave-three boss only. That needs the boss model in blue: a recolour through the same plugin, not a new asset.
- **Variety.** There are three kinds of foe. Endless does not add kinds; it adds volume, mixes and ways in. "Cut variety, not volume" (constitution §4) says that is the right side to grow.
- **These numbers are a first guess.** Three of them matter (the budget's slope, the alive cap, the strength step). They are tuned by David playing, never by a simulation hitting targets (constitution §6).

### 8.4 Where endless shows up: options

| | A. Shared worlds only | B. Also single player, as a toggle | C. Single player continues after Victory |
|---|---|---|---|
| Single player's default | Three waves, Victory | Three waves, Victory | Three waves, Victory, then "Keep fighting?" |
| Endless alone | No | Yes, Options > Experimental > Endless waves | Yes, by one press after the boss |
| Reverses a decision | No | No | Adds a choice to David's ending |
| Testable before any server exists | No | **Yes**: endless is tuned in single player first | Yes |

**I recommend B now** (call 9), with C as the likely standard once he has played it: endless is built and tuned in single player, behind a toggle, before a shared world needs it. David asked for it "for both single player and multiplayer"; B gives him both without changing what a friend's first run is.

**Decided (#1554, David 2026-12-15): a form of C.** Single-player Victory offers **"Go for high score (Endless wave)"** or **"Continue to next level"**, where the next level is the next biome. The endless generator is built for single player first (#1590), not in phase 6. The shared high-score board lives on the relay (#1589).

**Space.** In a shared world, space gets its own small waves from the same generator once the city's work (budget of a third, tactical pods on thrusters, attacking near the breach), so a player outside has something to do and a reason to come in. It is the last thing in phase 7 and the first thing to cut.

## 9. Hosts

### 9.1 The relay's host: Google Cloud Run (decided)

**Decided (#1547, David 2026-12-15; built in #1586):** the relay for phases 1b to 3 runs on **Google Cloud Run**, in David's project `robotech-relay` (an ID, not a secret), with billing linked and a budget alert at a few dollars a month (#1587 A). The settings:

- **One container**, the same one any host would run: the repo's `Dockerfile` bundles `src/server/main.ts` and what it imports into one file (`npm run relay:bundle`, `tools/multiplayer/bundle.ts`) and runs it alone in `node:22-slim`, no `node_modules`. It listens on Cloud Run's `PORT`.
- **Maximum instances 1**: every room shares one process, so the relay never syncs with a second copy of itself. **Concurrency 1000** (Cloud Run's most), so every socket lands on that one instance; the server's own caps (room, per address, rate) do the limiting.
- **Minimum instances 0**: it scales to zero when nobody is playing. The first player after a quiet spell waits for a cold start, so "waking up…" stays a state.
- **Request timeout 3600 s**, the most Cloud Run allows: each WebSocket is one request and is cut at the timeout.
- **Region `us-central1`**: a Tier 1 region, the one the free tier is priced on. (Assumed; one flag to change.)
- **The address** (#2044): `wss://robotech-relay-820747493571.us-central1.run.app` (`/health` answers `ok`), `MP_RELAY_URL` in `src/core/net/host.ts`. The page picks by build mode, never by hostname: a production build (`import.meta.env.PROD`, the deployed game) connects to the relay; `npm run dev` and the tests connect to `ws://localhost:4188` (`npm run mp:server`). `?mpserver=<ws or wss url>` overrides both for debugging; any other value is ignored. Core reads no `import.meta.env`: the page passes the mode to `pickMpHost`.
- **Deploys**: `npm run relay:deploy` (`tools/multiplayer/deploy.ts`) only prints the `gcloud run deploy` command. How deploys get credentials is David's, on its own card (constitution §2); until it is answered nothing deploys. `.gcloudignore` and `.dockerignore` send only the files the build reads (no assets, no LFS sources), and a test holds them to the bundle's inputs.

**Checked on Google's pages, 2026-12-18.** The pricing page was read directly. This session's network does not reach `docs.cloud.google.com`, so the docs figures are Google's own text as its search results quote it, not secondary sources; anyone who can open the pages should glance at them once.

| | Google says | What it means here |
|---|---|---|
| WebSocket timeout | WebSockets are subject to the request timeout: default 5 minutes, at most 60 minutes (3600 s); for timeouts over 15 minutes, implement retries. ([WebSockets](https://cloud.google.com/run/docs/triggering/websockets), [request timeout](https://cloud.google.com/run/docs/configuring/request-timeout)) | Every socket is cut within the hour. The client must reconnect and rejoin its room (a later phase's test: a dropped socket or a relay restart rejoins the same room). |
| Billing while a socket is open | "A Cloud Run instance that has *any* open WebSocket connection is considered active", so it is billed for the whole time a socket is open. ([WebSockets](https://cloud.google.com/run/docs/triggering/websockets)) | The relay costs instance time for every minute anyone is connected, not per message. A page must not hold a socket while nobody plays: the title's list is `GET /worlds` over HTTP, not a socket (section 4.8). |
| Free tier | Request-based billing: the first 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests a month free; instance-based: 240,000 vCPU-seconds and 450,000 GiB-seconds. Priced on us-central1, aggregated per billing account. Outbound data: 1 GiB a month free within North America, then Google Cloud networking prices. ([pricing](https://cloud.google.com/run/pricing)) | At 1 vCPU and 512 MiB that is about **50 hours a month** with someone connected (66 on instance-based billing), memory well inside. **Egress is the tighter limit**: section 4.5's budget of 10 KB/s down per client is about 300 MB an hour for a full world of 8, so 1 GiB is some 3.5 full-world hours a month; past that it bills. The budget alert is the guard, and the byte budgets (sections 4.5, 11) are now also money. |
| Cold starts | With minimum instances 0 an instance starts only when a request arrives; keeping a minimum above zero removes that cold start but idle minimum instances are billed. Requests that arrive during a start wait up to 3.5 times the average start-up time or 10 seconds, whichever is greater. Startup CPU boost (on by default for new services) adds CPU during start-up and for 10 s after. ([autoscaling](https://cloud.google.com/run/docs/about-instance-autoscaling), [min instances](https://cloud.google.com/run/docs/configuring/min-instances), [gcloud run deploy](https://cloud.google.com/sdk/gcloud/reference/run/deploy), [startup CPU boost](https://cloud.google.com/blog/products/serverless/announcing-startup-cpu-boost-for-cloud-run--cloud-functions)) | The image is one 150 KB file on slim Node, so a start is the container pull plus Node's boot: a few seconds, to be measured on the first deploy. The first socket of the evening may wait that long; the page shows "waking up…" and retries. |

### 9.2 Considered (card #1547, 2026-12-15)

What follows is what the card weighed before David chose Cloud Run, kept for the record and for the later card (the host that steps worlds, after phase 4a). David's ask was a free-tier host for one small Node WebSocket server; he creates the account. Figures below come from web searches on 2026-12-15, mostly secondary sources, because that session could not open the providers' own pages. They were not re-checked: none of these hosts is in use.

| | Fly.io | Render | Koyeb | Cloudflare Durable Objects | Oracle Always Free VM |
|---|---|---|---|---|---|
| Free offer | A Free plan since 2026-11-23: $5 of usage a month with a card on file; $1 once without | Free web service, 750 instance hours a month | One free web service | Workers Free: 100,000 requests a day, 13,000 GB-s a day | 2 Arm cores, 12 GB, reported cut from 4 and 24 in June 2026 |
| Size | shared-cpu-1x, 256 MB: about $2.19 a month if always on, so it fits inside $5 | 512 MB, about 0.1 CPU (secondary source) | 512 MB, 0.1 vCPU, Frankfurt or Washington | 128 MB an object | Far more than needed |
| CPU against some 50 ms a second per player, 400 for a full world (measured, section 4.8) | One shared core: room for a world, to be measured | A tenth of a core: **not enough for two seats** | A tenth of a core: the same | Billed by duration; wrong shape anyway | Two cores: room for several worlds |
| Egress | Billed per GB inside the $5 | A monthly outbound allowance per workspace; WebSocket messages count. The figure needs checking | Unknown | Not the limit | 10 TB a month reported |
| Card needed | Yes, for the monthly $5 | No | Sources disagree | No | Yes |
| Sleeps | Only if set to auto-stop; can stay on | After 15 minutes with no traffic; about a minute to wake. WebSocket messages count as traffic | After 1 hour idle; wakes in seconds | Hibernates between messages | No, but idle instances are reclaimed (under 20% use over 7 days) |
| WebSockets | Yes, no duration cap; the proxy sends a close frame before a stop | Yes | Yes | Yes, but **each message is a request**: 8 players at 20 inputs a second is 100,000 in about ten minutes | Yes |
| Runs our Node server as written | Yes (a Dockerfile) | Yes (from the repo) | Yes | **No**: a different runtime and a per-object model; a rewrite of the host layer | Yes, plus running a server ourselves |
| Can it bill David | **Yes**: over $5 the account "moves to Pay As You Go automatically", no hard cap | No | Unclear | No: over the limit it errors | Not while on Always Free |
| Regions later | Many | A few | Two on free | Everywhere | One |

Reading it, CPU first:

- **The measurement changes the answer.** A player costs about 50 ms of CPU a second on a faster core than any free tier's, and the cost is per player (section 4.8), so a full world wants some 400 ms. Render's and Koyeb's free instances have about 100 ms a second in total. They can serve the world list and relay poses (the relay does no stepping, section 10), but they cannot step a shared world, and even Fly's one shared core holds two full worlds at most until the step is made cheaper. My first draft recommended Render and offered a 30 Hz room as a fallback; both are withdrawn. The step length is fixed, so a slower room is either the same CPU or a different sim.
- **Fly.io** is the only row that runs the server as written, stays awake, and has the CPU for at least one world, and it should stay inside $5 with one small machine. It needs David's card and has no hard cap, so a mistake or an attack is his money. It needs a spending alert set by him.
- **Oracle** has the most CPU for nothing and is the most work: a VM to patch, a firewall, TLS, and reports of idle reclaim and account closures.
- **Render** is still the safest for "agents never spend" (no card, cannot bill) and is enough for phases 1 to 3 if they stay a relay. The price is the sleep, about a minute on "waking up…", and it is a dead end at phase 4.
- **Cloudflare** is the wrong shape for this design at this message rate.

**Two cards, because there are two jobs.** The first revision said "decide after phase 1b's measurement". Checking that, the measurement phase 1b could make (a run per seat) is the one already made twice, and the one that decides (a shared `stepWorld` for eight) cannot exist before phase 4a. Waiting for it would keep friends off the internet through three playable phases for no reason, because those phases are a relay and a relay needs no CPU.

- **Decided (#1547): Google Cloud Run** (section 9.1). It was not a row above; with no minimum instance it sleeps like Render, so "waking up…" stays a state. What follows was the card's reasoning.
- **Then, call 2: the relay's host, for phases 1b to 3.** Any row but Cloudflare carries it. I recommended Render: no card, it cannot bill, and the server is a container that moves in an afternoon. Its price is the sleep (the first friend of the evening waits about a minute on "waking up…") and an outbound allowance whose figure I could not check.
- **After phase 4a: the host that steps worlds.** Filed then, with `stepWorld`'s milliseconds for 1 and 8 players and the bytes a second in hand. It may well be Fly.io, and that is when David's card would be asked for, not before.

Both are blocking: they touch hosting, and the second may touch money (constitution §2). Neither session could open the providers' pages (this one's network does not allow `render.com` or `fly.io`), so the review's point about Render's outbound allowance is carried as unchecked, not as fact.

Things that are true on any host, Cloud Run included:
- TLS is the host's; the page connects with `wss://`.
- A custom name (say `play.` under the game's domain) is a domain change and David's to make; the host's own URL works until then.
- A free instance restarts when it likes. Section 4.8's "a restart ends every world" is the design answer.

Sources: [Fly.io free plan summary](https://docs.fly.io/about/free-plan), [Fly.io pricing](https://fly.io/pricing), [Fly.io autostop and WebSockets](https://fly.io/changelog/websocket-graceful-shutdown-autostop/), [Render free tier](https://render.com/docs/free), [Koyeb pricing FAQ](https://koyeb.com/docs/faq/pricing), [Koyeb scale to zero](https://www.koyeb.com/docs/run-and-scale/scale-to-zero), [Cloudflare Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing), [Oracle Always Free guide](https://hanoo.io/blog/free-vps-hosting-oracle-always-free).

## 10. The phased plan

Rules for every phase:

- **Playable.** It ends with something David can open and try.
- **Its own switch**: one `toggle()` in `EXPERIMENTS` with its own URL word (`mptabs`, `mphost`, `mpjoin`, `mpchat`, `netpipe`, `mpworld`, `mpcoop`, `endless`, `mpzones`), off by default, deleted when he decides. They stack: a later phase's toggle does nothing unless the earlier ones are on or already standard, and the menu says so on the row. (My first draft used one `mp=` word with six values, which is one `choice()` and can hold only one value at a time.)
- **Single player untouched when the switch is off**, and never waiting on the network when it is on. A test in every phase boots the page with the server unreachable and launches.
- **Tests first** (section 11), listed below before any code exists.
- **Small PRs.** A phase is several issues; each PR leaves `main` playable.

### Phase 1a: two tabs see each other (the tracer)

**Order of its issues:** the two-window view lands first (the room, the tab pipe, a remote craft drawn), with the tests that view needs. The full pipe table, the fuzzer, the gate script and the byte budgets follow as their own issues inside the phase. Something to see comes before the rest of the proof.

**Playable:** David opens his usual copy (`npm run latest`, or the deployed game) in **two windows side by side**, turns the toggle on, and each sees the other's Veritech flying the city, tinted and named. No server, no terminal, no port.

Two windows, not two tabs, and one pilot at a time. The review proposed "two tabs"; the page does not allow it. A hidden tab's frame loop returns at once (`if (document.hidden) return`, `main.ts:3233`), so the tab behind is frozen and there is nothing to see. A visible window without focus gets `suspend` on `blur` (`main.ts:3025-3031, 3080`): its stick lets go and its craft flies on straight. So David flies in the window he clicked and watches the other coast, then swaps. That is thinner than it sounded, and it is still a real second seat through a real pipe. Two pilots at once is phase 1b.

**Switch:** `mptabs`, "Multiplayer tracer: two tabs".

**In it**
- The room layer in `src/core/net`: seats, per-seat input queues and latches, `hello`, `welcome`, `input`, `snap`, the deep wire check, the hands-only input record with its clamps (section 4.4).
- The simulated transport and the harness (section 11), built first.
- **A room in the browser**, in a `SharedWorker` (or over a `BroadcastChannel` where there is none): a real pipe that copies, between real pages, with the room layer unchanged. It is the Worker pipe #835 already wrote, with two ends.
- **The stepping stone, stated plainly.** In phase 1 the room is a **relay**. Each page runs its own craft through its own local server, exactly as single player does, and is the truth about it. The page sends its records (so the room's queue, latch and checks are exercised for real) and its craft's pose; the room hands every seat the others' poses. The room steps nothing, so it costs almost no CPU. **This trusts the client about its own position**, which section 2 says never to do; it is acceptable only because phase 1 is two tabs and friends on a toggle, and phase 4 replaces it. The relay is one function behind the room's `tick`.
- Why not step a run per seat on the server, as my first draft had it: the reviewer showed the two runs must diverge. The server refuses the page's acts (`through` costs speed, `collect` raises bars), the page bends time (hit-stop, MIA slow motion, a hidden tab), `lowPower` changes the city's boxes, and the starts differ. A test of "the client's pose equals the server's" could only pass weakened. A relay claims nothing it cannot hold.
- Remote craft: the low-power model instanced per player, posed and transformed from the snapshot, interpolated 100 ms back, with a **flat tint** by join order (red, then blue). The real recolour is its own piece of work (below).
- A name from a plain field under the toggle, shown as a tag.
- Remote players simply appear in flight. No doors yet.
- **Each page's own run is a city visit with the waves off** while the toggle is on (`pickWaves`, `src/core/waves/waves.ts:547`, read into the rules at `cityRules.ts:195`; a visit with no arrival is `?biome=city`, `rules.ts:174-175`). Otherwise each player would fight a private wave the other cannot see. Through phase 3 a shared world has nobody to fight; the foes come with phase 5.

**Not in it:** a server, the list, the title buttons, foes, chat, zones, the recolour shader.

**Tests, written first**
- The harness's own: the simulated transport delivers by its options and its seed; the manual clock; both clock modes.
- Units: the deep wire check, as a table of bad shapes and as a **seeded fuzz** (a generator in core makes thousands of malformed messages; none throws, none reaches a step); **a stick of 1e9 is clamped at the door**; **a recorded fast mouse flick on foot passes the door unchanged**; `toWire(intent)`, a pure function, drops `speedBonus` and sends the aim as a point (tested on the function, not on any server); colour order for seats 1 and 2; name cleaning (basic); snapshot encode and decode round trip.
- The seat's queue and latch, through **the whole pipe table** (perfect; 50, 150 and 300 ms; 30% jitter; 2% and 10% drop; 500 ms stalls; duplicates; reordering): a press is read exactly once; an empty queue repeats levels without presses; **a seat whose queue is kept at 7 advances one step a tick**; a skipped record's presses reach the latch; a client sending ten times too fast advances no faster.
- Two scripted clients, same seed, headless: each client's view of the other equals the pose the other sent, at the snapshot's tick; a client's own craft is untouched by the room.
- Drawing: on 150 ms with 50 ms jitter, and through a 400 ms stall, the remote craft's drawn pose stays continuous (no step larger than a bound) and converges within a bound after.
- The tab pipe: two ends of a real `MessageChannel` in node carry the same session as the simulated pipe.
- Guard: the page's boot chunk stays inside the budget; with the toggle off nothing of this loads.
- **Byte budgets, as failing tests** (section 11, rule 6): snapshot bytes for 2 and for 8 seats; up bytes a second per client, with and without the repeats.
- The wire type: its key list against `InputIntent`'s and `FootIntent`'s (a new field fails until it is sorted into "hands", "derived" or "still the page's, until 4a").
- **What phase 1a does not do, on purpose.** Its room steps nothing, so the only thing here that steps a record is single player's own local server, and that server must keep taking exactly what it takes today. `warp` is how a lift's ride reaches the run (`src/render/city/footStage.ts:483-487` returns `{ ...STAND_STILL, warp: to }`; `run.ts:5207-5209` reads it), and the sight's limits are built on the page from the lens (`main.ts:3139`). Dropping either from the local record in 1a would break single player's lifts or aim, with no golden yet to catch it. So in 1a the hands-only type exists for the room's wire only; `warp`, `ride` and `taken` stay on the local record until 4a moves the lift's ride into the step, and "flies no faster" and "the sight is the room's" are 4b's tests, where a hosted room first steps a seat. The stick's axis clamps do apply to the local server now: a real stick never exceeds them. The pilot's `turn` and `tilt` are clamped in 1a on the room's wire only, as `toWire` is; single player's look is untouched until 4a, when the golden can prove a flick still turns as far.

### Phase 1b: two browsers, through a server

**Playable:** the same, between two machines, against `npm run mp:server` or the relay on Google Cloud Run (#1547, #1586).

**Switch:** `mphost`, "Multiplayer tracer: through the server".

**In it**
- `src/server`: the Node host, one room, `ws`, a WebSocket transport, `npm run mp:server` on a pinned local port, the allowed origins, the caps.
- The relay's container and deploy (#1586, section 9.1): the `Dockerfile`, one bundled file on slim Node, `npm run relay:deploy` printing the `gcloud run deploy` command until the credentials card is answered. Tests first (`tools/multiplayer/relay.test.ts`): the bundle needs nothing but Node, starts on `PORT`, answers `/health` and stops cleanly on `SIGTERM`; the ignore files send every file it reads; the command names the project and the decided settings and the script cannot run it.
- The relay's own cost, recorded: room milliseconds a tick and heap for 8 seats and for 8 rooms. (Not a run per seat: that sum is already known, section 4.8. The stepping measurement is phase 4a's.)
- Frame cost of one and of seven remote craft on a phone, recorded with `npm run perf`'s harness. A recorded trend, as that harness is by its own rule ("a trend, never a gate", `tools/release/CLAUDE.md:14`).

**Tests, written first**
- Server: `hello` then `welcome`; a second client joins and both get the roster; a client leaves and the other is told; a version mismatch is refused; a malformed message is dropped and the room keeps ticking; an unknown `Origin` is refused by the socket and by `GET /worlds`; **sockets with different forwarded addresses are counted apart, and with no forwarded header nobody is capped by address**; a real `ws` round trip on an ephemeral port.
- Guard: the server's entry imports nothing from render, ui or Babylon; with the server unreachable, single player launches and the tracer shows "offline".
- **Budget** (section 11, rule 6): the relay's milliseconds a tick for 8 seats, in the budget file.

### The recolour (parallel, single-player buildable)

**Playable:** in single player, Options > Experimental > Livery colour picks blue, green, yellow or purple and the Veritech wears it in all three modes.

**Switch:** `livery`, a `choice()` whose first option is today's red.

**In it:** the recolour plugin (section 7.1) in its three forms (texture, material colour, vertex colour); the same for the pilot's helmet stripe (#1550 A, built in #1578). The kite recolours too (#1551 A). Shots of each colour in each mode, for David.

**Tests, written first:** `recolour()` in core (red is the identity; lightness kept; each of the five; a generated colour); the named material list matches the shipped models (a missing name fails); the low-power variant's red vertices are found; **with red, the single-player visual baselines are unchanged**.

### Phase 2: the way in (name, colour, the list, arrivals)

**Playable:** from the title, with the switch on: a world button from the row under the launch line (#1546), a name, a colour, and in through the doors with the alarm. Hosted on Google Cloud Run (#1547, #1586); against the local server until that deploy.

**Switch:** `mpjoin`, "Multiplayer: title and world list".

**In it**
- The directory and the fresh-world rule; many rooms in one process; `GET /worlds`; the count.
- The title's row of world buttons (6.1): one button per world (biome, wave, `n/8`, ping), lowest wave first, full worlds locked, the "MULTIPLAYER · N playing" heading, the quiet offline and empty lines, wrapping on a phone.
- The join window (6.2) for the chosen world, `robotech.name`, colour picking with the five and the generated three, taken colours, locked rows, ping, refusals, reconnect with a token, idle and leave.
- Names: full cleaning, dedupe with numbers, the word list.
- A driven car is parked on leave (section 6.3; #1942 audit, OWN-11).
- The title itself is unchanged: click or Space still launches single player with no delay (call 1, decided #1546). The row is under the switch until the phase lands.
- City arrival through the wall doors with the alarm, per craft, queued; the door's openness in core. **Worlds are city worlds through phase 6**; the space arrival and space rows come with phase 7.
- **What that means while the room is still a relay.** The joiner's own page flies its arrival on the rails, as single player does, and the room relays the pose. The room owns the two things everyone must agree on, both pure functions it calls on its tick: the arrival queue (who goes when, 2 s apart) and the doors' openness (`doorsWanted` over the relayed poses). There are no foes yet, so "cannot be hit" and "not a target" have nothing to test here; those tests are phase 5's.
- The deploy: a Dockerfile and the host's config, written by an agent; the account, the secrets and the first deploy are David's.

**Tests, written first**
- Units: the fresh-world rule as a table of cases (no worlds; one at wave 6; one full at wave 2; two empty; the last player leaves the only fresh world; a world crossing wave 5); list order; the biome a row shows; locking at 8; colour allocation (the five in order, a pick honoured, **a taken pick answered with the lowest free colour and never a refusal**, two joins picking the same colour in one tick both seated and distinct, release on leave, seats 6 to 8 distinct from all in play and from the foe colour, repeatable from the seed); names (16 characters, NFKC, control and direction characters, "Rick 2", number reuse, empty, a listed word, "Scunthorpe", a Cyrillic look-alike of a taken name gets a number); the stored name (saved, pre-filled, storage that throws); ping's median.
- Room and server: join; leave; **the ninth join is refused `full`** and the row locks; a join racing the last seat; **reconnect inside 30 s** gets the same seat, name and colour; after 30 s the seat is freed and the colour reusable; **a drop after the page went hidden is held 120 s**; a held seat is drawn faded and its pose no longer moves; **a world with only held seats is not empty and does not close**; idle kick; an empty world closes and a fresh one exists; eight sockets from one address are all seated and the ninth connection is refused; the room cap answers `busy`.
- Arrival: a joiner's craft follows the rails with no debris and no explosion event; the doors' openness, stepped on the tick, opens before the craft reaches them and shuts after; two joiners 2 s apart share one opening; the alarm event fires once per arrival.
- Simulated transport: a join over a 300 ms pipe; a drop during the arrival, then a reconnect; a page hidden mid-arrival (`suspend`, then the socket closes), then a reconnect a minute later.
- UI (jsdom and `npm run a11y`): one button per world in list order, each reading biome, wave, `n/8` and ping; **a full world's button shows `8/8` and cannot be pressed**; Tab reaches each world button and Space still launches single player; choosing a world opens the window pre-filled from `robotech.name`; the window's fields and labels; each failure line; the row's four states ("N playing", "No worlds yet", "waking up…", "Multiplayer offline"); **with the server unreachable or no worlds, single player launches with no delay**; **a click or Space on the title with the list still pending launches at once**.

### Phase 3: talk

**Playable:** type to each other; see who is typing; tap a quick phrase on a phone.

**Switch:** `mpchat`, "Multiplayer: chat". Standard since 2026-12-24 ([#3020](https://github.com/baldie/Robotech/issues/3020)); `?mpchat=off` is the kill switch.

**In it:** the chat field, Enter and the touch button, the typing marker, bubbles, the log, quick phrases, the rate limit, the filter, mute, name tags' final behaviour (distance, through walls, zones).

**Tests, written first**
- Units: chat cleaning (80 characters, the same character rules); the token bucket (one a second, burst of two, refill); `typing` on edges only and capped; the word list on chat; quick-phrase ids (unknown id refused); bubble life (4 s plus 50 ms a character, one a head); the typing marker's timeout; tag fade by distance.
- Room: a message reaches everyone in the world and nobody in another; a muted sender is not shown locally; a flood is dropped and the sender told; a message with markup arrives as text.
- Simulated transport: messages keep their order through jitter; a stall delivers them late and once.
- UI: while typing, game keys do not reach the input record (a test on `sampleInput`'s source); Escape cancels; a pad cannot get stuck in the field; `a11y`.

### Phase 4a: one world (the split)

**Playable:** single player, identical.

**Switch:** none, and that is deliberate. A runtime switch between the old `Run` and the new `World` would be two sims, which Decision 0019 forbids. Its guard is the golden below. This is the one phase with no switch; the reviewer agreed the split cannot have one and asked that nothing else hide behind that, so the pipe change is 4b.

**In it, as separate issues in this order**
1. **The golden, as a projection.** `goldenView(runOrWorld)` returns a fixed, flat shape: the clock, each player's pose, mode, shield, hull hits, meters and ammo, each foe's pose and health by stable id, the broken ids, the wave. Its hash is pinned for scripted single-player runs at fixed ticks. `fingerprint()` hashes the JSON's structure (`src/core/world/fingerprint.ts:8-17`), so a hash of the run itself would change with every renamed field and guard nothing; the projection is the only thing allowed to change shape, and only in this file. The scripts cover: deck to flight; a city run through three waves; on foot; a spare; a raid; the beacon; **driving a car; a tram ride; a lift; the cassette**.
2. Hidden state into the run: the supply seed's position, the missile pool as a value (if 1a's prediction work has not already done it), the alarm list.
3. Breakables, glass, ruins **and the protoculture pickups** into core, stepped on the tick; the `through`, `fell` and `collect` acts removed. The golden is re-pinned once here, on purpose, with a reviewer comparing before and after in shots.
   - *Deferred here by the #1942 audit* (SIM-5, SIM-6 / PRS-8, PRS-6, PRS-7, PRS-9, ECO-8 / ECO-9 / NET-7):
     - The step's calls back into the page: `CityBuilt.clearHatch` and `carCondition` (`cityRules.ts:373, 421`). *Done with the breakables (#2425).*
     - The ruin kit keeps floor shells only for the one pilot's feet (`ruinView.fall`, `ruins.step(ms, feet)`). *Done with the ruins (#2425): core answers for any pilot from their own feet (`core/city/ruinSim` `open`).*
     - The glass causes decided on the page: the burner, the contact slam, stomps, foe landings and the foe pulse (`main.ts breakGlass`). *Done with the glass (#2425, `core/city/glassSim`), and the `glass` act (#2385) removed with them.*
     - Tree, A/C and car rays start at the drawn muzzle (`muzzleOf`) instead of `step.gun.from`. *Done with the breakables (#2425), from core's own muzzle, `step.gun.muzzle`: `from` is the seat's eye for a walker, metres behind the gun.*
     - `worldStepMs`: a page copy of the MIA freeze, gated by a view switch (its rule is phase 5's too). *Done (#2425): gone. Core's city runs on under the freeze; the page holds its picture by the effects' own rule.*
     - The `reach.windows` and `reach.targets` closures read the pickup kit's `collected` set, and `dollShown` does not filter `taken`. *Done with the pickups (#2469).*
4. Time: hit-stop and MIA slow motion made screen-only, as call 8 decided (#1553 B). The single-player change lands first, on its own (#1604).
   - *Deferred here by the #1942 audit* (SIM-11 / PRS-10): the biome card (#1756) holds the run's steps on the page (`cardHolds`, skipping `netClient.step`, `main.ts:3507`). It must become screen-only or per player, as #1604 did for hit-stop and MIA.
5. `Run` to `World`: players by id, machines as records, stable foe ids. Single player is one player. *Done (#2427, `core/players/world`): the server keeps a `World`; a `Run` is the view of it one player's step reads, made for the tick and taken back into it. `OWNER` there says whose each field of a run is, and a new field does not compile until it is listed. Stepping every player on one tick is item 7.*
   - *Deferred here by the #1942 audit* (NET-6 / SIM-9 / PRS-15 / ECO-6, SIM-15 / CMB-6, CMB-5, OWN-10, OWN-4, OWN-9, PRS-2, NET-3 / OWN-12):
     - Split `suspend` (and `strand`, `endless`, `quit`) into per-player and world parts. Today `suspendRun` rewrites every foe's `before`. *Done (#2427): `strand` lands on the player and `endless` and `quit` on the waves by whose field they change; `suspend` stills the foes only for a player alone.*
     - Per-foe salt comes from `foe.id`, not the slot (`index*8+k+1`, `run.ts:3022`), which shifts when the foe list compacts. *Done (#2427).*
     - `Victim` is keyed by id. *Done for foes (#2427). The machine and the pilot are always the stepped player's own until one step can hurt another (item 6's `Hit.by`).*
     - A driven car gets `drivenBy` on the world's car record, and boarding removes the stale parked record (today `carOffer` can offer the car someone is driving). *Done (#2427).*
     - The hand slot goes on the `Player` (`heldOf` reads world phases). *Done (#2427): `Player.carries`, and the kit in the player's own `repair`.*
     - `holdTrams` is called once per world tick with every body, not inside one pilot's step. (The audit's table files this under item 7, `stepWorld`; it lands with whichever of 5 and 7 comes first.) *Done (#2427).*
     - Delete the page's `seekingSpare` flag in favour of the player's record. *Done (#2427).*
     - The player id comes from the phase-2 reconnect token, never the room's `SeatId` (a connection). *Done (#2427, `playerIdOf`); the first hosted room that steps a seat (4b) is the first to use it.*
6. Events as one typed list with `who` and `at`; the page's local feedback keyed on its own id. *Done (#2428, `core/players/events`): `stepEvents` tells a player's step as one list, and the server sends that; `TOLD` there says whose each field of a `RunStep` is, and a new field does not compile until it is listed. The page answers `heardBy(me)`: its own player's events, the world's and every foe's. A teammate's reach the page in the list and are not answered yet: drawing them comes with the view (4b) and the fights (5).*
   - *Deferred here by the #1942 audit* (CMB-4 / CMB-9, PRS-4 / PRS-5):
     - `Hit.by` and a last hitter on the foe record, for kill credit (`Hit.shooter` is only a position today). *Done (#2428): `Lead.hitBy`, told on the foe's `down` event (`by`). A thrown foe, a hurled car and a planted beacon remember whose they are, so a blow that lands in another player's step is still theirs.*
     - The three direct `pilotKilled` calls (`worldStep.buildingDownAt` and run.ts's on-foot paths) go through `applyHit`. *Done (#2428).*
     - The effects the page derives by diffing two runs (`catapultFired`, `doorsShut`, `controlHandedOver`, `formChanged`, `tookOff`, `alarmDue`, `maxGains`) key on the local player's id. *Done (#2428): core tells them (`Facts`), `breachTorn` too.*
     - The raid tear is a `newHole` flag, not an object-identity compare. *Done (#2428). For 4b: `render/arrival` `holes()` still keeps a hole's meshes by object identity, so a run copied over a socket would rebuild them on every snapshot.*
7. `stepWorld` over a map of inputs; `stepPlayer` split out for prediction; `stepReads` per player. *Done (#2429, `core/players/world` `stepWorld`): the first player steps whole and the world moves with them; everyone else steps their own part (`core/run` `stepPlayer`) on the world after it. The first is never someone MIA, under the card or in the punch-in cut while another plays, so nobody's own freeze stops the world. `stepReads` takes a player's own view (`seatOf`).*
   - *Deferred here by the #1942 audit* (SIM-7 / SIM-8): the `clear` message is per seat; today it drops every seat's presses. *Done (#2429): each player has their own latch (`core/net/input` `createLatches`); the message names no seat, the pipe it came down does.*
   - *From the reviews of #2608 and #2640, done here:* a passenger is carried with the driver and gives the car up with them; a car somebody is in burns in one step only; the disc's tick goes when another player's step ends the song; first contact, and the barrage's siren, are told to everybody.
8. The rest of #835's list that this needs: tap and hold timers, and **the lift's ride in `footStage`** (the source of `warp`, `ride` and `taken`), into the step. `footSteer` is only the test hook and moves with it. *Done (#2430). The ride is the player's own record (`Run.lift`, `core/onfoot/lift`), started by the use press with the pilot's eyes on a button; the page draws it. `warp`, `ride` and `taken` are gone from `FootIntent`, so from every record. A record says which of the two timed buttons are down and let go (`transformDown`, `exitDown`, `transformUp`, `exitUp`); each player's own timers (`Run.presses`, `core/input/tapHold`) say what was a tap or a hold (`NET_VERSION` 2, `MP_VERSION` 12). `footSteer` stays on the page, in the device's place: it can only say what hands say now. `?liftride=off` (#465's dip to black) was cut with its warp.*

**Tests, written first**
- The golden, before anything moves. Every PR here shows it green, and a PR that edits `goldenView` says why.
- Units: `stepWorld` with one player equals the golden; with two players and no interaction, each player's projection equals a solo run's on the same inputs; machines (own, park, board, **another's machine refuses**, a reserved spare refuses anyone else); one driver a car; event actors.
- Record and replay: a recorded session of two players' inputs replays to the same hash (this is #835's slice 4, done for N players).
- **Budget** (section 11, rule 6): `stepWorld` milliseconds for 1 and 8 scripted players. This is the number the second host card waits for (section 9).
- The wire: `warp`, `ride` and `taken` are gone from the record and the lift still carries the pilot (the golden's lift script); **a record with `warp` set moves no pilot**.

### Phase 4b: the client that does not wait

**Playable:** single player through the Worker with the toggle on, feeling no different; and two players in one shared world, who can bump the same car and see the same building fall. *(The Worker half was removed in #2847.)*

**Switches:** `netpipe` (single player: loopback, the default, or the Worker) and `mpworld`, "Multiplayer: shared world". **Standard since [#3023](https://github.com/baldie/Robotech/issues/3023): David kept the shared world on 2026-12-24, in chat with Tower.** The title lists and joins shared worlds with nothing switched on; `?mpworld=off` (`sim`) still reaches the relay's. A switch between pipes is not two sims: Decision 0019 makes the pipe pluggable and says "phone performance is measured on a real phone (#795's harness) before the switch defaults on". The Worker builds a second city beside the page's (a build is "most of a second", `cityRules.test.ts:458`, and the memory doubles), so the loopback stays single player's default until that measurement and David's word. *Removed in #2847 (David on #2811): `netpipe`, the Worker, the plan hand-over (#2768) and the `perf:pipe` bench are gone, and the loopback is single player's only pipe.*

**In it**
1. The view: what a client is sent; the page reads a view, not the server's object. *Done (#2431, `core/net/view`): `viewOf(world, id)` is the one place a view is made, and the server answers a start, an act and a step with it. Your own record is whole; the world leaves out what only the server steps by (`KEPT`, each foe's mind: `tell` says what shows of it, empty missile slots, the arrival's rails once flown); everybody else is `players` and `machines`, with section 4.6's rule 4 applied. A `Run` is no `View` to the compiler, so the page cannot be handed one. The AI editor's page alone asks its own local server for the minds. The raid holes and the supplies are told apart by where they are, not by object.*
2. The client that does not wait: prediction, reconciliation, the two desync hashes. *Done (#2432, `core/net/predict`): the client steps its own player with `stepPlayer`, leaves the foes as it was told them, and compares its own record with each view (`core/net/own`). A replay is spread out, at most 6 steps a tick (20 cost 27 ms on a cloud Xeon, `npm run budget:world`), and drawn eased. The client that ran single player's server in a Web Worker behind it was removed in #2847; the shared world's client (`core/net/mp/sharedClient`) is the one that predicts, and the loopback keeps the client that waits. `core/net/mp/worldHarness` steps a world for several such clients in the tests: item 4 puts the same in the hosted room.*
3. Deltas against the acknowledged snapshot. *Done (#2433, `core/net/snapshots` over `core/net/delta`): one sender a seat and one receiver a client, lossless JSON, whole again when the acknowledged one is over 2 s old. The player's own record is said whole in each, as section 4.5 has it. What happened rides on the next snapshot, and is repeated until acknowledged only on a pipe that can lose or reorder. `mp/worldHarness` runs them over the pipe table; item 4 puts them in the hosted room. Measured in a real city of scripted players (`mp/worldBytes`): 129 KB a second down per client at 2 players and 300 KB at 8, 27 KB up, 11 and 20 KB to join. Whole views alone would be 224 and 415 KB. At 8, what happened is 170 KB of it (133 KB a teammate's, which no page answers yet; every step's gun and Guardian are said, idle or not), the own record 61 KB (13 KB as a lossless delta) and everything else 50 KB: that is where phase 8's 10 KB has to come from.*
4. The hosted room's inside swapped from the relay to one world. From here the server is the only truth about every player. *Done (#2434), and what everyone joins since #3023: `core/net/mp/roomWorld` is the world inside the same room (seats, holds, chat, roster), built by the server from its seed alone (`mp/hostedWorld`), and `mp/sharedClient` the page's client of it. The relay stays for pages on `?mpworld=off` and for older pages, until a later ticket removes it; the server lists the shared worlds apart (`GET /worlds?shared=1`), one at a time, each built when somebody first joins it. A page goes in by `enter`, once its city is built, and, in a world without waves, again after MIA for a new craft (#3032); every `enter` is answered whole and numbers its records afresh. `MP_VERSION` is 13.*
   - *A player's first record waits two ticks in the room: records come three at a time, and with none behind it the first late one costs a step nobody's hands made, and a correction with it. A page that sends nothing for a tick has its player wait where their last record left them (#3011, `core/players/held`; it was 2 s of the last hands and then a let-go stick, which flew them hundreds of metres from where their page had them). They are stepped at rest, so the world goes on and what hits them hurts. Records that come late are stepped for the ticks waited, up to 5 s of them, two a tick at most over the whole room; one for a tick the server moved them on through is never stepped as well (#3042). A machine lost while its pilot waits is replaced as ever: the spare stands in its own hangar or bay (#3042). A player who cannot wait (on a tram or a lift, in another's car, falling on foot, a foe or a car in their hands) still gets the last hands for 2 s, then a let-go stick. A silent seat is kept 30 s. A held seat's player, and one whose page has yet to send a record, stand still and stop nobody (`stepWorld`'s `still`).*
   - *A player who leaves puts down what they held, in the hand or a Battloid's, and the car they had stands where it was (`leaveWorld`).*
   - *Left open: glass broken before a page came in is drawn whole there (the view of it draws what breaks, not what is broken; cars and poles are right, and buildings with their damage since #3986). A page behind its menu used to draw its own craft standing while the server flew it on; since #3029 it steps on (4.3).*

*Deferred here by the #1942 audit* (NET-4 / SIM-10 / NET-5, CMB-10, PRS-11, NET-9b). No path reached these before the first room that stepped a seat. *All done (#2434): the first two at the door, which has no `start`, `world` or act to let in.*
- A hosted room refuses the capture `StartStage`s (`store`, `hull`, `pilot`, `foes`, `holes`) as it refuses `PROBE_ACTS`. Their counts are uncapped: `holes: 1e9` loops in `stageHoles`.
- It also refuses `?aiedit` behaviour tables (read from localStorage, they swap rules mid-run).
- A design note is owed on sight `limits` and `cone` that depend on screen size (the page's lens and the DOM): the room builds the sight, so it needs a rule for each seat's screen. *The rule (`core/net/mp/roomSight`): a seat says its screen, not its sight. `Screen` is the lens (field of view, width over height) and the play area's edges, sent with `enter` and again when it changes; the room holds it to a screen that could be real (an aspect of 1:4 to 4:1). From that, the rules' cone and the machine as it stands it works out the limits, the play area's hold, the gun's arc and the reach, and holds the record's point to them. The cone is always the rules'. A stranger who lies about their screen gains at most the cone's own 35 and 30 degrees, which any wide screen has; one with no word of it is 16:9. The page's prediction makes its sight by the same function, from the same point.*
- The relay's `worldView` layout hash leaves out `lowPower`. *In it now, so the two-page test tells a phone's pavement from a desktop's. A shared world has one city for both, the full one: whether a phone can afford it is still to be measured.*

**Tests, written first**
- Units: snapshot deltas (`apply(delta(a, b), a)` equals `b`, for generated pairs); a keyframe after any delta chain equals the state; **a dropped delta is recovered within one snapshot**.
- Two-client harness, same seed and inputs, in **both clock modes**: both clients' views equal the server's world at every snapshot tick; the exact desync count is zero over 10,000 ticks on one engine.
- Prediction, over the whole pipe table: after the inputs stop and the pipe drains, the client's own state equals the server's exactly (your own record is sent whole); during play the error stays under a bound per pipe; a forced divergence (the test corrupts the client's state) is corrected within one snapshot; corrections never move the drawn craft more than a bound a frame.
- Time: **one client's hit-stop, MIA and hidden tab leave the hosted room's step rate unchanged**; a hidden tab's craft lets go of the stick.
- Server: a client's `start`, `world` and acts are refused by a hosted room; a client that stops sending waits where it is, and can be hit there (#3011); **a record with `speedBonus` set flies no faster**; **the sight's limits and cone are the room's, not the record's**.
- Single player on the Worker equals single player on the loopback (the golden), and with the toggle off the Worker is never built. *(Removed with the Worker, #2847.)*
- In play, the desync count is the count of snapshots whose error passed the tolerance: zero on one engine, and a forced 2 cm error counts one.
- **Budgets** (section 11, rule 6): bytes a second per client at 2 and 8 players as tests; a 20-step replay and the room's milliseconds a tick for 8 players in the budget file; phone frame time with 7 remote craft recorded on the perf trend.

### Phase 5: fight together

**Playable:** the waves come for everyone. Eight players, three waves and the boss, co-op.

**Switch:** none any more. David kept the co-op waves on 2026-12-26, in chat with Tower ([#3291](https://github.com/baldie/Robotech/issues/3291)): they are what everyone joins from the title. `?mpcoop=off` is the kill switch, back to the quiet shared worlds, which a page from before this also still gets.

**In it:** shared foes; multi-target AI (7.5); no friendly fire (7.4); per-player MIA with the simplest return (through the doors after the wave); owned machines and reserved spares in play; pickups and held items with holders; cutscenes that hold nobody, and no wave cut scenes (#1599); no Restart pass (#1597); teammates on the radar as white rings with a colour dot, tags white with a colour dot (#1552, #1592); positional sound for others; wave budget scaled by players for the three waves.

*Slice 1 done* (#3030): the title lists shared worlds of their own kind (`/worlds?shared=1&waves=1`), which the server steps with single player's three waves in them. Everybody comes in by the doors; no cut scenes, and the third wave's fall leaves the world running with no Victory until slice 5 (#3034) goes on from it. Between two snapshots a page moves each foe on as it was going (`core/net/mp/foeGlide`).

*Done in slice 2* (#3031): the foes choose among every player (`core/foes/targets`, 7.5), and their fire hurts whoever it reaches.

*Done in slice 3* (#3032): a player who goes down is held by the room until the wave is over (`core/net/mp/roomWorld`), whatever their page or connection does, and comes in again through the doors, the alarm heard by all. One who leaves while down and comes back in the same wave with their token is down still. After the stamp their view follows a teammate, a press the next one (`core/net/mp/watch`). With everybody down at once the world is lost (#1549): each page says so, and six seconds later the server closes it and the pages go back to the title.

*Done in slice 4* (#3033): whoever strikes the blow that finishes a building brings it down (`core/city/ruin` `Hurt.by`); under a player's, only they are hurt, and a teammate inside falls with it unharmed; under a foe's or the barrage's, everybody is. The barrage's rounds reach every player on the tick they land, on foot or in a Veritech (`core/players/world` `reaching`). A repair kit mends any damaged Veritech its holder stands by (`core/run` `mateToMend`), and both players hear it.

*Done in slice 5* (#3034): a wave's price grows by half for each player past the first (`core/waves/crowd`), counted as it breaks in, a held seat not among them; what more it buys is more of the wave's own mix. Past 6 foes at once (10 for five players or more, never fewer than single player's wave has) the rest wait outside (`Waves.reserve`) and one comes in, by the wave's own hole, for each that falls. The waves are endless from the first (`WaveTuning.onward`), so the HUD counts them ("WAVE 12"), the wave 3 boss's fall starts the countdown to wave 4, and `endless` and `quit` change nothing. The world list says the room's wave. The others' guns, feet and engines are heard from where they are (`core/audio/mates`), and the hull hits come from the world's seed and clock (`core/city/shipHits` `worldHits`).

*Left here by `stepWorld`* (#2429), *and done since* (#3033): until this phase the barrage's rounds hurt only the player who steps first in a tick; a building that comes down kills only the pilot whose step it falls in (`core/city/ruinSim`, `buildingDownAt`), whoever felled it. (A foe held by a Battloid whose pilot goes MIA is let go since #2424.)

*Deferred here by the #1942 audit* (CMB-2, CMB-3, PRS-3, CMB-8, OWN-7, ECO-4, ECO-5, OWN-13, OWN-15, OWN-16, ECO-6, SIM-13):
- The route lead's pacing reads `run.craft` (`stepLead`): a sixth "player" input beside `quarryOf`. *Done (#3031): the nearest player's.*
- Split `run.noise` into a per-player racket and one world list, with `who` on player noises. *Done (#3031): `Run.noise` is on its player's record, which says whose it is; `Run.worldNoise` is the world's.*
- `AlertEvent` and `LockEvent` carry a target player id. *Done (#3031): `player`, and only their page hears it (`heardBy`).*
- One barrage-harm path. *Done (#3033): the live path, `reckon`, for everybody; `caughtIn` is gone.* `beacon/barrage` `caughtIn` and `fellHarms` had no caller, and the live path also drains machines. **Decided (#1976 A): the barrage also damages a teammate's Veritech in its zone**, so the live path's machine drain stays and is kept for players too; the single path covers people on foot and every Veritech, with the same warning (section 7.4).
- The punch-in window cut holds nobody (it froze the whole world, `run.ts:1581`). *Done: a player in one is never the one whose step moves the world while another plays (#2429), and a world the waves come in plays none (#3030).*
- Ready is per player. *Done in core (#1688): `Run.ready` notes it, and `stepWorld` ends the countdown once everybody has said it. A held seat holds nobody up; a player still MIA does, for the seconds until they are back. So does one whose page is frozen or hidden with its connection open, until their seat is freed (30 s at most), and one in their menu: the countdown runs out by itself all the while, and a second's stall must not lose them their say (#3042).*
- The MIA gates in `advanceWaves`, `countdownLeft`, `endlessRun` and `quitRun` read one `death.mia`; each becomes a per-player or all-players rule. *Done in core (#2424, `core/run` `runLost`): the run is lost only when everybody is MIA. The return is `core/players/comeBack`, done by `stepWorld` (`broughtBack`): once the wave they were lost in is over and the MIA screen has been seen, one at a time through the doors, `ARRIVAL_GAP_MS` apart. What they held drops on the tick they are lost (`downed`), and `afterDeath` is taken at the return, with the bay (`bayAfterDeath`, #1688). The arrival's alarm for everybody, and a room's `enter` that gives an MIA player no new craft, came with #3032.*
- A held seat's machines cannot be targeted, and a freed seat removes them. *Done (#3031 `aroundOf`; the second half with `leaveWorld`, pinned by #3032).*
- At most one live machine per owner: an MIA return takes the waiting machine (#1774). *Done in core (#2424): up its hangar's lift if it waits below, else in through the doors in it, its hull and bars as they were but for bought missiles (#1688); a fresh one only if theirs was lost.*
- The spare bay seed (`spare.seed ^ clock`) gets a player term. *Done (#3032), and no spare comes up at a bay where another's still waits.*
- **Decided (#1976 A): nobody chooses at a shared Victory; the waves go on** (#1548). In a shared world the wave 3 boss's fall leads straight to wave 4 from the endless generator, and `endless` and `quit` from a client are ignored there. Single player keeps its choice.
- Ship-hit ambience (the SDF-1 hull hits, on `Math.random` and the page clock before) comes from the world's seed and clock. *Done (#3034).*
- **Decided (#1976 A): a player may use their repair kit on anyone's Veritech**, not only their own. *Done (#3033).*

**Tests, written first**
- Units: `quarriesOf` (on foot, parked, arriving and MIA players); target choice as a table (seen over heard, near over far, the commit bonus, the switch on being hit, the cap of four alerts, the squad spread); with one player every choice equals today's (golden); landing and bay placement avoid all players.
- Units: **a player's round passes through a teammate and hits the foe behind**; a player's blast harms no teammate; a backblast harms only its firer; a foe's round hits whichever player it reaches; **players bump softly outside U.N. Spacy grounds with no damage and pass through on them; nobody can be pinned in a doorway** (#1788, `core/net/mp/bump.test.ts`); **a building one player fells harms no other player on foot under it**, and one a foe fells harms whoever is under it; **a teammate's rounds pass through a car another player is driving**; a second player cannot take a car that has a driver.
- Units: **the barrage damages a teammate's Veritech in its zone**; **a kit repairs another player's Veritech**; **the wave 3 boss's fall in a shared world starts wave 4 with no choice, and a client's `endless` or `quit` changes nothing there**.
- Units: MIA holds one player and not the world; the return through the doors; a held item drops at MIA and on leaving; a pickup taken by one is gone for all.
- Two-client loopback: both see the same foe go down at the same tick, credited to the same player; a foe switches target between two scripted players as the table says.
- Simulated transport: a kill under 300 ms and jitter is counted once; a player who drops mid-fight is no longer a target after the hold; **a held seat is not a target and cannot be hit**; an arriving craft cannot be hit until its handover ends.
- `ai:bench` with 8 quarries, as a number in the PR.

### Phase 6: endless

**Playable:** a shared world that climbs, run shape C (#1548 B, #1549 C): endless, MIA back when the wave clears or after 45 s, everyone down at once ends the world.

**Switch:** `endless`, for shared worlds. **The generator itself is not built here**: it is built for single player first (#1590), where Victory offers "Go for high score (Endless wave)" or "Continue to next level" (#1554). This phase reuses it. The shared high-score board lives on the relay (#1589).

**Tests, written first**
- Units for the generator, **written with #1590 in single player**, not here: waves 1 to 3 are David's lineup exactly; **`budget(n + 1) > cost(wave n)` from wave 3 on**, and a wave spends its whole budget (a grunt costs 1, so nothing is ever left over; without this the first test passes on a generator that buys nothing); the budget table for waves 4 to 30 and 1 to 8 players; the purchase (never over budget, a boss on every fifth, seeded and repeatable); the alive cap and the reinforcement queue; the strength steps; supplies scaling; the later boss is not Miriya.
- Units for the run shape: out until the wave clears or 45 s; a solo MIA ends the world; all down ends it; a leaver is not down; **a rejoin in the same wave is still MIA**; **an idle seat is not counted in the budget or the alive cap and does not keep a world alive**; **the budget is recounted when a seat leaves**; a joiner's protoculture ticks; the world's wave is what the directory lists.
- Loopback: 30 waves of a scripted run stay deterministic (fingerprint).
- Server: a lost world closes, its players get the reason, a fresh world exists.

*Deferred here by the #1942 audit* (ECO-3): the active seat count (`rules.players`, fixed per run today) becomes world state.

### Phase 7: both zones

**Playable:** a shared world with players in space and in the city; fly from space into the city through the hull breach, past a friend still outside. One way only (#1555 C): there is no way back out.

**Switch:** `mpzones`, "Multiplayer: city and space together".

**In it:** two zones in one world; space rows in the list and the space arrival (a seeded spot, no ceremony); the zone filter; in through the hull breach (no exit through the wall doors, #1555 C); space's leash; a row's biome from where the players are; space waves if they survive the cut.

**Tests, written first**
- Units: the zone change keeps the player's record; **a player between zones is in exactly one zone at every tick, is no foe's target and is in nobody's snapshot twice**; the space arrival's spot (seeded, clear of the hull, 300 m from anyone); the leash; the row's biome and the joiner's zone; a player's snapshot holds no entity of the other zone.
- Two-client loopback: A in the city sees B enter through the doors; B, still in space, sees no city foe; neither sees the other while apart; each zone's foes target only its players.
- Simulated transport: a zone change over a slow pipe; a drop and reconnect mid-doors.

### Phase 8: harden and measure

**Playable:** a full world of eight on the free host, on phones.

**Switch:** none new; this is the phase that deletes switches.

**In it:** binary quantised snapshots if the measurements ask; the abuse limits reviewed against a written list; the server's own crash log; `CutList.md` and a `Decisions/` record for the whole thing. More regions is a card after this, not part of it.

**Tests, written first**
- Units: binary encode and decode round trip for generated views; a quantised pose is within its quantum; your own record survives unquantised.
- **The bandwidth check**: a scripted eight-player, ten-minute session on the harness; down and up bytes a second per client under the budget (10 and 3 KB/s). It runs in `ci`.
- **The soak** (nightly, not in the edit loop): eight scripted clients for an hour of sim time on the simulated pipe table; heap growth under a bound; coarse desync count zero; every press read once.
- **The abuse list, each a test**: a flood of messages closes the socket and the room keeps its rate; 4 KB plus one byte is refused; the ninth connection from an address; a join storm leaves the directory consistent; chat and `typing` floods are dropped; every refusal is counted.
- The whole earlier suite, run again on the binary encoding.

## 11. Test-first, as a rule

David's rule, made concrete. It applies to every PR that touches `src/core/net`, `src/server`, or any multiplayer code in core, render or ui.

1. **Write the test.** One behaviour, named in the issue's test list.
2. **Run it and read the failure.** It must fail **for the right reason**: the assertion about the missing behaviour, not a missing import, a typo or a timeout. A new module therefore starts as a typed stub that returns a wrong value, committed with its test, so the first failure is an assertion.
3. **Write the code** until it passes. Nothing beyond what the test asks.
4. **The PR body shows both runs**: the failing output (the test's name and its assertion message) from before the code, then the passing output. One pair per behaviour, or one block for a table of cases.
5. **A gate checks it, so nobody has to be trusted.** A pasted failing run proves nothing. So: a PR that touches `src/core/net`, `src/server` or other multiplayer code must contain **a test-only commit before any code commit** (stubs allowed). A script checks out that commit, runs the changed test files with Vitest's JSON reporter, and requires no collection or import error; then it requires the head to pass. **Every test case the PR adds must already be in the test-only commit and fail there on an assertion**: the reporter gives a result per test, so the script compares the head's new cases with that commit's. A case added later in the PR is refused unless the body names it with a reason (`Late test: <name>: <reason>`, for a case found while writing the code). One failing test does not cover twelve that never failed. It is one small script with its own tests, written first, in phase 1a's first PR. Where it runs, checked against the repo:
   - **Not beside the `Built by:` gate**, as the review proposed. That gate is "pure, plain Node ... the merge sweep runs it from a sparse checkout" (`tools/autonomy/review-gate.ts:17-18`): no packages, so no Vitest.
   - **Not as a new CI job**, as the review also proposed: that is an edit to `.github/workflows/`, which builders do not make.
   - **Inside `ci:fast`**, which has the packages, **only in CI on a PR's range** (or locally with a flag): a builder's edit loop does not pay for a fetch and a worktree. CI checks out with `fetch-depth: 2` (`ci.yml:54`), so the script fetches the PR's own commits itself (`git fetch --deepen`, to the merge base) and runs the earlier commit in a temporary worktree.
   - **"The PR's own commits"** means its non-merge commits since the merge base. `pr:refresh` merges `main` into a branch; a merge commit is neither test nor code and is skipped.
   - **A PR that adds no behaviour** (a move, a rename, most of phase 4a) has nothing that can fail first. It says so in one body line, `No new behaviour: <reason>`, as a bug PR says `No shot: <reason>`, and the gate then asks for the other proof instead: the pinned test it relies on (the golden) shown **red under a named one-line mutation**, in a commit of its own, then green with the mutation reverted. A pinning test that has never been seen to fail has not been shown to guard anything. The Opus reviewer checks the reason; the script checks the red and the green.
   - **What the gate cannot see** is whether an assertion failed for the *right* reason. That stays the reviewer's to read (`tools/autonomy/review-brief.md`), with the failing message in the PR body.
6. **Numbers have budgets, and the kind of number decides the kind of gate.** The review asked for every number to be a failing test with a threshold. That holds for the ones a machine counts the same way every time, and not for the ones a stopwatch reads on a shared runner:
   - **Bytes and counts are tests.** Snapshot bytes, bytes a second on a scripted session, steps replayed per correction, records per message: deterministic, asserted in `ci:fast` from the phase that introduces them.
   - **Milliseconds in node are a budget file**, as the first-play budget already is (`npm run budget`: "exits 1 when a number passes `tools/budget/first-play.json`"; `-- --update` takes today's numbers plus 10% and the PR says why, `tools/release/CLAUDE.md:16`). Room milliseconds a tick, `stepWorld` for 1 and 8, a 20-step replay: measured as a median over many runs, failed at twice the stored figure, so a doubling is caught and a noisy runner is not. Not a Vitest assertion in the edit loop: no `ci:fast` file may take more than a few seconds (`tools/ci/CLAUDE.md`), and the repo's other stopwatch, `ai:bench`, is kept out of `ci` for the same reason.
   - **Frame time on a phone is a trend**, on the perf harness, which is "a trend, never a gate" by its own rule (#1431).
   - A budget is set from the first measurement and only loosened in a PR that says why.
7. **A bug found in play** gets a failing test that reproduces it on the simulated transport before its fix.

The harness the phases share, built first in phase 1a (its own tests first):

- **`createSimTransport(options)`** in `src/core/net`: a `Transport` with a manual clock and a seed. Options: delay, jitter, drop, duplicate, reorder, stalls, a hard disconnect. WebSocket never drops or reorders (loss shows up as a stall, then a burst), so the stall cases model the real pipe and the drop cases prove the protocol does not lean on reliability it may lose later.
- **`createHarness({ players, pipes, seed, clock })`**: one room, N clients, each on its own simulated pipe, all on one manual clock. `clock: 'host'` ticks the room from the clock at 60 Hz (a hosted world); `clock: 'client'` ticks it when its one client sends (single player today). The two-client suites run in host mode and the single-player suites in both, because the client-clocked mode is the one that could regress unseen.
- **A seeded message fuzzer** in core for the wire check: no new dependency. Scripts of input (`script(seed, n)`, as `net.test.ts` has) drive the clients. It exposes the server's world, each client's view and each client's own predicted state at any tick.
- **Assertions that come with it**: `expectConverged` (after the pipes drain, every client equals the server), `expectContinuous` (no drawn pose steps more than a bound), `expectNoLostPresses`, `expectFingerprint`.
- **No real time, no real sockets** in any of that. A 10,000-tick lossy session runs in the edit loop. The few real-socket tests use `ws` on an ephemeral port and are tagged so `ci:fast` can keep them quick.
- **Test names say the rule**, as the repo's do: "the ninth join is refused", "a press is read once through a stalled pipe".

What stays outside tests, and is said so: whether it feels good. Hit timing, the correction's ease, how a crowd of foes reads, whether the wake-up wait is tolerable: those are David's, by playing (constitution §6, §7).

## 12. Risks, and what I assumed

### Risks

| Risk | How it bites | What the design does | What is left |
|---|---|---|---|
| **Cheating** | Speed, teleport, infinite ammo, killing everything | From phase 4b the server takes only what the hands did (no `speedBonus`, no client sight limits, no `warp`, clamped axes), one step a tick; it refuses `start`, `world` and acts; the wire check is deep and fuzzed | **Phases 1 to 3 trust each client about its own pose** (the relay): a cheat there can only misplace itself. An aim bot is undetectable and not worth fighting for friends with a link. A player can still read the whole snapshot. |
| **CPU** | A player is some 50 ms of CPU a second and the cost is per player: a full world is about 400 ms, and a correction's replay is 14 ms on a desktop | The relay needs none; phase 4a measures `stepWorld` before the stepping host is chosen; budgets from the phase that introduces each number | Nine tenths of the step is the player's Guardian kit. Until someone profiles it, one shared core holds two full worlds and a phone cannot afford a replay. This is the plan's second largest risk after the split. |
| **Denial** | A script fills every world, or floods a room | Per-address caps (on the forwarded address), payload and rate caps, the room cap, idle kicks | A free tier cannot absorb a real attack. The answer is that single player does not care. |
| **Desync** | A client's world drifts from the server's | The server is the only truth; prediction is corrected every snapshot; a fingerprint counts mismatches; the simulated-pipe tests | Cross-engine float differences make small corrections normal. If they are visible on Safari, the correction's ease is the tuning point. |
| **The split breaks single player** | 5,400 lines of `run.ts` change shape | The golden, pinned first; small PRs; one deliberate re-pin with shots | The largest schedule risk in the plan. It is why the tracer and the join flow come first. |
| **Breakables in core** | Hundreds of objects join the sim and the snapshot | Events plus a join-time list, never per-tick state | Unmeasured. If a phone's prediction cannot afford it, small props become view-only in shared worlds and stop blocking anything. |
| **Phones** | Seven more craft; a socket on mobile data; a small screen for a list and a chat | Low-power models for others; the perf harness in phase 1; quick phrases; 44 px rows | A hero craft is some 47 materials (17 in low power). Seven of them may be too many draws; a merged, single-material far model may be needed. Phase 1 finds out. |
| **Free tier** | Sleep, restarts, egress caps, changed terms | "Waking up…" as a state; restart ends worlds cleanly; a container that runs anywhere; the bandwidth budget as a test | Terms changed twice this year on two of the hosts. Expect to move once. |
| **Griefing** | Names, chat, blocking, stealing, dropping a building on someone, shooting their car, padding the wave, hiding to keep a world alive | The filter and limits; look-alike names numbered; players bump only softly (no damage, never a shove, nobody pinned in a door) and pass through on U.N. Spacy grounds (David, #1788: "Yes they should but no damage to prevent griefing - just to make the world feel a bit more real. To prevent door blocking it should be a soft collision so you can squeeze by"); machines and driven cars owned; spares reserved; a felled building harms only its feller; only active seats count; a rejoin keeps its MIA; mute | A friend's link can be shared onward. There is no kick and no ban; if it is ever needed it is a card. |
| **Version skew** | An open tab against a newer server | `refused: version`, "Reload to update" | A server deploy drops every world. Deploys should avoid the evenings people play. |
| **TCP stalls** | One lost packet holds everything behind it | Interpolation buffer that grows; extrapolation with a cap | On bad mobile data it will rubber-band. An unreliable pipe is the non-goal to revisit. |
| **Scope** | Eight phases is a lot beside "protect momentum" | Each phase is playable and stops cleanly; endless can ship alone | David can stop after any phase and still have something. |
| **Canon decay** | A lobby, colours and chat pull toward "a generic mech game" | The way in is the SDF-1's doors and alarm; later bosses stay Zentraedi aces in the right colours; no named pilots | Player colours on a VF-1 are not a canon livery. I think that is fine and have said so; David may not. |

### What I assumed (constitution §2: every delegated decision comes back with its assumptions)

1. **One process, one region**, as David wrote. Nothing here blocks more later.
2. **A world's wave is the city's wave.** Space has none until phase 7.
3. **A row's biome is where most of the world's players are**, and a joiner arrives there.
4. **Players bump softly, with no damage, outside U.N. Spacy grounds, and pass through each other on them.** Was "players do not collide with each other"; David overrode it on 2026-12-16 (#1788): "Yes they should but no damage to prevent griefing - just to make the world feel a bit more real. To prevent door blocking it should be a soft collision so you can squeeze by".
5. **A hosted world ignores sim switches** from a player's link; view switches still work.
6. **Chat is English and unmoderated beyond the filter.**
7. **The seat hold is 30 s (120 s after a hidden page), the idle limit 3 minutes, a seat is inactive after 20 s without input, fresh means wave 5 or lower, the far-name fade is 150 to 600 m.** All single constants.
8. **Remote players use the low-power craft model** on every device until phase 1's numbers say a desktop can afford more.
9. **The server is deployed by the host's own link to the repository or by David's hand.** No workflow is added or edited by this plan.
10. **I did not verify the hosts' terms on their own pages**, and I did not open the pilot's atlas or the craft's textures; the red's inventory is from the glTF's JSON.
11. **The measured figures are from throwaway tests**, the reviewer's and then mine (the table at the top), both deleted. They are one scripted device on one seed on a shared Xeon: good for the order of magnitude and for where the time goes, not for a budget. The kept measurements are phase 1b's and 4a's.
12. **The test-first gate runs inside `ci:fast` and fetches the commits it needs.** If a shallow checkout cannot be deepened from inside the job, the gate needs a workflow change, and that is Tower's or David's to make, not a builder's.
13. **The title asks the server for the world list after the page is loaded and idle**, then every 3 s while the title shows. His answer on #1546 (a row of world buttons showing players, biome, ping and wave) needs it. A single-player visit therefore touches the game server, sends nothing about the player, and never waits for the answer.
14. **Names are Latin, Greek or Cyrillic letters, digits and spaces.** Anything else is removed, so a name written wholly in another script becomes "Pilot". Enough for the friends this is for; a wider table is a later change to one data file.
15. **A building a foe brings down still kills whoever is under it**; only a player's own demolition is limited to that player.

Added with call 1's answer (#1546): Tower's assumptions on #1579, which David may correct.

16. **A small "MULTIPLAYER · N playing" heading sits over the row**; there is no separate Multiplayer button.
17. **With the server unreachable or no worlds, the row is one quiet line** ("Multiplayer offline" / "No worlds yet"); single player is never delayed.
18. **On a phone the world buttons wrap under the launch line**, at most four visible and the rest scrolled.
19. **Keyboard: Space still launches single player; Tab reaches each world button.**
20. **Restart pass never shows in a shared world** (David, 2026-12-15, #1597), on an unlocked device or not. `restartShown` in `src/core/devDevice.ts` takes `multiplayer`, today the tracer's `?mptabs=on`; each phase that adds a shared world passes its own mode there.

## 13. Calls for David (all answered)

One choice each, for the decision cards. My pick is marked. **All ten are answered**; each verdict is recorded under its call, and the sections it changes are already edited to match (#1579). The first draft had seven; the review showed three of them held two choices each, and found one more.

**1. The title screen** (blocking: it changes the first screen; `taste:ui`). The card's mock-ups were in 6.1, now replaced by the decided one.
- **A.** Two equal buttons, Single player and Multiplayer, replacing "Click or press Space to launch". Space and Enter still launch single player.
- **B.** The launch line stays where it is, now reading "SINGLE PLAYER · press Space to launch", with one smaller Multiplayer button under it. Both are offered by name. **(my pick: a friend's first ten seconds stay what they are)**
- **C.** No change to the title; Multiplayer lives in the menu. This drops David's "the loading screen offers Single player or Multiplayer".
- **Decided (#1546, David 2026-12-15): none as drawn.** "It should be single player as it is today and a row of multiplayer buttons below. Each button shows # of players, biome, ping, wave etc". Single player is unchanged; each world is its own button; choosing one opens the name and colour window. Sections 6.1, 6.2 and phase 2.

**2. The relay's host, for phases 1b to 3** (blocking: hosting, and for A a card on file). Section 9; provider figures to be re-checked on their own pages first. The room in these phases relays and steps nothing, so CPU is not the question here. The host that steps worlds is a later card, after phase 4a's measurement.
- **A.** Fly.io's Free plan: always on, and the likeliest to be kept at phase 4. Needs David's card now; no hard cap.
- **B.** Render's free web service: no card, cannot bill. It sleeps: the first friend in waits about a minute. **(my pick: it costs nothing and risks nothing while the server is only a relay, and the container moves)**
- **C.** Oracle's Always Free VM: the most CPU, and a server to look after.
- **D.** No host yet: two windows on one machine and a local server until the phase 4a card. Nobody outside David's desk plays before then.
- **Decided (#1547; built in #1586): Google Cloud Run**, not a row on the card: project `robotech-relay`, maximum instances 1, minimum instances 0, request timeout 60 minutes, a budget alert. The Fly.io, Render, Koyeb, Cloudflare and Oracle figures moved to "considered" (section 9.2). The deploy script prints its command only, until the credentials card (David's) is answered. Sections 9.1 and phase 1b.

**3. How long a shared world runs.** Section 8.1.
- **A.** Three waves and Victory, as single player. The world list then shows waves 1 to 3 only.
- **B.** Endless: waves climb for as long as anyone is alive in it. **(my pick)**
- **Decided: B** (#1548). It reuses the endless generator built for single player in #1590. Sections 8.1 and phase 6.

**4. What MIA means in a shared world.** Section 8.2.
- **A.** Back in ten seconds, always. Nobody is ever out; a world ends only when empty.
- **B.** Back when the wave is cleared (or after 45 s). A world ends only when empty.
- **C.** As B, and everyone down at once ends the world. **(my pick)**
- **Decided: C** (#1549): back when the wave is cleared or after 45 s; a world ends only when empty, and everyone down at once ends the world. Sections 8.1, 8.2 and phase 6.

**5. The pilot's colour** (blocking: it edits a `Canon.md` fact about the pilot; `taste:colour-lighting`). By Canon the pilot has an orange helmet stripe and no red.
- **A.** The helmet stripe takes the player's colour (orange stays single player's and the red player's). **(my pick)**
- **B.** The pilot is the same for everyone; the name tells them apart. This departs from David's "the pilot (on foot) and their Veritech".
- **Decided: A** (#1550): the helmet stripe takes the player's colour, built in #1578. Section 7.1.

**6. The Veritech's colour** (`taste:colour-lighting`). Section 7.1.
- **A.** Everything red, the UN Spacy kite included.
- **B.** The red trim and panels; the kite stays red on every craft. **(my pick, and it departs from David's "every red part": the kite is the service's mark, which is why I ask)**
- **Decided: A** (#1551): everything red, the kite included. Section 7.1.

**7. Teammates on the HUD and radar** (`taste:ui`). One card, because one rule decides both: David's "red there means an enemy" (#1138), and one player is red.
- **A.** Name tags and radar marks in each player's own colour, red included.
- **B.** Tags and marks in one HUD colour for every teammate, with a small swatch of the player's colour beside the name. **(my pick: it keeps #1138 and still says who is who)**
- **C.** As B, with no swatch: the Veritech's paint is the only place the colour shows.
- **Decided (#1552, David 2026-12-15), close to B:** on the radar, players are white rings with their colour as a centre dot; name tags are white with a colour dot beside them (#1592). Off-screen enemy darts go red (#1591). Sections 7.3, 7.4 and phase 5.

**8. Hit-stop and MIA slow motion** (`taste:pacing`; it touches feel). Today the page freezes or slows the whole sim for them. A shared world cannot stop for one player.
- **A.** In a shared world they become a view effect on that player's own screen (a held frame, a slowed camera) while the world runs on. Single player keeps them exactly as they are. **(my pick: nothing he has felt changes)**
- **B.** They become view effects everywhere, single player included: one behaviour, and single player's feel changes.
- **C.** A shared world has neither.
- **Decided: B** (#1553): screen-only everywhere; the single-player change is #1604. Sections 7.4 and phase 4a.

  **Answered B** (#1553; built in #1604), and the rule it sets for every mode: **the sim never holds or slows for one player's screen.** Hit-stop holds the last frame drawn (and the VFX) on that player's screen for its 50 ms while the sim steps on at 60 Hz, then the camera eases back onto the sim over about four frames. MIA's slow motion is the effects' clock (`miaFxClock`), the frame's own delta (`miaFxScale`) and the camera on that screen; the run's clock runs at full rate under it, so `MIA_TIMELINE` and `DEATH.promptMs` are real ms. Nothing in `src/core` scales or holds the step for a screen effect. (The single-player run still freezes on the killing blow: that is the death rule, and card 4 decides what MIA means in a shared world.)

**9. Endless waves in single player.** Section 8.4.
- **A.** Shared worlds only.
- **B.** Also in single player, as Options > Experimental > Endless waves; three waves and Victory stay the default. **(my pick)**
- **C.** Single player offers "Keep fighting?" after Victory.
- **Decided (#1554, David 2026-12-15), a form of C:** single-player Victory offers "Go for high score (Endless wave)" or "Continue to next level", the next level being the next biome. The generator is built for single player first (#1590), not in phase 6; the shared high-score board lives on the relay (#1589). Sections 8.4 and phase 6.

**10. Leaving the city for space in a shared world.** Section 7.2. Invented; David said players "move between them freely" and did not say how.
- **A.** Fly at the wall doors as a Fighter: they open, you leave, and you are outside the hull. **(my pick: the arrival, backwards)**
- **B.** A row in the pause menu, "Go to space", with a short fade.
- **C.** One way only, as today: space to city. This drops "move between them freely".
- **Decided: C** (#1555): no wall-door exit, no "Go to space" row. Sections 7.2 and phase 7.

Not on a card, because they follow from a card or are cheap to undo: the six quick phrases, the generator's three numbers, the hold, idle and inactive times. Each is one constant, named in section 12.

Not on a card **yet**, because it cannot be answered yet: the host that steps worlds. It is filed after phase 4a with `stepWorld`'s milliseconds for 1 and 8 players and the bytes a second, one choice, blocking.

Decided in chat, not on a card: **no wave cut scenes in multiplayer** (David, 2026-12-15, #1599). A shared world sets `cutScenes: false` in its rules; core asks `playsCutScenes` (guardian/windowCut) and, for the raid, `raidCut` (core/waves/raid), the one check the raid's cut scene asks in core and in the view. The wave arrives exactly as in single player (same holes, flight, timing and core events, so the alarm, the blast and the touchdowns still sound; a foe that touched down stands on the street till the scene's timeline ends, as under the cut, but one already in play, such as the boss levelled out, is not frozen for the others); only the held stick, the camera, the letterbox, the boss's zoom (#1598) and the hidden HUD are skipped, and the wave HUD and its sound mark the wave. Single player keeps every cut scene. Section 7.4.

## 14. Adversarial review: disposition

The review (Opus, run `adv-1533`, [its comment](https://github.com/baldie/Robotech/pull/1533#issuecomment-7727954989)) made 25 findings. Every file and line it cites was opened at this branch's head, and its two measurements were re-run (the table at the top). **Revised** means the spec changed as the finding asked. **Part** means some of it was taken and some rebutted, with the evidence. Nothing was rebutted whole: every finding found something real.

| # | Finding | Checked against | Disposition | Where |
|---|---|---|---|---|
| 1 | A seat is 1.46 ms a step; a tenth of a core cannot run two; a 30 Hz room is the same CPU or another sim; no egress column | `run.ts:4612` and `loop.ts:15` hold. Re-measured: 1.10 to 1.37 ms. Render's outbound allowance could not be checked (this session cannot reach `render.com`) | **Part.** Revised: the host pick and the 30 Hz fallback are gone; CPU and egress rows added; the egress point is carried as unchecked. Rebutted: "room step time for N seats, as a phase 1 test". Phase 1's room is a relay and steps nothing, and a run per seat is N times a number measured twice. Nine tenths of the step is the player's own, so the deciding number is `stepWorld` for 8, which first exists in phase 4a. The host call is split to match: the relay's host now, the stepping host after 4a | 4.8, 9, phases 1b and 4a, call 2 |
| 2 | `speedBonus` and the sight's limits and cone are client-set on the wire; the axes are unclamped; the wire check is shallow | `intent.ts:11`, `run.ts:4619-4625`, `arcade.ts:17-26`, `aim.ts:94-101`, `run.ts:4902, 4930`, `port.ts:62-63` all hold. Measured: `speedBonus: 50` flies 14,517 m/s against 297 | **Revised, and widened.** The record carries only what the hands did; clamps at the door. The review missed the worse one: `FootIntent.warp` is a teleport on the same record (`pilot.ts:173-177`, `run.ts:5207-5209`), with `ride` and `taken`. They leave the wire too, and a test fails on any new intent field until it is sorted | 3.2, 4.4, phases 1a and 4a |
| 3 | Phase 1's "client equals server" cannot pass: acts, time, `lowPower` and starts diverge | `acts.ts:21`, `main.ts:3380`, `main.ts:762-767`, `rules.ts:171`, `main.ts:3233-3254`, `main.ts:1431` hold. Its `death.ts:80-81` is `src/core/death/death.ts:80-81` | **Revised.** Phase 1's room is a relay and claims no equality. Added on checking: each page's run is a city visit with the waves off while the room relays, or each player fights a private wave | Phase 1a |
| 4 | Protoculture pickups and the page's hit-stop and slow motion are client-only rules the audit missed | `main.ts:762-767` holds; `collectProtoculture(run, rules)` takes no id at all (`run.ts:3980`) | **Revised.** Both in the audit; protoculture named in 4a item 3; open call 8 | 3.2, 3.10, 4a, call 8 |
| 5 | A felled building, a shot car and shared vehicles let one player hurt another | `worldStep.ts:177-188` and `run.ts:1516-1549` hold | **Revised.** Rules and tests; the golden's scripts cover driving, the tram, the lift and the cassette. Added: a building a foe fells still harms whoever is under it | 7.4, phases 4a and 5 |
| 6 | A fingerprint of the run cannot survive the split; `Infinity` is already handled; an exact hash is useless across engines, so hash a coarse quantisation | `fingerprint.ts:8-17` holds (`String(v)` at `:10`) | **Part.** Revised: the golden is a projection. Rebutted: the coarse hash. Rounding then hashing has no tolerance: 0.49999 and 0.50001 cm round to 0 and 1 and hash apart. The in-play count is the number of reconciliations whose measured error passes a tolerance; no second hash | 4.2, 4.7, phases 4a and 4b |
| 7 | "No switch" covered more than the split; the Worker doubles the city on a phone | Decision 0019's phone line holds; `cityRules.test.ts:458` holds, and the build measured 1.3 to 2.6 s here, worse than its comment | **Revised.** 4a the split with no switch; 4b behind `netpipe`, loopback the default until a real-phone measurement | Phases 4a, 4b |
| 8 | Deltas assumed a reliable pipe while the tests dropped packets | The spec's own text | **Revised.** Deltas against the acknowledged snapshot; a dropped-delta test | 4.5, phase 4b |
| 9 | 60 records a second is ten times the up budget; "two a tick" was ambiguous | `messages.ts:41-60`: a record is a full intent, a foot intent and a `Sight` | **Part.** Revised: batched; the room never steps a seat twice a tick; skipped presses latch. Narrowed: "re-send the last unacked records" in every message. On a WebSocket nothing is lost, so the repeat is cost with no gain; it is on for pipes that can lose, and once after a reconnect | 4.3, phase 1a |
| 10 | Replay cost; the real snapshot size; the shared missile pool blocks rollback | `run.ts:798-803` holds. Re-measured: 16.7 KB a step, 34.9 KB while the arrival is held | **Revised, and it is worse than the review said.** `stepPlayer` cannot be assumed cheap: 0.78 of 0.87 ms is the player's own kit. The first predicting PR has to bring that down or avoid the replay on phones | 4.5, 4.7, 12 |
| 11 | Phase 1 too big, and unplayable without a terminal; use two tabs and a SharedWorker | `main.ts:3233` and `main.ts:3025-3031, 3080` | **Part.** Revised: 1a is a room in the browser, 1b the Node host, the recolour its own piece. Corrected: not two tabs. A hidden tab's loop returns at once and a blurred window lets go of the stick, so it is two windows and one pilot at a time, and the spec now says so | Phases 1a, 1b |
| 12 | Six values of one `mp=` word cannot stack | `experiments.ts:60-70`: a `choice()` holds one value | **Revised.** One `toggle()` a phase | 10 |
| 13 | A per-IP cap of 3; held seats against closing worlds; a held craft dying; a short hold on phones | The spec's own text | **Revised, with one hole closed.** Cap of 8, empty excludes held seats, a held craft is untouchable, 120 s after a hidden page. The cap as the review wrote it would count the host's proxy as one address and seat eight players on the whole server: it counts the forwarded address, and nothing when there is none | 4.8, 5, 6.3, phases 1b and 2 |
| 14 | The wave budget made wave 4 easier than wave 3 | Arithmetic: wave 3 costs 16; the first draft's `9 + 2 × (n − 3)` gave wave 4 eleven | **Revised.** `budget(n) = 16 + 3 × (n − 3)`. Added: a wave spends its whole budget, or the review's test passes on a generator that buys nothing | 8.3, phase 6 |
| 15 | "Griefing: none" was false for the endless run | The spec's own text | **Revised.** Active seats only; recount on leave; a rejoin keeps its MIA | 8.1, 8.2, phase 6 |
| 16 | A space room's wave meant nothing before phase 7 | The audit's 3.4 | **Revised.** City worlds only through phase 6. David's "anyone in any biome" is kept, and arrives with phase 7 | 5, 10 |
| 17 | A join could fail over a colour | The spec's own text | **Revised.** Never refused; the lowest free colour, reported | 6.2, 7.1, phase 2 |
| 18 | Look-alike names; the burst; `renamed`; `typing` | Ran it: `'Rіck'.normalize('NFKC') === 'Rick'` is false | **Revised.** A skeleton compare; burst of two; no rename; `typing` on edges. The script limit is now assumption 14 | 7.3, 12 |
| 19 | Call 1's options bent the requirement; the count fetch touches a server on every visit | #1527: "The loading screen offers Single player or Multiplayer" and "shows how many people are playing now" | **Part.** Revised: B names Single player; the fetch waits for idle and is said out loud. Rebutted: dropping option C. Refusing it is David's; it stays, marked as dropping his requirement. The fetch itself is not a choice on the card: his requirement asks for the count on the first screen | 6.1, 12, call 1 |
| 20 | Calls 3, 4 and 5 each held two choices; 7C drops a requirement | #1527: one choice per card | **Part.** Revised: ten calls, one choice each; the old 7C (now 10C) marked. Rebutted: splitting name tags from radar marks. One verdict decides both, "the one enemy colour on the radar and the HUD" (`Taste.md:256`, #1138), so call 7 is one choice. Found on checking: my first revision had hung a second question on call 1 (the count); removed | 13 |
| 21 | Test-first was self-reported; make it a gate beside `Built by:`, as a CI job | `review-gate.ts:17-18`: that gate runs with no packages from a sparse checkout. `ci.yml:54`: `fetch-depth: 2`. Builders may not edit workflows | **Part.** Revised: a gate, a test-only commit first, an assertion failure required, stubs for new modules. Rebutted: where. It cannot sit beside the `Built by:` gate (no Vitest there) or be a new CI job (a workflow edit). It runs inside `ci:fast` and fetches its own commits. Added: merge commits are skipped, and a no-behaviour PR proves its pinning test red under a named mutation | 11 |
| 22 | The queue shipped in phase 1 but met the full pipe table in phase 4 | The spec's own phases | **Revised.** The whole table in phase 1a | Phase 1a |
| 23 | Missing cases | `main.ts:3025-3031, 3080-3082` for the hidden tab | **Revised.** Hidden tab, iOS backgrounding, fuzzing, origins, held seats, zone change; phase 8's tests listed. The foe-facing ones ("not a target", "cannot be hit") moved from phase 2 to phase 5: under a relay there is no foe to test them with | Phases 2, 4b, 5, 7, 8 |
| 24 | Performance numbers failed nothing: make each a failing test with a threshold | `tools/release/CLAUDE.md:14` (perf is "a trend, never a gate"), `:16` (the first-play budget file), `tools/ci/CLAUDE.md` (no `ci:fast` file over a few seconds), `ai:bench` "not in `ci`" | **Part.** Revised: bytes and counts are tests in `ci:fast`. Rebutted for stopwatch numbers: a millisecond assertion on a shared runner flakes or is set too loose to mean anything. They get a budget file failed at twice the stored figure, as `npm run budget` works today, and phone frame time stays a trend | 11 |
| 25 | The harness had one clock mode | `server.ts:76-83`: the local server steps when its client sends | **Revised.** `clock: 'host' \| 'client'`; single player run in both | 11 |

**Found while checking, in neither the first draft nor the review**

1. `FootIntent.warp`, `ride` and `taken` are on the wire: a teleport (finding 2's row).
2. The step's cost is the player's, not the world's: 0.09 ms with the player's Guardian kit off against 0.87 with it. A shared world does not get cheaper per seat, and a prediction replay is not cheap either (4.7, 4.8, the CPU risk).
3. "Two tabs" cannot be played: `document.hidden` and `blur` (phase 1a).
4. A per-address cap behind a proxy caps the whole server (4.8).
5. The relay phases need the waves off on each page, and phase 2's door and queue state needs an owner while there is no shared sim (phases 1a, 2).
6. A characterisation test, the golden above all, passes the first time it is run. Test-first for it means seeing it fail under a mutation (11, rule 5).

**David's requirements and answers on #1527 are unchanged by either pass.** Two are phased, not dropped: both biomes (phase 7) and a switch for every phase (4a has none, because a switch there would be the second sim he ruled out; its guard is the golden).
