# 0008 — Which quality rung each model ships at

**Date:** 2026-12-05
**Status:** **Decided, 2026-12-06.** Every model ships at the rung it shipped at
when this was written. Board card `task-1796516779050-0`, now issue #1, split
into one card per model.

## Outcome

| Model | Picked | Card |
|---|---|---|
| VF-1 Veritech (hero) | **tris-90000** (147,118 triangles, 2,546,525 bytes) | #42, A |
| Queadluun-Rau | **tris-40000** (39,774 triangles, 3,096,805 bytes) | #46, B |
| SDF-1 Macross | **tex-1024** (1,021,169 bytes) | #47, C |
| VF-1 fallback | shipping (only rung) | — |

No setting in `tools/assets/config.ts` changed, so `public/assets/` did not
either. The comparison page, its candidates, its builder and the card-image
tool that screenshotted it were then deleted (#13): `public/compare/`,
`public/compare.html`, `src/compare/`, `tools/assets/compare/`,
`tools/autonomy/card-image.ts` and the `assets:compare` script. The decoder copy
it used to perform moved into `npm run assets`, and `assets:verify` now covers
`public/decoders/` too. Everything below is the record as it stood before the
verdicts; the "how to look" instructions no longer work.

This is the decision the `asset-pipeline` branch was built to enable. Everything
else on that branch is machinery; this is the output.

---

## The question

Each of the four models can be processed at several settings. The pipeline builds
every setting as a separate candidate so they can be compared side by side under
identical lighting. One per model ships.

**How to look:** `npm run preview`, then `http://localhost:4173/compare/`. One
row per model, one cell per rung, the cell badged **SHIPS TODAY** being what the
committed build serves right now.

The deviation markers — which show where a rung departs most from the source —
are off by default behind a toggle. They were wireframe cubes, and because
Babylon draws triangle edges, every box face carried a diagonal, so a cluster of
them read as shattered geometry. They are billboarded rings now.

## The options, measured

| Model | Rung | Bytes | Triangles | Delta vs. shipping |
|---|---|---|---|---|
| VF-1 Veritech (hero) | tris-1000 | 2,461,212 | 132,574 | −85,313 |
| | **tris-90000** | **2,546,525** | **147,118** | ships today |
| | tris-150000 | 2,715,806 | 175,803 | +169,281 |
| | tris-source | 2,947,973 | 231,189 | +401,448 |
| Queadluun-Rau | tris-10000 | 1,022,183 | 12,512 | −2,074,622 |
| | **tris-40000** | **3,096,805** | **39,774** | ships today |
| | tris-120000 | 8,006,082 | 119,994 | +4,909,277 |
| SDF-1 Macross | tex-256 | 868,975 | 10,454 | −152,194 |
| | tex-512 | 909,695 | 10,454 | −111,474 |
| | **tex-1024** | **1,021,169** | **10,454** | ships today |
| VF-1 fallback | **shipping** | **977,370** | 19,669 | only rung |

The four shipping rungs total exactly **7,641,869** bytes against a
**10,000,000** byte budget: **2,358,131 bytes of headroom**.

Not counted in that figure: `public/decoders/` is 801,717 bytes, of which about
251 KB of Draco decoder must load before the hero draws at all. The budget
measures geometry and textures, not bytes over the wire.

## Recommendation

**Keep all four where they are, with one exception to consider.**

The exception is the hero. `tris-source` — no simplification whatsoever — costs
401,448 more bytes and still leaves 1,956,683 of headroom. If the hero looks
better unsimplified, it is simply available. I am not pre-picking it because
231,189 triangles is a frame-rate question as much as a byte question, and the
flight core is where that gets felt rather than measured.

The Queadluun-Rau's top rung is the only option that does not fit:
`tris-120000` needs 4,909,277 bytes against 2,358,131 of headroom. It is on the
page to show what is being given up, not because it can be chosen as things
stand. Taking it means finding bytes elsewhere, and the cheapest unclaimed ones
are the SDF-1's — see board card `task-1796496338880-7`.

## What is measured, and what is not

On the hero, the worst-deviating part deviates by **exactly the same amount** at
90,000 and at 150,000 triangles: p95 0.428% of model length, identical to the
last digit. The extra triangles improve the parts behind the worst case, not the
worst case itself. Why the simplifier stops there is not established — three
experiments (error ceiling, pre-welding, join-by-material) each failed to move
it, and the limiter appears to be attribute seams inside each part rather than
any simplifier setting.

So: the byte differences between the hero's rungs are exact, and the quality
differences may be considerably smaller than the byte differences imply. The
comparison page exists because this is the point at which measurement stops
being able to answer the question. Per `CONSTITUTION.md` §6, a felt verdict
outranks a measured one.

## Cost of changing a rung later

One line in `tools/assets/config.ts`, then `npm run assets`. Nothing about this
decision is expensive to reverse, which is why it was right to build every
candidate rather than argue about which to build.
