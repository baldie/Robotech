/**
 * What the Cyclone armour carries on its back, on a joint of its own (#3428): the two
 * wheels, the engines beside them and the pipes and boxes under them. The print has them
 * in one skin with the chest and the model has them on the `chest` joint, but in the
 * Cyclone's change they lock on after it. So the bake gives them `pack`, a joint that rides
 * on the chest and stands where it does: nothing that turns the chest looks any different.
 *
 * Told from the chest by paint and place, the way David's mock-up of the change told them:
 * the machine's own colours behind the middle of the chest, smoothed so the edge between
 * them follows the plates, with both wheels whole.
 */
import type { Document, Node, Primitive } from '@gltf-transform/core';
import sharp from 'sharp';

export interface BackPack {
	/** The joint its faces are on now, and the name of the one they get. */
	readonly from: string;
	readonly to: string;
	/** The colours of tools/assets/blender/rand_cyclone.py: the machine's, and the plates'. */
	readonly machine: readonly Rgb[];
	readonly plates: readonly Rgb[];
	/** Each wheel's middle on its left, m (the right's is the mirror), its reach, and half its width. */
	readonly wheel: { readonly at: Rgb; readonly reach: number; readonly half: number };
}
export type Rgb = readonly [number, number, number];

/** Fewer faces than this on their own go with what is round them. */
const ISLAND = { chest: 400, pack: 150 } as const;

/** The value a share `p` of `all` is under. */
const share = (all: number[], p: number): number =>
	all.sort((a, b) => a - b)[Math.min(all.length - 1, Math.floor(all.length * p))] ?? 0;

/** Which paint `c` is, shaded: the least far from any of `paints` in some light. */
export function paintOf(c: Rgb, paints: readonly Rgb[]): number {
	let best = 0;
	let least = Infinity;
	paints.forEach((p, i) => {
		const lit = (c[0] * p[0] + c[1] * p[1] + c[2] * p[2]) / (p[0] ** 2 + p[1] ** 2 + p[2] ** 2);
		const k = Math.min(1.05, Math.max(0.3, lit));
		const off = (n: 0 | 1 | 2) => (c[n] - k * p[n]) ** 2;
		const far = off(0) + off(1) + off(2) + 700 * (k - 1) ** 2;
		if (far < least) [best, least] = [i, far];
	});
	return best;
}

/** Puts the faces of the back's machinery on a joint of their own; says how many there were. */
export async function splitBackPack(doc: Document, pack: BackPack): Promise<number> {
	const root = doc.getRoot();
	const skin = root.listSkins()[0];
	const from = root.listNodes().find((n) => n.getName() === pack.from);
	const joints = skin?.listJoints() ?? [];
	const was = joints.findIndex((j) => j === from);
	const body = root
		.listMeshes()
		.flatMap((m) => m.listPrimitives())
		.sort((a, b) => b.getIndices()!.getCount() - a.getIndices()!.getCount())[0];
	if (!skin || !from || was < 0 || !body) throw new Error(`no skin on a joint '${pack.from}'`);

	const faces = await machinery(body, was, pack);
	onJoint(doc, body, faces, from, pack.to);
	return faces.size;
}

/** Puts `faces` of `body` on a new joint, `at` (m) from the one it hangs on, `from`: a corner they share with others is made twice. */
export function onJoint(
	doc: Document,
	body: Primitive,
	faces: ReadonlySet<number>,
	from: Node,
	name: string,
	at: Rgb = [0, 0, 0]
): void {
	const skin = doc.getRoot().listSkins()[0]!;
	const joints = skin.listJoints();
	const was = joints.indexOf(from);
	const joint = doc.createNode(name).setTranslation([...at]);
	from.addChild(joint);
	skin.addJoint(joint);
	const binds = skin.getInverseBindMatrices()!;
	const old = binds.getArray()!;
	const next = new Float32Array(old.length + 16);
	next.set(old);
	next.set(old.subarray(was * 16, was * 16 + 16), old.length);
	at.forEach((v, k) => (next[old.length + 12 + k]! -= v));
	binds.setArray(next);

	// A corner both hold is made twice.
	const index = Array.from(body.getIndices()!.getArray()!);
	const corners = body.getAttribute('POSITION')!.getCount();
	const twin = new Map<number, number>();
	const kept = new Set<number>();
	for (let t = 0; t < index.length / 3; t++)
		if (!faces.has(t)) for (const k of [0, 1, 2]) kept.add(index[t * 3 + k]!);
	const own = new Set<number>();
	for (const t of faces)
		for (const k of [0, 1, 2]) {
			const v = index[t * 3 + k]!;
			if (!kept.has(v)) own.add(v);
			else {
				if (!twin.has(v)) twin.set(v, corners + twin.size);
				index[t * 3 + k] = twin.get(v)!;
			}
		}
	for (const name of body.listSemantics()) {
		const attribute = body.getAttribute(name)!;
		const size = attribute.getElementSize();
		const data = attribute.getArray()!;
		const more = new (data.constructor as new (n: number) => typeof data)(
			data.length + twin.size * size
		);
		more.set(data);
		for (const [v, copy] of twin)
			for (let k = 0; k < size; k++) more[copy * size + k] = data[v * size + k]!;
		if (name === 'JOINTS_0')
			for (const v of [...own, ...twin.values()]) more[v * size] = joints.length;
		attribute.setArray(more);
	}
	body.getIndices()!.setArray(new Uint32Array(index));
}

/** The colour of `body`'s sheet at a place on it. */
export async function sheetOf(body: Primitive): Promise<(u: number, v: number) => Rgb> {
	const { data, info } = await sharp(body.getMaterial()!.getBaseColorTexture()!.getImage()!)
		.removeAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const wrap = (x: number) => x - Math.floor(x);
	return (u, v) => {
		const [px, py] = [wrap(u) * info.width, wrap(v) * info.height];
		const o = (Math.floor(py) * info.width + Math.floor(px)) * 3;
		return [data[o]!, data[o + 1]!, data[o + 2]!];
	};
}

/** The faces of `body` that are the back's: `was`, the chest's joint. */
async function machinery(body: Primitive, was: number, pack: BackPack): Promise<Set<number>> {
	const at = body.getAttribute('POSITION')!.getArray()!;
	const uv = body.getAttribute('TEXCOORD_0')!.getArray()!;
	const by = body.getAttribute('JOINTS_0')!;
	const index = body.getIndices()!.getArray()!;
	const sheet = await sheetOf(body);
	const paints = [...pack.machine, ...pack.plates];

	// Corners in one place are one, whatever their normals and paint.
	const spots = new Map<string, number>();
	const spot = Array.from({ length: at.length / 3 }, (_, v) => {
		const key = [0, 1, 2].map((k) => Math.round(at[v * 3 + k]! * 1e4)).join();
		if (!spots.has(key)) spots.set(key, spots.size);
		return spots.get(key)!;
	});
	interface Face {
		readonly t: number;
		readonly spots: readonly number[];
		readonly at: Rgb;
		readonly paint: number;
		pack: number;
	}
	const faces: Face[] = [];
	for (let t = 0; t < index.length / 3; t++) {
		const v = [0, 1, 2].map((k) => index[t * 3 + k]!);
		if (by.getElement(v[0]!, [])[0] !== was) continue;
		const mean = (a: ArrayLike<number>, size: number, k: number) =>
			v.reduce((sum, i) => sum + a[i * size + k]!, 0) / 3;
		faces.push({
			t,
			spots: v.map((i) => spot[i]!),
			at: [mean(at, 3, 0), mean(at, 3, 1), mean(at, 3, 2)],
			paint: paintOf(sheet(mean(uv, 2, 0), mean(uv, 2, 1)), paints),
			pack: 0
		});
	}
	const ofMachine = (f: Face) => f.paint < pack.machine.length;
	const middle = share(
		faces.map((f) => f.at[2]),
		0.5
	);
	for (const f of faces) f.pack = ofMachine(f) && f.at[2] < middle + 0.02 ? 1 : 0;
	for (let n = 0; n < 10; n++) {
		const [sum, count] = [new Float64Array(spots.size), new Float64Array(spots.size)];
		for (const f of faces)
			for (const s of f.spots) {
				sum[s]! += f.pack;
				count[s]!++;
			}
		for (const f of faces)
			f.pack = f.spots.reduce((k, s) => k + sum[s]! / count[s]!, 0) / 3 > 0.5 ? 1 : 0;
	}
	const { at: hub, reach, half } = pack.wheel;
	for (const f of faces)
		if (
			Math.hypot(f.at[1] - hub[1], f.at[2] - hub[2]) < reach &&
			Math.abs(Math.abs(f.at[0]) - hub[0]) < half &&
			ofMachine(f)
		)
			f.pack = 1;
	/** Patches of `side` with under `least` faces go to the other. */
	const quiet = (side: 0 | 1, least: number) => {
		const over = Array.from({ length: spots.size }, (_, i) => i);
		const find = (i: number): number => {
			while (over[i] !== i) i = over[i] = over[over[i]!]!;
			return i;
		};
		const mine = faces.filter((f) => f.pack === side);
		for (const {
			spots: [a, b, c]
		} of mine) {
			over[find(a!)] = find(b!);
			over[find(b!)] = find(c!);
		}
		const sizes = new Map<number, number>();
		for (const f of mine) sizes.set(find(f.spots[0]!), (sizes.get(find(f.spots[0]!)) ?? 0) + 1);
		for (const f of mine) if (sizes.get(find(f.spots[0]!))! < least) f.pack = 1 - side;
	};
	quiet(0, ISLAND.chest);
	quiet(1, ISLAND.pack);
	// What of the machine is left behind the plates, or over them.
	const plated = faces.filter((f) => !f.pack && !ofMachine(f));
	const backOf = share(
		plated.map((f) => f.at[2]),
		0.06
	);
	const topOf = share(
		plated.map((f) => f.at[1]),
		0.75
	);
	for (const f of faces)
		if (ofMachine(f) && (f.at[2] < backOf || (f.at[1] > topOf && f.at[2] < backOf + 0.15)))
			f.pack = 1;
	quiet(0, ISLAND.chest);
	return new Set(faces.filter((f) => f.pack).map((f) => f.t));
}

export interface Repaint {
	/** The joint whose faces are painted over. */
	readonly joint: string;
	/** Which of its paints turn into what, sRGB; `keeps` are its others, told from them. */
	readonly paints: readonly (readonly [from: Rgb, to: Rgb])[];
	readonly keeps: readonly Rgb[];
}

/** Paints one joint's faces over on the sheet, their ink and shade kept: the armour's helmet as its rider's is (#3428). */
export async function repaintJoint(
	doc: Document,
	{ joint, paints, keeps }: Repaint
): Promise<void> {
	const root = doc.getRoot();
	const at =
		root
			.listSkins()[0]
			?.listJoints()
			.findIndex((j) => j.getName() === joint) ?? -1;
	const body = root.listMeshes().flatMap((m) => m.listPrimitives())[0];
	const texture = body?.getMaterial()?.getBaseColorTexture();
	if (at < 0 || !body || !texture) throw new Error(`no paint on a joint '${joint}'`);
	const { data, info } = await sharp(texture.getImage()!)
		.removeAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const { width, height } = info;
	const all = [...paints.map(([from]) => from), ...keeps];
	const uv = body.getAttribute('TEXCOORD_0')!;
	const by = body.getAttribute('JOINTS_0')!;
	const index = body.getIndices()!.getArray()!;
	const done = new Uint8Array(width * height);
	for (let t = 0; t < index.length; t += 3) {
		const v = [0, 1, 2].map((k) => index[t + k]!);
		if (by.getElement(v[0]!, [])[0] !== at) continue;
		const [a, b, c] = v.map((i) => {
			const [x = 0, y = 0] = uv.getElement(i, []);
			return [x * width, y * height] as const;
		}) as [readonly [number, number], readonly [number, number], readonly [number, number]];
		// And as far past its edges as a texel's own neighbours are read.
		const past = 3;
		const [x0, x1] = [Math.min(a[0], b[0], c[0]) - past, Math.max(a[0], b[0], c[0]) + past];
		const [y0, y1] = [Math.min(a[1], b[1], c[1]) - past, Math.max(a[1], b[1], c[1]) + past];
		const edges = [
			[a, b],
			[b, c],
			[c, a]
		] as const;
		// A face is one paint: its worn edges and ink are shades of that one.
		const [mx, my] = [0, 1].map((k) => Math.floor((a[k]! + b[k]! + c[k]!) / 3)) as [number, number];
		const mid = (my * width + mx) * 3;
		const own = paints[paintOf([data[mid]!, data[mid + 1]!, data[mid + 2]!], all)];
		const wound = Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
		for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(height - 1, y1); y++)
			for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(width - 1, x1); x++) {
				if (done[y * width + x]) continue;
				const inside = edges.every(([p, q]) => {
					const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
					const off = (dx * (y + 0.5 - p[1]) - dy * (x + 0.5 - p[0])) * wound;
					return off >= -past * Math.hypot(dx, dy);
				});
				if (!inside) continue;
				done[y * width + x] = 1;
				const o = (y * width + x) * 3;
				const is: Rgb = [data[o]!, data[o + 1]!, data[o + 2]!];
				const mine = paintOf(is, all);
				if (mine >= paints.length) continue;
				const [from, to] = own ?? paints[mine]!;
				const lit =
					(is[0] * from[0] + is[1] * from[1] + is[2] * from[2]) /
					(from[0] ** 2 + from[1] ** 2 + from[2] ** 2);
				to.forEach((n, k) => (data[o + k] = Math.min(255, Math.round(n * lit))));
			}
	}
	texture
		.setImage(
			await sharp(data, { raw: { width, height, channels: 3 } })
				.png()
				.toBuffer()
		)
		.setMimeType('image/png');
}
