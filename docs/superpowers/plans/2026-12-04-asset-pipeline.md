# Asset Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One checked-in command, `npm run assets`, that turns 110 MB of raw Sketchfab downloads into web-ready glTF under the slice's 10 MB budget, reproducibly, and produces a side-by-side comparison page so David picks quality thresholds in a single look.

**Architecture:** A Node/TypeScript pipeline built on `@gltf-transform/core` and `@gltf-transform/functions`, run with `tsx`. Reads a per-model config, applies composable stages (prune, resize, texture-compress, weld, simplify, join, geometry-compress, scale-normalise), runs automated sanity checks on every output, and writes a manifest recording what was built from what at which settings. Each model emits two variants: `slice` (baked fighter pose, joined, minimal maps) and `rig` (animations and parts intact).

**Tech Stack:** TypeScript, Node 22, `@gltf-transform/core|functions|extensions` 4.5.1, `sharp` for texture resampling, `vitest`, Babylon.js (comparison page only).

**Spec:** `docs/superpowers/specs/2026-12-04-thin-slice-design.md`

## Global Constraints

- Node `>=22.0.0 <23.0.0`, `engine-strict=true`. A version mismatch must fail the build, not warn.
- **No external binaries.** No Blender, no `toktx`. Everything installs from npm so the pipeline runs in CI and on a fresh clone.
- Pipeline code lives in `tools/`, never `src/core` — `src/core` stays engine-free and is game logic only (`Decisions/0002`).
- Source assets in `assets/source/` are read-only inputs. The pipeline never writes there.
- Processed output goes to `public/assets/`, which Vite serves at the site root.
- Total processed output for the slice: **under 10 MB**.
- All four source models are CC-BY-4.0. Every processed output keeps its author's verbatim credit reachable — see `CREDITS.md`.
- LF line endings; `.md` and `Robotech.kanban.md` are excluded from Prettier.
- Measured source facts the config starts from: hero `vermillion` 231,189 tris / 201 primitives / 29 images / 69 MB; `sdf1` 10,454 tris / 59 images / 7.9 MB; `meltrandi` 473,542 tris / 3 images / 33 MB; `veritech` 19,669 tris / 0 images / 1 MB.

## Review Focus

Five failure modes the spec implies that no task's happy path exercises. Each has a test added to the task that owns the code.

1. **A source model with zero textures.** `veritech` has no images at all. Texture stages must no-op, not divide by zero or emit an empty KTX2. — Task 2.
2. **Animation silently dropped.** `simplify`, `join` and `weld` can invalidate or discard animation channels. The `rig` variant must keep all 273 channels across both clips, or the transformation is lost and nobody notices until it is needed. — Task 4.
3. **Output that `gltf-transform` validates but a browser cannot load.** KTX2/Basis and Draco both need runtime decoder support. Validating with the same library that wrote the file proves nothing about Babylon. — Task 6.
4. **Non-deterministic output.** If a re-run produces different bytes from identical input, every pipeline run churns `git` and the manifest lies. — Task 1.
5. **A model already under budget.** `veritech` is 1 MB. Aggressive settings would degrade it for no gain; the pipeline must leave it alone when it already passes. — Task 7.

---

## File Structure

| File | Responsibility |
|---|---|
| `tools/assets/run.ts` | CLI entry. Parses args, loads config, runs models, writes manifest, prints a report. |
| `tools/assets/config.ts` | `ModelConfig` / `VariantConfig` types and the per-model settings for all four models. The only file David's threshold answers edit. |
| `tools/assets/stages.ts` | Each transform as a pure-ish async function over a `Document`. |
| `tools/assets/scale.ts` | Real-world scale normalisation and pivot placement. |
| `tools/assets/sanity.ts` | Automated checks over an output `Document`. Returns findings; never throws on a judgment call. |
| `tools/assets/manifest.ts` | `Manifest` type, writer, and content hashing. |
| `tools/assets/compare/build.ts` | Emits the side-by-side comparison page and its data. |
| `public/compare.html` | The page David opens. Babylon, dev-only, not linked from the game. |
| `vitest.config.ts` | Modify: add `tools/**/*.test.ts` to `include`. |
| `package.json` | Modify: `assets`, `assets:compare` scripts; `tsx`, `@gltf-transform/*`, `sharp` devDependencies. |

---

### Task 1: Pipeline skeleton, config and manifest

**Files:**
- Create: `tools/assets/config.ts`, `tools/assets/manifest.ts`, `tools/assets/run.ts`
- Create: `tools/assets/manifest.test.ts`, `tools/assets/run.test.ts`
- Modify: `vitest.config.ts`, `package.json`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `type VariantName = 'slice' | 'rig'`
  - `interface VariantConfig { targetTriangles: number | null; maxTextureSize: number; keepMaps: MapKind[]; join: boolean; bakePose: boolean; compress: 'draco' | 'meshopt' | 'none' }`
  - `type MapKind = 'baseColor' | 'normal' | 'metallicRoughness' | 'emissive' | 'occlusion'`
  - `interface ModelConfig { id: string; source: string; realWorldLength: number | null; variants: Partial<Record<VariantName, VariantConfig>> }`
  - `const MODELS: ModelConfig[]`
  - `interface ManifestEntry { id: string; variant: VariantName; source: string; sourceHash: string; outputs: string[]; bytes: number; triangles: number; primitives: number; images: number; settings: VariantConfig }`
  - `function writeManifest(entries: ManifestEntry[], path: string): Promise<void>`
  - `function hashFile(path: string): Promise<string>` — sha256 hex, first 16 chars
  - `async function runPipeline(opts: { models?: string[]; outDir: string }): Promise<ManifestEntry[]>`

- [ ] **Step 1: Add dependencies and scripts**

`npm install -D tsx @gltf-transform/core@4.5.1 @gltf-transform/functions@4.5.1 @gltf-transform/extensions@4.5.1 sharp`

Add to `package.json` scripts: `"assets": "tsx tools/assets/run.ts"` and `"assets:compare": "tsx tools/assets/compare/build.ts"`.

- [ ] **Step 2: Add `tools/**/*.test.ts` to `vitest.config.ts` include**

- [ ] **Step 3: Write the failing tests**

```ts
// tools/assets/manifest.test.ts
describe('manifest', () => {
  it('hashes a file to a stable 16-char hex digest', async () => { /* same bytes -> same hash, twice */ });
  it('writes entries sorted by id then variant', async () => { /* key order is deterministic */ });
});

// tools/assets/run.test.ts
describe('runPipeline', () => {
  it('produces byte-identical output across two consecutive runs', async () => {
    // Review Focus 4. Run twice into separate dirs, compare sha256 of every emitted file.
  });
  it('emits one manifest entry per configured variant', async () => { /* MODELS x variants */ });
  it('restricts work to the ids given in opts.models', async () => { /* ['sdf1'] -> only sdf1 */ });
});
```

- [ ] **Step 4: Run tests to verify they fail**

Run: `npx vitest run tools/assets` — Expected: FAIL, modules not found.

- [ ] **Step 5: Implement `config.ts`**

Seed `MODELS` with all four ids and their source paths. Starting values, to be replaced by David's answers in Task 7: hero `slice` 90,000 triangles / 1024 px / `['baseColor']` / join true / bake true / draco; hero `rig` null triangles / 1024 px / `['baseColor','normal']` / join false / bake false / meshopt; `sdf1` 1024 px, no triangle target; `meltrandi` 40,000 triangles, 1024 px; `veritech` no targets. `realWorldLength` null for all — Task 5 fills it.

- [ ] **Step 6: Implement `manifest.ts` and `run.ts`**

`run.ts` at this task only reads each source, writes it unchanged to `public/assets/<id>/<variant>/`, and records a manifest entry. Stages arrive in later tasks. Determinism: sort every collection before writing, and do not put timestamps in the manifest.

- [ ] **Step 7: Run tests to verify they pass**

Run: `npx vitest run tools/assets` — Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add tools/assets package.json package-lock.json vitest.config.ts
git commit -m "feat(assets): pipeline skeleton with deterministic manifest"
```

---

### Task 2: Texture stage

**Files:**
- Create: `tools/assets/stages.ts`, `tools/assets/stages.textures.test.ts`
- Modify: `tools/assets/run.ts`

**Interfaces:**
- Consumes: `VariantConfig`, `MapKind` from Task 1.
- Produces:
  - `async function pruneMaps(doc: Document, keep: MapKind[]): Promise<void>` — removes texture slots not in `keep` and drops textures left unreferenced.
  - `async function resizeTextures(doc: Document, maxSize: number): Promise<void>` — longest edge clamped to `maxSize`, aspect preserved, powers of two, via `sharp`.
  - `async function compressTextures(doc: Document, mode: 'etc1s' | 'uastc' | 'none'): Promise<void>`

- [ ] **Step 1: Write the failing tests**

```ts
describe('pruneMaps', () => {
  it('drops metallicRoughness when keep is baseColor only', async () => { /* no MR texture remains */ });
  it('removes textures left unreferenced after pruning', async () => { /* doc.getRoot().listTextures() shrinks */ });
  it('does nothing to a document with no textures', async () => {
    // Review Focus 1. veritech has zero images. Must not throw; texture count stays 0.
  });
});
describe('resizeTextures', () => {
  it('clamps the longest edge to maxSize and preserves aspect ratio', async () => { /* 4096x2048 @1024 -> 1024x512 */ });
  it('leaves a texture already under maxSize untouched', async () => { /* identical bytes */ });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tools/assets/stages.textures.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement the three functions in `stages.ts`**

Use `@gltf-transform/functions`' `prune` for unreferenced cleanup and `textureCompress` with `sharp` for resize/recompress; `toktx`-free KTX2 via the library's `etc1s`/`uastc` bindings.

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Wire the stage into `run.ts` and run the real pipeline**

Run: `npm run assets` — Expected: `public/assets/` total shrinks from 110 MB. Record the number in the commit message.

- [ ] **Step 6: Commit**

```bash
git add tools/assets
git commit -m "feat(assets): prune, resize and compress textures"
```

---

### Task 3: Geometry stage

**Files:**
- Modify: `tools/assets/stages.ts`, `tools/assets/run.ts`
- Create: `tools/assets/stages.geometry.test.ts`

**Interfaces:**
- Produces:
  - `async function weldVertices(doc: Document): Promise<void>`
  - `async function simplifyTo(doc: Document, targetTriangles: number): Promise<{ before: number; after: number }>` — proportional per-primitive reduction, so a 201-part model keeps its part proportions.
  - `async function compressGeometry(doc: Document, mode: 'draco' | 'meshopt' | 'none'): Promise<void>`
  - `function countTriangles(doc: Document): number`
  - `function countPrimitives(doc: Document): number`

- [ ] **Step 1: Write the failing tests**

```ts
describe('simplifyTo', () => {
  it('reduces total triangles to within 10% of the target', async () => { /* meltrandi 473542 -> 40000 +/- 10% */ });
  it('reduces every primitive proportionally rather than collapsing small parts', async () => {
    // A 201-part model must still have 201 primitives afterwards.
  });
  it('keeps the bounding box within 2% of the source', async () => { /* catches collapse */ });
  it('is a no-op when the model is already under target', async () => { /* Review Focus 5 */ });
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement in `stages.ts`**

`simplify` from `@gltf-transform/functions`, backed by `meshoptimizer`. Weld before simplifying — meshoptimizer needs shared vertices to collapse anything. Set `error` low and drive the ratio from the measured triangle count.

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add tools/assets
git commit -m "feat(assets): weld, simplify and compress geometry"
```

---

### Task 4: Variants — bake and join

**Files:**
- Modify: `tools/assets/stages.ts`, `tools/assets/run.ts`
- Create: `tools/assets/stages.variants.test.ts`

**Interfaces:**
- Produces:
  - `async function bakeToRestPose(doc: Document): Promise<void>` — applies node transforms, removes animations and the skin.
  - `async function joinByMaterial(doc: Document): Promise<{ before: number; after: number }>`
  - `function countAnimationChannels(doc: Document): number`

- [ ] **Step 1: Write the failing tests**

```ts
describe('slice variant', () => {
  it('reduces the hero from 201 primitives to fewer than 60', async () => { /* joinByMaterial */ });
  it('removes all animations', async () => { /* countAnimationChannels === 0 */ });
});
describe('rig variant', () => {
  it('preserves every animation channel', async () => {
    // Review Focus 2. Source has 2 clips, 248 + 25 = 273 channels. All must survive
    // weld, simplify and meshopt.
  });
  it('preserves both clip names', async () => { /* __ActionLegGERWALKgunner, ActionLegs */ });
  it('preserves the skin and its 90 joints', async () => {});
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement the two functions**

`join` from `@gltf-transform/functions` for the slice variant. For `bakeToRestPose`, apply each node's local transform into its mesh and clear animations — but only when `join` is also set, since joining animated nodes destroys the rig.

- [ ] **Step 4: Run tests to verify they pass**

- [ ] **Step 5: Commit**

```bash
git add tools/assets
git commit -m "feat(assets): slice and rig variants"
```

---

### Task 5: Scale normalisation

**Files:**
- Create: `tools/assets/scale.ts`, `tools/assets/scale.test.ts`
- Modify: `tools/assets/config.ts`, `Canon.md`

**Interfaces:**
- Produces:
  - `function measureLongestAxis(doc: Document): number`
  - `async function normaliseScale(doc: Document, realWorldLength: number): Promise<number>` — returns the applied factor.
  - `async function centrePivot(doc: Document, mode: 'centre' | 'base'): Promise<void>`

- [ ] **Step 1: Establish the canonical lengths**

Research the SDF-1's and the VF-1's canonical lengths, record both in `Canon.md` with their sources, and put them in `config.ts` as `realWorldLength`. Without this, "the SDF-1 is enormous" is a number somebody guessed — and `CONSTITUTION.md` §5 requires real Robotech facts be right.

- [ ] **Step 2: Write the failing tests**

```ts
describe('normaliseScale', () => {
  it('scales a model so its longest axis equals the given length', async () => { /* within 0.1% */ });
  it('reports the factor it applied', async () => {});
  it('leaves the Veritech correctly tiny against the SDF-1', async () => {
    // Both normalised, ratio of longest axes matches the ratio of canonical lengths.
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

- [ ] **Step 4: Implement `scale.ts` and wire into `run.ts`**

- [ ] **Step 5: Run tests to verify they pass**

- [ ] **Step 6: Commit**

```bash
git add tools/assets Canon.md
git commit -m "feat(assets): normalise models to canonical scale"
```

---

### Task 6: Automated sanity checks

**Files:**
- Create: `tools/assets/sanity.ts`, `tools/assets/sanity.test.ts`
- Modify: `tools/assets/run.ts`

**Interfaces:**
- Produces:
  - `type Severity = 'fail' | 'warn'`
  - `interface Finding { severity: Severity; check: string; detail: string }`
  - `function checkOutput(doc: Document, cfg: VariantConfig, source: { triangles: number; bounds: [number,number,number] }): Finding[]`
  - `async function checkLoadsInBabylon(path: string): Promise<Finding[]>`

These are the checks that let an agent take the work as far as it goes before David looks — `CONSTITUTION.md` §7. They catch what is *broken*, never what is *ugly*.

- [ ] **Step 1: Write the failing tests**

```ts
describe('checkOutput', () => {
  it('fails when the bounding box differs from source by more than 5%', () => { /* collapsed geometry */ });
  it('fails on any non-finite vertex position', () => {});
  it('fails when a material references a texture that no longer exists', () => {});
  it('fails when triangles exceed the configured target by more than 10%', () => {});
  it('warns when a mesh has zero triangles after simplification', () => {});
});
describe('checkLoadsInBabylon', () => {
  it('fails on a Draco-compressed file when the decoder is unavailable', async () => {
    // Review Focus 3. gltf-transform validating its own output proves nothing
    // about the runtime. Load through Babylon's NullEngine.
  });
  it('passes on a well-formed processed asset', async () => {});
});
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implement `sanity.ts`**

Use Babylon's `NullEngine` plus `@babylonjs/loaders` for the runtime load check — it runs headless in vitest, no GPU.

- [ ] **Step 4: Make `run.ts` fail the command on any `fail` finding, and print `warn` findings**

- [ ] **Step 5: Run tests to verify they pass**

- [ ] **Step 6: Commit**

```bash
git add tools/assets
git commit -m "feat(assets): sanity-check every processed output"
```

---

### Task 7: Comparison page

**Files:**
- Create: `tools/assets/compare/build.ts`, `public/compare.html`, `tools/assets/compare/build.test.ts`

**Interfaces:**
- Consumes: `ManifestEntry` from Task 1, `MODELS` from `config.ts`.
- Produces:
  - `interface Candidate { id: string; label: string; path: string; triangles: number; bytes: number; settings: VariantConfig }`
  - `async function buildCandidates(model: ModelConfig, ladder: VariantConfig[]): Promise<Candidate[]>`
  - `const QUALITY_LADDER: Record<string, VariantConfig[]>` — three or four settings per model, bracketing the starting values.

This is the deliverable David actually opens. One URL, each model at several settings side by side, triangle counts and byte sizes attached, synchronised cameras.

- [ ] **Step 1: Write the failing test**

```ts
describe('buildCandidates', () => {
  it('produces one candidate per ladder rung', async () => {});
  it('skips a model already under budget at its loosest rung', async () => {
    // Review Focus 5. veritech is 1 MB; do not generate four degraded copies of it.
  });
  it('records real measured triangles and bytes, not the configured target', async () => {});
});
```

- [ ] **Step 2: Run test to verify it fails**

- [ ] **Step 3: Implement `build.ts` and `public/compare.html`**

The page: one row per model, one Babylon canvas per candidate, cameras locked together so rotating one rotates all, labels showing triangles and KB, and a toggle between lit and flat-shaded so the silhouette can be judged separately from the material.

- [ ] **Step 4: Run test to verify it passes**

- [ ] **Step 5: Build the candidates and verify the page renders**

Run: `npm run assets:compare && npm run dev`, open `/compare.html`.

- [ ] **Step 6: Commit**

```bash
git add tools/assets public/compare.html
git commit -m "feat(assets): side-by-side quality comparison page"
```

- [ ] **Step 7: Put it in front of David**

Deploy to a Vercel preview and send the URL. He picks a rung per model; those settings replace the starting values in `config.ts`. This is the one review round this plan needs.

---

### Task 8: Budget enforcement

**Files:**
- Modify: `tools/assets/run.ts`, `package.json`
- Create: `tools/assets/budget.test.ts`

**Interfaces:**
- Produces: `function checkBudget(entries: ManifestEntry[], limitBytes: number): Finding[]`

- [ ] **Step 1: Write the failing test**

```ts
describe('checkBudget', () => {
  it('fails when slice-variant outputs exceed 10 MB in total', () => {});
  it('ignores rig variants, which do not ship with the slice', () => {});
  it('names the largest contributors in the failure detail', () => {});
});
```

- [ ] **Step 2: Run test to verify it fails**

- [ ] **Step 3: Implement and add `assets` to the `ci` script**

- [ ] **Step 4: Run `npm run ci` and confirm it passes end to end**

- [ ] **Step 5: Commit**

```bash
git add tools/assets package.json
git commit -m "feat(assets): enforce the 10 MB slice budget in CI"
```

---

## Self-review notes

**Spec coverage.** All seven pipeline stages named in the spec map to tasks: prune (2), downscale and KTX2 (2), decimate (3), bake and join (4), geometry compression (3), scale normalisation (5), manifest (1). Sanity checks (6) and the comparison page (7) implement the §7 handover pattern. Budget (8) implements the spec's performance budget.

**Not in this plan, deliberately.** Cel shading, outlines, the flight model, input, the HUD and the seven beats are the other two plans. This one ships working software on its own: a command that produces assets, proves they load, and shows David what they look like.

**Open risk.** The hero's `slice` variant bakes node transforms and joins by material. If the model's parts rely on node hierarchy for their fighter-mode placement, baking must happen before joining or parts will land at the origin. Task 4's bounding-box check catches that, which is why Task 6's check runs on every variant and not just the rig.
