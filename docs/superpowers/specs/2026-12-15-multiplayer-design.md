# Multiplayer: audit, design and phased plan

Date: 2026-12-15. Issue [#1527](https://github.com/baldie/Robotech/issues/1527). Written by a Tower cloud builder on Claude Fable 5.2 (run `ov-1527`), as David asked: "dispatch a fable level model and have it write up a spec on how we should approach multiplayer. It should audit the existing system and put together a plan that has multiple phases."

Read from the code at `0d41174` (the audited files are unchanged at `3348511`, the branch point). It is a spec: no game code is in this PR. An Opus reviewer attacks it next (#1527, step 2), so every place I am guessing says so.

How the audit was made: I read `src/core/net`, `core/loop.ts`, Decision 0019, #835 and the plan myself. Three read-only audit passes read `run.ts`, `main.ts`, the render side, the arrival, the waves, `Canon.md` and `Taste.md`; I spot-checked twenty of their citations against the files and found none wrong. Nothing was run: sizes and frame costs below are estimates until a phase measures them.

## 0. The short version

- **The seam is real, the second seat is not.** #835 gave the game one protocol, one server module and a pluggable pipe. But the server holds one run, the run holds one player, the client waits for each reply on the same thread, and the snapshot is the whole run every tick. The Worker pipe exists and is not used by the game.
- **Multiplayer is three pieces of work, not one.** (1) A hosted server with rooms, a join protocol and a client that no longer waits. (2) Splitting `Run` into a world and its players, so one `stepRun` steps several. (3) Everything a player sees of the others: models, colours, names, chat, the list.
- **Phase 1 is deliberately a stepping stone.** Two browsers see each other fly in the city, with names and colours, before the split in (2) exists. It does that by giving each player their own run on the server and relaying poses. Everything outside the server's room interior is kept; the interior is replaced in phase 4. I say so up front because the reviewer should attack it (section 10, phase 1).
- **Single player never depends on the server.** The Multiplayer button asks the server; the Single player button does not, and the page never waits on the network to start.
- **My recommendation for the run** (David asked me to propose): a shared world is **endless**, waves climb for as long as anyone is alive in it, a player who goes MIA comes back at the next wave, and the world ends when everyone is down at once. Single player gets the same endless mode as an Experimental toggle and keeps David's three waves and Victory as the default (section 8).
- **Seven open calls for David**, section 13. Two are blocking: the title screen's buttons and the host.

## 1. Intent and David's requirements

His words, from #1527, kept verbatim where they are his.

**Colour**
- "Each joining player gets a colour: the first five in order are **red, blue, green, yellow, purple**. After five, generate colours at random. They should be distinct from those already in play (spec's call how)."
- "Single player is red-based today. Every red part of the player's texture is recoloured to the player's colour, on **the pilot (on foot) and their Veritech in every mode**. Parked and spare Veritechs keep today's red until claimed."

**Title and join**
- "The loading screen offers **Single player** or **Multiplayer**. The Multiplayer button shows **how many people are playing now, across all worlds**."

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
| The player's | `craft`, `craftBefore`, `mode`, `gear`, `boost`, `wheels`, `intro`, `autopilot`, `arrival`, `shield`, `death`, `alarmAt`, `gun`, `missiles`, `meters`, `foot`, `footBefore`, `drive`, `tramRide`, `look`, `hangar`, `noise` | Become one record per player. |
| The world's | `clock`, `lead`, `waves`, `raid`, `supplies`, `broken`, `cars`, `smashed`, `carStrikes`, `spacy`, `cassette`, `beacon`, `repair`, `hand` | Stay on the world. The held items (`cassette`, `beacon`, `repair.toolkit`) are world objects with one holder each, and need a holder id. |
| Mixed | `mission` (the space chase: one `player` position for the portal test, a route built from the player's pose, `sequencer.ts:76-99, 449-520`) | Single-player shaped. Section 7.2. |

What follows from that:

- **`stepRun(run, input, rules)`** takes one input (`run.ts:1348`). `stepReads` (`:1336-1346`) tells the one client what to sample from the one run.
- **Death and victory freeze the whole world** (`run.ts:1350-1351`). So do the raid cutscene (`:1353`), the Destroid cutscene (`:1355-1357`) and the cassette. In a shared world none of these may stop anyone else.
- **The parked machine and the spare are the same record as the craft.** While the pilot is out, `run.craft` is the parked machine (`run.ts:814-818`); `raiseSpare` overwrites `run.craft` at a bay (`:3651-3711`). There is never a second Veritech in the world, so "another player's Veritech" and "spares keep today's red until claimed" have no data to stand on yet.
- **Damage has a single victim.** `Victim` is `foe | intruder | machine | pilot` (`run.ts:3294-3298`), the last two with no id. Foe fire is resolved by nearness to the one craft or pilot (`reckon`, `:3516-3584`). Projectiles carry no owner (`missile.ts:97-122`, `gun.ts:96-105`).
- **Friendly fire cannot happen today**, by construction: a player's rounds can only land on the target handed to `stepGun` and `stepMissiles`. One self-harm path exists, a dumbfire's backblast on its own firer (`run.ts:3857-3897`).
- **`RunStep` is not an event list.** It is some two dozen optional bags (`run.ts:953-1137`). Only the foes' `BodyEvent` is a typed union carrying who and where (`src/core/body/events.ts:17-27, 95-105`). The player's events (`gun`, `missiles`, `foot`, `hit`, `death`, `alarm`) carry no actor and often no position; the page fills in "the player" (`main.ts:3546-3549`, `:3328-3330`).
- **Foe ids are slot indices**, and an escort is promoted to lead when the lead falls. An index is not a stable id for a delta or an event.
- **Some of the world is not in the run at all.** Breakables, glass and falling buildings are mutable objects made by render kits (`src/render/city/breakablesView.ts:171`, `ruinView.ts:168`, `glassView.ts:636`), stepped by the page (`main.ts:2221-2262`), reaching the sim as that client's acts (`acts.ts:17-25`). Two clients would each knock down their own city. This is the largest hidden cost in the whole plan.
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

Two of David's verdicts bind here. **Red on the radar and the HUD is for enemies only** (Taste #1138: "that color should only be for enemies"). And marks over the scene stay bare and ink-outlined (#469). Both matter for a red player's name tag (open call 5).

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

**The pilot.** The default pilot is David's TRELLIS model: one primitive on one 1024 atlas (`assets/source/pilot-trellis/README.md`), with no slots. `Canon.md:679-688` describes the pilot as "an off-white flight suit with navy panels, a white helmet with an orange stripe": by that description the pilot has no red, only the orange stripe. The older pilot (`?pilot=old`) does have `accent` and `squadron` slots tinted by a uniform, written "so a player's colours can go on them when there is multiplayer" (`src/render/city/pilotGeometry.ts:5-10`, `pilotView.ts:132`), but it is not the default. I did not open the atlas; phase 2 must look before it recolours anything (open call 4).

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
- The world's breakables: owned by one client's render kits.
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

- **Single player is a world with one player.** There is no single-player `Run` beside it. That is the whole point of Decision 0019, and it is why the split is a refactor of `run.ts` and not a new file next to it.
- **Machines become records of their own.** A player flies one, parks one, loses one; a spare is a machine `reservedFor` a player until they board it. This is what makes "no entering another player's Veritech" a one-line rule (`canBoard` checks the owner) and "spares keep today's red until claimed" drawable.
- **Stable ids.** Players, machines and foes get ids that survive promotion and reordering. Events name their actor by id.
- **Events become one typed list**, each with `who` and `at`, as `BodyEvent` is today and as the #835 plan already intends. The page decides what is local feedback (my gun kicks my camera) by comparing `who` with its own id.
- **Per-player freezes.** MIA holds that player's view, not the world. Cutscenes that take control (the raid, the Destroid, the cassette) become per-player or lose their hold in a shared world (section 7.4).
- **Hidden state moves in.** The supply seed's position, the missile pool and anything else a snapshot must carry become fields. The breakables, glass and ruins move from render kits into core state stepped by `stepWorld`, and the `through`, `fell` and `collect` acts go away. CLAUDE.md already forbids adding to those kits; this removes them.

The split is phase 4, and it is the riskiest piece of the plan. Its safety net is the determinism test: before the first line moves, a golden test pins the fingerprint of a long scripted single-player run at fixed ticks; every PR of the split keeps those fingerprints.

### 4.3 The tick and the input queue

- **A hosted room owns its clock**: 60 Hz, from the host's timer through the same accumulator (`core/loop.ts`). A local room keeps today's rule (it steps when its one client sends a record), so single-player pause, replay and determinism are unchanged. The room has one method, `tick(inputs)`; who calls it is the driver's business. Tests call it by hand.
- **Each seat has a small input queue.** A client sends one `InputRecord` per client tick, numbered. Each server tick the room takes one record per seat. An empty queue repeats the last record's levels with no presses. A long queue (more than six) is drained two a tick until it is short, and anything beyond twenty is dropped.
- That is also the speed-hack limit: a client gets one step per server tick whatever it sends.
- **Press edges cannot be lost or doubled**: the per-seat latch from `input.ts` is kept as it is.
- **Pause** in a shared world pauses nobody else. Opening the menu sends `suspend` (the stick lets go); the craft stays in the world. Single player pauses as today.

### 4.4 Messages (protocol 2)

Additions to `messages.ts`; everything stays plain data and every message is checked at the door.

| Client to server | |
|---|---|
| `hello { v, name, colour?, token? }` | First message. `token` asks for a held seat back. |
| `join { world }` | Take a seat in a world from the list. |
| `input { seq, record }` | Today's `InputRecord`, numbered. |
| `say { text }` or `say { phrase }` | Chat. A quick phrase is an id. |
| `typing { on }` | The typing marker. |
| `ping { t }` | Latency. |

| Server to client | |
|---|---|
| `welcome { you, token, world, rules, roster, tick }` | The seat, the world's `RulesData` (the seed), who is here. |
| `refused { why }` | `full`, `version`, `closed`, `busy`. |
| `snap { tick, ack, you, players, machines, foes, events }` | Section 4.5. |
| `roster { joined / left / renamed }`, `chat`, `typing`, `pong`, `bye { why }` | |

- **A hosted room refuses** `world`, `start`, `clear` and every act but `suspend`: the server builds its own rules and runs, and (after the split) the world's breakables are its own. A local room keeps accepting what it accepts today until the split removes the need.
- **The rules' data comes from the server.** A world's `search` is empty and its `lowPower` is fixed, so every seat builds the same city whatever its link or device. A switch tagged `sim` is the server's; a switch tagged `view` stays the player's. (CLAUDE.md already requires the tag; this is what it was for.) The low-power question, whether a phone can afford the full pavement's boxes in its prediction, is measured in phase 4.
- **Versions.** `NET_VERSION` is bumped for protocol 2. A stale tab meeting a newer server gets `refused: version` and a "Reload to update" line. The page and the server deploy separately, so this will happen.
- **The wire check gets deep**: every number finite and in range, every string bounded, unknown kinds dropped, a size cap per message, a rate cap per socket. A bad message is dropped and counted; a socket that keeps sending them is closed.

### 4.5 Snapshots and deltas

- **Rate.** The room steps at 60 Hz and sends at 20 Hz (every third tick). Events ride on the next snapshot, never dropped.
- **Content.** Per player: pose, velocity, mode and its progress, gear, boost, shield, a few flags, and on foot the pilot's pose. Per machine: pose, form, owner. Per foe: pose, health, the state its animation needs. Your own record is fuller (meters, gun, lock), because the client predicts it.
- **Two views, not one.** A client does not get a `World`. It gets a `View`: the drawable state above. The page's render reads a view; in single player the view is made from the local room the same way. This replaces "the page holds the server's own object", which cannot survive a socket.
- **Deltas.** WebSocket is ordered and reliable, so a delta against the last snapshot sent is always valid. A keyframe goes on join and reconnect. Fields are sent when they changed beyond a quantum.
- **Encoding.** JSON first, measured in phase 1 and again in phase 4. Binary, quantised (positions to a centimetre, rotations to smallest-three) when the numbers say so: the plan's own rule ("not before"). My estimate, not a measurement: JSON keyframes for 8 players and 10 foes are 2 to 3 KB, so 40 to 60 KB/s a client undelta'd; deltas and quantising should bring that under 10 KB/s. Budget to hold from phase 8 on: **10 KB/s down, 2 KB/s up per client at 8 players**, which is about 300 MB an hour for a full world.
- **The static world never crosses.** Both sides build the city from the seed. A joiner gets the world's damage so far as a list (broken ids, fallen buildings) in the keyframe.

### 4.6 Interest for eight

Eight players and a handful of foes in a hold 2.4 km long do not need a grid. Three cheap rules do the work:

1. **By zone.** A player in space gets no city entities, and the other way round. Everyone gets the roster (name, colour, zone, alive, ping).
2. **By distance, for decoration only.** Footfalls, tracers and small sparks further than 800 m are not sent. State is never culled by distance: at eight players it costs less than getting it wrong.
3. **By rate.** A player further than 600 m is sent at 10 Hz.

If the cap ever rises past 8, this section is the one to redo.

### 4.7 Prediction and reconciliation

- **Your own player is predicted.** The client steps its own player on its own input with the same core function the room uses (`stepPlayer`, the per-player part of `stepWorld`, against the static world and the latest view of everything else). It keeps the unacknowledged records and the state it predicted for each.
- **Reconciled on every snapshot.** `snap.ack` names the last record the room used; `snap.you` is the truth at that tick. If the prediction for that tick differs by more than an epsilon, the client takes the server's state and replays the unacknowledged records on top. The correction is drawn eased over 100 ms, never as a jump, unless it is more than 5 m.
- **Everyone else is interpolated**, drawn 100 ms in the past between two snapshots, with at most 150 ms of extrapolation when a snapshot is late and a held pose after that. The buffer grows when the pipe is jittery.
- **Hits are the server's.** Your gun's tracers and kick are predicted; whether a round landed is not. At 100 ms this is fine against pods that walk; nothing here does lag compensation, and I do not think eight co-op players need it. If hits feel late in play, that outranks this paragraph (constitution §6).
- **Why reconcile at all when the sim is deterministic.** Two reasons. Other players and foes are not in your prediction, so a bump against one differs. And floating point is not the same everywhere: `Math.sin` in Safari and in Node are allowed to differ in the last bit, which a chaotic flight model will amplify. The client and server will drift, and the design must not care.
- **In single player** the same client code runs against the local room. Over the loopback the reply is immediate, the prediction always agrees, and reconciliation is a no-op. One client, three pipes.
- **Desync is detected, not hoped away.** Every second the room sends a fingerprint of your player's record at a tick; the client compares its own at that tick after reconciling and counts mismatches. In tests on a perfect pipe the count must be zero. In play it is a number on the debug HUD and in the crash log.

### 4.8 The host process

- `src/server/`: a Node entry that makes the directory, an HTTP listener and a `ws` server. It imports `src/core/net` and nothing from `src/render`, `src/ui` or Babylon; a test walks its imports, as `server.worker.test.ts` does for the Worker.
- One new dependency, `ws`, used only by the server bundle. The page uses the browser's `WebSocket`.
- **HTTP**: `GET /worlds` returns the list and the total playing (for the title's count and the list), `GET /health` for the host. CORS allows the game's own origins only.
- **Sockets**: an `Origin` check on upgrade, a per-IP connection cap (3), a payload cap (4 KB), a per-socket message rate cap, a heartbeat that drops dead sockets after 10 s.
- **The page finds the server** from one constant in `src/core/net/host.ts` (a public URL, not a secret). `npm run mp:server` runs it locally on a pinned port for development and for phase 1.
- **Memory.** Each room holds a city's sim data. How many rooms fit in 256 or 512 MB is measured in phase 3; the directory has a room cap and reports `busy` beyond it.
- **A deploy or a crash ends every world.** Clients get `bye`, see "The server restarted", and go back to the list. No save, no migration.

## 5. The world list and the fresh-world rule

A pure function in core, `directory.ts`, unit-tested without a server:

- **Fresh** means: wave 5 or lower, and at least one seat free. (David's "around wave 5"; the number is one constant.)
- **The rule.** After every join, leave and wave change: if no world is fresh, open one at wave 1. If more than one world is empty, close the extras. An empty world that is not the only fresh one closes after 60 s, long enough for a reconnect.
- **So there is always exactly one place for a newcomer**, and never a pile of empty worlds.
- **Order**: lowest wave first, then most players, then oldest. Full worlds sort where their wave puts them and are locked.
- **A row**: wave, biome, players out of 8, ping. The biome shown is where most of its players are (a tie reads City); it is also where a joiner arrives. This is my reading of "wave, biome" for a world that holds both zones; David can overrule it (section 12, assumption 3).
- **Ping** is measured by the client: three `ping` round trips on the list's socket, the median shown. One process, so every row shows the same number until there are regions; the row still carries it so the layout does not change later.
- **Races.** The list is a few seconds old. Joining a world that filled meanwhile gets `refused: full`; the client marks the row locked and stays on the list.
- **The count on the Multiplayer button** is the sum of seated players across worlds, from `GET /worlds`.

## 6. Join flow and screens

Text mock-ups. The look is Decision 0011's (the Cel cockpit tokens in `src/ui/theme.css`, spaced capitals, 44 px targets); these show layout and words only. Each screen is a `<dialog>` like the pause menu, keyboard and pad reachable, checked by `npm run a11y`.

### 6.1 The title (blocking call 1)

Today, loaded:

```
            SDF-1 · PROMETHEUS FLIGHT DECK
                    R O B O T E C H
                    Veritech launch
              ━━━━━━━━━━━━━━━━━━━━━━━━━━
              Click or press Space to launch
```

Option A, two buttons (David's words: "The loading screen offers Single player or Multiplayer"):

```
            SDF-1 · PROMETHEUS FLIGHT DECK
                    R O B O T E C H
                    Veritech launch
              ━━━━━━━━━━━━━━━━━━━━━━━━━━

        ┌──────────────────┐  ┌──────────────────┐
        │  SINGLE PLAYER   │  │   MULTIPLAYER    │
        │  Space to launch │  │   5 playing now  │
        └──────────────────┘  └──────────────────┘
```

Option B, the launch stays the whole screen and Multiplayer is a second, smaller way in:

```
            SDF-1 · PROMETHEUS FLIGHT DECK
                    R O B O T E C H
                    Veritech launch
              ━━━━━━━━━━━━━━━━━━━━━━━━━━
              Click or press Space to launch

                [ MULTIPLAYER · 5 playing now ]
```

Rules for either:

- **Single player never waits.** It is ready the moment loading is, as today. Space, Enter, a pad button and (in B) a click anywhere but the button still launch.
- **The count is fetched after first paint**, with a 2 s limit, and never delays anything. The button's states:

```
  MULTIPLAYER · 5 playing now      the server answered
  MULTIPLAYER · nobody yet         it answered, zero
  MULTIPLAYER · waking up…         no answer yet (a sleeping host)
  MULTIPLAYER · offline            no answer in time; press to retry
```

- Until David answers call 1, the buttons exist only with the phase's Experimental switch on. The first screen does not change before his verdict.

### 6.2 The join window

One window, as David asked: the name and colour on top, the worlds below.

```
┌─ MULTIPLAYER ───────────────────────────────────────────────┐
│                                                             │
│  NAME    [ Rick____________ ]   4/16                        │
│                                                             │
│  COLOUR  (■ RED)  (■ BLUE)  (■ GREEN)  (■ YELLOW)  (■ PURPLE)│
│           taken    ◉ yours                         taken    │
│                                                             │
│  WORLDS                                    5 playing now    │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  WAVE   BIOME    PILOTS    PING                       │  │
│  │ ▸  1    City     0/8       48 ms                      │  │
│  │    4    City     3/8       48 ms                      │  │
│  │    9    Space    2/8       48 ms                      │  │
│  │   27    City     8/8  🔒   48 ms      full            │  │
│  └───────────────────────────────────────────────────────┘  │
│                                                             │
│  [ BACK ]                                        [ JOIN ]   │
└─────────────────────────────────────────────────────────────┘
```

- **Name**: pre-filled from `localStorage` key `robotech.name`, saved on Join. Empty is "Pilot". Storage that throws (private mode) is ignored: the field starts empty and the game still joins.
- **Colour**: the five swatches follow the selected world, because colours are taken per world. A taken swatch is disabled and says so in words, not by colour alone. With no pick, the server gives the first free of the five. In a world where all five are taken the row reads "A colour will be chosen for you".
- **The list** refreshes every 3 s while open. A locked row cannot be selected or focused into Join, and says "full" in text beside the lock.
- **Join** is disabled until a world is selected; the first fresh world is selected by default, so a friend can press Join at once.
- **Failures stay in the window**:

```
  That world just filled. Pick another.
  The server is waking up… (about a minute)
  Can't reach the server.  [ RETRY ]   [ PLAY SINGLE PLAYER ]
  A new version is out.    [ RELOAD ]
```

- **A link can carry a world** (`?world=<id>`): the window opens with it selected. No invites beyond that.

### 6.3 Joining and leaving

- **Join** loads what the zone needs under the existing load bar (the city is already a streamed load in single player), then the arrival (section 7.1).
- **The pause menu** gains one row in a shared world: "Leave world", back to the title.
- **Dropped connection**: the craft holds its last input for 2 s, then the seat is **held for 30 s** with the craft parked or coasting. The client retries with its token (kept in `sessionStorage`) and gets its seat, name and colour back. After 30 s the seat is freed. The player sees "Reconnecting…", then the list.
- **Idle**: no input for 3 minutes frees the seat, with a warning line at 2:30.

## 7. In the world

### 7.1 Colours

- **The five**, in join order: red, blue, green, yellow, purple. A joiner may pick a free one of the five; otherwise the lowest free one. A colour is freed when its seat is.
- **After five**: at most three more are ever needed (seats 6, 7, 8). The server draws 24 candidate hues from the world's seed and the join count, at a fixed lightness and chroma in OKLCH, and takes the one whose smallest distance (ΔE in OKLab) to every colour in play is largest. Random, repeatable in a test, and distinct by construction. A candidate within ΔE 20 of the foe red-pink `#ff5a6e` is thrown out.
- **Red is today's red.** The red player's recolour is the identity: a single-player frame does not change by a pixel. A visual baseline holds that.
- **The recolour is a material plugin**, as `BodyFadePlugin` is: on the hero's red materials it replaces the hue and keeps the lightness and the texture's grain, so the panel wear survives. The same maths runs on the flat red materials and, in the low-power variants, on red vertex colours. The colour maths is one pure function in core with unit tests; the shader mirrors it.
- **Which materials** is a named list (`housing2.004_3`, `housing2.004_7`, `Red.001`, `Red.004`), not a hue test over the whole craft, so skin, the seated pilot and the yellow accents never shift.
- **The kite.** `housing2.004_5` is the UN Spacy kite insignia, red and white. I recommend it stays red on every craft: it is the service's mark, not the pilot's paint. Open call 4.
- **In every mode**: one mesh set, so Fighter, Guardian and Battloid follow for free. Parked machines keep their owner's colour. A spare is today's red until its pilot boards it.
- **The pilot.** By `Canon.md:679-688` the default pilot has an orange helmet stripe and no red. Options are in open call 4; my recommendation is to recolour the helmet stripe through a small mask baked beside the atlas, and to add a line to `Canon.md` saying the stripe is the pilot's colour in a shared world. That edit is a Canon change, so it waits for the call.
- **Not canon liveries.** The five colours are player marks. They are not named after, or painted as, any pilot from the show (`Canon.md:679-688`: "never dress them as a named character").

### 7.2 Arrivals and moving between zones

- **City.** The joiner's craft starts on the arrival's rails outside the wall doors. The alarm sounds for everyone in the city (the event that `alarmDue` derives today becomes a core event with a position). The doors open (1600 ms), the Veritech flies in, the stick comes back over 900 ms, the doors shut behind it (2200 ms). **No explosion, no debris**: none exists on this route today, and the space-side `breachTorn` branch is never reached. The joiner does not get the black cover; the others see the doors open from wherever they are, which is the landmark David kept in #594.
- **Door state moves into core.** `doorsWanted` takes every arriving craft and every foe; how far open the doors are becomes a sim value stepped on the tick, because two clients must agree and a foe waits on it (`waves.ts:514-515`). The view only draws it.
- **Several at once.** Arrivals queue 2 s apart on the same rails; the doors stay open across the queue.
- **Shielded on the way in.** A craft on the rails cannot be hit and is not a target until the handover ends, so nobody dies before they have the stick.
- **Space.** The joiner appears at a seeded random point in a shell 1.5 to 3 km off the hull, clear of the hull's boxes and 300 m from anyone, nose toward the ship, at cruise speed. No ceremony, as David asked.
- **Space to city**: fly into the hull breach, as in single player. The autopilot takes the craft in; the hull doors open for it and close behind it; it arrives through the city's wall doors as above. In a shared world the breach is already there: nothing is torn, nothing explodes.
- **City to space**: fly at the wall doors from inside, as a Fighter. Inside a cone the autopilot takes the craft, the doors open, and it leaves; it appears outside the hull breach flying away from the ship. This is invented, and it is the arrival run backwards.
- **The space mission** (the chase that leads a new player to the breach) is single player's. A shared world's space zone has no intruder to follow. What space players fight is section 8.4.
- **Loading.** A player crossing zones loads the other zone's assets under the doors' closing, as single player does today under black. Space keeps no bounds today; a shared space needs the outer leash the code already calls "a later slice", or players can fly out of the others' sight for ever.

### 7.3 Names, chat, the filter

**Name tags**
- Above each other player's pilot or machine: the name, in the HUD's type, ink-outlined, on the HUD layer (the `#alert-mark` pattern, `src/ui/hud/alertMark.ts`), not in the 3D scene.
- A fixed size on screen out to 150 m, then fading to a small pip by 600 m. Shown through walls: finding a friend matters more than realism. Hidden for a player in the other zone.
- Your own name is not drawn.
- David asked for names above characters; that outranks the general "no text callouts over the scene" (#187), which was about cues.

**Chat**
- **Enter** (desktop) or a chat button (touch) opens a one-line field at the bottom. While it is open, game keys go to the field and the stick lets go; Escape closes it. Enter also launches on the title (`bindings.ts:73`), which is before any world, so they do not collide.
- **The typing marker**: three dots above the head, from the first keystroke until send, cancel or 10 s of nothing.
- **The bubble**: the message above the head for 4 s plus 50 ms a character, at most one bubble a head (a new one replaces the old). The last eight lines also sit in a small log at a screen edge, since a bubble behind a building is unread.
- **Quick phrases**: a row of six on touch, the number keys while the field is open on desktop. Proposed: "Follow me", "Need help", "On my way", "Watch out", "Nice shot", "Thanks". Sent as ids, so they need no filter.
- **Chat is not sim state.** It rides the room's messages beside the snapshots and never touches `stepWorld`.

**The filter and limits**, all enforced by the server and all pure functions in core:
- **Names**: Unicode-normalised (NFKC), control, zero-width and direction-override characters removed, whitespace collapsed, cut to 16 characters. Empty becomes "Pilot". A duplicate in the world gets a number: "Rick", "Rick 2", "Rick 3"; the number is freed with the seat.
- **Chat**: the same cleaning, cut to 80 characters. A token bucket of one message a second with a burst of three; over it, the message is dropped and the sender sees "Slow down".
- **The word list**: small, in one data file. It matches whole words after folding case and common look-alikes (0 for o, 1 for i, and so on), and stars them out. Whole words only, so "Scunthorpe" passes. A name that is nothing but a listed word becomes "Pilot". It will not stop a determined person, and is not meant to; the audience is friends with a link.
- **Rendering**: names and chat are only ever set as text (`textContent`), never as HTML.
- **Mute**: each player can mute another from the roster in the pause menu. Local only.

### 7.4 Co-op rules

- **No friendly fire.** A player's rounds and missiles are tested against foes and the world only: "shots pass through teammates". The dumbfire's backblast keeps hurting its own firer and nobody else. Blast damage from a player's weapons skips every player but the firer.
- **Players do not collide with each other**, in a machine or on foot. Otherwise one player can stand in the doors, or push another off a roof. (Assumption 4.)
- **Each Veritech is its pilot's alone.** `canBoard` checks the owner; another player's machine gives no prompt. A spare rises reserved for the pilot who lost theirs and can be boarded by nobody else. Each player keeps their own spare count.
- **A parked machine is a target**, as today. Foes that destroy it bring that pilot's spare up.
- **Pickups** go to whoever takes them. Supplies and protoculture are not duplicated per player; the endless mode's wave budget brings more (section 8.3).
- **The world's single objects** (the cassette, the beacon, the repair kit) have one holder at a time. A held item drops where its holder goes MIA or leaves.
- **Cutscenes do not take anyone's stick in a shared world.** The raid's wall blast happens live; the Destroid's strike happens live for everyone but may still frame itself for the player who called it, only if they are safe. The cassette's watching beat is skipped. (Single player keeps all three as they are.)
- **MIA** is per player: section 8.2.
- **The radar** shows teammates as one new kind, a small fighter plan like the spare's, plus a rim pip beyond range. Its colour is open call 5.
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
| Griefing | None | None | None: nobody can end it for others |
| Cost | Smallest | Small | Small, plus a spectate view while down |
| Roguelite | Yes | No | Yes: a world is a run that the group loses together |

**I recommend C.** It is the only one that both feeds the list and keeps a death meaning something, and it turns "the wave" into the shared score David's list already assumes.

### 8.2 C in detail

- **MIA is yours.** Your view holds on the MIA stamp, as today, then follows a teammate (tap to change). The world goes on.
- **You come back when the wave is cleared**, or after 45 s if it drags, in a fresh Veritech through the doors with the alarm. With one player in the world, the wave cannot clear without them, so their MIA ends the world: a solo shared world is a single-player run.
- **All down at once**: the world ends. Everyone sees "World lost at wave 12" and goes back to the list. The world closes; the fresh-world rule has already opened another.
- **Leaving is not dying.** A player who leaves or drops is not counted as down.
- **A newcomer's strength.** Protoculture raises a player's bars over a run (`run.ts:3980-3989`). A joiner at wave 12 starts with as many ticks as the weakest living player, so they are not a liability and not a gift.
- **Wave pips** become a number in a shared world: "WAVE 12". The pips are a count of a known three.

### 8.3 Endless waves: the generator

- **David's three waves stay the first three**, exactly. They are his lineup (#447) and the boss on three is his.
- **From wave 4, a wave is bought with a budget.** A grunt costs 1, an officer 3, a boss 10 (roughly their hit points, 6, 18 and 60). `budget(n) = 9 + 2 × (n − 3)`, so wave 4 is a little more than wave 3 and wave 13 is about three times it.
- **More players, more budget**: times `0.5 + 0.5 × players`, counted when the wave starts. One player gets the plain budget.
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

**I recommend B now**, with C as the likely standard once he has played it: endless is built and tuned in single player, behind a toggle, before a shared world needs it. David asked for it "for both single player and multiplayer"; B gives him both without changing what a friend's first run is.

**Space.** In a shared world, space gets its own small waves from the same generator once the city's work (budget of a third, tactical pods on thrusters, attacking near the breach), so a player outside has something to do and a reason to come in. It is the last thing in phase 7 and the first thing to cut.

## 9. Hosts

David's ask: a free-tier host for one small Node WebSocket server; he creates the account. Figures below come from web searches on 2026-12-15, mostly secondary sources, because this session could not open the providers' own pages. **Every number needs checking on the provider's page before the card is answered**; where sources disagreed I say so.

| | Fly.io | Render | Koyeb | Cloudflare Durable Objects | Oracle Always Free VM |
|---|---|---|---|---|---|
| Free offer | A Free plan since 2026-11-23: $5 of usage a month with a card on file; $1 once without | Free web service, 750 instance hours a month | One free web service | Workers Free: 100,000 requests a day, 13,000 GB-s a day | 2 Arm cores, 12 GB, reported cut from 4 and 24 in June 2026 |
| Size | shared-cpu-1x, 256 MB: about $2.19 a month if always on, so it fits inside $5 | 512 MB, about 0.1 CPU (secondary source) | 512 MB, 0.1 vCPU, Frankfurt or Washington | 128 MB an object | Far more than needed |
| Card needed | Yes, for the monthly $5 | No | Sources disagree | No | Yes |
| Sleeps | Only if set to auto-stop; can stay on | After 15 minutes with no traffic; about a minute to wake. WebSocket messages count as traffic | After 1 hour idle; wakes in seconds | Hibernates between messages | No, but idle instances are reclaimed (under 20% use over 7 days) |
| WebSockets | Yes, no duration cap; the proxy sends a close frame before a stop | Yes | Yes | Yes, but **each message is a request**: 8 players at 20 inputs a second is 100,000 in about ten minutes | Yes |
| Runs our Node server as written | Yes (a Dockerfile) | Yes (from the repo) | Yes | **No**: a different runtime and a per-object model; a rewrite of the host layer | Yes, plus running a server ourselves |
| Can it bill David | **Yes**: over $5 the account "moves to Pay As You Go automatically", no hard cap | No | Unclear | No: over the limit it errors | Not while on Always Free |
| Regions later | Many | A few | Two on free | Everywhere | One |

Reading it:

- **Render** is the safest for "agents never spend": no card, cannot bill. The price is the sleep: the first friend of the evening waits about a minute on "waking up…", and a world with nobody typing or flying still counts as traffic only while someone is connected. For a handful of friends this is the honest free tier.
- **Fly.io** is the best fit technically (always on, built for long sockets, regions for the later phase) and should stay inside $5 with one small machine. But it needs David's card and has no hard cap, so a mistake or an attack is his money. It needs a spending alert set by him.
- **Koyeb** sits between: sleeps after an hour, wakes fast. Its card rule and its future (reported acquired in February 2026) are unclear.
- **Cloudflare** is the wrong shape for this design at this message rate.
- **Oracle** is the most machine for nothing and the most work: a VM to patch, a firewall, TLS, and reports of idle reclaim and account closures.

**I recommend Render to start**, moving to Fly.io if the wake-up wait annoys David in play. The server is a plain Node process in a container either way, so moving is a deploy, not a rewrite. Open call 2, blocking: it touches hosting and, for Fly, money (constitution §2).

Things that are true on any of them:
- TLS is the host's; the page connects with `wss://`.
- A custom name (say `play.` under the game's domain) is a domain change and David's to make; the host's own URL works until then.
- A free instance restarts when it likes. Section 4.8's "a restart ends every world" is the design answer.
- 0.1 of a CPU is small. Whether it steps even one busy world at 60 Hz is the first measurement of phase 3, and the fallback is a 30 Hz room tick with the client still drawing at its own rate.

Sources: [Fly.io free plan summary](https://docs.fly.io/about/free-plan), [Fly.io pricing](https://fly.io/pricing), [Fly.io autostop and WebSockets](https://fly.io/changelog/websocket-graceful-shutdown-autostop/), [Render free tier](https://render.com/docs/free), [Koyeb pricing FAQ](https://koyeb.com/docs/faq/pricing), [Koyeb scale to zero](https://www.koyeb.com/docs/run-and-scale/scale-to-zero), [Cloudflare Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing), [Oracle Always Free guide](https://hanoo.io/blog/free-vps-hosting-oracle-always-free).

## 10. The phased plan

Rules for every phase:

- **Playable.** It ends with something David can open and try.
- **Its own switch**, an entry in `EXPERIMENTS`, off by default, deleted when he decides. A later phase's switch needs the earlier ones decided or on.
- **Single player untouched when the switch is off**, and never waiting on the network when it is on. A test in every phase boots the page with the server unreachable and launches.
- **Tests first** (section 11), listed below before any code exists.
- **Small PRs.** A phase is several issues; each PR leaves `main` playable.

### Phase 1: two browsers see each other (the tracer)

**Playable:** with the switch on and `npm run mp:server` running, two browser windows fly the city and see each other's Veritech, in its colour, with a name over it.

**Switch:** `?mp=tracer`, "Multiplayer tracer".

**In it**
- `src/server`: the Node host, one room, `ws`, `npm run mp:server` on a pinned local port.
- The room layer in `src/core/net`: seats, per-seat input queues and latches, `hello`, `welcome`, `input`, `snap`, the deep wire check, a WebSocket transport.
- **The stepping stone:** the room holds **one `Run` per seat**, each stepped by today's `stepRun` from that seat's inputs under the same city rules with waves off, and sends each seat the others' craft poses. No shared foes, no shared damage. The room's interface (`tick(inputs)` in, per-seat views out) is the one phase 4 keeps; its inside is replaced there.
- The client keeps running its own local room for its own craft, exactly as single player does, and sends the same records to the hosted room. The hosted room's pose for you is compared with yours and the drift shown on a debug line; past 5 m the client eases to the server's. Real reconciliation is phase 4.
- Remote craft: the low-power model instanced per player, posed and transformed from the snapshot, interpolated 100 ms back.
- Colour: red then blue, by join order, through the recolour plugin. A name from a plain field under the switch, shown as a tag.
- Arrival: remote players simply appear in flight where the arrival ends. No doors yet.
- Measurements written into the PR: snapshot bytes a second, room step time in Node, frame cost of one and of seven remote craft on a phone (`npm run perf`).

**Not in it:** the list, the title buttons, a hosted deploy, foes, chat, zones.

**Why a stepping stone and not the split first.** The split (phase 4) is weeks of refactor with nothing new to see. The tracer puts the socket, the room, the queue, the snapshot, the second craft, the colour and the name in front of David in the first phase, and finds out what a phone can draw before the design leans on it. What is thrown away is one function's body. The reviewer should check that nothing else in phase 1 depends on runs being per seat.

**Tests, written first**
- Units: the deep wire check (every bad shape, `NaN`, oversize, unknown kind); the seat's input queue (empty repeats levels without presses, long drains, overflow drops, a press is read once); colour order for seats 1 and 2; `recolour()` (red is the identity; lightness kept); name cleaning (basic); snapshot encode and decode round trip.
- Two-client loopback, same seed: two scripted clients in one room over perfect pipes; each client's own pose equals the server's at every tick; each client's view of the other equals the server's pose for the other at the snapshot's tick.
- Simulated transport: 150 ms delay with 50 ms jitter, and a 400 ms stall: the remote craft's drawn pose stays continuous (no step larger than a bound), and converges within a bound after the stall.
- Server: `hello` then `welcome`; a second client joins and both get the roster; a client leaves and the other is told; a version mismatch is refused; a malformed message is dropped and the room keeps ticking; a real `ws` round trip on an ephemeral port.
- Guard: the server's entry imports nothing from render, ui or Babylon; the page's boot chunk does not grow beyond the budget; with the server unreachable, single player launches and the tracer shows "offline".

### Phase 2: the way in (name, colour, the list, arrivals)

**Playable:** from the title, with the switch on: Multiplayer, a name, a colour, a world from the list, and in through the doors with the alarm. Hosted, once David has answered calls 1 and 2; against the local server until then.

**Switch:** `?mp=join`, "Multiplayer: title and world list".

**In it**
- The directory and the fresh-world rule; many rooms in one process; `GET /worlds`; the count.
- The join window (6.2), `robotech.name`, colour picking with the five and the generated three, taken colours, locked rows, ping, refusals, reconnect with a token, idle and leave.
- Names: full cleaning, dedupe with numbers, the word list.
- The title's buttons, under the switch (the standard look waits for call 1).
- City arrival through the wall doors with the alarm, per craft, queued; the door's openness in core. Space arrival at a seeded spot. (Zones are still one per room here: a room is a city or a space room. Moving between them is phase 7.)
- The pilot's recolour, after call 4.
- The deploy: a Dockerfile and the host's config, written by an agent; the account, the secrets and the first deploy are David's.

**Tests, written first**
- Units: the fresh-world rule as a table of cases (no worlds; one at wave 6; one full at wave 2; two empty; the last player leaves the only fresh world; a world crossing wave 5); list order; the biome a row shows; locking at 8; colour allocation (the five in order, a pick honoured, a taken pick refused, release on leave, seats 6 to 8 distinct from all in play and from the foe colour, repeatable from the seed); names (16 characters, NFKC, control and direction characters, "Rick 2", number reuse, empty, a listed word, "Scunthorpe"); the stored name (saved, pre-filled, storage that throws); ping's median.
- Room and server: join; leave; **the ninth join is refused `full`** and the row locks; a join racing the last seat; **reconnect inside 30 s** gets the same seat, name and colour; after 30 s the seat is freed and the colour reusable; idle kick; an empty world closes and a fresh one exists; the per-IP cap; the room cap answers `busy`.
- Arrival: a joiner's craft follows the rails with no debris and no explosion event; the doors' openness, stepped on the tick, opens before the craft reaches them and shuts after; two joiners 2 s apart share one opening; the alarm event fires once per arrival; an arriving craft cannot be hit.
- Simulated transport: a join over a 300 ms pipe; a drop during the arrival, then a reconnect.
- UI (jsdom and `npm run a11y`): the window's fields and labels; a locked row cannot be selected; Join disabled until a world is selected; each failure line; the Multiplayer button's four states; **with the server unreachable, Single player launches with no delay**.
- Visual: with the red colour, the single-player baselines are unchanged.

### Phase 3: talk

**Playable:** type to each other; see who is typing; tap a quick phrase on a phone.

**Switch:** `?mp=chat`, "Multiplayer: chat".

**In it:** the chat field, Enter and the touch button, the typing marker, bubbles, the log, quick phrases, the rate limit, the filter, mute, name tags' final behaviour (distance, through walls, zones).

**Tests, written first**
- Units: chat cleaning (80 characters, the same character rules); the token bucket (one a second, burst of three, refill); the word list on chat; quick-phrase ids (unknown id refused); bubble life (4 s plus 50 ms a character, one a head); the typing marker's timeout; tag fade by distance.
- Room: a message reaches everyone in the world and nobody in another; a muted sender is not shown locally; a flood is dropped and the sender told; a message with markup arrives as text.
- Simulated transport: messages keep their order through jitter; a stall delivers them late and once.
- UI: while typing, game keys do not reach the input record (a test on `sampleInput`'s source); Escape cancels; a pad cannot get stuck in the field; `a11y`.

### Phase 4: one world (the split)

**Playable:** single player, identical. And the tracer's room, now one shared world: two players can bump the same car and see the same building fall.

**Switch:** none for single player, and that is deliberate. A runtime switch between the old `Run` and the new `World` would be two sims, which Decision 0019 forbids. Its guard is the golden test instead. The shared use of it is under `?mp=world`, "Multiplayer: shared world". **This is the one place I break "every phase behind its own switch"; the reviewer should weigh it.**

**In it, as separate issues in this order**
1. The golden: fingerprints of scripted single-player runs (deck to flight; a city run through three waves with on-foot, a spare, a raid, the beacon) at fixed ticks, plus `Infinity`-safe hashing.
2. Hidden state into the run: the supply seed's position, the missile pool as a value, the alarm list.
3. Breakables, glass and ruins into core, stepped on the tick; the `through`, `fell` and `collect` acts removed. The golden is re-pinned once here, on purpose, with a reviewer comparing before and after in shots.
4. `Run` to `World`: players by id, machines as records, stable foe ids. Single player is one player.
5. Events as one typed list with `who` and `at`; the page's local feedback keyed on its own id.
6. `stepWorld` over a map of inputs; `stepPlayer` split out for prediction; `stepReads` per player.
7. The view: what a client is sent; the page reads a view, not the server's object.
8. The client that does not wait: prediction, reconciliation, the desync fingerprint; single player on the same client over the loopback, then the Worker.
9. The rest of #835's list that this needs: tap and hold timers and `footSteer` into the step.
10. The hosted room's inside swapped from a run per seat to one world. Deltas.

**Tests, written first**
- The golden, before anything moves. Every PR here shows it green.
- Units: `stepWorld` with one player equals the golden; with two players and no interaction, each player's record equals a solo run's on the same inputs; machines (own, park, board, **another's machine refuses**, a reserved spare refuses anyone else); event actors; snapshot deltas (apply(delta(a, b), a) equals b, for generated pairs); a keyframe after any delta chain equals the state.
- Two-client loopback, same seed and inputs: both clients' views equal the server's world at every snapshot tick; the fingerprint mismatch count is zero over 10,000 ticks; presses are never lost or doubled across the queue.
- Prediction on the simulated transport, a table of pipes (perfect; 50, 150 and 300 ms; 30% jitter; 2% and 10% drop on a pipe that allows it; 500 ms stalls; duplicates; reordering): after the inputs stop and the pipe drains, the client's own state equals the server's exactly; during play the error stays under a bound per pipe; a forced divergence (the test corrupts the client's state) is corrected within one snapshot; corrections never move the drawn craft more than a bound a frame.
- Record and replay: a recorded session of two players' inputs replays to the same fingerprint (this is #835's slice 4, done for N players).
- Server: a client's `start`, `world` and probe acts are refused by a hosted room; a client that stops sending is stepped with a let-go stick; a client that sends 10 times too fast advances no faster.
- Performance, as numbers in the PR and trend lines after: room step time for 8 scripted players in Node; bytes a second per client; phone frame time with 7 remote craft.

### Phase 5: fight together

**Playable:** the waves come for everyone. Eight players, three waves and the boss, co-op.

**Switch:** `?mp=coop`, "Multiplayer: co-op waves".

**In it:** shared foes; multi-target AI (7.5); no friendly fire (7.4); per-player MIA with the simplest return (through the doors after the wave); owned machines and reserved spares in play; pickups and held items with holders; cutscenes that hold nobody; teammates on the radar (after call 5); positional sound for others; wave budget scaled by players for the three waves.

**Tests, written first**
- Units: `quarriesOf` (on foot, parked, arriving and MIA players); target choice as a table (seen over heard, near over far, the commit bonus, the switch on being hit, the cap of four alerts, the squad spread); with one player every choice equals today's (golden); landing and bay placement avoid all players.
- Units: **a player's round passes through a teammate and hits the foe behind**; a player's blast harms no teammate; a backblast harms only its firer; a foe's round hits whichever player it reaches; players do not collide.
- Units: MIA holds one player and not the world; the return through the doors; a held item drops at MIA and on leaving; a pickup taken by one is gone for all.
- Two-client loopback: both see the same foe go down at the same tick, credited to the same player; a foe switches target between two scripted players as the table says.
- Simulated transport: a kill under 300 ms and jitter is counted once; a player who drops mid-fight is no longer a target after the hold.
- `ai:bench` with 8 quarries, as a number in the PR.

### Phase 6: endless

**Playable:** single player with Options > Experimental > Endless waves; a shared world that climbs, with the run shape David picks in call 3.

**Switch:** `?endless=on`, "Endless waves" (single player); shared worlds use it once call 3 is answered.

Can be built in parallel with phases 2 to 5: the generator is core and single-player-testable from day one.

**Tests, written first**
- Units: waves 1 to 3 are David's lineup exactly; the budget table for waves 4 to 30 and 1 to 8 players; the purchase (never over budget, a boss on every fifth, seeded and repeatable); the alive cap and the reinforcement queue; the strength steps; supplies scaling; the later boss is not Miriya.
- Units for the run shape (C): out until the wave clears or 45 s; a solo MIA ends the world; all down ends it; a leaver is not down; a joiner's protoculture ticks; the world's wave is what the directory lists.
- Loopback: 30 waves of a scripted run stay deterministic (fingerprint).
- Server: a lost world closes, its players get the reason, a fresh world exists.

### Phase 7: both zones

**Playable:** fly out of the city into space and back in a shared world, past a friend going the other way.

**Switch:** `?mp=zones`, "Multiplayer: city and space together".

**In it:** two zones in one world; the zone filter; out through the wall doors and in through the hull breach; space's leash; a row's biome from where the players are; space waves if they survive the cut.

**Tests, written first**
- Units: the exit cone and autopilot out; the zone change keeps the player's record; the leash; the row's biome and the joiner's zone; a player's snapshot holds no entity of the other zone.
- Two-client loopback: A leaves the city as B enters; both see the doors; neither sees the other while apart; each zone's foes target only its players.
- Simulated transport: a zone change over a slow pipe; a drop and reconnect mid-doors.

### Phase 8: harden and measure

**Playable:** a full world of eight on the free host, on phones.

**Switch:** none new; this is the phase that deletes switches.

**In it:** binary quantised snapshots if the measurements ask; the bandwidth budget as a CI check on a scripted eight-player session; a soak test (eight scripted clients for an hour: memory flat, no desync count); abuse limits reviewed; the server's own crash log; `CutList.md` and a `Decisions/` record for the whole thing. More regions is a card after this, not part of it.

## 11. Test-first, as a rule

David's rule, made concrete. It applies to every PR that touches `src/core/net`, `src/server`, or any multiplayer code in core, render or ui.

1. **Write the test.** One behaviour, named in the issue's test list.
2. **Run it and read the failure.** It must fail **for the right reason**: the assertion about the missing behaviour, not a missing import, a typo or a timeout. A test that fails for the wrong reason is fixed until it fails for the right one.
3. **Write the code** until it passes. Nothing beyond what the test asks.
4. **The PR body shows both runs**: the failing output (the test's name and its assertion message) from before the code, then the passing output. One pair per behaviour, or one block for a table of cases. A reviewer who sees a pass with no fail before it sends the PR back.
5. **A bug found in play** gets a failing test that reproduces it on the simulated transport before its fix.

The harness the phases share, built first in phase 1 (its own tests first):

- **`createSimTransport(options)`** in `src/core/net`: a `Transport` with a manual clock and a seed. Options: delay, jitter, drop, duplicate, reorder, stalls, a hard disconnect. WebSocket never drops or reorders (loss shows up as a stall, then a burst), so the stall cases model the real pipe and the drop cases prove the protocol does not lean on reliability it may lose later.
- **`createHarness({ players, pipes, seed })`**: one room, N clients, each on its own simulated pipe, all on one manual clock. Scripts of input (`script(seed, n)`, as `net.test.ts` has) drive the clients. It exposes the server's world, each client's view and each client's own predicted state at any tick.
- **Assertions that come with it**: `expectConverged` (after the pipes drain, every client equals the server), `expectContinuous` (no drawn pose steps more than a bound), `expectNoLostPresses`, `expectFingerprint`.
- **No real time, no real sockets** in any of that. A 10,000-tick lossy session runs in the edit loop. The few real-socket tests use `ws` on an ephemeral port and are tagged so `ci:fast` can keep them quick.
- **Test names say the rule**, as the repo's do: "the ninth join is refused", "a press is read once through a stalled pipe".

What stays outside tests, and is said so: whether it feels good. Hit timing, the correction's ease, how a crowd of foes reads, whether the wake-up wait is tolerable: those are David's, by playing (constitution §6, §7).

## 12. Risks, and what I assumed

### Risks

| Risk | How it bites | What the design does | What is left |
|---|---|---|---|
| **Cheating** | Speed, teleport, infinite ammo, killing everything | The server takes input only, one step a tick; it refuses `start`, `world` and acts; the wire check is deep | An aim bot is undetectable and not worth fighting for friends with a link. A player can still read the whole snapshot (see through walls). |
| **Denial** | A script fills every world, or floods a room | Per-IP caps, payload and rate caps, the room cap, idle kicks | A free tier cannot absorb a real attack. The answer is that single player does not care. |
| **Desync** | A client's world drifts from the server's | The server is the only truth; prediction is corrected every snapshot; a fingerprint counts mismatches; the simulated-pipe tests | Cross-engine float differences make small corrections normal. If they are visible on Safari, the correction's ease is the tuning point. |
| **The split breaks single player** | 5,400 lines of `run.ts` change shape | The golden, pinned first; small PRs; one deliberate re-pin with shots | The largest schedule risk in the plan. It is why the tracer and the join flow come first. |
| **Breakables in core** | Hundreds of objects join the sim and the snapshot | Events plus a join-time list, never per-tick state | Unmeasured. If a phone's prediction cannot afford it, small props become view-only in shared worlds and stop blocking anything. |
| **Phones** | Seven more craft; a socket on mobile data; a small screen for a list and a chat | Low-power models for others; the perf harness in phase 1; quick phrases; 44 px rows | A hero craft is some 47 materials (17 in low power). Seven of them may be too many draws; a merged, single-material far model may be needed. Phase 1 finds out. |
| **Free tier** | Sleep, a tenth of a CPU, restarts, changed terms | "Waking up…" as a state; a 30 Hz room as a fallback; restart ends worlds cleanly; a container that runs anywhere | Terms changed twice this year on two of the hosts. Expect to move once. |
| **Griefing** | Names, chat, blocking, stealing | The filter and limits; no collisions between players; machines owned; spares reserved; nobody can end a world for others; mute | A friend's link can be shared onward. There is no kick and no ban; if it is ever needed it is a card. |
| **Version skew** | An open tab against a newer server | `refused: version`, "Reload to update" | A server deploy drops every world. Deploys should avoid the evenings people play. |
| **TCP stalls** | One lost packet holds everything behind it | Interpolation buffer that grows; extrapolation with a cap | On bad mobile data it will rubber-band. An unreliable pipe is the non-goal to revisit. |
| **Scope** | Eight phases is a lot beside "protect momentum" | Each phase is playable and stops cleanly; endless can ship alone | David can stop after any phase and still have something. |
| **Canon decay** | A lobby, colours and chat pull toward "a generic mech game" | The way in is the SDF-1's doors and alarm; later bosses stay Zentraedi aces in the right colours; no named pilots | Player colours on a VF-1 are not a canon livery. I think that is fine and have said so; David may not. |

### What I assumed (constitution §2: every delegated decision comes back with its assumptions)

1. **One process, one region**, as David wrote. Nothing here blocks more later.
2. **A world's wave is the city's wave.** Space has none until phase 7.
3. **A row's biome is where most of the world's players are**, and a joiner arrives there.
4. **Players do not collide with each other.**
5. **A hosted world ignores sim switches** from a player's link; view switches still work.
6. **Chat is English and unmoderated beyond the filter.**
7. **The seat hold is 30 s, the idle limit 3 minutes, fresh means wave 5 or lower, the far-name fade is 150 to 600 m.** All single constants.
8. **Remote players use the low-power craft model** on every device until phase 1's numbers say a desktop can afford more.
9. **The server is deployed by the host's own link to the repository or by David's hand.** No workflow is added or edited by this plan.
10. **I did not verify the hosts' terms on their own pages**, and I did not open the pilot's atlas or the craft's textures; the red's inventory is from the glTF's JSON.

## 13. Open calls for David

One choice each, for the decision cards. My pick is marked.

**1. The title screen's buttons** (blocking: it changes the first screen; `taste:ui`). Mock-ups in 6.1.
- **A.** Two equal buttons, Single player and Multiplayer, replacing "Click or press Space to launch". Space and Enter still launch single player.
- **B.** The launch prompt stays as it is, with one smaller Multiplayer button under it. **(my pick: a friend's first ten seconds stay what they are, and the count is still on the first screen)**
- **C.** No change to the title; Multiplayer lives in the menu.

**2. The host** (blocking: hosting, and for B a card on file). Table in section 9; figures to be re-checked on the providers' pages first.
- **A.** Render's free web service: no card, cannot bill, sleeps after 15 idle minutes and takes about a minute to wake. **(my pick to start)**
- **B.** Fly.io's Free plan: always on, best for sockets and later regions, needs David's card and has no hard cap.
- **C.** Koyeb's free service: sleeps after an hour, wakes in seconds, terms less certain.
- **D.** No host yet: phases 1 to 3 run against a local server, and this card comes back before phase 2 ships to friends.

**3. What a run is in a shared world.** Section 8.1.
- **A.** Three waves and Victory, as single player.
- **B.** Endless; MIA brings you back in ten seconds; nobody is ever out.
- **C.** Endless; MIA holds you until the wave is cleared; everyone down at once ends the world. **(my pick)**

**4. What gets the player's colour** (`taste:colour-lighting`; the pilot part edits `Canon.md`).
- **A.** Everything red on the Veritech, the UN Spacy kite included, and the pilot's helmet stripe.
- **B.** The Veritech's red trim and panels and the pilot's helmet stripe; the kite stays red on every craft. **(my pick)**
- **C.** The Veritech's trim and panels only; the pilot is the same for everyone and is told apart by the name.

**5. Teammates on the HUD and radar** (`taste:ui`). David's own rule is that red there means an enemy (#1138), and one player is red.
- **A.** Name tags and radar marks in each player's own colour, red included.
- **B.** Tags and marks in one HUD colour for every teammate, with a small swatch of the player's colour beside the name. **(my pick: it keeps #1138 and still says who is who)**
- **C.** As B, with no swatch: the Veritech's paint is the only place the colour shows.

**6. Endless waves in single player.** Section 8.4.
- **A.** Shared worlds only.
- **B.** Also in single player, as Options > Experimental > Endless waves; three waves and Victory stay the default. **(my pick)**
- **C.** Single player offers "Keep fighting?" after Victory.

**7. Leaving the city for space in a shared world.** Section 7.2. Invented; David said players "move between them freely" and did not say how.
- **A.** Fly at the wall doors as a Fighter: they open, you leave, and you are outside the hull. **(my pick: the arrival, backwards)**
- **B.** A row in the pause menu, "Go to space", with a short fade.
- **C.** One way only, as today: space to city. A player who wants space joins a world there.

Not on a card, because they follow from a card or are cheap to undo: the six quick phrases, the fresh-world threshold, the generator's three numbers, the hold and idle times. Each is one constant, named in section 12.
