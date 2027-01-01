# Canon

Robotech world facts, so agents can make independent decisions without getting
the IP wrong. See `CONSTITUTION.md` §5 for the fidelity rule: real Robotech
things must be accurate, invented things must belong.

When you research a canon fact in order to use it, add it here rather than
letting the next agent re-derive it. **Record the source alongside the fact,
and say how confident it is.** A number with no source is how a generic mech
game starts.

Confidence markers used below: **[solid]** multiple independent sources agree ·
**[contested]** sources disagree, the chosen value and the alternatives are
both recorded · **[unverified]** believed true, not yet checked against a
source.

---

## Terminology

**The trap:** Robotech is Harmony Gold's adaptation of three unrelated Japanese
series, and it renamed almost everything in *Super Dimension Fortress Macross*.
Most reference material online is Macross, not Robotech. Using a Macross term
in player-facing text is exactly the "generic mech game wearing Robotech names"
decay the constitution warns about — only backwards.

**Use the Robotech column. Always.**

| Robotech (use this) | Macross (do not use) |
|---|---|
| Zentraedi | Zentradi |
| Veritech Fighter | Variable Fighter |
| Battloid | Battroid |
| Guardian | GERWALK |
| Female Power Armor / Quadrono power armor | Queadluun-Rau |
| Male Power Armor (Zentraedi battle suit) | Nousjadeul-Ger |
| Quadrono Battalion | Meltrandi |
| Robotechnology | Overtechnology |
| Protoculture | — (different meaning entirely in Macross) |

**On screen, five names are replaced (David, 2026-12-27, #3479, and 2026-12-28
UTC, #3492; `Decisions/0025-davids-names-on-screen.md`).** A player reads "jet
fighter" for Veritech, "idol" for Minmei, "Miss Idol" for Miss Macross, "Star
Defense Fortress 1 (SDF-1)" for the SDF-1 and "City Section 2" for Macross City. The facts in this file keep the show's names.

The three mecha modes, in Robotech names, are **Fighter**, **Guardian** and
**Battloid**. [solid]

Note on this repo (#277): the intruder in the game is **a Queadluun-Rau
power armour in a non-canon paint scheme**, not a Quadrono Battalion machine.
The model we ship, "Meltrand Queadluun-Rau Power Armor" by buritai (CC-BY-4.0,
see `CREDITS.md`), is the right mecha in the author's own grey and olive with
yellow accents. David chose to keep that paint (#277, B) rather than recolour
it to Quadrono blue, so the game does not claim a unit for it and names no
ace as its pilot. The craft id is `queadluun`.

**Its guns (#411).** The Macross Compendium's armament for the Female Power
Armor: "Primary Cannon: two medium-bore simultaneously-firing impact cannon";
"Secondary Gun: two air-to-air high-speed-rotating tri-barrel laser pulse
gun"; and four short-range micro-missile launchers, 126 missiles standard. It
gives no calibres and no mounts. [solid]
<https://macross.anime.net/mecha/zentradi/aerospace_craft/QueadluunRau.html>
In the game the city intruder fires the pulse guns in bursts and the impact
cannon in pairs (`src/core/guide/roam.ts`); its missiles are not used yet.
It is a power armour, not a Regult-family battle pod.

Note on this repo: the asset folder `assets/source/meltrandi/` is named after
the Macross term because that is what the Sketchfab author called the upload.
The folder name is an implementation detail. Nothing the player sees should
say "Meltrandi".

## Factions

- **United Nations Spacy / Robotech Defense Force (RDF)** — the human side.
  [solid]
- **Zentraedi** — giant humanoid alien warrior race, cloned, bred for war.
  Their male and female forces are segregated. [solid]
- **Quadrono Battalion** — the Zentraedi female power-armor unit. Led by
  **Miriya Parina Sterling**, first officer to Commander Azonia and held to be
  the greatest Zentraedi warrior; she later defects to the RDF after marrying
  Max Sterling. The Female Power Armor is their mecha. [solid]
  <https://robotech.fandom.com/wiki/Miriya_Sterling>
- **Botoru Battalion** — Khyron's unit. Relevant here only because it is the
  unit the Quadrono is most often confused with. [solid]

**Unit colours, which matter for texturing:** Quadrono Battalion power armor is
**blue**; Botoru Battalion is **green**. A Female Power Armor
painted as Quadrono would be blue, not green. The intruder in this game is not
painted as one (see the note above, #277). [solid]

Do not write "Milia Fallyna Jenius" anywhere. That is the Macross character
Miriya was adapted from, and sources mix the two constantly.

## Mecha

### Dimensions

These are the numbers the asset pipeline normalises models against
(`tools/assets/config.ts`, `realWorldLength`). Scale is one of the few things
that makes a scene feel real or feel like toys, and all three of these are
*largest dimension*, which is not the same axis for each.

| Mecha | Figure | Which axis | Confidence |
|---|---|---|---|
| SDF-1 | **1,210 m** | length | [solid] |
| VF-1 Valkyrie, Fighter mode | **14.23 m** | length | [solid] |
| Female Power Armor | **16.75 m** | height | [contested] |
| Destroid Monster | **22.5 m** | height | [solid] |

- **SDF-1: 1,210 m.** The Macross Compendium gives 1210 × 496 × 312
  (L × W × H), and RPG reference material repeats 1,210 m. A figure of
  1,200 m circulates but appears only as a rounded or post-refit
  approximation. Source:
  <https://macross.anime.net/mecha/united_nations/ships/macross/index.html>

- **VF-1 Valkyrie: 14.23 m in Fighter mode.** The other two modes are
  **11.3 m** (Guardian) and **4.0 m** (Battloid) — note that Battloid's 4.0 m
  is a *length*, not its standing height, which is why mode figures cannot be
  compared directly. Source:
  <https://en.wikipedia.org/wiki/VF-1_Valkyrie>

- **Guardian, the VF-1's middle mode (#218).** The legs are the engines
  and intakes, swung down and forward under the fuselage. The arms are stowed
  between the engines in Fighter mode and fold out from behind the legs. The
  hands hold the gun pod like a very large rifle. The mode was meant for landing
  in a combat zone able to defend itself. It proved useful low and slow in the
  air and for flanking on the ground: a walker that can still fly. Source:
  <https://en.wikipedia.org/wiki/VF-1_Valkyrie>. That is Macross material, but
  the airframe and its modes are the same in Robotech. [solid] The page lists
  the gun pod as a three-barrelled 55 mm with 200 rounds, and does not say where
  it rides in Fighter mode. [unverified against a Robotech source] The game's
  transform is the source rig's own clip (`tools/assets/config.ts`,
  `VF1_GUARDIAN`). The page does not say Guardian hovers on its leg thrusters.
  The game lets boost hold it up in the air, and that part is invented.
  [unverified] Guardian's 11.3 m figure is a length; the game's model stands
  about 9 m tall in it, soles to the top of its FAST pack.

- **Battloid, the VF-1's robot mode (#219).** A humanoid of about **12.7 m**
  (12.68 m tall, 7.3 m wide, 4 m deep): the fighter folded up into a robot.
  The legs are the engines, straight now and bending the right way; the sides
  of the nose become the chest and shoulders, where the arms attach; the laser
  turret becomes the head. Source:
  <https://en.wikipedia.org/wiki/VF-1_Valkyrie> (Macross material; the airframe
  is the same in Robotech). [solid] Head lasers by variant, in Robotech too:
  one on the VF-1A, two on the VF-1J (one each side of the head), four on the
  VF-1S. [solid] The gun pod is the GU-11, a three-barrelled 55 mm with 200
  rounds; the page does not say how Battloid holds it. [unverified against a
  Robotech source] The game's Battloid is the rest of the source rig's own clip
  (`tools/assets/config.ts`, `VF1_BATTLOID`): the gun pod in the right hand, the
  wings folded on the back. The model stands about 14 m from its soles to the
  top of its head lasers, about 10% over canon, at the fighter's canon 14.23 m;
  the 4.0 m Battloid figure is its depth, not a height.

- **Vermilion Squadron's paint: Rick Hunter's VF-1J (#4281).** White all over
  with red trim, black gun and head lasers, a green visor and dark intakes. The
  official picture shows a red stripe over the head, a red triangle on the
  shoulder, a red bar on the forearm and red lamps: that the VF-1J is the Veritech
  Rick flew leading the squadron, and its two head lasers, are on the same page.
  [solid] From photographs of the licensed Hi-Metal toy: red chevrons on the
  chest, a red stripe with the UN Spacy kite on each wing, red bars on the
  forearms, a red band under each knee, red ventral fins, dark feet and a black
  ring round the nose. [toy, so likely] Sources:
  <https://robotech.com/roboverse/mecha/veritech-vf-1j> (which spells it
  "Vermillion"; we write Vermilion) and
  <https://mechadamashii.com/toyskits/toys-vf-hi-metal-vf-1j/>. Our two models
  have four head lasers, as a VF-1S does: the makers' shapes, left as they are.
- **The gun pod: the GU-11 (#220).** The VF-1's standard weapon is an
  external **55 mm three-barrelled gatling gun pod, the GU-11, made by Howard,
  with 200 rounds, fired at 1,200 rounds a minute**. In Fighter mode it is
  mounted under the central fuselage; in Guardian and Battloid it is held in
  the manipulator hand, or stowed on an arm hard point. In Guardian the hands
  hold it "in all respects as a very large automatic rifle". Sources: the
  Macross Compendium, <https://macross.anime.net/wiki/VF-1_Valkyrie>
  ("Standard external 55 mm Howard GU-11 three-barrel gatling gun pod with 200
  rds fired at 1200 rds per minute; mounted under central fuselage in Fighter
  mode or in manipulator or stored on arm hard point in GERWALK and Battroid
  modes"), and <https://en.wikipedia.org/wiki/VF-1_Valkyrie> (GU-11, 55 mm,
  three barrels, 200 rounds; no rate). [solid for Macross; unverified against a
  Robotech source] Both are Macross material; the airframe and its gun are the
  same on screen in Robotech, but no Robotech technical reference was found
  (MAHQ's pages served no VF-1 text when fetched). Neither source gives the
  round's type or its muzzle velocity. **In this game** the gun fires at the
  canon 1,200 a minute (`GUN` in `src/core/gun/gun.ts`); its 900 m reach, the
  rounds' 1,500 m/s and the endless magazine are invented for play (the
  200-round magazine is on `CutList.md`). In Fighter (#547) it fires from
  where the game's rig holds the pod at the Fighter end of its clip, beside and
  just under the fuselage (`FIGHTER_MUZZLE`), straight down the nose; the
  rounds carry the aircraft's speed. Robotech says Guardian and Battloid,
  never GERWALK or Battroid (Terminology).

- **The missiles: four underwing hardpoints (#221).** The VF-1 carries its
  missiles on **four pivoting hardpoints under the wings**. The Macross
  Compendium lists the loads: **twelve AMM-1 hybrid guided multipurpose
  missiles, three a hardpoint**; or twelve Mk-82 bombs, three a hardpoint; or
  **six RMS-1 anti-ship reaction missiles**, two on each outboard hardpoint and
  one on each inboard; or **four UUM-7 micro-missile pods, one a hardpoint,
  each with up to fifteen Bifors HMM-01 micro-missiles**. The FAST Pack adds
  micro-missile pods (NP-AR-01) under the fuselage in Fighter and on the lower
  arms in Guardian and Battloid (the source's GERWALK and Battroid); the GBP-1S
  armor carries its own micro-missiles for Battloid. Sources: <https://macross.anime.net/wiki/VF-1_Valkyrie> (the
  four hardpoints and every load above, Bifors as the HMM-01's maker) and
  <https://en.wikipedia.org/wiki/VF-1_Valkyrie> ("four underwing hardpoints
  holding up to twelve medium-range AMM-1 missiles", "six RMS-1 large
  anti-ship reaction missiles or four UUM-7 micro-missile pods containing up to
  15 Bifors HMM-01"). [solid for Macross; unverified against a Robotech source]
  Both are Macross material. A Robotech roleplaying sourcebook, as quoted on a
  fan wiki, gives each hardpoint three medium-range missiles, two long-range
  missiles or one mini-missile pod of fifteen: the same airframe with other
  names; not checked against the book. [unverified] Neither source says which
  modes fire the underwing missiles; on screen the swarm comes from the
  fighter.
- **The wings' sweep (#2978).** A Macross fan site's specifications for the
  VF-1 give the span as "12.12 / 14.78 meters (20 / 42 degrees of Wing Sweep)".
  Source: <https://valkyrie.sourceforge.net/HTML/vehicledata.htm>. [unverified:
  one fan source, Macross material, not checked against a Robotech source]
  **In this game** the wings go 26 degrees further back than the model's own
  pose, and only on boost, in Fighter, in the city: both are invented for play
  (`src/render/wingSweep.ts`).
- **The crouch before the catapult (#2980).** The F-14, a main inspiration for
  the VF-1 (<https://en.wikipedia.org/wiki/VF-1_Valkyrie>), lowers its nose
  strut to "kneel" for a catapult launch. Source:
  <https://f14.manuals.heatblur.se/systems/flight_controls_gear/gear_ground_handling.html>
  (a flight simulator's manual, read as a search extract). [unverified] No
  source found shows a Veritech doing it. **In this game** the nose sinks 4
  degrees and springs up as the catapult fires: invented for play
  (`src/render/catapultCrouch.ts`).
- **The feet steering in flight (#2979).** The VF-1's legs are its engines and
  the tail nozzles are its feet (Guardian and Battloid). [unverified] No source
  found says they steer the fighter in flight. **In this game** they tilt with
  the stick, and that is invented: it changes only the look, not how it flies
  (`src/render/feetSteer.ts`).
- **The "Itano Circus".** The show's missile swarms, many missiles on
  curling, crossing smoke trails, are animator Ichirō Itano's way of drawing
  aerial combat, which became famous through the dogfights of The Super
  Dimension Fortress Macross (1982), the series Robotech adapts. Source:
  <https://en.wikipedia.org/wiki/Ichir%C5%8D_Itano> ("a highly stylized and
  acrobatic method of depicting aerial combat and dogfights"). [solid]
- **In this game (#221):** the missiles are the fighter's. A salvo is twelve
  micro-missiles, three from each hardpoint's pod (the UUM-7 load, fired
  three at a time), and the pods reload: the endless supply and the reload
  are invented for play, the canon pods hold sixty between them. Guardian and
  Battloid fight with the gun pod; missiles there (the FAST Pack's arm pods)
  are a later extension. `MISSILE` in `src/core/missile/missile.ts`.
- **On screen (#1298, David):** "Swarm Missiles" and "Heavy Rocket" are the
  game's own names for the VF-1's micro-missile salvo and its unguided rocket
  (the code's `missile` and `dumbfire`), not canon designations.

- **Female Power Armor: 16.75 m, contested.** The Macross Compendium gives
  16.75 m overall height with a bracketed alternate of 18.8 m, and the movie
  specification gives 17.1 m. Mass 32,500 kg. **No Robotech-specific figure has
  been confirmed** — the two Robotech sources both failed to retrieve
  (oocities.org refused the connection; robotech.fandom.com returns HTTP 402).
  16.75 m is in use because it is the best-sourced of the three, not because
  the question is closed. If a Robotech technical reference turns up, check it
  and update this row. Source:
  <https://macross.anime.net/mecha/zentradi/aerospace_craft/QueadluunRau.html>

- **The battle pods (#436).** Robotech calls the Regult the **Tactical
  Battle Pod** (or just "battle pod") and the Glaug the **Officer's Pod**.
  Use those names in anything a player reads. [likely] The Macross Compendium gives
  the Regult **15.12 m** overall height. Its missile carriers, which swap the
  dorsal laser guns for missile launchers, are taller: the light carrier is
  **18.67 m** high, 9.86 m wide and 8.2 m long, and the heavy carrier is
  19.12 m. The Glaug is **16.55 m** high, with a bracketed (uncertain) 11.4 m
  width and 12.66 m length. [solid, Macross figures] Sources:
  <https://macross.anime.net/wiki/Regult>, <https://macross.anime.net/wiki/Glaug>.
  In this repo, the SD figures in `assets/source/sd_macross/` are scaled to
  these heights: the Regult to the light carrier's (it carries two dorsal
  launchers), the Glaug to 16.55 m, and Miriya's armour to the 16.75 m above.
  Miriya's own Female Power Armor is **red**, which sets it apart from her
  squad's. Robotech reuses the Macross footage, where Milia's is red. [likely]

- **Tactical Battlepod (Regult) (#448).** Robotech's own database calls it
  "Battlepod, Tactical", also "Regult" or "Esbeliben Regult": "the standard
  Zentraedi infantry mecha that is most frequently encountered", the
  Zentraedi's fodder, crewed by **one Zentraedi pilot**. It **walks** on its
  reverse-jointed legs, which "allow it to advance or jump quickly past most
  obstacles", and "can utilize its multiple thrusters to navigate challenging
  surface terrain or maneuver in space combat": it fights in space and on the
  ground. Armour "was sacrificed for mobility", so it takes fire badly.
  Robotech gives 17.4 m, 37 t and a top ground speed of **282 km/h**. Guns:
  two quadruple-barrelled medium beam cannons on the front, two light cannons
  underneath, two light pulse beam cannons on top. [solid]
  <https://robotech.com/roboverse/mecha/battlepod-tactical>. The Macross
  Compendium agrees on one pilot, the walking legs, short jumps on thrusters
  in the soles and propulsion rockets on the sides of the body.
  <https://macross.anime.net/wiki/Regult>

- **Officer's Battlepod (Glaug) (#448).** Robotech: "Battlepod, Officer's",
  also Roiquonmi Glaug, a "Zentraedi Field Command Mecha" with **one pilot**,
  "issued to most higher officers" who lead Regult forces in the field, "both
  a capable ground fighter and an effective space fighter", its "four main
  engines and numerous smaller engines" making it nimble in space. Top ground
  speed 281 km/h. Guns: a heavy beam cannon on top, six short-range 150 mm
  missiles on the cockpit's flanks, two quadruple-barrelled medium beam
  cannons, two medium and two light cannons. [solid]
  <https://robotech.com/roboverse/mecha/battlepod-officers>. The Macross
  Compendium gives it the Regult's reverse-jointed legs and more thrust:
  "Glaug relies almost exclusively on vernier thrusters for flying controls.
  Thrust surpasses Regult and compares favorably with a variable fighter (VF)
  in maneuverability." It gives no thrust figures and does not say where the
  thrusters sit. [solid] <https://macross.anime.net/wiki/Glaug>
  **In this game (#770):** that thrust is why the Glaug hops further than a
  Regult and boost-hovers over cars and low walls. Its boosters being on its
  back is this game's reading (David's #770), not a sourced fact.

  **In this game (#448, Options > Experimental > Battle pods):** the intruder
  you chase in space and follow into Macross City is a tactical battlepod. It
  flies the space chase and the way in on its thrusters, as the database
  allows, and once loose in the city it walks the streets and jumps on them.
  The officer's battlepod walks the same way. Their guns in the game are still
  the city intruder's bursts and paired shells (`guide/roam`), not yet their
  own canon loadout. The Female Power Armor is wave three's boss.
  **Since #1289 the boss is Miriya Parina Sterling's own Queadluun-Rau**, in
  her red (above): tipatat's SD figure (`CREDITS.md`), scaled to the Regult's
  18.67 m rather than her contested 16.75 m, so she is never shorter than a
  battle pod (David, 2026-12-14), her proportions kept. Her rounds leave the
  tri-barrel pulse guns under her forearms (the secondary gun above). The
  grey-olive power armour of #277 is still the space intruder's look with the
  pods off (`?pods=off`); the boss is Miriya's Queadluun-Rau (#1485).
  Her name in Robotech is Miriya, never "Milia" (that is Macross).

- **Male Power Armor (Nousjadeul-Ger) (#2047).** The Macross Compendium:
  "Flemenmik Nousjadeul-Ger", a "Zentradi general-issue powered suit"
  (equipment type "Battle Suits") with **one pilot**, the latest of the
  Nousjadeul series. **16.40 m** overall (the movie version 16.8 m), 34.7 t,
  an estimated 11.8 m wide and 8.4 m long. Humanoid, "closer to the Zentradi
  body than the Queadluun": a head turret with one camera eye in its centre,
  a large backpack with three thrusters, three auxiliary boosters on the back
  of each calf, the cockpit hatch in the upper chest. Guns: a large-bore
  liquid plasma cannon over the rear right shoulder, a rapid-fire impact
  cannon, and hand-held weapons, among them a laser machine pistol and a
  short-range electron beam assault rifle. [solid, Macross figures]
  <https://macross.anime.net/wiki/Nousjadeul-Ger>. The Compendium gives no
  colours, and no source checked confirms one; tipatat's figure is green.
  **Robotech's name: the Male Power Armor**, the counterpart of the
  Female Power Armor (Palladium's Robotech role-playing game uses it).
  [likely] robotech.com's database has no entry for it (checked 2026-12-18);
  use "Male Power Armor" in anything a player reads, never "Nousjadeul-Ger".
  **In this game (#2047, always on since #2251):**
  tipatat's SD figure of it (`CREDITS.md`, kit item `battlesuit`), at
  16.40 m, its gun in its left hand. It is a look some tactical battle pods'
  slots wear (spotlit at wave 6 since #2252): the pod's hits, mind and guns, on a man's legs.
  The collection's blue Queadluun-Rau was not added: in the Quadrono's blue it
  would read as the endless boss (#1831), Miriya's armour painted blue.

For reference, that puts the SDF-1 at roughly **85×** the length of a Veritech
in Fighter mode. A Veritech alongside it is a speck, and the game should sell
that rather than quietly fudge it.

> **In this game: the SDF-1 is 5× its canon size, about 6,050 m.** A
> deliberate departure from the 1,210 m above, which stays the canon fact.
> David decided it on [#96](https://github.com/baldie/Robotech/issues/96)
> (option B) after the canon-size ship read too small; see
> `Decisions/0014-sdf1-scale.md`. The asset is still built and checked at
> 1,210 m; the game scales it at runtime by `SDF1_SCALE` in `src/core/sdf1.ts`.
> In the game the ship is roughly **425×** a Veritech's length. Anything
> checked against canon size (the Prometheus deck, the arms, the breach) is
> measured on the canon-size model and scaled with it.

### The SDF-1's paint and markings

- **Colours: not documented by any source found.** The Macross Compendium's
  class page (<https://macross.anime.net/wiki/Macross_Class>) gives history,
  dimensions and armament, nothing on paint; the Robotech database and the
  fandom wikis were unreachable (fandom returns HTTP 402). A modeller's forum
  thread describes the ship's look in the series as "blue/white", which is a
  fan's description, not a reference. [unverified]
- **What the game uses: the repo model's own paint** (`assets/source/sdf1`,
  Hakuru15, CC-BY-4.0), measured on its textures on 2026-12-06 (#144): light
  grey (sRGB 188,188,188) and dark navy (16,23,41) over nearly all of it, red
  (198,5,5) bands on the carrier arms and torso, with cyan and slate on the
  bridge windows and sensors. That matches the light-grey-and-dark-blue ship
  with red accents remembered from the animation. `src/render/hull/looks.ts`
  `PAINT` holds those values. [unverified as canon; solid as the model's]
- **Markings: none in the game.** No source found documents which markings the
  hull carries (an emblem, hull number or lettering) or where. The surface
  detail added in #144 is seams, plate tone and paint edges only, so nothing
  is invented. If a reference turns up, check it before adding any. [unverified]
- **Deck surfaces (#183): generic, not canon.** The Prometheus's flight deck
  gets deck slabs, non-skid, tie-downs, wear, and a catapult track with a
  dashed launch lane in the hull's own grey. The Daedalus is an amphibious
  assault ship, not a carrier, so its flat deck gets only the slabs,
  non-skid and wear: no tie-downs, catapult or launch lane
  (`src/render/hull/surfaces.ts`). These are working surfaces, not
  identifying markings: no emblem, number or lettering is added.
  The model's own white deck lines stay as they are.

### The SDF-1's arms

The SDF-1 reconfigures. In its **attack configuration** (the humanoid-ish
standing form it adopts for combat) two ships dock as its arms:

- **Prometheus** — a supercarrier (hull number CVS-101). This is the
  **aircraft carrier arm**, it docks as the **left arm**, and it is where
  Veritechs launch from. [solid]
- **Daedalus** — an amphibious assault ship (hull number SLV-111). It docks as
  the **right arm**, and it is the arm used for the *Daedalus Attack*: the
  SDF-1 gathers its Pinpoint Barriers at the ship's bow, punches it straight
  into an enemy hull, and unloads Destroids inside. [solid]

Sources: <https://robotech.fandom.com/wiki/Daedalus>,
<https://robotech.com/roboverse/term/daedalus-maneuver>,
<https://macross.fandom.com/wiki/CVS-101_Prometheus>. The *Macross* movie
differs — there the Prometheus does not dock as an arm at all — but the series
continuity Robotech adapts is the one above.

The hero's carrier launch in the thin slice launches from the **Prometheus**,
not the Daedalus. The Prometheus is the one with a flight deck.

The repo's SDF-1 model is in attack configuration — its node names are `head`,
`torso`, `left`, `right` and `Cannon` — so the arm geometry is present in the
source asset.

**The new SDF-1 (#281, #282; the standard since #595, the old one behind Options > Experimental > Old SDF-1)** is David's
CGTrader purchase. Its arms are two carriers the modeller names `ARMD01` and
`Armd02`, both with flight decks (marked 20 and 10): the *Macross* movie's ARMD
carriers rather than the series' Prometheus and Daedalus above, which differ (the
Daedalus has no flight deck). [unverified: read from the model's node names and
decks, not from a reference] It stands at canon size: the 1,210 m is fitted to
its cruiser (rest) pose's length, and posed in attack mode it is 1,278 m to the
tips of its gun booms. The game launches from its left arm, in the Prometheus's
place; nothing in the game names the carriers. Flagged for David's card on
#282, not changed.

### Pinpoint Barrier

The SDF-1's **Pinpoint Barrier System** forms a few small, movable disc
barriers on the hull, each placed by hand by the bridge operators (three of
them, on trackballs), so the ship can catch incoming fire where it lands. Dr.
Emil Lang built it from the fold system's leftover energy. Later the barriers
are gathered at the Daedalus's bow for the Daedalus Attack (above). [solid]

- The game shows **at most one disc at a time**, about 300 m across, sliding
  over the battle-facing hull to catch a short burst of Zentraedi fire
  (`src/core/barrier/`, #265, standard since David kept it, 2026-12-09).
- **Colour:** pale green glow, white-hot at the impact (on-screen reference,
  David 2026-12-09). The frame shows a pink Zentraedi beam striking a glowing
  pale mint-green disc on the hull: a near-white hot core where the beam lands,
  a soft glowing edge and faint crackle lines across it. The game's bolts stay
  pink.

Sources: <https://robotech.fandom.com/wiki/SDF-1> (Pinpoint Barrier section),
<https://robotech.com/roboverse/term/omni-directional-barrier-system>.

### Zentraedi warships

What the battle backdrop (#60, #126; `src/render/battle/`) depicts.

- **Zentraedi Destroyer (Thuverl Salan): 2,300 m long.** Robotech's own
  database calls it the *Zentraedi Destroyer*, with the aliases *Thuverl Salan*
  and *Heavy Cruiser*: 2,300 × 880 × 756 m (L × W × H), "the best candidate for
  the title of standard Zentraedi battle vessel", forming "the backbone of the
  Zentraedi fleet". Source: <https://robotech.com/roboverse/mecha/zentraedi-destroyer>
  [solid]. The Macross Compendium agrees on 2300 × 880 but gives 410 m high,
  heads its entry "approximately 2000 (length)" and calls it the standard
  battleship: <https://macross.anime.net/mecha/zentradi/ships/ThuverlSalan.html>.
  Use 2,300 m. A 1.5 km figure for it circulates; neither source supports it.
- **Who fights:** Zentraedi warships against the SDF-1 and the RDF (Factions,
  above). [solid]
- **Zentraedi Flagship: 4,024 m long.** Robotech's database lists the
  *Zentraedi Flagship* (alias *Nupetiet Vergnitzs*) at 4,024 × 601 × 653 m
  (L × W × H) and 170,000,000 t, with a crew of 3,100 plus 4,000 pilots and
  8,000 troops. It calls the class the flagship of the Zentraedi armada,
  built for command and control, and names Breetai's ship as the one that
  mattered most to Earth: it served briefly as Earth's flagship before the
  SDF-3. Armament: six main particle cannon (four at the nose corners, two on
  the upper forward hull), about 200 beam turrets, torpedo tubes and missile
  turrets. Source: <https://robotech.com/roboverse/mecha/zentraedi-flagship>
  [solid]. The Macross Compendium gives about 4000 × 600 × 620 m and the same
  170,000,000 t: <https://macross.anime.net/mecha/zentradi/ships/nupetiet_vergnitzs/index.html>
  [solid, agrees within 5%]. Use 4,024 m.
- **Flagship appearance:** the database's own views show a long, slender,
  rounded hull, several times longer than it is deep, its skin lumpy and
  pitted rather than flat-plated; a screen capture there shows a grey-green
  hull with a band of blue light and amber lights along its underside. [solid
  for the outline; colour from one capture] A fan reference says the main gun
  fires with the hull's two sections separated horizontally, and that Zentraedi
  capital-ship armour is generally dark green:
  <https://www.oocities.org/tokyo/harbor/6827/CapitalShips.htm> [unverified].
- **Hull colour: not documented** in words by either primary source. The
  game's grey-green is a taste guess from the database capture above.
  [unverified]

The game's backdrop warships use two models (#212).

- **The large ships, the heroes,** use a **third-party model of the
  flagship class**: cardo2014's "Nupetitet Vergnitz" from Sketchfab
  (CC-BY-NC-SA-4.0, `CREDITS.md`), which David chose. The game scales it to the
  canon 4,024 m. Its proportions are its author's: about 4,024 × 303 × 505 m,
  half the canon width and about a quarter lower. It keeps the author's paint, a
  blue-grey upper hull over an olive-grey lower one with amber lights, unless
  `?hulls=ng` recolours it grey-green. That paint is a texture projected from a
  side-view photograph, not a sourced colour.
- **The smaller, more distant ships** use an **original model** in the
  Zentraedi idiom, built at the flagship's 4,024 m by `tools/flagship/` (no
  drawing or third-party model was copied). It has a long organic hull with a
  split prow, a ventral keel, a dorsal command tower, swept fins and an engine
  cluster, painted grey-green with amber window rows and blue strip lights. It
  is about 4,024 × 570 × 710 m, a little deeper than the canon ship. Before #212
  it drew every ship, and `?hulls=gen` (or `a`) still does.

`?hulls=flat` keeps the flat silhouettes of no one class that came before
both. Nothing the player sees names them. The battle is drawn on a
camera-relative shell, so a ship's size there is its angle on screen, not
metres. The smaller ships keep the angles they had before #212. A 2.3 km
destroyer (above) spans 26 degrees from about 5 km off, and the hero hulls
(24-38 degrees) read as the 4 km flagship 7-12 km away. The smaller ships'
hull is not the destroyer's shape, which is triangular with side sponsons, so
they read as distant warships of no named class. Call them all Zentraedi
warships, not any one named ship: no ship there is Breetai's. Never use a
Macross-only name in player-facing text. The licence's required credit in
`credits.txt` quotes the author's title, "Nupetitet Vergnitz", verbatim. That
is attribution, not naming a ship in the game.

### The Destroid Monster (#927)

The heavy artillery Destroid of the RDF / UEDF: a walking gun platform,
nothing like the Veritech's transforming fighter.

- **Names.** Robotech calls it the **Destroid Monster** (also "MAC II
  Monster", "Heavy Artillery Destroid"); its designation is **HWR-00-Mk II**.
  Macross calls it the HWR-00 Monster. Use the Robotech names in the game.
  Sources: <https://robotech.com/roboverse/mecha/destroid-monster>,
  <https://kent.net/robotech/mecha/rdf/macii.shtml> [solid]
- **Size and weight.** 22.5 m tall to the gun muzzles (the Compendium gives
  22.46 m), 24.0 m wide, 22.1 m deep without the barrels and 41.1 m with them.
  285.5 t dry without the barrels, 378.5 t combat ready. Crew of three.
  Sources: the Robotech database (above) and
  <https://macross.anime.net/mecha/united_nations/armour_artillery/hwr00/index.html>
  [solid]
- **Guns.** Four 406 mm cannons on its back, 28 rounds; two triple launch
  tubes on its arms for 530 mm missiles. Kent's page gives the cannons as
  40 cm, the same calibre rounded. Sources as above, and
  <https://macross.anime.net/wiki/HWR-00_Monster> [solid]
- **Where it served.** Fielded by the RDF / UEDF. No source found says a
  Monster fought inside Macross City in the hold. [unverified]
- **In the game (#927, behind Options > Experimental > Targeting beacon).**
  It is called in by the targeting beacon the pilot plants on a rooftop. As a
  cutscene (#1030): a floor hatch opens in a street far off, a lift raises the
  Monster, it turns a few steps and fires one barrage of shells and missiles
  across the city at the marked Zentraedi, then rides back down, its barrels
  smoking (`?destroidcut=off`: it steps out from a side street a few blocks
  off, fires, and walks back, as #927 had it). Its being in the hold at all is
  invented, as are the beacon, the hatch and the lift. The model is a fan's "SD" (chibi)
  Monster, scaled to 22.5 m: its proportions are stubbier than the show's,
  which is the model's style, not canon.

### Lasers in the battle

What the backdrop battle's laser volleys (#2236, `src/render/battle/lasers.ts`)
rest on. They replaced #197's missile salvos. Backdrop only.

- **The Zentraedi flagship class carries about 200 beam turrets** (Zentraedi
  warships, above). [solid] The Zentraedi volleys leave a warship's hull and
  land on the RDF side of the front.
- **In the game:** the RDF's volleys rise from its side of the front, where its
  tracer fire comes from, and land on the Zentraedi warships. They stand for the
  RDF's guns, which are not drawn at that distance. Each beam is thin, appears
  at full length at once and fades evenly. That look, the colours, the counts
  and the timing are a taste guess on #2236, not canon. [unverified as to look]

### Exhaust and thrusters

What the game's afterburners (#78, `src/core/exhaust/`) rest on. Little of it
is documented; most of the look is a taste call, and is recorded as one.

- **Female Power Armor: two thruster nozzles in the backpack, plus many vernier
  thrusters.** The source says it relies almost exclusively on the verniers for
  flight control. It does not call the backpack nozzles the main thrusters; the
  game treats them as such. The wiki adds that the shoulder intakes can be used
  for attitude control. [unverified: one site, and the wiki derives from the
  same Compendium material] Sources (Macross material; no Robotech source
  covers it):
  <https://macross.anime.net/mecha/zentradi/aerospace_craft/QueadluunRau.html>,
  <https://macross.anime.net/wiki/Queadluun-Rau>
- **Leg and foot thrusters on the Female Power Armor: not confirmed.** The
  sources above place verniers without saying where; neither mentions the legs
  or feet (one lists missile launchers on the outside of the legs). The game
  puts verniers in the soles because the model has deep recesses there and
  issue #78 asks for leg thrusters. [unverified]
- **Exhaust colour: not documented for either craft.** No source found
  describes the colour of the Female Power Armor's or the Veritech's exhaust
  as animated. The game's colours (a white-gold Veritech core with pale blue
  diamonds; short, wide, cool blue-white flares on the Female Power Armor) are
  a taste guess on #78, not canon. The point the issue makes stands on its own:
  the Female Power Armor is a powered suit flying on backpack thrusters and
  verniers, not a jet, so it gets short flares rather than a long diamond
  train. [unverified] (fandom wikis return HTTP 402 to fetches; if a Robotech
  reference or screen capture turns up, check this.)
- **VF-1 nozzle layout, from the repo's model:** two main engine nozzles at
  the tail (the legs in Fighter mode), and on the FAST-pack model two booster
  nozzles on the backpack above them. Measured off
  `public/assets/vermillion`, see `src/core/exhaust/nozzles.ts`. [solid for
  the model; FAST packs are an option on the real VF-1, not standard]

## Timeline and events

### The SDF-1 at Earth, 2010-2011

What the Earth backdrop (#153, `src/render/earth/`) rests on. Dates are
Robotech's own timeline; episode numbers are the Macross Saga's.

- **March 2010: the SDF-1 returns to Earth**, punching through the Zentraedi
  blockade and landing in the Pacific. Earlier that year it had been hiding in
  the asteroid belt; the whole voyage back from Pluto took about a year after
  the February 2009 fold. Source: <https://robotech.com/roboverse/timeline>
  [solid]. Episode 13, "Blue Wind": Azonia halts Khyron's attack, letting the
  SDF-1 re-enter Earth's atmosphere safely; episode 14, "Gloval's Report", is
  the crew celebrating the arrival. Source:
  <https://en.wikipedia.org/wiki/List_of_Robotech_episodes> [solid]
- **March-June 2010: the ship stays at Earth.** Gloval and Lisa Hayes petition
  the Alaska command to land the civilians and are refused (episode 15,
  "Homecoming"); Khyron attacks again (16, "Battle Cry"); the barrier overloads
  over Toronto (19, "Bursting Point"). Sources: the two above. [solid]
- **June 2010: the SDF-1 leaves Earth's atmosphere**, under the United Earth
  Council's order to "remove your vessel from any proximity to the earth"
  (episode 20, "Paradise Lost"). Breetai returns to Earth with the Imperial
  Class fleet. Sources: <https://robotech.com/roboverse/timeline>,
  <https://robotech.com/roboverse/episode/paradise-lost> [solid]. Where
  exactly it holds station after that, orbit or farther out, neither source
  says. [unverified]
- **March 2011: a major Zentraedi assault** uses the Daedalus Attack to get
  inside the SDF-1 and badly damages Macross City; many Zentraedi defect
  (episodes 22-23, "Battle Hymn", "Reckless"). Source: the timeline. [solid]
- **April 2011: Dolza's Main Fleet, over four million warships, arrives in
  Earth orbit** and destroys over 70% of the planet's surface (the "Rain of
  Death", episode 27, "Force of Arms"). Source: the timeline. [solid] The
  fleet size is "over four million" there and "five million" in the episode
  list. [contested]

**What this means for the game's Earth.** Every engagement near Earth in
canon falls between March 2010 and April 2011, before the Rain of Death, so
the planet the player sees is **intact**: blue oceans, cloud, ice caps, city
lights on the night side. A scorched Earth would belong only after April 2011,
which is the end of the war, not this game's battle. The game shows the SDF-1
in orbit with Earth filling much of the sky, which fits the return through the
blockade (March 2010) and the months the ship was kept near Earth. Canon puts
the ship on the surface or in the atmosphere for part of that time; the game's
orbital setting is a choice within the period, not a canon claim about a
particular episode.

The Earth texture is Solar System Scope's real-world map (CREDITS.md). Canon
gives no reason Earth's geography would differ in 2010-2011.

### Macross City inside the SDF-1

What the city shell (#216, `src/core/city/`, `?biome=city`) rests on.

- **Macross City was rebuilt inside the SDF-1.** The civilians of Macross
  Island, carried off by the space fold, rebuilt their city in the ship's
  hold: streets, shops and homes under the hull's ceiling. Source:
  robotech.com's Roboverse entry,
  <https://robotech.com/roboverse/term/macross-city>, and the stills in
  `Reference/city-exteriors/`. [solid]
- **The look:** pastel and cream blocks of the early-1980s futurist kind,
  wide grey streets with painted arrows, trees in planters, raised walkways,
  and the ship's girders where the sky would be. Source: the stills in
  `Reference/city-exteriors/`. [solid]
- **The White Dragon** is the Chinese restaurant Lynn Minmei's aunt and
  uncle run in Macross City. In *Macross* it is the Nyan-Nyan.
  - The reopening is episode 5, "Transformation". robotech.com's synopsis
    (<https://robotech.com/roboverse/episode/transformation>, "EP 5") reads:
    "Reunited with her aunt and uncle at their restaurant, Lynn Minmei
    persuades them to reopen." [solid] (Checked 2026-12-08 after a review
    remembered it as episodes 6-8.)
  - That page does not name the restaurant. The name comes from the Macross
    wiki's Nyan-Nyan article, which gives White Dragon as the Robotech
    equivalent. [unverified] against a Robotech-side source.
  - The game hangs one "WHITE DRAGON" sign on the boulevard.
- **Miss Macross** is the beauty pageant held in Macross City aboard the
  SDF-1, and it keeps that name in Robotech. Minmei enters it in episode 9,
  "Miss Macross"; episode 11, "First Contact", says "Minmei's victory in the
  Miss Macross pageant opens many opportunities for her"; and in episode 12
  the three Zentraedi who watched its broadcast volunteer to be micronized.
  Source: <https://en.wikipedia.org/wiki/List_of_Robotech_episodes>. [solid]
  - **When:** between the February 2009 fold and the March 2010 return to
    Earth, so 2009. The episode list gives no date. [unverified]
  - **In the game (#271, Options > Experimental):** a rooftop billboard by the
    boulevard and a few posters at street level, still up from the pageant.
    They carry only the name (on screen MISS IDOL since #3479, see
    Terminology), "CITY SECTION 2 PAGEANT 2009" (the city's name on screen
    since #3492) and "FINAL NIGHT" (invented), and an abstract sunburst. They show no character, no likeness
    and nothing copied from the show.
  - **On a TV left on (#1059, Options > Experimental):** the broadcast's title
    card in an office break room, the same name, year and sunburst with a
    "LIVE" tab (invented). The same rule: no character, no likeness, no song.
- **The March 2011 assault badly damages it** (see Timeline above). The
  game's city is shown intact and evacuated in a rush, before the damage.

## The New Generation (Earth)

For the Earth biome (#2734, #2746), researched for #2888 on 2026-12-24.

> **How to read this section.** Unless a line says `not verified`, the linked
> page was opened on 2026-12-24 and says what the line says. That checks the
> page's words, not the show: no episode was watched and no picture on a page
> could be seen. **(official)** is robotech.com; **(fan)** is a fan site, and
> tabletop role-playing figures count as fan. Where they differ, use the
> official figure. `not verified` marks what no opened page states.
> The Robotech fan wikis (fandom.com), GameSpot, sensagent, Geocities, AnyFlip,
> Scribd and Gears Online could not be read, so nothing here rests on them.

**Names.** In anything a player reads: **Invid**, **Cyclone**,
**Protoculture**, **The New Generation**. Never Mospeada's names for them
(Inbit, Ride Armor, HBT, Mospeada).

### Living off what is left: scrap (#3438)

- **Scavenging fits the world.** Rand lives as a scavenger, and finds his
  Cyclone while scavenging in a wrecked Garfish. **(fan)**
  <https://robotech.fandom.com/wiki/Rand>, as Scout read it for #3438 on
  2026-12-27; no official page checked says it.
- **Invented for this game:** scrap as money, and Lunk's trucks taking it. On
  screen the word is **Scrap**.
- **Invented too:** finding your own burnt-out Cyclone from an earlier run, with
  some of your scrap in it (#4018, Experimental).

### The Invid Scout (Iigaa)

Official facts are from <https://robotech.com/roboverse/mecha/invid-scout>. Fan
facts are from the Robotech Reference Guide,
<http://www.robotech-reference-guide.org/Mecha/Iigaa.html>, unless another page
is named.

- **Size: 2.5 m high, 3.75 m wide, 3.25 m deep, 4.5 t** (official). One pilot.
- **Speed on the ground: 64 km/h, walking** (official). **In this game it is
  slower:** 7 m/s (25 km/h) after you, between a pilot's jog and sprint, and
  13 m/s over the bare sand on its rounds. David's choice (#3417: "Scout
  currently moves too fast. They should be fodder type enemies"), not the show's
  fact; the numbers are guesses he has not seen. Only the staged ride out of the
  yard (#2914) shows it at 64 km/h.
- **It flies: up to 992 km/h** (official), and it is "very capable in space and
  airborne environments". The page's own mph figure (680) does not match, and
  the Reference Guide says 892 km/h, with vertical take-off and hover (fan). In
  space a booster pack usually replaces the legs (official).
  **In flight** (a frame David supplied, episode not known): one white-hot ball
  with a pink glow at the back, the legs straight out behind. **In this game it
  flies slowly and only for a short time** (5 m/s, 9 s): David's choice (#3301),
  not the show's fact.
- **Weapons: two claws, no guns** (official), "though its claws can be very
  lethal in physical combat".
  **In this game it also fires small pink discs** from the two upper notches on its
  shell, at somebody it can see and cannot reach: asked for in #3895, not the show's
  fact (`src/core/earth/scoutDiscs.ts`). On the staged ride (#2914) it fires them past
  the rider (#4337).
- **Do not mix it up with the Fighter Scout** (also "Attack Scout"), which
  shares the name Iigaa: 2.7 m with its cannons, 5 t, **two top-mounted light
  plasma cannons**, the same speeds.
  <https://robotech.com/roboverse/mecha/invid-fighter-scout> (official). The
  Reference Guide puts both on one page; read its gun pods as the armed one's.
- **Shape: like a crab,** with a low, triangular body, prominent arms ending in
  pincers, and claw-like feet (fan). Another fan page says it walks on two long
  bird-like legs:
  <http://gurb3d6.blogspot.com/2016/12/canon-fodder-invid-battle-mecha.html>.
- **Colour: cherry red** (official).
- **Eye: one sensor cluster in the centre of the front plate,** and a hit there
  disables the mecha (fan). Its colour, and whether it glows: `not verified`.
- **Senses: protoculture sensors as well as optical and electromagnetic ones,**
  "like all Invid mecha" (official). So it can also see you.
- **Lightly armoured:** rockets carried by a Cyclone or a person can bring one
  down (official).
- **How it attacks:** Scouts are "sometimes used in suicide attacks"
  (official). Fighter Scouts work in groups, or "swarms", to overwhelm by
  numbers (official, the Fighter Scout page). **How it moves in the episodes**
  (gait, hops, how it strikes): `not verified`; the episode pages opened do not
  describe it.

### The Shock Trooper (Gurab): not the Scout

The bigger, armed one, for a later wave: 4.8 m tall with its gun pods, 11.5 t,
two triple claws and **two plasma cannon pods** on its sides, 96 km/h on foot
and 480 km/h flying.
<https://robotech.com/roboverse/mecha/invid-shocktrooper> (official; the
official [size chart](https://robotech.com/roboverse/mecha-size-comparison/fighters)
says 5.4 m). 3.6 m wide and 3.6 m deep; first seen in episode 62.

**Without the pods it is the plain Trooper**: 4.4 m tall, 3.2 m wide, 3.6 m deep,
10 t, claws only, first seen in episode 61.
<https://robotech.com/roboverse/mecha/invid-trooper> (official). Both are deep
violet with darker panels, a pale lilac face, grey-green claws and one round red
eye (the official drawings on those pages). In the game: `invid-shock-trooper`
(#4289), 6.40 m tall, 4.83 wide and 4.87 deep with its guns, 5.74 m without.
**That is bigger than canon on purpose**: David found the 4.8 m one too small beside
the player (2026-12-31). `TROOPER_TALL` in `src/core/earth/scout.ts` is its height.

In the game's waves (#3425, `src/core/earth/trooper.ts`, Experimental) it **burrows**
under grass and sand and comes up in ambush. That is David's idea (2026-12-27); none
of the robotech.com pages read for the ticket says an Invid digs. The nearest is a
picture on its own page captioned as Shocktroopers "emerging from a lake" in an
ambush. Where it can and cannot dig, and that it feels the ground shake, are invented;
in "Birthday Blues" the team flies slowly "in the hope alien sensors won't pick up the
vibrations". It makes short, slow flights over the houses (#3732).

**Up after an Alpha (#4364, `src/core/earth/airHunt.ts`, Experimental `?alphahives=on`):**
while a jet is in the air, Scouts and Shock Troopers fly fast and freely, as all Invid mecha
do in the show. David: they come up and fight you there, "Yes, for sure" (2026-12-31). How
fast, and that a Trooper's discs go faster up there, are ours.

### The Enforcer (Gamo): the heaviest of them

The "Heavy Weapons Command Mecha", also called the Pincer Enforcer: 9.7 m high,
9.1 m wide, 6.4 m deep, 28 t, one Invid pilot, 95 km/h on foot and 725 km/h
flying. It has the most firepower of any Invid mecha and turns the worst.
<https://robotech.com/roboverse/mecha/invid-enforcer> (official), which also says:

- **Two triple-barrelled beam cannons on its shoulders** that merge into one
  beam, and **two small plasma cannons under its chin** for close work.
- Its shell takes several direct hits from an Alpha's beam cannon. Its **eye is
  the weak spot**: a well-aimed hand weapon gets through to the pilot. The
  second is between its engines, at the back.
- It commands in the field until the Invid Commander comes; first seen in
  episode 73, "Sandstorm".

The Reference Guide differs: 6.2 m high, 5.8 wide, 5.5 deep, 26.5 t, 112 km/h,
three-taloned claws on its arms, a beam that lasts up to three seconds, and
large numbers on Earth from 2044.
<https://www.robotech-reference-guide.org/Mecha/Gamo.html> (fan; the game uses
the official size). On screen it is **Enforcer**, never the Japanese name. Dark
navy shell, pale ice-blue face, hands and feet, one red eye. In the game:
`invid-enforcer` (#3247), 9.70 m high, 8.83 wide and 6.41 deep.

In the game's waves (#3426, `src/core/earth/enforcer.ts`, Experimental) it walks the
streets and fires one beam from both shoulder guns, which wrecks a house. From the pages above:
the two guns that merge, the small ones under its chin, a shell that shrugs shots off, the
eye and the back between its engines as the weak spots, and turning worst of all. The
length of the beam (2.2 s) leans on the Reference Guide's "up to three seconds".

- **Different from the show:** robotech.com has it as the main unit commanding in the
  field. Here the Soldier directs, by David's word (chat, 2026-12-27), and it takes orders.
- **David's** (chat, 2026-12-27): "Their beams have a slow wind up and should shake the
  ground if you're near where a beam hits. Enforcers also shake the ground as it walks."
- **Invented:** three lights before it fires, that it cannot turn while it does, and that
  its beam hurts its own side. It flies, as the show's one can, but far slower: over the
  houses from one street to another, then it has to rest (#4163).

### The Royal Command Battloid (Gosu): the one that thinks

The Invid Commander, "Command Combat Mecha for Humanoid Invid Pilots": 8.75 m high,
4.1 m wide, 3.6 m deep, 28 t, one pilot, 112 km/h on foot and 650 km/h flying low.
Slightly taller than the Alpha Fighter's Battloid, and surprisingly nimble. First seen
in episode 76, "Metamorphosis". The official pictures show two, piloted by Corg and Sera.
<https://robotech.com/roboverse/mecha/invid-commander> (official), which also says:

- **A large beam cannon on its right arm**, which fires beams or plasma discs, and a
  **medium beam cannon in its head**.
- **Missiles in the two thrusters on its back**: 32 medium (180 mm) in the upper part of
  each and 21 large (290 mm) in the aft part.
- **A shield on each arm** that takes a salvo of medium missiles or an Alpha's beam cannon.
- The pilot sits behind a see-through hull plate, less armoured than the rest.

**Looks** (the official still): one green and orange, one purple and pink. The purple
and pink one is Sera's, after the model's own name for it; the green and orange one is
Corg's (David, 2026-12-27: it matches his colouring). The game has both (#3429), and a
third of its own, below. On screen it is **Royal
Command Battloid**, never the Japanese name, and nobody is seen inside. In the game:
`royal-command-battloid` (#3427), 8.75 m high, 6.62 wide (its maker's broad shoulders
and shields) and 3.82 deep. Both fight (#3432, off by default).

- **It leads.** The same page: it "serves in command roles".
- **Pink's hesitation is Sera's in the show.** In
  ["Metamorphosis"](https://robotech.com/roboverse/episode/metamorphosis) she dives for
  the kill, sees Lancer "and hesitates", and he "gets off the first shot". In
  ["The Midnight Sun"](https://robotech.com/roboverse/episode/the-midnight-sun) she leads
  her troops against everyone except him.
- **Green's temper is Corg's.** In
  ["The Big Apple"](https://robotech.com/roboverse/episode/the-big-apple) he orders "Spare
  no one!", and Sera tells him to stop "this indiscriminate destruction".
- **David's, for this game** (chat, 2026-12-27): the pink one finds you more easily and
  does not shoot if you don't, the green one does not hesitate and finds you less easily,
  both fly, both direct the others to you, and neither takes orders from a Soldier. None
  of the pages above says which finds you better.
- **The black and purple one is our invention** (#4359; David, on a call, 2026-12-31: "kind
  of a generic royal armor, it's not Korg's, it's not Sarah's"). The official pictures show
  two. It is the rank and file's: many pilots, none of them named, fighting as Corg does but
  not as well, and under his and Sera's orders.
- **Invented:** that the green one sends the others to look and fires at a house it thinks
  somebody is in; and of both, that the swarm is ten missiles and not 106, that its pods must open first,
  and that a cracked cell of Protoculture fools it only once.

### The Soldier: armour the size of a person

Also "Malar Enforcer", but not the Enforcer above: the standard foot soldier,
2.3 m high, 1.2 m broad, 0.7 m deep, 0.23 t, the smallest of the main Invid
combat mecha. <https://robotech.com/roboverse/mecha/invid-soldier> (official),
which also says:

- **It is worn, not driven:** a living Invid encased in the armour.
- **Two anti-personnel laser cannons, one on each forearm.** They fire beams, not
  the discs the bigger Invid throw. A bazooka-type plasma rifle is optional.
- It polices the big cities of Earth, and helps look after the hives.
- First seen in episode 68, "Eulogy".

**Looks** (the official pictures on that page): dark green collar, body and
shoulders, a pale blue head with a mint top, one round red eye with a red band
running back from it, a pale chest plate with a black slot, one round stud on its
left breast, pale upper arms, lilac-grey hands. Legs like wide trousers. One
drawing gives it a shield. On screen it is **Invid Soldier**, never "Enforcer".
In the game: `invid-soldier` (#3255), 2.28 m high as it stands and 1.26 m wide;
no shield. It fights in Earth's waves behind Options > Experimental > Bigger Invid
(#3424).

- **David's** (chat, 2026-12-27): "In the show, the soldiers were the smart ones. But
  they only walked. Never ran. They should direct the other invid". The page above
  says nothing of how it moves or whether it leads. In the game it still never runs, and
  since #4163 it also flies, which no page read here shows.
- **Different from the show's pages:** robotech.com has the Enforcer commanding in
  the field. In this game that job is the Soldier's, by David's word. It gives no
  orders to a Royal Command Battloid, and takes them from one (David, the same day).
- **Invented:** the arm that points and the call with it, and that it feels no
  protoculture: robotech.com gives those sensors to "all Invid mecha", but a Soldier is
  worn, not driven. And that it comes into houses after people, a shoulder first
  through a doorway: it is the one here near enough a person's size.

### The Regis (#3916)

- **Who she is.** "The Regess, Queen of the Invid" (official, episode 76, as a web
  search showed it: the page itself was not opened),
  <https://robotech.com/roboverse/episode/metamorphosis>. She was first spelled
  **Regis**, David's spelling and the one in the game **(fan)**.
- **She speaks through her Invid.** David, 2026-12-29: "in the show, the invid Regis
  is able to control any of her offspring and speak through them". `not verified`: no
  page found says it.
- **Invented for this game:** the ring of light over the one she is in, the gestures,
  when she speaks, and her lines, which are David's own (#3917).

### The hive (#4365)

> **No page here was opened.** The builder's cloud session could not reach robotech.com,
> the fandom wiki or the fan pages on 2027-01-01. These lines are what a web search
> reported those pages say, so check the wording before leaning on it. No picture was seen.

- **What it is.** An Invid base that controls a region, called a hive after their chain
  of command under their queen; a network of them can hold a planet (official, by the search),
  <https://robotech.com/roboverse/term/hive>.
- **Reflex Point is the great one:** a complex of hives big enough to be seen from space,
  and its hives **glow blue at night**. Smaller hives take many different forms (official,
  by the search), <https://robotech.com/roboverse/term/reflex-point>. In "The Big Apple"
  one sits on top of a New York skyscraper (official, by the search),
  <https://robotech.com/roboverse/episode/the-big-apple>.
- **Shape: from spheres to domes,** guarded by mecha and energy shields. It works like a
  living thing, its air moving as lungs do, and a Brain runs it (fan, by the search),
  <https://robotech.fandom.com/wiki/Hive>.
- **What it is made of:** an organic ceramic that lets it grow, and that can be made to
  let light through so that Flowers of Life grow inside (fan role-playing figures, by the search),
  <https://thenewrobotech.neocities.org/hive>.
- **The flowers:** the Invid tend them ("The Flower of Life", below). That they grow thick
  round a hive is David's (call, 2026-12-31), as is the crater.
- `not verified`: how big one on Earth is, the colour of its shell, its openings, and what
  is on the ground round it. The search found nothing on any of them.

**In the game** (`src/core/earth/hive.ts`, Experimental, `?alphahives=on`): a dome 84 m
across and 54 m tall in a crater 158 m across. **Invented:** those sizes, the violet
plates, nine roots, two open mouths, a rim broken in three places, its guards, its alarm, and
waves leaving by its crown. Inside it (#4366) is one chamber about 80 m across, with canisters
of protoculture on its floor; its look is the next section's. The blue light in its seams is Reflex Point's.

### Inside a hive (#4367)

> From nine frames of the show that David supplied (2026-12-31, his answer on #4376; episodes
> not known). They are on his PC only: `Reference/README.md`, "hives", has a row for each.

- **Walls: skin in a web.** Rounded, uneven patches with light behind them, held in a dark
  web of ribs that thicken where they meet. Round the core they are hot pink and red low
  down and violet to deep blue above. In the great hall they are dark hollows in a blue-green web.
- **Sparks.** Small blue-white stars sit where the ribs meet and run a little way along
  them. Some patches hold one bright, pearl-like drop.
- **Trunks.** Great ribbed limbs, mauve with a pink edge of light, lean together into arches
  and meet the floor in mist. They are ringed and grooved like a windpipe.
- **Floor.** Dark violet, with large round pools of flat, glowing magenta and smaller dark holes.
- **The way in: a round shaft.** Red skin paling to pink far down, in a net of purple ribs,
  with big oval eyes in its sides: a comb of cyan cells in a heavy purple lid.
- **The core.** A great dark globe with a pale blue, veined cap, covered in fine lines and
  small lights (amber, white, pink, teal). One frame sets it over a heap of glowing orange
  eggs with thin stalks; another hangs it on purple arms that spark against it. An upright
  oval panel in its side, glowing orange and white, is its weak spot (David's name for the picture).
- **The great hall.** Rows of blue-violet pods stand round a pale blue floor, and in its
  middle a low dome glows from orange to blue-white inside a ring of small gold stalks. Each
  pod is an upright oval shell with a clear front, and an Invid asleep in it.
- **From outside:** a dome on bare red-brown earth, its skin a net of orange-lit cells round
  one white-hot spot, with grey jointed pipes running out of it and tall dark bulbs on stalks.
- `not verified`: how protoculture is kept. None of the nine shows a canister.

**In the game** (`src/render/city/hiveChamber.ts`): the skin, web, sparks, trunks, pools, cyan eyes,
pods and core are the show's. **Invented:** all of it in one chamber; the eyes only beside the two
ways out, to mark them; the pods set in the foot of the wall; the trunks lying on the wall,
because nothing may stand in the chamber; the core sunk in the crown, so that only its underside and
its ring of eggs show. The outside does not follow the picture of one: it is #4365's.
The pods' sleepers (#4502, `src/core/earth/hivePods.ts`) are all Shock Troopers; the show's frames do not
say which Invid sleep there. That they wake as guards fall is invented.

### How armed Invid fire

A pink ball of light grows at each gun barrel, then glowing discs pulse out of the
barrels in left and right pairs: flat, white-hot, with a pink halo and no trail (a
frame of the show David supplied, and his words, 2026-12-26; episode not known,
`invid_discs.jpg` in `Reference/README.md`). It is for the plasma cannons: the Shock
Trooper's pods and the Enforcer's chin guns. The Enforcer's shoulder guns fire one
merged beam (official, above), and the show's Scout has no guns. In the game (#3296): the
Shock Trooper's burst (#3425) and its firing move in the Model preview;
`src/core/earth/invidDiscs.ts`.

### How the Invid sense protoculture

- **A running engine: yes. A weapon: yes.** In "Survival" (episode 64) Rand
  says: "We've been giving ourselves away every time we switch on our cyclones
  or laser blasters." He thinks they detect the "bioenergy given off by our
  Robotech mecha when it's activated". It is his theory, but nothing on the
  page contradicts it. <https://robotech.com/roboverse/episode/survival>
  (official).
- **Even a Cyclone's gauges may do it.** On the same page Lunk blames an attack
  on Scott leaving his Cyclone's panel gauges on: "They might have been homing
  in on that."
- **A mecha that is switched off: no, by a fan reading.** The Scout's sensor
  tracks "active protoculture-powered mecha" (the Reference Guide's Iigaa page,
  fan), and the Shock Trooper's tracks "active Protoculture-powered turbines"
  (<https://www.robotech-reference-guide.org/Mecha/Gurab.html>, fan). No
  official page says so outright.
- **Skis.** In "The Fortress" (episode 72) Rand makes skis to reach an
  Invid-held fortress, and the team goes at 6:30 in the morning, when most of
  the scouts and shock troopers are out on patrol.
  <https://robotech.com/roboverse/episode/the-fortress> (official). That skis
  were chosen because they give off no protoculture: `not verified`.
- **A sealed canister:** `not verified` either way. "Sealed is quiet" is this
  game's reading, not a sourced fact.
- **Protoculture works as bait.** In "Birthday Blues" (episode 80) the team
  sets a "protoculture-baited trap". A patrol led by Corg falls into it, and
  the shock troopers, baffled by Lunk's explosives, retreat into the night. The
  page does not say what the bait was or whether it was running.
  <https://robotech.com/roboverse/episode/birthday-blues> (official).
- **They may feel vibration too.** On the same page the team flies as slowly as
  it can "in the hope alien sensors won't pick up the vibrations".
- **Range: short for a Cyclone, shorter for a gun.** Fan figures only, from the
  Reference Guide's Iigaa page. It gives a high-power Veritech fighter's ranges,
  a Cyclone 4% of them and a Gallant rifle about 1%. The metres for those two
  are worked out from that:

  | Source | Good | Fair | Poor |
  |---|---|---|---|
  | Veritech fighter | 3 km | 6 km | 16.8 km |
  | Cyclone | 120 m | 240 m | about 670 m |
  | Gallant rifle | 30 m | 60 m | about 170 m |

### The Cyclone (VR-052)

Official facts are from
<https://robotech.com/roboverse/mecha/veritech-cyclone-vr-052>. "Reference
Guide" here is
<http://www.robotech-reference-guide.org/Veritech/Cyclone.html> (fan).

- **As a motorcycle:** 2.4 m long, 1.2 m high, 0.5 m wide, **200 km/h**
  (official). The Reference Guide makes it smaller, 2.05 m long and 1.09 m
  high, and 220 km/h (fan).
- **As armour:** 2.5 m tall, 1.0 m wide, 1.7 m deep; walks about 25% faster
  than its pilot can run, and flies at up to 60 km/h (official). The Reference
  Guide says 2.30 m tall and 185 km/h in the air (fan).
- **It flies, as armour:** 60 km/h at the most (official). The Reference Guide
  has it up to 61 m, and hovering at 9.1 m (fan). Neither says where its
  thrusters are; on its back is David's (#3299). The game's armour jumps on
  them, three storeys high, and does not fly.
- **Weight: 132 kg** (Reference Guide, fan). The official page gives none.
- **Two versions, two weapons.** The **VR-052F** has forearm-mounted missiles
  and the **VR-052T** the **EP-40** pistol (official). The missiles are the
  **GR-97**, a twin tube on each forearm plate, and the EP-40 replaces the
  right forearm plate (Reference Guide, fan).
- **Missiles: two a forearm, four in all.** Worked out from the Reference
  Guide's two twin tubes; <https://www.kent.net/robotech/mecha/ref/battler.shtml>
  also gives four (fan).
- **In the game,** the other armoured rider (`armoured-rider`, #3248) is taken for
  a VR-052F: a launcher on each forearm. Its sculpt shows one round mouth an arm,
  not a twin tube. It stands 1.97 m, as the player's armour does, not 2.5.
- **Chest missiles (GR-103): probably not on this one.** The Reference Guide
  and <http://zarco-macross.wikidot.com/wiki:veritech-armored-cyclone> say the
  VR-052 has no internal weapons; the kent.net page, a role-playing one, gives
  it twelve (all fan).

**Which form fires what.** No official page opened says. The fan pages answer it
for one weapon only:

| Weapon | As armour | As a motorcycle |
|---|---|---|
| GR-97 forearm missiles (F) | Yes: they sit on the forearms | **No page says,** either way: `not verified`. The forearm plates that hold them become the front wheel's covers |
| EP-40 pistol (T) | Yes: it sits on the right forearm | **Yes, with a limited arc of fire** (Reference Guide; the Zarco page says "extremely limited"; both fan) |
| GR-103 chest missiles | Only if fitted, and most fan pages say they are not | `not verified` |

"Yes" as armour is read from where each weapon sits; no page says it in so many
words. The sister **VR-038L** shows that a Cyclone can carry a weapon for the
saddle: its rocket launcher "mounts to front of vehicle in motorcycle mode".
<https://robotech.com/roboverse/mecha/veritech-cyclone-vr-038> (official). What
the episodes show was not checked.

### Rook's Cyclone, the VR-038

- **Rook Bartley's own type:** robotech.com lists it as "also known as:
  Bartley" and calls hers the "'Bartley-Type' VR-038L".
  <https://robotech.com/roboverse/mecha/veritech-cyclone-vr-038> (official, and
  the source of every line here unless it says otherwise).
- **Size as armour: 2.1 m high,** 1.0 wide, 1.6 deep. The VR-052 is 2.5 m.
- **No built-in weapons.** "Weapons packages could be fitted to the forearms",
  and the L carries a 60 mm rocket launcher on its front as a motorcycle. The
  Reference Guide lists the Gallant H90 among what its rider can hold (fan).
- **Colours, read off the page's two colour stills:** brick-red bodywork, cream
  thighs and gauntlets, blue-grey upper arms, near-black tyres with pale rims, a
  pale grey helmet with a violet-grey visor.
- **The plates on its forearms are the covers of its front wheel** (Reference
  Guide, fan; the riding still shows the same plate on the wheel).
- **In the game** (`rook-cyclone`, #3249) it stands 1.66 m, as much shorter than
  the player's armour (1.97 m) as 2.1 is than 2.5, and holds a Gallant.

### The blue Cyclone armour (Rand's, by the model's own name)

- **In the game** (`rand-cyclone`, #3250) it stands 1.97 m, as the player's
  armour does. The model has a blade along the right forearm and a gun on the
  left one. On screen it is **Blue Cyclone armour**, never Rand. Since #3428 the
  player's own Cyclone changes into it, its helmet red as the rider's: its rounds
  leave the left forearm, its missiles the engines outside its shoulder wheels.
- **Its colours are a drawing's** that David chose (#3392;
  `mecha/cyclone_blue_armour.jpg` in `Reference/README.md`): mid blue, pale
  forearms and thighs, red knee caps, a green visor. Where the drawing comes from
  is not known, and which type the model shows was not checked.

### Nobody but players

- **No human who isn't a player appears in the game** (David, 2026-12-27, #3392,
  [Decision 0023](Decisions/0023-no-people-but-players.md)). So nobody from the
  show is seen standing, riding or fighting: not Rand, not Rook.

### The Alpha Fighter

The New Generation's Veritech, one pilot, 16.7 t dry. The Japanese name is Legioss;
in the game it is only ever the **Alpha Fighter**. From the three official pages,
<https://robotech.com/roboverse/mecha/veritech-alpha-vfa-6i>,
<https://robotech.com/roboverse/mecha/veritech-alpha-vfa-6z> and
<https://robotech.com/roboverse/mecha/veritech-alpha-vfa-6h>, unless it says otherwise:

- **Size as a fighter: 10.25 m long, 8.2 m across, 4.6 m high.** Guardian 5.72 m
  high; Battloid 8.75 m.
- **Three of them, told apart by paint and head.** VF/A-6I, the standard one, "usually
  painted green", a single thin fin on its head. VF/A-6H, "generally issued to
  officers", blue, a block of a head with no fin of its own (its drawing). VF/A-6Z,
  "often painted red", a thick fin, faster (3,250 km/h at 30,000 m; the others 3,000).
- **First seen:** the I and H in episode 61, the Z in episode 70.
- **Weapons:** a three-barrelled 80 mm gun pod, two light lasers in the nose, 4
  short-range missiles in the head and 60 along the body.
- **Engines:** two main ones in the legs, second ones in the forearms, and a
  thruster for vertical flight under the body.
- **As a fighter the head is folded away upside down under the nose,** its fin
  hanging down (the 6Z page's side drawing, and Nico_3D's print).
- **Paint:** the main colour over white, blue-grey intakes, yellow marks at the knees
  and shoulders, a white-in-black triangle on each arm (the Battloids' pictures). The
  pages have no colour picture of the fighter.
- **In the game** (`alpha-fighter`, #3251) it is a model in "Model preview", and the
  jet in the hangar (#4362, below):
  10.25 m long, 7.72 across (the print's) and 3.78 high on short landing legs (#4336;
  4.6 before), which fold away in flight. No page mentions legs or wheels; the print is
  3.1 m high without them.
- **Its other two forms** (`alpha-veritech`, #4361, in "Model preview"), from the three
  Battloid drawings and the Guardian ones. Battloid: the head between two tall shoulder
  boxes, a finned pod on the right shoulder, round intakes on the chest, the gun pod in the
  right hand, the nose and the wings folded down its back. Guardian: the fighter's nose
  ahead, dipping, the head and the pod up behind the canopy between the shoulder boxes,
  the wings drooping, the arms out ahead and the knees forward over flat feet. Ours is
  8.75 m to the top of the Battloid's shoulders (its fins reach 9.45) and 5.72 m to the
  Guardian's: no page says what its height is measured to. **[ours]:** how it changes; that
  the gun pod is out of sight in the fighter; and which panels the missiles are behind,
  shoulders, forearms and shins (the pages say only "along the body").
- **The Alpha under a cloth (#4362) [ours]:** with Options > Experimental > Alpha and
  hives, one stands in a hangar in the Earth town, to be found and repaired: the
  standard green one. The hangar, its chequer and its windsock are ours, and so is a
  Beta behind it under a cloth of its own, with its wings folded up over its back: no
  page says the Beta's wings fold.
- **Wrecked grey Alpha on Earth (#3444) [ours]:** one per Earth town, out in the
  ruins in a different place each run, back half only poking up out of a dirt and
  rock mound with the nose and cockpit buried and omitted (no pilot inside, per
  Decision 0023). Official paints are red, blue and green; no official page mentions
  an Alpha down in a town — the weathered grey is ours so it reads as old, burnt and
  faded, and it is a salvage wreck only, never flyable.

### The Beta Fighter

The Alpha's big, heavy partner, VF/B-9, one pilot. In the game it is only ever the
**Beta Fighter**. All from the official page,
<https://robotech.com/roboverse/mecha/veritech-beta-vfb-9>, unless it says otherwise:

- **Size as a fighter: 9.7 m long, 19.5 m across, 6.1 m high.** Guardian 8 m long and
  8.5 m high, as wide; Battloid 13.7 m high.
- **A booster for the Alpha.** It joins on behind, to carry it further in space and up
  to orbit, and also fights alone. Tested as the VF-X-7 "as early as 2022", then
  shelved for over ten years.
- **First seen:** episode 61, as the Alpha.
- **Speed:** 700 km/h at sea level, 1,930 at 18,000 m, 8,900 at 45,000 m.
- **Weapons:** as a fighter, three three-barrelled 80 mm pulse beam cannons, in its
  middle and leg intakes; as a Battloid, two more in the forearms. Chest launchers of
  ten 190 mm missiles each, shoulder launchers of eight 340 mm ones each that fire from
  the top, and three hardpoints under each wing.
- **Paint:** "unit colors that usually match their mated Alpha fighter". The stills show
  a Battloid: white body, arms and wings, blue shins, thighs and forearm panels,
  red-brown missile tips. The drawings add two bands near each wing's end and a
  triangle on each arm. The page has no colour picture of the fighter.
- **In the game** (`beta-fighter`, #3252) it is only a model in "Model preview":
  19.5 m across, 10.33 long and 4.61 high on its own wheels, shortened (#4336; the
  print's 4.86 before), which fold away in flight.

### The protoculture canister

- **It is a standard item:** "standardized fuel canisters", refined from the
  Flower of Life. <https://robotech.com/roboverse/term/protoculture>
  (official), which gives no size and no look.
- **Size: about 4 inches (10 cm) across and 6 inches (15 cm) high,** one fan's
  estimate:
  <https://sites.google.com/site/thetemplegrounds/Home/robotech-annex/the-nature-of-protoculture>
  (fan). This is the source #2746 could not find again.
- **How many a Cyclone takes: one,** for 100 hours, except the VR-055 (the
  Reference Guide's Cyclone page, fan). The kent.net page also says one, but
  about two months.
- **How many others take:** a Scout six; Lunk's jeep three (the Reference
  Guide's Iigaa and jeep pages, fan).
- **Shape and four-pack** (from the "Protoculture Energizer" drawing in the
  Reference Guide's essay,
  <https://www.robotech-reference-guide.org/Essay/protoculture.html>, fan;
  relayed from Scout's reading on #3244, pictures not opened again here):
  short, fat drums ringed by a few shallow bands, with flat ends; across the
  flat ends runs a dark strip with a row of round studs. Four of them can be
  strapped together two by two round the middle, one strip joining each pair,
  with a handle carrying a square grip hole clipped over the top. Loaded into
  a larger machine, the four stand in a square well with rounded corners under
  a hinged lid carrying four round dents that press down on the drums.
- **Colour and underside:** `not verified`. No opened page gives a colour or a
  view from below.
- **In the game:** `canister` (#3244), one drum cut from BrunoJavierLorenzaLE3's
  four-pack (`CREDITS.md`), 15.5 cm high and 8.9 cm across, painted dull worn
  metal with a darker studded strip (Scout's pick) and its upper groove band
  glowing faint rose-pink when sealed, bright hot pink while calling, and dark
  when spent.

### The Flower of Life

> **Not opened a second time.** These are the findings of
> [#3227](https://github.com/baldie/Robotech/issues/3227), whose pages Scout
> opened on 2026-12-26. The builder's cloud session could not reach robotech.com
> or the Reference Guide, so nobody has checked this wording against them.

Official facts are from <https://robotech.com/roboverse/term/flower-of-life>
unless another page is named. "The essay" is
<https://www.robotech-reference-guide.org/Essay/protoculture.html> (fan), the
reference David sent. Its own header calls it obsolete: where the two differ,
use the official page.

- **Protoculture comes from its seeds,** which blossom into it (official). The
  energy is in the seed; a fruit forms round it, then drops or is picked (the
  essay, fan).
- **What it looks like:** a mass of thin green vines, some capped by pink
  flowers, in stalks at least 2 to 3 m tall (official). Blooms are pink and
  white, and one bred variety grows them in threes (the essay, fan).
- **It reacts to what is around it:** touched, it pushes with its vines or pulls
  its flowers away (official).
- **On Earth:** after the Second Robotech War its spores made the planet a
  garden for the Invid to cultivate (official). It takes hold in many soils and
  does well here (the essay, fan).
- **The Invid** "collectively protect, tend to, and harvest the plants" (the
  essay, fan).
- **Its spores** are golden and make people dizzy (official). In "Sandstorm",
  episode 73, they are hallucinogenic and Rand has a strange dream:
  <https://robotech.com/roboverse/episode/sandstorm> (official).

**Invented for this game** (#3227): pouring a raw pod into a Cyclone (the show
refines it first), the Invid feeling a plant tear, a thrown pod calling them, and
growing back in minutes (the essay says a year to flower).

**Invented for this game** (#3436): Protoculture flying to whoever is near it, and
the loose beads of it that a dead Invid leaves. That there is some in one to spill
is not ours: a Scout takes six canisters (fan, above).

**Invented for this game** (#3586, David's yes, 2026-12-28): the Invid not shooting at
somebody in or behind one of the plants, but for the green Royal Command Battloid.

- **Its stamens reach toward any warm body that comes near** (the essay, fan):
  where the flowers' leaning comes from (#3228, which quotes it; not opened again).
- **Tending is the Workers' job** (the essay, fan). **Invented for this game**
  (#3228): a Scout doing it, bowed over a patch with its claws in the vines,
  since the Scout is the only Invid the game has; and each Invid knowing when
  another is seeing to a patch.

### CVR-3 armour

From <http://www.robotech-reference-guide.org/ArmorWeapon/CVR-3.html> (fan)
unless another page is named. No official page was opened for it.

- **Standard issue** to Cyclone riders and Veritech pilots
  (<https://www.kent.net/robotech/equipment/ref/cvr-3.shtml>, fan). There are
  two cuts: CVR-3M, and the lighter CVR-3F, made for women.
- **The pieces:** a light helmet, a breastplate with shoulder guards, forearm
  guards, a groin harness, light thigh armour, and heavy boots.
- **In the Cyclone's armour form** the thighs and helmet stay uncovered, so the
  CVR-3 shows there (the Reference Guide's Cyclone page, fan).
- **Helmet shut:** a faceplate whose tint changes with the light. The kent.net
  page calls it a removable face plate with a "tinted, light sensitive visor".
  Whether the shut visor hides the face completely: `not verified`.
- **Colours:** `not verified`.

### The Gallant (H-90)

From <https://www.robotech-reference-guide.org/ArmorWeapon/Gallant.html> (fan),
opened on 2026-12-26 with its pictures. No official page was opened for it.

- **Name:** the Mars Gallant H-90 particle beam gun; everyone calls it the
  **Gallant**. If the game ever names it, that is the word.
- **As a pistol: 28 cm long, 0.7 kg**, without stock or barrel. **As a rifle:**
  120 cm and 3.2 kg, with both.
- **Semi-automatic.** The pistol fires from eight small capacitors and uses no
  Protoculture, so Invid sensors cannot find it; the rifle's stock holds a flat
  Protoculture cell and is easily found. In the game each shot is felt from
  30 m all the same (#2898).
- **Who carries it:** Expeditionary Force officers, Cyclone riders above all, and
  many in the Resistance on Earth. Introduced in 2030.
- **Shape:** a squat wedge the hand goes into, a closed frame with the trigger
  post inside it, a scalloped finger grip under the front, three slashes on each
  side, a small sight that flips up at the back.
- **Colours** (the page's stills): a pale casing, dark round the opening and
  under the front. The line drawing has lettering on its left side; no still
  shows any.
- **In the game:** `gallant` (#3245), the pilot's hand blaster on Earth, the pistol
  alone: 28 cm long, 22 cm high, 3.7 cm wide. The page gives no height or width.

### Lunk's truck

**It is the ATT-30, by David's pick** (2026-12-25, #3151): he sent RGriffin65's
model of it as "Lunk's truck". By the fan sources that is Lunk's usual
four-wheeler, below, and not the six-wheeler. The official
[bio of Lunk](https://robotech.com/roboverse/bio/lunk) names no ground vehicle.

- **Colour: dark olive green,** by a night-time frame of the show
  (<http://www.robotech-reference-guide.org/images/jeepfs.jpg>, on the fan jeep
  page below). The same frame shows an open bed, a roll frame, a low flat nose
  and two round lamps. Its shade by day: `not verified`.

- **His usual vehicle is a jeep,** four wheels, seen through most of the
  series. <http://www.robotech-reference-guide.org/Vehicle/vehicle_notes.html>
  (fan). In "Dark Finale" four missiles fire from its rear, and the page reads
  the barrel in front of the passenger as a laser cannon.
- **There is also a six-wheeler.** In Lunk's
  flashback in "Paper Hero" (episode 67) the vehicle has six wheels, a
  larger engine compartment and what looks like a larger missile rack (same
  page, fan).
- **The official "Paper Hero" page says "truck" both times:** in the flashback
  and when Lunk and Rand "run for the truck" in the present. So a
  truck can be the usual four-wheeler too.
  <https://robotech.com/roboverse/episode/paper-hero> (official).
- **The six-wheeler's shape:** a longer three-axle version of the jeep, with an open
  cab, a cargo box behind it and a canopy over the back. About **5.2 m long**
  (the jeep is 4.1 m), 1.8 m wide, 1.5 m high at the cab and 2.2 m with the
  canopy. <http://www.robotech-reference-guide.org/VehicleAux/REFJeep.html>
  (fan, a rough draft; the same site calls its entry speculation).
- **The six-wheeler's colour, and whether either has a tailgate:** `not verified`.
  The game's tailgate is cut into the model and is ours.
- **Another truck he may mean:** in "Curtain Call" (episode 65) the team
  hijacks a truck to fetch protoculture.
  <https://robotech.com/roboverse/episode/curtain-call> (official). The Temple
  Grounds page above calls it a Cola truck (fan). It is not Lunk's own.

### Invented for this game

Not from the show, so never presented as canon:

- **A thrown canister as a decoy.** The baited trap above is the show's;
  cracking a cell open and throwing it is ours.
- **The proximity mine** (`mine`, #2901, #4482): canon has no such mine, one that goes off
  when something comes near. The nearest are Lunk's explosives (above) and the time bomb
  Annie plants on the Invid brain in *The Fortress*
  ([Robotech wiki](https://robotech.fandom.com/wiki/The_Fortress)). Ours has the shape of a
  fan's model of a *MOSPEADA* bomb: a canister on its side, 30 cm long, with a display box
  along the top, whose countdown is taken off; the display lights red once armed. Its
  colours in the show were not found (2027-01-01): worn olive-grey is ours.
- **The blue poles** that mark a shop, carried over from the city's depots.
- **Lunk's truck as a shop,** and three of them in one town, taking scrap as money (#3438).
- **More than four missiles in a Cyclone salvo** (5, 6 and 8 from Lunk's truck upgrades, #3439): canon is four, two on each forearm (The Cyclone, above).

## Established for this game

Invented material that is now fixed — once something ships in the game, later
agents must treat it as settled rather than reinventing it.

- **The battle is in Earth orbit (#153).** Earth looms behind the SDF-1 in
  the opening view, intact, before the Rain of Death (see Timeline above). How
  high the orbit is (how large Earth looks) is a taste call on #153's decision
  card, not canon.
- **Macross City's size and layout (#216).** Canon gives no dimensions for
  the city or the hold. The game's hold is 2.4 km by 1.4 km with the ceiling
  440 m up (inside the 5x ship of Decisions/0014), a seeded street grid
  around one planted boulevard, cut by one seeded diagonal avenue (#664:
  about 30 degrees off the long axis, four lanes each way with a planted
  median, the widest street, crossing the boulevard at an open square and
  ending on the esplanade) and broken by two or three superblocks (a hall, a
  court of buildings round a plaza, or a park), and one end of the hold a window wall onto
  space, through which the battle shows. The hold's corners are rounded and
  the ship's structure bulges in from its long walls two or three times a
  side, the perimeter street curving round each (#672, invented: the city was
  rebuilt inside the ship, and its edges show it). Street props are scaled to the
  mecha: streets at least two Guardians (11.3 m) wide, walkways high enough
  for one beneath. The shop names other than the White Dragon are invented.
- **Macross City's levels and tram (#297, behind Options > Experimental > City
  levels).** No canon source found shows transit inside the SDF-1's hold, so
  the elevated tram is invented: a slim straddle beam on pylons down one
  street, three stations under canopies, a three-car cream-and-teal train.
  The raised districts, cuts and road bridges follow the stills' raised decks
  (`Reference/city-exteriors/robotech_com_macross_city_streets.jpg`,
  `city_street.jpg`); the hold's floor is a deck, so every change of level is
  built structure and nothing goes below the street, with one exception: the
  road tunnel (#671, David's word, kept by David 2026-12-12, #1027),
  invented, runs under the boulevard from near the -x end to near the
  esplanade, 40 m wall to wall and 16 m clear, open to the street only at its
  two mouths and sealed everywhere else.
- **Macross City is evacuated: nothing moves in it (#331, David).** The
  civilians left in a rush before the fight reached the hold. No moving
  traffic, no pedestrians: every car stands where its driver left it, some
  stopped in their lanes, the traffic lights held on red. Do not add moving
  traffic or civilian life back; #318 did once, and David cut it.
- **The pilot on foot is an invented placeholder (#222).** No canon pilot
  model exists in the repo, and the player's pilot is nobody from the show:
  never name them, and never dress them as a named character. The game's
  stand-in is a low-poly figure about 1.75 m tall in an off-white flight suit
  with navy panels, a white helmet with an orange stripe and a dark visor,
  dark boots and gloves and a small life-support pack, drawn in the city's
  cel shader (`src/render/city/pilotView.ts`). A canon-accurate VF-1 pilot's
  suit and helmet (UN Spacy / RDF) would replace it when someone researches
  one. Getting out of a Valkyrie onto the street is canon (pilots climb down
  from their fighters in the show); the controls are a game decision.
  The helmet's stripe is the player's colour (#1550 A, #1578): in a shared
  world each pilot's stripe takes their seat colour, one of red, blue, green,
  yellow and purple (player marks, not a canon livery). The default pilot,
  David's TRELLIS model (#649), wears a red stripe, single player's colour and
  the first seat's.
- **The Torrak siege walker is invented (#1836, David: "non cannon").** No
  Robotech unit: a Zentraedi heavy walker made for this game, named in the
  game's own wording, never as a real mecha. It walks on two legs with knees
  that bend forward, never flies, and fires from one red eye in the front of
  its hull. Its orange is the model author's paint (Real2Render's "Orange
  Mecha", CREDITS.md), not a canon Zentraedi colour. Do not give it a canon
  pilot, a canon designation or a place in the show's timeline.
- **"City Section 2" and "Prometheus Deck" (#1756, David).** The biome card's
  names for the two places a run happens: **Prometheus Deck**, low Earth
  orbit (the carrier's deck and the battle round the SDF-1), and **City
  Section 2**, Macross City inside the SDF-1. Canon names no sections of
  Macross City; "City Section 2" is David's own invention, kept exactly as he
  wrote it. Since #3492 it is the place's name everywhere on screen, not only
  on the card. The Prometheus is canon (the carrier docked to the SDF-1's arm).
