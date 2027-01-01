# Credits

Robocross: City Adrift is an unofficial, noncommercial fan game. It is
independent of and not endorsed by the owners of Robotech or Macross. All
third-party rights remain with their respective owners. Rights holders:
contact@pocketsquire.com.

Third-party work used in this game, with the attribution its licence requires.
Most of the 3D models here are **CC Attribution (CC-BY)**: free to use, author
must be credited. Thirteen are not. The large Zentraedi warships, the three
other riders in Cyclone armour and the white and red Battloid are **CC-BY-NC-SA**: credited,
never used commercially, and changed copies shared under the same licence. Lunk's truck, the
proximity mine and the Alpha Fighter in its three forms are **CC-BY-SA**: credited, and changed
copies shared under the same licence. The Invid Shock Trooper's guns, the Invid
Enforcer, the Invid Soldier and the Alpha Fighter are **MIT**: their copyright line and licence text,
both below, travel with every copy. The Royal Command Battloid is used **with its
maker's permission**, given for this game only: anyone else should ask the maker.

This file ships with the game: the build emits it as `credits.txt` and
`index.html` links to it, so it is one click from the game. That is enforced -
`npm run credits:verify` runs after the build in `npm run ci` and fails if the
served copy is not byte-identical to this one, or if nothing in the UI links
it. The sentence used to say the same thing with nothing holding it, and it was
false for the whole branch.

**Agents: add an entry here in the same commit that adds the asset.** An
uncredited CC-BY asset is a licence breach, and the breach is silent.

## 3D models

CC-BY-4.0, CC-BY-SA-4.0 and CC-BY-NC-SA-4.0 require the credit be reproduced wherever the
work is shared. These are the attribution lines the authors supplied, verbatim.

### Jet fighter (hero)

`assets/source/vermillion` — CC-BY-4.0

> This work is based on "VF-1 Super Valkyrie Strike - Custom Heavy Arms" (https://sketchfab.com/3d-models/vf-1-super-valkyrie-strike-custom-heavy-arms-1c242a54990e4820a484ccfa9c0c9ff1) by cho3dman (https://sketchfab.com/cho3dman) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

### Jet fighter (fallback, unused in the slice)

`assets/source/veritech` — CC-BY-4.0

> This work is based on "Macross Veritech Fighter Second Form" (https://sketchfab.com/3d-models/macross-veritech-fighter-second-form-1adb9a226b404ee49f4aded7a7034dd9) by Crusty Bread (https://sketchfab.com/CrustyBread) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

### The white and red Battloid (#4281)

`assets/source/vf1j-battloid` — CC-BY-NC-SA (Attribution-NonCommercial-ShareAlike)

> This work is based on "SM Phoenix Hawk remix" (https://cults3d.com/en/3d-model/game/sm-phoenix-hawk-remix) by CANDYBARS, a remix of Southern Mountain's original (https://www.thingiverse.com/thing:4640054), both licensed under CC-BY-NC-SA

Two makers: Southern Mountain made the original, and CANDYBARS posed it anew. The
Cults page names the licence for both; the version was not noted. The files here
and in the game are a **modified version**: its second pose, turned from a
3D-printing file into a game model, sized and painted white and red by
`tools/assets/blender/vf1j.py`. That modified version is shared under the same
licence, CC-BY-NC-SA (ShareAlike), as the `license.txt` beside it says. The
NonCommercial term fits this project, which is permanently non-commercial
(`CONSTITUTION.md` §1). **If the game ever makes money, this model comes out, or
its makers clear it first.**

### The new jet fighter (#4282)

`assets/source/vf1j-veritech` — CC-BY-NC-SA (Attribution-NonCommercial-ShareAlike)

Parts of the white and red Battloid above (CANDYBARS, Southern Mountain) and of the
white and red fighter below (Crusty Bread), cut and put on the joints of today's
jet fighter (Vermillion), whose gear, missiles, cockpit and pilot it keeps, by
`tools/assets/blender/new_veritech.py` and `tools/assets/graft.ts`. As it holds parts
of a ShareAlike work, it is shared under that licence, and the note above about money
holds for it too. The `license.txt` and `license-parts.txt` beside the game's copies
carry all four credits, and `license-gun.txt` its gun's (below).

### The jet fighter's gun (#4386)

`assets/source/gu11` — CC BY (Attribution; the maker named no version)

> This work is based on "Macross/Robotech Howard GU-11 Gun Pod" (https://sketchfab.com/3d-models/macrossrobotech-howard-gu-11-gun-pod-8180c99d197342faa9da4a02ed56b763) by SianavaIV, licensed under CC BY

SianavaIV gave David the file directly and told him it is CC BY: the public page shows no
licence and no download. The model was modified by `tools/assets/blender/gu11.py`: sized and
placed for the jet fighter, its "U.N. Spacy" lettering turned the right way up on both sides,
its colour smoothed, lightened and made smaller.

### The white and red fighter (#4281)

`assets/source/vf1j-fighter` — CC-BY-4.0

> This work is based on "Macross Veritech Fighter Second Form" (https://sketchfab.com/3d-models/macross-veritech-fighter-second-form-1adb9a226b404ee49f4aded7a7034dd9) by Crusty Bread (https://sketchfab.com/CrustyBread) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

A **modified version** of the fallback jet fighter above: turned to face the other
way, sized and painted white and red by the same script.

### Star Defense Fortress 1 (SDF-1)

`assets/source/sdf1` — CC-BY-4.0

> This work is based on "SDF-1 Macross" (https://sketchfab.com/3d-models/sdf-1-macross-356197246a82412dba845143d95685c8) by Hakuru15 (https://sketchfab.com/Hakuru15) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

### Star Defense Fortress 1 (SDF-1), the CGTrader purchase (#280)

`public/assets/sealed/sdf1b/` — CGTrader Royalty Free licence

"Macross SDF-1 Low-poly" (https://www.cgtrader.com/3d-models/space/spaceship/macross-sdf-1),
bought by David on CGTrader (#230). Its Royalty Free licence
(https://www.cgtrader.com/pages/terms-and-conditions) requires no credit; it is
credited anyway. Terms 21A.2-21A.3 allow the model in a game only "contained
inside a proprietary format", with reasonable measures to stop a player
extracting it, and 21A.6 forbids redistributing it. So its sources stay out of
the repo (`assets/private.md`), and the game ships it only encrypted, in a
format of its own that it opens in memory (`src/core/sealed.ts`), never as a
glTF. Not drawn in the game yet (#282).

### Queadluun-Rau power armour

`assets/source/meltrandi` — CC-BY-4.0. Used in the author's own paint, not recoloured (#277).

> This work is based on "Meltrand Queadluun-Rau Power Armor" (https://sketchfab.com/3d-models/meltrand-queadluun-rau-power-armor-36d551e360524dfa948a681c338673cf) by buritai (https://sketchfab.com/elvio.fernandez) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

### Cyclone VR-052 and its rider (#3068)

`assets/source/cyclone`, `assets/source/cyclone-rider` — CC-BY-4.0

> This work is based on "Robotech Veritech Cyclone VR-052 Battler - Real Time 3D Model" (https://superhivemarket.com/products/robotech-veritech-cyclone-vr-052-battler--real-time-3d-model) by danyelon licensed under CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/)

The files here and in the game are a **modified version**, converted and slimmed
down: fewer triangles, one texture atlas, one skeleton each and no morphs,
scaled to the bike's true length, the rider's head left out, the visor
painted dark and the bike's teal fairing panels painted pale blue-green in the
game (#3408). Since #4276 the bike's own two exhaust pipes are not drawn: the two
it wears are a part of Rand's Cyclone armour below, by DREAMTOYS, under
CC-BY-NC-SA-4.0.

`assets/source/pilot-cvr3` — CC-BY-4.0, the same work by danyelon: the pilot on
foot on Earth (#2911) is a **modified version** of that rider, fitted to the
game's own skeleton so it can walk, the blue of its helmet painted red and of
its knees green (`tools/pilot/cvr3.ts`).

Since #3401 the game draws neither rider: the files stay in the repository, and
the joints and the change's animation of the first are still what the pilot
below rides with.

### The pilot on Earth (#3401)

`assets/source/earth-pilot`, `assets/source/earth-rider` — CC-BY, as David
reports the download's licence; the exact version and the maker's page have not
been checked.

> This work is based on "Scott Bernard" by EricBlend, from Cults (https://cults3d.com), licensed under CC-BY (version not checked)

The files here and in the game are a **modified version** of a figure made for
3D printing: one half mirrored, fewer triangles, new colours, taken apart at the
helmet and knees, given a skeleton and refitted to it. In the game it is a suit,
and nobody in particular. `earth-rider` moves by the skeleton and animation of
danyelon's rider, above.

### The other rider in Cyclone armour (#3248)

`assets/source/armoured-rider` — CC-BY-NC-SA-4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)

> This work is based on "Cyclone Mospeada Robotech cartoon" by DREAMTOYS, from Cults (https://cults3d.com), licensed under CC-BY-NC-SA-4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)

The maker's own page is not known. The files here and in the game are a
**modified version** of that 3D-printing file: turned from one solid figure into
a game model, taken apart along its plates, the sockets in its tyres filled,
slimmed down, painted, rigged and made to move. That modified version is shared
under the same licence, CC-BY-NC-SA-4.0 (ShareAlike), as the `license.txt` beside
it says. The NonCommercial term fits this project, which is permanently
non-commercial (`CONSTITUTION.md` §1). **If the game ever makes money, this model
comes out, or its maker clears it first.**

### Rook's Cyclone armour (#3249)

`assets/source/rook-cyclone` — CC-BY-NC-SA-4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)

> This work is based on "Rook" by DREAMTOYS, from Cults (https://cults3d.com), licensed under CC-BY-NC-SA-4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)

The name is the downloaded file's; the maker's own page is not known. The files
here and in the game are a **modified version** of that 3D-printing file: turned
from one solid figure into a game model, taken apart along its plates, its tyres
rounded, its right hand closed round a grip, slimmed down, painted, rigged and
made to move. That modified version is shared under the same licence,
CC-BY-NC-SA-4.0 (ShareAlike), as the `license.txt` beside it says. The
NonCommercial term fits this project, which is permanently non-commercial
(`CONSTITUTION.md` §1). **If the game ever makes money, this model comes out, or
its maker clears it first.** The gun she holds is the Gallant H-90 below, a file
of its own under its own licence.

### Rand's Cyclone armour (#3250)

`assets/source/rand-cyclone` — CC-BY-NC-SA-4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)

> This work is based on "Rand" by DREAMTOYS, from Cults (https://cults3d.com), licensed under CC-BY-NC-SA-4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)

The name is the downloaded file's; the maker's own page is not known. The files
here and in the game are a **modified version** of that 3D-printing file: turned
from one solid figure into a game model, taken apart along its plates, slimmed
down, painted blue (and repainted pale blue-green in the game since #3408),
rigged and made to move. Since #3428 it is what the player's Cyclone changes
into on Earth, its helmet painted dark blue and white (#3685), its parts taking
the place of danyelon's bike and EricBlend's rider (both above) one by one. Since
#4276 its two exhaust pipes, lined on the side the print has cut open, are on
danyelon's bike too, so the bike carries a part of this work under this licence.
That modified version is shared
under the same licence, CC-BY-NC-SA-4.0 (ShareAlike), as the `license.txt` beside
it says. The NonCommercial term fits this project, which is permanently
non-commercial (`CONSTITUTION.md` §1). **If the game ever makes money, this model
comes out, or its maker clears it first.**

### Invid Scout (#3119)

`assets/source/invid-scout` — CC-BY-4.0

> This work is based on "INVID - Robotech version" (https://www.thingiverse.com/thing:6605113) by jaimezegpi (https://www.thingiverse.com/jaimezegpi/designs) licensed under CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/)

The files here and in the game are a **modified version** of that 3D-printing
file: put together, its two guns removed, painted, slimmed down and made to
move.

### Invid Shock Trooper and Trooper (#4289, #3246)

`assets/source/invid-shock-trooper` — the body: CC Attribution (CC-BY), its version not known

> Cults design 583490 (https://cults3d.com/:583490) by IronBob. The maker's title for it is not confirmed; the download's folder is named "invid-trooper-wip".

The files here and in the game are a **modified version** of that 3D-printing
file: slimmed down, its feet cut short inside, painted, made to move, and
given the two shoulder guns below.

`assets/source/invid-shock-trooper` — the two shoulder guns: MIT (https://cults3d.com/en/licenses/#mit)

> "Invid Shocktrooper / Trooper, articulate (Robotech)" by BrunoJavierLorenzaLE3, from Cults (https://cults3d.com)

The guns here and in the game are a **modified version** of two of that
3D-printing file's 15 parts: resized, slimmed down, painted and put on the body
above.

> MIT License
>
> Copyright (c) BrunoJavierLorenzaLE3
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

### Invid Enforcer (#3247)

`assets/source/invid-enforcer` — MIT (https://cults3d.com/en/licenses/#mit)

> "Invid Enforcer, articulated (Robotech)" by BrunoJavierLorenzaLE3, from Cults (https://cults3d.com)

The files here and in the game are a **modified version** of that 3D-printing
file: turned from a printer's kit of 16 parts into a game model, put together,
its pegs and holes taken off, its guns, claws, feet and eye cut free, slimmed
down, painted and made to move.

> MIT License
>
> Copyright (c) BrunoJavierLorenzaLE3
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

### Royal Command Battloid (#3427)

`assets/source/royal-command-battloid` — used with the maker's permission

> "Royal Invid Commander (Sera)" (https://sketchfab.com/3d-models/royal-invid-commander-sera-9d4a5363e8e245b3a6e578bb667600ea) by ComunidadMacrossRT

The maker gave permission for this game. It is not an open licence: to use the
model anywhere else, ask the maker. The files here and in the game are a
**modified version**: rounded, cut at its joints, its feet, knees, elbows, palms,
pod covers and missiles made or cut free, its paint cleaned and lifted, also
**recoloured** in dark green and orange (#3429), recoloured again in black and
purple as the game draws it (#4359), and made to move.

### Invid Soldier (#3255)

`assets/source/invid-soldier` — MIT (https://cults3d.com/en/licenses/#mit)

> "INVID ENFORCER FINAL" by BrunoJavierLorenzaLE3, from Cults (https://cults3d.com)

The name is the downloaded file's; the machine is the Invid Soldier, not the
Enforcer above, and the maker's own page is not known. The files here and in the
game are a **modified version** of that 3D-printing file: turned from one solid
piece into a game model, taken apart at its joints, made the same on both sides,
slimmed down, painted and made to move.

> MIT License
>
> Copyright (c) BrunoJavierLorenzaLE3
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

### Alpha Fighter (#3251)

`assets/source/alpha-fighter` — MIT (https://cults3d.com/en/licenses/#mit)

> "LEGIOSS-AFC-01" (Z, H and I) by Nico_3D, from Cults (https://cults3d.com)

The names are the downloaded files'; the maker's own page is not known. The files
here and in the game are a **modified version** of those three 3D-printing files:
turned into one game model with three heads, slimmed down, painted red, blue and
green, and given landing legs and lights in its engines.

> MIT License
>
> Copyright (c) Nico_3D
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

### Alpha Fighter in its three forms (#4361)

`assets/source/alpha-veritech` — CC BY-SA (https://creativecommons.org/licenses/by-sa/4.0/)

> "Alpha Battloid" (`alpha_battloid.stl`) by VertexNebula, from Cults (https://cults3d.com), licensed under CC BY-SA

> "LEGIOSS-AFC-01" (Z, H and I) by Nico_3D, from Cults (https://cults3d.com), licensed under MIT; the copyright line and licence text are in "Alpha Fighter (#3251)" above

The Battloid is VertexNebula's, the fighter Nico_3D's, and the Guardian is made from both. The
title is the downloaded file's; neither maker's own page is known, and the Cults page named the
licence without its version. The files here and in the game (`public/assets/alpha-veritech/`) are a
**modified version**: the Battloid slimmed from 111,358 triangles, cut at its joints, its gun cut
free, sized, and painted red, blue and green; the fighter cut to match; both on one skeleton. That
modified version is shared under the same licence, **CC BY-SA** (ShareAlike). This covers the model,
not the game's code.

### Beta Fighter (#3252)

`assets/source/beta-fighter` — CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/)

> This work is based on "GUERRERO BETAFINAL" by BrunoJavierLorenzaLE3, from Cults (https://cults3d.com), licensed under CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/)

The name is the downloaded file's; the maker's own page is not known. The files here
and in the game are a **modified version** of that 3D-printing file: turned into a game
model, stood level on its wheels, made the same on both sides, slimmed down, painted
blue, red and green, and given lights in its engines.

### Gallant H-90, the pilot's hand blaster on Earth (#3245)

`assets/source/gallant` — CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/)

> This work is based on "MARS GALLANT H90 2" by BrunoJavierLorenzaLE3, from Cults (https://cults3d.com), licensed under CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/)

The files here and in the game are a **modified version** of that 3D-printing
file: turned into a game model, slimmed down, painted, the name engraved on its
side filled in, and its left side's slashes redone to match the right.

### Protoculture canister on Earth (#3244)

`assets/source/canister` — CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/)

> This work is based on "Protoculture battery" by BrunoJavierLorenzaLE3, from Cults (https://cults3d.com), licensed under CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/)

The files here and in the game (`public/assets/canister/`) are a **modified
version** of that 3D-printing file: turned from a print file of a four-canister
pack into a game model, one canister cut out of the pack, its hidden sides
rebuilt and closed all the way round, slimmed down, and painted.

### Proximity mine on Earth (#4482)

`assets/source/mine` — CC-BY-SA-4.0 (https://creativecommons.org/licenses/by-sa/4.0/)

> This work is based on a bomb from *Genesis Climber MOSPEADA* (`mospeadaBomb.stl`) by Oim (https://cults3d.com/en/users/Oim), from Cults (https://cults3d.com), licensed under CC-BY-SA-4.0 (https://creativecommons.org/licenses/by-sa/4.0/)

`raw/mospeadaBomb.stl` is the maker's own file; `mine.glb` and the game's
(`public/assets/mine/`) are a **modified version** of that 3D-printing file: the
countdown's digits taken off its display and the display made a pane of dark glass,
sized to 30 cm, slimmed from 11,212 triangles to about 1,400, joined into one mesh and
painted. That modified version is shared under the same licence, **CC-BY-SA-4.0**
(ShareAlike). This covers the mine's model, not the game's code.

### Lunk's truck, the shop on Earth (#3151)

`assets/source/lunk-truck` — CC-BY-SA-4.0 (https://creativecommons.org/licenses/by-sa/4.0/)

> This work is based on "ATT-30 Scout Utility" (https://www.thingiverse.com/thing:7367520) by RGriffin65 (https://www.thingiverse.com/RGriffin65) licensed under CC-BY-SA-4.0 (https://creativecommons.org/licenses/by-sa/4.0/)

The files here and in the game (`public/assets/lunk-truck/`) are a **modified
version** of the open-bed file, `ATT-30_Truck.stl`, a solid for a 3D printer:
scaled to 1.8 m wide, slimmed from 656,732 triangles to about 14,000, its
tailgate cut free and hinged, its exhausts lowered 8 cm, painted and weathered,
and crates, jerrycans and canisters of our own put in its bed. That modified
version is shared under the same licence, **CC-BY-SA-4.0** (ShareAlike). This
covers the truck model, not the game's code.

### Zentraedi flagship (battle backdrop, the large ships)

`assets/source/Nupetitet` — CC-BY-NC-SA-4.0 (http://creativecommons.org/licenses/by-nc-sa/4.0/)

> This work is based on "Nupetitet Vergnitz" (https://sketchfab.com/3d-models/nupetitet-vergnitz-454823480c074facbda86615cad3dc06) by cardo2014 (https://sketchfab.com/cardo2014) licensed under CC-BY-NC-SA-4.0 (http://creativecommons.org/licenses/by-nc-sa/4.0/)

The game ships a **modified version** of it, in `public/assets/nupetiet/`
(#212): rescaled to 4,024 m, recentred, its material made non-metallic, its
texture re-encoded as WebP, its geometry compressed, and in the low-power copy
(`lite`) decimated to about 12,000 triangles with a smaller texture. In the
game it is turned, merged into one mesh and can be recoloured. That modified
version is shared under the same licence, CC-BY-NC-SA-4.0 (ShareAlike). The
NonCommercial term fits this project, which is permanently non-commercial
(`CONSTITUTION.md` §1).

### Regult, Glaug, Miriya's power armour and the Male Power Armor (SD figures, #436, #2047)

`assets/source/sd_macross` — CC-BY-4.0. The battle pods and the Male Power
Armor are enemies in play; the red power armour is in the debug viewer only.

> This work is based on "SD Macross Collection" (https://sketchfab.com/3d-models/sd-macross-collection-683d29bd5a974b7cb5a757a1769f3b73) by tipatat (https://sketchfab.com/tipatat) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

The game ships a **modified version** of four of the collection's 21
figures, in `public/assets/kits/sd_macross/`: the Regult, the Glaug, the red
Queadluun-Rau and the green Nousjadeul-Ger battle suit (#2047). Each figure is
cut out of the collection, turned, rescaled to full size and joined by colour.
Its colours are baked into the mesh and its geometry is stored as Draco, and
it is drawn in the city's inked cel shader. The game cuts the walkers into a
body and two legs at load for their walk. The other 17 figures are not
committed.

These designs are owned by Harmony Gold, Big West and Studio Nue; the licence
above covers the models, not the designs.

### Zentraedi warships (battle backdrop, the smaller ships)

`assets/source/flagship` — made for this project

An original model, not based on any third-party mesh, drawing or texture. It
is generated by `tools/flagship/generate.ts` in this repository (#155): the
shape, paint, panelling and lights are all procedural. Nothing to credit
beyond this note.

### The pilot on foot (#649)

`assets/source/pilot-trellis` — David's own model

David made this pilot himself with TRELLIS (Microsoft's image-to-3D model),
from his own reference images of an original, generic UN Spacy-style pilot,
helmet on and visor down; not a canon character, and no third-party mesh,
drawing or texture went into it. The game ships it rigged and lightened by
`tools/pilot/rig.ts` in this repository: simplified, its textures packed
into one atlas, bound to the on-foot rig's skeleton. Credit: David.

### The previous pilot on foot (#421, `?pilot=old`)

`assets/source/pilot` — made for this project

An original, generic UN Spacy-style pilot, helmet on and visor down, not
based on any third-party mesh, drawing or texture and not a canon character.
It is generated by `assets/source/pilot/build_pilot.py` in this repository:
shape, rig and colours are all procedural. Nothing to credit beyond this note.

### City Section 2's props (#318)

Eleven packs David downloaded from Sketchfab for the city's streets and the
buildings' insides. The game ships a **modified version** of each, in
`public/assets/kits/`: parts cut out of the pack, rescaled, decimated, their
textures shrunk and recoloured toward the city's pastels, stored as WebP and
Draco, and drawn in the city's inked cel shader.

**CC-BY-4.0**, sources in `assets/source/props/`. The authors' attribution
lines, verbatim:

> This work is based on "Free Pack - Boxes" (https://sketchfab.com/3d-models/free-pack-boxes-a700c3ac3a5c426f9203117cce4aa0da) by PolyOne Studio (https://sketchfab.com/polyone) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

> This work is based on "Free Pack - Tree" (https://sketchfab.com/3d-models/free-pack-tree-196525a9936a40c1ba7e74ce5c071d59) by PolyOne Studio (https://sketchfab.com/polyone) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

> This work is based on "Free Pack – Cozy Living Room" (https://sketchfab.com/3d-models/free-pack-cozy-living-room-91d11e0501034a8d97c689c6668f9607) by PolyOne Studio (https://sketchfab.com/polyone) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

**Sketchfab Standard** (https://sketchfab.com/licenses): use in a game is
allowed, redistribution of the raw asset is not, so their sources are never
committed (`assets/private.md`); only the baked kits ship. No attribution is
required; they are credited anyway.

| Model | Author | Source |
|---|---|---|
| 3D Traffic Lights Low Poy | Saif707 (https://sketchfab.com/saif193442) | https://sketchfab.com/3d-models/3d-traffic-lights-low-poy-2efcb7a9c75d412da86ac2ae5ae24acc |
| Free Lowpoly City Props Pack \| By MaHa | Low Poly Models (https://sketchfab.com/LowPolyModelsWorld) | https://sketchfab.com/3d-models/free-lowpoly-city-props-pack-by-maha-c81469186c6f442e88dc8a29fedcd082 |
| Pixel Vendine Machine | trashbinkr (https://sketchfab.com/ChristopherKR) | https://sketchfab.com/3d-models/pixel-vendine-machine-d0f82d3f6839481d8808df3426441f9b |

### City Section 2's trees: trees by LUX ART STUDIOS (#632)

`public/assets/sealed/grove/` — LUX ART STUDIOS Asset License Agreement

**Trees by LUX ART STUDIOS.** The city's trees are the ten trees of LUX ART
STUDIOS' "Vegetation Stylized Kit" (Vegetation_Stylized_Pack_ByLuxArtStudios),
supplied by David. The pack's own licence names no listing. It is most likely
https://www.fab.com/listings/52498d47-a865-4e7e-a7ec-6a3fcbe9e5f3, which was found
by search and is **not confirmed**. The licence asks for visible credit to
"LUX ART STUDIOS" (section 1), hence this entry. It forbids redistributing the
assets or making them "available in any format that allows third parties to
extract or download them separately from a project" (section 2), and that holds for
modified versions too (section 3). So the sources stay out of the repo
(`assets/private.md`). The trees are cut down, recoloured and given the game's own
leaf mask in place of the pack's textures (`tools/assets/blender/grove.py`,
`tools/assets/leafMask.ts`), then shipped only encrypted, in the same sealed format
as the fortress (`src/core/sealed.ts`), never as a readable model.

### City Section 2's offices (#317)

| Asset | Publisher | Licence | Source |
|---|---|---|---|
| 3D Props - Office Interiors | LAYERLAB | Standard Unity Asset Store EULA (https://unity.com/legal/as-terms) | https://assetstore.unity.com/packages/3d/props/interior/3d-props-office-interiors-99853 |

Bought by David on the Unity Asset Store and exported from Unity to glTF. The
EULA allows the assets inside a built product but not redistributing them as
assets, so the raw files are never committed (`assets/private.md`). The game
ships a **modified version**, `public/assets/kits/office/`: props and wall
panels cut out of the pack, the walls cut to the city's storey, the palette
nudged toward the city's pastels, stored as Draco and lossless WebP, and drawn
in the city's inked cel shader. Committing that baked kit is David's call
(2026-12-09, #317: option A).

### The city's pickups (#539)

Four models David downloaded from Sketchfab for the pickups: the idol's disc and
the stereo it plays on (#450), and the run's guided-salvo and dumbfire
supplies (#443, #445). **CC-BY-4.0.** Their sources are kept out of git
(`assets/private/`, `assets/private.md`), their textures alone being about
50 MB; the game ships a **modified version** of each, in
`public/assets/kits/<tape|boombox|missiles|dumbfire>/`: rescaled,
decimated, the boombox's outline shell dropped and its display cut out to
light only while the tape plays, textures shrunk and nudged toward the city's
pastels, stored as WebP and Draco, and drawn in the city's inked cel shader.
The tape's texture is also repainted: its orange panels turned pink and its
label re-lettered IDOL (`tools/assets/tape.ts`). The authors' attribution
lines, verbatim:

> This work is based on "Holotape" (https://sketchfab.com/3d-models/holotape-b5523bc9213046909cd74aca815c81ca) by C.U.V (https://sketchfab.com/C.U.V) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

> This work is based on "Boombox" (https://sketchfab.com/3d-models/boombox-8e5851d632404fd8be3ca626fde6882e) by vaedskalw (https://sketchfab.com/vaedskalw) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

> This work is based on "Ammo Box" (https://sketchfab.com/3d-models/ammo-box-b7035dba631945cdb17cc14e0176119c) by danbanana (https://sketchfab.com/danbanana) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

> This work is based on "Sci-Fi Ammo Box AMW-019" (https://sketchfab.com/3d-models/sci-fi-ammo-box-amw-019-f3e716a683374467a8fa520c39a0d75f) by BlackMike (https://sketchfab.com/BlackMike) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

### The depots' repair kit (#756)

| Model | Author | Licence | Source |
|---|---|---|---|
| "Toolbox Photoscan LOWPOLY" (`public/assets/kits/repairkit/`) | sixonetwo | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); licence per David (#758), the public page lists none | https://www.fab.com/listings/7d2a83fa-17c9-4be1-bc3f-578d0c4549c8 |

The game ships a **modified version**: rescaled to a 56 cm toolbox, simplified
from 440 to 220 triangles, its 2048 textures shrunk to 256 and nudged toward
the city's pastels, stored as WebP and Draco, and drawn in the city's inked cel
shader. The source is kept out of git (`assets/private/repair_kit/`,
`assets/private.md`); only the baked kit ships.

> This work is based on "Toolbox Photoscan LOWPOLY" (https://www.fab.com/listings/7d2a83fa-17c9-4be1-bc3f-578d0c4549c8) by sixonetwo licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

### The targeting beacon and the Destroid (#927)

| Model | Author | Licence | Source |
|---|---|---|---|
| "Antenna SciFi" (`public/assets/kits/beacon/`) | Luciano O. Mollo (https://sketchfab.com/LM3D) | CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/) | https://sketchfab.com/3d-models/antenna-scifi-5d0a7b65df7a428fbbef9bda02b9c8ef |
| "Sd Macross Monster Destroid" (`public/assets/kits/destroid/`) | tipatat (https://sketchfab.com/tipatat) | CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/) | https://sketchfab.com/3d-models/sd-macross-monster-destroid-d27a4f327c04436ca8412030c7ead69e |

The game ships **modified versions**: the antenna rescaled to a 50 cm beacon
carried in one hand, simplified from about 40,000 triangles to 890, its 2048
texture shrunk to 256 and nudged toward the city's pastels; the Destroid scaled
to the Destroid Monster's 22.5 m, turned to face forward, and cut into its body
and two legs for the game's own stride, its six flat colours baked into vertex
colours. Both are stored as Draco and drawn in the city's inked cel shader. The
sources are kept out of git (`assets/private/beacon/`,
`assets/private/destroid/`, `assets/private.md`); only the baked kits ship.

> This work is based on "Antenna SciFi" (https://sketchfab.com/3d-models/antenna-scifi-5d0a7b65df7a428fbbef9bda02b9c8ef) by Luciano O. Mollo (https://sketchfab.com/LM3D) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

> This work is based on "Sd Macross Monster Destroid" (https://sketchfab.com/3d-models/sd-macross-monster-destroid-d27a4f327c04436ca8412030c7ead69e) by tipatat (https://sketchfab.com/tipatat) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

The Destroid Monster is a design owned by Harmony Gold, Big West and Studio
Nue; the licence above covers the model, not the design.

### The final boss: Miriya's Queadluun-Rau (#1289)

| Model | Author | Licence | Source |
|---|---|---|---|
| "SD Macross Queadluun-Rau Miriya" (`public/assets/kits/queadluun/`) | tipatat (https://sketchfab.com/tipatat) | CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/) | https://sketchfab.com/3d-models/sd-macross-queadluun-rau-miriya-c45e5442673140cc828e38f1fed5ba2b |

The game ships a **modified version**: turned to face forward, scaled to
18.67 m (a battle pod's height, her proportions kept), the missile clusters
sealed inside her shoulder pods left out (from about 17,400 triangles to
6,270), her six flat colours baked into vertex colours, and stored as Draco.
The game cuts her into a body and two legs at load for its own walk. The
source is kept out of git (`assets/private/queadluun_miriya/`,
`assets/private.md`); only the baked kit ships.

> This work is based on "SD Macross Queadluun-Rau Miriya" (https://sketchfab.com/3d-models/sd-macross-queadluun-rau-miriya-c45e5442673140cc828e38f1fed5ba2b) by tipatat (https://sketchfab.com/tipatat) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

The Queadluun-Rau is a design owned by Harmony Gold, Big West and Studio Nue;
the licence above covers the model, not the design.

### The Torrak siege walker (#1836)

| Model | Author | Licence | Source |
|---|---|---|---|
| "Orange Mecha" (`public/assets/kits/torrak/`) | Real2Render (https://www.fab.com/sellers/Real2Render) | Not stated on the listing ("-"); free on Fab | https://www.fab.com/listings/9f29b536-1518-4128-bf3d-a198233254b9 |

The listing marks the model as generated with AI and names no licence (card
#1833). The game ships a **modified version**: decimated from about 500,000
triangles to 8,000, scaled to 18.67 m, only its base colour map kept and
shrunk to 512 px, and stored as Draco. The game cuts it into a body and two
legs at load for its own walk. The source is kept out of git
(`assets/private/orange_mecha/`, `assets/private.md`), as a Fab Standard
asset would need; only the baked kit ships. In the game it is an invented
Zentraedi walker, the Torrak (Canon.md), not a Robotech design.

### The U.N. Spacy hangar's parked fighters (#1602)

| Model | Author | Licence | Source |
|---|---|---|---|
| "Macross/Robotech VF-1S Batt-Roid Fighter/Mech" (`public/assets/kits/parkedvf1/`) | cho3dman (https://sketchfab.com/cho3dman) | CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/) | https://sketchfab.com/3d-models/macrossrobotech-vf-1s-batt-roid-fightermech-2dcd665e09e847218ef3b71a3e89f350 |

The game ships a **modified version** of the version without armour: posed
in Fighter as the file rests (its clip is not played), its pilot and decals
left out, simplified from about 147,000 triangles to 8,600, its blue trim
repainted grey so it never wears the player's colours, its textures shrunk
to 64 and restyled to the city's look, scaled to the VF-1's 14.23 m and stored
as Draco. The source is committed as a Git LFS file
(`assets/source/vf1_noarmor/veritech_no_armor.glb`); the game loads only the
baked kit.

> This work is based on "Macross/Robotech VF-1S Batt-Roid Fighter/Mech" (https://sketchfab.com/3d-models/macrossrobotech-vf-1s-batt-roid-fightermech-2dcd665e09e847218ef3b71a3e89f350) by cho3dman (https://sketchfab.com/cho3dman) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

The VF-1 Valkyrie is a design owned by Harmony Gold, Big West and Studio Nue;
the licence above covers the model, not the design.

### City Section 2's upgrade: the Low Poly Everything Bundle by EH98 (#1043)

| Packs | Author | Licence | Source |
|---|---|---|---|
| Low Poly City Mega Kit, Low Poly Japanese Street, River City, Low Poly Supermarket, Zombies & Military Checkpoint, Low Poly Destructible Props, Low Poly Utilities & Grime, Low Poly Hard-Surface Kitbash, Low Poly Tactical City | EH98 | The bundle's own licence: use and modify inside a product; no attribution required; the source files never redistributed | https://eh98.itch.io (bought by David) |

Its licence asks for no credit; this says where the city's newer models come
from. The game will ship **modified versions** only: cut into props, car and
facade pieces, recoloured toward the city's pastels, stored as Draco and drawn
in its inked cel shader. The packs are kept out of git
(`assets/private/eh98/`, `assets/private.md`); only baked kits ship.

### The Earth town's homes: Low Poly Suburb and Low Poly Post-Apocalyptic City by EH98 (#2912)

| Models | Author | Licence | Source |
|---|---|---|---|
| Six houses (ranch, colonial, bungalow, cape cod, farmhouse, mobile home), their fences and yard things | EH98 | The pack's own licence: royalty-free in commercial and non-commercial projects, modifiable; the models never resold or redistributed as-is or repacked as an asset pack | Low Poly Suburb, by EH98 (downloaded by David) |
| `ruin_house` (in the `homes` kit, #2912) and five standing ruins (`ruin_shop`, `ruin_shell`, `ruin_warehouse`, `ruin_gas_station`, `water_tower`, in the sealed `ruins` kit, #3405) | EH98 | The same terms: royalty-free, modifiable, never redistributed as an asset pack | Low Poly Post-Apocalyptic City, by EH98 (downloaded by David) |
| Thirty-eight temperate, ruin and desert plants and rocks (oaks, birches, bushes, ferns, grass tufts, wildflowers, logs, stumps, dead trees, rocks, boulders, hanging vines, mesa rock, sandstone outcrops, rock arch, saguaros, prickly pear, Joshua trees, desert shrubs and grass, dead desert trees, in the sealed `nature` kit, #3407) | EH98 | The same terms: royalty-free, modifiable, never redistributed as an asset pack | Low Poly Nature Biomes, by EH98 (downloaded by David) |

**Modified versions**: every house is worn down (faded and stained paint, broken
and boarded windows, ivy, doors open or gone, holes in some roofs and others
gone), cut into walls, floors and stairs the game can break; the standing ruins
have walk-through doorways and breaches opened, flat ground slabs and floating
decals stripped, and warm cel colours applied (`tools/assets/ruins.ts`); the
nature models are recentered to ground/trunk pivots and harmonized to the
town's sunlit cel palette with cactus flowers shifted to desert yellow so
Flowers of Life remain unmistakable (`tools/assets/nature.ts`); all are stored
as Draco, sealed (`public/assets/sealed/homes/`, `yards/`, `ruins/`, `nature/`),
and drawn in the inked cel shader. The source packs are kept out of git, as the
bundle above is.

### The depots' store console: Low Poly Sci-Fi Station by EH98 (#2176)

| Model | Author | Licence | Source |
|---|---|---|---|
| Two-screen console (`storeconsole`) | EH98 | The pack's own licence: royalty-free in commercial and non-commercial projects, modifiable; the models never resold or redistributed as-is or repacked as an asset pack | Low Poly Sci-Fi Station, by EH98 (downloaded by David) |

A **modified version**: recoloured toward the city's pastels, stored as Draco,
sealed, and drawn in the inked cel shader. The pack is kept out of git, as the
bundle above is.

### The Earth town's salvage props: EH98 packs and wrecked Alpha (#3444)

| Models | Author | Licence | Source |
|---|---|---|---|
| Engine parts (`kb_cylinder_cluster`, `kb_radiator`), wall wiring & pipes (cut from `wall_damaged`), `server_rack`, `fuel_pump` / `fuel_pump_single`, rooftop `ac_unit`, `dumpster_rusty` + `trash_bags`, `lawn_mower`, `field_radio_table` (the only piece taken from Checkpoint), `forklift`, `air_station`, `scooter` (`public/assets/sealed/salvage/`) | EH98 | Each pack's own licence: royalty-free in commercial and non-commercial projects, modifiable; the source files never resold or redistributed as an asset pack | Low Poly Hard-Surface Kitbash, Low Poly Sci-Fi Station, Low Poly City Mega Kit, Low Poly Utilities & Grime, Low Poly Post-Apocalyptic City, Low Poly Suburb, Zombies & Military Checkpoint (`field_radio_table` only), and Low Poly Japanese Street by EH98 (downloaded by David) |
| Wrecked grey Alpha Fighter back half (`salvage/alpha-wreck`, inside `public/assets/sealed/salvage/`) | Nico_3D | MIT (full copyright and licence text in "Alpha Fighter (#3251)" above) | Derived from `assets/source/alpha-fighter` (cut aft fuselage over a dirt/rock mound, weathered grey) |

**Modified versions**: shells and removable salvageable parts are cut, recoloured
for the Earth town's inked cel shader, stored as Draco, and shipped sealed
(`public/assets/sealed/salvage/`), never as readable raw files. All EH98 packs stay
out of git (`assets/private/eh98/`, `assets/private.md`).

- The air conditioners on the low blocks' walls (#1060): Low Poly Japanese
  Street's `ac_unit`, baked at 4/3 scale and shipped sealed
  (`public/assets/sealed/acunit/`), never as a readable model.
- The street props (#1045), each kit shipped sealed, never as a readable model:
  Low Poly City Mega Kit's street lamp, traffic light, bench, bin and bus stop
  (`public/assets/sealed/megaprops/`); Low Poly Japanese Street's street light,
  utility pole, vending machine, phone booth, paper lantern, bench, mailbox,
  bicycle, potted plants, and its sakura, maple and garden pine
  (`public/assets/sealed/jsprops/`); River City's lamp and bench, and its
  bandstand, rotunda, statue and ring sculpture (`public/assets/sealed/rcprops/`).
- The facade relief on the low-rise streets (#1051): Low Poly Japanese
  Street's eight shops cut to their awnings, fascias and signs, and its
  apartment's balcony, recoloured and shipped sealed
  (`public/assets/sealed/relief/`), never as a readable model.
- The shop shelves and their goods (#1061): Low Poly Supermarket's empty wall
  shelf and eight of its products (a tin, a soda can, a cereal box, a juice
  bottle, a milk carton, a pasta box, a bag of chips and a jam jar), shipped
  sealed (`public/assets/sealed/shopgoods/`), never as a readable model.
- What the shops left in the evacuation (#1212): Low Poly Supermarket's
  shopping cart, basket, hand truck and two cardboard boxes, shipped sealed
  (`public/assets/sealed/marketprops/`), never as a readable model.
- The evacuation checkpoints (#1211): eleven pieces of Low Poly Zombies &
  Military Checkpoint's checkpoint half (a jersey barrier, a water barrier, a
  concrete block, a traffic barrel and cone, a boom gate, a guard booth, a
  floodlight tower, a T-wall, a chain-link gate and the CHECKPOINT sign),
  recoloured and shipped sealed (`public/assets/sealed/checkposts/`), never as
  a readable model. None of its zombies, quarantine or warning pieces ships.
- The UN Spacy stores on the depots' aprons (#1213): Zombies & Military
  Checkpoint's site office, blue container, generator, radio mast, floodlight,
  flag pole (its cloth recoloured UN blue), supply crate and pallet, ammo box,
  fuel drum, jerry can and military truck, their stencils left off, and Low
  Poly Supermarket's boxed pallet, shipped sealed
  (`public/assets/sealed/depotstores/`), never as a readable model. Nothing
  of the pack's zombies ships.
- The crates, carton, pallet and concrete barrier that break into a heap
  (#1210): Low Poly Destructible Props' `crate_small`, `crate_large`,
  `crate_long`, `cardboard_box`, `pallet` and `concrete_barrier`, each whole
  and as its pre-fractured pieces laid on the ground, their cut faces
  recoloured, shipped sealed (`public/assets/sealed/breakprops/`), never as a
  readable model.
- The depot bunker's room (#1214): Low Poly Utilities & Grime's pipes,
  valve, cable tray, breaker panel, cabinet, meter, lamp, beacon and two floor
  marks, Low Poly Hard-Surface Kitbash's access, vented and round-hatch panels,
  ladder rungs and kick plate, and Low Poly Supermarket's pallet rack and
  boxes, recoloured and shipped sealed (`public/assets/sealed/bunkerdress/`),
  never as a readable model.
- The hold's wall base and end doors (#1217): Low Poly Hard-Surface
  Kitbash's two armour plates, vented panel, louvre, radiator, greeble block
  and long piston, and Low Poly Utilities & Grime's flanged pipe, recoloured
  and shipped sealed (`public/assets/sealed/holdjoin/`), never as a readable
  model.
- The hardware on the Prometheus's flight deck (#2457): Low Poly Hard-Surface
  Kitbash's armour plate, vented panel, tank, gas canister, mushroom vent,
  intake scoop, square fan, heat sink, large dish, mast, radar panel, greeble
  block and stack, tube bank and light bar, recoloured and shipped sealed
  (`public/assets/sealed/deckgear/`), never as a readable model.
- The rooftop plant (#1215): Low Poly Utilities & Grime Kit's duct straight,
  elbow and grille end, its louvre, turbine vent, transformer and electrical
  cabinets, and its large pipe straight, elbow, stand and cap, recoloured and
  shipped sealed (`public/assets/sealed/roofplant/`), never as a readable model.
- The alleys' clutter behind the buildings (#1216): Low Poly Utilities &
  Grime's black and green bin bags, a pile of bags, a flat stack of cartons,
  an open carton, paper litter, a meter box, a junction box and three floor
  stains (an oil stain, a crack, a puddle), and Low Poly Tactical City's
  dumpster, the stains recoloured, shipped sealed
  (`public/assets/sealed/alleyprops/`), never as a readable model.
- The shop units' floor fixtures (#1218): Low Poly Supermarket's checkout,
  empty gondola, end cap, bakery case, deli counter, freezer chest and basket
  stack, and Low Poly Tactical City's coffee bar, cafe table, barber chair and
  shop counter, their glass left out, shipped sealed
  (`public/assets/sealed/shopfit/`), never as a readable model.
- The homes' flats (#1290): Low Poly City Mega Kit's living-room, kitchen
  and bedroom furniture (sofa, armchair, coffee table, TV unit, rug, lamp,
  bookcase, plant, print, dining table and chairs, counters, sink, stove,
  fridge, wall cabinets, bed, nightstand, wardrobe, dresser), shipped sealed
  (`public/assets/sealed/rooms/`), never as a readable model.
- The pre-built buildings (#1295): Low Poly Tactical City's bank, its rooms,
  furniture and plants cut away and its glass made opaque, shipped sealed
  (`public/assets/sealed/prefabs/`), never as a readable model.
- The pre-built buildings you can walk into (#1381): Low Poly Tactical City's
  bank and cafe pavilion, their rooms, furniture and plants cut away and their
  glass see-through, with copies whose glass is opaque for distance, shipped
  sealed (`public/assets/sealed/openprefabs/`), never as a readable model.
- The landmark towers (#1294): River City's twist, sail and diagrid towers
  and its town hall, whole, recoloured, their glass made opaque and their
  roof rails left out, with coarser copies for distance, shipped sealed
  (`public/assets/sealed/towers/`), never as a readable model.
- The shops' and lobbies' furniture (#1313): River City's tower lobby planter,
  the Grand Hotel's potted tree, sofa and coffee table, Cafe Rosa's bistro
  table and chairs and Restaurant La Riva's dining table and chairs, cut from
  its venues, shipped sealed (`public/assets/sealed/venue/`), never as a
  readable model.

## Effects

### Metal sparks: the Low Poly VFX Kit for Godot 4 by EH98 (#2175)

| Effect | Author | Licence | Source |
|---|---|---|---|
| `metal_sparks` (hits) | EH98 | The kit's own licence: royalty-free in commercial and non-commercial projects, modifiable; the effects never resold or redistributed as-is or repacked as an asset pack | Low Poly VFX Kit for Godot 4, by EH98 (downloaded by David) |

The kit ships Godot scenes and shaders, which this game cannot load, and none
of its files are in the repo. `src/render/metalSparks.ts` rebuilds the one
effect in Babylon from its published recipe (spark size, count, cone, speeds,
damping, lifetime and colour ramp), for the metal sparks (#2175).
Its licence asks for no credit; this says where the look comes from.

## Textures

| Asset | Author | Licence | Source |
|---|---|---|---|
| Earth day map, night lights, clouds and specular (ocean) mask, 2K; day map and clouds, 8K (`assets/source/earth`) | Solar System Scope | CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/) | https://www.solarsystemscope.com/textures/ |

> Earth textures by Solar System Scope (https://www.solarsystemscope.com/textures/), licensed under CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/). The game ships derivatives: resized, cut to the part of the globe the game shows, levelled, and the night lights and ocean mask packed into one image.

## Fonts

The city's sign lettering (#995). Each is under the **SIL Open Font License
1.1**: free to use, modify and redistribute with software, never sold on its
own, and a modified copy may not use a Reserved Font Name. The game ships
subsets (only the letters, digits and few marks signs use), WOFF2, renamed
"Robotech Sign …" because two of the originals reserve their names. Each
licence, with its copyright line, ships beside its font in `public/fonts/signs/`,
and the copyright lines stay in each file's name table.

| Shipped as | Original | Copyright | Licence | Source |
|---|---|---|---|---|
| `sign-slab.woff2`, "Robotech Sign Slab" | Alfa Slab One | Copyright 2016 The Alfa Slab One Project Authors (http://www.jmsole.cl), Reserved Font Name "Alfa Slab" | OFL-1.1 (`OFL-alfa-slab-one.txt`) | Google Fonts, via the `@fontsource/alfa-slab-one` npm package |
| `sign-condensed.woff2`, "Robotech Sign Condensed" | Bebas Neue | Copyright 2019 The Bebas Neue Project Authors (https://github.com/dharmatype/Bebas-Neue) | OFL-1.1 (`OFL-bebas-neue.txt`) | Google Fonts, via `@fontsource/bebas-neue` |
| `sign-round.woff2`, "Robotech Sign Round" | Righteous | Copyright (c) 2011 by Brian J. Bonislawsky DBA Astigmatic (AOETI), Reserved Font Name "Righteous" | OFL-1.1 (`OFL-righteous.txt`) | Google Fonts, via `@fontsource/righteous` |
| `sign-script.woff2`, "Robotech Sign Script" | Pacifico | Copyright 2018 The Pacifico Project Authors (https://github.com/googlefonts/Pacifico) | OFL-1.1 (`OFL-pacifico.txt`) | Google Fonts, via `@fontsource/pacifico` |

## Audio

| Asset | Author | Licence | Source |
|---|---|---|---|
| The idol's song from the disc, `minmei_song_1` (`assets/audio/music/`) | Not recorded yet. Not Harmony Gold's, per David (2026-12-27, #3472); who made it and who owns it are not known here | **Not recorded yet** | David's own supplied recording (#524, option C; #569); the shipped OGG and M4A are encoded from it, folded to mono |
| Jet engine and afterburner (`assets/audio/sfx/`) | David (recorded or generated by him; his own files) | Owned by David, no attribution required (verdict on #145) | User-supplied WAV masters; the shipped loops are derived from them by `npm run audio:sfx` |
| Intruder flight, `meltrandi_flight.wav` (`assets/audio/sfx/`) | David (recorded or generated by him; his own file) | Owned by David, no attribution required (verdict on #145) | User-supplied WAV master; the shipped loop is derived from it by `npm run audio:sfx` |
| Catapult launch, `catapult.wav` (`assets/audio/sfx/`) | Generated by David with ElevenLabs | Owned by David, no attribution required (per David) | User-supplied WAV master (#168); the shipped one-shot is encoded from it by `npm run audio:sfx` |
| City destruction sounds (`assets/audio/sfx/`): `car_damage_1`, `car_damage_2`, `concrete_damage`, `heavy_concrete_damage`, `large_tree_damage`, `roof_damage`, `small_generic_damage`, `small_tree_damage`, and the street bed `city_ambiance_loop` | David (his own files) | Owned by David, no attribution required | User-supplied WAV masters (#225); the shipped OGG and M4A are encoded from them by `npm run audio:sfx` |
| Building collapse, `building_collapse.wav` (`assets/audio/sfx/`) | David (his own file) | Owned by David, no attribution required | User-supplied WAV master (#581); the shipped OGG and M4A are encoded from it by `npm run audio:sfx` with 4 dB of headroom |
| A wooden house hit on Earth (`assets/audio/sfx/`): `wood_splinter_1`, `wood_splinter_2`, `wood_splinter_3` | Generated by David with ElevenLabs (asked of him by those names in #1186, "Completed this morning", 2026-12-13) | Owned by David, no attribution required, as his other ElevenLabs sounds | User-supplied WAV masters (#3454), brought in by `npm run audio:add`; the shipped OGG and M4A one-shots are encoded from them, silence trimmed, 4 dB down for codec headroom. Play by turns when a round, a blast or an Invid's claws hit one of the Earth town's homes |
| Protoculture radar blip, `radar_blip.wav` (`assets/audio/sfx/`) | David (his own file) | Owned by David, no attribution required | User-supplied WAV master (#415); the shipped OGG and M4A are encoded from it by `npm run audio:sfx` with 4 dB of headroom |
| Car alarms (`assets/audio/sfx/`): `car_alarm_1`, `car_alarm_2` | David (his own files) | Owned by David, no attribution required | User-supplied WAV masters (#430, #470); the shipped OGG and M4A loops are cut from them by `npm run audio:sfx`, folded to mono, with 4 dB of headroom |
| The pilot's footsteps (`assets/audio/sfx/`): `footsteps_concrete`, `footsteps_grass`, `single_footstep_on_broken_glass` | David (his own files) | Owned by David, no attribution required | User-supplied WAV masters (#416); the shipped OGG and M4A are encoded from them by `npm run audio:sfx` |
| The pilot's jump, `pilot_jump.wav` (`assets/audio/sfx/`) | David (his own file) | Owned by David, no attribution required | User-supplied WAV master (#757); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, as supplied. Played on the push off on foot; `?jumpsfx=off` silences it |
| The shutter doors' sounds (`assets/audio/sfx/`): `door_1`, `door_2`, `door_3` | David (his own files) | Owned by David, no attribution required | User-supplied WAV masters (#420); the shipped OGG and M4A are encoded from them by `npm run audio:sfx` with 4 dB of headroom |
| The end wall's blast doors (`assets/audio/sfx/`): `blast_doors` | David (his own file) | Owned by David, no attribution required | User-supplied WAV master (#658, decision #610); the shipped OGG and M4A are encoded from it by `npm run audio:sfx` with 4 dB of headroom |
| Banking whoosh, `whoosh.wav` (`assets/audio/sfx/`): "Whoosh Fast Pass-By" | Qvantor | CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/), no attribution required | https://freesound.org/people/Qvantor/sounds/877978/ (#228). A slice of it is also a Protoculture canister leaving the ground on Earth (#3457). The master is Freesound's high-quality Ogg preview, decoded to WAV; the shipped one-shot is encoded from it by `npm run audio:sfx` |
| Distant battle ambience, `battle_ambience.wav` (`assets/audio/sfx/`): "Multiple Explosions/Fireworks Noisy" | Rudmer_Rotteveel | CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/), no attribution required | https://freesound.org/people/Rudmer_Rotteveel/sounds/334040/ (#228). The master is Freesound's high-quality Ogg preview, decoded to WAV; the shipped loop is folded to mono, compressed and looped from it by `npm run audio:sfx` |
| David's cleaner effects (`assets/audio/sfx/`): `building_explosion`, `exiting_veritech`, `explosion`, `heavy_laser_beam`, `mech_footstep_clean` (supplied as `mech_footstep.ogg`), `mech_gun_movement`, `mech_jump_1`, `mech_jump_2`, `mech_takeoff`, `single_laser_fired_1`, `single_laser_fired_2`, `veritech_gunfire`, `veritech_transform` | David (his own files) | Owned by David, no attribution required | User-supplied Ogg Vorbis (#728). Each .ogg ships as supplied; its .m4a copy is encoded from it by `npm run audio:sfx`. `?newsfx=off` plays the film clips they replaced |
| Shield hit, `shield_hit.wav` (`assets/audio/sfx/`) | David (his own file, supplied as `shields_hit.wav`) | Owned by David, no attribution required | User-supplied WAV master (#720), replacing SpritePilot's CC0 placeholder (#190); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, as supplied |
| The repair, `repair.wav` (`assets/audio/sfx/`) | David (his own file) | Owned by David, no attribution required | User-supplied WAV master (#754); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, as supplied, and looped whole in the game while the hold repairs |
| The targeting beacon's pulse, `beacon_loop.wav` (`assets/audio/sfx/`) | David (his own file) | Owned by David, no attribution required | User-supplied WAV master (#927); the shipped OGG and M4A are encoded from it by `npm run audio:sfx` with 4 dB of headroom, and looped whole in the game from the beacon |
| The gun's overheat, `gun_barrel_overheat.wav` (`assets/audio/sfx/`) | David (his own file) | Owned by David, no attribution required | User-supplied WAV master (#799), replaced on 2026-12-12 with a new file of his own (#1092); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, 3 dB down for codec headroom; plays once when the gun's charge runs out |
| The trigger pulled while the gun cools, `trigger_pulled_but_not_cooled.wav` (`assets/audio/sfx/`) | David (his own file) | Owned by David, no attribution required | User-supplied WAV master (#799); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, 3 dB down for codec headroom; plays once per trigger press while the gun is locked |
| The out-of-missiles click, `empty_missiles.wav` (`assets/audio/sfx/`) | David (his own file) | Owned by David, no attribution required | User-supplied WAV master (#989); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, 3 dB down for codec headroom; plays once per missile press with the bay empty |
| The suit's radar button, `suit_button.wav` (`assets/audio/sfx/`) | David (his own file) | Owned by David, no attribution required | User-supplied WAV master (#1158); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, 3 dB down for codec headroom; plays once per press of the suit's radar button on foot |
| The disc going into the boombox, `boombox_disc_insert.wav` (`assets/audio/sfx/`) | David (recorded or generated by him; his own file) | Owned by David, no attribution required (verdict on #145; #881) | User-supplied WAV master (#881); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, as supplied. Plays once when the idol's disc goes into the boombox, before her song starts; `?newsfx=off` silences it |
| Raid shutter slam, `airlock_close.wav` (`assets/audio/sfx/`) | David (recorded or generated by him; his own file) | Owned by David, no attribution required (verdict on #145; #850) | User-supplied WAV master (#850, his C); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, cut to 1.23-3.6 s so the clang lands as the shutter hits the bottom. Plays when a raid's emergency shutter slams shut behind a wave; `?newsfx=off` silences it |
| Lift arrival chime, `elevator_has_arrived.wav` (`assets/audio/sfx/`) | David (recorded or generated by him; his own file) | Owned by David, no attribution required (verdict on #145; #867) | User-supplied WAV master (#867); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, as supplied. Plays when a building lift opens on the pilot's floor; `?newsfx=off` silences it |
| Intruder alert, `intruder_alerted.ogg` (`assets/audio/sfx/`) | David (recorded or generated by him; his own file) | Owned by David, no attribution required (verdict on #145; #1007) | User-supplied Ogg Opus master (#1007), shipped untouched; the M4A is encoded from it by `npm run audio:sfx`. Plays when a Zentraedi hears or spots the pilot, replacing the synthesised sting; `?alertsfx=off` or `?newsfx=off` plays the sting instead |
| Zentradi chatter, `zentradi_chatter.wav` (`assets/audio/sfx/`) | David (recorded or generated by him; his own file) | Owned by David, no attribution required (verdict on #145; #1257) | Cut from David's 30 s WAV with ffmpeg to six short call-outs, turned down 4 dB; the shipped OGG and M4A are encoded from that by `npm run audio:sfx`. Plays at an intruder calling to the others: spotting the pilot, the officer's callout, the boss's sweep |
| Miriya's voice, `zentradi_chatter_miriya_b.wav` (`assets/audio/sfx/`) | David (derived from his own Zentradi chatter above) | Owned by David, as the chatter it comes from (verdict on #145; #1257) | Pitch-shifted from David's chatter (#1257) with ffmpeg's rubberband for #1462: +5 semitones, formants raised 3 (David's pick, card #1568), brought back to the chatter's loudness. The shipped OGG and M4A are encoded from those by `npm run audio:sfx`. Only the final boss in Miriya's Queadluun-Rau calls out with it |
| The Zentradi chatter every intruder but Miriya calls out in, `zentradi_chatter_low.wav` (`assets/audio/sfx/`) | David (derived from his own Zentradi chatter above) | Owned by David, as the chatter it comes from (verdict on #145; #1257) | Pitch-shifted from David's chatter with ffmpeg's rubberband for #1588: -2 semitones, formants -1.5, a gentle -3 dB high shelf at 3 kHz, brought back to the chatter's loudness. The shipped OGG and M4A are encoded from it by `npm run audio:sfx`. Plays at an intruder calling to the others, in place of the original `zentradi_chatter.wav`, which stays as Miriya's source |
| The pilot's indoor and metal footsteps, `footsteps_indoor.wav` (his `footsteps_indoors.wav`, replaced 2026-12-16, #1859), `footsteps_metal.wav` (`assets/audio/sfx/`) | David (recorded or generated by him; his own files) | Owned by David, no attribution required (verdict on #145; #1257, #1859) | Time-stretched with ffmpeg's atempo (pitch kept) to the concrete run's cadence, x1.0636 and x1.9524; the shipped OGG and M4A are encoded from those by `npm run audio:sfx`. Indoors on a building's floors, and on metal in a lift or tram car |
| The machine's damage warning, `veritech_damage_warning.wav` (`assets/audio/sfx/`) | David (recorded or generated by him; his own file) | Owned by David, no attribution required (verdict on #145; #1269) | User-supplied WAV master (#1269); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, 3 dB down for codec headroom. Plays once, whole, at the first shield-down hit of a burst (or the hull falling to one hit from MIA, or a round at the parked jet fighter), replacing the synthesised two-beep warning |
| The fighter's landing gear, `landing_gear.wav` (`assets/audio/sfx/`) | David (recorded or generated by him; his own file) | Owned by David, no attribution required (verdict on #145; #1838) | User-supplied WAV master (#1838; his `new_landing_gear.wav`, replacing #1513's first clip); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, 3 dB down for codec headroom. Plays as the fighter's gear goes down before a landing and comes up after take-off |
| Drivable cars' sounds (`assets/audio/sfx/`): `car_door_slam`, `car_ignition_1`..`3`, `car_ignition_fail_1`, `car_ignition_fail_2`, `car_accelerate_1`, `car_accelerate_2`, `car_engine_sputtering_1`, `car_engine_sputtering_2`, `car_scrape_1`, `car_scrape_2`, `tire_squeal_1`, `tire_squeal_2` | Generated by David with ElevenLabs | Owned by David, no attribution required (per David) | User-supplied WAV masters (#810), brought in by `npm run audio:add`; the shipped OGG and M4A one-shots are encoded from them, silence trimmed, 4 dB down for codec headroom. Played from the car the pilot drives: getting in and out, the key, pulling away, a hard brake or slide, a scrape on a wall, the car dying |
| The Cyclone's badly-hurt warning on Earth (no new file: `src/core/audio/cycloneWarning.ts`) | David (his own files): `car_scrape_1` and `veritech_damage_warning`, above | Owned by David, no attribution required (verdict on #145) | Stretches of the shipped clips, cut and played in code (#3462): the scrape, with the first pulse of the damage warning. He brought no file for it and said to use the city's sounds (#3480 A) |
| An Invid wave setting out, and one being over, on Earth (no new file: `src/core/audio/waveSound.ts`) | David (his own files): `blast_doors` and `exiting_veritech`, listed here | Owned by David, no attribution required (verdict on #145) | Stretches of the shipped clips, slowed and filtered in code (#3453). Setting out: the doors' grind at about 0.6 and 0.5 of its speed, two takes. Over: the hatch's hiss at half speed. He brought no file for either and said to use the city's sounds (#3480 A) |
| A wooden house coming down on Earth, and groaning before it (no new file: `src/core/audio/timber.ts`) | David (his own files): `large_tree_damage`, `wood_splinter_1` to `_3`, `roof_damage`, `building_collapse`, `building_explosion` and `extra_explosion`, listed here | Owned by David, no attribution required (verdict on #145) | The shipped clips, layered and slowed as they play (#3454). He brought no file for it and said to use the city's sounds (#3480 A) |
| The rider's shots landing on Earth, on walls, the ground and trees (no new file: `src/core/audio/shotLand.ts`) | David (his own files): `concrete_damage`, `roof_damage`, `small_tree_damage` and `wood_splinter_1` to `_3`, listed here | Owned by David, no attribution required (verdict on #145) | The shipped clips, as the city plays them (#3451). He brought no file for it and said to use the city's sounds (#3480 A) |
| An Enforcer's body hitting the ground on Earth (no new file: `giantFalls` in `src/core/audio/city.ts`) | David (his own file): `heavy_concrete_damage`, listed here | Owned by David, no attribution required, as that row says | The shipped clip from 0.14 s in, played at 0.85 of its speed (#4167) |
| Any smaller Invid's body hitting the ground on Earth (no new file: `invidFalls` in `src/core/audio/city.ts`) | David (his own file): `heavy_concrete_damage`, listed here | Owned by David, no attribution required, as that row says | The shipped clip from 0.14 s in, played at 1.2 times its speed and quieter; a Royal Command Battloid's is the Enforcer's, softer (#4333) |
| Bushes pushed through and rocks hit on Earth (no new file: `src/core/audio/nature.ts`) | David (his own files): `footsteps_grass`, `concrete_damage`, `heavy_concrete_damage`, `small_generic_damage`, `wood_splinter_1` and `wood_splinter_2`, listed here | Owned by David, no attribution required, as those rows say | Short stretches of the shipped clips, layered and played faster or slower (#3466). He brought no file for it and said to use the city's sounds (#3480 A) |
| Drivable cars' idle loops (`assets/audio/sfx/`): `car_idling`, `truck_idling` | Generated by David with ElevenLabs | Owned by David, no attribution required (per David) | User-supplied WAV masters (#810), brought in by `npm run audio:add`; the shipped OGG and M4A loops (`car_idling_loop`, `truck_idling_loop`) are cut from them by `npm run audio:sfx` with a 0.5 s crossfade, 4 dB down. The cars' and the van's engine, its pitch and level climbing with speed |
| Fire on Earth, `fire_crackle_loop.wav` (`assets/audio/sfx/`) | Generated by David with ElevenLabs (asked of him by that name in #1186, "Completed this morning", 2026-12-13) | Owned by David, no attribution required, as his other ElevenLabs sounds | User-supplied WAV master (#3452), brought in by `npm run audio:add`; the shipped OGG and M4A loops are cut from it by `npm run audio:sfx`, folded to mono with a 0.5 s crossfade, 6 dB down for codec headroom. Plays from a burning car, a burning Cyclone and burning rubble on Earth; `?firesound=off` silences it |
| Cyclone armour back jets on Earth (`assets/audio/sfx/`): `earth_armour_jets_loop.wav`, `earth_armour_jump.wav` | Made by David, most with ElevenLabs (#3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied files (#3449; `earth_armour_jets_loop.wav` and `earth_armour_jump.ogg`), brought in by `npm run audio:add`; `earth_armour_jets_loop` is encoded as a mono crossfaded loop (0.25 s block-aligned fade) for sprinting/gliding in armour, and `earth_armour_jump` as a trimmed one-shot (0.34–2.14 s, 3 dB headroom) for leaving the ground on Earth; `?armourjets=off` silences the glide and the burn and restores the Battloid hop. The jump's burn plays David's shipped `afterburner_loop` (above) unchanged |
| Earth house doors and wooden floor footsteps (`assets/audio/sfx/`): `earth_door_open`, `earth_door_close`, `earth_footstep_wood_loop` | Made by David, most with ElevenLabs (per David on #3652, 2026-12-29) | Owned by David, no attribution required | User-supplied WAV masters (#3456), brought in by `npm run audio:add`; `earth_door_open` and `earth_door_close` ship auto-trimmed as OGG and M4A one-shots for the Earth town's wooden swing doors, and `earth_footstep_wood_loop` ships untrimmed, folded to mono, sliced per step for the wooden floors inside the Earth town's homes |
| Earth gun overheat, `earth_gun_overheat.wav` (`assets/audio/sfx/`) | Made by David, most with ElevenLabs (#3652, 2026-12-29) | Owned by David, no attribution required | User-supplied WAV master (#3451), brought in by `npm run audio:add`; the shipped OGG and M4A one-shots are encoded from it by `npm run audio:sfx`, silence trimmed, 3 dB down for codec headroom. Plays once when Earth's hand blaster, saddle gun or Cyclone armour gun overheats |
| Earth rider's gun shot, `rider_laser.wav` (`assets/audio/sfx/`) | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied 2.000 s WAV master (#3708, verdict A on #3369), brought in by `npm run audio:add`; the shipped OGG and M4A one-shots are encoded from it by `npm run audio:sfx`, auto-trimmed to 1.995 s, folded to mono and encoded 3 dB down for codec headroom. Plays for Earth's Cyclone armour gun before any upgrade (the hand blaster and saddle gun moved to `one_blast`, #4275) |
| Earth rider's default single shot, `one_blast.wav` (`assets/audio/sfx/`) | Not recorded yet. David supplied it (2026-12-31, #4275); who made it is not known here | **Not recorded yet** | User-supplied 0.613 s stereo OGG (#4275), brought in by `npm run audio:add` (decoded to a 32-bit float WAV master); the shipped OGG and M4A are encoded from it by `npm run audio:sfx`, whole and in stereo. Plays for Earth's hand blaster before any upgrade and the Cyclone's saddle gun |
| Earth gun upgrade shots from Lunk's truck (`assets/audio/sfx/`): `earth_shot_level_1`, `earth_shot_level_2`, `earth_shot_level_3`, `earth_armour_shot_level_1`, `earth_armour_shot_level_2`, `earth_armour_shot_level_3` | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied masters (#3469; `earth_shot_level_1.wav`, `earth_shot_level_2.ogg`, `earth_shot_level_3.wav`, `earth_armor_shot_level_1.wav`, `earth_armor_shot_level_2.wav`, `earth_armor_shot_level_3.ogg`), brought in by `npm run audio:add` (`earth_shot_level_2` and `earth_armour_shot_level_3` decoded to 32-bit float WAV masters); the shipped OGG and M4A one-shots are encoded by `npm run audio:sfx` (`earth_shot_level_1` trimmed 0.000–0.740 s past a -26 dBFS end pop, -4 dB headroom; `earth_shot_level_2` trimmed 0.260–1.004 s past quiet pre-noise/silence, folded to mono, -3 dB headroom; `earth_shot_level_3` auto-trimmed 0.000–2.225 s; `earth_armour_shot_level_1` auto-trimmed 0.020–1.580 s; `earth_armour_shot_level_2` auto-trimmed 0.000–2.025 s, folded to mono; `earth_armour_shot_level_3` auto-trimmed 0.231–2.012 s, folded to mono, -3 dB headroom). Play on Earth for hand blaster levels 1–3 and Cyclone armour gun levels 1–3 bought from Lunk's truck (#3439) |
| The Cyclone changing into armour and back on Earth (`assets/audio/sfx/`): `earth_armour_on.wav`, `earth_armour_off.wav` | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied Ogg Vorbis files (#3447; `earth_armor_on.ogg`, `earth_amor_off.ogg`), brought in by `npm run audio:add` (decoded to 32-bit float WAV masters); the shipped OGG and M4A one-shots are encoded from them by `npm run audio:sfx`, silence trimmed (to 1.220 s and 1.096 s), 5 dB down for codec headroom, `earth_armour_on` folded to mono. Each plays whole as the Cyclone changes into armour, or back to the bike, on Earth. `earth_armour_off` is David's corrected file (2026-12-29), in place of the first one he sent |
| Being killed on foot on Earth (`assets/audio/sfx/`): `earth_pilot_down_1.wav`, `earth_pilot_down_2.wav` | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied Ogg Vorbis (#3461), brought in by `npm run audio:add` (decoded to WAV masters, folded to mono, encoded 4 dB down for codec headroom); the shipped OGG and M4A one-shots are encoded from them by `npm run audio:sfx`. Alternate without back-to-back repeats when the player is killed on foot on Earth, replacing the Zentraedi explosion or sitting under a killing blast |
| Protoculture canisters and droplets on Earth (`assets/audio/sfx/`): `earth_canister_pickup`, `earth_droplets`, `earth_pour_loop`, `earth_canister_throw_1`, `earth_canister_throw_2`, `earth_canister_crack_1`, `earth_canister_crack_2` | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied WAV masters (#3457), brought in by `npm run audio:add`; the shipped OGG and M4A one-shots (auto-trimmed, `earth_canister_throw_2` 3 dB down for codec headroom, `earth_droplets` trimmed at 0.78 s past an end-of-file pop) and guarded mono loop (`earth_pour_loop`, 0.3 s crossfade) are encoded from them by `npm run audio:sfx`. Play on Earth when collecting canisters and droplets, pouring into the Cyclone's tank, and throwing or cracking a decoy |
| Earth's spare garage door and Lunk's truck tailgate (`assets/audio/sfx/`): `earth_garage_door`, `earth_tailgate_down`, `earth_tailgate_up` | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied WAV masters (#3460), brought in by `npm run audio:add` (auto-trimmed to 2.250 s stereo, 0.710 s mono, and 2.665 s mono, 4 dB down for codec headroom); the shipped OGG and M4A one-shots are encoded from them by `npm run audio:sfx`. Play when the spare Cyclone's garage door opens across town and when Lunk's truck tailgate drops or closes on Earth |
| The Flowers of Life on Earth (`assets/audio/sfx/`): `earth_flower_brush_1`, `earth_flower_brush_2`, `earth_flower_brush_3`, `earth_flower_pull_1`, `earth_flower_pull_2` | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied WAV masters (#3459), brought in by `npm run audio:add` (auto-trimmed; `brush_1` and `brush_2` folded to mono, `pull_2` encoded 3 dB down for AAC headroom); the shipped OGG and M4A one-shots are encoded from them by `npm run audio:sfx`. Play in non-repeating turns when brushing through a patch or holding to pull a pod on Earth |
| The sandstorm's wind on Earth, `earth_storm_loop.wav` (`assets/audio/sfx/`) | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied 8.00 s stereo WAV master (#3464), brought in by `npm run audio:add`; the shipped OGG and M4A stereo loops are cut from it by `npm run audio:sfx` with a 1 s block-aligned crossfade (7.00 s loop), 6 dB down for codec headroom. Rises from silence in town as you ride out toward the dust at the edge of the Earth biome (`?sandstorm=off` turns the storm off) |
| The Earth biome's background sound, `earth_ambiance_loop.wav` (`assets/audio/sfx/`) | Made by David with ElevenLabs (per David on #3368 A and #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied 15.00 s stereo WAV master (#3689), brought in by `npm run audio:add`; the shipped OGG and M4A stereo loops are cut from it by `npm run audio:sfx` with a 2 s block-aligned crossfade (12.992 s loop). Plays across Earth's town, ruins and sand in place of `city_ambiance_loop`, behind the walls when indoors (`?ambience=off` silences it) |
| Proximity mine planting and arming on Earth, `earth_mine_plant.wav`, `earth_mine_arm.wav` (`assets/audio/sfx/`) | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied WAV masters (#3458), brought in by `npm run audio:add`; the shipped OGG and M4A one-shots are encoded from them by `npm run audio:sfx` (`earth_mine_plant` auto-trimmed to 0.465 s, `earth_mine_arm` whole at 0.486 s). Play when planting a mine and a second later when it arms on Earth |
| Picking up a proximity mine on Earth (no new file: `MINE_PICKUP` in `src/core/audio/mines.ts`) | David (his own file): `boombox_disc_insert`, listed here | Owned by David, no attribution required (verdict on #145; #881) | The first 0.34 s of the shipped clip at 0.8 of its speed (#3458). He brought no file for it and said to use the city's sounds (#3480 A) |
| Extra explosion, `extra_explosion.wav` (`assets/audio/sfx/`) | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied Ogg Vorbis (#3743), brought in by `npm run audio:add` (decoded to WAV master, auto-trimmed from 0.251 s to 2.550 s, folded to mono, encoded 3 dB down for codec headroom); the shipped OGG and M4A one-shots are encoded from it by `npm run audio:sfx`. Takes turns with the game's existing explosions (`explosion`, `building_explosion`, `big_explosion`, `big_explosion2`) across kills, breaches, missile bursts, car and proximity-mine blasts, building collapses, hull echoes and distant battle fire |
| Rooftop birds bursting up on Earth, `earth_birds_1.wav`, `earth_birds_2.wav` (`assets/audio/sfx/`) | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied WAV masters (#3467), brought in by `npm run audio:add`; the shipped OGG and M4A one-shots are encoded from them by `npm run audio:sfx` (`earth_birds_1` auto-trimmed to 1.860 s, `earth_birds_2` auto-trimmed to 2.845 s). Play by turns when a flock of birds is startled off a roof or tree on Earth |
| The Invid Regis's 71 lines, `regis_*.wav` (`assets/audio/sfx/`) | Made by David with an ElevenLabs voice (per David on #3917) | Owned by David, no attribution required | User-supplied WAV masters (#3917), her effect already on them, brought in unchanged by `npm run audio:add`; the shipped OGG and M4A one-shots are encoded from them by `npm run audio:sfx`, whole, folded to mono and 3 dB down for codec headroom. Heard on Earth from the Invid she speaks through |
| Invid weapon shots and charge-up warning on Earth (`assets/audio/sfx/`): `invid_laser_1.wav`, `earth_invid_laser_powering_up.wav` | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied files (#3747; `invid_laser_1.ogg` decoded to WAV master, folded to mono, trimmed 0.215–1.616 s past silent lead-in, encoded 3 dB down for codec headroom; `earth_invid_laser_powering_up.wav` copied byte-for-byte, stereo, trimmed 0.000–0.905 s past silent tail), brought in by `npm run audio:add` and encoded to OGG and M4A by `npm run audio:sfx`. Play on Earth for every armed Invid's laser/plasma shot (scaled louder and lower by size) and charge-up warning before every charged shot |
| Salvaging scrap on Earth (`assets/audio/sfx/`): `earth_salvage_loop_1.wav`, `earth_salvage_loop_2.wav`, `earth_salvage_done_2.wav`, `earth_salvage_done_3.wav`, `earth_salvage_done_4.wav`, `earth_scrap_pickup.wav` | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied 48 kHz stereo WAV masters (#3465), brought in by `npm run audio:add`; `earth_salvage_loop_1` (4.693 s, 0.307 s block-aligned crossfade) and `earth_salvage_loop_2` (5.589 s, 0.411 s block-aligned crossfade) ship as guarded mono loops; `earth_salvage_done_2..4` (auto-trimmed to 0.560 s, 0.745 s, and 0.665 s, `done_4` 4 dB down for AAC headroom) and `earth_scrap_pickup` (auto-trimmed to 0.995 s, folded to mono) ship as OGG and M4A one-shots encoded by `npm run audio:sfx`. Play on Earth while working a wreck loose, as the parts clatter free, and as the scrap reaches the pilot |
| The bigger Invid on Earth (`assets/audio/sfx/`): `earth_battloid_engine_loop.wav`, `earth_battloid_pods.wav`, `earth_invid_big_down.wav`, `earth_trooper_burst_1.wav`, `earth_trooper_burst_2.wav`, `earth_trooper_dig_loop.wav` | Made by David, most with ElevenLabs (per David on #3652 A, 2026-12-29) | Owned by David, no attribution required | User-supplied 48 kHz stereo WAV masters (#3956, from his list on #3748), copied byte for byte by `npm run audio:add`; the shipped OGG and M4A files are encoded from them by `npm run audio:sfx`: the engine (2.560 s, 0.15 s crossfade, cut from the file's steady middle) and the digging (2.667 s, 0.4 s crossfade) as guarded mono loops, the rest auto-trimmed (0.805 s, its peak limited to -4 dBFS; 2.150 s; 2.335 s, folded to mono; 2.870 s, 3 dB down for codec headroom). Play on Earth as a Royal Command Battloid flies about and as its missile pods open (the same file, a little higher and lighter, as the Cyclone armour's missile panels open, #4088), as an Enforcer or a Battloid is destroyed, and as a Shock Trooper moves under the ground near you and bursts out of it |
| Non-Scout Invid footsteps on Earth, `invid_step.wav` (`assets/audio/sfx/`) | Made by David (#4382, 2027-01-01) | Owned by David, no attribution required | User-supplied 44.1 kHz stereo Ogg Vorbis (`invid_step.ogg`, 15,568 bytes, 0.765 s), decoded to a 32-bit float WAV master by `npm run audio:add`; the shipped mono OGG and M4A one-shots are encoded from it whole by `npm run audio:sfx`. Plays on Earth for every Soldier, Shock Trooper and Enforcer walking and running footstep while Scouts retain their existing footstep audio |
| The Cyclone's engine on Earth (`assets/audio/sfx/`): `cyclone_idle.wav`, `cyclone_ride_loop.wav`, `cyclone_boost_loop.wav`, `cyclone_start.wav`, `cyclone_rev.wav` | Made by David with ElevenLabs (per David on #4284, 2026-12-31) | Owned by David, no attribution required | User-supplied 48 kHz stereo WAV masters (#4284), copied byte for byte by `npm run audio:add`; the shipped OGG and M4A files are encoded from them by `npm run audio:sfx`: the idle (8.981 s, folded to mono), the ride (9.067 s) and the boost (4.992 s) as guarded loops with a 1 s block-aligned crossfade, 3 dB down, and the start and the rev (2.000 s each, the rev folded to mono) whole, 4 dB down for codec headroom. The bike's engine in every state: getting off, running dry and trying an empty tank are made from the same five |
| The cloth coming off the Alpha Fighter on Earth, `cloth_unfurl.wav` (`assets/audio/sfx/`) | Made by David with ElevenLabs ("it was downloaded from elevenlabs", per David on #4493, 2027-01-01) | Owned by David, no attribution required | User-supplied 3.080 s 48 kHz stereo WAV master (#4493), copied byte for byte by `npm run audio:add`; the shipped OGG and M4A one-shots are encoded from it by `npm run audio:sfx`, trimmed by hand to 0.215-2.800 s (its silent start off, its last rustle kept), 3 dB down for codec headroom. Plays once as the cloth is pulled off the jet in the hangar (Experimental "Alpha and hives") |
| The hum of a cracked protoculture cell and a torn Flower of Life, Glass, once the Cyclone's engine (no file: `src/core/audio/cycloneHum.ts`) | This project, synthesised in code from oscillators (#2904) | This project's own | No recording, sample or generator behind it, and nothing from the show or a game. `tools/audio/hum-clips.ts` renders it to a file from the same code |
| The on-foot noticed hum on Earth (no file: `NOTICED_HUM` in `src/core/audio/cycloneHum.ts`) | This project, synthesised in code from oscillators (#3468) | This project's own | A low Protoculture hum an octave under Glass's idle, with Glass's own note woven in for phone speakers. No recording, sample or generator behind it, and nothing from the show or a game; David brought no file and no city recording is kin to Glass (#3480 A). `tools/audio/hum-clips.ts` renders it from the same code |
| The Cyclone's tyres, off-road skid, mount/dismount and landings on Earth (no new file: `src/core/audio/cycloneRide.ts`, `src/ui/cycloneRideAudio.ts`) | This project, synthesised in code from noise and oscillators (#3450); road braking/sliding reuses David's `tire_squeal_1` and `tire_squeal_2` above | This project's own (and David's squeals above) | Synthesised rolling tyre loops (road, sand), off-road dirt/grass scrub, getting on/off and drop/wheelie landings; nothing taken from the show or a game |
| The Invid's three voices, Crab, Walker and Hive (no file: `src/core/audio/invidVoices.ts`) | This project, synthesised in code (#3433) | This project's own | No recording, sample or generator behind them, and nothing from the show or a game. Behind Options > Experimental > Invid voice. `tools/audio/invid-clips.ts` renders the card's clips from the same code |
| A round cracking past the ear (no file: `src/ui/nearMissAudio.ts`) | This project, synthesised in code from noise (#3130) | This project's own | No recording, sample or generator behind it, and nothing from the show or a game. Behind Options > Experimental > Near misses |
| Deep sand at the edge of Earth, wheels bogging down and boots (no file: `src/core/audio/deepSand.ts`) | This project, synthesised in code from noise (#3463) | This project's own | No recording, sample or generator behind them, and nothing from the show or a game. David brought no files for these (#3480 A) and no city clip fits churning deep sand or a soft sink-and-drag boot step |
| A Flower of Life on Earth turning toward you, its pod snapping off, and the pod in the hand (no file: `src/ui/rustleAudio.ts`, `src/core/audio/flowerPod.ts`) | This project, synthesised in code (#3228, #3459) | This project's own | No recording, sample or generator behind them, and nothing from the show or a game. David brought no files for these (#3480 A) and no city clip is wet or soft; turning keeps the made rustle it had |

The game ships no soundtrack recording: Battle Stations was removed (#2161),
and its slot stays silent (`CutList.md`).

### Film sound effects (#310)

Ten clips David took from the film **The Super Dimension Fortress Macross: Do You Remember Love?** (超時空要塞マクロス 愛・おぼえていますか, 1984). The film is © 1984 Big West (ビックウエスト). It was produced by Big West, Tatsunoko Production, Mainichi Broadcasting System (MBS) and Shogakukan, animated by Tatsunoko Production from Studio Nue's original work with Artland's cooperation, and distributed by Toho. The clips are **used without permission** in a non-commercial fan project (`CONSTITUTION.md` §1). No licence has been granted, and nothing here claims one.

| Asset | Author | Licence | Source |
|---|---|---|---|
| `actuator.ogg`, `afterburner.ogg`, `afterburner2.ogg`, `big_explosion.ogg`, `big_explosion2.ogg`, `gunfire.ogg`, `machine_gun.ogg`, `machine_gun_fire.ogg`, `mech_footstep.ogg`, `sdf1_alarm.ogg` (`assets/audio/sfx/`) | The Super Dimension Fortress Macross: Do You Remember Love? (1984), © 1984 Big West | **None: used without permission**, non-commercial fan use | Clipped from the film by David (#310). Each .ogg ships as supplied; its .m4a copy is encoded from it by `npm run audio:sfx` |

Sources for the rights holders: the film's copyright line, "(C) 1984 ビックウエスト", on https://anime.eiga.com/program/102523/; its production companies, studios and distributor on https://ja.wikipedia.org/wiki/超時空要塞マクロス_愛・おぼえていますか (both read 2026-12-08).

## Word lists

The high scores' vulgarity filter (#1589, `src/core/score/vulgar.words.ts`).

| Used for | Work | Author | Licence | Source |
|---|---|---|---|---|
| Names refused on the high-score board | List of Dirty, Naughty, Obscene, and Otherwise Bad Words (English) | Shutterstock and its contributors | CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/) | https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words |

> Based on "List of Dirty, Naughty, Obscene, and Otherwise Bad Words" by Shutterstock and its contributors (https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words), licensed under CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/). The game ships a vetted subset: phrases, symbols and words ordinary in a pilot's name left out, split by where in a name each matches.

## A note on the underlying designs

The Veritech, the SDF-1, the Queadluun-Rau, the Regult, the Glaug and the Zentraedi flagship are
designs owned by Harmony Gold, Big West and Studio Nue. The CC licences above
are granted by the people who modelled them and cover their meshes only — they do not and cannot
grant rights to the designs themselves. This project is non-commercial for
exactly that reason. See `Decisions/0003-hosting-and-domain.md`.

## David's generated models

| Asset | Author | Permission | Source |
|---|---|---|---|
| Protoculture doll (`public/assets/kits/doll/scene.glb`) | David, generated with Gemini | David's own model, supplied and authorised for use in Robotech | `assets/models/Powerups/doll.glb`; privately staged for baking, simplified and resized for the game |
