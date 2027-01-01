import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptEncoder } from 'meshoptimizer';
import { MODELS } from './config';
import { hangParts, holdGun, stripHero } from './graft';
import { copyBrowserDecoders, DECODER_DIR } from './decoders';
import { repaintJoint, splitBackPack } from './backPack';
import { splitPipes, splitUnder } from './pipes';
import { buildEarth } from './earth';
import { buildKits } from './kit';
import { KITS } from './kits';
import { buildSealed } from './sealed';
import type { ModelConfig, VariantName } from './config';
import { emittedTriangles, writtenJson } from './emitted';
import { hashFile, writeManifest } from './manifest';
import type { ManifestEntry } from './manifest';
import {
	checkCredit,
	checkGrafted,
	checkLoadsInBabylon,
	checkOutput,
	measureSource
} from './sanity';
import type { Finding } from './sanity';
import { centrePivot, normaliseScale } from './scale';
import { sampleTransform, writeTransform } from './transform';
import {
	bakeToRestPose,
	compressGeometry,
	compressTextures,
	countPrimitives,
	joinByMaterial,
	makeMask,
	makeOpaque,
	mergeByVertexColour,
	pruneMaps,
	resizeTextures,
	setMetallic,
	simplifyTo,
	weldVertices
} from './stages';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_OUT = join(REPO_ROOT, 'public/assets');

/**
 * Companion files carried to the output beside the glTF. An allowlist on
 * purpose: images are pipeline inputs that end up re-encoded inside the glTF,
 * so copying the originals would ship every texture twice.
 */
const COPY_EXTENSIONS = new Set(['.txt', '.md']);

/**
 * Transforms narrate themselves through the document's logger — `prune` reports
 * every property it collected, `quantize` reports every attribute it declined
 * to pack. All of it is correct behaviour being described, and all of it sits in
 * front of the sanity findings, which are the output worth reading. Errors still
 * come through.
 */
const QUIET = new Logger(Logger.Verbosity.ERROR);

/**
 * glTF I/O with the encoders the geometry stage defers to. Draco and meshopt
 * compression is applied by the writer rather than by the transform, so an IO
 * without these dependencies throws on write.
 *
 * Each one instantiates a Draco wasm module, so they are not free. A pipeline
 * run makes exactly one.
 */
export async function createIO(): Promise<NodeIO> {
	await MeshoptEncoder.ready;
	return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
		'draco3d.encoder': await draco3d.createEncoderModule(),
		'meshopt.encoder': MeshoptEncoder
	});
}

/** Every file under dir, as sorted '/'-separated paths relative to it. */
async function listFiles(dir: string, prefix = ''): Promise<string[]> {
	const out: string[] = [];
	const entries = await readdir(join(dir, prefix), { withFileTypes: true });
	for (const e of entries) {
		const rel = prefix ? `${prefix}/${e.name}` : e.name;
		if (e.isDirectory()) out.push(...(await listFiles(dir, rel)));
		else out.push(rel);
	}
	return out.sort();
}

/** Everything one variant's sanity checks had to say about it. */
export interface VariantFindings {
	id: string;
	variant: VariantName;
	findings: Finding[];
}

/** The slice budget: decimal megabytes, deliberately the stricter reading of "10 MB". */
export const SLICE_BUDGET_BYTES = 10_000_000;

/**
 * Fails when the slice variants together outweigh limitBytes. Takes manifest
 * entries rather than walking a directory so that review artifacts elsewhere
 * under public/ can never count. Rig variants are outside the slice by
 * definition and are excluded here, not hidden.
 *
 * **What this number is not.** It is the sum of the slice *model* entries, not
 * what a first load weighs. Two things the player must fetch are invisible to
 * it:
 *
 *   - `public/decoders/` - committed and deployed. The Draco decoder pair
 *     (`draco_wasm_wrapper_gltf.js` plus `draco_decoder_gltf.wasm`) is
 *     **mandatory**, because every `slice` with `compress: 'draco'` needs it to
 *     be drawn at all. On a browser without WebAssembly it is
 *     `draco_decoder_gltf.js` instead. `meshopt_decoder.js` is not mandatory:
 *     only the rig variant is meshopt, and the rig is outside the slice.
 *   - `public/assets/manifest.json` - fetched to find the models, and
 *     uncounted by the check that reads it.
 *
 * What a first load fetches is therefore the slice total, plus the mandatory
 * decoder pair (or the single non-WebAssembly decoder), plus the manifest.
 * Both of those sums must stay under the budget too, so the note is a
 * scope-of-claim, not a finding, and the logic is deliberately left alone.
 * `Decisions/0006` already commits to the inverse rule ("Nothing should report
 * deployed weight as though it were the budgeted number"); the same discipline
 * runs in this direction.
 *
 * `lite` variants are left out for the opposite reason to the rig: a
 * low-power device loads one *instead of* its slice (#212), so counting both
 * would charge one ship twice. Each is far lighter than its slice. The hero's
 * `guardian` (#218) and `battloid` (#219) variants are left out the same way: each loads
 * instead of the hero's slice, never as well. A `picked` variant (#3246) is not in
 * a first load at all: only a player who picks it in Options > Experimental > Model
 * preview fetches it. One that a wave starts to use needs a `slice` and its room here. An
 * `earth` variant (#3428) is loaded in the Earth biome alone: `checkEarthBudget` weighs it.
 *
 * No size is typed in here: `budget.test.ts` sums the manifest and the files
 * on disk, so a new model never needs an edit to this note.
 */
export function checkBudget(entries: ManifestEntry[], limitBytes: number): Finding[] {
	const slice = entries.filter((e) => e.variant === 'slice');
	const total = slice.reduce((sum, e) => sum + e.bytes, 0);
	if (total <= limitBytes) return [];
	const largest = [...slice]
		.sort((a, b) => b.bytes - a.bytes)
		.slice(0, 3)
		.map((e) => `${e.id}/${e.variant} ${e.bytes}`)
		.join(', ');
	return [
		{
			severity: 'fail',
			check: 'budget',
			detail:
				`slice-only total ${total} bytes is ${total - limitBytes} over the ${limitBytes} byte budget ` +
				`(rig and lite variants excluded). Largest: ${largest}.`
		}
	];
}

/** The models only the Earth biome loads (render/city, src/render/gameAssets.ts), and the hero, which every biome does. */
const EARTH_MODELS = [
	...['cyclone', 'earth-rider', 'earth-pilot', 'invid-scout', 'lunk-truck', 'gallant', 'canister'],
	'mine',
	'new-veritech'
] as const;

/**
 * Fails when what a player who goes to Earth fetches outweighs limitBytes (#3428): every
 * `earth` variant, Earth's own slices, and the hero in the heaviest form it is loaded in.
 * No ship of the space battle is among them, so the slice total says nothing of it.
 */
export function checkEarthBudget(entries: ManifestEntry[], limitBytes: number): Finding[] {
	const heaviest = (id: string) =>
		Math.max(
			0,
			...entries
				.filter((e) => e.id === id && !['rig', 'picked', 'earth'].includes(e.variant))
				.map((e) => e.bytes)
		);
	const total =
		EARTH_MODELS.reduce((sum, id) => sum + heaviest(id), 0) +
		entries.filter((e) => e.variant === 'earth').reduce((sum, e) => sum + e.bytes, 0);
	if (total <= limitBytes) return [];
	return [
		{
			severity: 'fail',
			check: 'budget',
			detail: `Earth's models ${total} bytes are ${total - limitBytes} over the ${limitBytes} byte budget`
		}
	];
}

/**
 * Fails any `lite` variant heavier than its model's slice, or with no slice
 * at all (#213 review). The budget leaves `lite` out because a low-power
 * device loads it instead of the slice; that only holds while it is lighter.
 */
export function checkLiteSizes(entries: ManifestEntry[]): Finding[] {
	const findings: Finding[] = [];
	for (const lite of entries.filter((e) => e.variant === 'lite')) {
		const slice = entries.find((e) => e.id === lite.id && e.variant === 'slice');
		if (!slice) {
			findings.push({
				severity: 'fail',
				check: 'budget',
				detail: `${lite.id}/lite ${lite.bytes} bytes has no slice to stand in for`
			});
		} else if (lite.bytes > slice.bytes) {
			findings.push({
				severity: 'fail',
				check: 'budget',
				detail:
					`${lite.id}/lite ${lite.bytes} bytes is heavier than its slice (${slice.bytes}), ` +
					`so the budget is wrong to leave it out`
			});
		}
	}
	return findings;
}

export interface PipelineResult {
	entries: ManifestEntry[];
	/** One record per variant, in the order the variants were processed. */
	findings: VariantFindings[];
	/** Findings about the run as a whole rather than any one variant. */
	budget: Finding[];
}

async function processVariant(
	io: NodeIO,
	model: ModelConfig,
	variant: VariantName,
	outDir: string
): Promise<{ entry: ManifestEntry; findings: Finding[] }> {
	const settings = model.variants[variant];
	if (!settings) throw new Error(`${model.id} has no ${variant} variant`);
	const sourcePath = join(REPO_ROOT, model.source);
	const sourceDir = dirname(sourcePath);
	const target = join(outDir, model.id, variant);

	// Stage order is fixed for the whole plan. Later tasks fill the gaps:
	//
	//   prune -> pruneMaps -> makeOpaque -> makeMask -> setMetallic -> resizeTextures -> bakeToRestPose (slice only) ->
	//   joinByMaterial (slice only) -> weldVertices -> simplifyTo ->
	//   mergeByVertexColour -> joinByMaterial (vertexColours only) -> normaliseScale -> centrePivot -> compressTextures -> compressGeometry ->
	//   sanity
	//
	// weldVertices must stay ahead of simplifyTo: meshoptimizer collapses edges
	// between shared vertices, so an unwelded mesh barely reduces.
	const doc = await io.read(sourcePath);
	doc.setLogger(QUIET);
	// Before anything runs: half of what this records stops existing once
	// bakeToRestPose and joinByMaterial have been through the document.
	const source = measureSource(doc);
	await pruneMaps(doc, settings.keepMaps);
	if (settings.opaque) {
		let changed: string[];
		try {
			changed = makeOpaque(doc, settings.opaque);
		} catch (error) {
			throw new Error(`${model.id}/${variant}: ${(error as Error).message}`, { cause: error });
		}
		if (changed.length > 0) {
			console.log(`assets: ${model.id}/${variant} drawn opaque: ${changed.join(', ')}`);
		}
	}
	if (settings.mask) {
		let changed: string[];
		try {
			changed = makeMask(doc, settings.mask);
		} catch (error) {
			throw new Error(`${model.id}/${variant}: ${(error as Error).message}`, { cause: error });
		}
		if (changed.length > 0) {
			console.log(`assets: ${model.id}/${variant} alpha-tested: ${changed.join(', ')}`);
		}
	}
	if (settings.metallic) {
		let changed: string[];
		try {
			changed = setMetallic(doc, settings.metallic);
		} catch (error) {
			throw new Error(`${model.id}/${variant}: ${(error as Error).message}`, { cause: error });
		}
		if (changed.length > 0) {
			console.log(`assets: ${model.id}/${variant} metallic set: ${changed.join(', ')}`);
		}
	}
	await resizeTextures(doc, settings.maxTextureSize);
	// Baking without joining would be pure loss — the rig thrown away for no
	// draw-call saving — and joining without baking stacks the parts on the
	// origin. Refuse the half-configured variant rather than quietly skipping.
	if (settings.bakePose) {
		if (!settings.join) {
			throw new Error(`${model.id}/${variant}: bakePose needs join; baking alone discards the rig`);
		}
		// The transformation clip (#218) is read before the bake throws the
		// animations away, and written back onto the pivots it asked for.
		const transform = settings.transform
			? sampleTransform(doc, settings.transform, settings.articulate)
			: null;
		await bakeToRestPose(doc, { ...settings.articulate, ...transform?.parts });
		if (transform) {
			writeTransform(doc, transform);
			console.log(
				`assets: ${model.id}/${variant} keeps ${Object.keys(transform.parts).length} transform pivots`
			);
		}
	} else if (settings.articulate || settings.transform) {
		throw new Error(`${model.id}/${variant}: articulate and transform need bakePose`);
	}
	if (settings.vertexColours && !settings.join) {
		throw new Error(`${model.id}/${variant}: vertexColours needs join; it saves nothing alone`);
	}
	if (settings.join) await joinByMaterial(doc);
	await weldVertices(doc);
	if (settings.backPack) {
		const faces = await splitBackPack(doc, settings.backPack);
		console.log(`assets: ${model.id}/${variant} back pack: ${faces} faces of its own`);
	}
	if (settings.pipes) {
		const faces = await splitPipes(doc, settings.pipes);
		console.log(`assets: ${model.id}/${variant} pipes: ${faces} faces of their own`);
	}
	if (settings.under) {
		const { from, to } = settings.under;
		const faces = splitUnder(doc, settings.under);
		console.log(`assets: ${model.id}/${variant} ${to}, off ${from}: ${faces} faces`);
	}
	if (settings.repaint) await repaintJoint(doc, settings.repaint);
	if (settings.targetTriangles !== null) {
		const { after } = await simplifyTo(doc, settings.targetTriangles);
		// The simplifier overshoots its target by a model-dependent margin, so the
		// guard is the separate maxTriangles ceiling, not the request. A warning
		// that fires on every run gets ignored; this one stays silent until the
		// output genuinely regresses.
		if (settings.maxTriangles !== null && after > settings.maxTriangles) {
			const over = Math.round((after / settings.maxTriangles - 1) * 100);
			console.warn(
				`assets: ${model.id}/${variant} reached ${after} triangles, ` +
					`${over}% over its ceiling of ${settings.maxTriangles}.`
			);
		}
	}
	// Two other models' parts on this one's pivots (#4282). It is checked whole, at its size and
	// place, before most of it goes: what is left is no longer the model that was read.
	const whole: Finding[] = [];
	if (settings.graft) {
		if (settings.pivot === 'source') throw new Error(`${model.id}/${variant}: graft needs a pivot`);
		const factor = await normaliseScale(doc, model.realWorldLength);
		await centrePivot(doc, settings.pivot);
		whole.push(...checkOutput(doc, model, settings, source, factor));
		console.log(`assets: ${model.id}/${variant} keeps ${stripHero(doc, settings.graft)} parts`);
	}
	// After the simplifier, so the lite form keeps exactly the geometry of the
	// variant it stands in for (#258): merged first, the larger joined parts
	// simplify differently and the nose cone shows its facets.
	if (settings.vertexColours) {
		const { before, after } = mergeByVertexColour(doc, settings.vertexColours);
		await joinByMaterial(doc);
		console.log(`assets: ${model.id}/${variant} materials ${before} -> ${after} by vertex colour`);
	}
	if (settings.graft) {
		const hung = await hangParts(
			doc,
			io,
			settings.graft.parts.map(({ file }) => join(REPO_ROOT, file)),
			settings.graft
		);
		console.log(
			`assets: ${model.id}/${variant} holds its gun for ${holdGun(doc, settings.graft)} keys`
		);
		// What stayed is at the variant's own size already (above), so this is the new parts' paint.
		await resizeTextures(doc, settings.graft.maxTextureSize);
		console.log(`assets: ${model.id}/${variant} takes ${hung} new ones`);
	}
	let scaleFactor = 1;
	if (!settings.graft) {
		scaleFactor = await normaliseScale(doc, model.realWorldLength);
		if (settings.pivot !== 'source') await centrePivot(doc, settings.pivot);
	}
	await compressTextures(doc, settings.textureCompress);
	await compressGeometry(doc, settings.compress, settings.positionBits);
	const findings = settings.graft
		? [...whole, ...checkGrafted(doc, settings)]
		: checkOutput(doc, model, settings, source, scaleFactor);

	// Start clean so files from an earlier run (or config) never linger.
	await rm(target, { recursive: true, force: true });
	await mkdir(target, { recursive: true });
	// Named once so the file the Babylon check reads below cannot drift from the
	// file written here.
	const written = join(target, basename(sourcePath));
	await io.write(written, doc);

	// license.txt, the CC-BY credit, travels with every output.
	for (const entry of await readdir(sourceDir, { withFileTypes: true })) {
		if (entry.isFile() && COPY_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
			await copyFile(join(sourceDir, entry.name), join(target, entry.name));
		}
	}

	// And the credit of the models whose parts were put on it (#4282), each under a name of its own.
	if (settings.graft) {
		for (const { file, credit } of settings.graft.parts)
			await copyFile(join(REPO_ROOT, dirname(file), 'license.txt'), join(target, credit));
	}

	// After the copy loop, so it checks what was written rather than what was
	// meant to be.
	findings.push(...(await checkCredit(target, sourceDir)));

	// And the only check that asks the runtime instead of the library that wrote
	// the file. Also on what was written: the point is the bytes on disk.
	findings.push(...(await checkLoadsInBabylon(written)));

	const outputs = await listFiles(target);
	let bytes = 0;
	for (const rel of outputs) bytes += (await stat(join(target, rel))).size;

	// Facts are measured on the processed document, not on the source JSON, so
	// the manifest describes what was actually written. sourceTriangles is what
	// the reduction is measured against.
	return {
		entry: {
			id: model.id,
			variant,
			source: model.source,
			sourceHash: await hashFile(sourcePath),
			outputs,
			bytes,
			sourceTriangles: source.triangles,
			// From the written file (#1374): Draco drops degenerate faces as it encodes.
			triangles: emittedTriangles(await writtenJson(written)),
			primitives: countPrimitives(doc),
			images: doc.getRoot().listTextures().length,
			settings
		},
		findings
	};
}

export async function runPipeline(opts: {
	models?: string[];
	outDir: string;
	budgetBytes?: number;
}): Promise<PipelineResult> {
	const sourceRoot = resolve(REPO_ROOT, 'assets/source');
	const rel = relative(sourceRoot, resolve(opts.outDir));
	if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
		throw new Error(`outDir ${opts.outDir} is inside assets/source, which is read-only`);
	}
	const wanted = opts.models;
	for (const id of wanted ?? []) {
		if (!MODELS.some((m) => m.id === id)) throw new Error(`unknown model id '${id}'`);
	}
	const models = MODELS.filter((m) => !wanted || wanted.includes(m.id));
	const io = await createIO();
	const entries: ManifestEntry[] = [];
	const findings: VariantFindings[] = [];
	for (const model of models) {
		for (const variant of Object.keys(model.variants) as VariantName[]) {
			const result = await processVariant(io, model, variant, opts.outDir);
			entries.push(result.entry);
			findings.push({ id: model.id, variant, findings: result.findings });
		}
	}
	await writeManifest(entries, join(opts.outDir, 'manifest.json'));
	const budget = [
		...checkBudget(entries, opts.budgetBytes ?? SLICE_BUDGET_BYTES),
		...checkEarthBudget(entries, opts.budgetBytes ?? SLICE_BUDGET_BYTES),
		...checkLiteSizes(entries)
	];
	return { entries, findings, budget };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const { entries, findings, budget } = await runPipeline({ outDir: DEFAULT_OUT });
	// The game serves Babylon's geometry decoders from its own origin
	// (src/render/decoders.ts). Copied on every run so they move in step with the
	// installed @babylonjs/core; assets:verify catches a copy nobody committed.
	const decoders = await copyBrowserDecoders(join(REPO_ROOT, 'public', DECODER_DIR));
	console.log(`assets: ${decoders.length} decoder files -> public/${DECODER_DIR}`);
	// The Earth backdrop's maps (#153): images, not glTF, so outside the manifest.
	const earth = await buildEarth(REPO_ROOT, DEFAULT_OUT);
	const earthBytes = earth.reduce((sum, e) => sum + e.bytes, 0);
	console.log(`assets: earth ${earth.length} files, ${earthBytes} bytes -> public/assets/earth`);
	// Macross City's prop kits (#318): glb files of their own, with their own kits.json.
	const kits = await buildKits(await createIO(), REPO_ROOT, DEFAULT_OUT, KITS);
	const kitBytes = kits.entries.reduce((sum, e) => sum + e.bytes, 0);
	console.log(`assets: ${kits.entries.length} prop kits, ${kitBytes} bytes -> public/assets/kits`);
	if (kits.kept.length)
		console.log(
			`assets: kept as committed, their source not on this machine (assets/private.md): ${kits.kept.join(', ')}`
		);
	// Sealed models (#280): bought under a licence that allows only an encrypted form.
	const sealed = await buildSealed(
		await createIO(),
		REPO_ROOT,
		DEFAULT_OUT,
		undefined,
		kits.sealed
	);
	for (const e of sealed.entries) {
		const how = sealed.kept.includes(e.id)
			? 'kept as committed, its source not on this machine'
			: 'sealed';
		console.log(
			`assets: ${e.id} ${how}: ${e.bytes} bytes -> public/assets/sealed/${e.id}/${e.file}`
		);
	}
	const total = entries.reduce((sum, e) => sum + e.bytes, 0);
	console.log(`assets: ${entries.length} variants, ${total} bytes -> ${DEFAULT_OUT}`);
	// The line above is everything written, which is not the budgeted number.
	const sliceBytes = entries.filter((e) => e.variant === 'slice').reduce((s, e) => s + e.bytes, 0);
	const otherBytes = total - sliceBytes;
	console.log(
		`assets: slice ${sliceBytes} of ${SLICE_BUDGET_BYTES} byte budget ` +
			`(${SLICE_BUDGET_BYTES - sliceBytes} headroom); ${otherBytes} bytes of rig, lite, guardian and battloid excluded from the budget`
	);

	// Warnings are printed and the run goes on; a failure means the output is
	// broken, not merely suspect, so the command stops being green. Nothing is
	// deleted: a broken output is easier to look at than to imagine.
	let failed = 0;
	const reports = [
		...findings,
		...kits.findings.map((k) => ({ id: `kits/${k.id}`, variant: 'kit', findings: k.findings })),
		...sealed.findings.map((k) => ({
			id: `sealed/${k.id}`,
			variant: 'sealed',
			findings: k.findings
		})),
		{ id: 'all', variant: '*', findings: budget }
	];
	for (const { id, variant, findings: list } of reports) {
		for (const finding of list) {
			const line = `assets: ${finding.severity} ${id}/${variant} [${finding.check}] ${finding.detail}`;
			if (finding.severity === 'fail') {
				failed++;
				console.error(line);
			} else {
				console.warn(line);
			}
		}
	}
	if (failed > 0) {
		console.error(`assets: ${failed} sanity check(s) failed.`);
		process.exitCode = 1;
	}
}
