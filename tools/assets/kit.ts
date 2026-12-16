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
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
	Document,
	Logger,
	PropertyType,
	type Material,
	type Node,
	type Primitive,
	type Texture
} from '@gltf-transform/core';
import type { NodeIO, mat4 } from '@gltf-transform/core';
import {
	compactPrimitive,
	dedup,
	mergeDocuments,
	unpartition,
	getGLPrimitiveCount,
	join as joinPrimitives,
	prune,
	simplifyPrimitive,
	transformPrimitive,
	weld
} from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import type { KitConfig, KitItem, MaterialStyle } from './kits';
import { hashFile } from './manifest';
import { checkCredit, checkLoadsInBabylon, type Finding } from './sanity';
import { seal, unseal } from '../../src/core/sealed';
import { loadGlbBytesInBabylon, messageOf } from './babylon';
import { measure, readSealedManifest, SEALED_DIR, SEALED_FILE, type SealedEntry } from './sealed';
import { compressGeometry, compressTextures, resizeTextures } from './stages';
import { emittedTriangles, glbJson, rootTriangles } from './emitted';
import { GLASS_SLOT, SLOT_ATTRIBUTE, slotCode } from '../../src/core/city/slots';
import { restingFree, scatterPlan } from './scatter';

/** See-through glass's material (#1081): never the plain one a hull or an atlas takes. */
const glassName = (kit: KitConfig): string => `${kit.id} glass`;
const isGlass = (kit: KitConfig, m: Material): boolean => m.getName() === glassName(kit);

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
	/**
	 * A hash of the kit's config in tools/assets/kits.ts as it was baked
	 * (`kitConfigHash`). A private kit kept without its source must still match
	 * it, so a config change on a machine without the pack fails rather than
	 * shipping a stale bake (#1043, assets/private.md).
	 */
	configHash?: string;
	outputs: string[];
	bytes: number;
	sourceTriangles: number;
	triangles: number;
	/** Draw calls for one of each item: its primitives. */
	primitives: number;
	items: KitItemEntry[];
	/** A sealed kit (#632): its blob is public/assets/sealed/<id>/model.bin, in sealed.json. */
	sealed?: true;
	/**
	 * Its items' named pivots (#1044, KitItem.pivots): a car's doors and
	 * wheels, in the item's baked frame (glTF's: the game mirrors x).
	 */
	pivots?: ItemPivots;
}

const QUIET = new Logger(Logger.Verbosity.ERROR);
/** glTF's NEAREST sampler filter. */
const NEAREST = 9728;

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

/**
 * A material's emissive colour (linear) when it glows enough to read as a
 * light: a channel at half strength or more. Null for a faint or no glow.
 */
export function emissiveOf(material: Material | null): number[] | null {
	const e = material?.getEmissiveFactor();
	if (!e || Math.max(...e) < 0.5) return null;
	return [...e];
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

/** A node's name in a pack of one file per prop: its file, then its own name. */
export const fileNode = (file: string, name: string) => `${file}#${name}`;

/** The names of every mesh node under the pack's node `name` (#927). */
function meshesUnder(scene: Node[], name: string): string[] {
	const out: string[] = [];
	let found = false;
	const walk = (n: Node, inside: boolean) => {
		const here = inside || n.getName() === name;
		if (n.getName() === name) found = true;
		if (here && n.getMesh()) out.push(n.getName());
		for (const c of n.listChildren()) walk(c, here);
	};
	for (const n of scene) walk(n, false);
	if (!found) throw new Error(`no node named '${name}'`);
	return out;
}

/** The mesh nodes an item is cut from, by their names in the (merged) source. */
function itemNodes(
	item: KitItem,
	byName: ReadonlyMap<string, Node>,
	kit?: KitConfig,
	roots: Node[] = []
): string[] {
	if (item.under) return item.under.flatMap((g) => meshesUnder(roots, g));
	if (item.rest && kit) {
		const taken = new Set(
			kit.items
				.filter((i) => i !== item && !i.rest)
				.flatMap((i) => itemNodes(i, byName, kit, roots))
		);
		for (const g of item.except ?? []) for (const n of meshesUnder(roots, g)) taken.add(n);
		return [...byName.keys()].filter((n) => !taken.has(n));
	}
	if (!item.file) return [...(item.nodes ?? [])];
	if (item.nodes) return item.nodes.map((n) => fileNode(item.file!, n));
	const all = [...byName.keys()].filter((n) => n.startsWith(`${item.file}#`));
	if (all.length === 0) throw new Error(`${item.id}: no meshes in '${item.file}'`);
	return all;
}

/**
 * A pack of one glb per prop (a source ending in '/'), the files its items
 * name merged into one document under one scene, each mesh node renamed
 * `<file>#<name>`, and its copies of a shared texture made one again.
 */
async function readFolderSource(
	io: NodeIO,
	kit: KitConfig,
	dir: string
): Promise<{ doc: Document; files: string[] }> {
	const files = [...new Set(kit.items.map((i) => i.file).filter((f): f is string => !!f))].sort();
	if (files.length === 0) throw new Error(`${kit.id}: a folder source needs each item's file`);
	const doc = new Document();
	doc.setLogger(QUIET);
	const scene = doc.createScene('pack');
	doc.getRoot().setDefaultScene(scene);
	for (const file of files) {
		const part = await io.read(join(dir, file));
		part.setLogger(QUIET);
		const source = part.getRoot().getDefaultScene() ?? part.getRoot().listScenes()[0]!;
		source.traverse((n) => {
			if (n.getMesh()) n.setName(fileNode(file, n.getName()));
		});
		mergeDocuments(doc, part);
		for (const s of doc.getRoot().listScenes()) {
			if (s === scene) continue;
			for (const child of s.listChildren()) scene.addChild(child);
			s.dispose();
		}
	}
	await doc.transform(dedup({ propertyTypes: [PropertyType.TEXTURE] }), unpartition());
	return { doc, files };
}

/** The world bounds of an item's `frame` nodes (the prop a part is cut from). */
function frameBounds(
	item: KitItem,
	byName: ReadonlyMap<string, Node>
): { min: number[]; max: number[] } {
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	const v: number[] = [];
	for (const name of item.frame ?? []) {
		const node = byName.get(item.file ? fileNode(item.file, name) : name);
		if (!node) throw new Error(`${item.id}: no frame node named '${name}'`);
		const m = node.getWorldMatrix();
		for (const p of node.getMesh()!.listPrimitives()) {
			const pos = p.getAttribute('POSITION')!;
			for (let i = 0; i < pos.getCount(); i++) {
				pos.getElement(i, v);
				for (let k = 0; k < 3; k++) {
					const w = m[k]! * v[0]! + m[4 + k]! * v[1]! + m[8 + k]! * v[2]! + m[12 + k]!;
					min[k] = Math.min(min[k]!, w);
					max[k] = Math.max(max[k]!, w);
				}
			}
		}
	}
	return { min, max };
}

/** What the source material `name` becomes: its own entry, else the first rule it matches (#1043). */
export function styleOf(
	kit: Pick<KitConfig, 'materials' | 'rules'>,
	name: string
): MaterialStyle | undefined {
	return kit.materials?.[name] ?? kit.rules?.find((r) => r.match.test(name))?.style;
}

/** Whether any of the kit's styles names a tint slot (#1043): only then is a second UV set baked. */
export const isSlotted = (kit: Pick<KitConfig, 'materials' | 'rules'>): boolean =>
	[...Object.values(kit.materials ?? {}), ...(kit.rules ?? []).map((r) => r.style)].some(
		(m) => m.slot !== undefined
	);

/**
 * Bakes `kit` from its source document in place: afterwards the scene holds
 * one node per item and nothing else. Pure graph work, no I/O; textures are
 * left to the caller.
 */
export function cutItems(doc: Document, kit: KitConfig): ItemPivots {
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
	const slotted = isSlotted(kit);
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
	// See-through glass (#1081, core/city/slots GLASS_SLOT): a material of its own,
	// so the join leaves it a primitive of its own, which the game draws blended.
	let glass: Material | null = null;
	const glassMaterial = (): Material =>
		(glass ??= doc.createMaterial(glassName(kit)).setMetallicFactor(0).setRoughnessFactor(1));
	const made: Node[] = [];
	const pivots: ItemPivots = {};
	for (const item of kit.items) {
		const prims: Primitive[] = [];
		const named = (n: string) => (item.file ? fileNode(item.file, n) : n);
		const wheels = new Set(item.wheels?.nodes.map(named) ?? []);
		const swung = item.swing ? named(item.swing.node) : null;
		const pivotNodes = new Map<string, readonly number[]>();
		// A pre-fractured prop's pieces (#1210, KitItem.scatter): each node's primitives, to lay out as a heap.
		const pieces = item.scatter ? new Map<string, Primitive[]>() : null;
		for (const name of itemNodes(item, byName, kit, scene.listChildren())) {
			const node = byName.get(name);
			if (!node) throw new Error(`${kit.id}/${item.id}: no mesh node named '${name}'`);
			const fixed = node.getWorldMatrix();
			if (item.pivots?.some((n) => named(n) === name))
				pivotNodes.set(name.slice(name.indexOf('#') + 1), [fixed[12]!, fixed[13]!, fixed[14]!]);
			// A door left open (#1044): turned outward about its own hinge, its origin.
			const open = name === swung ? swingOutward(fixed, item.swing!.degrees) : null;
			const stays = open ? alongTheBody(node.getMesh()!.listPrimitives()) : new Set<Primitive>();
			// A wheel rebuilt (#1044), not simplified (#330): a tyre and a flat rim.
			if (wheels.has(name)) {
				prims.push(wheelPrimitive(doc, kit, node, fixed, item.wheels!, materialFor(null)));
				continue;
			}
			for (const source of node.getMesh()!.listPrimitives()) {
				const world = open && !stays.has(source) ? open : fixed;
				const material = source.getMaterial();
				if (item.skip?.test(material?.getName() ?? '')) continue;
				const style =
					item.materials?.[material?.getName() ?? ''] ?? styleOf(kit, material?.getName() ?? '');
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
				// A slice of a whole building (#1051): only the parts wholly inside the box.
				if (item.crop && !cropPrimitive(p, item.crop)) continue;
				// A whole building sealed shut (#1295): its rooms and furniture left out.
				if (item.hollow && !cropPrimitive(p, item.hollow, false, item.hollowKeep)) continue;
				// A walk-in one's doorways (#1381): cut through its walls to our door's size.
				// and its rooms cleared of what the hollow left, its kept frames spared.
				if (item.cuts && !cutPrimitive(p, item.cuts, item.hollowKeep)) continue;
				const texture = style?.color
					? null
					: (material?.getBaseColorTexture() ?? material?.getEmissiveTexture() ?? null);
				const factor = material?.getBaseColorFactor() ?? [1, 1, 1, 1];
				// A glowing part the kit says nothing about (a car's headlight, #330)
				// takes its glow's colour, unbanded, as the pack shows it.
				const glow = style ? null : emissiveOf(material);
				const rgb = style?.color
					? hexToRgb(style.color)
					: (glow ?? factor.slice(0, 3)).map(linearToDisplay);
				// A textured part carries the restyle in its texture; a plain one here.
				const colour = texture ? rgb : pastel(rgb, kit.saturation, kit.pastel);
				const alpha = (style?.lit ?? !!glow) ? 0 : 1;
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
				// Tint slots (#1043): every primitive of a slotted kit carries one, 0 where none.
				if (slotted) {
					const code = style?.slot ? slotCode(style.slot) : 0;
					const slots = new Float32Array(count * 2);
					for (let i = 0; i < count; i++) slots[i * 2] = code;
					p.setAttribute(
						SLOT_ATTRIBUTE,
						doc.createAccessor().setType('VEC2').setArray(slots).setBuffer(root.listBuffers()[0]!)
					);
				}
				p.setMaterial(
					style?.slot === GLASS_SLOT && !texture ? glassMaterial() : materialFor(texture)
				);
				prims.push(p);
				if (pieces) pieces.set(name, [...(pieces.get(name) ?? []), p]);
			}
		}
		if (pieces) layHeap([...pieces.values()], item.scatter!);
		if (prims.length === 0) throw new Error(`${kit.id}/${item.id}: nothing left to draw`);
		const { min, max } = item.frameAll
			? frameBounds({ ...item, frame: [...byName.keys()] }, byName)
			: item.frame
				? frameBounds(item, byName)
				: boundsOf(prims);
		const dx = max[0]! - min[0]!,
			dy = max[1]! - min[1]!,
			dz = max[2]! - min[2]!;
		const s = item.length
			? item.length / Math.max(dx, dz)
			: item.height
				? item.height / dy
				: kit.scale;
		const centre =
			(item.origin ?? kit.origin) === 'pack'
				? [0, 0, 0]
				: [-(min[0]! + max[0]!) / 2, -min[1]!, -(min[2]! + max[2]!) / 2];
		const m = rotScaleTranslate(item.yaw ?? 0, s, centre);
		const mesh = doc.createMesh(item.id);
		for (const p of prims) transformPrimitive(p, m);
		if (item.raiseAbove) raiseAbove(prims, item.raiseAbove);
		for (const p of prims) mesh.addPrimitive(p);
		made.push(doc.createNode(item.id).setMesh(mesh));
		if (pivotNodes.size) {
			const out: Record<string, [number, number, number]> = {};
			for (const [n, [x, y, z]] of [...pivotNodes].sort(([a], [b]) => (a < b ? -1 : 1)))
				out[n] = [0, 1, 2].map((k) =>
					round(m[k]! * x! + m[4 + k]! * y! + m[8 + k]! * z! + m[12 + k]!)
				) as [number, number, number];
			pivots[item.id] = out;
		}
	}
	for (const child of scene.listChildren()) scene.removeChild(child);
	// Every node of the pack's goes, children too: prune takes a detached root but not
	// the meshes under it, so a file of pieces under an empty (#1210) kept its materials.
	for (const n of root.listNodes()) if (!made.includes(n)) n.dispose();
	for (const n of made) scene.addChild(n);
	for (const s of root.listScenes()) if (s !== scene) s.dispose();
	// Its samplers too (#1602): an animation disposed alone leaves its samplers holding
	// their keyframe accessors, which prune keeps, 200 KB of them for a rigged download.
	for (const a of root.listAnimations()) {
		for (const s of a.listSamplers()) s.dispose();
		for (const c of a.listChannels()) c.dispose();
		a.dispose();
	}
	for (const sk of root.listSkins()) sk.dispose();
	root.setDefaultScene(scene);
	return pivots;
}

/**
 * An item's upper part raised (#1313, KitItem.raiseAbove): every corner above
 * `from` (baked metres) lifted by one amount, so the highest reaches `to`.
 */
export function raiseAbove(
	prims: readonly Primitive[],
	{ from, to }: { from: number; to: number }
): void {
	let top = -Infinity;
	for (const p of prims) {
		const a = p.getAttribute('POSITION')!.getArray()!;
		for (let i = 1; i < a.length; i += 3) top = Math.max(top, a[i]!);
	}
	if (!(top > from) || to <= from)
		throw new Error(`raiseAbove: top ${top} not above ${from}, or ${to} not above it`);
	const lift = to - top;
	for (const p of prims) {
		const position = p.getAttribute('POSITION')!;
		const a = position.getArray()!.slice() as Float32Array<ArrayBuffer>;
		for (let i = 1; i < a.length; i += 3) if (a[i]! > from + 1e-4) a[i] = a[i]! + lift;
		position.setArray(a);
	}
}

/**
 * A pre-fractured prop's pieces laid out as a heap (#1210, KitItem.scatter,
 * tools/assets/scatter.ts): each piece, its primitives already in the prop's
 * frame, pushed out and laid on the ground, and the faces it lies on left out.
 */
function layHeap(pieces: readonly Primitive[][], scatter: NonNullable<KitItem['scatter']>): void {
	const shapes = pieces.map((prims) =>
		prims.flatMap((p) => [...(p.getAttribute('POSITION')!.getArray() as Float32Array)])
	);
	const plan = scatterPlan(shapes, scatter.seed, scatter.spread);
	pieces.forEach((prims, i) => {
		for (const p of prims) {
			transformPrimitive(p, plan[i]!);
			const indices = p.getIndices();
			if (!indices) continue;
			const positions = p.getAttribute('POSITION')!.getArray()!;
			indices.setArray(restingFree(positions, indices.getArray()!));
		}
	});
}

/**
 * The triangles of `indices` as parts (#1051, KitItem.crop): runs of
 * triangles that share a corner by place, not by index, as a flat-shaded
 * pack splits every face's corners. Each part is its triangles' first index
 * (a multiple of 3) in `indices`.
 */
export function partsByPlace(positions: ArrayLike<number>, indices: ArrayLike<number>): number[][] {
	const key = (v: number) =>
		`${Math.round(positions[v * 3]! * 1000)},${Math.round(positions[v * 3 + 1]! * 1000)},${Math.round(positions[v * 3 + 2]! * 1000)}`;
	const parent = new Map<string, string>();
	const find = (k: string): string => {
		let r = k;
		while (parent.get(r) !== undefined && parent.get(r) !== r) r = parent.get(r)!;
		let c = k;
		while (c !== r) {
			const next = parent.get(c)!;
			parent.set(c, r);
			c = next;
		}
		return r;
	};
	for (let t = 0; t < indices.length; t += 3) {
		const r0 = find(key(indices[t]!));
		if (!parent.has(r0)) parent.set(r0, r0);
		for (let c = 1; c < 3; c++) {
			const r = find(key(indices[t + c]!));
			if (r !== r0) parent.set(r, r0);
		}
	}
	const parts = new Map<string, number[]>();
	for (let t = 0; t < indices.length; t += 3) {
		const r = find(key(indices[t]!));
		const list = parts.get(r);
		if (list) list.push(t);
		else parts.set(r, [t]);
	}
	return [...parts.values()];
}

/**
 * Keeps only the parts of `p` wholly inside `box` (#1051, KitItem.crop), its
 * positions already in the file's frame; with `keepInside` false, only the
 * parts not wholly inside it (#1295, KitItem.hollow). False if nothing is left.
 */
function cropPrimitive(
	p: Primitive,
	box: NonNullable<KitItem['crop']>,
	keepInside = true,
	/** With `keepInside` false (a hollow), the parts wholly inside one of these stay (#1381). */
	spare: NonNullable<KitItem['hollowKeep']> = []
): boolean {
	const positions = p.getAttribute('POSITION')!.getArray()!;
	const all = p.getIndices()?.getArray();
	const indices = all ?? Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
	const kept: number[] = [];
	const eps = 1e-3;
	const within = (part: readonly number[], b: NonNullable<KitItem['crop']>) => {
		for (const t of part)
			for (let c = 0; c < 3; c++) {
				const v = indices[t + c]!;
				for (let k = 0; k < 3; k++) {
					const x = positions[v * 3 + k]!;
					if (x < b.min[k]! - eps || x > b.max[k]! + eps) return false;
				}
			}
		return true;
	};
	for (const part of partsByPlace(positions, indices)) {
		let inside = within(part, box);
		if (inside && !keepInside && spare.some((s) => within(part, s))) inside = false;
		if (inside === keepInside)
			for (const t of part) kept.push(indices[t]!, indices[t + 1]!, indices[t + 2]!);
	}
	if (kept.length === 0) return false;
	if (p.getIndices()) p.getIndices()!.setArray(Uint32Array.from(kept));
	else
		p.setIndices(
			p.getAttribute('POSITION')!.clone().setType('SCALAR').setArray(Uint32Array.from(kept))
		);
	compactPrimitive(p);
	return true;
}

type CutBox = NonNullable<KitItem['cuts']>[number];

/**
 * Cuts the openings `boxes` out of `p` (#1381, KitItem.cuts), its positions
 * already in the file's frame: each triangle a box crosses is clipped to the
 * part of it outside the box (split plane by plane, the pieces outside each
 * kept, what is left inside dropped), its other attributes interpolated along.
 * A triangle no box crosses is kept as it is, and so is one wholly inside one
 * of `spare` (a hollow's kept frames, KitItem.hollowKeep). False if nothing is left.
 */
export function cutPrimitive(
	p: Primitive,
	boxes: readonly CutBox[],
	spare: NonNullable<KitItem['hollowKeep']> = []
): boolean {
	const semantics = p.listSemantics();
	const accessors = semantics.map((s) => p.getAttribute(s)!);
	const sizes = accessors.map((a) => a.getElementSize());
	const count = p.getAttribute('POSITION')!.getCount();
	const indexAcc = p.getIndices();
	const indices: number[] = indexAcc
		? Array.from(indexAcc.getArray()! as ArrayLike<number>)
		: Array.from({ length: count }, (_, i) => i);
	/** A vertex: every attribute's components in order, POSITION's among them. */
	const vertex = (i: number): number[] => {
		const out: number[] = [];
		accessors.forEach((a) => out.push(...a.getElement(i, [] as number[])));
		return out;
	};
	/** Where POSITION's components start in a vertex. */
	const posAt = sizes.slice(0, semantics.indexOf('POSITION')).reduce((n, k) => n + k, 0);
	const eps = 1e-6;
	const lerp = (a: number[], b: number[], t: number) => a.map((v, k) => v + (b[k]! - v) * t);
	/** The parts of convex polygon `poly` on each side of axis `k` = `v`: [below, above]. */
	const split = (poly: number[][], k: number, v: number): [number[][], number[][]] => {
		const below: number[][] = [],
			above: number[][] = [];
		for (let i = 0; i < poly.length; i++) {
			const a = poly[i]!,
				b = poly[(i + 1) % poly.length]!;
			const da = a[posAt + k]! - v,
				db = b[posAt + k]! - v;
			if (da <= eps) below.push(a);
			if (da >= -eps) above.push(a);
			if ((da < -eps && db > eps) || (da > eps && db < -eps)) {
				const m = lerp(a, b, da / (da - db));
				below.push(m);
				above.push(m);
			}
		}
		return [below, above];
	};
	const crosses = (poly: number[][], box: CutBox) => {
		for (let k = 0; k < 3; k++) {
			const vs = poly.map((q) => q[posAt + k]!);
			if (Math.max(...vs) <= box.min[k]! + eps || Math.min(...vs) >= box.max[k]! - eps)
				return false;
		}
		return true;
	};
	/** What of `poly` lies outside `box`, as convex pieces. */
	const outside = (poly: number[][], box: CutBox): number[][][] => {
		if (!crosses(poly, box)) return [poly];
		const kept: number[][][] = [];
		let rest = poly;
		for (let k = 0; k < 3 && rest.length >= 3; k++) {
			const [lo, mid] = split(rest, k, box.min[k]!);
			if (lo.length >= 3) kept.push(lo);
			if (mid.length < 3) return kept;
			const [inner, hi] = split(mid, k, box.max[k]!);
			if (hi.length >= 3) kept.push(hi);
			rest = inner;
		}
		return kept;
	};
	/** Whether every corner of `poly` lies in `box`, within a millimetre (as a hollow's kept parts). */
	const within = (poly: number[][], box: CutBox) =>
		poly.every((q) =>
			[0, 1, 2].every(
				(k) => q[posAt + k]! >= box.min[k]! - 1e-3 && q[posAt + k]! <= box.max[k]! + 1e-3
			)
		);
	const out: number[][] = [];
	let changed = false;
	for (let t = 0; t < indices.length; t += 3) {
		let pieces = [[vertex(indices[t]!), vertex(indices[t + 1]!), vertex(indices[t + 2]!)]];
		if (!spare.some((s) => within(pieces[0]!, s)))
			for (const box of boxes) pieces = pieces.flatMap((q) => outside(q, box));
		if (pieces.length !== 1 || pieces[0]!.length !== 3) changed = true;
		else {
			const q = pieces[0]!;
			const same = [0, 1, 2].every(
				(c) => q[c] && vertex(indices[t + c]!).every((v, k) => v === q[c]![k])
			);
			if (!same) changed = true;
		}
		// Each convex piece as a fan; slivers of no area dropped.
		for (const q of pieces)
			for (let i = 1; i + 1 < q.length; i++) {
				const a = q[0]!,
					b = q[i]!,
					c = q[i + 1]!;
				const u = [0, 1, 2].map((k) => b[posAt + k]! - a[posAt + k]!);
				const w = [0, 1, 2].map((k) => c[posAt + k]! - a[posAt + k]!);
				const n = Math.hypot(
					u[1]! * w[2]! - u[2]! * w[1]!,
					u[2]! * w[0]! - u[0]! * w[2]!,
					u[0]! * w[1]! - u[1]! * w[0]!
				);
				if (n > 1e-9) out.push(a, b, c);
			}
	}
	if (!out.length) return false;
	if (!changed) return true;
	// Unindexed, then welded back by compactPrimitive: every attribute as floats.
	accessors.forEach((a, s) => {
		const k = sizes[s]!;
		const off = sizes.slice(0, s).reduce((n, m) => n + m, 0);
		const arr = new Float32Array(out.length * k);
		out.forEach((v, i) => {
			for (let c = 0; c < k; c++) arr[i * k + c] = v[off + c]!;
		});
		p.setAttribute(semantics[s]!, a.clone().setNormalized(false).setArray(arr));
	});
	const seq = Uint32Array.from({ length: out.length }, (_, i) => i);
	if (indexAcc) p.setIndices(indexAcc.clone().setArray(seq));
	else p.setIndices(p.getAttribute('POSITION')!.clone().setType('SCALAR').setArray(seq));
	compactPrimitive(p);
	return true;
}

/** Each item's named pivots (#1044, KitItem.pivots): node to its origin in the item's baked frame. */
export type ItemPivots = Record<string, Record<string, [number, number, number]>>;

/** Sides of a rebuilt wheel's tyre (#1044). */
export const WHEEL_SIDES = 16;
/** A rebuilt wheel's rim, as a share of its tyre's radius, and how far it is set into the tyre. */
const RIM_SHARE = 0.62;
const RIM_INSET = 0.35;

/**
 * A door's parts that run along the body past the door (#1044: the sedan's
 * and the classic's chrome strip is parented to the front door, end to end):
 * they stay with the body when the door swings. Longer, in z, than half
 * again the door's other parts.
 */
function alongTheBody(prims: readonly Primitive[]): Set<Primitive> {
	const length = (p: Primitive) => {
		const a = p.getAttribute('POSITION')!;
		return a.getMax([])[2]! - a.getMin([])[2]!;
	};
	const out = new Set<Primitive>();
	for (const p of prims) {
		const rest = Math.max(0, ...prims.filter((q) => q !== p).map(length));
		if (rest > 0 && length(p) > rest * 1.5) out.add(p);
	}
	return out;
}

/** `world` turned about its own origin's +y by `degrees`, outward: away from x = 0. */
function swingOutward(world: mat4, degrees: number): mat4 {
	const side = world[12]! < 0 ? -1 : 1;
	const a = (side * degrees * Math.PI) / 180;
	const c = Math.cos(a),
		s = Math.sin(a);
	// world * R_y(a), column-major: R_y's columns are (c, 0, -s), (0, 1, 0), (s, 0, c).
	const out = [...world] as number[];
	for (let k = 0; k < 3; k++) {
		out[k] = world[k]! * c - world[8 + k]! * s;
		out[8 + k] = world[k]! * s + world[8 + k]! * c;
	}
	return out as unknown as mat4;
}

/**
 * A wheel as the city draws it (#1044): a `WHEEL_SIDES`-sided tyre round the
 * node's own x (its axle), as big as its tyre, its outer face (away from x = 0)
 * a sidewall round a flat rim set a little in, its inner face one disc. About
 * 130 triangles where the pack's are 700 to 900. Positions in the node's frame.
 */
export function wheelMesh(
	radius: number,
	halfWidth: number,
	outward: 1 | -1
): { positions: number[]; indices: number[]; rim: boolean[] } {
	const n = WHEEL_SIDES;
	const positions: number[] = [];
	const rim: boolean[] = [];
	const indices: number[] = [];
	const ring = (x: number, r: number, isRim: boolean): number => {
		const base = positions.length / 3;
		for (let i = 0; i < n; i++) {
			const a = (i / n) * Math.PI * 2;
			positions.push(x, Math.cos(a) * r, Math.sin(a) * r);
			rim.push(isRim);
		}
		return base;
	};
	const point = (x: number, isRim: boolean): number => {
		positions.push(x, 0, 0);
		rim.push(isRim);
		return positions.length / 3 - 1;
	};
	// Wound outward on every face, seen from +x for the +x face.
	const band = (a: number, b: number) => {
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			indices.push(a + i, b + i, b + j, a + i, b + j, a + j);
		}
	};
	const fan = (centre: number, r0: number, flip: boolean) => {
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			if (flip) indices.push(centre, r0 + j, r0 + i);
			else indices.push(centre, r0 + i, r0 + j);
		}
	};
	const out = outward * halfWidth;
	const inn = -outward * halfWidth;
	const r = radius * RIM_SHARE;
	const inset = out - outward * halfWidth * RIM_INSET;
	const treadIn = ring(inn, radius, false);
	const treadOut = ring(out, radius, false);
	band(treadIn, treadOut);
	// The outer sidewall: tyre to rim's edge, then the rim's lip down into it.
	const wallEdge = ring(out, r, false);
	band(treadOut, wallEdge);
	const lipTop = ring(out, r, true);
	const lipFoot = ring(inset, r, true);
	band(lipTop, lipFoot);
	fan(point(inset, true), lipFoot, outward < 0);
	fan(point(inn, false), treadIn, outward > 0);
	return { positions, indices, rim };
}

/** A wheel node rebuilt as `wheelMesh`, in world space, coloured as its tyre and rim materials. */
function wheelPrimitive(
	doc: Document,
	kit: KitConfig,
	node: Node,
	world: mat4,
	wheels: NonNullable<KitItem['wheels']>,
	material: Material
): Primitive {
	const prims = node.getMesh()!.listPrimitives();
	const of = (re: RegExp) => prims.find((p) => re.test(p.getMaterial()?.getName() ?? ''));
	const tyre = of(wheels.tyre);
	if (!tyre) throw new Error(`${kit.id}: wheel '${node.getName()}' has no tyre material`);
	const colourOf = (p: Primitive | undefined, fallback: readonly number[]) =>
		pastel(
			(p?.getMaterial()?.getBaseColorFactor().slice(0, 3) ?? fallback).map(linearToDisplay),
			kit.saturation,
			kit.pastel
		);
	const tyreColour = colourOf(tyre, [0.02, 0.02, 0.02]);
	const rimColour = colourOf(of(wheels.rim), [0.6, 0.6, 0.6]);
	const pos = tyre.getAttribute('POSITION')!;
	const lo = pos.getMin([]),
		hi = pos.getMax([]);
	const radius = Math.max(hi[1]! - lo[1]!, hi[2]! - lo[2]!) / 2;
	const halfWidth = (hi[0]! - lo[0]!) / 2;
	const mesh = wheelMesh(radius, halfWidth, world[12]! < 0 ? -1 : 1);
	const count = mesh.positions.length / 3;
	const colours = new Float32Array(count * 4);
	for (let i = 0; i < count; i++) {
		const c = mesh.rim[i] ? rimColour : tyreColour;
		colours.set([c[0]!, c[1]!, c[2]!, 1], i * 4);
	}
	const buffer = doc.getRoot().listBuffers()[0]!;
	const accessor = (
		type: 'VEC2' | 'VEC3' | 'VEC4' | 'SCALAR',
		array: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>
	) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
	const p = doc
		.createPrimitive()
		.setAttribute('POSITION', accessor('VEC3', new Float32Array(mesh.positions)))
		.setAttribute('COLOR_0', accessor('VEC4', colours))
		.setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(count * 2)))
		.setIndices(accessor('SCALAR', new Uint32Array(mesh.indices)))
		.setMaterial(material);
	if (isSlotted(kit)) p.setAttribute(SLOT_ATTRIBUTE, accessor('VEC2', new Float32Array(count * 2)));
	transformPrimitive(p, world);
	return p;
}

/**
 * Simplifies each stand-in's primitives toward its `maxTriangles`, in
 * proportion. Every other item is left as the pack made it (#330).
 */
async function simplifyItems(doc: Document, kit: KitConfig): Promise<void> {
	await MeshoptSimplifier.ready;
	for (const mesh of doc.getRoot().listMeshes()) {
		const max = kit.items.find((i) => i.id === mesh.getName())?.maxTriangles;
		if (max === undefined) continue;
		const prims = mesh.listPrimitives();
		const total = prims.reduce((n, p) => n + getGLPrimitiveCount(p), 0);
		if (total <= max) continue;
		// A 24-triangle tree only has to hold its outline at a few pixels.
		// A dense prop of many UV islands (#539): whole, its seams free to collapse.
		if (kit.items.find((i) => i.id === mesh.getName())?.whole) {
			for (const p of prims) {
				const positions = p.getAttribute('POSITION')!.getArray() as Float32Array;
				const indices = Uint32Array.from(p.getIndices()!.getArray()!);
				const uvs = p.getAttribute('TEXCOORD_0')!.getArray() as Float32Array;
				const target = Math.floor((getGLPrimitiveCount(p) * max) / total) * 3;
				// Weighted by UV, so a collapse across a seam does not smear the texture.
				const [kept] = MeshoptSimplifier.simplifyWithAttributes(
					indices,
					positions,
					3,
					Float32Array.from(uvs),
					2,
					[WHOLE_UV_WEIGHT, WHOLE_UV_WEIGHT],
					null,
					target,
					1,
					['Permissive', 'Prune']
				);
				p.getIndices()!.setArray(kept as Uint32Array<ArrayBuffer>);
				compactPrimitive(p);
			}
			continue;
		}
		if (max < 100) {
			for (const p of prims)
				simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: max / total, error: 1 });
			continue;
		}
		// Anything finer goes part by part (#330): simplified whole, an item loses
		// its small parts (a car its wheels and lamps) to its big ones first.
		const scale = boundsDiagonal(prims);
		const all = prims.map((p) => ({
			p,
			positions: p.getAttribute('POSITION')!.getArray() as Float32Array,
			parts: partsOf(Uint32Array.from(p.getIndices()!.getArray()!))
		}));
		const targets = partTargets(
			all.flatMap(({ positions, parts }) =>
				parts.map((part) => ({
					triangles: part.length / 3,
					size: partDiagonal(part, positions) / scale
				}))
			),
			max
		);
		let k = 0;
		for (const { p, positions, parts } of all) {
			const kept: Uint32Array[] = [];
			for (const part of parts) {
				const target = targets[k++]!;
				if (target === 0) continue;
				kept.push(
					target * 3 >= part.length
						? part
						: MeshoptSimplifier.simplify(part, positions, 3, target * 3, 1, ['Sparse'])[0]
				);
			}
			const indices = new Uint32Array(kept.reduce((n, a) => n + a.length, 0));
			let at = 0;
			for (const a of kept) indices.set(a, (at += a.length) - a.length);
			p.getIndices()!.setArray(indices);
			compactPrimitive(p);
		}
	}
}

/** One triangle of an item, as `carHull` reads it: where, which way, how big, what colour. */
export interface HullTri {
	readonly centre: readonly number[];
	readonly normal: readonly number[];
	readonly area: number;
	/** Display RGB, as drawn (restyle and texture included). */
	readonly colour: readonly number[];
}

export interface HullMesh {
	readonly positions: number[];
	/** RGBA per vertex, alpha 1: banded. */
	readonly colours: number[];
	readonly indices: number[];
	/** Per vertex, whether it is the body's paint (#1044): its tint slot in a slotted kit. */
	readonly body: boolean[];
}

const lumaOf = (c: readonly number[]) => 0.299 * c[0]! + 0.587 * c[1]! + 0.114 * c[2]!;

/** The colour covering the most area among `tris`, to 1/32 per channel; `fallback` if none. */
function commonColour(tris: readonly HullTri[], fallback: readonly number[]): readonly number[] {
	const area = new Map<string, { a: number; c: readonly number[] }>();
	for (const t of tris) {
		const key = t.colour.map((v) => Math.round(v * 32)).join(',');
		const e = area.get(key);
		if (e) e.a += t.area;
		else area.set(key, { a: t.area, c: t.colour });
	}
	let best: { a: number; c: readonly number[] } | null = null;
	for (const e of area.values()) if (!best || e.a > best.a) best = e;
	return best?.c ?? fallback;
}

/**
 * A car as a few boxes (#330), for the city to draw past the car's reach where
 * the pack's own model costs too much and a simplified one loses its wheels: the
 * body in its paint, the cabin with its roof's colour on top and its glass's
 * round the sides, and a dark block under each axle. About 36 triangles. The
 * car stands on y = 0, its length along z (cutItems). Its colours are read off
 * the car's own triangles, by area.
 */
export function carHull(
	tris: readonly HullTri[],
	min: readonly number[],
	max: readonly number[]
): HullMesh {
	const h = max[1]! - min[1]!;
	const at = (t: HullTri, k: number) => t.centre[k]!;
	const steep = (t: HullTri) => Math.abs(t.normal[1]!) < 0.6;
	const dark = (t: HullTri) => lumaOf(t.colour) < 0.22;
	const y = (f: number) => min[1]! + f * h;
	const body = commonColour(
		tris.filter((t) => steep(t) && !dark(t) && at(t, 1) > y(0.25) && at(t, 1) < y(0.55)),
		[0.8, 0.8, 0.8]
	);
	// Either winding: a pack's faces are not all wound alike.
	const roofTris = tris.filter((t) => Math.abs(t.normal[1]!) > 0.7 && at(t, 1) > y(0.72));
	const roof = commonColour(roofTris, body);
	const glass = commonColour(
		tris.filter((t) => steep(t) && at(t, 1) > y(0.58) && at(t, 1) < y(0.9)),
		roof
	);
	const tyre = commonColour(
		tris.filter((t) => dark(t) && at(t, 1) < y(0.35)),
		[0.2, 0.2, 0.2]
	);
	// The cabin over the roof's footprint (a pickup's is only the front).
	const cab = { min: [...min], max: [...max] };
	if (roofTris.length) {
		cab.min = [Infinity, 0, Infinity];
		cab.max = [-Infinity, 0, -Infinity];
		for (const t of roofTris)
			for (const k of [0, 2]) {
				cab.min[k] = Math.min(cab.min[k]!, at(t, k));
				cab.max[k] = Math.max(cab.max[k]!, at(t, k));
			}
	}
	// The axles: where the tyres' sidewalls are, front and back (not the low
	// dark bumpers, which run the car's width), as wide as twice their height.
	const length = max[2]! - min[2]!;
	const mid = (min[2]! + max[2]!) / 2;
	const halfWidth = (max[0]! - min[0]!) / 2;
	const centreX = (min[0]! + max[0]!) / 2;
	const axle = (front: boolean): [number, number, number] => {
		const ts = tris.filter(
			(t) =>
				dark(t) &&
				at(t, 1) < y(0.4) &&
				Math.abs(t.normal[0]!) > 0.6 &&
				Math.abs(at(t, 0) - centreX) > halfWidth * 0.5 &&
				at(t, 2) > mid === front
		);
		let area = 0,
			z = 0,
			up = 0;
		for (const t of ts) {
			area += t.area;
			z += at(t, 2) * t.area;
			up += (at(t, 1) - min[1]!) * t.area;
		}
		const c = area > 0 ? z / area : front ? max[2]! - length * 0.2 : min[2]! + length * 0.2;
		const r = Math.min(Math.max(area > 0 ? up / area : h * 0.17, h * 0.1), h * 0.25);
		return [c - r, c + r, min[1]! + 2 * r];
	};
	const out: HullMesh = { positions: [], colours: [], indices: [], body: [] };
	// Faces: +y, -x, +x, -z, +z (no floor: it is never seen).
	const box = (
		lo: readonly number[],
		hi: readonly number[],
		top: readonly number[] | null,
		side: readonly number[]
	) => {
		const [x0, y0, z0] = lo as [number, number, number];
		const [x1, y1, z1] = hi as [number, number, number];
		const quads: [number[][], readonly number[] | null][] = [
			[
				[
					[x0, y1, z0],
					[x0, y1, z1],
					[x1, y1, z1],
					[x1, y1, z0]
				],
				top
			],
			[
				[
					[x0, y0, z0],
					[x0, y0, z1],
					[x0, y1, z1],
					[x0, y1, z0]
				],
				side
			],
			[
				[
					[x1, y0, z0],
					[x1, y1, z0],
					[x1, y1, z1],
					[x1, y0, z1]
				],
				side
			],
			[
				[
					[x0, y0, z0],
					[x0, y1, z0],
					[x1, y1, z0],
					[x1, y0, z0]
				],
				side
			],
			[
				[
					[x0, y0, z1],
					[x1, y0, z1],
					[x1, y1, z1],
					[x0, y1, z1]
				],
				side
			]
		];
		for (const [corners, colour] of quads) {
			if (!colour) continue;
			const base = out.positions.length / 3;
			for (const c of corners) {
				out.positions.push(...c);
				out.colours.push(colour[0]!, colour[1]!, colour[2]!, 1);
				out.body.push(colour === body);
			}
			out.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
		}
	};
	const axles = [axle(false), axle(true)];
	// The body from the axles' height up: the tyres' lower halves show under it.
	const sill = Math.max(y(0.16), Math.min(...axles.map(([lo, hi]) => min[1]! + (hi - lo) / 2)));
	const belt = y(0.56);
	box([min[0]!, sill, min[2]!], [max[0]!, belt, max[2]!], body, body);
	const inset = (max[0]! - min[0]!) * 0.06;
	box([min[0]! + inset, belt, cab.min[2]!], [max[0]! - inset, max[1]!, cab.max[2]!], roof, glass);
	const wx = (max[0]! - min[0]!) * 0.03;
	for (const [lo, hi, top] of axles)
		box(
			[min[0]! + wx, min[1]!, lo],
			[max[0]! - wx, Math.max(top, sill + h * 0.02), hi],
			null,
			tyre
		);
	return out;
}

/**
 * Replaces each `hull` item's mesh with its `carHull`: one untextured
 * primitive. After cutItems, while the textures are still full size.
 */
async function hullItems(doc: Document, kit: KitConfig): Promise<void> {
	const hulls = new Set(kit.items.filter((i) => i.hull).map((i) => i.id));
	if (hulls.size === 0) return;
	const root = doc.getRoot();
	const sheets = new Map<
		Texture,
		{ data: Buffer; width: number; height: number; channels: number }
	>();
	const sheetOf = async (texture: Texture) => {
		let sheet = sheets.get(texture);
		if (!sheet) {
			const { data, info } = await sharp(texture.getImage()!)
				.raw()
				.toBuffer({ resolveWithObject: true });
			sheets.set(
				texture,
				(sheet = { data, width: info.width, height: info.height, channels: info.channels })
			);
		}
		return sheet;
	};
	const plain =
		root.listMaterials().find((m) => !m.getBaseColorTexture() && !isGlass(kit, m)) ??
		doc.createMaterial(`${kit.id} plain`).setMetallicFactor(0).setRoughnessFactor(1);
	for (const node of root.getDefaultScene()!.listChildren()) {
		const mesh = node.getMesh()!;
		if (!hulls.has(mesh.getName())) continue;
		const prims = mesh.listPrimitives();
		const tris: HullTri[] = [];
		for (const p of prims) {
			const texture = p.getMaterial()?.getBaseColorTexture() ?? null;
			const sheet = texture ? await sheetOf(texture) : null;
			const P = p.getAttribute('POSITION')!.getArray()!;
			const UV = p.getAttribute('TEXCOORD_0')!.getArray()!;
			const C = p.getAttribute('COLOR_0')!.getArray()!;
			const I = p.getIndices()!.getArray()!;
			for (let t = 0; t + 2 < I.length; t += 3) {
				const [a, b, c] = [I[t]!, I[t + 1]!, I[t + 2]!];
				if (C[a * 4 + 3]! < 0.5) continue; // a lamp: too small to matter here
				const p0 = [0, 1, 2].map((k) => P[a * 3 + k]!);
				const u = [0, 1, 2].map((k) => P[b * 3 + k]! - p0[k]!);
				const v = [0, 1, 2].map((k) => P[c * 3 + k]! - p0[k]!);
				const n = [
					u[1]! * v[2]! - u[2]! * v[1]!,
					u[2]! * v[0]! - u[0]! * v[2]!,
					u[0]! * v[1]! - u[1]! * v[0]!
				];
				const len = Math.hypot(n[0]!, n[1]!, n[2]!);
				if (len === 0) continue;
				let colour = [0, 1, 2].map((k) => C[a * 4 + k]!);
				if (sheet) {
					const wrap = (x: number, size: number) => ((Math.floor(x * size) % size) + size) % size;
					const su = (UV[a * 2]! + UV[b * 2]! + UV[c * 2]!) / 3;
					const sv = (UV[a * 2 + 1]! + UV[b * 2 + 1]! + UV[c * 2 + 1]!) / 3;
					const o = (wrap(sv, sheet.height) * sheet.width + wrap(su, sheet.width)) * sheet.channels;
					const texel = pastel(
						[0, 1, 2].map((k) => sheet.data[o + k]! / 255),
						kit.saturation,
						kit.pastel
					);
					colour = colour.map((x, k) => x * texel[k]!);
				}
				tris.push({
					centre: [0, 1, 2].map((k) => (p0[k]! + P[b * 3 + k]! + P[c * 3 + k]!) / 3),
					normal: n.map((x) => x / len),
					area: len / 2,
					colour
				});
			}
		}
		const { min, max } = boundsOf(prims);
		const hull = carHull(tris, min, max);
		const buffer = root.listBuffers()[0]!;
		const count = hull.positions.length / 3;
		const prim = doc
			.createPrimitive()
			.setAttribute(
				'POSITION',
				doc
					.createAccessor()
					.setType('VEC3')
					.setArray(new Float32Array(hull.positions))
					.setBuffer(buffer)
			)
			.setAttribute(
				'COLOR_0',
				doc
					.createAccessor()
					.setType('VEC4')
					.setArray(new Float32Array(hull.colours))
					.setBuffer(buffer)
			)
			.setAttribute(
				'TEXCOORD_0',
				doc
					.createAccessor()
					.setType('VEC2')
					.setArray(new Float32Array(count * 2))
					.setBuffer(buffer)
			)
			.setIndices(
				doc
					.createAccessor()
					.setType('SCALAR')
					.setArray(new Uint32Array(hull.indices))
					.setBuffer(buffer)
			)
			.setMaterial(plain);
		// A slotted kit's hull (#1044): its body takes the body slot, so it is tinted as the car is.
		if (isSlotted(kit)) {
			const slots = new Float32Array(count * 2);
			for (let i = 0; i < count; i++) if (hull.body[i]) slots[i * 2] = slotCode('body');
			prim.setAttribute(
				SLOT_ATTRIBUTE,
				doc.createAccessor().setType('VEC2').setArray(slots).setBuffer(buffer)
			);
		}
		for (const p of prims) {
			mesh.removePrimitive(p);
			p.dispose();
		}
		mesh.addPrimitive(prim);
	}
}

/** How much a whole simplify (#539) weighs a vertex's UV against its place. */
const WHOLE_UV_WEIGHT = 4;

/** A stand-in drops parts under this share of its item's size (a handle, an aerial). */
export const MIN_PART = 0.03;
/** And keeps at least this many triangles of every other part, however small. */
export const PART_FLOOR = 4;

/**
 * Each part's triangle target in a stand-in of at most `max` triangles: none
 * for a part under MIN_PART of the item, else its share of what the floors
 * leave, never under PART_FLOOR (or the part's own count) nor over its own.
 */
export function partTargets(
	parts: readonly { triangles: number; size: number }[],
	max: number
): number[] {
	const kept = parts.map((p) => p.size >= MIN_PART);
	const floors = parts.map((p, i) => (kept[i] ? Math.min(p.triangles, PART_FLOOR) : 0));
	const floorSum = floors.reduce((a, b) => a + b, 0);
	const rest = parts.reduce((n, p, i) => n + (kept[i] ? p.triangles - floors[i]! : 0), 0);
	const ratio = rest > 0 ? Math.max(0, Math.min(1, (max - floorSum) / rest)) : 0;
	return parts.map((p, i) =>
		kept[i] ? floors[i]! + Math.floor((p.triangles - floors[i]!) * ratio) : 0
	);
}

/**
 * A welded triangle list split into its connected parts: triangles that share
 * a vertex. The bake welds on position, UV and colour, so a part is one piece
 * of the pack in one colour: a tyre, a rim, a lamp.
 */
export function partsOf(indices: Uint32Array): Uint32Array[] {
	const parent = new Map<number, number>();
	const find = (x: number): number => {
		let r = x;
		while (parent.has(r) && parent.get(r) !== r) r = parent.get(r)!;
		parent.set(x, r);
		return r;
	};
	for (let i = 0; i < indices.length; i += 3) {
		const a = find(indices[i]!);
		parent.set(a, a);
		parent.set(find(indices[i + 1]!), a);
		parent.set(find(indices[i + 2]!), a);
	}
	const groups = new Map<number, number[]>();
	for (let i = 0; i < indices.length; i += 3) {
		const r = find(indices[i]!);
		let g = groups.get(r);
		if (!g) groups.set(r, (g = []));
		g.push(indices[i]!, indices[i + 1]!, indices[i + 2]!);
	}
	return [...groups.values()].map((g) => Uint32Array.from(g));
}

function partDiagonal(part: Uint32Array, positions: Float32Array): number {
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	for (const i of part)
		for (let k = 0; k < 3; k++) {
			const v = positions[i * 3 + k]!;
			min[k] = Math.min(min[k]!, v);
			max[k] = Math.max(max[k]!, v);
		}
	return Math.hypot(max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!);
}

function boundsDiagonal(prims: readonly Primitive[]): number {
	const { min, max } = boundsOf(prims);
	return Math.hypot(max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!);
}

/**
 * A swatch-sheet kit (KitConfig.atlas): every textured part's vertices take
 * their texel's colour from the full-size sheet, restyled as plain colours
 * are, and the part draws untextured. Before the weld, while each face still
 * has its own swatch's vertices.
 */
async function atlasToVertexColours(doc: Document, kit: KitConfig): Promise<void> {
	const root = doc.getRoot();
	const plain =
		root.listMaterials().find((m) => !m.getBaseColorTexture() && !isGlass(kit, m)) ??
		doc.createMaterial(`${kit.id} plain`).setMetallicFactor(0).setRoughnessFactor(1);
	const sheets = new Map<Texture, { data: Buffer; width: number; height: number }>();
	for (const node of root.getDefaultScene()!.listChildren())
		for (const p of node.getMesh()!.listPrimitives()) {
			const texture = p.getMaterial()?.getBaseColorTexture();
			if (!texture) continue;
			let sheet = sheets.get(texture);
			if (!sheet) {
				const { data, info } = await sharp(texture.getImage()!)
					.removeAlpha()
					.raw()
					.toBuffer({ resolveWithObject: true });
				sheets.set(texture, (sheet = { data, width: info.width, height: info.height }));
			}
			const uv = p.getAttribute('TEXCOORD_0')!;
			const colour = p.getAttribute('COLOR_0')!;
			const t: number[] = [];
			const c: number[] = [];
			for (let i = 0; i < uv.getCount(); i++) {
				uv.getElement(i, t);
				colour.getElement(i, c);
				const wrap = (v: number, n: number) => ((Math.floor(v * n) % n) + n) % n;
				const o = (wrap(t[1]!, sheet.height) * sheet.width + wrap(t[0]!, sheet.width)) * 3;
				const texel = [0, 1, 2].map((k) => sheet.data[o + k]! / 255);
				const [r, g, b] = pastel(texel, kit.saturation, kit.pastel);
				colour.setElement(i, [r! * c[0]!, g! * c[1]!, b! * c[2]!, c[3]!]);
			}
			p.setMaterial(plain);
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

/**
 * The triangles of `indices` to keep: every one but an exact copy of an earlier
 * one, the same corners in the same winding (any rotation). `vertexKey` names a
 * vertex by all its attributes. A pack that lays a face twice (car2's lamps,
 * mirrors and bumper, #330) would otherwise ink the face's diagonal, as an edge
 * four triangles share reads as an end, not a flat face (src/render/city/ink.ts).
 */
export function uniqueTriangles(
	indices: ArrayLike<number>,
	vertexKey: (i: number) => string
): number[] {
	const seen = new Set<string>();
	const kept: number[] = [];
	for (let t = 0; t + 2 < indices.length; t += 3) {
		const k = [0, 1, 2].map((j) => vertexKey(indices[t + j]!));
		// Rotated so the least key leads: one name per winding.
		const r = k.indexOf([...k].sort()[0]!);
		const key = [k[r], k[(r + 1) % 3], k[(r + 2) % 3]].join('|');
		if (seen.has(key)) continue;
		seen.add(key);
		kept.push(indices[t]!, indices[t + 1]!, indices[t + 2]!);
	}
	return kept;
}

/** Drops each primitive's exact duplicate triangles (see `uniqueTriangles`). */
function dropDuplicateTriangles(doc: Document): void {
	for (const mesh of doc.getRoot().listMeshes())
		for (const prim of mesh.listPrimitives()) {
			const indices = prim.getIndices();
			if (!indices || prim.getMode() !== 4) continue;
			const attributes = prim
				.listAttributes()
				.map((a) => [a.getArray()!, a.getElementSize()] as const);
			const vertexKey = (i: number) =>
				attributes
					.map(([array, size]) => Array.from(array.subarray(i * size, i * size + size)).join(','))
					.join(';');
			const kept = uniqueTriangles(indices.getArray()!, vertexKey);
			if (kept.length === indices.getCount()) continue;
			const Ctor = indices.getArray()!.constructor as
				Uint16ArrayConstructor | Uint32ArrayConstructor;
			indices.setArray(new Ctor(kept));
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

/** sha-256 of bytes, first 16 hex characters, as manifest.ts hashFile. */
function hashBytes(bytes: Uint8Array): string {
	return createHash('sha256').update(bytes).digest('hex').slice(0, 16);
}

/**
 * A kit's last step: Draco-compressed and written as GLB bytes, with the
 * triangles those bytes hold (#1374), in all and under each of the scene's top
 * nodes in order. Draco drops degenerate faces as it encodes, so a count taken
 * before the write is what the manifest said and the mesh did not hold.
 */
export async function emitKit(
	io: NodeIO,
	doc: Document
): Promise<{ glb: Uint8Array; triangles: number; items: number[] }> {
	await compressGeometry(doc, 'draco');
	const glb = await io.writeBinary(doc);
	const json = glbJson(glb);
	return { glb, triangles: emittedTriangles(json), items: rootTriangles(json) };
}

export async function bakeKit(
	io: NodeIO,
	kit: KitConfig,
	repoRoot: string,
	outDir: string
): Promise<{ entry: KitEntry; findings: Finding[]; sealed?: SealedEntry }> {
	const sourcePath = join(repoRoot, kit.source);
	const folder = kit.source.endsWith('/');
	const sourceDir = folder ? sourcePath : dirname(sourcePath);
	let doc: Document;
	let sourceHash: string;
	if (folder) {
		const read = await readFolderSource(io, kit, sourcePath);
		doc = read.doc;
		const hash = createHash('sha256');
		for (const f of read.files)
			hash.update(`${f} ${await hashFile(join(sourcePath, f))}
`);
		sourceHash = hash.digest('hex').slice(0, 16);
	} else {
		doc = await io.read(sourcePath);
		sourceHash = await hashFile(sourcePath);
	}
	doc.setLogger(QUIET);
	const sourceTriangles = countDocTriangles(doc);
	const pivots = cutItems(doc, kit);
	if (kit.atlas) await atlasToVertexColours(doc, kit);
	await hullItems(doc, kit);
	// A slotted kit's second UV set is read by no texture, so prune must be told to keep it.
	await doc.transform(
		prune({ keepLeaves: false, ...(isSlotted(kit) ? { keepAttributes: true } : {}) }),
		weld()
	);
	// Before the join: each of the pack's parts (a wheel, a lamp) is simplified
	// on its own scale, so a stand-in keeps its wheels (#330).
	await simplifyItems(doc, kit);
	await doc.transform(joinPrimitives({ keepMeshes: true, keepNamed: true }));
	dropDuplicateTriangles(doc);
	for (const m of doc.getRoot().listMaterials()) m.setAlphaMode('OPAQUE');
	if (kit.repaint)
		for (const m of doc.getRoot().listMaterials()) {
			const texture = m.getBaseColorTexture();
			const image = texture?.getImage();
			if (texture && image) texture.setImage(await kit.repaint(image)).setMimeType('image/png');
		}
	await resizeTextures(doc, kit.maxTextureSize);
	await restyleTextures(doc, kit);
	// A pack's palette atlas kept exact (#330).
	const palettes = await compressTextures(doc, 'webp', {
		// A palette sheet with painted decals (the office pack) is kept whole and filtered.
		lossless: kit.lossless ? true : 'palettes'
	});
	// And sampled cell by cell: filtered, car2's white took its blue-grey
	// neighbour's tint, and a mipmap would average the whole sheet (#330).
	for (const m of doc.getRoot().listMaterials()) {
		const texture = m.getBaseColorTexture();
		if (texture && palettes.has(texture))
			m.getBaseColorTextureInfo()!.setMagFilter(NEAREST).setMinFilter(NEAREST);
	}
	const items: KitItemEntry[] = doc
		.getRoot()
		.listScenes()[0]!
		.listChildren()
		.map((node) => {
			const mesh = node.getMesh()!;
			const { min, max } = boundsOf(mesh.listPrimitives());
			return {
				id: node.getName(),
				// Set from the written bytes below (#1374): Draco drops degenerate faces.
				triangles: 0,
				size: [round(max[0]! - min[0]!), round(max[1]! - min[1]!), round(max[2]! - min[2]!)]
			};
		});
	const primitives = doc
		.getRoot()
		.listMeshes()
		.reduce((n, m) => n + m.listPrimitives().length, 0);
	const measured = kit.sealed ? await measure(doc) : null;
	const emitted = await emitKit(io, doc);
	const { glb, triangles } = emitted;
	if (emitted.items.length !== items.length)
		throw new Error(`${kit.id}: wrote ${emitted.items.length} items, meant ${items.length}`);
	items.forEach((item, i) => (item.triangles = emitted.items[i]!));
	const runtime = measured ? { ...measured, triangles } : null;

	const target = join(outDir, KITS_DIR, kit.id);
	await rm(target, { recursive: true, force: true });
	await mkdir(target, { recursive: true });
	const findings: Finding[] = [];
	let sealed: SealedEntry | undefined;
	if (kit.sealed) {
		// Never written readable (#632): sealed in memory, as the SDF-1 is.
		try {
			const loaded = await loadGlbBytesInBabylon(glb);
			if (loaded.vertices === 0)
				findings.push({
					severity: 'fail',
					check: 'babylon-load',
					detail: `${kit.id} loaded with no geometry`
				});
		} catch (error) {
			findings.push({ severity: 'fail', check: 'babylon-load', detail: messageOf(error) });
		}
		const blob = await seal(glb, kit.id);
		const back = await unseal(blob, kit.id);
		if (back.length !== glb.length || hashBytes(back) !== hashBytes(glb))
			throw new Error(`${kit.id}: the sealed blob does not open to the bytes sealed`);
		const sealedDir = join(outDir, SEALED_DIR, kit.id);
		await rm(sealedDir, { recursive: true, force: true });
		await mkdir(sealedDir, { recursive: true });
		await writeFile(join(sealedDir, SEALED_FILE), blob);
		sealed = {
			id: kit.id,
			title: kit.sealed.title,
			source: kit.source,
			sourceHash,
			file: SEALED_FILE,
			bytes: blob.length,
			hash: hashBytes(blob),
			plainBytes: glb.length,
			plainHash: hashBytes(glb),
			kit: true,
			runtime: runtime!
		};
	} else {
		const written = join(target, KIT_FILE);
		await writeFile(written, glb);
		findings.push(...(await checkLoadsInBabylon(written)));
	}
	// An Asset Store pack has no licence file: the config's credit ships instead.
	if (kit.licence !== undefined) await writeFile(join(target, 'license.txt'), kit.licence);
	else await copyFile(join(sourceDir, 'license.txt'), join(target, 'license.txt'));
	if (kit.licence === undefined) findings.push(...(await checkCredit(target, sourceDir)));
	const outputs = (await readdir(target)).sort();
	let bytes = 0;
	for (const f of outputs) bytes += (await stat(join(target, f))).size;
	return {
		entry: {
			id: kit.id,
			source: kit.source,
			private: kit.private,
			sourceHash,
			outputs,
			bytes,
			sourceTriangles,
			triangles,
			primitives,
			items,
			...(kit.sealed ? { sealed: true as const } : {}),
			...(Object.keys(pivots).length ? { pivots } : {})
		},
		findings,
		...(sealed ? { sealed } : {})
	};
}

export interface KitsResult {
	entries: KitEntry[];
	/** Private kits whose source was not here, kept as committed. */
	kept: string[];
	findings: { id: string; findings: Finding[] }[];
	/** The sealed kits' entries for sealed.json (#632): baked here, or kept from it. */
	sealed: SealedEntry[];
}

/** The committed kits.json, or none. */
export async function readKitsManifest(outDir: string): Promise<KitEntry[]> {
	const path = join(outDir, KITS_DIR, KITS_MANIFEST);
	if (!existsSync(path)) return [];
	return JSON.parse(await readFile(path, 'utf8')) as KitEntry[];
}

/**
 * A stable hash of a kit's config: every field, keys sorted, so a change to its
 * items, scale, materials or limits changes it. A function (a repaint) counts
 * by its name only: its body lives in its own module, under its own tests.
 */
export function kitConfigHash(kit: KitConfig): string {
	const canonical = (v: unknown): unknown => {
		if (typeof v === 'function') return `fn:${(v as { name: string }).name}`;
		if (v instanceof RegExp) return `re:${v.toString()}`;
		if (Array.isArray(v)) return v.map(canonical);
		if (v && typeof v === 'object')
			return Object.fromEntries(
				Object.keys(v)
					.sort()
					.filter((k) => (v as Record<string, unknown>)[k] !== undefined)
					.map((k) => [k, canonical((v as Record<string, unknown>)[k])])
			);
		return v;
	};
	return createHash('sha256')
		.update(JSON.stringify(canonical(kit)))
		.digest('hex')
		.slice(0, 16);
}

/** `entry` with its config hash set, in its fixed place after the source hash. */
export function withConfigHash(entry: KitEntry, configHash: string): KitEntry {
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(entry)) {
		if (k === 'configHash') continue;
		out[k] = v;
		if (k === 'sourceHash') out.configHash = configHash;
	}
	return out as unknown as KitEntry;
}

/**
 * What to do with one kit: bake it from its source, keep its committed output
 * (a private kit without its source), or refuse. Exported for the tests.
 */
export function planKit(
	kit: Pick<KitConfig, 'id' | 'private' | 'source'>,
	sourcePresent: boolean,
	committed: KitEntry | undefined,
	outputsPresent: boolean,
	configHash?: string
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
	// Its config changed since the bake, and without the source nothing can bake it again (#1043).
	if (
		configHash !== undefined &&
		committed.configHash !== undefined &&
		committed.configHash !== configHash
	) {
		throw new Error(
			`${kit.id}: its config in tools/assets/kits.ts changed since it was baked, and its source ` +
				`${kit.source} is not on this machine to bake it again (see assets/private.md)`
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
	const previousSealed = await readSealedManifest(outDir);
	const entries: KitEntry[] = [];
	const kept: string[] = [];
	const findings: KitsResult['findings'] = [];
	const sealed: SealedEntry[] = [];
	for (const kit of kits) {
		const committed = previous.find((e) => e.id === kit.id);
		const sealedEntry = kit.sealed ? previousSealed.find((e) => e.id === kit.id) : undefined;
		const outputsPresent =
			!!committed &&
			committed.outputs.every((f) => existsSync(join(outDir, KITS_DIR, kit.id, f))) &&
			(!kit.sealed ||
				(!!sealedEntry && existsSync(join(outDir, SEALED_DIR, kit.id, sealedEntry.file))));
		const configHash = kitConfigHash(kit);
		const plan = planKit(
			kit,
			existsSync(join(repoRoot, kit.source)),
			committed,
			outputsPresent,
			configHash
		);
		if (plan === 'keep') {
			// A kit committed before config hashes (#1043) takes its config's as it stands.
			entries.push(withConfigHash(committed!, configHash));
			if (sealedEntry) sealed.push(sealedEntry);
			kept.push(kit.id);
			continue;
		}
		const baked = await bakeKit(io, kit, repoRoot, outDir);
		entries.push(withConfigHash(baked.entry, configHash));
		if (baked.sealed) sealed.push(baked.sealed);
		findings.push({ id: kit.id, findings: baked.findings });
	}
	entries.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	await mkdir(join(outDir, KITS_DIR), { recursive: true });
	await writeFile(
		join(outDir, KITS_DIR, KITS_MANIFEST),
		JSON.stringify(entries, null, '\t') + '\n'
	);
	return { entries, kept, findings, sealed };
}
