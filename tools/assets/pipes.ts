/**
 * The Cyclone's exhaust pipes on joints of their own (#4276), so that the bike wears the
 * armour's: `splitPipes` for the armour's two, off its back, and `splitUnder` for the bike's
 * own slim two, off its tail, which the game then leaves undrawn.
 *
 * The print's pipes are cut open where its body meets them, which only its body hides. So each
 * gets a lining a few millimetres in: it closes the cut, bends in to the side and ends in a
 * short tube, by which it is fixed to the bike. On the armour all of that is inside the body.
 */
import type { Document, Primitive } from '@gltf-transform/core';
import { add, cross, dot, length, scale, sub, type Vec3 } from '../../src/core/math';
import { unit } from '../../src/render/city/cycloneRider';
import { bendOf, PIPE, PIPE_SIZE, type PipeSide } from '../../src/render/city/cyclonePipes';
import { onJoint, paintOf, sheetOf, type Rgb } from './backPack';

export interface Pipes {
	/** The joint its faces are on now; each pipe's is `pipe_L` or `pipe_R`. */
	readonly from: string;
	/** The pipes' own paint, and the others round them. */
	readonly paint: readonly Rgb[];
	readonly others: readonly Rgb[];
}

/** The lining (m): where it starts up the pipe, how thick it is there and at its end, its bend's radius and turn (radians), and its last straight. */
const LINING = {
	...{ from: 0.125, rim: 0.085, thick: 0.0925, thin: 0.055 },
	...{ bends: 0.27, radius: 0.085, turn: 1.35, on: 0.11 },
	...{ sides: 16, steps: 5 }
} as const;
/** The floor of the bore: this near the middle, this far up. */
const BORE = { reach: 0.06, deep: 0.13 } as const;

const bodyOf = (doc: Document): Primitive =>
	doc
		.getRoot()
		.listMeshes()
		.flatMap((m) => m.listPrimitives())
		.sort((a, b) => b.getIndices()!.getCount() - a.getIndices()!.getCount())[0]!;

function jointOf(doc: Document, name: string) {
	const joints = doc.getRoot().listSkins()[0]?.listJoints() ?? [];
	const n = joints.findIndex((j) => j.getName() === name);
	if (n < 0) throw new Error(`no skin on a joint '${name}'`);
	return { n, node: joints[n]! };
}

/** Each of the faces of `body` a joint holds whole: its place in the list, and its corners. */
function facesOf(body: Primitive, joint: number) {
	const at = body.getAttribute('POSITION')!.getArray()!;
	const by = body.getAttribute('JOINTS_0')!;
	const index = body.getIndices()!.getArray()!;
	const out: { readonly t: number; readonly v: readonly number[]; readonly at: Vec3[] }[] = [];
	for (let t = 0; t < index.length / 3; t++) {
		const v = [0, 1, 2].map((k) => index[t * 3 + k]!);
		if (v.some((i) => by.getElement(i, [])[0] !== joint)) continue;
		out.push({ t, v, at: v.map((i) => ({ x: at[i * 3]!, y: at[i * 3 + 1]!, z: at[i * 3 + 2]! })) });
	}
	return out;
}

/** Puts the armour's pipes on `pipe_L` and `pipe_R`, lined; says how many faces they have. */
export async function splitPipes(doc: Document, pipes: Pipes): Promise<number> {
	const body = bodyOf(doc);
	const sheet = await sheetOf(body);
	const uv = body.getAttribute('TEXCOORD_0')!;
	const paints = [...pipes.paint, ...pipes.others];
	const { n, node } = jointOf(doc, pipes.from);
	const bind = doc.getRoot().listSkins()[0]!.getInverseBindMatrices()!.getElement(n, []);
	let all = 0;
	for (const side of ['L', 'R'] as const) {
		const { mouth } = PIPE[side];
		const out = unit(PIPE[side].out);
		const mine = facesOf(body, n).flatMap(({ t, v, at }) => {
			const deep = at.reduce((sum, p) => sum + dot(sub(mouth, p), out) / 3, 0);
			const wide = Math.max(...at.map((p) => length(cross(sub(p, mouth), out))));
			if (deep > PIPE_SIZE.straight || deep < -0.02 || wide > PIPE_SIZE.reach) return [];
			const [u, w] = [0, 1].map((k) =>
				v.reduce((sum, i) => sum + uv.getElement(i, [])[k]! / 3, 0)
			) as [number, number];
			const own = paintOf(sheet(u, w), paints) < pipes.paint.length;
			if (!own && !(wide < BORE.reach && deep < BORE.deep)) return [];
			return [{ t, u, w, own, at }];
		});
		if (mine.length < 200) throw new Error(`no pipe of ${pipes.from}'s where pipe_${side} is`);
		// It turns about its own middle.
		const middle = add(mouth, scale(out, -PIPE_SIZE.straight / 2));
		const at: Rgb = [middle.x + bind[12]!, middle.y + bind[13]!, middle.z + bind[14]!];
		onJoint(doc, body, new Set(mine.map((f) => f.t)), node, `pipe_${side}`, at);
		// The lining is one paint: the middling one of the pipe's own.
		const light = mine
			.filter((f) => f.own)
			.map((f) => ({ ...f, lit: sheet(f.u, f.w).reduce((a, b) => a + b, 0) }))
			.sort((a, b) => a.lit - b.lit);
		const { u, w } = light[Math.floor(light.length / 2)]!;
		all += mine.length + line(body, side, jointOf(doc, `pipe_${side}`).n, [u, w]);
	}
	return all;
}

/** Adds a pipe's lining, on `joint`; says how many faces it has. */
function line(body: Primitive, side: PipeSide, joint: number, uv: readonly number[]): number {
	const { mouth } = PIPE[side];
	const up = scale(unit(PIPE[side].out), -1);
	const bend = bendOf(side);
	const across = cross(up, bend);
	const L = LINING;
	const straight = (deep: number, thick: number) => ({
		at: add(mouth, scale(up, deep)),
		way: up,
		thick
	});
	const rings = [
		straight(L.from, L.rim),
		straight(L.from + 0.015, L.thick),
		straight(L.bends - 0.02, L.thick)
	];
	for (let k = 1; k <= L.steps; k++) {
		const a = (L.turn * k) / L.steps;
		const [s, c] = [Math.sin(a), Math.cos(a)];
		rings.push({
			at: add(add(mouth, scale(up, L.bends + L.radius * s)), scale(bend, L.radius * (1 - c))),
			way: add(scale(up, c), scale(bend, s)),
			thick: L.thick + ((L.thin - L.thick) * k) / L.steps
		});
	}
	const last = rings[rings.length - 1]!;
	const end = { ...last, at: add(last.at, scale(last.way, L.on)), thick: L.thin };
	rings.push(end);

	const [places, normals, faces]: [Vec3[], Vec3[], number[]] = [[], [], []];
	for (const { at, way, thick } of rings) {
		const over = cross(way, across);
		for (let k = 0; k < L.sides; k++) {
			const a = (2 * Math.PI * k) / L.sides;
			const off = add(scale(across, Math.cos(a)), scale(over, Math.sin(a)));
			places.push(add(at, scale(off, thick)));
			normals.push(off);
		}
	}
	const first = body.getAttribute('POSITION')!.getCount();
	/** A face, wound to face the way its corners do. */
	const face = (a: number, b: number, c: number) => {
		const [p, q, r] = [places[a]!, places[b]!, places[c]!];
		const out = dot(cross(sub(q, p), sub(r, p)), normals[a]!) > 0;
		faces.push(...(out ? [a, b, c] : [a, c, b]).map((i) => first + i));
	};
	for (let j = 0; j + 1 < rings.length; j++)
		for (let k = 0; k < L.sides; k++) {
			const [a, b] = [j * L.sides + k, j * L.sides + ((k + 1) % L.sides)];
			face(a, b, b + L.sides);
			face(a, b + L.sides, a + L.sides);
		}
	// Its end, closed.
	const rim = places.length;
	places.push(...places.slice(-L.sides));
	normals.push(...Array.from({ length: L.sides }, () => end.way));
	for (let k = 1; k + 1 < L.sides; k++) face(rim, rim + k, rim + k + 1);

	const plain = ({ x, y, z }: Vec3) => [x, y, z];
	const added: Readonly<Record<string, number[]>> = {
		POSITION: places.flatMap(plain),
		NORMAL: normals.flatMap(plain),
		TEXCOORD_0: places.flatMap(() => [...uv]),
		JOINTS_0: places.flatMap(() => [joint, 0, 0, 0]),
		WEIGHTS_0: places.flatMap(() => [1, 0, 0, 0])
	};
	for (const name of body.listSemantics()) {
		const attribute = body.getAttribute(name)!;
		const more = added[name];
		if (!more) throw new Error(`the pipes' lining has no ${name}`);
		const old = attribute.getArray()!;
		const next = new (old.constructor as new (n: number) => typeof old)(old.length + more.length);
		next.set(old);
		next.set(more, old.length);
		attribute.setArray(next);
	}
	const index = body.getIndices()!;
	index.setArray(new Uint32Array([...index.getArray()!, ...faces]));
	return faces.length / 3;
}

export interface Under {
	readonly from: string;
	readonly to: string;
	/** What of `from` is in one piece wholly under this (m). */
	readonly height: number;
}

/** Puts the pieces of a joint's that are all under a height on a joint of their own, in the same place; says how many faces. */
export function splitUnder(doc: Document, { from, to, height }: Under): number {
	const body = bodyOf(doc);
	const { n, node } = jointOf(doc, from);
	const faces = facesOf(body, n);
	// Corners in one place are one.
	const over = new Map<string, string>();
	const find = (a: string): string => {
		let at = a;
		while ((over.get(at) ?? at) !== at) at = over.get(at)!;
		over.set(a, at);
		return at;
	};
	const keys = faces.map((f) =>
		f.at.map(({ x, y, z }) => [x, y, z].map((v) => Math.round(v * 1e4)).join())
	);
	for (const [a, b, c] of keys as [string, string, string][]) {
		over.set(find(a), find(b));
		over.set(find(b), find(c));
	}
	const tops = new Map<string, number>();
	faces.forEach((f, i) => {
		const piece = find(keys[i]![0]!);
		tops.set(piece, Math.max(tops.get(piece) ?? -Infinity, ...f.at.map((p) => p.y)));
	});
	const mine = faces.filter((_, i) => tops.get(find(keys[i]![0]!))! < height);
	onJoint(doc, body, new Set(mine.map((f) => f.t)), node, to);
	return mine.length;
}
