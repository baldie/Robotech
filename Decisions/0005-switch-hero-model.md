# 0005 — Switch the hero Veritech

**Status:** decided · **Date:** 2026-12-04 · **Raised by:** David ·
**Supersedes:** the Veritech choice in `Decisions/0004`

## Decision

The hero Veritech becomes **"VF-1 Super Valkyrie Strike — Custom Heavy Arms"
by cho3dman** (`assets/source/vermillion`), replacing Crusty Bread's armoured
VF-1 (`assets/source/veritech`).

Crusty Bread's model is kept. It is 1 MB and 19.7k triangles and makes a
genuinely useful lightweight fallback if the new one cannot be made to fit the
download budget.

## Why

`0004` picked an untextured model, and inspection after download found it has
UVs but one material, no texture and no base colour — it renders as a single
flat object. A monochrome hero mecha filling the screen for the whole slice
defeats what the slice is for. That was a live problem, not a future one.

The replacement fixes it and closes a second gap `0004` recorded: no Guardian
or Battloid asset existed, so transformation would have needed sourcing from
scratch. This model carries the transformation.

| | cho3dman (chosen) | Crusty Bread (kept as fallback) |
|---|---|---|
| Triangles | 231,189 | 19,669 |
| Textures | 29 images, 47 materials | none |
| Animations | 2 clips | none |
| On disk | 69 MB | 1 MB |
| Subject | Roy Focker's Super Valkyrie, fast-pack and heavy arms | Armoured VF-1 |

## What inspection found

**It is not really a skinned mesh.** Of 201 primitives, **200 are unweighted**
and one is skinned — and that one is 100% rigidly weighted, every sampled
vertex bound to a single joint at weight 1.0. The transformation is mechanical
node animation: translation, rotation and scale channels on 87 nodes.

This was the condition the switch depended on. Decimating a blend-skinned mesh
wrecks its deformation; decimating rigid parts cannot, because there is no
deformation. Each of the 201 parts can be reduced independently and safely.

**Two animation clips, not three.**

| Clip | Length | Channels | Nodes |
|---|---|---|---|
| `__ActionLegGERWALKgunner` | 16.79 s | 248 | 87 |
| `ActionLegs` | 1.67 s | 25 | 11 |

David read three transitions in the viewer — gear down to up, up to Guardian,
Guardian to Battloid. That is consistent with what is here: the long clip is
almost certainly those phases laid out along one 16.79 s timeline, and the
short one is the landing gear. **Discrete transitions are therefore sub-ranges
of a clip, not separate clips** — which is easier to drive, not harder, since
a phase can be played, held, or reversed by time range.

## Consequences

**69 MB against a 10 MB slice budget, and 50 MB of that is textures** — 29
images including a 7.1 MB normal map. Two things make this less alarming than
it looks:

- **Cel shading does not want most of these maps.** Flat colour ramps need
  base colour; metallic-roughness is irrelevant to the look and most normal
  maps are close to it. Dropping them is a saving the art direction wants
  anyway, not a compromise forced by budget.
- **The slice has no transformation**, so the model can be baked to its fighter
  pose and its 201 parts merged by material into a handful of meshes. That
  turns ~201 draw calls into a few, and the full rig is restored later by using
  the unbaked source. The budget and the draw calls both improve for the same
  reason: the slice needs less of this model than the game eventually will.

**The temptation now sitting in the repo.** The transformation asset exists.
Transformation is still cut from the slice (`CutList.md`) and the slice still
only needs it to fly. Scope creep with a very convincing disguise.
