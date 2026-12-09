// Bakes the prop kits (#318, tools/assets/kits.ts) into public/assets/kits/:
// one scene.glb per kit, its items as named root nodes, each item standing on
// y = 0 at its own origin, facing +z, in metres. `npm run assets` runs it
// beside the models; `assets:verify` holds its output to the committed bytes.
//
// Per item: the pack's nodes are cut out with their transforms baked in, the
// item is centred over its own footprint and scaled; each source material's
// colour goes into the vertex colours (alpha 0 marks a lit part: a lamp, a
// screen, a red light), and its primitives are joined per texture, so an item
// is one draw call per texture. Normals are dropped: the game draws the kits
// flat-shaded and inked (src/render/city/props.ts) and makes its own. Textures
// are shrunk, restyled toward the city's pastels, and stored as WebP; the
// geometry as Draco, whose decoder the game already has.
//
// **Private kits** (Sketchfab Standard, see kits.ts): their source is in the
// git-ignored assets/private/. Without it, the kit's committed output is kept
// exactly as it is and its entry carried over from kits.json, so a run in CI
// writes the same bytes and `assets:verify` still holds every other asset. A
// private kit with neither source nor committed output fails the run, and a
// kit that is not private fails without its source, as any asset does.
import { copyFile, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
	Logger,
	type Document,
	type Material,
	type Node,
	type Primitive,
	type Texture
} from '@gltf-transform/core';
import type { NodeIO, mat4 } from '@gltf-transform/core';
import {
	getGLPrimitiveCount,
	join as joinPrimitives,
	prune,
	simplifyPrimitive,
	transformPrimitive,
	weld
} from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import type { KitConfig } from './kits';
import { hashFile } from './manifest';
import { checkCredit, checkLoadsInBabylon, type Finding } from './sanity';
import { compressGeometry, compressTextures, resizeTextures } from './stages';

/** Under public/assets. */
export const KITS_DIR = 'kits';
export const KIT_FILE = 'scene.glb';
export const KITS_MANIFEST = 'kits.json';

export interface KitItemEntry {
	id: string;
	triangles: number;
	/** Width (x), height (y) and depth (z) in metres, as baked. */
	size: [number, number, number];
}

export interface KitEntry {
	id: string;
	source: string;
	private: boolean;
	sourceHash: string;
	outputs: string[];
	bytes: number;
	sourceTriangles: number;
	triangles: number;
	/** Draw calls for one of each item: its primitives. */
	primitives: number;
	items: KitItemEntry[];
}

const QUIET = new Logger(Logger.Verbosity.ERROR);
const round = (v: number) => Math.round(v * 1000) / 1000;

/** glTF colour factors are linear; the city's shader works in display values. */
export function linearToDisplay(c: number): number {
	const v = Math.min(1, Math.max(0, c));
	return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
}

/** The city's pastel: a little of the saturation off, then a lift toward white. */
export function pastel(rgb: readonly number[], saturation: number, lift: number): number[] {
	const l = 0.299 * rgb[0]! + 0.587 * rgb[1]! + 0.114 * rgb[2]!;
	return rgb.slice(0, 3).map((c) => {
		const s = l + (c - l) * saturation;
		return Math.min(1, Math.max(0, s + (1 - s) * lift));
	});
}

export function hexToRgb(hex: string): number[] {
	const n = parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
}

function rotScaleTranslate(yawDeg: number, s: number, t: readonly number[]): mat4 {
	const a = (yawDeg * Math.PI) / 180;
	const c = Math.cos(a) * s;
	const n = Math.sin(a) * s;
	// Column-major: R_y(a) * S(s) * T(t).
	const tx = t[0]!,
		ty = t[1]!,
		tz = t[2]!;
	return [
		c,
		0,
		-n,
		0,
		0,
		s,
		0,
		0,
		n,
		0,
		c,
		0,
		c * tx + n * tz,
		s * ty,
		-n * tx + c * tz,
		1
	] as unknown as mat4;
}

function boundsOf(prims: readonly Primitive[]): { min: number[]; max: number[] } {
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	const v: number[] = [];
	for (const p of prims) {
		const pos = p.getAttribute('POSITION')!;
		for (let i = 0; i < pos.getCount(); i++) {
			pos.getElement(i, v);
			for (let k = 0; k < 3; k++) {
				min[k] = Math.min(min[k]!, v[k]!);
				max[k] = Math.max(max[k]!, v[k]!);
			}
		}
	}
	return { min, max };
}

const KEEP_ATTRIBUTES = new Set(['POSITION', 'TEXCOORD_0', 'COLOR_0']);

/**
 * Bakes `kit` from its source document in place: afterwards the scene holds
 * one node per item and nothing else. Pure graph work, no I/O; textures are
 * left to the caller.
 */
export function cutItems(doc: Document, kit: KitConfig): void {
	const root = doc.getRoot();
	const scene = root.getDefaultScene() ?? root.listScenes()[0];
	if (!scene) throw new Error(`${kit.id}: the source has no scene`);
	const byName = new Map<string, Node>();
	scene.traverse((n) => {
		if (n.getMesh()) byName.set(n.getName(), n);
	});
	for (const name of Object.keys(kit.materials ?? {})) {
		if (!root.listMaterials().some((m) => m.getName() === name)) {
			throw new Error(`${kit.id}: no material named '${name}' in the source`);
		}
	}
	const shared = new Map<Texture | null, Material>();
	const materialFor = (texture: Texture | null): Material => {
		let m = shared.get(texture);
		if (!m) {
			m = doc
				.createMaterial(`${kit.id} ${texture ? texture.getName() || texture.getURI() : 'plain'}`)
				.setBaseColorTexture(texture)
				.setMetallicFactor(0)
				.setRoughnessFactor(1);
			shared.set(texture, m);
		}
		return m;
	};
	const made: Node[] = [];
	for (const item of kit.items) {
		const prims: Primitive[] = [];
		for (const name of item.nodes) {
			const node = byName.get(name);
			if (!node) throw new Error(`${kit.id}/${item.id}: no mesh node named '${name}'`);
			const world = node.getWorldMatrix();
			for (const source of node.getMesh()!.listPrimitives()) {
				const material = source.getMaterial();
				const style = kit.materials?.[material?.getName() ?? ''];
				if (style?.drop) continue;
				const p = source.clone();
				for (const semantic of p.listSemantics()) {
					if (!KEEP_ATTRIBUTES.has(semantic)) p.setAttribute(semantic, null);
				}
				for (const target of p.listTargets()) p.removeTarget(target);
				// A clone shares its accessors; two items may cut the same node (a
				// far stand-in), so each gets its own before it is transformed.
				for (const semantic of p.listSemantics())
					p.setAttribute(semantic, p.getAttribute(semantic)!.clone());
				const indices = p.getIndices();
				if (indices) p.setIndices(indices.clone());
				transformPrimitive(p, world);
				const texture = style?.color
					? null
					: (material?.getBaseColorTexture() ?? material?.getEmissiveTexture() ?? null);
				const factor = material?.getBaseColorFactor() ?? [1, 1, 1, 1];
				const rgb = style?.color ? hexToRgb(style.color) : factor.slice(0, 3).map(linearToDisplay);
				// A textured part carries the restyle in its texture; a plain one here.
				const colour = texture ? rgb : pastel(rgb, kit.saturation, kit.pastel);
				const alpha = style?.lit ? 0 : 1;
				const count = p.getAttribute('POSITION')!.getCount();
				const old = p.getAttribute('COLOR_0');
				const colours = new Float32Array(count * 4);
				const v: number[] = [];
				for (let i = 0; i < count; i++) {
					if (old) old.getElement(i, v);
					for (let k = 0; k < 3; k++) colours[i * 4 + k] = colour[k]! * (old ? (v[k] ?? 1) : 1);
					colours[i * 4 + 3] = alpha;
				}
				p.setAttribute(
					'COLOR_0',
					doc.createAccessor().setType('VEC4').setArray(colours).setBuffer(root.listBuffers()[0]!)
				);
				if (!p.getAttribute('TEXCOORD_0')) {
					p.setAttribute(
						'TEXCOORD_0',
						doc
							.createAccessor()
							.setType('VEC2')
							.setArray(new Float32Array(count * 2))
							.setBuffer(root.listBuffers()[0]!)
					);
				}
				p.setMaterial(materialFor(texture));
				prims.push(p);
			}
		}
		if (prims.length === 0) throw new Error(`${kit.id}/${item.id}: nothing left to draw`);
		const { min, max } = boundsOf(prims);
		const dx = max[0]! - min[0]!,
			dy = max[1]! - min[1]!,
			dz = max[2]! - min[2]!;
		const s = item.length
			? item.length / Math.max(dx, dz)
			: item.height
				? item.height / dy
				: kit.scale;
		const centre = [-(min[0]! + max[0]!) / 2, -min[1]!, -(min[2]! + max[2]!) / 2];
		const m = rotScaleTranslate(item.yaw ?? 0, s, centre);
		const mesh = doc.createMesh(item.id);
		for (const p of prims) {
			transformPrimitive(p, m);
			mesh.addPrimitive(p);
		}
		made.push(doc.createNode(item.id).setMesh(mesh));
	}
	for (const child of scene.listChildren()) scene.removeChild(child);
	for (const n of made) scene.addChild(n);
	for (const s of root.listScenes()) if (s !== scene) s.dispose();
	for (const a of root.listAnimations()) a.dispose();
	for (const sk of root.listSkins()) sk.dispose();
	root.setDefaultScene(scene);
}

/** Simplifies each item's primitives toward `max` triangles for the item, in proportion. */
async function simplifyItems(doc: Document, kit: KitConfig): Promise<void> {
	await MeshoptSimplifier.ready;
	for (const mesh of doc.getRoot().listMeshes()) {
		const own = kit.items.find((i) => i.id === mesh.getName())?.maxTriangles;
		const max = own ?? kit.maxItemTriangles;
		if (max === null) continue;
		const prims = mesh.listPrimitives();
		const total = prims.reduce((n, p) => n + getGLPrimitiveCount(p), 0);
		if (total <= max) continue;
		const ratio = max / total;
		// A far stand-in only has to hold its outline at a few pixels.
		const error = max < 100 ? 1 : 0.02;
		for (const p of prims) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio, error });
	}
}

/** Lifts every texture toward the city's pastels, as cutItems does the plain colours. */
async function restyleTextures(doc: Document, kit: KitConfig): Promise<void> {
	if (kit.pastel === 0 && kit.saturation === 1) return;
	for (const texture of doc.getRoot().listTextures()) {
		const image = texture.getImage();
		if (!image) continue;
		const k = kit.pastel;
		const out = await sharp(image)
			.modulate({ saturation: kit.saturation })
			.linear(1 - k, 255 * k)
			.png()
			.toBuffer();
		texture.setImage(new Uint8Array(out)).setMimeType('image/png');
	}
}

function trianglesOf(mesh: { listPrimitives(): Primitive[] }): number {
	return mesh.listPrimitives().reduce((n, p) => n + getGLPrimitiveCount(p), 0);
}

function countDocTriangles(doc: Document): number {
	return doc
		.getRoot()
		.listMeshes()
		.reduce((n, m) => n + trianglesOf(m), 0);
}

export async function bakeKit(
	io: NodeIO,
	kit: KitConfig,
	repoRoot: string,
	outDir: string
): Promise<{ entry: KitEntry; findings: Finding[] }> {
	const sourcePath = join(repoRoot, kit.source);
	const sourceDir = dirname(sourcePath);
	const doc = await io.read(sourcePath);
	doc.setLogger(QUIET);
	const sourceTriangles = countDocTriangles(doc);
	cutItems(doc, kit);
	await doc.transform(prune({ keepLeaves: false }), weld());
	await doc.transform(joinPrimitives({ keepMeshes: true, keepNamed: true }));
	await simplifyItems(doc, kit);
	for (const m of doc.getRoot().listMaterials()) m.setAlphaMode('OPAQUE');
	await resizeTextures(doc, kit.maxTextureSize);
	await restyleTextures(doc, kit);
	await compressTextures(doc, 'webp');
	const items: KitItemEntry[] = doc
		.getRoot()
		.listScenes()[0]!
		.listChildren()
		.map((node) => {
			const mesh = node.getMesh()!;
			const { min, max } = boundsOf(mesh.listPrimitives());
			return {
				id: node.getName(),
				triangles: trianglesOf(mesh),
				size: [round(max[0]! - min[0]!), round(max[1]! - min[1]!), round(max[2]! - min[2]!)]
			};
		});
	const triangles = countDocTriangles(doc);
	const primitives = doc
		.getRoot()
		.listMeshes()
		.reduce((n, m) => n + m.listPrimitives().length, 0);
	await compressGeometry(doc, 'draco');

	const target = join(outDir, KITS_DIR, kit.id);
	await rm(target, { recursive: true, force: true });
	await mkdir(target, { recursive: true });
	const written = join(target, KIT_FILE);
	await io.write(written, doc);
	await copyFile(join(sourceDir, 'license.txt'), join(target, 'license.txt'));
	const findings: Finding[] = [
		...(await checkCredit(target, sourceDir)),
		...(await checkLoadsInBabylon(written))
	];
	const outputs = (await readdir(target)).sort();
	let bytes = 0;
	for (const f of outputs) bytes += (await stat(join(target, f))).size;
	return {
		entry: {
			id: kit.id,
			source: kit.source,
			private: kit.private,
			sourceHash: await hashFile(sourcePath),
			outputs,
			bytes,
			sourceTriangles,
			triangles,
			primitives,
			items
		},
		findings
	};
}

export interface KitsResult {
	entries: KitEntry[];
	/** Private kits whose source was not here, kept as committed. */
	kept: string[];
	findings: { id: string; findings: Finding[] }[];
}

/** The committed kits.json, or none. */
export async function readKitsManifest(outDir: string): Promise<KitEntry[]> {
	const path = join(outDir, KITS_DIR, KITS_MANIFEST);
	if (!existsSync(path)) return [];
	return JSON.parse(await readFile(path, 'utf8')) as KitEntry[];
}

/**
 * What to do with one kit: bake it from its source, keep its committed output
 * (a private kit without its source), or refuse. Exported for the tests.
 */
export function planKit(
	kit: Pick<KitConfig, 'id' | 'private' | 'source'>,
	sourcePresent: boolean,
	committed: KitEntry | undefined,
	outputsPresent: boolean
): 'bake' | 'keep' {
	if (sourcePresent) return 'bake';
	if (!kit.private) {
		throw new Error(`${kit.id}: its source ${kit.source} is missing`);
	}
	if (!committed || !outputsPresent) {
		throw new Error(
			`${kit.id}: its source ${kit.source} is not on this machine (it is never committed: ` +
				`see assets/private.md) and no baked output is committed either`
		);
	}
	return 'keep';
}

export async function buildKits(
	io: NodeIO,
	repoRoot: string,
	outDir: string,
	kits: readonly KitConfig[]
): Promise<KitsResult> {
	const previous = await readKitsManifest(outDir);
	const entries: KitEntry[] = [];
	const kept: string[] = [];
	const findings: KitsResult['findings'] = [];
	for (const kit of kits) {
		const committed = previous.find((e) => e.id === kit.id);
		const outputsPresent =
			!!committed && committed.outputs.every((f) => existsSync(join(outDir, KITS_DIR, kit.id, f)));
		const plan = planKit(kit, existsSync(join(repoRoot, kit.source)), committed, outputsPresent);
		if (plan === 'keep') {
			entries.push(committed!);
			kept.push(kit.id);
			continue;
		}
		const baked = await bakeKit(io, kit, repoRoot, outDir);
		entries.push(baked.entry);
		findings.push({ id: kit.id, findings: baked.findings });
	}
	entries.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	const { writeFile } = await import('node:fs/promises');
	await mkdir(join(outDir, KITS_DIR), { recursive: true });
	await writeFile(
		join(outDir, KITS_DIR, KITS_MANIFEST),
		JSON.stringify(entries, null, '\t') + '\n'
	);
	return { entries, kept, findings };
}
