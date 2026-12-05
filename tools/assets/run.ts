import { copyFile, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MODELS } from './config';
import type { ModelConfig, VariantName } from './config';
import { hashFile, writeManifest } from './manifest';
import type { ManifestEntry } from './manifest';
import { compressTextures, pruneMaps, resizeTextures } from './stages';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_OUT = join(REPO_ROOT, 'public/assets');

interface GltfFacts {
	triangles: number;
	primitives: number;
	images: number;
}

interface GltfJson {
	accessors?: { count: number }[];
	images?: unknown[];
	meshes?: {
		primitives: { mode?: number; indices?: number; attributes: Record<string, number> }[];
	}[];
}

function readFacts(json: GltfJson): GltfFacts {
	let triangles = 0;
	let primitives = 0;
	for (const mesh of json.meshes ?? []) {
		for (const prim of mesh.primitives) {
			primitives++;
			// Only triangle lists (mode 4, the default) are counted.
			if ((prim.mode ?? 4) !== 4) continue;
			const index = prim.indices ?? prim.attributes['POSITION'];
			const count = index === undefined ? 0 : (json.accessors?.[index]?.count ?? 0);
			triangles += Math.floor(count / 3);
		}
	}
	return { triangles, primitives, images: json.images?.length ?? 0 };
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
	model: ModelConfig,
	variant: VariantName,
	outDir: string
): Promise<ManifestEntry> {
	const settings = model.variants[variant];
	if (!settings) throw new Error(`${model.id} has no ${variant} variant`);
	const sourcePath = join(REPO_ROOT, model.source);
	const sourceDir = dirname(sourcePath);
	const target = join(outDir, model.id, variant);

	// Stage order is fixed for the whole plan; later tasks slot in around these.
	const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
	const doc = await io.read(sourcePath);
	await pruneMaps(doc, settings.keepMaps);
	await resizeTextures(doc, settings.maxTextureSize);
	await compressTextures(doc, settings.textureCompress);
	// Start clean so files from an earlier run (or config) never linger.
	await rm(target, { recursive: true, force: true });
	await mkdir(target, { recursive: true });
	await io.write(join(target, basename(sourcePath)), doc);

	// Everything else beside the glTF (notably license.txt, the CC-BY credit) travels with it.
	for (const entry of await readdir(sourceDir, { withFileTypes: true })) {
		const ext = extname(entry.name);
		if (entry.isFile() && ext !== '.gltf' && ext !== '.bin') {
			await copyFile(join(sourceDir, entry.name), join(target, entry.name));
		}
	}

	const outputs = await listFiles(target);
	let bytes = 0;
	for (const rel of outputs) bytes += (await stat(join(target, rel))).size;

	const facts = readFacts(JSON.parse(await readFile(sourcePath, 'utf8')) as GltfJson);
	return {
		id: model.id,
		variant,
		source: model.source,
		sourceHash: await hashFile(sourcePath),
		outputs,
		bytes,
		...facts,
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
	const entries: ManifestEntry[] = [];
	for (const model of models) {
		for (const variant of Object.keys(model.variants) as VariantName[]) {
			entries.push(await processVariant(model, variant, opts.outDir));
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
