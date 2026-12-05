# Cut list

Everything deliberately cut, deferred, or shipped disabled — with the reason.

Two jobs. It is the **post-launch content backlog**, and it is the **evidence of
scope discipline**: without it, cutting well looks identical to never having had
the idea. On the previous project the cut list existed only in David's head,
which made months of good scope decisions invisible in the retrospective.

**Agents: append here whenever you cut something, defer it, or ship it
disabled.** Do not ask first — recording a cut is not the same as making one,
and an unrecorded cut is the thing we are trying to prevent. Add a line, keep it
short, and say *why* rather than *what*.

| Date | Cut | Why | Revisit? |
|---|---|---|---|
| 2026-12-04 | Native desktop and mobile builds | The browser is the point — a friend clicks a link and plays. Native builds reintroduce installs and store review, the category that consumed ~25% of PocketSquire. | No |

## Status key

- **No** — settled, do not reopen without a `Needs David` card.
- **Later** — wanted, out of appetite for now. Genuine backlog.
- **If it earns it** — would need evidence from play, not from planning.
| 2026-12-04 | Weapons, missiles, attacks and damage | Out of the thin slice by David's explicit call. The slice exists to prove look, feel and control response; combat would add scope without testing any of that. | Later |
| 2026-12-04 | Battloid and Guardian transformation | Wanted ("eventually"), but the slice only needs fighter mode to answer the feel question. | Later |
| 2026-12-04 | Destructible environments / voxels | Only matters for city combat, which the slice does not contain. David also doubts voxels suit the cartoon look. | If it earns it |
| 2026-12-04 | A real interior beyond the hull breach | Beat 7 becomes a trigger plane and a cut to black. Keeps the only modelling task off the slice's critical path. Costs the beat its arrival; revisit if the ending reads as abrupt in play. | Later |
| 2026-12-04 | KTX2/Basis texture compression in the asset pipeline | Every encoder path needs an external binary (`toktx`, `basis_universal`) or a browser-only WASM package, and the pipeline's no-external-binaries rule exists so it runs on a fresh clone and in CI. WebP already took textures from the dominant cost to a minor one (the remaining 69 MB is geometry), and KTX2's real win is GPU memory, which the 10 MB file budget does not measure. A future attempt should start from `ktx2-encoder`. | If it earns it |
