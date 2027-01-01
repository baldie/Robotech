// How a dust cloth lies over a parked jet (#4362, ./hangarView): a square grid of it,
// pulled tight over the boxes core has the jet solid as and let hang to the floor round
// them. Worked out once, as a stretched skin settles: every corner no lower than what is
// under it, and otherwise half way between its neighbours. Then a few ways of moving it:
// stirred, tugged, and dragged off over the nose into a heap.
//
// Plain sums on plain arrays, in the jet's own frame: x to its right, z out past its nose.
import type { HangarBox } from '../../core/earth/alphaHangar';
import { clamp, smoothstep } from '../../core/math';
import { seeded } from '../../core/breach/random';

/** Metres. A guess (taste:materials), not yet seen by David. */
const CLOTH = {
	/** The grid's squares; how far out from the jet its hem comes down, and how much the hem wanders. */
	cell: 0.3,
	hem: 0.5,
	wander: 0.14,
	/** It lies this far off what it lies on. */
	off: 0.1,
	/** How much it sags between two things that hold it up (m a square), and the rounds of settling. */
	sag: 0.006,
	rounds: 160,
	/** How deep its folds are. */
	fold: 0.07
} as const;

export interface Cloth {
	/** Corners across and along, and each one's place and height, row by row along z. */
	readonly nx: number;
	readonly nz: number;
	readonly x: Float32Array;
	readonly z: Float32Array;
	readonly y: Float32Array;
	/** Its squares that are cloth, by their first corner: none out on the bare floor. */
	readonly cells: readonly number[];
	/** How high it lies at (x, z): 0 off it. */
	top(x: number, z: number): number;
}

export function layCloth(over: readonly HangarBox[], seed: number): Cloth {
	const { cell, hem, wander, off, sag, rounds, fold } = CLOTH;
	const pad = hem + wander + 2 * cell;
	const edge = (pick: (b: HangarBox) => number, most: typeof Math.max) => most(...over.map(pick));
	const x0 = edge((b) => b.right[0], Math.min) - pad;
	const z0 = edge((b) => b.out[0], Math.min) - pad;
	const nx = Math.ceil((edge((b) => b.right[1], Math.max) + pad - x0) / cell) + 1;
	const nz = Math.ceil((edge((b) => b.out[1], Math.max) + pad - z0) / cell) + 1;
	const n = nx * nz;
	const [x, y, z] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
	const held = new Float32Array(n);
	const hung = new Uint8Array(n);
	/** The way to the nearest of what it lies on, and how far its hem comes down from that. */
	const near = new Float32Array(n * 3);
	const rnd = seeded(seed);
	const phase = [rnd() * 6, rnd() * 6, rnd() * 6] as const;
	for (let k = 0; k < n; k++) {
		const px = (x[k] = x0 + (k % nx) * cell);
		const pz = (z[k] = z0 + Math.floor(k / nx) * cell);
		// The hem wanders in and out, as its folds fall.
		const way = Math.atan2(px, pz + 0.3 * px);
		const reach = hem + wander * Math.sin(way * 23 + phase[0]) * Math.sin(way * 7 + phase[1]);
		let least = Infinity;
		for (const { right, up, out } of over) {
			const dx = Math.max(right[0] - px, 0, px - right[1]);
			const dz = Math.max(out[0] - pz, 0, pz - out[1]);
			const d = Math.hypot(dx, dz);
			// From half a square out, so no edge of it comes through between two corners.
			if (d <= cell / 2) held[k] = Math.max(held[k]!, up[1] + off);
			if (d >= least) continue;
			least = d;
			near.set([px < right[0] ? dx : -dx, pz < out[0] ? dz : -dz, reach], k * 3);
		}
		if (least <= reach) hung[k] = 1;
		y[k] = held[k]!;
	}
	for (let r = 0; r < rounds; r++)
		for (let k = 0; k < n; k++) {
			if (!hung[k]) continue;
			const mean = (y[k - 1]! + y[k + 1]! + y[k - nx]! + y[k + nx]!) / 4;
			y[k] = Math.max(held[k]!, mean - sag);
		}
	// Folds, deepest where it hangs steepest.
	const flat = y.slice();
	for (let k = 0; k < n; k++) {
		if (!hung[k]) continue;
		const slope = Math.hypot(flat[k + 1]! - flat[k - 1]!, flat[k + nx]! - flat[k - nx]!);
		const wave = Math.sin(x[k]! * 3.1 + z[k]! * 2.3 + phase[2]) * Math.sin(z[k]! * 4.3 - x[k]!);
		y[k] = Math.max(0.02, flat[k]! + fold * wave * clamp(0.25 + slope, 0, 1));
	}
	const cells: number[] = [];
	for (let j = 0; j < nz - 1; j++)
		for (let i = 0; i < nx - 1; i++) {
			const k = j * nx + i;
			if (hung[k] || hung[k + 1] || hung[k + nx] || hung[k + nx + 1]) cells.push(k);
		}
	// Its hem runs true: a corner out past it is brought in to it, on the floor.
	for (let k = 0; k < n; k++) {
		const [dx, dz, reach] = [near[k * 3]!, near[k * 3 + 1]!, near[k * 3 + 2]!];
		const d = Math.hypot(dx, dz);
		if (hung[k] || d <= reach) continue;
		x[k]! += dx * (1 - reach / d);
		z[k]! += dz * (1 - reach / d);
		y[k] = 0.02;
	}
	return {
		nx,
		nz,
		x,
		z,
		y,
		cells,
		top(px, pz) {
			const [u, v] = [(px - x0) / cell, (pz - z0) / cell];
			if (u < 0 || v < 0 || u >= nx - 1 || v >= nz - 1) return 0;
			const [i, j] = [Math.floor(u), Math.floor(v)];
			const [a, b] = [u - i, v - j];
			const at = (p: number, q: number) => y[(j + q) * nx + i + p]!;
			return (
				(at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b
			);
		}
	};
}

/** How a cloth is moving: `drag` of the way off (0 to 1), `tug` at its nose (0 to 1), and how far into a `stir` it is (0 to 1; 1 is still). */
export interface ClothMove {
	readonly drag?: number;
	readonly tug?: number;
	readonly stir?: number;
}

/** Where corner `k` of `c` is as it moves, into `to` from `i`. Still, it is where it lies. */
export function clothAt(c: Cloth, k: number, move: ClothMove, to: Float32Array, i: number): void {
	const { drag = 0, tug = 0, stir = 1 } = move;
	let [x, y, z] = [c.x[k]!, c.y[k]!, c.z[k]!];
	if (stir < 1) {
		// A ripple that runs up it and dies.
		const swell = (1 - stir) ** 2 * Math.min(1, stir * 8);
		const wave = Math.sin(x * 1.7 + z * 1.1 - stir * 16);
		y = Math.max(0.02, y + 0.16 * swell * wave * Math.min(1, y));
		x += 0.1 * swell * wave;
	}
	if (tug > 0) {
		const near = smoothstep(-2, 5, z);
		z += 0.35 * tug * near;
		y = Math.max(0.02, y - 0.12 * tug * near * Math.min(1, y));
	}
	if (drag > 0) {
		const nose = c.z[c.z.length - 1]!;
		const back = (nose - z) / (nose - c.z[0]!);
		// The nose's goes first, and the tail's comes last and fastest.
		const own = smoothstep(0, 1, clamp(drag * 1.75 - back * 0.75, 0, 1));
		const heap = {
			x: x * 0.5 + 0.35 * Math.sin(z * 1.3),
			z: nose - 2 + (1 - back) * 1.9 + 0.3 * Math.sin(x * 2.1)
		};
		x += (heap.x - x) * own;
		z += (heap.z - z) * own;
		const lies =
			0.05 + 0.3 * Math.abs(Math.sin(c.x[k]! * 1.9 + c.z[k]! * 2.3) * Math.cos(c.x[k]! * 0.7));
		/** What is under it here, or just behind: a nose comes through no fold. */
		const over = Math.max(c.top(x, z), c.top(x, z - 0.45), c.top(x, z - 0.9) - 0.1);
		// It slides over what is under it until it is past the nose.
		y = own === 0 ? y : Math.max(lies, Math.max(y * (1 - own), over + 0.25) * (1 - own ** 4));
	}
	to[i] = x;
	to[i + 1] = y;
	to[i + 2] = z;
}
