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
    They carry only the name, "MACROSS CITY PAGEANT 2009" and "FINAL NIGHT"
    (invented), and an abstract sunburst. They show no character, no likeness
    and nothing copied from the show.
  - **On a TV left on (#1059, Options > Experimental):** the broadcast's title
    card in an office break room, the same name, year and sunburst with a
    "LIVE" tab (invented). The same rule: no character, no likeness, no song.
- **The March 2011 assault badly damages it** (see Timeline above). The
  game's city is shown intact and evacuated in a rush, before the damage.

## The New Generation (Earth)

For the Earth biome (#2734, #2746), researched for #2888 on 2026-12-24.

> **Nothing from the web in this section is verified yet.** The cloud session
> that wrote it could not open any web page (its network settings block them).
> It only saw a search tool's excerpts and summaries. Each link is the page an
> excerpt was credited to: **the page to open and check, not one that was
> read.** So every web fact here is `not verified`, robotech.com's included.
> Whoever opens a page can upgrade its line. **(official)** is robotech.com;
> **(fan)** is a fan site, and tabletop role-playing figures count as fan.

**Names.** In anything a player reads: **Invid**, **Cyclone**,
**Protoculture**, **The New Generation**. Never Mospeada's names for them
(Inbit, Ride Armor, HBT, Mospeada).

### The Invid Scout (Iigaa)

- **Size: 2.5 m high, 3.75 m wide, 3.25 m deep, 4.5 t.** As #2888 records them
  from <https://robotech.com/roboverse/mecha/invid-scout> (official). A search
  excerpt of the size chart also gives 2.5 m:
  <https://robotech.com/roboverse/mecha-size-comparison/fighters> (official).
  `not verified`
- **Speed on the ground: 64 km/h, walking.** As #2888 records it, same Scout
  page (official). `not verified`
- **Flight: unclear for the plain Scout.** A fan wiki credits it with vertical
  take-off and hover: <https://robotechreferenceguide.fandom.com/wiki/Scout>
  (fan). No flying speed was found for it. `not verified`
- **Do not mix it up with the Fighter Scout** (also "Attack Scout"), a separate
  entry that shares the name Iigaa: 2.7 m with its cannons, 5 t, **two
  top-mounted light plasma cannons**, 992 km/h flying.
  <https://robotech.com/roboverse/mecha/invid-fighter-scout> (official).
  `not verified`
- **Weapons: claws, no guns.** As #2888 records it (official Scout page). A
  profile for the game *Robotech: Invasion* gives its scout twin plasma
  cannons, which fits the Fighter Scout better:
  <https://www.gamespot.com/articles/robotech-invasion-invid-profiles/1100-6109289/>
  (games press). `not verified`
- **Shape: crab-like,** low and wider than it is tall, with pincer forearms.
  <http://gurb3d6.blogspot.com/2016/12/canon-fodder-invid-battle-mecha.html>,
  <http://www.geocities.ws/lasher99_2000/robotech/section6.htm> (fan).
  `not verified`
- **Colour: cherry red** (#2888;
  <https://worldofjaymz.fandom.com/wiki/Scout/Armoured_Scout>, fan). Another
  page says rust: <http://dictionary.sensagent.com/Invid%20(Robotech)/en-en/>
  (copy of an old encyclopedia article). `not verified`
- **Eye: a single scanner eye,** said of Invid mecha in general on that same
  sensagent page. Its colour, and whether it glows: nothing found.
  `not verified`
- **Senses: protoculture sensors as well as optical and electromagnetic ones,**
  "like other Invid mecha", from the Fighter Scout page (official).
  `not verified`
- **How it attacks: in groups, or "swarms",** from the Fighter Scout page
  (official); the GameSpot profile above says the same of scouts. **How it
  moves in the episodes** (gait, hops, how it strikes): nothing found.
  `not verified`

### The Shock Trooper (Gurab): not the Scout

The bigger, armed one, for a later wave: about 4.8 m tall with its gun pods,
11.5 t, two triple claws and **two plasma cannon pods**, 96 km/h on foot and
480 km/h flying. <https://robotech.com/roboverse/mecha/invid-shocktrooper>
(official; the official size chart above says 5.4 m). `not verified`

### How the Invid sense protoculture

- **A running engine: yes. A weapon: yes.** In "Survival" (episode 64) Rand
  works out that the team gives itself away every time it switches on its
  Cyclones or laser blasters, and thinks the Invid detect the energy the mecha
  give off when activated. <https://robotech.com/roboverse/episode/survival>
  (official). `not verified`
- **Things that burn no protoculture: no.** In "The Fortress" (episode 72) Rand
  and Annie approach an Invid-held fortress on skis, because skis give off no
  protoculture to detect. The fortress's sensor is a giant brain-like organism.
  <https://robotech.com/roboverse/episode/the-fortress> (official),
  <https://robotech.fandom.com/wiki/The_Fortress> (fan). `not verified`
- **A mecha that is switched off: no,** by two fan readings: the Invid see
  protoculture only while the machine or weapon using it is on (a role-playing
  source, probably <https://www.scribd.com/document/661632167/Robotech-Rpg>,
  fan; the search did not say which page), and their
  sensors track active protoculture turbines
  (<https://www.robotech-reference-guide.org/Mecha/Gurab.html>, fan).
  `not verified`
- **A sealed canister: nothing found either way.** "Sealed is quiet" is this
  game's reading, not a sourced fact. `not verified`
- **Protoculture works as bait.** In "Birthday Blues" (episode 80) the team
  sets a protoculture-baited trap, and Corg's patrol of shock troopers walks
  into Lunk's explosives. The excerpts do not say what the bait was or whether
  it was running. <https://robotech.com/roboverse/episode/birthday-blues>
  (official). `not verified`
- **Range.** Only a fan estimate, for a Gurab sensing a fighter the size of an
  Alpha: good to 1 km, fair to 2 km, poor to 5.6 km (the Gurab page above,
  fan). Nothing for a Scout or a Cyclone. `not verified`

### The Cyclone (VR-052)

- **As a motorcycle:** 2.4 m long, 1.2 m high, 0.5 m wide, **200 km/h**.
  **As armour:** 2.5 m tall, 1.0 m wide, 1.7 m deep; walks about 25% faster
  than its pilot can run, and flies at up to 60 km/h.
  <https://robotech.com/roboverse/mecha/veritech-cyclone-vr-052> (official).
  The excerpt's feet do not match its metres (2.4 m beside 7.1 ft), so check
  the page before modelling to it. `not verified`
- **Two versions, two weapons.** The **VR-052F** carries **GR-97** missile
  launchers on both forearms; the **VR-052T** carries an **EP-40** beam pistol
  in place of the right forearm plate. The page above names the EP-40 and the
  forearm missiles (official); the GR-97 name and the EP-40's place are from
  <https://robotech.fandom.com/wiki/VR-052_Battler_Veritech_Cyclone> and
  <http://www.robotech-reference-guide.org/Veritech/Cyclone.html> (fan).
  `not verified`
- **Missiles: two a forearm, four in all,**
  <http://zarco-macross.wikidot.com/wiki:veritech-armored-cyclone> (fan). A
  role-playing rulebook gives six a launcher. `not verified`
- **Chest missiles (GR-103): sources disagree.**
  Fan role-playing pages fit them, twelve on one (probably
  <https://www.kent.net/robotech/mecha/ref/battler.shtml>; the search did not
  say which page). The Zarco page above (fan) says the VR-052 carries nothing
  internally. `not verified`

**Which form fires what.** No official page seen says. This is the best the fan
pages give, every row `not verified`:

| Weapon | As armour | As a motorcycle |
|---|---|---|
| GR-97 forearm missiles (F) | Yes, from the forearms | **Nothing found says they fire.** The forearm plates that hold them become the front wheel's covers |
| EP-40 beam pistol (T) | Yes, from the right forearm | **Yes, but only through a narrow arc** (the Reference Guide's Cyclone page above, fan) |
| GR-103 chest missiles, if fitted | Yes | Nothing found |

So armour is the form that fights, and the only claim found for shooting from
the saddle is the EP-40's narrow arc. What the episodes show was not checked.

### The protoculture canister

- **It is a standard item:** "standardized fuel canisters".
  <https://robotech.com/roboverse/term/protoculture> (official); the excerpt
  gave no size and no look. `not verified`
- **Size: about 4 inches (10 cm) across and 6 inches (15 cm) high,** one fan's
  estimate:
  <https://sites.google.com/site/thetemplegrounds/Home/robotech-annex/the-nature-of-protoculture>
  (fan; probably the reference #2746 could not find again). A role-playing
  sourcebook compares it to a can of motor oil:
  <https://anyflip.com/hpmfq/bdxb/basic/51-100> (fan). `not verified`
- **How many a Cyclone takes: one.** The Reference Guide's Cyclone page (fan)
  says one cell, about 100 hours, except the VR-055, which takes two. How long
  a cell lasts varies widely between fan sources. `not verified`
- **What it looks like** (colour, bands, caps, glow) and **the four-pack:**
  nothing found. `not verified`

### CVR-3 armour

- **Standard issue** to Cyclone riders and Veritech pilots of the Robotech
  Expeditionary Force.
  <https://robotechreferenceguide.fandom.com/wiki/CVR-3_Personal_Combat_Armour>,
  <https://www.kent.net/robotech/equipment/ref/cvr-3.shtml> (fan).
  `not verified`
- **The pieces:** a light helmet, a breastplate with shoulder guards, forearm
  guards, a groin harness, light thigh armour, and heavy boots that become the
  legs of the Cyclone's armour. Same pages (fan). `not verified`
- **Helmet shut:** a removable face plate and a **tinted, light-sensitive
  visor**. A variant, the CVR-3C "Scoop", has cameras in place of a visor. Same
  pages (fan). Whether the shut visor hides the face completely: nothing found.
  `not verified`

### Lunk's truck

- **His usual vehicle is a jeep,** four wheels, the **ATT-30**, kept when he
  deserted. <https://robotech.fandom.com/wiki/ATT-30_All-Terrain_Utility_Jeep>
  (fan). `not verified`
- **The jeep changes during the show.** It hauls the team's supplies and repair
  parts, later gets a heavy gun on its hood, and later still a missile launcher
  in the back. <http://www.gearsonline.net/series/mospeada/mecha/human-mecha/jeep/>
  (fan, on the Japanese original). `not verified`
- **There is also a truck, and it is the best match for David's memory.** In
  Lunk's flashback in "Paper Hero" (episode 67) the vehicle has **six wheels**,
  a larger engine compartment and what looks like a larger missile rack.
  <http://www.robotech-reference-guide.org/Vehicle/vehicle_notes.html> (fan).
  That this is the one David means is a guess; he has not confirmed it.
  `not verified`
- **Its shape in words** goes no further than that. Cab, bed, tailgate and
  colour: nothing found. Get a still before anyone models one. `not verified`

### Invented for this game

Not from the show, so never presented as canon:

- **A thrown canister as a decoy.** The baited trap above is the show's;
  cracking a cell open and throwing it is ours.
- **The blue poles** that mark a shop, carried over from the city's depots.
- **Lunk's truck as a shop,** and three of them in one town.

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
  wrote it. The Prometheus is canon (the carrier docked to the SDF-1's arm).
