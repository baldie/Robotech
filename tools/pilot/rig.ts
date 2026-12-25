/**
 * Rigs David's TRELLIS pilot (#649) for the on-foot rig: reads his model,
 * lightens it for the web, binds it to the pilot's skeleton and writes the
 * asset pipeline's source.
 *
 *   npx tsx tools/pilot/rig.ts
 *
 * reads  assets/source/pilot-trellis/pilot_turnaround_08_console.glb (David's,
 *        made with TRELLIS from his own reference images, 93 named parts,
 *        40.7k triangles, 18 textures)
 * writes assets/source/pilot-trellis/pilot.glb (one primitive, one 1024 atlas,
 *        about 12k triangles, a 23-joint skin, no clips)
 *
 * Deterministic: the same input gives the same bytes, so the pipeline's
 * source hash only moves when this script or the model does.
 *
 * 1. Each part is simplified on its own (meshoptimizer, borders locked so
 *    the parts still meet), to `TARGET_TRIANGLES` in all.
 * 2. Every material's texture (or, for a flat one, its colour) goes into one
 *    atlas, each with a few pixels of its own edge around it so mipmaps do not
 *    bleed, and the UVs move with it: one draw instead of twenty-two.
 * 3. The limbs are measured off the parts (`measure`) and the skeleton built
 *    (skeleton.ts): the rig's legs and spine, the model's own arms, bound in
 *    the pose the model was made in.
 * 4. Each vertex is weighted by its part (weights.ts).
 */
import { Document, NodeIO, type Primitive } from '@gltf-transform/core';
import { MeshoptSimplifier, type SimplifierFlags } from 'meshoptimizer';
import sharp, { type OverlayOptions } from 'sharp';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { smoothstep, type Vec3 } from '../../src/core/math';
import { PILOT_REST } from '../../src/core/onfoot/pilotRig';
import {
	bindPose,
	forward,
	inverseBind,
	modelRest,
	PILOT_JOINTS,
	restPosition,
	type Landmarks,
	type PilotJoint
} from './skeleton';
import { between2, chainWeights, mix, topFour, toward, type Chain, type Weights } from './weights';

export const SOURCE = 'assets/source/pilot-trellis/pilot_turnaround_08_console.glb';
export const OUTPUT = 'assets/source/pilot-trellis/pilot.glb';
/**
 * About twice the old pilot's 6.3k: still a small share of a phone's frame.
 * The parts' locked borders and the hose's many rings keep it a little over.
 */
export const TARGET_TRIANGLES = 12_000;
/** The simplifier's error ceiling, a fraction of each part's size. */
const SIMPLIFY_ERROR = 0.05;
export const ATLAS_SIZE = 1024;
/** Pixels of each texture's own edge copied round it in the atlas. */
const GUTTER = 4;

/** One named part of the model, its vertices in the model's frame. */
export interface Part {
	readonly name: string;
	readonly material: string;
	positions: Float32Array;
	normals: Float32Array;
	uvs: Float32Array;
	indices: Uint32Array;
}

/** A part's name without the exporter's trailing numbers: 'Hose 25 19' is 'Hose'. */
export function partName(mesh: string): string {
	return mesh.replace(/( \d+)+$/, '');
}

type Side = 'L' | 'R';

function readParts(doc: Document): { parts: Part[]; materials: Map<string, Primitive> } {
	const parts: Part[] = [];
	const materials = new Map<string, Primitive>();
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh) continue;
		const m = node.getWorldMatrix();
		if (m.some((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) > 1e-6))
			throw new Error(`rig: ${node.getName()} is moved; the parts are expected in place`);
		for (const prim of mesh.listPrimitives()) {
			const material = prim.getMaterial()?.getName() ?? '';
			if (!materials.has(material)) materials.set(material, prim);
			const take = (s: string) => {
				const a = prim.getAttribute(s);
				if (!a) throw new Error(`rig: ${mesh.getName()} has no ${s}`);
				return new Float32Array(a.getArray()!);
			};
			const idx = prim.getIndices();
			parts.push({
				name: partName(mesh.getName()),
				material,
				positions: take('POSITION'),
				normals: take('NORMAL'),
				uvs: take('TEXCOORD_0'),
				indices: idx
					? new Uint32Array(idx.getArray()!)
					: Uint32Array.from({ length: prim.getAttribute('POSITION')!.getCount() }, (_, i) => i)
			});
		}
	}
	return { parts, materials };
}

function points(parts: readonly Part[], name: string): Vec3[] {
	const out: Vec3[] = [];
	for (const p of parts.filter((q) => q.name === name))
		for (let i = 0; i < p.positions.length; i += 3)
			out.push({ x: p.positions[i]!, y: p.positions[i + 1]!, z: p.positions[i + 2]! });
	if (!out.length) throw new Error(`rig: the model has no part '${name}'`);
	return out;
}

/** The middle of a part's top or bottom ring: the points within `band` m of its highest or lowest. */
function ring(parts: readonly Part[], name: string, end: 'top' | 'bottom', band = 0.03): Vec3 {
	const ps = points(parts, name);
	const ys = ps.map((p) => p.y);
	const edge = end === 'top' ? Math.max(...ys) : Math.min(...ys);
	const sel = ps.filter((p) => (end === 'top' ? p.y > edge - band : p.y < edge + band));
	const c = { x: 0, y: 0, z: 0 };
	for (const p of sel) {
		c.x += p.x / sel.length;
		c.y += p.y / sel.length;
		c.z += p.z / sel.length;
	}
	return c;
}

const mean = (a: Vec3, b: Vec3): Vec3 => ({
	x: (a.x + b.x) / 2,
	y: (a.y + b.y) / 2,
	z: (a.z + b.z) / 2
});

/**
 * The limbs' joints, from where the parts meet: a knee where the trouser leg
 * meets the greave, an elbow where the sleeve meets the gauntlet, a wrist
 * where the gauntlet meets the glove. A shoulder is the sleeve's top ring,
 * moved in a little to where the arm turns; an ankle is under the boot's top
 * ring, at the rig's ankle height.
 */
export function measure(parts: readonly Part[]): Landmarks {
	const ankleHeight = restPosition('foot_L', PILOT_REST);
	const by = (f: (s: Side) => Vec3) => ({ L: f('L'), R: f('R') });
	return {
		shoulder: by((s) => {
			const top = ring(parts, `${s} sleeve`, 'top');
			return { x: top.x - (s === 'L' ? 0.03 : -0.03), y: top.y, z: top.z };
		}),
		elbow: by((s) =>
			mean(ring(parts, `${s} sleeve`, 'bottom'), ring(parts, `${s} gauntlet`, 'top'))
		),
		wrist: by((s) =>
			mean(ring(parts, `${s} gauntlet`, 'bottom'), ring(parts, `Closed glove ${s}`, 'top'))
		),
		knee: by((s) =>
			mean(ring(parts, `${s} trouser leg`, 'bottom'), ring(parts, `${s} greave`, 'top'))
		),
		ankle: by((s) => {
			const top = ring(parts, `${s} flight boot`, 'top');
			return { x: top.x, y: ankleHeight.y, z: top.z };
		})
	};
}

/** Simplifies a part toward `ratio` of its triangles, its borders kept, its unused vertices dropped. */
export function simplify(part: Part, ratio: number): Part {
	const target = Math.max(3, Math.floor((part.indices.length / 3) * ratio) * 3);
	// The hose is seventy-odd short rings of a corrugated tube: their ends meet nothing, so they may give.
	const flags: SimplifierFlags[] = part.name === 'Hose' ? [] : ['LockBorder'];
	const [indices] = MeshoptSimplifier.simplify(
		part.indices,
		part.positions,
		3,
		target,
		SIMPLIFY_ERROR,
		flags
	);
	const remap = new Map<number, number>();
	const out = new Uint32Array(indices.length);
	indices.forEach((v, k) => {
		let n = remap.get(v);
		if (n === undefined) remap.set(v, (n = remap.size));
		out[k] = n;
	});
	const pick = (a: Float32Array, n: number) => {
		const b = new Float32Array(remap.size * n);
		for (const [from, to] of remap) for (let c = 0; c < n; c++) b[to * n + c] = a[from * n + c]!;
		return b;
	};
	return {
		...part,
		positions: pick(part.positions, 3),
		normals: pick(part.normals, 3),
		uvs: pick(part.uvs, 2),
		indices: out
	};
}

/** Where each material's texture went in the atlas, as a fraction of it. */
export interface Placement {
	readonly u: number;
	readonly v: number;
	readonly w: number;
	readonly h: number;
}

export interface Swatch {
	readonly material: string;
	readonly width: number;
	readonly height: number;
	readonly rgba: Buffer;
}

const toSrgb = (c: number) =>
	Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));

/** Each material as pixels: its texture times its factor, or a small swatch of its colour. */
async function swatches(materials: Map<string, Primitive>): Promise<Swatch[]> {
	const out: Swatch[] = [];
	for (const [name, prim] of [...materials].sort(([a], [b]) => a.localeCompare(b))) {
		const m = prim.getMaterial()!;
		const factor = m.getBaseColorFactor();
		const tex = m.getBaseColorTexture();
		if (tex) {
			if (factor.slice(0, 3).some((f) => Math.abs(f - 1) > 1e-6))
				throw new Error(`rig: ${name} tints its texture; not handled`);
			const { data, info } = await sharp(Buffer.from(tex.getImage()!))
				.ensureAlpha()
				.raw()
				.toBuffer({ resolveWithObject: true });
			out.push({ material: name, width: info.width, height: info.height, rgba: data });
		} else {
			const px = [toSrgb(factor[0]!), toSrgb(factor[1]!), toSrgb(factor[2]!), 255];
			out.push({
				material: name,
				width: 8,
				height: 8,
				rgba: Buffer.from(Array(64).fill(px).flat())
			});
		}
	}
	return out;
}

/**
 * Shelf-packs the swatches, each scaled by `k`, with a gutter, into a square
 * of `size`. Null when they do not fit.
 */
function pack(list: readonly Swatch[], k: number, size: number) {
	const sized = list.map((s) => ({
		s,
		w: Math.max(2, Math.round(s.width * k)),
		h: Math.max(2, Math.round(s.height * k))
	}));
	const order = [...sized].sort(
		(a, b) => b.h - a.h || b.w - a.w || a.s.material.localeCompare(b.s.material)
	);
	const at = new Map<string, { x: number; y: number; w: number; h: number }>();
	let x = 0;
	let y = 0;
	let shelf = 0;
	for (const r of order) {
		const W = r.w + 2 * GUTTER;
		const H = r.h + 2 * GUTTER;
		if (W > size) return null;
		if (x + W > size) {
			y += shelf;
			x = 0;
			shelf = 0;
		}
		if (y + H > size) return null;
		at.set(r.s.material, { x: x + GUTTER, y: y + GUTTER, w: r.w, h: r.h });
		x += W;
		shelf = Math.max(shelf, H);
	}
	return at;
}

/** The atlas (PNG) and each swatch's place in it, by its material. */
export async function atlas(
	list: readonly Swatch[]
): Promise<{ png: Uint8Array; places: Map<string, Placement> }> {
	let k = 1;
	let at = pack(list, k, ATLAS_SIZE);
	while (!at) {
		k *= 0.97;
		at = pack(list, k, ATLAS_SIZE);
	}
	const layers: OverlayOptions[] = [];
	const places = new Map<string, Placement>();
	for (const s of list) {
		const r = at.get(s.material)!;
		const tile = await sharp(s.rgba, { raw: { width: s.width, height: s.height, channels: 4 } })
			.resize(r.w, r.h, { fit: 'fill', kernel: 'lanczos3' })
			.extend({
				top: GUTTER,
				bottom: GUTTER,
				left: GUTTER,
				right: GUTTER,
				extendWith: 'copy'
			})
			.png()
			.toBuffer();
		layers.push({ input: tile, left: r.x - GUTTER, top: r.y - GUTTER });
		places.set(s.material, {
			u: r.x / ATLAS_SIZE,
			v: r.y / ATLAS_SIZE,
			w: r.w / ATLAS_SIZE,
			h: r.h / ATLAS_SIZE
		});
	}
	const png = await sharp({
		create: { width: ATLAS_SIZE, height: ATLAS_SIZE, channels: 4, background: '#808080ff' }
	})
		.composite(layers)
		.removeAlpha()
		.png({ compressionLevel: 9 })
		.toBuffer();
	return { png: new Uint8Array(png), places };
}

/** Every joint of the model's chains, from the skeleton in the pose the mesh was made in. */
export function chains(bind: Record<PilotJoint, { at: Vec3 }>) {
	const up = { x: 0, y: 1, z: 0 };
	const trunk: Chain = {
		root: 'hips',
		joints: [
			{ bone: 'spine', at: bind.spine.at, normal: up, blend: 0.05 },
			{ bone: 'chest', at: bind.chest.at, normal: up, blend: 0.06 },
			{ bone: 'neck', at: bind.neck.at, normal: up, blend: 0.03 }
		]
	};
	const leg = (s: Side): Chain => {
		const hip = bind[`upper_leg_${s}`].at;
		const knee = bind[`lower_leg_${s}`].at;
		const ankle = bind[`foot_${s}`].at;
		const thigh = toward(hip, knee);
		const shin = toward(knee, ankle);
		return {
			root: 'hips',
			joints: [
				{ bone: `upper_leg_${s}`, at: hip, normal: thigh, blend: 0.05 },
				{ bone: `lower_leg_${s}`, at: knee, normal: between2(thigh, shin), blend: 0.04 },
				{ bone: `foot_${s}`, at: ankle, normal: shin, blend: 0.025 }
			]
		};
	};
	const arm = (s: Side): Chain => {
		const shoulder = bind[`upper_arm_${s}`].at;
		const elbow = bind[`lower_arm_${s}`].at;
		const wrist = bind[`hand_${s}`].at;
		const upper = toward(shoulder, elbow);
		const lower = toward(elbow, wrist);
		return {
			root: 'chest',
			joints: [
				{ bone: `upper_arm_${s}`, at: shoulder, normal: upper, blend: 0.04 },
				{ bone: `lower_arm_${s}`, at: elbow, normal: between2(upper, lower), blend: 0.04 },
				{ bone: `hand_${s}`, at: wrist, normal: lower, blend: 0.02 }
			]
		};
	};
	return { trunk, leg: { L: leg('L'), R: leg('R') }, arm: { L: arm('L'), R: arm('R') } };
}

const only = (j: PilotJoint): Weights => new Map([[j, 1]]);

/**
 * A point's weights by the part it is on. The suit, the belt and the hose
 * follow the spine, and below the waist each side follows its thigh (eased in
 * from the middle, so the crotch never tears between two thighs going
 * opposite ways).
 */
export function partWeights(name: string, p: Vec3, c: ReturnType<typeof chains>): Weights {
	const side: Side = p.x >= 0 ? 'L' : 'R';
	const sided = /^(L|R) |( L| R)$/.exec(name);
	const own = (sided ? (sided[1] ?? sided[2]!.trim()) : side) as Side;
	switch (name) {
		case 'Helmet':
			return only('head');
		case 'Chest console':
		case 'Life support pack':
			return only('chest');
		case 'Pressure suit':
		case 'Equipment belt':
		case 'Buckle':
		case 'Hose': {
			const trunk = chainWeights(c.trunk, p);
			const leg = mix(
				only('hips'),
				chainWeights(c.leg[side], p),
				smoothstep(0, 0.05, Math.abs(p.x))
			);
			return mix(leg, trunk, smoothstep(0.94, 1.0, p.y));
		}
		case 'L pauldron':
		case 'R pauldron':
			// Rigid to the chest, as the old pilot's pads were, with a little of the arm.
			return new Map<PilotJoint, number>([
				['chest', 0.7],
				[`upper_arm_${own}`, 0.3]
			]);
		case 'L sleeve':
		case 'R sleeve':
		case 'L gauntlet':
		case 'R gauntlet':
		case 'Closed glove L':
		case 'Closed glove R':
			return chainWeights(c.arm[own], p);
		case 'L trouser leg':
		case 'R trouser leg':
		case 'L greave':
		case 'R greave':
		case 'L flight boot':
		case 'R flight boot':
			return chainWeights(c.leg[own], p);
		case 'Rubber outsole':
			return chainWeights(c.leg[side], p);
		default:
			throw new Error(`rig: no weights for the part '${name}'`);
	}
}

/** The rigged model, as a document. */
export async function rig(source: Uint8Array): Promise<Document> {
	await MeshoptSimplifier.ready;
	const io = new NodeIO();
	const src = await io.readBinary(source);
	const { parts: raw, materials } = readParts(src);

	const marks = measure(raw);
	const rest = modelRest(marks);
	const bindLocal = bindPose(rest, marks);
	const bind = forward(rest, bindLocal);
	const c = chains(bind);

	// The hoses are many little parts: one, for the simplifier.
	const total = raw.reduce((s, p) => s + p.indices.length / 3, 0);
	const ratio = TARGET_TRIANGLES / total;
	const parts = raw.map((p) => simplify(p, ratio));

	const { png, places } = await atlas(await swatches(materials));

	const count = parts.reduce((s, p) => s + p.positions.length / 3, 0);
	const positions = new Float32Array(count * 3);
	const normals = new Float32Array(count * 3);
	const uvs = new Float32Array(count * 2);
	const joints = new Uint8Array(count * 4);
	const weights = new Float32Array(count * 4);
	const indices: number[] = [];
	let base = 0;
	for (const part of parts) {
		const n = part.positions.length / 3;
		const place = places.get(part.material)!;
		const flat = !materials.get(part.material)!.getMaterial()!.getBaseColorTexture();
		positions.set(part.positions, base * 3);
		normals.set(part.normals, base * 3);
		for (let i = 0; i < n; i++) {
			// A flat colour's swatch is sampled at its middle.
			const u = flat ? 0.5 : part.uvs[i * 2]!;
			const v = flat ? 0.5 : part.uvs[i * 2 + 1]!;
			uvs[(base + i) * 2] = place.u + Math.min(1, Math.max(0, u)) * place.w;
			uvs[(base + i) * 2 + 1] = place.v + Math.min(1, Math.max(0, v)) * place.h;
			const p = {
				x: part.positions[i * 3]!,
				y: part.positions[i * 3 + 1]!,
				z: part.positions[i * 3 + 2]!
			};
			const four = topFour(partWeights(part.name, p, c), PILOT_JOINTS);
			joints.set(four.joints, (base + i) * 4);
			weights.set(four.weights, (base + i) * 4);
		}
		for (const k of part.indices) indices.push(base + k);
		base += n;
	}

	return skinnedDocument({
		name: 'pilot',
		generator: 'tools/pilot/rig.ts (#649)',
		positions,
		normals,
		uvs,
		joints,
		weights,
		indices,
		png,
		rest,
		bind
	});
}

/** One skinned pilot: what `skinnedDocument` writes. */
export interface SkinnedPilot {
	readonly name: string;
	readonly generator: string;
	readonly positions: Float32Array<ArrayBuffer>;
	readonly normals: Float32Array<ArrayBuffer>;
	readonly uvs: Float32Array<ArrayBuffer>;
	/** Four a vertex, into PILOT_JOINTS. */
	readonly joints: Uint8Array<ArrayBuffer>;
	readonly weights: Float32Array<ArrayBuffer>;
	readonly indices: readonly number[];
	/** The atlas. */
	readonly png: Uint8Array<ArrayBufferLike>;
	readonly rest: ReturnType<typeof modelRest>;
	/** Every joint where the mesh has it. */
	readonly bind: ReturnType<typeof forward>;
}

/** A pilot on the on-foot rig's joints as a glTF document: one primitive, one atlas, one skin, no clips. */
export function skinnedDocument(pilot: SkinnedPilot): Document {
	const { name, positions, normals, uvs, joints, weights, indices, png, rest, bind } = pilot;
	const count = positions.length / 3;
	const doc = new Document();
	const buffer = doc.createBuffer();
	const accessor = (
		name: string,
		type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4' | 'MAT4',
		array:
			| Float32Array<ArrayBuffer>
			| Uint8Array<ArrayBuffer>
			| Uint16Array<ArrayBuffer>
			| Uint32Array<ArrayBuffer>
	) => doc.createAccessor(name).setType(type).setArray(array).setBuffer(buffer);
	const texture = doc.createTexture(`${name} atlas`).setImage(png).setMimeType('image/png');
	const material = doc
		.createMaterial(name)
		.setBaseColorTexture(texture)
		.setMetallicFactor(0)
		.setRoughnessFactor(1)
		.setDoubleSided(true);
	const prim = doc
		.createPrimitive()
		.setMaterial(material)
		.setIndices(
			accessor(
				'indices',
				'SCALAR',
				count < 65536 ? Uint16Array.from(indices) : Uint32Array.from(indices)
			)
		)
		.setAttribute('POSITION', accessor('position', 'VEC3', positions))
		.setAttribute('NORMAL', accessor('normal', 'VEC3', normals))
		.setAttribute('TEXCOORD_0', accessor('uv', 'VEC2', uvs))
		.setAttribute('JOINTS_0', accessor('joints', 'VEC4', joints))
		.setAttribute('WEIGHTS_0', accessor('weights', 'VEC4', weights));
	const mesh = doc.createMesh(name).addPrimitive(prim);

	const nodes = new Map<PilotJoint, ReturnType<Document['createNode']>>();
	for (const j of PILOT_JOINTS) {
		const { parent, at } = rest[j];
		const node = doc.createNode(j).setTranslation([at.x, at.y, at.z]);
		nodes.set(j, node);
		if (parent) nodes.get(parent)!.addChild(node);
	}
	const ibm = new Float32Array(PILOT_JOINTS.length * 16);
	PILOT_JOINTS.forEach((j, k) => ibm.set(inverseBind(bind[j].at, bind[j].turn), k * 16));
	const skin = doc
		.createSkin(name)
		.setSkeleton(nodes.get('hips')!)
		.setInverseBindMatrices(accessor('inverseBind', 'MAT4', ibm));
	for (const j of PILOT_JOINTS) skin.addJoint(nodes.get(j)!);
	const body = doc.createNode(name).setMesh(mesh).setSkin(skin);
	doc.createScene(name).addChild(nodes.get('hips')!).addChild(body);
	doc.getRoot().setDefaultScene(doc.getRoot().listScenes()[0]!);
	doc.getRoot().getAsset().generator = pilot.generator;
	return doc;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const root = resolve(import.meta.dirname, '../..');
	const doc = await rig(new Uint8Array(await readFile(resolve(root, SOURCE))));
	const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
	await new NodeIO().write(resolve(root, OUTPUT), doc);
	console.log(
		`rig: ${OUTPUT}: ${prim.getIndices()!.getCount() / 3} triangles, ` +
			`${prim.getAttribute('POSITION')!.getCount()} vertices, ${PILOT_JOINTS.length} joints`
	);
}
