// Sealed models (#280): a model bought under a licence that lets the game ship
// it only "inside a proprietary format", with "commercially reasonable
// measures to prevent the end user from gaining access" to it (CGTrader Royalty
// Free, terms 21A.2-21A.3), and never redistributed (21A.6). The repo is
// public, so neither its source nor a plain glTF of it may be committed.
//
// Three steps, the first two only where the source is (David's machine):
//
//  1. **Import, losslessly.** The FBX goes through FBX2glTF into a GLB in the
//     git-ignored assets/private/ (`lossless.glb`): every node, pivot, name,
//     UV set, material, texture at source resolution and the transformation
//     clip. Cross-checked against the seller's OBJ export (triangles, objects).
//     The converter is fetched into assets/private/.tools/ on first use, not a
//     dependency: CI never runs it.
//  2. **Bake** a runtime model from it: hierarchy and clip kept (#281 poses
//     the arms from them), the cameras dropped, textures shrunk and stored as
//     WebP, geometry as Draco. Loaded through Babylon from memory to prove it.
//  3. **Seal** the baked bytes (src/core/sealed.ts) into
//     public/assets/sealed/<id>/model.bin, the one form that is committed, and
//     record it in public/assets/sealed/sealed.json.
//
// Without the source (CI, a fresh clone) the committed blob is kept, but only
// if its size and hash still match sealed.json: `npm run assets` and
// `assets:verify` both hold it to that (checkSealedOutput), and refuse any
// readable model left beside it.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Logger, PropertyType, type Document, type NodeIO } from '@gltf-transform/core';
import { dedup, getBounds, prune } from '@gltf-transform/functions';
import { isSealed, seal, unseal } from '../../src/core/sealed';
import { loadGlbBytesInBabylon, messageOf } from './babylon';
import {
	applyPose,
	tameTexcoords,
	type DeckMeasure,
	type SealedPose,
	type Span
} from './sealedPose';
import { emittedTriangles, glbJson } from './emitted';
import { hashFile } from './manifest';
import type { Finding } from './sanity';
import {
	compressGeometry,
	compressTextures,
	countPrimitives,
	countTriangles,
	joinByMaterial,
	resizeTextures
} from './stages';

/** Under public/assets. */
export const SEALED_DIR = 'sealed';
export const SEALED_FILE = 'model.bin';
export const SEALED_MANIFEST = 'sealed.json';

/** The converter, pinned. Facebook's FBX2glTF, packaged with its binaries for three platforms. */
const CONVERTER = 'fbx2gltf@0.9.7-p1';

export interface SealedConfig {
	readonly id: string;
	/** What it is, for the manifest and the logs. */
	readonly title: string;
	/** Everything under here is private and never committed. */
	readonly dir: string;
	/** Under `dir`. */
	readonly fbx: string;
	/** The seller's OBJ export of the same model, under `dir`: the cross-check. */
	readonly obj: string;
	/** The texture maps the FBX names, under `dir`; FBX2glTF finds them beside the FBX. */
	readonly maps: readonly string[];
	/** Longest texture edge in the runtime model. */
	readonly maxTextureSize: number;
	/** Nodes left out of the runtime model, by name. */
	readonly drop: RegExp;
	/**
	 * A fixed pose baked in (#281): the clip sampled, parts articulated, the
	 * model flattened, scaled, placed and joined by material. Without one the
	 * hierarchy and clips ship as imported.
	 */
	readonly pose?: SealedPose;
}

export const SEALED: readonly SealedConfig[] = [
	{
		// "Macross SDF-1 Low-poly" by jameswmc88, bought by David on CGTrader
		// (#230, #492: option C). Attack mode, the arms the ARMD carriers, with
		// its cruiser-to-attack transformation as one clip.
		id: 'sdf1b',
		title: 'Macross SDF-1 Low-poly (CGTrader)',
		dir: 'assets/private/sdf1_cgtrader',
		fbx: 'SDF-1 fbx/SDF-1.FBX',
		obj: 'SDF-1 obj/SDF-1 obj/SDF-1.obj',
		maps: ['maps/maps', 'SDF-1 obj/SDF-1 obj'],
		maxTextureSize: 2048,
		drop: /^Camera/,
		// Attack mode, posed for the game (#281). The clip "Take 001" is the
		// whole transformation: everything has settled by key 168 (7.0 s) but
		// the main gun, whose booms the clip then lowers forward to fire
		// (7.0-8.3 s). They are held raised, as the ship stands between shots
		// and as today's model has them. The carriers hang at the ship's sides
		// at the clip's end; each is swung at its wrist (the hand node that
		// holds it) to point straight ahead, deck up, the way the arms are held
		// for launching. Each carrier's own frame: bow along -Y (its thrusters
		// and bridge are toward +Y), deck facing +Z (the bridge stands on it).
		pose: {
			clip: 'Take 001',
			at: 24.7,
			hold: [{ node: /^SDF gunL/, at: 6.9 }],
			aim: [
				{
					joint: 'sdf L hand',
					part: 'ARMD01',
					forward: [0, -1, 0],
					up: [0, 0, 1],
					toForward: [0, 0, 1],
					toUp: [0, 1, 0]
				},
				{
					joint: 'sdf L hand001',
					part: 'Armd02',
					forward: [0, -1, 0],
					up: [0, 0, 1],
					toForward: [0, 0, 1],
					toUp: [0, 1, 0]
				}
			],
			// Canon.md: 1,210 m, the cruiser's length. The rest pose is the cruiser.
			length: 1210,
			// Faces +Z as modelled; turned to face -X, which the glTF loader's
			// handedness flip shows as +X, the way today's model faces
			// (src/core/collision/sdf1.ts). Its left arm (+X as modelled) then
			// lies at +Z, where the Prometheus is.
			turn: -90,
			// The left carrier (ARMD01, the ship's left arm: the Prometheus's
			// place, Canon.md) on today's deck: src/core/intro/launch.ts
			// PROMETHEUS_DECK at canon size, relative to the ship's root at
			// (-350, 0, 0): top -118, bow -47, middle z 170, in glTF's x (the
			// loader shows glTF x as -x).
			deck: { node: 'ARMD Body', forward: '-x', to: { top: -118, bow: -303, middle: 170 } },
			// As today's ship stands (src/core/sdf1.ts SDF1_POSITION at canon size).
			proxies: { minSize: 25, root: [-350, 0, 0] }
		}
	}
];

export interface ModelStats {
	nodes: number;
	meshes: number;
	primitives: number;
	triangles: number;
	vertices: number;
	materials: number;
	/** Each texture: its name, width x height, and stored bytes. */
	textures: { name: string; size: [number, number]; bytes: number }[];
	animations: { name: string; channels: number; seconds: number }[];
	/** Width (x), height (y), depth (z) of the whole model, in the file's units (metres). */
	size: [number, number, number];
}

export interface SealedEntry {
	id: string;
	title: string;
	source: string;
	sourceHash: string;
	file: string;
	/** The committed blob: what the game fetches. */
	bytes: number;
	hash: string;
	/** The baked GLB inside it, never written to the repo. */
	plainBytes: number;
	plainHash: string;
	/** The seller's OBJ, as the cross-check of the import (an FBX model only). */
	obj?: { triangles: number; objects: number };
	lossless?: ModelStats;
	/**
	 * A sealed prop kit (#632): baked by tools/assets/kit.ts from its KITS entry,
	 * its items in kits.json, its blob held here like any sealed model's.
	 */
	kit?: true;
	runtime: ModelStats;
	/** The baked pose (#281), when the model has one. */
	pose?: Posed;
}

/** What the pose bake did: its scale (metres per file unit), its deck as placed, the joins. */
export interface Posed {
	scale: number;
	deck: DeckMeasure;
	drawCalls: { before: number; after: number };
	/** Triangles whose texture coordinates were brought into range (sealedPose tameTexcoords). */
	texcoords: { moved: number; flattened: number };
	/** Collision spans measured on the placed parts (sealedPose partSpans). */
	proxies: Span[];
}

const round4 = (n: number) => Math.round(n * 1e4) / 1e4;
function roundDeck(d: DeckMeasure): DeckMeasure {
	return {
		tilt: round4(d.tilt),
		top: round(d.top),
		bow: round(d.bow),
		middle: round(d.middle),
		length: round(d.length),
		width: round(d.width)
	};
}

const QUIET = new Logger(Logger.Verbosity.ERROR);
const round = (n: number) => Math.round(n * 100) / 100;

/** sha-256 of bytes in memory, first 16 hex characters, as hashFile. */
function hashBytes(bytes: Uint8Array): string {
	return createHash('sha256').update(bytes).digest('hex').slice(0, 16);
}

/** Triangles and objects in an OBJ: each n-gon fans into n - 2 triangles. */
export function countObj(text: string): { triangles: number; objects: number } {
	let triangles = 0;
	let objects = 0;
	for (const line of text.split('\n')) {
		if (line.startsWith('f ')) triangles += line.trim().split(/\s+/).length - 3;
		else if (line.startsWith('o ')) objects++;
	}
	return { triangles, objects };
}

export async function measure(doc: Document): Promise<ModelStats> {
	const root = doc.getRoot();
	let vertices = 0;
	for (const mesh of root.listMeshes())
		for (const p of mesh.listPrimitives()) vertices += p.getAttribute('POSITION')?.getCount() ?? 0;
	const textures: ModelStats['textures'] = [];
	for (const t of root.listTextures()) {
		const [w, h] = t.getSize() ?? [0, 0];
		textures.push({ name: t.getName(), size: [w, h], bytes: t.getImage()?.byteLength ?? 0 });
	}
	const scene = root.getDefaultScene() ?? root.listScenes()[0]!;
	const { min, max } = getBounds(scene);
	return {
		nodes: root.listNodes().length,
		meshes: root.listMeshes().length,
		primitives: countPrimitives(doc),
		triangles: countTriangles(doc),
		vertices,
		materials: root.listMaterials().length,
		textures,
		animations: root.listAnimations().map((a) => ({
			name: a.getName(),
			channels: a.listChannels().length,
			seconds: round(Math.max(0, ...a.listSamplers().map((s) => s.getInput()?.getMax([0])[0] ?? 0)))
		})),
		size: [round(max[0] - min[0]), round(max[1] - min[1]), round(max[2] - min[2])]
	};
}

/** The import's own findings: it dropped nothing the OBJ has. */
export function checkLossless(
	lossless: Pick<ModelStats, 'triangles' | 'meshes'>,
	obj: { triangles: number; objects: number }
): Finding[] {
	const findings: Finding[] = [];
	// The two exports fan a few n-gons differently; a part gone would cost hundreds.
	if (Math.abs(lossless.triangles - obj.triangles) > obj.triangles * 0.001) {
		findings.push({
			severity: 'fail',
			check: 'lossless',
			detail: `the import has ${lossless.triangles} triangles, the OBJ ${obj.triangles}`
		});
	}
	if (lossless.meshes !== obj.objects) {
		findings.push({
			severity: 'fail',
			check: 'lossless',
			detail: `the import has ${lossless.meshes} meshes, the OBJ ${obj.objects} objects`
		});
	}
	return findings;
}

/** The FBX2glTF binary, fetched into the private folder on first use. */
function converter(repoRoot: string): string {
	const prefix = join(repoRoot, 'assets/private/.tools');
	const platform =
		process.platform === 'win32'
			? 'Windows_NT'
			: process.platform === 'darwin'
				? 'Darwin'
				: 'Linux';
	const exe = join(
		prefix,
		'node_modules/fbx2gltf/bin',
		platform,
		process.platform === 'win32' ? 'FBX2glTF.exe' : 'FBX2glTF'
	);
	if (!existsSync(exe)) {
		console.log(`assets: fetching ${CONVERTER} into assets/private/.tools (once)`);
		execFileSync(
			process.platform === 'win32' ? 'npm.cmd' : 'npm',
			[
				'install',
				'--prefix',
				prefix,
				'--no-save',
				'--no-package-lock',
				'--no-audit',
				'--no-fund',
				CONVERTER
			],
			{ stdio: 'inherit', shell: process.platform === 'win32' }
		);
		if (process.platform !== 'win32') chmodSync(exe, 0o755);
	}
	return exe;
}

/**
 * The lossless GLB, converted again only when the FBX has changed (its hash
 * is stamped beside it). Returns its path.
 */
export async function importLossless(repoRoot: string, cfg: SealedConfig): Promise<string> {
	const dir = join(repoRoot, cfg.dir);
	const out = join(dir, 'lossless.glb');
	const stampPath = join(dir, 'lossless.json');
	const sourceHash = await hashFile(join(dir, cfg.fbx));
	const stamp = { sourceHash, converter: CONVERTER };
	if (existsSync(out) && existsSync(stampPath)) {
		const old = JSON.parse(await readFile(stampPath, 'utf8')) as typeof stamp;
		if (old.sourceHash === stamp.sourceHash && old.converter === stamp.converter) return out;
	}
	// FBX2glTF looks for each texture beside the FBX by file name (the FBX holds
	// the modeller's own D:\ paths), so the FBX and its maps are staged together.
	const stage = join(dir, '_import');
	await rm(stage, { recursive: true, force: true });
	await mkdir(stage, { recursive: true });
	await copyFile(join(dir, cfg.fbx), join(stage, 'model.fbx'));
	for (const maps of cfg.maps) {
		for (const name of await readdir(join(dir, maps))) {
			if (/\.(jpe?g|png|tga)$/i.test(name))
				await copyFile(join(dir, maps, name), join(stage, name));
		}
	}
	console.log(`assets: ${cfg.id} importing ${cfg.fbx} losslessly`);
	execFileSync(
		converter(repoRoot),
		[
			'--binary',
			'--long-indices',
			'auto',
			'--compute-normals',
			'never',
			'--user-properties',
			'--input',
			'model.fbx',
			'--output',
			'lossless'
		],
		{ cwd: stage, stdio: ['ignore', 'ignore', 'inherit'] }
	);
	await copyFile(join(stage, 'lossless.glb'), out);
	await rm(stage, { recursive: true, force: true });
	await writeFile(stampPath, JSON.stringify(stamp, null, '\t') + '\n');
	return out;
}

/** Drops the nodes `cfg.drop` names, their subtrees, and the clip's channels that drove them. */
function dropNodes(doc: Document, pattern: RegExp): string[] {
	const dropped: string[] = [];
	for (const node of doc.getRoot().listNodes()) {
		if (!pattern.test(node.getName()) || node.isDisposed()) continue;
		dropped.push(node.getName());
		const doomed = [node];
		for (let i = 0; i < doomed.length; i++) doomed.push(...doomed[i]!.listChildren());
		for (const anim of doc.getRoot().listAnimations()) {
			for (const channel of anim.listChannels()) {
				if (doomed.includes(channel.getTargetNode()!)) {
					channel.getSampler()?.dispose();
					channel.dispose();
				}
			}
		}
		for (const n of doomed.reverse()) n.dispose();
	}
	return dropped;
}

/** The runtime model's bytes, from the lossless import. */
export async function bakeRuntime(
	io: NodeIO,
	losslessPath: string,
	cfg: SealedConfig
): Promise<{ glb: Uint8Array; lossless: ModelStats; runtime: ModelStats; posed?: Posed }> {
	const doc = await io.read(losslessPath);
	doc.setLogger(QUIET);
	const lossless = await measure(doc);
	dropNodes(doc, cfg.drop);
	for (const camera of doc.getRoot().listCameras()) camera.dispose();
	let posed: Posed | undefined;
	if (cfg.pose) {
		const { scale, deck, proxies } = applyPose(doc, cfg.pose);
		const texcoords = await tameTexcoords(doc);
		const { before, after } = await joinByMaterial(doc);
		posed = {
			scale: round4(scale),
			deck: roundDeck(deck),
			drawCalls: { before, after },
			texcoords,
			proxies
		};
	}
	await doc.transform(
		prune({
			propertyTypes: [
				PropertyType.ACCESSOR,
				PropertyType.TEXTURE,
				PropertyType.MATERIAL,
				PropertyType.CAMERA,
				PropertyType.MESH,
				PropertyType.PRIMITIVE
			]
		}),
		dedup()
	);
	await resizeTextures(doc, cfg.maxTextureSize);
	await compressTextures(doc, 'webp');
	// Measured before Draco, as gltf-transform reads it without a decoder; but
	// the triangles from the written bytes (#1374): Draco drops degenerate faces.
	const measured = await measure(doc);
	await compressGeometry(doc, 'draco');
	const glb = await io.writeBinary(doc);
	const runtime = { ...measured, triangles: emittedTriangles(glbJson(glb)) };
	return { glb, lossless, runtime, ...(posed ? { posed } : {}) };
}

/** What to do with one sealed model: bake it from its source, or keep the committed blob. */
export function planSealed(
	cfg: Pick<SealedConfig, 'id' | 'dir' | 'fbx'>,
	sourcePresent: boolean,
	committed: SealedEntry | undefined,
	blobPresent: boolean
): 'bake' | 'keep' {
	if (sourcePresent) return 'bake';
	if (!committed || !blobPresent) {
		throw new Error(
			`${cfg.id}: its source ${cfg.dir}/${cfg.fbx} is not on this machine (it is never ` +
				`committed: see assets/private.md) and no sealed blob is committed either`
		);
	}
	return 'keep';
}

/** The committed sealed.json, or none. */
export async function readSealedManifest(outDir: string): Promise<SealedEntry[]> {
	const path = join(outDir, SEALED_DIR, SEALED_MANIFEST);
	if (!existsSync(path)) return [];
	return JSON.parse(await readFile(path, 'utf8')) as SealedEntry[];
}

/**
 * Holds public/assets/sealed/ to its manifest: every entry's blob there, of
 * its recorded size and hash, sealed; and nothing else in the folder but the
 * manifest, above all no readable model. Returns the problems; empty is clean.
 */
export async function checkSealedOutput(
	outDir: string,
	entries?: SealedEntry[]
): Promise<string[]> {
	const problems: string[] = [];
	const dir = join(outDir, SEALED_DIR);
	const list = entries ?? (await readSealedManifest(outDir));
	const expected = new Set<string>([SEALED_MANIFEST]);
	for (const e of list) {
		const rel = `${e.id}/${e.file}`;
		expected.add(rel);
		const path = join(dir, e.id, e.file);
		if (!existsSync(path)) {
			problems.push(`${rel} is in ${SEALED_MANIFEST} but not on disk`);
			continue;
		}
		const size = (await stat(path)).size;
		if (size !== e.bytes)
			problems.push(`${rel} is ${size} bytes, ${SEALED_MANIFEST} says ${e.bytes}`);
		const hash = await hashFile(path);
		if (hash !== e.hash)
			problems.push(`${rel} hashes to ${hash}, ${SEALED_MANIFEST} says ${e.hash}`);
		const head = (await readFile(path)).subarray(0, 64);
		if (!isSealed(head)) problems.push(`${rel} is not a sealed blob`);
	}
	if (existsSync(dir)) {
		const walk = async (prefix: string): Promise<string[]> => {
			const out: string[] = [];
			for (const d of await readdir(join(dir, prefix), { withFileTypes: true })) {
				const rel = prefix ? `${prefix}/${d.name}` : d.name;
				if (d.isDirectory()) out.push(...(await walk(rel)));
				else out.push(rel);
			}
			return out;
		};
		for (const rel of await walk('')) {
			if (!expected.has(rel))
				problems.push(`${rel} is in ${SEALED_DIR}/ but in no entry of ${SEALED_MANIFEST}`);
			const head = (await readFile(join(dir, rel))).subarray(0, 4);
			if (head.toString('latin1') === 'glTF' || /\.(glb|gltf)$/i.test(rel)) {
				problems.push(`${rel} is a readable glTF: a sealed model must never ship in the open`);
			}
		}
	}
	return problems;
}

async function bakeSealed(
	io: NodeIO,
	repoRoot: string,
	outDir: string,
	cfg: SealedConfig
): Promise<{ entry: SealedEntry; findings: Finding[] }> {
	const losslessPath = await importLossless(repoRoot, cfg);
	const obj = countObj(await readFile(join(repoRoot, cfg.dir, cfg.obj), 'utf8'));
	const { glb, lossless, runtime, posed } = await bakeRuntime(io, losslessPath, cfg);
	const findings = checkLossless(lossless, obj);
	try {
		const loaded = await loadGlbBytesInBabylon(glb);
		if (loaded.vertices === 0) {
			findings.push({
				severity: 'fail',
				check: 'babylon-load',
				detail: `${cfg.id} loaded with no geometry`
			});
		}
	} catch (error) {
		findings.push({ severity: 'fail', check: 'babylon-load', detail: messageOf(error) });
	}
	const blob = await seal(glb, cfg.id);
	// Opened again before it is written: a blob the game cannot open is no output.
	const back = await unseal(blob, cfg.id);
	if (back.length !== glb.length || hashBytes(back) !== hashBytes(glb)) {
		throw new Error(`${cfg.id}: the sealed blob does not open to the bytes sealed`);
	}
	const target = join(outDir, SEALED_DIR, cfg.id);
	await rm(target, { recursive: true, force: true });
	await mkdir(target, { recursive: true });
	await writeFile(join(target, SEALED_FILE), blob);
	return {
		entry: {
			id: cfg.id,
			title: cfg.title,
			source: `${cfg.dir}/${cfg.fbx}`,
			sourceHash: await hashFile(join(repoRoot, cfg.dir, cfg.fbx)),
			file: SEALED_FILE,
			bytes: blob.length,
			hash: hashBytes(blob),
			plainBytes: glb.length,
			plainHash: hashBytes(glb),
			obj,
			lossless,
			runtime,
			...(posed ? { pose: posed } : {})
		},
		findings
	};
}

export interface SealedResult {
	entries: SealedEntry[];
	/** Models whose source was not here, their committed blob kept. */
	kept: string[];
	findings: { id: string; findings: Finding[] }[];
}

export async function buildSealed(
	io: NodeIO,
	repoRoot: string,
	outDir: string,
	configs: readonly SealedConfig[] = SEALED,
	/** The sealed prop kits (#632), as buildKits baked or kept them: listed beside the models. */
	kits: readonly SealedEntry[] = []
): Promise<SealedResult> {
	const previous = await readSealedManifest(outDir);
	const entries: SealedEntry[] = [...kits];
	const kept: string[] = [];
	const findings: SealedResult['findings'] = [];
	for (const k of kits) {
		const problems = await checkSealedOutput(outDir, [k]);
		findings.push({
			id: k.id,
			findings: problems
				.filter((p) => p.startsWith(`${k.id}/`))
				.map((detail) => ({ severity: 'fail', check: 'sealed', detail }))
		});
	}
	for (const cfg of configs) {
		const committed = previous.find((e) => e.id === cfg.id);
		const blobPresent = !!committed && existsSync(join(outDir, SEALED_DIR, cfg.id, committed.file));
		const plan = planSealed(
			cfg,
			existsSync(join(repoRoot, cfg.dir, cfg.fbx)),
			committed,
			blobPresent
		);
		if (plan === 'keep') {
			const problems = await checkSealedOutput(outDir, [committed!]);
			findings.push({
				id: cfg.id,
				findings: problems
					.filter((p) => p.startsWith(`${cfg.id}/`))
					.map((detail) => ({ severity: 'fail', check: 'sealed', detail }))
			});
			entries.push(committed!);
			kept.push(cfg.id);
			continue;
		}
		const baked = await bakeSealed(io, repoRoot, outDir, cfg);
		entries.push(baked.entry);
		findings.push({ id: cfg.id, findings: baked.findings });
	}
	entries.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	await mkdir(join(outDir, SEALED_DIR), { recursive: true });
	await writeFile(
		join(outDir, SEALED_DIR, SEALED_MANIFEST),
		JSON.stringify(entries, null, '\t') + '\n'
	);
	return { entries, kept, findings };
}
