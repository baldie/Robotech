# The roguelike loop: one run through Macross City

Written by Scout.

**Status:** design note, not work for now. The roguelike loop still comes last
(the build order behind #256, and `.claude/agents/lark.md`); this records what
David settled so the work that comes before it does not paint it into a corner.
David asked for tickets on 2026-12-09: the loop is filed as #441 to #451
(label `system:run-loop`). The enemy models are David's own tickets.

**Source:** David talking it through with Scout on a voice call, 2026-12-09,
about 10:50 to 11:14 AM PT. His words were speech-recognised, so spoken
spellings ("Zentradi", "Minmay") are written here in the Robotech column of
`Canon.md` (Zentraedi, Lynn Minmei).

**How to read it.** Each point is marked:

- **David** — he said it or plainly agreed to it on the call. Settled.
- **Scout's call** — a small or tuning call made on the call or in this note,
  which David did not object to. Change it freely.
- **Open** — not settled. The open questions are collected at the end.

---

## Goal and feel

You will die in the city many times before you clear it, and that is the game
(David). What carries from one run to the next is **skill and knowledge, not
power** (David: "each run starts you back at the base bar. So we want the
player to get good at being able to fight").

The feel has two halves that alternate:

- **In the machine:** a dogfight you can win on skill, with enough fuel to
  actually fight. Fuel must never feel like a nag (David).
- **On foot:** every big recovery (a repair, a song) means climbing out,
  where almost any hit kills you. Quiet, then the sound of something heavy a
  street over, then a scramble. This is #223's heist, made the rhythm of the
  whole run.

## The run

1. You follow the intruder through the ceiling breach into Macross City, with
   base bars (David). This is today's arrival (#226).
2. **Wave one** is that intruder (David), which becomes a battle pod (see
   "The waves" below).
3. When a wave is cleared, more explosions tear through the ceiling and new
   enemies break in (David).
4. **Wave three brings a boss** (David; he said "the third run", read here as
   the third wave). Beat it and the run moves on to the next biome (David).
5. Meters **carry over between waves**, "for now", so you have to get good at
   all three waves (David). The quiet stretch between waves is your only
   chance to scavenge before the next breach.
6. **Death:** a quick "you died" screen (below), then you are following the
   intruder into the city again, at base bars (David).

## The waves

David, on the call (2026-12-09, about 11:36 AM PT), following the show's
pecking order: the battle pod is the fodder, so it comes first, and the
Glaug, the officer's pod, is stronger.

| Wave | Who | |
|---|---|---|
| 1 | One Regult battle pod: the intruder you follow into the city | David |
| 2 | One Glaug and two Regults | David |
| 3 | **Boss:** the Zentraedi fighter the game uses today, escorted by two Glaugs | David ("Yes" to the fighter as the boss and the intruder becoming a pod) |

So the first thing you fight is visibly the weakest, and you learn the
controls against something that feels beatable. The boss is the one the song
only staggers, so the stereo can still hold its two Glaugs.

**The enemy models are coming from David separately**; he is sourcing them
and filing those tickets himself.

**What this changes in what exists today** (flagged, nothing filed):

- **The intruder becomes a Regult battle pod.** Today it is the Female Power
  Armor (Queadluun-Rau, `craft.ts` id `queadluun`, #277) in space and in the
  city, at the leader tier (60 hits). That machine moves to the boss, with its
  leader tier. The pod takes the grunt tier (6) or near it.
- **A battle pod moves differently.** Today's intruder flies the space chase
  (#390, the #192 tactical AI), leads the arrival through the breach and down
  the boulevard by air (#226), and roams the city 52 m over the street
  (#411). A Regult in the city would walk and jump. That movement, and the
  code that holds it (`core/guide/lead.ts`, `core/guide/roam.ts`,
  `core/mission/tactics.ts`, `core/ai/`), is written for the flying power
  armour.
- Smaller pieces tied to it: the first-contact glint (#268), its engine sound
  (#147), the target marker and lock reticle, and Lark's open idea #266 (the
  target bracket at first contact).
- **Canon first.** `Canon.md` has no entry yet for either pod. Robotech's
  names for them (the Zentraedi tactical battle pod and officer's battle pod;
  Regult and Glaug are the Macross names) need recording, with sources,
  before either is built.

## The death screen

David's brief (on the call): something like GTA's slow-motion fall under a
stylised "mission failed" screen, but **not bloody**, since this is a fun,
arcade-style game, and a moment where the player is **exasperated because
they were so close**.

- **The stamp reads "MIA"** (David).
- **No new bars or stats on it** (David). Whatever HUD was already on screen
  when you went down may stay, so damage the player could already see stays
  visible, but the death screen reveals nothing new. Scout's proposal to show
  the target's remaining health as a sliver of a bar is dropped with this.
- **Proposed, not settled:** the killing blow in about a second of slow
  motion (your fighter taking the hit, or on foot a Zentraedi's shadow falling
  over you), then a freeze-frame whose colour drains to an inked, sepia-ish
  comic panel, the MIA stamp slamming down in UN Spacy stencil lettering, then
  one press to retry. It is a `taste:ui` look, so it wants a card or a look in
  play before it is built.

## The three meters

Fuel, missiles and shields (David). Each is a bar of **ticks**; protoculture
adds ticks, raising the bar's maximum (David). Pickups refill a bar but never
past its maximum (Scout's call).

| | Refills by itself? | Pickup | Notes |
|---|---|---|---|
| **Fuel** | No (Scout's call, unopposed) | Fuel: an energy tank or updated gas tank, military hardware (David) | Drains **only in Fighter**, fastest on the afterburner; Guardian and Battloid move free (David). A full bar is just enough to get into a dogfight and beat the intruder (David). |
| **Missiles** | No (David) | Missile crates (David). Where they sit: UN Spacy supply caches or roadside ammo crates, not office buildings (Scout's call) | One missile bay, two loadouts (below). |
| **Shields** | Yes (David), after a few seconds without a hit (Scout's call; today it is 3 s, #227) | Shield pickups (David) | When they are gone, hits land on the hull (below). |

**The gun pod** needs no pickups: it recharges on its own, so you are never
unarmed (David). Today it never runs dry (#220); the loop gives it a charge
that drains while you fire and refills (Scout's reading of "regens over time").

### The missile bay

- **Guided salvos:** today's lock and swarm (#221), now counted instead of
  endless.
- **Dumbfire:** one unguided missile, shotgun-style. Where it hits it breaks
  all the glass around (#363), does heavy damage over a large area, and can
  hurt you if you fire it too close (David). Rare, one or two a run (Scout's
  call), so firing it is an event.
- **You carry one kind or the other, never both** (David), about three of
  either (David's rough number). Picking up the other kind replaces what you
  carry, and nothing explains it: the player learns it by doing it (David).

## Protoculture

- **What it is in the fiction:** any human culture that is not fighting
  (David). Today that is the Minmei doll; more kinds come later (David). See
  "Canon check" below on the word itself.
- **Every protoculture pickup adds a tick to every bar** (David; he weighed a
  choice of bar and an item-per-bar mapping and dropped both, the second
  because "fuel for your Veritech fighter comes from takeout doesn't seem
  right"). Fuel, missile, shield and repair pickups are military hardware,
  not culture (David).
- Protoculture lies around the city (David). The Zentraedi do not collect it:
  that would only reward waiting for them (David).
- **Finding it is existing work:** #361 places 1 to 3 pickups in some
  buildings, on different floors. #415 (in progress, Tower) adds the
  detector: in the Veritech no radar, but a subtle blip sound near a building
  that hides protoculture; on foot a small radar with pings, an upward
  chevron when the pickup is above you. David described it on the call as
  also showing a downward chevron when it is below, with the blips coming
  faster as you close in. Nothing here changes #415.

### The cassette

- A **cassette tape** of Lynn Minmei's song is protoculture: carrying it gives
  its tick to every bar like any other (David).
- You find it at a **record store** and play it on a **fixed stereo in a
  separate electronics shop**: a two-stop errand, both stops on foot (David).
  Fixed places, not a Walkman, so it costs time and exposure and the city
  gets lure points you learn run after run (David agreed).
- **Playing it costs the ticks it gave** (David): a bit of strength traded for
  a moment of control.
- When it plays, a quick cutscene shows a Zentraedi from behind; it turns and
  looks up as if it hears something, then walks slowly to the music and stands
  there mesmerized (David). **Every Zentraedi in earshot** is transfixed until
  you attack it (David). Straight out of the show, where Minmei's songs stun
  the Zentraedi.
- **The boss only staggers** (David): on hearing the song it clutches its
  head for a few seconds, then shakes it off and comes back angrier. That
  gives a window for a big hit, so the tape is never worthless against it.
  Ordinary Zentraedi nearby are still held, so the song can clear the boss's
  escorts.
- **The stereo does not survive its building being wrecked** (David). The
  song cuts out and the lure breaks, so where you spring the trap matters, and
  your own destruction can ruin it. Today buildings stand (#10 chose damaged
  states, with collapses only as rare set pieces), so this bites only where
  the stereo's building can be wrecked.
- **The tape loops until the stereo is destroyed,** with no timer (David).
  A Zentraedi blows up hard, so destroying one beside the stereo usually
  takes the stereo with it and frees the rest; a big enough missile can take
  the stereo and the whole cluster at once (David: "I think I'm okay with
  that"). A wave ends only when every Zentraedi in it is destroyed, so a loop
  left playing can't stall a wave, and a stereo still playing can catch the
  next wave's arrivals (David is fine with that).

## Damage and repair

- **Shields down:** a few hits on the hull and you are destroyed. There is no
  HP bar (David). Getting close shows as cockpit alarms, sparks, and the
  **smoke trail** the intruder already wears when it is hit (David).
- **Hull damage stays until you repair it** (David chose repair over Scout's
  "heal between waves").
- **Repair:** go on foot to a **UN Spacy depot**, bring back a toolkit, and
  hold a button while a radial fix meter fills, exposed the whole time (David).
  **One toolkit repairs all** the damage (David).
- **On foot, almost any hit from the enemy kills you** (David). The pilot has
  no weapon (#223).

## The Zentraedi in the city

- **What they are doing:** sweeping the city block by block, hunting, peering
  into windows, now and then stopping to puzzle over something human, like a
  car or a billboard (Scout's proposal; David: "pretty good"). Why they sweep
  (Scout suggested a route deeper into the SDF-1) is open.
- **Noise draws them** (David agreed): afterburner, gunfire, breaking glass, a
  hard landing. So on foot you are vulnerable but quiet. The cassette is the
  loudest sound in the city.
- **Alert states, as in Metal Gear** (David):
  1. **Unaware:** going about the sweep.
  2. **Heard something:** the head turns to the sound, its sensor glows, a
     **?** appears, and it comes to investigate.
  3. **Spotted you:** a **!**, a sharp musical sting, and it charges. On foot
     the sting should feel like your heart dropping.
- The enemy shows that it heard you; the HUD does not. David **rejected** an
  inked sound-ripple around the player.
- Builds on today's city intruder (#411), which already wanders, shoots up
  buildings, backs off from a Veritech and hunts a pilot on foot.

## What fits what is already settled

- **Death returns.** #235 (B) and `CutList.md` left death to the roguelite
  loop; this is that call. The cut-list row for death can close when it is
  built.
- **Missiles become finite.** #221 made them endless with a reload, as
  invented for play; the loop replaces that with a counted bay.
- **The ?, ! and radial are symbols, not words**, so they sit with #187's "no
  words" rule. The meters are bars, against #235's "no bars"; David has
  agreed to small tick bars (see "Answered after the first draft").
- **On foot stays weaponless** (#223) and keeps the heist rhythm (#223).
- **Glass and breakables are the dumbfire's payoff** (#363, #224).

## Canon check

- **Protoculture.** In Robotech the word means the energy that powers
  Robotechnology and the Veritechs; the Zentraedi's weakness is human
  *culture*, a separate thing (`Canon.md`, Terminology: "different meaning
  entirely in Macross"). Calling culture items "protoculture" mixes the two.
  The game shows no words, so a player never reads it; it matters for code,
  tickets and anything player-facing later. Recommendation: keep "protoculture"
  out of player-facing text, and decide the in-code name once, when the loop
  is built.
- **Who the waves are.** Battle pods as fodder and the officer's pod above
  them is the show's own order. The boss stays the Female Power Armor, a
  Quadrono machine fighting alongside Zentraedi pods, which belongs. The pods
  need `Canon.md` entries in Robotech's names (see "The waves").
- **Minmei's song stunning the Zentraedi** is canon. A record store in Macross
  City is an invention that belongs.

## Answered after the first draft

David answered the first draft's open questions on the call, 2026-12-09,
from about 11:22 AM PT. The waves have their own section above.

- **The meters show as small tick bars in the Cel cockpit style**
  (Decisions/0011), small and out of the way (David: "that sounds right").
  The shield's bubble still shows the shield in the world. The look itself is
  still a `taste:ui` card when the meters are built.
- **Base bars can win wave one** (David agreed). Base fuel alone is enough to
  beat the intruder if you fly well. Protoculture and pickups are what carry
  you through waves two and three.
- **Parked Veritech:** the Zentraedi can attack it if they see it, but a
  parked Veritech makes no noise, so it only draws them by being seen (David).
  That rewards parking it out of sight, never on a rooftop. This replaces the
  first draft's "it is never destroyed".
- **You are alerted when your parked Veritech is under attack**, so you can
  get back to it (David).
- **If it is destroyed, a spare comes up:** somewhere on the far side of the
  city, bay doors open in the ground and an empty Veritech is pushed up. You
  have to make it all the way there on foot, a dangerous run (David: "a cool
  moment"). This replaces the proposal that losing it ends the run.
- **One spare per run;** lose the second Veritech and the run ends in MIA
  (David: "I think so").
- **You keep your protoculture ticks, but the spare comes up nearly empty:**
  base fuel and the gun pod, no missiles and no toolkit (David chose this
  version over wiping the ticks). His reason: if the spare wiped your gains,
  you might as well die and start a fresh run; "what makes it worthwhile to
  make that run is that you're keeping your current run alive."
- **The city is randomized**, because this is a roguelike and you relearn the
  city (David). **A new layout each fresh game, kept the same across deaths;
  pickups, crates and patrols move every run** (David: "Yes, it should", to
  that proposal). A city that big takes a few runs to learn, and that learning
  is your progress.

## Open questions

Ranked, most important first, each with a recommendation.

1. **What starts the next wave?** Clearing a wave, then a fixed quiet spell, or
   you choosing when? Recommendation: a quiet spell that starts when the wave
   is cleared, with rumbles through the ceiling as the warning, tuned by feel.
2. **How fast is the restart?** Recommendation: a death puts you back at the
   arrival through the breach, skipping the launch intro (#65) and the space
   chase, so a death in wave one is playing again within seconds.
3. **Does a hit that doesn't kill wake a transfixed Zentraedi?** The rest
   of the song is settled: it loops until the stereo is destroyed, the boss
   only staggers, and a wrecked building silences the stereo.
   Recommendation: a hit wakes only the one you hit.

Smaller things to settle when the work is near:

- **Phone controls:** collecting, playing the stereo and the hold-to-repair all
  go on the one context button in the thumb column (#222's Get out slot).
- **Carried items:** a toolkit and a cassette are a tiny inventory, against
  #223's "no inventory management". Show what you carry, never a menu.
- **The intruder's "wary" behaviour** (#411) backs off from a Veritech, but a
  spotting Zentraedi charges. Which one wins in the machine wants a playtest.
- **The next biome:** whether it runs the same three-wave pattern.
- **Out of fuel in the air:** drop into Guardian on your own, or fall?
  Recommendation: drop into Guardian, never fall.
