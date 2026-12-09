# Taste

David's verdicts on taste calls, and the rule each one seems to imply. Read it
before any taste guess (constitution §2, §6). It is precedent, not principle.

**The verdict is David's; the rule is ours.** Each entry gives the card, his
letter and the option's title (from the `Lock decision verdict` comment), and his
note verbatim if he wrote one. The line marked *Rule (agent inference)* is an
agent's reading of the verdict, not his words. Weigh it, argue with it, and
replace it when a later verdict shows it was wrong.

**How it stays current.** Whoever applies a verdict adds its entry here in the
same PR. A changed verdict (a new letter on a closed card) replaces the entry,
because the latest letter stands. Only David's verdicts go in; cards without a
`decided:<letter>` label stay out.

## Status (2026-12-08)

The constitution stops guessing in a category at three unanswered guesses. Open
`decision` cards per category today:

| Category | Verdicts | Overrode the recommendation | Open guesses |
|---|---|---|---|
| materials | 6 | 4 | 0 |
| silhouettes | 5 | 0 | 0 |
| ui | 5 | 3 | 0 |
| colour-lighting | 10 | 0 | 0 |
| audio | 2 | 1 | 0 |
| pacing | 6 | 0 | 0 |

No category is at the limit. Recount with
`npm run gh:app -- issue list --state open --label decision --json number,labels`.

**Fewer cards (David, 2026-12-08, [#256](https://github.com/baldie/Robotech/issues/256)).**
In colour-lighting, silhouettes and pacing every verdict below matched the
recommendation: 10 of 10, 5 of 5 and 4 of 4, 19 of 19 in all. (The request said
18; the entries below count 19.) In those three categories agents now ship
their best guess and log it here, marked *guess, not yet seen by David*, with no
card unless it is `blocking`. Materials, ui and audio, where he overrode 7 of 12,
still get cards.

---

## materials

- **[#258](https://github.com/baldie/Robotech/issues/258) Lite hero's roughness merge: guess, not yet seen by David.** In `guardian-lite` and `battloid-lite` (loaded on low-power devices only; the force-lite switch went on 2026-12-09, Decisions/0016), flat-colour materials whose roughness differs by at most 0.15 are merged, so 0.43 and 0.6 draw as the 0.5 most parts use. That saves 7 draws on guardian-lite (90 → 83). In side-by-side renders the mean pixel difference is under 0.1/255. No card: the change is only on the lite forms, and setting `vertexColours.roughness` to 0 in `tools/assets/config.ts` undoes it.
  *Rule (agent inference):* on a low-power form, small material differences nobody can see at chase distance may be merged for draws; never on the full model.

- **[#277](https://github.com/baldie/Robotech/issues/277) Intruder colour: B, Keep the paint, drop the Quadrono claim.** Recommendation was A (recolour to Quadrono blue). Override. No note.
  *Rule (agent inference):* a model's own paint is allowed to stand; correct the claim in the words and the code rather than recolouring the asset to fit it.
- **[#242](https://github.com/baldie/Robotech/issues/242) Macross City's look: A, Pastel, inked.** Matched the recommendation. No note.
  *Rule (agent inference):* the city reads as the show's cels: the reference stills' pastels with dark ink edges, even if the lines busy the far roofscape; not flat low-poly, not louder than the source.
- **[#209](https://github.com/baldie/Robotech/issues/209) SDF-1 hull panelling: B, Trim-sheet panels.** Recommendation was A (machined panels). No note.
  *Rule (agent inference):* up close, the hull should be busy with machinery (vents, hatches, louvres), not clean and bare. Risk of greeble noise is acceptable.
- **[#188](https://github.com/baldie/Robotech/issues/188) SDF-1 surfaces by part: B, Painted navy deck, panelled hull.** Recommendation was A (worn flight deck). No note.
  *Rule (agent inference):* the deck reads as a painted navy deck rather than a scuffed runway; per-part surfaces are wanted, but wear stops short of the deck.
- **[#148](https://github.com/baldie/Robotech/issues/148) SDF-1 hull detail: C, Weathered.** Recommendation was B (plated). No note.
  *Rule (agent inference):* the SDF-1 should look used and lived-in: deeper seams and patchy grime over clean plating.
- **[#47](https://github.com/baldie/Robotech/issues/47) SDF-1 texture size: C, 1024 px textures (today).** Matched the recommendation. No note.
  *Rule (agent inference):* do not save small download bytes on the thing the player flies closest to.

- **[#331](https://github.com/baldie/Robotech/issues/331) The road's asphalt: "asphalt, no squares".** David's verdict on the first pass (PR #339), not a card. That pass had patches outlined in inked seams, plus a joint across the lane, and he wrote: "there shouldn't be squares on the street, its asphalt". Shipped in its place: plain asphalt with nothing straight-edged in it. It has a fine aggregate grain every 6 m, soft wear with three soft oil stains and one wandering hairline crack every 53 m, and a broad tonal drift every 197 m, so no repeat shows from a fighter's height. It is all a few percent either side of the flat grey, made in code (256 px, no download), mipmapped with 8x anisotropy. The exact numbers are a guess, not yet seen by David. `src/render/city/asphalt.ts`.
  *Rule (agent inference):* surfaces stay what they are in the world. Do not cel-ink detail onto a material that has no edges in life; the ink belongs on objects, not on the asphalt's texture.

## silhouettes

- **[#337](https://github.com/baldie/Robotech/issues/337) Macross City's rooftops: guess, not yet seen by David.** No card (silhouettes, dressing). Each roof takes one of five recipes (rows of air-conditioning units in three sizes, ducting and plant, water tanks some up on legs, aerials and dishes, heavy chillers) or is nearly bare, kept different from the last two roofs laid down; stair and lift housings with a dark door on about 40% of plant roofs, edge railings on about one flat roof in five. Roof surfaces take one of nine pastel finishes (the old beige, slate, sage, rose, pale blue, cream, sea-green, lilac, stone) in tile seams, boards or plain. Red warning lights, one on a mast and two on the corners, on towers 100 m and over, blinking every 3.2 s: slow, fading in and out, never fully dark, unhazed so they show through the distance. `src/core/city/roofs.ts`, `src/render/city/beacons.ts`.
  *Rule (agent inference):* a roof is a different building's roof; vary by recipe and finish, not by scattering one box. Warning lights are slow and steady.
- **[#214](https://github.com/baldie/Robotech/issues/214) Hero warships: A, Downloaded model, its own paint (shipped).** Matched the recommendation. No note.
  *Rule (agent inference):* a real model in its own paint beats a generated hull or a uniform fleet colour; hero ships may stand apart from the rest.
- **[#202](https://github.com/baldie/Robotech/issues/202) The SDF-1 breach: A, Torn hole with the city inside.** Matched the recommendation. No note.
  *Rule (agent inference):* show the story in the geometry; a visible wound with life inside beats an abstract placeholder.
- **[#163](https://github.com/baldie/Robotech/issues/163) Zentraedi backdrop warships: A, Lit 3D grey-green (shipped).** Matched the recommendation. No note.
  *Rule (agent inference):* backdrop ships are lit 3D, not flat cut-outs, in the Zentraedi grey-green of `Canon.md`.
- **[#46](https://github.com/baldie/Robotech/issues/46) Queadluun-Rau detail: B, 40k triangles (today).** Matched the recommendation. No note.
  *Rule (agent inference):* take the middle rung that looks undamaged and fits the budget; do not chase triangles past it.
- **[#42](https://github.com/baldie/Robotech/issues/42) Hero VF-1 detail: A, keep today's level (147k triangles).** Matched the recommendation. No note. (Before the lock Action; title from the card body.)
  *Rule (agent inference):* detail nobody can see in flight is not worth frame time on a friend's device.
- *Guess, not yet seen by David* (#243, Macross City round two). One elevated highway per city: a 14 m deck, its top at 27 m (a fighter flying the street at 16 m and a Guardian both pass under), in through the hold's far wall over a side street, a 70 m curve over a cleared corner block, then across the boulevard to a long wall, on T-headed pylons about every 46 m. Signal gantries over the boulevard, one on each approach to every crossing, the beam at 24 m: about twice a real one, as the streets are. Corner lobbies on about one square corner lot in eight: a two-storey 16-sided glass drum with the block standing over it. Roofs: domes on about a third of round towers and one roof in twelve otherwise, an "H" in every helipad ring, and billboards on legs on about one roof in eight (invented names only). Cars: six wedges in ten, a long low sedan in four, a van in six of the rest. All in `src/core/city/layout.ts`.
- *Guess, kept by David* ([#297](https://github.com/baldie/Robotech/issues/297), City levels, standard since (David, 2026-12-09, [Decisions/0016](Decisions/0016-experimental-toggles-decided.md))). Two raised districts per city (two blocks side by side, two deep, or a square of four), each a terrace 8 m (two storeys) up behind plated retaining walls with a balustrade, kept off the boulevard, the highway and the arrival end; the streets between a district's blocks stay at street level as cuts, each crossed by a 16 m road bridge level with the terraces (under it is 6.8 m, the one span below #243's clearance: a Guardian goes round or hovers over). Each district has one road ramp (10 m wide, 1:6, 48 m) and two flights of stairs (10 m wide, 0.4 m risers on 2 m treads, 40 m) laid against its walls out in the street. Every park and plaza off the boulevard stands on a 4 m deck, sidewalks and all, with two flights. Footbridges between buildings over twice as often, avenues and the boulevard too, every one with its underside at 24 m or more, 6 to 8 m wide. One elevated tram per city: a 3 m beam with its top at 30 m on pylons every 40 m down a street's crown, the longest run off the boulevard the highway leaves free, three stations with platforms either side under a canopy, and a three-car straddle train (15 m cars, chamfered ends) shuttling end to end at up to 22 m/s, 9 s at each stop. The train is no solid: the beam, pylons and stations are. All in `src/core/city/levels.ts`.
- *Guess, kept by David* ([#219](https://github.com/baldie/Robotech/issues/219), Battloid, standard since (David, 2026-12-09, [Decisions/0016](Decisions/0016-experimental-toggles-decided.md))). Battloid is the source rig's own clip past Guardian: it stands up in 1.3 s, gun pod in the right hand, wings folded on the back, about 14 m tall. The camera sits over its right shoulder, about head height, 19 m back and 5.5 m to the side, aimed down the street, so the robot stands to the left of the view rather than filling it with its backpack. In `BATTLOID_SEAT`, `src/core/guardian/view.ts`.
- *Guess, not yet seen by David* ([#343](https://github.com/baldie/Robotech/issues/343), from his playtest: the opening was too big). The torn hole in the SDF-1's chest is half the size it was: an ellipse of about 75 x 57.5 m (was 150 x 115), its teeth and torn plates halved with it, the nearest edge about 24 m off the middle. The portal window (150 x 100 m, was 300 x 200), the hull's collision notch and the autopilot cone's apex (8 m, was 30) shrank to match, so the fighter (and the intruder) pass through the middle with room for their wings; `src/core/mission/clearance.test.ts` holds them clear of every edge. `HALF_U`/`HALF_V` in `src/core/breach/tear.ts`.

## ui

- *Guess, not yet seen by David* ([#221](https://github.com/baldie/Robotech/issues/221), the missiles' lock and button). No words, per #187: while the lock builds, a dashed amber diamond (the target marker's amber, ink-outlined) closes in on the marker from 2.4 times its size, turning a quarter turn; locked, it snaps tight into a doubled solid red-pink diamond, and the seeker's pips go from slow and low to quick and high. From first contact on (never in free flight's first seconds, #338 review; X, right click and the pad's X work throughout), a Missiles button in the phone's thumb column takes the gun's Fire slot (the two never show together), the foot of the column in space, dimmed and filling from its foot while the pods reload. Card to come with the audio, once it is live. `src/ui/hud/lockReticle.ts`, `src/ui/theme.css`.
- **[#187](https://github.com/baldie/Robotech/issues/187) 'You have control' cue: B, Power-up, no words.** Recommendation was A (power-up and callout). No note.
  *Rule (agent inference):* let motion and the HUD carry a cue; no text callouts over the scene.
- **[#140](https://github.com/baldie/Robotech/issues/140) Browser tab title: B, Robotech.** Recommendation was C (Robotech · Veritech launch). No note.
  *Rule (agent inference):* plain names; no subtitles or descriptors in what a friend sees first.
- **[#139](https://github.com/baldie/Robotech/issues/139) Tilt steering: C, Offer tilt as a toggle in the settings menu.** Recommendation was B (remove tilt). No note.
  *Rule (agent inference):* a working alternative control earns a settings toggle rather than deletion or a hidden URL switch.
- **[#83](https://github.com/baldie/Robotech/issues/83) Touch flight default: B, Drag steers by default.** Matched the recommendation. No note.
  *Rule (agent inference):* the default must work on every phone with no permission prompt in the first seconds.
- **[#63](https://github.com/baldie/Robotech/issues/63) UI design language: B, Cel cockpit.** Matched the recommendation. No note. (See `Decisions/0011`.)
  *Rule (agent inference):* UI carries the 1980s cartoon: phosphor-green frames, amber segment numerals, black ink outlines, stepped "on twos" motion.
- **[#315](https://github.com/baldie/Robotech/issues/315) Battloid controls: C, E taps for Guardian, holds for Battloid.** Recommendation was A (Q stands up). No note. Shipped: a tap (under 350 ms, fired on release) goes Fighter to Guardian, Guardian to Fighter, Battloid to Guardian; a hold (fired at 350 ms, key still down) goes to Battloid from Fighter or Guardian and, in Battloid, all the way back to Fighter. Same on the pad's Y and the on-screen button. Q and X do nothing.
  *Rule (agent inference):* he took the one-button scheme over the safer two-key one; fewer buttons beats one-meaning-per-key, even where timing matters. The 350 ms threshold is a guess, not yet seen by David.
- **[#316](https://github.com/baldie/Robotech/issues/316) The intruder's call: C, No call.** Recommendation was A (ping and ring). No note.
  *Rule (agent inference):* the marker, the wake and the thing's own sound are enough; do not add a nag for a lost player.

- *Guess, not yet seen by David* ([#222](https://github.com/baldie/Robotech/issues/222), on foot). One button, in the phone's thumb column one slot above whatever shows there: **Get out** while Guardian or Battloid stands still on its feet, **Get in** while the pilot is beside the parked machine; on foot it is the column's only button (Transform, Battloid and Fire go). G and the pad's B do the same. On touch nothing else is drawn: a thumb landing on the left half of the screen is an invisible stick from where it landed, pushed past 1.6 deflections it sprints; a thumb on the right half drags the look. Card to come with the feel, once it is live. `src/ui/hud/exitButton.ts`, `src/core/input/foot.ts`.

## colour-lighting

- *Guess, kept by David* ([#335](https://github.com/baldie/Robotech/issues/335), standard since David, 2026-12-09: "I like the haze in the city, so lets remove that experimental flag"). The haze the city already had, retuned: it starts at 90 m (was 250) and builds to 88% at 2 km (was 55% at 2.6 km), in a cooler, paler daylight blue `[0.74, 0.84, 0.93]` (was `[0.79, 0.84, 0.87]`), and the ink is gone by 900 m (was 1400). The hold's far walls and ceiling take the same shader, so they sit in it too. Aerial depth like the show's establishing shot: crisp near blocks, pale cool far ones. `CITY_LOOK` in `src/render/city/looks.ts`.
- *Guess, not yet seen by David* ([#221](https://github.com/baldie/Robotech/issues/221), the missile swarm). Each missile a small hot star (0.6 m, never under 2.4 px; orange rim, cream core) at the head of its own smoke trail. The smoke is a flat cel ribbon, cream on its lit half and lilac-grey on its shadow half, inked violet-grey at both edges, the city's pastel, inked look (#242); 0.3 m half-width leaving the motor, spreading to 0.75 m, never under 1.3 px, fading out over 1.5 s. Where one bursts, a flat star steps out in three sizes: 5 m pale gold in the air or on a building, 8 m red-rimmed and white-cored on the intruder (the gun's hit grown up), spread over its body so a salvo reads as many small hits. The same look in space. `MISSILE_LOOK` in `src/render/missiles.ts`.
- *Guess, not yet seen by David* ([#220](https://github.com/baldie/Robotech/issues/220), the gun pod). Flat cel shapes, no glow sprites: each round a long dash (16 m, never under 1.6 px wide) in the HUD's amber with a pale cream core; a jagged twelve-point star at the muzzle in orange with a pale-yellow core, shown 34 ms of every 50 so it flickers with the rate; a smaller pale-gold star where a round strikes a building or the street; a bigger red-rimmed, white-cored star on the intruder; and the kill a 26 m orange star that steps out in four sizes over 0.6 s. Opaque and depth-tested, under no haze. `GUN_LOOK` in `src/render/gun.ts`.
- *Guess, not yet seen by David* ([#318](https://github.com/baldie/Robotech/issues/318), David's prop packs in Macross City). Every pack drawn in the city's own cel shader: the key light in its three bands, its haze, and ink on every crease sharper than 40° and every open edge. Colours a quarter desaturated and lifted 22% toward white; the pines more (55%, saturation kept at 120%) and inked only past 70°, as they come a deep forest green against the city's spring foliage (the 38% first pass read dark down the median, per the PR review). Traffic lights keep the #243 rule: red lit, amber and green dark. Cars in their packs' own paint, pastel-lifted. (The moving traffic this added is gone: David, [#331](https://github.com/baldie/Robotech/issues/331), nothing moves.) Things fade out with distance: cars at 420 m, signals 380, trees 260 and a 24-triangle stand-in out to 1100, street furniture 180, boxes 110 (low power at 60% of that). In `tools/assets/kits.ts`, `src/core/city/budget.ts`.
- *Guess, not yet seen by David* ([#330](https://github.com/baldie/Robotech/issues/330), the prop packs as their packs show them; supersedes #318's colours and distances). Every item the city draws near is the pack's own model, every triangle, its parts in their own colours: tyres, rims, headlights, indicators, grilles. Colours 8% desaturated and lifted 10% toward white (#318 took a quarter off and lifted 22%); the pines take the same, as their deep green was the game misreading the texture, not the pack. A glowing part the pack does not otherwise style (car2's headlights and tail lamps) is drawn lit in its glow's colour. Cars are the pack's own to 130 m, then a 36-triangle box hull in their own colours (body, cabin with roof and glass, dark axle blocks) to 300 m (low power 78 and 180), not a simplified car, which lost its wheels; a white car reads near-white, as the props' bands run 0.82 to 1 rather than the city's 0.7 to 0.93; the boxes take the full sheet's peach, as the furniture does; trees full to 70 m, a 160-triangle tree to 220, the 24-triangle outline to 1100; signals full to 90 m then a 120-triangle post to 380; street furniture full to 60 m then a 120-triangle one to 180. In `tools/assets/kits.ts` and `src/core/city/budget.ts`.
- *Guess, not yet seen by David* ([#297](https://github.com/baldie/Robotech/issues/297), City levels). Retaining walls in a warm pale stone (`#cdc6b4`), decks' sides in the planters' cream, plated in panels; treads a pale paving; balustrades white; road bridges and ramps in road grey. The tram's beam and pylons in the highway's blue-grey concrete; the train cream with a teal band (the awnings' teal) under a strip of glass; station canopies salmon. `src/render/city/build.ts`.
- *Guess, not yet seen by David* ([#301](https://github.com/baldie/Robotech/issues/301), the city through the breach). It was a night city (dark cladding, lit windows, warm street glow) while the Macross City you land in is daylit. Now it is that city at a distance: pastel facades from the city's own palette, glass in its glass blue, ink fading with distance, pale daylight-panel plating, and the air is `CITY_LOOK.haze`. Every colour is read from `CITY_LOOK`, not copied. `src/render/breach/paint.ts`, `src/render/breach/paint.test.ts`.
- *Guess, kept by David* ([#226](https://github.com/baldie/Robotech/issues/226), Follow the intruder in, standard since (David, 2026-12-09, [Decisions/0016](Decisions/0016-experimental-toggles-decided.md))). The intruder's wake through Macross City: one additive ribbon turned to the eye, in the Queadluun-Rau's own thruster colours, pale blue at the head cooling to the edge blue, kept low (the bloom carries the glow), 0.7 m half-width spreading to 3 m as it fades over 7 s; a crumb every 12 m. `src/render/guide/trail.ts`, `src/core/guide/trail.ts`.
- **[#262](https://github.com/baldie/Robotech/issues/262) Stray salvo: removed by David, 2026-12-09.** "except for the stray salvo early on - we can remove #262." The salvo's look (pink-rimmed heads on warm smoke) went with it: code, sound and switch (Decisions/0016).
- **[#233](https://github.com/baldie/Robotech/issues/233) Graze shield bubble: A, Banded shell.** Matched the recommendation. No note.
  *Rule (agent inference):* gameplay effects may be stepped and graphic like a cel when the steps carry information (the rings place the hit); soft glow is not the default for everything.
- **[#203](https://github.com/baldie/Robotech/issues/203) Bloom strength: B, Strong bloom.** Matched the recommendation. No note.
  *Rule (agent inference):* glow should read at full-frame size, not only side by side; err bright on emissives, keep the hull and clouds unbloomed.
- **[#176](https://github.com/baldie/Robotech/issues/176) Earth map resolution: C, 8K window.** Matched the recommendation. No note.
  *Rule (agent inference):* sharpness of what is on screen matters; clever streaming is welcome when it buys it.
- **[#160](https://github.com/baldie/Robotech/issues/160) Earth size: A, Low orbit, the limb behind the ship.** Matched the recommendation. No note.
  *Rule (agent inference):* Earth looms; from the deck it fills the background rather than sitting beside the ship.
- **[#138](https://github.com/baldie/Robotech/issues/138) Comparison lighting looks: B, Remove them.** Matched the recommendation. No note.
  *Rule (agent inference):* once a look is decided, remove the losing URL switches rather than keep them around.
- **[#133](https://github.com/baldie/Robotech/issues/133) Battle backdrop placement: B, Framed: a cruiser above the SDF-1 and one off the bow.** Matched the recommendation. No note.
  *Rule (agent inference):* compose the backdrop into the frames the player actually sees, without crowding the SDF-1 or the fighter.
- **[#90](https://github.com/baldie/Robotech/issues/90) Afterburner: A, Soft glow, diamonds and shimmer.** Matched the recommendation. No note.
  *Rule (agent inference):* effects may be soft and luminous rather than flat cel; feedback (diamonds stretching on boost) is valued.
- **[#87](https://github.com/baldie/Robotech/issues/87) Lighting baseline: A, Sun with sky fill.** Matched the recommendation. No note.
  *Rule (agent inference):* the craft you follow stays readable on its shadow side; no hard black shadows.
- **[#67](https://github.com/baldie/Robotech/issues/67) Distant battle: B, Restrained.** Matched the recommendation. No note.
  *Rule (agent inference):* the war is present but never steals the eye from the target. (#205 later added debris and missiles within this restraint.)
- **[#58](https://github.com/baldie/Robotech/issues/58) Space backdrop: B, Stars with nebula band.** Matched the recommendation. No note.
  *Rule (agent inference):* the sky should read as a place, but stay dark enough that the hull wins.
- *Guess, not yet seen by David* (#243). Awnings striped canvas white against teal (the reference still's), red, blue, ochre or violet, with a plain valance and a darker underside; every traffic light held on red, lit, the amber and green dark (a city stopped in a rush); the highway a pale blue-grey concrete (`inside_sdf_1_11_large.jpg`); domes in a palette pastel three steps from their building's. All in `src/render/city/build.ts`.
- *Guess, not yet seen by David* (#263). The ink impact frame: for two frames (30 ms) on a hard hit the scene is thresholded to two tones, the lit fighter and hull inked black on a white-hot centre fading to the HUD amber (`#ffb43c`), with uneven fans of thin black focus lines closing in from the edges round a clear centre. Standard since (David, 2026-12-09, [Decisions/0016](Decisions/0016-experimental-toggles-decided.md)). The look is `#impact-frame` in `src/ui/theme.css`.
- **[#361](https://github.com/baldie/Robotech/issues/361) Protoculture crystal's look: guess, not yet seen by David.** No card (colour-lighting). An original placeholder, not David's `doll.glb` (no recorded source or licence): a 0.6 m hexagonal crystal in the city's cel bands and ink, its facets alternating a pale aqua (`#aeeedd`) and a paler one, floating 0.55 m over the floor, turning once in about seven seconds and bobbing 5 cm, with a small flat four-point star glinting at its shoulder (pale aqua rim, cream core, no bloom) and a brief pale-pink star where it is picked up (320 ms). `PICKUP_LOOK` in `src/render/city/pickupView.ts`.

## audio

- **[#147](https://github.com/baldie/Robotech/issues/147) Intruder sound falloff: A, 4.5 dB per doubling (shipped).** Matched the recommendation. No note.
  *Rule (agent inference):* audibility through play beats physical realism; keep a swing you can steer by.
- **[#105](https://github.com/baldie/Robotech/issues/105) Mute: B, Separate music and sound buttons.** Recommendation was A (one button). No note.
  *Rule (agent inference):* give the player separate control over music and sound, even at the cost of a second button.
- **[#361](https://github.com/baldie/Robotech/issues/361) Protoculture pickup's chime: guess, not yet seen by David.** A card is David's for audio; this is a placeholder synthesised in the page (no audio file): two soft sine notes, A5 then E6, 0.09 s apart, each ringing 0.35 s, at gain 0.1 (under the shield warning's 0.12). `CHIME` in `src/core/audio/shield.ts`, played by `chime()` in `src/ui/shieldAudio.ts`.

## pacing

- *Guess, not yet seen by David* ([#222](https://github.com/baldie/Robotech/issues/222), on foot, in the city). Quick and light after the machine: a 1.75 m pilot jogs at 5.2 m/s and sprints at 8.5 (Shift, the pad's A, the thumb pushed far), reaching speed in 0.1 s, the body turning at up to 12 rad/s to face the way it runs (no backpedal, no roll); steps up 0.45 m (the city stairs' 0.4 m risers are one step each), keeps its feet down 0.5 m. The look: no mouse (David, 2026-12-09: the cursor turns nothing, #360); ← → or the full right stick turn it at 3 rad/s, a thumb's drag 0.006 rad a pixel; pitch 63° down to 52° up. The camera over the right shoulder: 3.2 m back, 0.7 m right, 0.3 m over the head, its height easing over a step in 0.12 s, pulled in by walls, kept on the pilot's side of a doorway. Out only from Guardian or Battloid fully transformed, on its feet, slower than 1 m/s; set down 4.4 m off its left side (its right, then round it, if that is blocked), facing the way it faces; back in within 2.5 m of its side. `PILOT` in `src/core/onfoot/pilot.ts`, `FOOT_INPUT` in `src/core/input/foot.ts`, `SHOULDER` in `src/core/onfoot/camera.ts`, `src/core/onfoot/exit.ts`.

- *Guess, not yet seen by David* ([#343](https://github.com/baldie/Robotech/issues/343), the arrival's camera). As the autopilot takes the fighter, the camera lets go of it and glides on at the fighter's speed, shedding it smoothly to rest over up to 3 s (120 m on at the autopilot's 120 m/s, about 500 m out from the hole when taken at 600 m), never nearer than 260 m unless it started nearer. The aim slides from the fighter onto the hole over 2.5 s, the horizon levels to the hull's, and the lens closes in over 3.5 s to frame the hole as if from 260 m (at most 2.2x, about 0.42 rad from the 0.83 rad view), so the fighter flies away into the hole and the doors close square in frame with the chest round them. The door plates no longer cast shadows: drawn only through the hole, their shadow lay on the hull round it as a dark slab. The shut doors now hold 0.5 s (was 0.25) before the black. `src/core/camera/hold.ts`, `DOORS_HOLD_MS` in `src/core/mission/doors.ts`.
- *Guess, not yet seen by David* ([#221](https://github.com/baldie/Robotech/issues/221), the missiles, on in the Fighter, in space and the city). Keep the intruder within 20° of the nose and 1,400 m for 0.75 s and it locks; a lock holds inside 40°, and drains three times as fast as it builds. A press (X, right click, the pad's X, the Missiles button) ripples out twelve micro-missiles, one every 45 ms from the four hardpoints in turn (canon: four hardpoints, Canon.md); then the pods take 5 s to reload, endlessly. Each drops clear and fans out for 0.22 s, then lights and turns at up to 220°/s toward the target, accelerating to 520 m/s, weaving its own corkscrew that straightens inside 260 m; it bursts within 9 m of the target, on a building, or after 4.2 s. Unlocked, they fly on down the nose's line. Each hit is DAMAGE.missile (6, #227): a full locked salvo brings the Queadluun-Rau (60) down with two to spare. In space it cannot go below one hit left: it must lead the way in. `MISSILE` in `src/core/missile/missile.ts`.
- *Guess, not yet seen by David* ([#220](https://github.com/baldie/Robotech/issues/220), the gun pod, on in Guardian and Battloid). The canon 1,200 rounds a minute (Canon.md); everything else a guess: 900 m reach, rounds at 1,500 m/s (a block in a tenth of a second), a level line from the camera's eye down the street ahead, and a cone 4° either side and 40° up or down that finds the intruder ahead, since the player cannot pitch. The Queadluun-Rau is the leader tier, 60 rounds: three seconds on target. No magazine. A 0.05 m camera kick per round. `GUN` in `src/core/gun/gun.ts`, `LEAD_TIER` in `src/core/guide/lead.ts`.

- **[#251](https://github.com/baldie/Robotech/issues/251) Guardian movement: A, Stomping walker, as shipped.** Matched the recommendation. No note. David played it at the city's gravity of 9.81 m/s^2, so that stands.
  *Rule (agent inference):* a heavy, footfall-driven walk over a floaty one; once a feature is played and liked, drop its Options switch and make it the default.
- *Guess, kept by David* ([#226](https://github.com/baldie/Robotech/issues/226), Follow the intruder in, standard since (David, 2026-12-09, [Decisions/0016](Decisions/0016-experimental-toggles-decided.md))). On the arrival the intruder rides the same route 130 m ahead of the player, so it breaks through the ceiling first; then it glides steadily down the boulevard's line (about 10°, so it stays in the chase view of a player flying level), into the canyon at 48 m (above the gantries and the highway, below the towers) for the last blocks, to the window wall, where it waits. It runs at 210 m/s inside 180 m of the player, slowing to a stop at 650 m, so a follower trails it by about 300 m. David chose C on [#316](https://github.com/baldie/Robotech/issues/316): no call. The ping and the ring are gone; the marker, the wake and its own sound carry the lead. `LEAD` in `src/core/guide/lead.ts`, `LEAD_ROUTE` in `src/core/guide/route.ts`.
- **[#192](https://github.com/baldie/Robotech/issues/192) Tactical intruder: guess, not yet seen by David.** Off by default (`?enemy=utility` until the Options toggle lands). It presses a player who is not aiming at it (crosses ahead of the nose), swings back for one who has dropped back, slips sideways out of the sights of one who is, breaks off and runs when the player is on top of it, and hugs the hull when outgunned with the hull at hand. It presses a weak player whatever their aim: from 40% shield (where the shield starts to flicker), all-out at 15%, inside 900 m and hardest inside 300 m. It holds a move at least 1.4 s and changes only for one scoring 0.15 better; it decides 10 times a second. The numbers are `src/core/ai/behaviour.ts`, `src/core/ai/brain.ts` and `defaultIntruderAi` in `src/core/mission/tactics.ts`.
  *Rule (agent inference):* an enemy should read as having a plan, and commit to it; a duel, not a slot machine.
- **[#235](https://github.com/baldie/Robotech/issues/235) Damage model: B, Hidden hits-to-kill, regenerating shield, no death yet.** Matched the recommendation. No note.
  *Rule (agent inference):* combat stays forgiving and readable without numbers: the world and the shield show damage, no bars, and nothing ends the run until the roguelite loop decides it.
- *Guess, not yet seen by David* (#227, building #235 B). The shield's numbers: five full hits empty it; a hull graze drains its strength (0.35 for a glancing scrape, 1 head-on), so a scrape along the hull empties it in about 3.5 s and full-burner hits in about 1.25 s; it refills after 3 s with no hits, from empty in 1.5 s more; below 40% it flickers on twos; it dims to 35% of its brightness near empty and is dark when down. A hit with it down shakes the camera at 3 (a graze tops out at 2), knocks the nose 6° off the hull and sounds a two-beep warning (placeholder, `taste:audio`). Enemy tiers and weapon damage are the card's: grunt 6, heavy 18, leader 60, breakable 1; round 1, missile 6; smoke at half. All in `src/core/collision/shield.ts` (`defaultShieldTuning`) and `src/core/combat/damage.ts`.
- *Guess, not yet seen by David* (#263). Hit-stop: a shield hit of strength 0.8 or more (90 m/s into the hull: near head-on at cruise, never a scrape along it) drops 50 ms of sim time, so the hit frame holds about 67 ms on screen, then play resumes at the same speed with no catch-up; never twice within 600 ms; under reduced motion a 25 ms freeze and no flash. Standard since (David, 2026-12-09, [Decisions/0016](Decisions/0016-experimental-toggles-decided.md)). All in `defaultHitStopTuning`, `src/core/feel/hitstop.ts`.

- **[#262](https://github.com/baldie/Robotech/issues/262) Stray salvo's timing: removed by David, 2026-12-09.** The once-a-run swarm across the nose 6 s into free flight is gone (Decisions/0016). *Rule (agent inference):* free flight's opening seconds stay the player's; no unprompted spectacle before the intruder's contact beat.
  *Rule (agent inference):* the war comes close in the first minute without asking anything of the player, and steps aside before the target arrives.

- **[#205](https://github.com/baldie/Robotech/issues/205) Battle effects: B, Explosion debris and missile salvos.** Matched the recommendation. No note.
  *Rule (agent inference):* the series' signature images (missile swarms) belong in the game; motion in the opening view is wanted.
- **[#158](https://github.com/baldie/Robotech/issues/158) Speed motes: A, Fine dust (shipped).** Matched the recommendation. No note.
  *Rule (agent inference):* speed cues stay light and fine, not chunky.
- **[#84](https://github.com/baldie/Robotech/issues/84) Rolling: A, World rolls, 10° lean.** Matched the recommendation. No note.
  *Rule (agent inference):* the world turns; the fighter only leans a little.
- **[#65](https://github.com/baldie/Robotech/issues/65) Opening: A, Ship the intro as the default opening.** Matched the recommendation. No note.
  *Rule (agent inference):* a few seconds of awe before control are worth it; do not add a skip before it has been judged in play.

- *Guess, not yet seen by David* ([#219](https://github.com/baldie/Robotech/issues/219), Battloid mode). Taller, slower, heavier than Guardian: 15 m/s walk (Guardian 26), 7 m/s back, 95°/s turn (Guardian 80: agile on its feet), 0.6 s to reach speed, about 1.6 footfalls a second on a 6.5 m stride, each a harder jolt than Guardian's (shake 0.55, sound 0.5). Boost skates it at 40 m/s. It steps up 1.6 m kerbs. In `defaultBattloidTuning`, `src/core/guardian/mode.ts`.

- *Guess, not yet seen by David* ([#322](https://github.com/baldie/Robotech/issues/322)). Cars left on the raised road decks. On the elevated highway there is about one every 100 m (the streets have one about every 78 m), in either lane, some skewed up to about 20°, never two side by side, so a Guardian can always get past. Each road bridge of the levels gets one car, pulled over against a rail. They are collision boxes, like the street cars: a Guardian walks into any of them, and a Battloid steps up onto a car lower than its 1.6 m step. `deckCars` in `src/core/city/dressing.ts`.

- **[#331](https://github.com/baldie/Robotech/issues/331) Macross City is evacuated: nothing moves.** David's playtest (2026-12-09), not a card: "Nothing moves. Macross City was evacuated in a rush, so remove the moving traffic #318 added. Every car is parked or abandoned where it stopped." Settled: no moving traffic, ever. The cars #318 had driving are left stopped in their lanes on the boulevard and every third street, a little askew, about one per 320 m of lane each way (`stoppedCars`, `src/core/city/dressing.ts`). He also asked for far fewer boxes: a few heaps at the shopfronts and the occasional box indoors. *Guess, not yet seen by David:* `BOX_DENSITY` 0.12, the one knob for both (12% of the evacuation's heaps kept, three things at most each; 12% of the indoor spots that would take a box).
  *Rule (agent inference):* the city is a still, emptied place the war arrives in; motion in it is the war's (the intruder, the battle through the glass), never civilian life. Set dressing stays sparse enough to read as dressing.

## uncategorised

Decided cards with no `taste:<category>` label. Not taste precedent in the
constitution's sense, kept here so the record is complete.

- **[#96](https://github.com/baldie/Robotech/issues/96) SDF-1 size: B, Scale it 5x as a canon departure.** Recommendation was A (keep 1,210 m). No note.
  *Rule (agent inference):* felt scale can outrank a canon number, as a deliberate and recorded departure.
- **[#4](https://github.com/baldie/Robotech/issues/4) Constitution amendment: B, Add it without the last sentence.** Recommendation was A. His first reply, before the letter: "Shorter version".
  *Rule (agent inference):* shorter wording wins in the constitution.
- **[#3](https://github.com/baldie/Robotech/issues/3) Battle Stations music: D, It is licensed (source in note).** Note: "Robotech original music © Harmony Gold Music, Inc. / Harmony Gold USA, Inc."
  *Rule (agent inference):* none; a fact about the asset's source, not a taste call.

[#45](https://github.com/baldie/Robotech/issues/45) (a throwaway test of the
verdict lock, decided A) is left out: it records no verdict on the game.
