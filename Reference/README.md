# Reference

The project's shared mood board: one visual ground truth, so the city, the
buildings and the props all feel like the same place.

**Check this folder before creating any visual asset** — a texture, a building,
a prop, a sky, a UI image. References here are precedent: work that goes
against them should say so in its PR or issue. If you are not making images,
you can ignore this folder.

**The pictures are on David's PC only** (#2610, his verdict on #2606). Git
ignores everything here except this file and the `.gitkeep` files, so a clone, a
cloud session or a new worktree has the index below and no pictures. **Never
commit a picture here**, not even with `git add -f`: the repo is public.

- **In the cloud:** work from the descriptions below.
- **On David's PC:** look at the pictures in `C:/Users/David/Robotech/Reference/`
  (read only). The backup, with the same subfolders, is
  `C:/Users/David/.robotech-tower/reference-pictures/`. Never delete it. If a
  picture is missing from `Reference/`, copy it back from there.

## Categories

| Folder | What goes in it |
|---|---|
| `city-exteriors/` | Macross City streets, skylines, the city inside the SDF-1 |
| `building-interiors/` | Rooms, shops, corridors inside the city's buildings |
| `textures-materials/` | Wall panels, hull plating, surfaces |
| `furniture-props/` | Furniture, vehicles, street furniture, props |
| `sdf-1/` | The ship itself: hull, damage, the breach |
| `mecha/` | Veritechs, Cyclones and other machines: shape and paint |
| `effects/` | Shots, blasts, light and smoke as the show draws them |

## Adding a reference

1. On David's PC, put the picture into its category folder and the same folder
   of the backup. Keep the long edge at 1024 px or less. Git ignores both.
2. Add a row to the index below: file, what it shows, source, licence. Describe
   it well enough to build from, since the row is all a cloud builder sees.
   Unknown source? Say so; do not guess.
3. Commit only this README.

Not this folder: images for **decision cards** go on the `decision-media`
branch, never `main`. That branch is for card images only.

## Index

The files named here are on David's PC, not in the repo.

### city-exteriors

The downtown look the city shell builds from (#216): pastel and cream
blocks, chunky 1980s-futurist facades, shop signs, wide grey streets with
painted arrows, trees in planters, raised walkways, and the SDF-1's ceiling
girders closing the sky above the street.

| File | Shows | Source | Licence |
|---|---|---|---|
| `city_street.jpg` | Street canyon between pastel blocks, raised walkway with trees, Regult in the street | David's collection, source to be confirmed. Appears to be an anime still (Macross) | Copyrighted series still, used as non-commercial reference |
| `city_street_0.jpg` | Overhead of a street, storefronts, planters and trees, Regult landing | David's collection, source to be confirmed. Appears to be an anime still (Macross) | Copyrighted series still, used as non-commercial reference |
| `city_street_2.jpg` | Long straight street to a vanishing point, flat pastel facades, signage, ceiling overhead | David's collection, source to be confirmed. Appears to be an anime still (Macross) | Copyrighted series still, used as non-commercial reference |
| `city_street_3.jpg` | Street corner: "LARK" sign, glass cylinder lobby, road arrows, futurist car, Regult | David's collection, source to be confirmed. Appears to be an anime still (Macross) | Copyrighted series still, used as non-commercial reference |
| `inside_sdf_roof_open.jpg` | Looking up from the street: buildings, the hull walls and the open roof to the sky | David's collection, source to be confirmed. Browser banner names sakugabooru.com | Copyrighted series still, used as non-commercial reference |
| `inside_sdf_1_4_large.jpg` | Daytime boulevard with cars and pedestrians under the SDF-1's ceiling | David's collection, source to be confirmed. Appears to be a TV-series still | Copyrighted series still, used as non-commercial reference |
| `inside_sdf_1_11_large.jpg` | Night skyline with an elevated highway and street lights | David's collection, source to be confirmed. Appears to be a TV-series still | Copyrighted series still, used as non-commercial reference |
| `robotech_com_macross_city_island.jpg` | Macross City around the SDF-1 on Macross Island, before the fold | robotech.com Roboverse, "Macross City": https://robotech.com/roboverse/term/macross-city (image https://robotech.com/images/made/_images/content/ENC_36_1_7214_366_220_s.jpg) | Copyrighted series still, used as non-commercial reference |
| `robotech_com_macross_city_streets.jpg` | Two stills: a street inside the SDF-1 with the ceiling above; an aerial of rebuilt blocks and a park | robotech.com Roboverse, "Macross City": https://robotech.com/roboverse/term/macross-city (image https://robotech.com/images/made/_images/content/ENC_36_2_2629_366_512_s.jpg) | Copyrighted series still, used as non-commercial reference |

### textures-materials

| File | Shows | Source | Licence |
|---|---|---|---|
| `wall_panel_external.jpg` | Grey sci-fi panel sculpt: hull or exterior wall plating | David's collection, source to be confirmed | Unknown, to be confirmed |
| `wall_panel_internal.jpg` | Interior corridor wall: white panels, vents, pipes, grated floor | David's collection, source to be confirmed | Unknown, to be confirmed |

### building-interiors, furniture-props

Empty so far. David is collecting city-interior references.

### sdf-1

Empty so far. Waiting for: the SDF-1 breach concept image from #195
(`sdf1-breach-city-daylit.webp`, the daylit version). It exists only as a
local path on another machine; add it as above when it reaches David's PC.

### mecha

| File | Shows | Source | Licence |
|---|---|---|---|
| `cyclone_blue_armour.jpg` | A blue Cyclone in its armour form, whole, standing, seen from the front and a little to its left, on white: a flat cel drawing with black ink lines. Medium blue (about `#6072ba` lit, near navy in shade) on chest, shoulders, hips, shins, boots and below the knees. Light blue upper arms (`#aec5f1`). Pale lavender-white forearms, hands, the round disc on the right forearm and the engine beside the wheel (`#bbc3e4`). Near-white thighs (`#eaeefc`). On the upper chest, two sloped ice-blue plates (`#b3cade`), each ending in a pale window with a yellow mark at its outer end. Red knee caps (`#ae4231`). Yellow (`#f2e254`) round lamps below the knees, black round them, and a yellow mark on top of the left shoulder. White helmet, large green visor (`#527153`). Right forearm: a long pale steel blade (`#d9e8ef`) with a black stripe down it. Left forearm: a pod with a dark red-brown panel on its end (`#5d3e32`) and black openings beside and below it. Behind: near-black tyres with a blue sheen, a tan block behind the head (`#d7c0a9`). Its back is not shown. The model it painted: `rand-cyclone` (#3392) | From David, 2026-12-27; where it comes from is unknown | Unknown; used as non-commercial reference |
| `royal_command_battloid_green.jpg` (in `Reference/` itself, not `mecha/`) | The Royal Command Battloid in Corg's colours, from the front, head to thighs, filling the frame before a pink cave wall: a flat cel frame with black lines. Dark green (about `#405245` lit, near black in shade) on the collar band under the shells, body, arms, thighs, head crest and the two tall tips behind the shoulders. Orange (`#d9793d`) on the big shoulder shells, the chest pods and the ring round the eye; the pods' long slots a darker orange-brown (`#73321a`), with two short dark strokes above each. One round blue eye (`#4a87d4`) with a dark upright bar down its middle. The long pointed plate from collar to waist is near-black navy (`#151722`) with one long bent shine of lilac (`#7c93d6`). Pale lilac-grey (`#857c97`) at the shoulder joints and wrists. White and pale-mint shines on shells, collar and thighs are light, not paint. Shins, back and cannon are not in it | A frame of the show, supplied by David (#3429), episode not known | Copyrighted series still, used as non-commercial reference |

### effects

| File | Shows | Source | Licence |
|---|---|---|---|
| `invid_discs.jpg` | Invid shots: white-hot flat discs with a pink halo, in pairs, over a ruined tower. A low view up at a mecha on an overgrown ruin against a deep blue sky, about a dozen discs round it. Each is a flat, thin, solid ellipse seen nearly edge-on, four to six times as long as it is thick, its ends slightly pointed; white almost to the edge, then a thin soft pink glow. Left and right pairs, spread wide, each tilted a little outward; far ones slivers, near ones huge. No trail, outline or sparks | A series still supplied by David, episode not known | Copyrighted series still, used as non-commercial reference |
| `invid_scout_flight.jpg` | Invid Scouts in flight: a white-hot ball with a pink glow at the back, grey legs straight behind. A swarm seen from in front and a little above. One ball each at the middle of the back edge, about a third of the body's width, its top half showing over the shell; no flame, trail or sparks. Body level, claws tucked low under the nose, their salmon sides showing | A series still supplied by David, episode not known | Copyrighted series still, used as non-commercial reference |

## Notes

- The pictures are resized to 1024 px or less and re-encoded as JPEG. David's
  full-size originals stay in his own collection.
