# pilot-trellis — the on-foot pilot (#649)

David's own pilot, generated with TRELLIS from his reference images and
cleaned up into named parts (`pilot_turnaround_08_console.glb`, version 08 of
his turnaround). An original generic UN Spacy-style pilot, not a canon
character: helmet on, visor down.

`pilot.glb` is what the asset pipeline reads. It is generated from the
turnaround by `tools/pilot/rig.ts`:

    npx tsx tools/pilot/rig.ts

| Fact | `pilot_turnaround_08_console.glb` | `pilot.glb` |
|---|---|---|
| Triangles | 40,710 in 93 parts | about 12,800 in one primitive |
| Textures | 18, one material a part | one 1024 atlas |
| Rig | none | one skin, the on-foot rig's 23 joints, no clips |
| Pose | standing, arms hanging, feet apart | bound in that pose; the joints' rest is the rig's T-pose |
| Frame | metres, +Y up, facing +Z, its left on +X, 1.80 m tall | the same |

The skeleton is `src/core/onfoot/pilotRig` PILOT_REST for the legs and spine,
so the rig's feet-on-the-floor solve and its strides hold to the millimetre,
and the model's own (shorter) arms. Each part is weighted to the joints it
belongs to (`tools/pilot/weights.ts`): the helmet to the head, the console and
pack to the chest, the sleeves, gauntlets and gloves along the arm, the
trouser legs, greaves and boots along the leg, the suit along the spine and,
below the belt, its own side's thigh.

`npx tsx tools/pilot/poses.ts <dir>` writes copies standing in the rig's
poses (idle, walk, run, kneel, crouch-walk, jump, fall) for a look in any
glTF viewer.
