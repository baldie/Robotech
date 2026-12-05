import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptEncoder } from 'meshoptimizer';
import { MODELS } from './config';
import type { ModelConfig, VariantName } from './config';
import { hashFile, writeManifest } from './manifest';
import type { ManifestEntry } from './manifest';
import { centrePivot, normaliseScale } from './scale';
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
 * glTF I/O with the encoders the geometry stage defers to. Draco and meshopt
 * compression is applied by the writer rather than by the transform, so an IO
 * without these dependencies throws on write. One per run: each carries a wasm
 * module.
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

async function processVariant(
	io: NodeIO,
	model: ModelConfig,
	variant: VariantName,
	outDir: string
): Promise<ManifestEntry> {
	const settings = model.variants[variant];
	if (!settings) throw new Error(`${model.id} has no ${variant} variant`);
	const sourcePath = join(REPO_ROOT, model.source);
	const sourceDir = dirname(sourcePath);
	const target = join(outDir, model.id, variant);

	// Stage order is fixed for the whole plan. Later tasks fill the gaps:
	//
	//   prune -> pruneMaps -> resizeTextures -> bakeToRestPose (slice only) ->
	//   joinByMaterial (slice only) -> weldVertices -> simplifyTo ->
	//   normaliseScale -> centrePivot -> compressTextures -> compressGeometry ->
	//   sanity
	//
	// weldVertices must stay ahead of simplifyTo: meshoptimizer collapses edges
	// between shared vertices, so an unwelded mesh barely reduces.
	const doc = await io.read(sourcePath);
	const sourceTriangles = countTriangles(doc);
	await pruneMaps(doc, settings.keepMaps);
	await resizeTextures(doc, settings.maxTextureSize);
	// Baking without joining would be pure loss — the rig thrown away for no
	// draw-call saving — and joining without baking stacks the parts on the
	// origin. Refuse the half-configured variant rather than quietly skipping.
	if (settings.bakePose) {
		if (!settings.join) {
			throw new Error(`${model.id}/${variant}: bakePose needs join; baking alone discards the rig`);
		}
		await bakeToRestPose(doc);
	}
	if (settings.join) await joinByMaterial(doc);
	await weldVertices(doc);
	if (settings.targetTriangles !== null) {
		const { after } = await simplifyTo(doc, settings.targetTriangles);
		// Missing the target is a tuning signal, not a failure: the simplifier
		// stops once a mesh will not collapse further, whatever ratio it is
		// asked for. Never silent, though — an unannounced 70% miss is how a
		// model ships three times heavier than the config claims.
		if (after > settings.targetTriangles * 1.1) {
			const over = Math.round((after / settings.targetTriangles - 1) * 100);
			console.warn(
				`assets: ${model.id}/${variant} asked for ${settings.targetTriangles} triangles, ` +
					`reached ${after} (${over}% over). The mesh will not simplify further.`
			);
		}
	}
	await normaliseScale(doc, model.realWorldLength);
	// Every model stands on the ground at the origin.
	await centrePivot(doc, 'base');
	await compressTextures(doc, settings.textureCompress);
	await compressGeometry(doc, settings.compress);

	// Start clean so files from an earlier run (or config) never linger.
	await rm(target, { recursive: true, force: true });
	await mkdir(target, { recursive: true });
	await io.write(join(target, basename(sourcePath)), doc);

	// license.txt, the CC-BY credit, travels with every output.
	for (const entry of await readdir(sourceDir, { withFileTypes: true })) {
		if (entry.isFile() && COPY_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
			await copyFile(join(sourceDir, entry.name), join(target, entry.name));
		}
	}

	const outputs = await listFiles(target);
	let bytes = 0;
	for (const rel of outputs) bytes += (await stat(join(target, rel))).size;

	// Facts are measured on the processed document, not on the source JSON, so
	// the manifest describes what was actually written. Task 7's comparison
	// page reads them, and sourceTriangles is what the reduction is measured
	// against.
	return {
		id: model.id,
		variant,
		source: model.source,
		sourceHash: await hashFile(sourcePath),
		outputs,
		bytes,
		sourceTriangles,
		triangles: countTriangles(doc),
		primitives: countPrimitives(doc),
		images: doc.getRoot().listTextures().length,
		settings
	};
}

export async function runPipeline(opts: {
	models?: string[];
	outDir: string;
}): Promise<ManifestEntry[]> {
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
	for (const model of models) {
		for (const variant of Object.keys(model.variants) as VariantName[]) {
			entries.push(await processVariant(io, model, variant, opts.outDir));
		}
	}
	await writeManifest(entries, join(opts.outDir, 'manifest.json'));
	return entries;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const entries = await runPipeline({ outDir: DEFAULT_OUT });
	const total = entries.reduce((sum, e) => sum + e.bytes, 0);
	console.log(`assets: ${entries.length} variants, ${total} bytes -> ${DEFAULT_OUT}`);
}
