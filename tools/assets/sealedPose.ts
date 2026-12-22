// A sealed model's fixed pose (#281): the CGTrader SDF-1 ships as one static
// model in attack mode, its arms held out with level carrier decks, at canon
// scale and placed so its left carrier's deck lies exactly where today's
// SDF-1 has the Prometheus's (src/core/intro/launch.ts PROMETHEUS_DECK). The
// spawn, the catapult, the deck camera and the doors then work unchanged.
//
// Five steps, all at bake time, so the runtime model is as static as today's:
//
//  1. **Sample the clip.** Every animated node takes its value at `at`; some
//     are held at another moment (`hold`): the main gun's booms, which the
//     clip lowers to fire after the transformation, stay raised.
//  2. **Articulate.** Each `aim` swings one joint's subtree about the joint so
//     a part's own forward and up axes point where they are asked to: the
//     carriers held straight out ahead, decks up.
//  3. **Flatten.** Every mesh takes its world matrix into its vertices and
//     hangs off the scene with none, so the parts can be joined by material.
//  4. **Scale and turn.** Uniformly, so the rest pose's longest dimension is
//     `length` metres (Canon.md: the 1,210 m is the cruiser's length, and the
//     rest pose is the cruiser), then about +Y.
//  5. **Place the deck.** The level plane of `deck.node` with the most area is
//     found and the whole model moved so its height, its bow (the foremost
//     point of that node) and its middle land on `deck.to`.
import {
	MathUtils,
	type Document,
	type mat4,
	type Node,
	type Primitive,
	type vec3,
	type vec4
} from '@gltf-transform/core';
import { getBounds, transformMesh, unweld, weld } from '@gltf-transform/functions';

export type V3 = readonly [number, number, number];

export interface SealedPose {
	/** The clip sampled, by name. */
	readonly clip: string;
	/** Seconds into it. */
	readonly at: number;
	/** Nodes (by name) whose channels are sampled at another time. */
	readonly hold?: readonly { readonly node: RegExp; readonly at: number }[];
	/** Parts swung about a joint so their own axes point along model axes. */
	readonly aim?: readonly Aim[];
	/** Metres the rest pose's longest dimension becomes. */
	readonly length: number;
	/** Degrees about +Y after scaling, right-handed (glTF space). */
	readonly turn: number;
	readonly deck: DeckAnchor;
	/** Collision boxes (#282): one per part at least `minSize` metres on its longest side. */
	readonly proxies: { readonly minSize: number; readonly root: V3 };
}

/**
 * A collision box, as src/core/collision/sdf1.ts `span` takes it: x0, x1, y0,
 * y1, z0, z1 in canon metres, in Babylon's frame (the glTF loader shows glTF x
 * as -x), the ship's root at `proxies.root`. To 0.1 m, rounded outward.
 */
export type Span = [number, number, number, number, number, number];

export interface Aim {
	/** The node the swing is about: everything under it moves. */
	readonly joint: string;
	/** The node whose axes are aimed. */
	readonly part: string;
	/** The part's own axes, in its local frame. */
	readonly forward: V3;
	readonly up: V3;
	/** Where they should point, in the model's frame (before scale and turn). */
	readonly toForward: V3;
	readonly toUp: V3;
}

export interface DeckAnchor {
	/** The mesh node whose top level plane is the deck. */
	readonly node: string;
	/** Where it goes, in the placed model's frame (glTF, metres). */
	readonly to: {
		/** Height of the deck plane. */
		readonly top: number;
		/** The bow: the node's foremost point along `forward`, as a coordinate on that axis. */
		readonly bow: number;
		/** The middle of the deck plane across its width, on the third axis. */
		readonly middle: number;
	};
	/** The deck's forward direction in the placed frame: an axis, ±x or ±z. */
	readonly forward: 'x' | '-x' | 'z' | '-z';
}

/** What the placed deck measures, in the model's frame (glTF, metres). */
export interface DeckMeasure {
	/** Degrees between the deck plane's normal and +Y. */
	readonly tilt: number;
	readonly top: number;
	readonly bow: number;
	readonly middle: number;
	/** Length of the level deck plane along `forward`, and its width. */
	readonly length: number;
	readonly width: number;
}

// --- small 4x4 helpers, column-major as glTF --------------------------------

function product(a: readonly number[], b: readonly number[]): mat4 {
	const out = new Array<number>(16);
	for (let col = 0; col < 4; col++) {
		for (let row = 0; row < 4; row++) {
			let sum = 0;
			for (let k = 0; k < 4; k++) sum += a[k * 4 + row]! * b[col * 4 + k]!;
			out[col * 4 + row] = sum;
		}
	}
	return out as mat4;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
function unit(a: V3): V3 {
	const l = Math.hypot(a[0], a[1], a[2]);
	return [a[0] / l, a[1] / l, a[2] / l];
}
/** A direction (w = 0) through a matrix. */
function direction(m: readonly number[], v: V3): V3 {
	return [
		m[0]! * v[0] + m[4]! * v[1] + m[8]! * v[2],
		m[1]! * v[0] + m[5]! * v[1] + m[9]! * v[2],
		m[2]! * v[0] + m[6]! * v[1] + m[10]! * v[2]
	];
}
function point(m: readonly number[], v: V3): V3 {
	const d = direction(m, v);
	return [d[0] + m[12]!, d[1] + m[13]!, d[2] + m[14]!];
}
/** An orthonormal frame from a forward and a rough up: columns forward, up, side. */
function frame(forward: V3, up: V3): [V3, V3, V3] {
	const f = unit(forward);
	const side = unit(cross(f, up));
	return [f, cross(side, f), side];
}
/** The rotation taking frame `from` onto frame `to`, as a 4x4 about the origin. */
function rotationBetween(from: [V3, V3, V3], to: [V3, V3, V3]): mat4 {
	// R = To * From^T, both orthonormal with the frames as columns.
	const m = new Array<number>(16).fill(0);
	for (let row = 0; row < 3; row++) {
		for (let col = 0; col < 3; col++) {
			let sum = 0;
			for (let k = 0; k < 3; k++) sum += to[k]![row]! * from[k]![col]!;
			m[col * 4 + row] = sum;
		}
	}
	m[15] = 1;
	return m as mat4;
}
function translation(t: V3): mat4 {
	return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1];
}

// --- the steps ---------------------------------------------------------------

/** Value of one channel's sampler at `seconds` (LINEAR or STEP; rotations normalised). */
function sample(
	input: { getCount(): number; getScalar(i: number): number },
	output: { getElement(i: number, out: number[]): number[] },
	interpolation: string,
	seconds: number,
	isRotation: boolean
): number[] {
	const n = input.getCount();
	if (seconds <= input.getScalar(0)) return output.getElement(0, []);
	if (seconds >= input.getScalar(n - 1)) return output.getElement(n - 1, []);
	let i = 0;
	while (i < n - 2 && input.getScalar(i + 1) <= seconds) i++;
	const a = output.getElement(i, []);
	if (interpolation === 'STEP') return a;
	if (interpolation !== 'LINEAR') throw new Error(`sealedPose: ${interpolation} is not sampled`);
	const b = output.getElement(i + 1, []);
	const t0 = input.getScalar(i),
		t1 = input.getScalar(i + 1);
	const t = (seconds - t0) / (t1 - t0);
	// Rotations by the shorter way round, then normalised (nlerp).
	const sign = isRotation && a.reduce((s, v, k) => s + v * b[k]!, 0) < 0 ? -1 : 1;
	const v = a.map((x, k) => x + (sign * b[k]! - x) * t);
	if (!isRotation) return v;
	const l = Math.hypot(...v);
	return v.map((x) => x / l);
}

/** Step 1: every animated node to its value at `at` (or its `hold`). The clips stay, unused. */
export function sampleClip(doc: Document, pose: Pick<SealedPose, 'clip' | 'at' | 'hold'>): void {
	const clip = doc
		.getRoot()
		.listAnimations()
		.find((a) => a.getName() === pose.clip);
	if (!clip) throw new Error(`sealedPose: no clip named '${pose.clip}'`);
	for (const channel of clip.listChannels()) {
		const node = channel.getTargetNode();
		const sampler = channel.getSampler();
		if (!node || !sampler) continue;
		const held = pose.hold?.find((h) => h.node.test(node.getName()));
		const path = channel.getTargetPath();
		const value = sample(
			sampler.getInput()!,
			sampler.getOutput()!,
			// glTF's default when none is written.
			sampler.getInterpolation() ?? 'LINEAR',
			held ? held.at : pose.at,
			path === 'rotation'
		);
		if (path === 'translation') node.setTranslation(value as vec3);
		else if (path === 'rotation') node.setRotation(value as vec4);
		else if (path === 'scale') node.setScale(value as vec3);
	}
}

function named(doc: Document, name: string): Node {
	const node = doc
		.getRoot()
		.listNodes()
		.find((n) => n.getName() === name);
	if (!node) throw new Error(`sealedPose: no node named '${name}'`);
	return node;
}

function isUnder(node: Node, joint: Node): boolean {
	for (let up: Node | null = node; up; up = up.getParentNode()) if (up === joint) return true;
	return false;
}

/**
 * Steps 2 and 3: each mesh node's posed world matrix, with every `aim` swung
 * in, baked into its own copy of the mesh; the node tree and the clips go,
 * leaving one node per mesh under the scene.
 */
export function articulateAndFlatten(doc: Document, aims: readonly Aim[] = []): void {
	const root = doc.getRoot();
	const scene = root.getDefaultScene() ?? root.listScenes()[0]!;
	const parts: { node: Node; world: mat4 }[] = [];
	scene.traverse((node) => {
		if (node.getMesh()) parts.push({ node, world: node.getWorldMatrix() });
	});
	for (const aim of aims) {
		const joint = named(doc, aim.joint);
		const part = named(doc, aim.part);
		const pw = part.getWorldMatrix();
		const from = frame(direction(pw, aim.forward), direction(pw, aim.up));
		const to = frame(aim.toForward, aim.toUp);
		const pivot = point(joint.getWorldMatrix(), [0, 0, 0]);
		const swing = product(
			translation(pivot),
			product(rotationBetween(from, to), translation([-pivot[0], -pivot[1], -pivot[2]]))
		);
		for (const p of parts) if (isUnder(p.node, joint)) p.world = product(swing, p.world);
	}
	const flat = parts.map(({ node, world }) => {
		const mesh = node.getMesh()!.clone();
		transformMesh(mesh, world);
		return doc.createNode(node.getName()).setMesh(mesh);
	});
	for (const animation of root.listAnimations()) {
		for (const channel of animation.listChannels()) channel.dispose();
		for (const sampler of animation.listSamplers()) sampler.dispose();
		animation.dispose();
	}
	const meshes = new Set(parts.map((p) => p.node.getMesh()!));
	for (const node of root.listNodes()) if (!flat.includes(node)) node.dispose();
	for (const node of flat) scene.addChild(node);
	// The posed copies replace them: the originals would otherwise ride along to the join.
	for (const mesh of meshes) {
		const prims = mesh.listPrimitives();
		mesh.dispose();
		for (const prim of prims)
			if (prim.listParents().every((p) => p.propertyType !== 'Mesh')) prim.dispose();
	}
}

/** Every mesh node's vertices through `m` (flattened models only). */
function transformAll(doc: Document, m: mat4): void {
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (mesh) transformMesh(mesh, m);
	}
}

/** Degrees. */
const DEG = Math.PI / 180;

/** Step 4: scaled so the rest pose's longest dimension is `length`, then turned about +Y. */
export function scaleAndTurn(doc: Document, restLongest: number, length: number, turn: number) {
	const s = length / restLongest;
	const q: vec4 = [0, Math.sin((turn * DEG) / 2), 0, Math.cos((turn * DEG) / 2)];
	transformAll(doc, MathUtils.compose([0, 0, 0], q, [s, s, s], new Array(16) as mat4));
	return s;
}

/** The rest pose's longest dimension, in the file's units. */
export function restLongest(doc: Document): number {
	const root = doc.getRoot();
	const { min, max } = getBounds(root.getDefaultScene() ?? root.listScenes()[0]!);
	return Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
}

function axisOf(forward: DeckAnchor['forward']): { along: 0 | 2; across: 0 | 2; sign: 1 | -1 } {
	const along = forward.endsWith('x') ? 0 : 2;
	return { along, across: along === 0 ? 2 : 0, sign: forward.startsWith('-') ? -1 : 1 };
}

/** Triangles of a primitive, as world points (flattened models: local is world). */
function* triangles(prim: Primitive): Generator<[V3, V3, V3]> {
	const pos = prim.getAttribute('POSITION')!;
	const idx = prim.getIndices();
	const count = idx ? idx.getCount() : pos.getCount();
	const at = (i: number) => pos.getElement(idx ? idx.getScalar(i) : i, []) as unknown as V3;
	for (let i = 0; i + 2 < count; i += 3) yield [at(i), at(i + 1), at(i + 2)];
}

/**
 * The deck: of the node's triangles facing within 10 degrees of +Y, the plane
 * (by height, to 0.5 m) with the most area. Its tilt is the area-weighted
 * normal's angle from +Y.
 */
export function measureDeck(
	prims: readonly Primitive[],
	forward: DeckAnchor['forward']
): DeckMeasure {
	const { along, across, sign } = axisOf(forward);
	const planes = new Map<number, { area: number; n: [number, number, number]; tris: V3[] }>();
	let bow = -Infinity;
	for (const prim of prims) {
		for (const [a, b, c] of triangles(prim)) {
			for (const p of [a, b, c]) bow = Math.max(bow, sign * p[along]);
			const n = cross(sub(b, a), sub(c, a));
			const twice = Math.hypot(n[0], n[1], n[2]);
			if (twice < 1e-9 || n[1] / twice < Math.cos(10 * DEG)) continue;
			const key = Math.round((a[1] + b[1] + c[1]) / 3 / 0.5);
			const plane = planes.get(key) ?? { area: 0, n: [0, 0, 0], tris: [] };
			plane.area += twice / 2;
			for (let k = 0; k < 3; k++) plane.n[k]! += n[k]! / 2;
			plane.tris.push(a, b, c);
			planes.set(key, plane);
		}
	}
	const deck = [...planes.values()].sort((x, y) => y.area - x.area)[0];
	if (!deck) throw new Error('sealedPose: the deck node has no upward faces');
	const n = unit(deck.n);
	let lo = Infinity,
		hi = -Infinity,
		left = Infinity,
		right = -Infinity,
		height = 0;
	for (const p of deck.tris) {
		lo = Math.min(lo, p[along]);
		hi = Math.max(hi, p[along]);
		left = Math.min(left, p[across]);
		right = Math.max(right, p[across]);
		height += p[1] / deck.tris.length;
	}
	return {
		tilt: Math.acos(Math.min(1, n[1])) / DEG,
		top: height,
		bow: sign * bow,
		middle: (left + right) / 2,
		length: hi - lo,
		width: right - left
	};
}

/** Step 5: the whole model moved so the deck lands on `anchor.to`. Returns the deck as placed. */
export function placeDeck(doc: Document, anchor: DeckAnchor): DeckMeasure {
	const prims = named(doc, anchor.node).getMesh()!.listPrimitives();
	const before = measureDeck(prims, anchor.forward);
	const { along, across } = axisOf(anchor.forward);
	const move: [number, number, number] = [0, anchor.to.top - before.top, 0];
	move[along] = anchor.to.bow - before.bow;
	move[across] = anchor.to.middle - before.middle;
	transformAll(doc, translation(move));
	return measureDeck(prims, anchor.forward);
}

/**
 * Each placed part's bounding box as a collision span, for parts at least
 * `minSize` on their longest side (smaller ones lie inside a neighbour's or
 * are below the craft's 7 m collision sphere's notice), dropping any box
 * inside another. Sorted, so a re-bake writes the same list.
 */
export function partSpans(doc: Document, proxies: SealedPose['proxies']): Span[] {
	const spans: Span[] = [];
	for (const node of doc.getRoot().listNodes()) {
		if (!node.getMesh()) continue;
		const { min, max } = getBounds(node);
		if (Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) < proxies.minSize) continue;
		const [rx, ry, rz] = proxies.root;
		// Outward to the decimetre; the epsilon keeps a face measured at -118.00001 at -118.
		// `+ 0` writes -0 as 0.
		const down = (v: number) => Math.floor(v * 10 + 1e-3) / 10 + 0;
		const up = (v: number) => Math.ceil(v * 10 - 1e-3) / 10 + 0;
		spans.push([
			down(rx - max[0]),
			up(rx - min[0]),
			down(ry + min[1]),
			up(ry + max[1]),
			down(rz + min[2]),
			up(rz + max[2])
		]);
	}
	const inside = (a: Span, b: Span) =>
		a[0] >= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] <= b[3] && a[4] >= b[4] && a[5] <= b[5];
	const kept = spans.filter(
		(a, i) => !spans.some((b, j) => j !== i && inside(a, b) && (!inside(b, a) || j < i))
	);
	return kept.sort((a, b) => a.join(',').localeCompare(b.join(','), 'en', { numeric: true }));
}

/** All the steps. The model is flat, scaled and placed after; the deck as placed is returned. */
export function applyPose(
	doc: Document,
	pose: SealedPose
): { scale: number; deck: DeckMeasure; proxies: Span[] } {
	const longest = restLongest(doc);
	sampleClip(doc, pose);
	articulateAndFlatten(doc, pose.aim);
	const scale = scaleAndTurn(doc, longest, pose.length, pose.turn);
	const deck = placeDeck(doc, pose.deck);
	return { scale, deck, proxies: partSpans(doc, pose.proxies) };
}

/** A triangle whose texture coordinates span more than this many repeats is smeared noise. */
const SMEARED = 8;

/**
 * The CGTrader export's texture coordinates run out to �54,000 on a sixth of
 * its triangles (#281). Under REPEAT that samples the same texels as the
 * fraction, but Draco quantises each attribute over its whole range: 12 bits
 * across 60,000 repeats left no texture detail at all, and the #280 bake
 * shipped a flat grey ship. Each triangle is moved by whole repeats to start
 * near 0, which samples exactly what it did; the few that span more than
 * SMEARED repeats (noise at any texture size) take their first corner's
 * coordinate. TEXCOORD_1, which no material reads, goes. Returns how many
 * triangles were moved and how many flattened.
 */
export async function tameTexcoords(doc: Document): Promise<{ moved: number; flattened: number }> {
	const used = new Set<number>();
	for (const material of doc.getRoot().listMaterials()) {
		for (const info of [
			material.getBaseColorTextureInfo(),
			material.getEmissiveTextureInfo(),
			material.getNormalTextureInfo(),
			material.getOcclusionTextureInfo(),
			material.getMetallicRoughnessTextureInfo()
		]) {
			if (info) used.add(info.getTexCoord());
		}
	}
	await doc.transform(unweld());
	let moved = 0,
		flattened = 0;
	for (const mesh of doc.getRoot().listMeshes()) {
		for (const prim of mesh.listPrimitives()) {
			for (const semantic of prim.listSemantics()) {
				if (!semantic.startsWith('TEXCOORD_')) continue;
				if (!used.has(Number(semantic.slice(9)))) {
					prim.setAttribute(semantic, null);
					continue;
				}
				const uv = prim.getAttribute(semantic)!;
				const corner = [
					[0, 0],
					[0, 0],
					[0, 0]
				];
				for (let t = 0; t + 2 < uv.getCount(); t += 3) {
					for (let k = 0; k < 3; k++) uv.getElement(t + k, corner[k]!);
					const span = Math.max(
						...[0, 1].map(
							(a) => Math.max(...corner.map((c) => c[a]!)) - Math.min(...corner.map((c) => c[a]!))
						)
					);
					if (span > SMEARED) {
						const [u, v] = corner[0]!;
						const flat = [u! - Math.floor(u!), v! - Math.floor(v!)];
						for (let k = 0; k < 3; k++) uv.setElement(t + k, flat);
						flattened++;
						continue;
					}
					const du = Math.floor(Math.min(...corner.map((c) => c[0]!)));
					const dv = Math.floor(Math.min(...corner.map((c) => c[1]!)));
					if (du === 0 && dv === 0) continue;
					for (let k = 0; k < 3; k++) {
						uv.setElement(t + k, [corner[k]![0]! - du, corner[k]![1]! - dv]);
					}
					moved++;
				}
			}
		}
	}
	await doc.transform(weld());
	return { moved, flattened };
}
