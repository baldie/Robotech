/**
 * Builds the side-by-side quality candidates the comparison page shows, and the
 * index the page reads.
 *
 * This is a **decision instrument for one person, used once** — see
 * `CONSTITUTION.md` §7. Art direction and game feel are David's channel, agents
 * are near-blind to it, and the protocol is *take it as far as you can, then
 * show him two*. So the pipeline's triangle and texture settings get built out
 * into real, loadable candidates at several quality rungs, with the numbers
 * measured rather than quoted, and put on one page he can open in a click.
 *
 * Three rulings shape what lands on disk (`Decisions/0007`):
 *
 *  - Candidates go to **`public/compare/`**, never `public/assets/`, and never
 *    into `manifest.json`. `checkBudget` sums manifest entries against the 10 MB
 *    slice budget; tens of megabytes of deliberately degraded copies in there
 *    would make that check meaningless. The page's index is a separate file.
 *  - **Candidates carry the same compression as the variant they represent.**
 *    Draco quantisation is lossy, so compression is part of what is being
 *    judged. An uncompressed candidate would answer a question nobody asked.
 *  - **A model already under budget at its loosest rung gets one candidate, not
 *    four.** See `ladderFits`.
 *
 * The stage order below is the plan's canonical one (`Decisions/0007`, F6) and
 * deliberately mirrors `processVariant` in `run.ts`. It is duplicated rather
 * than shared because `processVariant` is module-private and does three things
 * this must not — it writes to the shipping output directory, it adds a
 * `manifest.json` entry, and it runs the sanity checks against shipping
 * thresholds that degraded candidates are supposed to breach.
 */
import { realpathSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Logger } from '@gltf-transform/core';
import type { Document, NodeIO } from '@gltf-transform/core';
import { MODELS } from '../config';
import type { ModelConfig, VariantConfig } from '../config';
import { copyBrowserDecoders, DECODER_DIR, decoderUrls } from '../decoders';
import { SLICE_BUDGET_BYTES, createIO } from '../run';
import { centrePivot, normaliseScale } from '../scale';
import {
	bakeToRestPose,
	compressGeometry,
	compressTextures,
	countPrimitives,
	countTriangles,
	joinByMaterial,
	pruneMaps,
	resizeTextures,
	simplifyTo,
	weldVertices
} from '../stages';
import {
	boundsOf,
	indexSurfaces,
	longestAxisOf,
	measureDeviation,
	readPartSurfaces
} from './deviation';
import type { PartDeviation, PartSurface, Vec3 } from './deviation';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** Where candidates are written, and the path the page serves them from. */
export const COMPARE_DIR = join(REPO_ROOT, 'public/compare');

/** Companion files carried beside the glTF, matching the shipping pipeline. */
const COPY_EXTENSIONS = new Set(['.txt', '.md']);

/**
 * Transform chatter is correct behaviour being narrated; errors still print.
 * Exported so the tests silence the same way the build does, rather than
 * inventing a second answer to the same question.
 */
export const QUIET = new Logger(Logger.Verbosity.ERROR);

// ---------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------

/** One rung of one model's quality ladder, as written to disk. */
export interface Candidate {
	/** The model's id, not the candidate's. */
	id: string;
	/** The rung's name, which is also its directory under the model. */
	label: string;
	/** The written glTF, relative to the output root. */
	path: string;
	/** Triangles in the document that was written. Measured, never the target. */
	triangles: number;
	/** Every byte in the candidate's directory, licence included. */
	bytes: number;
	settings: VariantConfig;
	/** Primitives — draw calls — in the written document. */
	primitives: number;
	/** The source parts whose surface moved furthest, worst first. Empty unless asked for. */
	highlights: Highlight[];
	/**
	 * Whether the distortion measurement was asked for and ran.
	 *
	 * Without this, a measurement that failed and a measurement that was never
	 * requested both arrive as an empty list, and the page renders both as
	 * *nothing* — a silence the reader cannot tell from the deliberate silence on
	 * the non-hero rows. Absence is the worst way to report a broken check.
	 */
	distortionMeasured: boolean;
}

/** A source part worth looking at, with where to look in the candidate's own frame. */
export interface Highlight extends PartDeviation {
	/** Part centre in the candidate's final, scaled, pivoted frame — metres. */
	marker: Vec3;
	/** Part half-diagonal in that same frame — metres. */
	markerRadius: number;
	/**
	 * Part half-extent per axis in that same frame — metres.
	 *
	 * What the page sizes a marker from. Scale only: `place` carries no
	 * rotation, so an axis-aligned box in the source frame is still axis-aligned
	 * here.
	 */
	markerHalfExtents: Vec3;
}

export interface BuildOptions {
	/** Defaults to `public/compare`. */
	outDir?: string;
	/**
	 * A model whose source is this size or smaller gets its loosest rung only.
	 * Defaults to an equal share of the slice budget across the slice variants.
	 */
	budgetBytes?: number;
	/** How many worst-distorted parts to record per candidate. 0 skips the measurement. */
	highlights?: number;
}

/**
 * An equal share of the 10 MB slice budget, one share per slice variant —
 * 2,500,000 bytes for the four models in the set.
 *
 * This is the line `ladderFits` reads. It is not a claim that each model *may*
 * spend a quarter of the budget; it is the size below which there is no
 * trade-off left to show, which is what Ruling 4 is about.
 */
export const LADDER_BUDGET_BYTES = Math.floor(
	SLICE_BUDGET_BYTES / MODELS.filter((m) => m.variants.slice).length
);

/**
 * How loose a rung is — larger is better-looking. Used to order the ladder and
 * to find its loosest rung, so neither depends on how the ladder was written
 * down.
 */
const quality = (s: VariantConfig): [number, number] => [
	s.targetTriangles ?? Infinity,
	s.maxTextureSize
];

const looser = (a: VariantConfig, b: VariantConfig): number => {
	const [at, ax] = quality(a);
	const [bt, bx] = quality(b);
	return at - bt || ax - bx;
};

/** Values of one setting across the ladder, as a set. */
const spread = <K extends keyof VariantConfig>(ladder: readonly VariantConfig[], key: K) =>
	new Set(ladder.map((s) => s[key]));

/**
 * Which dimension a ladder varies. A ladder that varies neither has one rung and
 * exists to show the model at its shipping settings.
 *
 * `CONSTITUTION.md` §4 — *cut variety, not volume* — is why each ladder varies
 * one dimension only: the hero is 231,189 source triangles, so triangles are the
 * live question; the SDF-1 is 10,454 triangles behind 59 images, so textures
 * are. Varying the other costs real work for no felt difference.
 */
export function ladderDimension(
	ladder: readonly VariantConfig[]
): 'triangles' | 'textures' | 'none' {
	if (spread(ladder, 'targetTriangles').size > 1) return 'triangles';
	if (spread(ladder, 'maxTextureSize').size > 1) return 'textures';
	return 'none';
}

/**
 * A rung's name, and its directory. Derived from the settings rather than from a
 * table of names, so a label can never drift from the rung it sits on.
 */
export function rungLabel(settings: VariantConfig, ladder: readonly VariantConfig[]): string {
	switch (ladderDimension(ladder)) {
		case 'triangles':
			return settings.targetTriangles === null ? 'tris-source' : `tris-${settings.targetTriangles}`;
		case 'textures':
			return `tex-${settings.maxTextureSize}`;
		default:
			return 'shipping';
	}
}

/** What the page prints under the rung's name. */
export function rungCaption(settings: VariantConfig, ladder: readonly VariantConfig[]): string {
	switch (ladderDimension(ladder)) {
		case 'triangles':
			return settings.targetTriangles === null
				? 'no simplification'
				: `asked for ${settings.targetTriangles.toLocaleString('en-GB')}`;
		case 'textures':
			return `textures capped at ${settings.maxTextureSize} px`;
		default:
			return 'shipping settings';
	}
}

/** Every byte of a model's source directory — the glTF, its buffers and its images. */
export async function sourceBytes(model: ModelConfig): Promise<number> {
	return directoryBytes(dirname(join(REPO_ROOT, model.source)));
}

async function directoryBytes(dir: string): Promise<number> {
	let total = 0;
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) total += await directoryBytes(path);
		else total += (await stat(path)).size;
	}
	return total;
}

/**
 * Whether a model is small enough that its whole ladder is pointless.
 *
 * Ruling 4: *"if a model is already under budget at its loosest rung, generate
 * one candidate, not four"*, justified in the brief by **"veritech is ~1 MB of
 * source"**. Source size is what this reads, for two reasons. It is decidable
 * before any work is done, so a skipped rung costs nothing rather than being
 * built and discarded. And it separates the two small models by a wide margin
 * instead of a coin toss: veritech's source is 1.1 MB and the SDF-1's is 7.9 MB,
 * which the 2.5 MB line splits with 2.3x of room below it and 3.2x above. Their
 * *processed* sizes are 977 KB and 1,021 KB — 4% apart — so a line drawn there
 * would have decided the question by rounding.
 */
export async function ladderFits(model: ModelConfig, budgetBytes: number): Promise<boolean> {
	return (await sourceBytes(model)) <= budgetBytes;
}

/**
 * Builds one candidate per ladder rung, writing each to
 * `<outDir>/<model>/<rung>/`.
 *
 * Returns them ordered worst-looking first, which is the order the page shows:
 * the question David is being asked is *how far down can this go*, and that
 * reads better ascending.
 */
export async function buildCandidates(
	model: ModelConfig,
	ladder: VariantConfig[],
	opts: BuildOptions = {}
): Promise<Candidate[]> {
	if (ladder.length === 0) return [];
	const outDir = opts.outDir ?? COMPARE_DIR;
	const budgetBytes = opts.budgetBytes ?? LADDER_BUDGET_BYTES;
	const ordered = [...ladder].sort(looser);
	const loosest = ordered[ordered.length - 1]!;
	const wanted = (await ladderFits(model, budgetBytes)) ? [loosest] : ordered;

	const io = await createIO();
	const out: Candidate[] = [];
	for (const settings of wanted) {
		out.push(
			await buildOne(io, model, settings, rungLabel(settings, ladder), outDir, opts.highlights ?? 0)
		);
	}
	return out;
}

async function buildOne(
	io: NodeIO,
	model: ModelConfig,
	settings: VariantConfig,
	label: string,
	outDir: string,
	highlightCount: number
): Promise<Candidate> {
	const sourcePath = join(REPO_ROOT, model.source);
	const sourceDir = dirname(sourcePath);
	const target = join(outDir, model.id, label);

	const doc = await io.read(sourcePath);
	doc.setLogger(QUIET);
	// Before any stage: bakeToRestPose and joinByMaterial destroy the part
	// identity this depends on.
	const sourceParts = highlightCount > 0 ? readPartSurfaces(doc) : [];

	await pruneMaps(doc, settings.keepMaps);
	await resizeTextures(doc, settings.maxTextureSize);
	if (settings.bakePose) {
		if (!settings.join) {
			throw new Error(`${model.id}/${label}: bakePose needs join; baking alone discards the rig`);
		}
		await bakeToRestPose(doc);
	}
	if (settings.join) await joinByMaterial(doc);
	await weldVertices(doc);
	if (settings.targetTriangles !== null) await simplifyTo(doc, settings.targetTriangles);

	// Deviation is measured here, between simplification and scaling, because
	// this is the last moment the candidate shares a coordinate frame with the
	// source: every stage so far preserves world positions, and the next two
	// deliberately move them.
	const deviations =
		highlightCount > 0 ? measureAgainstSource(sourceParts, doc, highlightCount) : [];
	const sourceFrame = boundsOf(sourceParts);

	await normaliseScale(doc, model.realWorldLength);
	await centrePivot(doc, settings.pivot);
	await compressTextures(doc, settings.textureCompress);
	await compressGeometry(doc, settings.compress, settings.positionBits);

	// Start clean so a rung renamed or retuned leaves nothing behind — but only
	// ever inside a directory this tool owns. `outDir` comes from the caller, and
	// a recursive delete down the wrong path is not a mistake you get to make
	// twice.
	assertDeletable(target);
	await rm(target, { recursive: true, force: true });
	await mkdir(target, { recursive: true });
	const written = join(target, basename(sourcePath));
	await io.write(written, doc);

	// A degraded copy is still a derivative work, so the CC-BY credit travels
	// with it exactly as it does for shipping output.
	for (const entry of await readdir(sourceDir, { withFileTypes: true })) {
		if (entry.isFile() && COPY_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
			await copyFile(join(sourceDir, entry.name), join(target, entry.name));
		}
	}

	const place = markerTransform(sourceFrame, doc);
	return {
		id: model.id,
		label,
		path: `${model.id}/${label}/${basename(sourcePath)}`,
		// Measured on the document that was written, not on the configured
		// target: the simplifier overshoots, so the two differ by a wide margin
		// and the page must print the one that is true.
		triangles: countTriangles(doc),
		primitives: countPrimitives(doc),
		bytes: await directoryBytes(target),
		settings,
		distortionMeasured: highlightCount > 0,
		highlights: deviations.map((d) => ({
			...d,
			marker: [
				place.scale * d.centre[0] + place.offset[0],
				place.scale * d.centre[1] + place.offset[1],
				place.scale * d.centre[2] + place.offset[2]
			] as Vec3,
			markerRadius: place.scale * d.radius,
			markerHalfExtents: [
				place.scale * d.halfExtents[0],
				place.scale * d.halfExtents[1],
				place.scale * d.halfExtents[2]
			] as Vec3
		}))
	};
}

/**
 * Refuses to delete anything outside the two places candidates are ever
 * written: `public/compare/`, and a temporary directory, which is where the
 * tests put them.
 */
export function assertDeletable(target: string): void {
	// Compare real paths, not path text. The temp directory is reached through a
	// link on more platforms than not — on macOS `mkdtemp` returns
	// `/private/var/…` while `tmpdir()` reports `/var/…` — so a string
	// comparison rejects every temp build this function exists to permit.
	//
	// The subtlety, and the thing the first version of this got wrong: the
	// target usually **does not exist yet**, because the caller is about to
	// create it. `realpathSync` throws on a missing path, and falling back to
	// the unresolved string there puts the text comparison straight back for the
	// only case that matters. So resolve the deepest ancestor that *does* exist
	// and re-attach the rest. Caught by a test that reaches a real temp
	// directory through a link outside it.
	const real = (path: string) => {
		let head = resolve(path);
		const tail: string[] = [];
		for (;;) {
			try {
				return join(realpathSync(head), ...tail.reverse());
			} catch {
				const parent = dirname(head);
				// Reached the filesystem root without finding anything that exists.
				if (parent === head) return resolve(path);
				tail.push(basename(head));
				head = parent;
			}
		}
	};
	const resolved = real(target);
	const inside = (root: string) => {
		const rel = relative(real(root), resolved);
		return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
	};
	if (inside(COMPARE_DIR) || inside(tmpdir())) return;
	throw new Error(
		`refusing to delete '${target}': candidates are only written under ${COMPARE_DIR} or a temp directory`
	);
}

/** The worst `count` parts by deviation from this candidate's surface. */
function measureAgainstSource(
	sourceParts: readonly PartSurface[],
	candidate: Document,
	count: number
): PartDeviation[] {
	const index = indexSurfaces(readPartSurfaces(candidate));
	if (!index) return [];
	return measureDeviation(sourceParts, index, { scale: longestAxisOf(sourceParts) }).slice(
		0,
		count
	);
}

/**
 * Maps a position from the source's own units into the candidate's final frame,
 * so a highlight drawn in the browser lands on the part it names.
 *
 * Derived from the two bounding boxes rather than from the wrapper node
 * `normaliseScale` leaves behind, because that node is private to `scale.ts`
 * (the brief's interface list says `rootWrapper` is exported; it is not).
 * The cost is that simplification moving the model's own bounds moves this with
 * it — measured at 0.16% of the longest axis on the hero (`sanity.ts`,
 * `BOUNDS_TOLERANCE`), which is ~2 cm on a 14 m fighter and far inside the
 * radius of any part a marker is drawn around.
 */
function markerTransform(
	sourceFrame: { min: Vec3; max: Vec3 } | null,
	candidate: Document
): { scale: number; offset: Vec3 } {
	const finalFrame = boundsOf(readPartSurfaces(candidate));
	const identity = { scale: 1, offset: [0, 0, 0] as Vec3 };
	if (!sourceFrame || !finalFrame) return identity;
	const span = (b: { min: Vec3; max: Vec3 }) =>
		Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
	const before = span(sourceFrame);
	if (!(before > 0)) return identity;
	const scale = span(finalFrame) / before;
	const centre = (b: { min: Vec3; max: Vec3 }, axis: number) => (b.min[axis]! + b.max[axis]!) / 2;
	return {
		scale,
		offset: [0, 1, 2].map(
			(axis) => centre(finalFrame, axis) - scale * centre(sourceFrame, axis)
		) as Vec3
	};
}

// ---------------------------------------------------------------------------
// The ladders
// ---------------------------------------------------------------------------

/** The shipping slice settings with one dimension moved. That is all a rung is. */
const rung = (model: ModelConfig, over: Partial<VariantConfig>): VariantConfig => {
	const base = model.variants.slice;
	if (!base) throw new Error(`${model.id} has no slice variant to build a ladder from`);
	return { ...base, ...over };
};

const byId = (id: string): ModelConfig => {
	const model = MODELS.find((m) => m.id === id);
	if (!model) throw new Error(`unknown model id '${id}'`);
	return model;
};

/**
 * What each model is shown at.
 *
 * **The hero's rungs are given, because the measurements already exist.** It has
 * been simplified at five targets and the reached counts were: 1,000 → 132,574;
 * 90,000 → 147,118; 110,000 → 155,447; 150,000 → 175,803; 175,000 → 190,527,
 * against a source of 231,189. The target is a request that gets *overshot*, and
 * the overshoot shrinks as the target rises, so a higher target means a heavier
 * model — which is why `tris-1000` is the floor rather than a wasteland.
 *
 *  - `tris-1000`   the floor the simplifier will go to. If this looks fine,
 *                  everything above it is waste.
 *  - `tris-90000`  what the pipeline ships today.
 *  - `tris-150000` the cost of being cautious.
 *  - `tris-source` the reference nothing beats.
 *
 * `meltrandi` is 473,542 source triangles behind three images, so it brackets
 * the shipping 40,000 with 10,000 and 120,000 — 3x either side. It gets no
 * source rung: its slice is uncompressed by config and Ruling 3 forbids
 * compressing a candidate its variant would not compress, which would put ~25 MB
 * of unsimplified geometry on a page that has to open on a phone.
 *
 * `sdf1` is 10,454 triangles behind 59 images, so textures are its dimension,
 * and the ladder only goes down: every source image is already 1,024 px, so the
 * shipping cap of 1,024 *is* source resolution and there is no rung above it.
 *
 * `veritech` gets one rung by Ruling 4. Its source is 1.1 MB and its shipping
 * settings simplify nothing, so there is no trade-off to display.
 */
export const QUALITY_LADDER: Record<string, VariantConfig[]> = {
	vermillion: [
		rung(byId('vermillion'), { targetTriangles: 1_000 }),
		rung(byId('vermillion'), { targetTriangles: 90_000 }),
		rung(byId('vermillion'), { targetTriangles: 150_000 }),
		rung(byId('vermillion'), { targetTriangles: null })
	],
	meltrandi: [
		rung(byId('meltrandi'), { targetTriangles: 10_000 }),
		rung(byId('meltrandi'), { targetTriangles: 40_000 }),
		rung(byId('meltrandi'), { targetTriangles: 120_000 })
	],
	sdf1: [
		rung(byId('sdf1'), { maxTextureSize: 256 }),
		rung(byId('sdf1'), { maxTextureSize: 512 }),
		rung(byId('sdf1'), { maxTextureSize: 1024 })
	],
	veritech: [rung(byId('veritech'), {})]
};

/** Row order on the page. The hero first: it is the only model with a live question. */
export const ROW_ORDER: readonly string[] = ['vermillion', 'meltrandi', 'sdf1', 'veritech'];

/** What the page calls each model. Titles and authors are in `CREDITS.md`. */
export const MODEL_LABELS: Readonly<Record<string, string>> = {
	vermillion: 'VF-1 Veritech — the hero',
	meltrandi: 'Queadluun-Rau power armour',
	sdf1: 'SDF-1 Macross',
	veritech: 'VF-1 Veritech — fallback'
};

// ---------------------------------------------------------------------------
// The page's index
// ---------------------------------------------------------------------------

export interface CompareRow {
	id: string;
	label: string;
	/** Longest real-world dimension in metres; the page sizes its cameras from it. */
	realWorldLength: number;
	sourceTriangles: number;
	dimension: 'triangles' | 'textures' | 'none';
	/**
	 * One sentence of measured context for this row, shown under the heading.
	 * For something the numbers on the cells do not say on their own — a
	 * conclusion that needs two cells compared to see. Optional, and absent on
	 * rows where nothing was measured.
	 */
	note?: string;
	candidates: (Candidate & { caption: string; shipsToday: boolean })[];
}

/**
 * What is measured, and — just as importantly — what is not.
 *
 * **Measured**, from the committed `index.json`: `Object_335`'s p95 deviation is
 * `0.0042766363099367415` at target triangle counts 1,000, 90,000 and 150,000 —
 * bit-identical, not merely close. The actionable conclusion follows from that
 * alone: triangles spent past 90,000 improve the parts *behind* the worst one,
 * never the worst one.
 *
 * **Not measured, and previously claimed here anyway:** that the part is pinned
 * *because* it has reached the simplifier's error ceiling. The repo already
 * contradicts it. `stages.geometry.test.ts:160-167` records a sweep of
 * `SIMPLIFY_ERROR` from 0.01 to 100 — ten thousandfold — that moved the result
 * by 2% (152,814 → 149,809), so the binding constraint is the mesh, not the
 * tolerance. A part against the error ceiling would have moved substantially.
 *
 * Nor can the softer version be claimed: `Object_335` is a *source* part name.
 * `joinByMaterial` merges the hero's 201 primitives down to 54, so the part does
 * not exist as an addressable entity in the candidate and "its geometry is
 * unchanged between the rungs" is not a statement anything here could check.
 * What the measurement sees is the one-sided surface distance from that source
 * part to the nearest surviving candidate surface, and that is what the sentence
 * now says.
 *
 * The cause is left open on the page, in one short clause, rather than filled in
 * with the most plausible-sounding mechanism. That substitution is this plan's
 * signature failure and it had reached the one page David actually reads.
 */
const ROW_NOTES: Record<string, string> = {
	vermillion:
		'Measured: the worst-deviating part deviates by exactly the same amount at 90,000 and ' +
		'150,000 triangles — p95 0.428% of model length, identical to the last digit. The extra ' +
		'triangles improve the parts behind it, not the worst case. Why the simplifier stops ' +
		'there is not established.'
};

export interface CompareIndex {
	/** Where the decoders were put, relative to the site root. */
	decoderBase: string;
	/**
	 * The exact URLs the page configures Babylon with. In the index rather than
	 * in the page so a renamed decoder file cannot leave the browser quietly
	 * falling back to `cdn.babylonjs.com` — see `decoders.ts`.
	 */
	decoders: ReturnType<typeof decoderUrls>;
	rows: CompareRow[];
}

/**
 * Two `VariantConfig`s with the same values in the same keys.
 *
 * This decides the SHIPS TODAY badge, which is the most decision-relevant label
 * on the page — and it fails *silently and invisibly*: a wrong `false` renders
 * as a missing badge, which reads as "none of these ships today" rather than as
 * a bug. Exported so the tests can hold it to that.
 *
 * Primitives and arrays of primitives, which is everything `VariantConfig`
 * holds today. Anything nested added later would compare by identity and this
 * would start returning `false`, so the tests assert the keys it covers as well
 * as its answers.
 */
export function sameSettings(a: VariantConfig, b: VariantConfig): boolean {
	const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])] as (keyof VariantConfig)[];
	return keys.every((key) => {
		const x = a[key];
		const y = b[key];
		return Array.isArray(x) && Array.isArray(y)
			? x.length === y.length && x.every((v, i) => v === y[i])
			: x === y;
	});
}

// ---------------------------------------------------------------------------
// The viewer bundle
// ---------------------------------------------------------------------------

/**
 * Bundles `src/compare/viewer.ts` to a single ES module beside the candidates.
 *
 * The page lives in `public/`, which Vite copies verbatim rather than
 * transforming, so it cannot import Babylon from `node_modules` the way the game
 * does. Vite's own build API does the bundling here, into a temporary directory
 * with `publicDir` off — pointing `outDir` inside `public/` would make Vite copy
 * `public/` into itself.
 */
async function bundleViewer(outFile: string): Promise<number> {
	const { build } = await import('vite');
	const staging = await mkdtemp(join(tmpdir(), 'compare-viewer-'));
	try {
		await build({
			root: REPO_ROOT,
			configFile: false,
			logLevel: 'warn',
			publicDir: false,
			build: {
				target: 'es2022',
				outDir: staging,
				emptyOutDir: true,
				sourcemap: false,
				// Explicit: the default in library mode leaves whitespace in, and
				// this bundle carries the whole Babylon glTF loader. 4.6 MB of it is
				// not something to hand a phone.
				minify: true,
				lib: {
					entry: join(REPO_ROOT, 'src/compare/viewer.ts'),
					formats: ['es'],
					fileName: () => 'viewer.js'
				},
				// One file at a fixed name, because the page is static HTML copied
				// verbatim out of `public/` and cannot be handed a filename that
				// changes with the content. Two knobs, two jobs: `entryFileNames`
				// fixes the name against Vite's content hash, `codeSplitting: false`
				// stops a dynamic import becoming a second chunk the HTML would not
				// know about.
				//
				// Review called `codeSplitting` inert and named `inlineDynamicImports`
				// as the real knob. It is the other way round on this toolchain:
				// Vite 8.4 builds on Rolldown 1.3, where `output.codeSplitting`
				// (`boolean | CodeSplittingOptions`, default true) is the current
				// option and `inlineDynamicImports` carries
				// "@deprecated Please use `codeSplitting: false` instead". Vite's own
				// chunk-size warning points at `build.rolldownOptions.output.codeSplitting`.
				// Left as it is, with the assertion below holding the claim - because
				// an option believed to be doing something is exactly what this is.
				rollupOptions: { output: { codeSplitting: false, entryFileNames: 'viewer.js' } }
			}
		});
		// What would fail if "one file" stopped being true. Neither knob above is
		// visible in the output until something splits, and then the page silently
		// loads half a viewer.
		const emitted = (await readdir(staging)).sort();
		if (emitted.length !== 1 || emitted[0] !== 'viewer.js') {
			throw new Error(
				`compare: the viewer bundle split into ${emitted.length} files (${emitted.join(', ')}). ` +
					'compare.html is static and references viewer.js alone, so it would load half a viewer.'
			);
		}
		await copyFile(join(staging, 'viewer.js'), outFile);
		return (await stat(outFile)).size;
	} finally {
		assertDeletable(staging);
		await rm(staging, { recursive: true, force: true });
	}
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

/** Builds every ladder, the index, the decoders and the viewer bundle. */
export async function buildComparePage(outDir = COMPARE_DIR): Promise<CompareIndex> {
	const rows: CompareRow[] = [];
	for (const id of ROW_ORDER) {
		const model = byId(id);
		const ladder = QUALITY_LADDER[id];
		if (!ladder) throw new Error(`no quality ladder for '${id}'`);
		const shipped = model.variants.slice;
		// Only the hero carries highlights. The other three are near-settled, and
		// the measurement costs a second index build per candidate.
		const candidates = await buildCandidates(model, ladder, {
			outDir,
			highlights: id === 'vermillion' ? 3 : 0
		});
		const source = await (async () => {
			const io = await createIO();
			const doc = await io.read(join(REPO_ROOT, model.source));
			doc.setLogger(QUIET);
			return countTriangles(doc);
		})();
		rows.push({
			id,
			label: MODEL_LABELS[id] ?? id,
			realWorldLength: model.realWorldLength,
			sourceTriangles: source,
			dimension: ladderDimension(ladder),
			...(ROW_NOTES[id] ? { note: ROW_NOTES[id] } : {}),
			candidates: candidates.map((c) => ({
				...c,
				caption: rungCaption(c.settings, ladder),
				shipsToday: shipped ? sameSettings(c.settings, shipped) : false
			}))
		});
		for (const candidate of candidates) {
			console.log(
				`compare: ${candidate.id}/${candidate.label} ${candidate.triangles} triangles, ` +
					`${candidate.primitives} primitives, ${candidate.bytes} bytes`
			);
		}
	}

	const decoders = await copyBrowserDecoders(join(REPO_ROOT, 'public', DECODER_DIR));
	console.log(`compare: ${decoders.length} decoder files -> public/${DECODER_DIR}`);
	const viewerBytes = await bundleViewer(join(outDir, 'viewer.js'));
	console.log(`compare: viewer bundle ${viewerBytes} bytes`);

	const index: CompareIndex = {
		decoderBase: `/${DECODER_DIR}`,
		decoders: decoderUrls(`/${DECODER_DIR}`),
		rows
	};
	// Tabs and no timestamps, so a rerun is byte-identical — the same property
	// `writeManifest` holds, and the reason a rerun does not show up as drift.
	await writeFile(join(outDir, 'index.json'), JSON.stringify(index, null, '\t') + '\n');
	return index;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const index = await buildComparePage();
	const bytes = index.rows.flatMap((r) => r.candidates).reduce((sum, c) => sum + c.bytes, 0);
	const count = index.rows.reduce((n, r) => n + r.candidates.length, 0);
	console.log(`compare: ${count} candidates, ${bytes} bytes -> ${COMPARE_DIR}`);
	const hero = index.rows.find((r) => r.id === 'vermillion');
	for (const candidate of hero?.candidates ?? []) {
		const worst = candidate.highlights
			.map((h) => `${h.name} p95 ${(h.p95 * 100).toFixed(2)}%`)
			.join(', ');
		console.log(`compare: vermillion/${candidate.label} worst parts: ${worst || 'none measured'}`);
	}
}
