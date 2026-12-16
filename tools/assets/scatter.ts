// A pre-fractured prop's pieces laid out as one static heap (#1210, the city
// upgrade's slice N1). The Destructible Props pack (EH98) ships each prop whole
// and as 5 to 7 closed pieces that fit the whole shape. Damage is drawn, not
// simulated (#804), so the pieces are never rigid bodies: here, at design
// time, each piece is pushed out from the prop's middle and laid on its
// broadest face on the ground, turned by a seeded draw, and the kit bakes them
// as one `<prop>.broken` item a hit swaps in (core/city/breakables 'heap').
//
// Pure: positions in, column-major matrices out (gltf-transform's mat4), so the
// bake (kit.ts cutItems) and the test read the same plan.
import type { mat4 } from '@gltf-transform/core';
import { seeded } from '../../src/core/breach/random';

/** One piece's vertices, a flat xyz list in the prop's frame (y up, standing on y = 0). */
export type PieceShape = ArrayLike<number>;

type M3 = readonly [number, number, number, number, number, number, number, number, number];

/** Row-major 3x3 turns: none, a quarter about x either way, a quarter about z either way, a half about x. */
const RESTS: readonly M3[] = [
	[1, 0, 0, 0, 1, 0, 0, 0, 1],
	[1, 0, 0, 0, 0, -1, 0, 1, 0],
	[1, 0, 0, 0, 0, 1, 0, -1, 0],
	[0, -1, 0, 1, 0, 0, 0, 0, 1],
	[0, 1, 0, -1, 0, 0, 0, 0, 1],
	[1, 0, 0, 0, -1, 0, 0, 0, -1]
];

const mul = (a: M3, b: M3): M3 => {
	const out: number[] = [];
	for (let r = 0; r < 3; r++)
		for (let c = 0; c < 3; c++)
			out.push(a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!);
	return out as unknown as M3;
};

function boundsOf(p: PieceShape, m: M3 = RESTS[0]!) {
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	for (let i = 0; i < p.length; i += 3) {
		const x = p[i]!,
			y = p[i + 1]!,
			z = p[i + 2]!;
		for (let k = 0; k < 3; k++) {
			const v = m[k * 3]! * x + m[k * 3 + 1]! * y + m[k * 3 + 2]! * z;
			min[k] = Math.min(min[k]!, v);
			max[k] = Math.max(max[k]!, v);
		}
	}
	return { min, max };
}

/**
 * Where each piece goes: turned onto its broadest face (the rest of the six
 * square turns that leaves it lowest), spun about +y by a seeded draw, its
 * middle pushed out from the prop's along the line through both, by `spread`
 * of the prop's half-diagonal (0.4 to 1 of it, drawn), and set down on y = 0.
 * A piece at the very middle goes out a drawn way.
 */
export function scatterPlan(pieces: readonly PieceShape[], seed: number, spread: number): mat4[] {
	const rnd = seeded(seed);
	const all = pieces.map((p) => boundsOf(p));
	const lo = [0, 2].map((k) => Math.min(...all.map((b) => b.min[k]!)));
	const hi = [0, 2].map((k) => Math.max(...all.map((b) => b.max[k]!)));
	const mid = [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2];
	const half = Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / 2;
	return pieces.map((p, i) => {
		const b = all[i]!;
		const cx = (b.min[0]! + b.max[0]!) / 2,
			cy = (b.min[1]! + b.max[1]!) / 2,
			cz = (b.min[2]! + b.max[2]!) / 2;
		// Lowest first; a near tie (within 2 cm) goes to the draw, so a cube does not always land one way.
		const heights = RESTS.map((r) => {
			const q = boundsOf(p, r);
			return q.max[1]! - q.min[1]!;
		});
		const least = Math.min(...heights);
		const ties = RESTS.filter((_, k) => heights[k]! <= least + 0.02);
		const rest = ties[Math.floor(rnd() * ties.length)]!;
		const a = rnd() * Math.PI * 2;
		const c = Math.cos(a),
			s = Math.sin(a);
		const spin: M3 = [c, 0, s, 0, 1, 0, -s, 0, c];
		const r = mul(spin, rest);
		// Out along the line from the prop's middle through the piece's.
		let dx = cx - mid[0]!,
			dz = cz - mid[1]!;
		const d = Math.hypot(dx, dz);
		if (d < 0.02) {
			const w = rnd() * Math.PI * 2;
			dx = Math.cos(w);
			dz = Math.sin(w);
		} else {
			dx /= d;
			dz /= d;
		}
		const out = spread * half * (0.4 + 0.6 * rnd());
		// The piece turned about its own middle, then moved: its middle to the new spot.
		const turned = boundsOf([cx, cy, cz], r).min;
		const low = boundsOf(p, r).min[1]!;
		const tx = cx + dx * out - turned[0]!;
		const tz = cz + dz * out - turned[2]!;
		const ty = -low;
		// Column-major.
		return [
			r[0],
			r[3],
			r[6],
			0,
			r[1],
			r[4],
			r[7],
			0,
			r[2],
			r[5],
			r[8],
			0,
			tx,
			ty,
			tz,
			1
		] as unknown as mat4;
	});
}

/** A piece's vertices under one of `scatterPlan`'s matrices. */
export function applyTo(p: PieceShape, m: mat4): Float32Array {
	const out = new Float32Array(p.length);
	for (let i = 0; i < p.length; i += 3) {
		const x = p[i]!,
			y = p[i + 1]!,
			z = p[i + 2]!;
		for (let k = 0; k < 3; k++) out[i + k] = m[k]! * x + m[4 + k]! * y + m[8 + k]! * z + m[12 + k]!;
	}
	return out;
}

/** A face this near the ground (metres), facing down, is one a piece lies on. */
const RESTING = 0.004;

/**
 * The triangles of `indices` but those a laid piece rests on: every corner on
 * the ground and the face turned down. Nobody sees them, and they are a good
 * share of a fractured prop's triangles.
 */
export function restingFree(
	positions: ArrayLike<number>,
	indices: ArrayLike<number>
): Uint32Array<ArrayBuffer> {
	const kept: number[] = [];
	for (let t = 0; t < indices.length; t += 3) {
		const [a, b, c] = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
		const ay = positions[a * 3 + 1]!,
			by = positions[b * 3 + 1]!,
			cy = positions[c * 3 + 1]!;
		if (Math.max(ay, by, cy) <= RESTING) {
			const ux = positions[b * 3]! - positions[a * 3]!,
				uz = positions[b * 3 + 2]! - positions[a * 3 + 2]!;
			const vx = positions[c * 3]! - positions[a * 3]!,
				vz = positions[c * 3 + 2]! - positions[a * 3 + 2]!;
			// The normal's y: (u x v).y = uz*vx - ux*vz; below zero, it faces down.
			if (uz * vx - ux * vz < 0) continue;
		}
		kept.push(a, b, c);
	}
	return Uint32Array.from(kept);
}
