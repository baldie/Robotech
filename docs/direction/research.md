# Lark's research

Add to this each run; do not redo it. Link sources.

## Canon moments
- **Itano Circus:** one object through a torrent of missiles, each on its own curling path. https://en.wikipedia.org/wiki/Ichir%C5%8D_Itano , https://tvtropes.org/pmwiki/pmwiki.php/Main/MacrossMissileMassacre (#262)
- **Pinpoint Barrier System:** Dr. Emil Lang; a few small movable discs on the SDF-1 hull, steered by three bridge operators. Colour undocumented. https://robotech.fandom.com/wiki/SDF-1 , https://robotech.com/roboverse/term/omni-directional-barrier-system (#265)
- **Miss Macross:** pageant in Macross City inside the SDF-1 (2009), eps 9 and 11. Lettering only, no Minmei likeness or lyrics. https://en.wikipedia.org/wiki/List_of_Robotech_episodes (#271)
- **Vermilion** is Rick Hunter's group in Skull Squadron; "Vermilion Four" for the player is invented. https://robotech.fandom.com/wiki/Skull_Squadron (#264)
- **Macross Island civilians** sheltered in fallout shelters (ep 5). An alarm in the ship's city is unverified. (#269)
- **Quadrono** pilots are aces; Female Power Armor flies on backpack thrusters and verniers (`Canon.md`). (#267, #268)

## Game-feel techniques
- **Hit-stop and screenshake:** Vlambeer, "The Art of Screenshake", ~20 ms freeze. https://www.youtube.com/watch?v=AJdEqssNZ-U (#263)
- **Juice:** "Juice it or lose it", GDC Europe 2012. https://www.youtube.com/watch?v=Fy0aCDmgnxg ; Swink, *Game Feel*. Amplify feedback for the input the player most wants to feel (#270)
- **Cel vocabulary:** impact frames, speed lines, star glints, stepped on-twos motion (#263, #268, #270)
- **Wordless guidance:** motion and sound over text (#226, #266)

## Game references
- Ace Combat: war passes close before the mission; target box draws in with a tone; radio over action (#262, #264, #266)
- Star Fox 64: radio chatter builds a crew (#264)
- Armored Core VI: lock brackets snap (#266)
- Racing games, Ace Combat: slipstream, "on his six" (#267)
- Half-Life 2 City 17 PA: world told by sound (#269)

## Precedents to respect (`Taste.md`)
#58 no glints on every star; #158 speed cues light and fine; #187 no words over the scene; #205 missile swarms wanted; #233 stepped shells when steps carry information.

## Open questions
- Canon check: does the SDF-1's city sound an alarm when attacked (#269)?
- Miss Macross: recheck the episode guide at robotech.com before building (#271).

## The EH98 Low Poly Everything Bundle (2026-12-12)
- **On disk** (`assets/private/eh98/`): City Mega Kit, Japanese Street, River City, the Godot VFX kit, and two generator add-ons. Full inventory: `docs/superpowers/specs/2026-12-12-city-upgrade-audit.md` section B.
- **What a part is made of matters for play.** Read from the GLB JSON (`python -I`, nothing copied out): River City car wheels and doors are separate pivoted nodes (#1054). `utility_pole_transformer` has its own lamp and yellow drum (#1055). `vending_machine` has a lit `JS_SignLight` front (#1057). `tv_unit` has a `TVScreen` material (#1059). `lantern_paper`, `bicycle` and `ac_unit` are single meshes, so they move as whole instances (#1056, #1058, #1060). Both `playground` models are single meshes, so there are no swings to animate.
- **Not downloaded yet, from the itch page** (https://eh98.itch.io, read 2026-12-12; it returned 522 once, so retry): Destructible Props (27 pre-fractured props), Utilities & Grime (109 pipes, ducts, cables, trash, decals), Supermarket (walk-in store, 30 products; #1061), Work Vehicles (14 machines with moving parts), Hard-Surface Kitbash (164 sci-fi parts, for the hold walls), Highway Service Station, Tactical City (enterable buildings), Motorcycles, Amusement Park, Armor (army base), Zombies and Military Checkpoint (the checkpoint kit only; an evacuation checkpoint), Cable & Pipe Studio (Blender add-on). Off-theme: dinosaurs, pirates, Viking, Wild West, medieval, dungeon, horror, farm, underwater, Chinese town, cyberpunk (neon is off the day-lit hold), flying cars (off canon).
- **Licence:** raw files never enter git, so every kit bake is machine-only (a local builder on David's PC). The game code can be built anywhere.
- **The FX budget is spent** (`fxBudget.ts`), so effect ideas borrow pools (sparks, missile trails) and never add one (#1055, #1062).

## Canon moments (2026-12-12)
- **The Miss Macross pageant was broadcast.** The Zentraedi send a reconnaissance craft to tap the broadcast (ep. 9). The three who watched it volunteer to be micronized in ep. 12, "The Big Escape". https://robotech.com/roboverse/episode/miss-macross , https://robotech.com/roboverse/episode/the-big-escape (#1059, #1062)
- No source found for fireworks at the pageant, or for power poles in the hold. Both are marked invented (#1062, #1055; audit E7).

## Game-feel techniques (2026-12-12)
- **The second beat:** a small, delayed consequence after a big hit (a runaway wheel, falling AC units, a lamp ripple) keeps destruction readable after the flash. Nijman's "permanence": https://www.youtube.com/watch?v=AJdEqssNZ-U (#1054, #1055, #1060)
- **Chain reactions:** dominoes and lamp ripples. One input, then a sequence the player watches finish (*Juice it or lose it*, https://www.youtube.com/watch?v=Fy0aCDmgnxg). (#1055, #1058)
- **Environmental storytelling** (Half-Life 2, BioShock, Gone Home): an object left running tells who was here (#1059).
- **A hanging lamp swinging after a hit** says "you are inside a vessel" (#1056).

## Canon moments (2026-12-19)
- **CVS-101 Prometheus catapults:** semi-submersible attack carrier docked as the SDF-1's port/left arm; launches VF-1 Valkyries via steam/magnetic deck catapults in both atmospheric and space sorties (Robotech / *Macross* Ep. 1–2; https://robotech.fandom.com/wiki/CVS-101_Prometheus , https://www.macross2.net/m3/sdfmacross/prometheus.htm ) (#2140, #2142).
- **SDF-1 defensive armament:** post-Earth refit carries 48 ten-tube Mk. 88 defense missile launchers and 16 triple-barreled laser/particle point-defense turrets across the hull (`Canon.md`; https://robotech.com/roboverse/mecha/sdf-1 ) (#2144).
- **VF-1 wingtip condensation & variable geometry:** VF-1 wings sweep 20° (low speed) to 46°–72° (high speed), and 1980s cel animation depicts condensation ribbons/vapor trails during high-G atmospheric maneuvers (#2143).

## Game references (2026-12-19)
- **Carrier catapult launch feel** (*Ace Combat*, *Armored Core VI*, *Zone of the Enders*): weight-to-power contrast between standing locked on the deck and exploding down the rail — steam/rail bursts, directional runway strobes, and distant battle audio grounding the first 10 seconds without delaying control (#2140, #2141, #2142).

## Sound design & acoustics (2026-12-20)
- **Tunnel acoustics & Doppler flybys** (*Ace Combat 7* Space Elevator / tunnel runs, *Forza* / *Need for Speed*): dense early reflections (~35 ms slapback) plus trapped low-mid resonance turn an existing concrete underpass into an unmistakable acoustic event, mirroring `#719` (muffled indoors) (#2225). Real-time radial-velocity Doppler pitch shift on close enemy flybys sells speed without adding voices or HUD clutter (#2227).
- **GU-11 55 mm gun pod acoustic signature:** the VF-1's 55 mm Howard GU-11 three-barrel gatling (`Canon.md`, https://macross.anime.net/wiki/VF-1_Valkyrie ) fires artillery-scale rounds; spent 55 mm brass casings clattering on concrete a split second after a burst delivers Nijman's "second beat" permanence and sells mecha scale (#2226).

## The city (2026-12-21)
- **Guardian hover:** Guardian (GERWALK in Macross) hovers and takes off vertically on its leg thrusters, with the backpack verniers helping. Thruster counts differ by variant and source. https://robotech.com/roboverse/term/guardian-mode , https://en.wikipedia.org/wiki/VF-1_Valkyrie , Palladium forum estimate of the show's lift-off thrust: https://www.palladiumbooks.com/forums/viewtopic.php?p=3023489 (#2405)
- **Scale through a secondary reaction:** Jurassic Park's water cup sold the T-Rex's footsteps by showing a small thing react, not the source. Its sound is mostly low sub-bass booms (Rydstrom). https://filmstories.co.uk/features/jurassic-park-the-simple-genius-behind-its-lowest-tech-most-effective-effects-shot/ (#2404)
- **What the city already reacts with** (read in code, so no duplicates): glass causes `slam scrape burner stomp landing round missile dumbfire` (`core/city/glass.ts`, burner 8 to 10 m); lantern `kick`; AC units shaken loose by a heavy foot or a burst; car alarm on stomp; signals and lamps as leaning breakables (`core/city/breakables.ts`); blackout per block (`core/city/blackout.ts`). There are still no overhead wires or tram catenary in the city.
- **Invented, marked as such:** the pressure wake breaking glass (#2403), signals still cycling after the evacuation (#2406). The second is consistent with the stopped cars of #331.

## Canon moments (2026-12-22)
- **Source limits this run:** robotech.com and Wikipedia did not resolve from the cloud session, so these rest on search extracts, not on pages read in full. Recheck before building on a detail.
- **Zentraedi and Minmei dolls:** the spies are fascinated by a shop full of dolls and steal one (https://www.goodreads.com/author_blog_posts/6996222-robotech-rewatch-16-don-t-make-dinner-plans); in ep. 23, "Reckless", soldiers find a broken doll in the city's rubble and try to desert (https://www.goodreads.com/author_blog_posts/7193612-robotech-rewatch-21-breaking-into-the-asylum). Fan recaps, no official synopsis found that mentions them. (#2582)
- **Miriya and Max:** she follows him into the SDF-1 (ep. 18, https://robotech.com/roboverse/episode/farewell-big-brother), loses to him at the video arcade (ep. 24, https://robotech.com/roboverse/episode/showdown), then marries him. She survives the war, so a boss Miriya who explodes is off canon. How the ep. 18 duel ends is not confirmed. (#2585, #2586)
- **The Battloid's head** is the laser turret, and a VF-1 family page puts its video surveillance system there (https://www.oocities.org/area51/crater/1397/VF1.html). (#2584)
- **No source found** for air rushing out of a hull breach into the city. Invented. (#2583)

## What the code already has (2026-12-22)
- Searching pods squat at windows and prod cars (`core/foes/mien.ts`), tilt their heads (`curiosity.ts`) and look round (`lookAround.ts`). The player's Battloid has no head motion; its head is separate pieces, `Object_335` to `337`, `340`, `341` and `344` (from `Bone.Head` in the source rig).
- Raid holes blast, stay open while the wave flies in, then shutter (`core/waves/raid.ts`). The three-wave run ends on a Torrak; red Miriya first comes at endless wave 15, then every third wave (`core/waves/waves.ts`).
- Shops signed GAMES and TOYS get only a counter and end caps (`core/city/shopFit.ts`).

## Game-feel techniques (2026-12-22)
- **Points of interest for enemies** make their attention readable: https://blendogames.com/news/post/2025-07-07-skindeepenemybrains/ (#2582)

## Wild cards (2026-12-23)
- **Source limits this run:** robotech.com still does not resolve from the cloud, so its lines below come from search extracts. Recheck before building on a detail.
- **The SDF-1's gravity pods:** in ep. 2, "Countdown", the anti-gravity system is switched on, the ship staggers in mid-air, and "the gravity pods are breaking away from the ship instead of lifting it". https://robotech.com/roboverse/episode/countdown . A secondary wiki says they tore through the upper deck. No source found for gravity failing inside the city. (#2740)
- **Khyron, "Backstabber"** (ep. 7, "Bye-Bye Mars"): victory at all costs, "even at the unnecessary risk of his own men". https://robotech.com/roboverse/episode/bye-bye-mars . No episode found where ordinary pods hit each other. (#2742)
- **No source found** for a fire system in the SDF-1's hold. Invented. Real aircraft hangars use overhead deluge sprinklers: https://serdp-estcp.mil/projects/details/cb97638e-8d4e-4892-adce-343575ca862c (#2743)
- **The audio black hole:** Ben Burtt cut in under a second of silence before the seismic charges in *Attack of the Clones*; the explosion seems bigger for it. https://slashfilm.com/1579295/star-wars-attack-of-the-clones-jango-fett-seismic-charge-sound (#2741)
- **Infighting:** players enjoy making enemies hit each other, and feel cheated when it does no damage. https://doomwiki.org/wiki/Monster_infighting (#2742)

## What the code already has (2026-12-23)
- A foe's rounds stop on other foes' bodies but do no harm (`amid` in `core/run.ts`); pods spread out to clear each other's line (`core/guide/spacing.ts`).
- `film.kill()` plays past the MIA hush on its own fader, so a silence before a boom needs no new sound path (`ui/engineAudio.ts`).
- Ship hits come 60 to 120 s after arriving, then every 2 to 4 minutes, never in the first 30 s (`core/city/shipHits.ts`).
- **Dropped before filing:** a camera riding the last missile of a wave. Salvos only leave the Fighter, so the player would be flying blind between towers.

## The first 60 seconds (2026-12-24)
- **Source limits this run:** en.wikipedia.org, macross.anime.net and the Heatblur manual do not resolve from the cloud, so these lines come from search extracts. Recheck before building on a detail.
- **The VF-1's wings:** variable sweep, with the F-14 as a main inspiration; in space they "remain extended but fixed", for the tip thrusters and what they carry. https://en.wikipedia.org/wiki/VF-1_Valkyrie . Angles disagree: 20 to 42 degrees (https://valkyrie.sourceforge.net/HTML/vehicledata.htm) or 20 to 72 (a search extract with no page named). (#2978)
- **No source found** for the leg nozzles steering the fighter in flight. Treat as invented. (#2979)
- **The F-14 kneels** its nose strut for a catapult launch: https://f14.manuals.heatblur.se/systems/flight_controls_gear/gear_ground_handling.html . No source found for a Veritech doing it. (#2980)

## What the code already has (2026-12-24)
- **The Veritech's rig moves more than the game uses.** Its wings hang on `Bone.Wing.L.Broid_101` and `Bone.Wing.R.Broid_117`, missiles included, and its four nozzles on `Transform:Exhaust.*`. Turning them after the clip, in `render/transform.ts` `pose`, works on the shipped model (mocked, not committed).
- **The cost to watch:** the craft is drawn merged only while a bucket holds still (`render/craftSnapshot.ts`). A part that moves often must be kept out of the merge, like the head (`keepHeadLive`).
- The launch is a 4 s deck camera move, then about 5.5 s of stroke (`core/intro/launch.ts`). The shudder, the strobes and the deck hardware are the only things that react to it.
- **Pictures for cards:** a throwaway URL word in a local build plus `npm run shot -- <scenario> --query` gives a true before and after. Run at most two or three shots at once.

## Sound (2026-12-25)
- **Source limits this run:** pcgamer.com and theconversation.com do not resolve from the cloud, so every line below is from search extracts. Recheck before building on a detail.
- **Near misses:** in PUBG a round passing very close cracks and whizzes, one further off only whizzes. https://pcgamer.com/how-gunshot-sounds-work-in-playerunknowns-battlegrounds (#3130)
- **A room heard in a gunshot:** Gears of War 4 worked out reverb from the level, so a shotgun rings differently in a cathedral than in an entryway. https://www.engadget.com/2016-10-25-gears-of-war-4-microsoft-research-triton.html (#3129)
- **Hit sounds** tell hits from misses without a visual marker. https://exputer.com/features/what-makes-combat-hits-feel-heavy-action-games/ (#3128)
- **Crickets** stop when people approach, because they feel the footsteps (a Smithsonian entomologist). https://theconversation.com/why-dont-female-crickets-chirp-224822 (#3131)
- **No source found** for how the SDF-1's hold sounds, or for insects in an Invid-held town. Both invented.

## What the code already has (2026-12-25)
- The player's rounds sound on walls, streets and trees (`showHits` in `main.ts`), but not on a foe; `step.gun.shots` says `lands: 'target'`.
- Enemy rounds carry start, end and flight time (`RoamShot`, `core/guide/roam.ts`). Nothing sounds as one passes the player.
- The hold: ceiling 440 m, side walls 700 m and end walls 1,200 m from the middle (`CITY`, `core/city/layout.ts`). Only the boulevard tunnel and Minmei's song have an echo.
- The Earth town has no background sound but the storm's wind, heard from 380 m out (`STORM.wind`, `core/earth/storm.ts`). The battle bed is switched off there.

## The Earth town (2026-12-26)
- **Source limits this run:** robotech.com, robotech-reference-guide.org, fandom.com and palladiumbooks.com do not resolve from the cloud, so every line below is from search extracts. Recheck before building on a detail.
- **Invid bleed.** The Trooper's pilot sits in a bath of nutrient fluid like its own blood, and a direct hit usually makes both gush out: https://robotech.com/roboverse/mecha/invid-trooper (official, but that page is the Trooper's, not the Scout's). Green is from fans: a "green nurturance pool" (https://www.palladiumbooks.com/forums/viewtopic.php?p=2950426) and Mospeada's aliens' green blood (https://tvtropes.org/pmwiki/pmwiki.php/Main/AlienBlood). (#3236)
- **The Scout's eye colour** is still `not verified`; the red glow is #2734's design. (#3237)
- **No source found** for a Cyclone wheelie or for wildlife on Invid-held Earth. Both invented. (#3235, #3239)
- **Startled birds as a tell:** *Warzone* players use them to find campers. https://mein-mmo.de/en/new-trick-in-cod-warzone-uses-birds-to-catch-campers,508237 (#3239)
- **Dust gives a vehicle away** at long range, argued over by *Combat Mission* players. https://community.battlefront.com/topic/47149-dust-seen-beyond-visibility-limit/ (#3238)
- **David on wildlife,** relayed by Scout: no animals in the SDF-1 city, save the pigeons for Earth. (#3239)

## What the code already has (2026-12-26)
- The Cyclone's body pitches at most 0.03 rad under throttle or brake (`CYCLONE_HANDLING.lean`, `core/drive/cyclone.ts`), worked out by `leanStep`; `cycloneView.ts` turns bike and rider as one, so a bigger lift needs only its pivot moved to a wheel (mocked, not committed).
- A Scout badly hurt sags and flinches (`scoutMoves.ts`); a fallen one lies about 6 s and is gone by 8 (`FALL`). It leaves no mark.
- Its eye already sweeps, by mood (`CARRIAGE`), and lights only itself.
- Dim rooms are `dayTone` in `daylightView.ts`; a spot added there shows indoors only.
- Smoke puffs (`render/smoke.ts`) take their colours from one shared look, so tan dust needs its own.
- **Pictures for cards:** `npm run shot -- <scenario> --query "...&mock=x"` on a local throwaway build, pairs stacked with PIL, then `uploadShot` from `tools/shot/upload.ts` (works from the cloud by git).

## Fighting the Invid (2026-12-27)
- **Source limits this run:** every line below is from search extracts or `Canon.md`; no page was opened. Recheck before building on a detail.
- **The Enforcer's second weak spot** is "between its engines, at the back" (official, in `Canon.md`). Nothing found gives the Scout one. (#3373)
- **The Scout's eye:** a hit there disables it (fan, in `Canon.md`). The game does not use this. Kept for a later run.
- **No source found** for a Cyclone changing while it moves, either way, or for a claw getting stuck. The skid and the stuck claw are invented. (#3372, #3374)
- **Baiting a miss:** Diablos in *Monster Hunter* sticks its horns in rock and leaves an opening. https://www.gamerguides.com/monster-hunter-4/guide/the-monsterdex/flying-wyverns/diablos (#3374)
- **An attack's recovery is the player's opening:** https://www.gamedeveloper.com/game-platforms/anatomy-of-an-enemy-attack-in-dark-souls-3 (#3374)
- **Shooting the jetpack:** *Helldivers 2* guides call the Assault Raider's jump pack its weak point: it malfunctions and explodes. (#3373)
- **A slide that keeps your speed** went into *Titanfall 2* late and "people loved it" (Todd Alderman); the page the quote is from was not confirmed. (#3372)

## What the code already has (2026-12-27)
- Transform waits until the Cyclone has braked to 8 m/s (`ARMOUR.standUnder`, `core/drive/armour.ts`), then takes 0.75 s; the wheels go on braking through the change (`changingIntent`), and the gun works only once it stands (`standsArmoured`).
- A Scout's claw rests 0.5 s after a swipe, hit or miss (`SCOUT.claw.restMs`), and no swipe meets a wall.
- A flying Scout's ball is drawn only (`render/city/thrustView.ts`); weapons meet its body and legs (`scoutShapes`). One killed in the air falls by `dropOn` (`core/earth/scoutFly.ts`).
- The bike's sideways slide dies at `grip` 12, against 4 to 6 for the cars checked (`core/drive`).
- **Uploading a card's picture:** a script importing `uploadShot` must be `.mts`; as `.ts` outside the repo it fails on top-level await. Upload before filing.

## Moves on Earth (2026-12-28)
- **Source limits this run:** robotech.com, gamesradar.com and rideapart.com do not resolve from the cloud, so every line below is from search extracts or `Canon.md`. Recheck before building on a detail.
- **The Invid and the Flower of Life:** that they "protect, tend to, and harvest the plants" is the fan essay's (`Canon.md`). The official page has them growing it on Earth. Holding fire for it is invented. (#3586)
- **No source found** for a Cyclone landing on an Invid, or sliding sideways. Both invented. (#3585, #3587)
- **Crushing what you land on:** a well-timed Titan drop kills whoever is under it. https://gamesradar.com/8-reasons-using-titanfalls-titans-just-brilliant (#3585)
- **The Akira slide:** a compilation counts 75 homages from 1988 to 2021. https://www.rideapart.com/news/617842/akira-slide-homages-three-decades/ (#3587)
- **The Invid Commander** (Corg's and Sera's mecha; its figures are in `Canon.md`). A Tower helper opened the official page and adds that its right-arm cannon fires beams or plasma discs and its arms carry shields (Roundtable 723010e9). https://robotech.com/roboverse/mecha/invid-commander
- **No source found** for a Shock Trooper burrowing. Soldiers directing the others is David's choice; the official page gives command in the field to the Enforcer.

## What the code already has (2026-12-28)
- Coming down hard in armour bends its knees for 500 ms (`ARMOUR.jump`, `core/drive/armour.ts`); a Scout under it is only a body to be pushed off (`scoutBodiesNear`).
- A dead Scout is one big fireball: several dying together fill the view from 15 m.
- The Cyclone turns at `turn` 2.8, losing 0.7 of it at top speed: by those numbers about a 40 m radius at 34 m/s.
- Its engine is felt 260 m off, so hiding a rider from the Invid's eyes (a dust screen, say) gains nothing while it runs. Dropped before filing for that.
- Nothing an Invid shoots by knows of the Flowers of Life; only a Scout's rounds do.
- **Pictures for cards:** a frame takes about a second with three shots at once in the cloud. `frameMs: 66` in a throwaway scenario covers the same time in a quarter of the frames.

## Engine and blade (2026-12-29)
- **Source limits this run:** robotech.com does not resolve from the cloud, so every line below is from search extracts or `Canon.md`. Recheck before building on a detail.
- **A Cyclone with forearm blades:** the VR-041 Saber Cyclone has ceramic ones on its forearm guards, made to pierce Invid armour and hive walls, and deadly up close (official). https://robotech.com/roboverse/mecha/veritech-cyclone-vr-041 . A fan role-playing page has a sister type use its blades in armour, and to ram with as a motorcycle: https://www.oocities.org/tokyo/spa/6749/vr064.html (#3817)
- **No source found** for a riderless Cyclone as bait, or for rolling past Invid with the engine cut. Both invented; that they sense a Cyclone switched on is the show's (`Canon.md`). (#3816, #3818)
- **Push forward combat,** the *Doom* team's name for keeping the player moving at the enemy: https://gdconf.com/news/speaker-qa-kurt-loudy-jake-campbell-break-combat-philosophy-doom (#3817)

## What the code already has (2026-12-29)
- The Cyclone's engine counts as running while anybody is on it, standing still too (`engineOn`, `core/drive/drive.ts`); let go, it slows at only 4 m/s², so from flat out it rolls about 380 m.
- Get off is refused at speed (`slowEnoughToLeave`). A bike left with a velocity already rolls on (`slideCars`, `core/drive/impact.ts`), and the Invid feel only a ridden one (`pulsesOf`, `core/run.ts`).
- The blue armour's right forearm has a steel blade that never moves (`render/city/armouredRiderMoves.ts`).
- Pressing Transform in the air already folds the armour back into the bike, so that is no idea.
- **Pictures for cards:** `frameMs: 66` with a quarter of the frames, four shots at once, took 80 s.

## Tools and the loop on Earth (2026-12-30)
- **Source limits this run:** every line below is from search extracts or `Canon.md`; no page was opened. Recheck before building on a detail.
- **Lunk's explosives:** in "Birthday Blues" (ep. 80) his homemade ones, boosted with fireworks, drive off Shock Troopers. https://robotech.com/roboverse/episode/birthday-blues (#4017)
- **Bringing the ground down:** in "The Midnight Sun" (ep. 77) the team collapses the ground under Sera and her escort (fan page). https://robotech.fandom.com/wiki/The_Midnight_Sun (#4019; also fits the held-back water tower)
- **No source found** for a mine dropped from a Cyclone, fuel left in a pump, or a rider finding their own wreck. All invented. (#4017, #4018, #4019)
- **The bloodstain:** *Dark Souls* leaves what you lost where you died, and a second death before you reach it loses it for good. https://darksouls.fandom.com/wiki/Bloodstain (#4018)
- **Dropped behind you:** *Mario Kart*'s banana. https://www.mariowiki.com/Banana_Peel (#4017)

## What the code already has (2026-12-30)
- A mine arms in 1 s and feels an Invid within 4 m (`MINE`, `core/earth/mines.ts`). At the Scout's 64 km/h that catches one about 10 to 15 m behind a mine dropped on the move, by those numbers. `mineNow` refuses while riding.
- Try again keeps the same town, all of it standing again (`reset`, `main.ts`), unless Earth was reached by Continue, which reloads the page. Scrap goes with the run.
- Town 5 has two gas stations, both out by the edge. Their pumps are props to salvage (`core/earth/scrapLeft.ts`); nothing makes them burn.
- **Pictures for cards:** a far model may not have loaded in a short shot. Leave about 35 frames before the moment.

## Saddle, sunset and claw (2026-12-31)
- **Source limits this run:** every line below is from search extracts or `Canon.md`; no page was opened. Recheck before building on a detail.
- **"Land in the Saddle":** the Western hero's leap from a roof or balcony onto a waiting horse. The page lists *Red Dead Redemption* (from a second storey, if aimed right) and a speeder bike in *Star Wars: Battlefront*. https://tvtropes.org/pmwiki/pmwiki.php/Main/LandInTheSaddle (#4263)
- **No source found** for anyone dropping onto a Cyclone, for a mine stuck on an Invid, or for a good write-up of a game whose daylight fades as the player gets further. (#4263, #4264, #4265)

## What the code already has (2026-12-31)
- Get on needs feet on the ground (`pilot.grounded`, `core/run.ts`) and a car within 1.6 m (`DRIVE.reach`).
- Earth is won after wave 8 (#4358, `EARTH_WAVES`, `core/earth/waveCounts.ts`); a Soldier comes in wave 3, Shock Troopers in 4, an Enforcer in 6, the pink Royal Command Battloid in 7 and the green one in 8. Endless is from wave 9.
- The town's sun never moves: `TOWN_LIGHT` (`render/city/townLight.ts`) and `render/sky/daySky.ts`. Its direction is given to about 20 materials once, as they are made.
- Held by a Shock Trooper, every press but the Use is thrown away (`gripped`, `core/earth/trooperGrab.ts`); breaking free gives 1.5 s in which nothing hurts the pilot. Setting `goesAt` on a mine makes it go off at that moment.
- **Pictures for cards:** `?shotpilot=` coordinates in older Earth scenarios are from before the bigger town (#3815), so the parked Cyclone is not where they say. Walking from the run's own start works.

## Garden, fall and blade (2027-01-01)
- **Source limits this run:** every line below is from search extracts or `Canon.md`; no page was opened. Recheck before building on a detail.
- **No source found** for a Flower of Life growing where an Invid falls, an Invid crushing its own side, or a blade turning a disc back. All invented. That the plant takes hold in many soils is the fan essay's (`Canon.md`). (#4460, #4461, #4462)
- **Falling giants:** *Helldivers 2* players tell stories of a dead one finishing off another, or throwing a player. https://www.destructoid.com/lucky-helldivers-2-player-kills-a-bile-titan-with-ragdoll-physics/ , https://fandomwire.com/most-painful-helldivers-2-death-diver-gets-ragdolled-by-bile-titan-corpse-then-literally-sliced-in-half-by-an-eagle-1/ (#4461)
- **Sending a shot back:** *Assassin's Creed Valhalla*'s makers on their Missile Reversal, and how catching it too early or too late looked wrong. https://www.ubisoft.com/en-us/game/assassins-creed/valhalla/news-updates/1mkgJurofHwNWE5a0VbsY4/assassins-creed-valhalla-dev-blog-missile-reversal (#4462)

## What the code already has (2027-01-01)
- Canisters and droplets fly to a rider from 4.2 m (`PICKUP.ride`, `core/earth/pickups.ts`).
- The town's Flowers of Life are fixed when it is laid (`Patch`, `core/earth/flowers.ts`); only when each was torn is the run's. The hive's have no pod (`podsIn`), and `biome.ts` leaves them out of the town's flower view.
- A killed Enforcer's body lands 2.3 s later, 5 m ahead of its feet, told as `crash` (`core/earth/enforcerStep.ts`). It only shakes the ground.
- The arm blade swings while Fire is held, at an Invid within 3.2 m, once each 0.5 s (`ARM_BLADE`, `core/drive/armBlade.ts`). A Scout's discs do nothing to the armour; a Shock Trooper's do.
- The water tower stands only in the outer ring of ruins (`core/earth/ruinBlocks.ts`).
- **Pictures for cards:** `earth-flower-street` no longer shows the flower: in town 5 the street's patch is at x -185 and the scene stands at -131, looking the other way.
