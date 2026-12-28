// How open the Earth homes' windows are in the baked models (#3496): the
// measures behind homeOpenings.test.ts. Not a test file.
import type { Document } from '@gltf-transform/core';
import { HOME_PLANS, kindOf, type HomeHole, type HomeId } from '../../src/core/earth/homePlans';
import type { Triangles } from './section';
import { openKit } from './towerSolid';

type XZ = readonly [number, number];

/** An opening in the world: its wall's face from `a` towards `b`, how far along it and how high it runs. */
export interface Opening {
	readonly a: XZ;
	readonly b: XZ;
	readonly out: XZ;
	readonly u0: number;
	readonly u1: number;
	readonly y0: number;
	readonly y1: number;
}

/** The point `k` of the way across the opening and `off` metres out from its wall's face. */
export function hit(o: Opening, k: number, off: number): XZ {
	const l = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
	const t = (o.u0 + (o.u1 - o.u0) * k) / l;
	return [
		o.a[0] + (o.b[0] - o.a[0]) * t + o.out[0] * off,
		o.a[1] + (o.b[1] - o.a[1]) * t + o.out[1] * off
	];
}

/** A window of a home's plan as an opening in its model's own frame. */
export function inModel(id: HomeId, [side, u0, u1, y0, y1]: HomeHole): Opening {
	const face = HOME_PLANS[kindOf(id)].body[side];
	const s = side[1] === '1' ? 1 : -1;
	const wall: Pick<Opening, 'a' | 'b' | 'out'> =
		side[0] === 'z'
			? { a: [0, face], b: [1, face], out: [0, s] }
			: { a: [face, 0], b: [face, 1], out: [s, 0] };
	return { ...wall, u0, u1, y0, y1 };
}

/** Lines tried across an opening, and up it. */
const GRID = 24;
/** What fills an opening is drawn from this far outside its wall's face to this far inside (m). */
const OUTSIDE = 0.45;
const INSIDE = 0.55;

/** The share of an opening nothing of `tris` stands across, by a grid of lines straight in. */
export function openShare(tris: Triangles, o: Opening): number {
	const [ax, az] = hit(o, 0, 0);
	const [bx, bz] = hit(o, 1, 0);
	const width = Math.hypot(bx - ax, bz - az);
	const along: XZ = [(bx - ax) / width, (bz - az) / width];
	const blocked = new Uint8Array(GRID * GRID);
	// Each corner in the opening's own frame: along it, up it, out of it.
	const u = [0, 0, 0],
		v = [0, 0, 0],
		w = [0, 0, 0];
	for (let i = 0; i < tris.length; i += 9) {
		for (let k = 0; k < 3; k++) {
			const dx = tris[i + 3 * k]! - ax,
				dz = tris[i + 3 * k + 2]! - az;
			u[k] = (dx * along[0] + dz * along[1]) / width;
			v[k] = (tris[i + 3 * k + 1]! - o.y0) / (o.y1 - o.y0);
			w[k] = dx * o.out[0] + dz * o.out[1];
		}
		if (Math.max(...w) < -INSIDE || Math.min(...w) > OUTSIDE) continue;
		if (Math.max(...u) < 0 || Math.min(...u) > 1 || Math.max(...v) < 0 || Math.min(...v) > 1)
			continue;
		const d = (v[1]! - v[2]!) * (u[0]! - u[2]!) + (u[2]! - u[1]!) * (v[0]! - v[2]!);
		// Edge on to the lines.
		if (Math.abs(d) < 1e-12) continue;
		for (let n = 0; n < blocked.length; n++) {
			const p = ((n % GRID) + 0.5) / GRID,
				q = (Math.floor(n / GRID) + 0.5) / GRID;
			const l0 = ((v[1]! - v[2]!) * (p - u[2]!) + (u[2]! - u[1]!) * (q - v[2]!)) / d;
			const l1 = ((v[2]! - v[0]!) * (p - u[2]!) + (u[0]! - u[2]!) * (q - v[2]!)) / d;
			const l2 = 1 - l0 - l1;
			if (l0 < 0 || l1 < 0 || l2 < 0) continue;
			const at = l0 * w[0]! + l1 * w[1]! + l2 * w[2]!;
			if (at > -INSIDE && at < OUTSIDE) blocked[n] = 1;
		}
	}
	return 1 - blocked.reduce((n, b) => n + b, 0) / blocked.length;
}

let kit: Promise<Document> | undefined;
const homesKit = () => (kit ??= openKit('homes'));

/** How far out from its wall tools/assets/homes `coarse` lays the patch over an opening (m). */
const PATCH = 0.05;
/** Half way between the red (as displayed) of its two paints, DARK '#4a4038' and BOARDS[1] '#8e7d63'. */
const HALF = 0.42;

/** What home `id`'s far copy has painted over window `w`: nothing if its patch is not there. */
export async function paintAt(id: HomeId, w: HomeHole): Promise<'boards' | 'dark' | 'nothing'> {
	const [side, u0, u1, y0, y1] = w;
	const face = HOME_PLANS[kindOf(id)].body[side] + (side[1] === '1' ? PATCH : -PATCH);
	const node = (await homesKit())
		.getRoot()
		.listNodes()
		.find((n) => n.getName() === `${id}.far` && n.getMesh())!;
	const reds: number[] = [];
	for (const p of node.getMesh()!.listPrimitives()) {
		const at = p.getAttribute('POSITION')!;
		const colour = p.getAttribute('COLOR_0')!;
		for (let i = 0; i < at.getCount(); i++) {
			const [x, y, z] = at.getElement(i, [0, 0, 0]) as [number, number, number];
			const [u, off] = side[0] === 'z' ? [x, z] : [z, x];
			const near = (a: number, b: number) => Math.abs(a - b) < 0.006;
			if (near(off, face) && (near(u, u0) || near(u, u1)) && (near(y, y0) || near(y, y1)))
				reds.push(colour.getElement(i, [])[0]!);
		}
	}
	if (reds.length < 4) return 'nothing';
	return Math.min(...reds) > HALF ? 'boards' : Math.max(...reds) < HALF ? 'dark' : 'nothing';
}
