# Credits

Third-party work used in this game, with the attribution its licence requires.
The 3D models here are **CC Attribution (CC-BY)**: free to use, author must be
credited.

This file ships with the game: the build emits it as `credits.txt` and
`index.html` links to it, so it is one click from the game. That is enforced -
`npm run credits:verify` runs after the build in `npm run ci` and fails if the
served copy is not byte-identical to this one, or if nothing in the UI links
it. The sentence used to say the same thing with nothing holding it, and it was
false for the whole branch.

**Agents: add an entry here in the same commit that adds the asset.** An
uncredited CC-BY asset is a licence breach, and the breach is silent.

## 3D models

CC-BY-4.0 requires the credit be reproduced wherever the work is shared.
These are the attribution lines the authors supplied, verbatim.

### Veritech fighter (hero)

`assets/source/vermillion` — CC-BY-4.0

> This work is based on "VF-1 Super Valkyrie Strike - Custom Heavy Arms" (https://sketchfab.com/3d-models/vf-1-super-valkyrie-strike-custom-heavy-arms-1c242a54990e4820a484ccfa9c0c9ff1) by cho3dman (https://sketchfab.com/cho3dman) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

### Veritech fighter (fallback, unused in the slice)

`assets/source/veritech` — CC-BY-4.0

> This work is based on "Macross Veritech Fighter Second Form" (https://sketchfab.com/3d-models/macross-veritech-fighter-second-form-1adb9a226b404ee49f4aded7a7034dd9) by Crusty Bread (https://sketchfab.com/CrustyBread) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

### SDF-1

`assets/source/sdf1` — CC-BY-4.0

> This work is based on "SDF-1 Macross" (https://sketchfab.com/3d-models/sdf-1-macross-356197246a82412dba845143d95685c8) by Hakuru15 (https://sketchfab.com/Hakuru15) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

### Queadluun-Rau power armour

`assets/source/meltrandi` — CC-BY-4.0

> This work is based on "Meltrand Queadluun-Rau Power Armor" (https://sketchfab.com/3d-models/meltrand-queadluun-rau-power-armor-36d551e360524dfa948a681c338673cf) by buritai (https://sketchfab.com/elvio.fernandez) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

## Textures

| Asset | Author | Licence | Source |
|---|---|---|---|
| Earth day map, night lights, clouds and specular (ocean) mask, 2K (`assets/source/earth`) | Solar System Scope | CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/) | https://www.solarsystemscope.com/textures/ |

> Earth textures by Solar System Scope (https://www.solarsystemscope.com/textures/), licensed under CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/). The game ships derivatives: resized, levelled, and the night lights and ocean mask packed into one image.

## Audio

| Asset | Author | Licence | Source |
|---|---|---|---|
| Battle Stations | TRONELAS MUSICA (file metadata) | **Unspecified — not cleared** | User-supplied recording |
| Jet engine and afterburner (`assets/audio/sfx/`) | David (recorded/sourced by the project owner) | **Unspecified — source not recorded** | User-supplied WAV masters; the shipped loops are derived from them by `npm run audio:sfx` |
| Intruder flight, `meltrandi_flight.wav` (`assets/audio/sfx/`) | Unknown | **Unspecified — not cleared** | unknown — asked David in #145. User-supplied WAV master; the shipped loop is derived from it by `npm run audio:sfx` |

"Unspecified" above means exactly that: nobody has established what licence
the startup music carries, and bundling it into the deployed build (see
`src/ui/music.ts`) has not changed that. Nothing in this repo should be read as
clearing it. Only David can resolve it, from where the file came from.

The same goes for the two engine recordings and the intruder's flight sound:
David supplied them, and where they came from is not recorded yet. If they are from a sound library, its name
and licence belong in the table above.

## A note on the underlying designs

The Veritech, the SDF-1 and the Queadluun-Rau are designs owned by Harmony
Gold, Big West and Studio Nue. The CC-BY licences above are granted by the
people who modelled them and cover their meshes only — they do not and cannot
grant rights to the designs themselves. This project is non-commercial for
exactly that reason. See `Decisions/0003-hosting-and-domain.md`.
