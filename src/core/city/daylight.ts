/**
 * How much daylight reaches each spot of an abandoned house (#2892), by its
 * plan alone: with the power off for good, what comes in at the windows and
 * round the doors is all there is. A small grid a storey, 0 (the back of a
 * room with no window) to 1 (by the glass), for the view to shade the rooms,
 * what stands in them and the pilot by (render/city/daylightView).
 *
 * Two passes. Straight in: from each opening, by its size, the angle and the
 * distance, stopped by an inside wall and let through its doorways. Then what
 * the lit floor and walls give back, spread from spot to spot and never through
 * a wall, so a hall with no window is dim, not black.
 *
 * Drawn from, never played by: nothing in the sim reads it. Engine-free, and a
 * slice a `next()`, so a house is lit over a few frames.
 */
import type { Floor, Interior } from './interior';
import type { XZ } from './stairFrame';

export const DAYLIGHT = {
	/** The grid's step (m). */
	cell: 0.5,
	/** How strong an opening is, a square metre of it. Colour-lighting guesses, not yet seen by David. */
	strength: 0.85,
	/** A shut street door's share of an open window's: what comes in round it and as it opens. */
	door: 0.35,
	/** How far above the floor a hole in the roof lights it from (m). */
	overhead: 3,
	/** The share of its neighbours' light a spot takes, each round, and how many rounds. */
	bounce: 0.9,
	rounds: 28,
	/** How much of the spread light counts beside the straight. */
	spread: 0.65
} as const;

/** A house's daylight: `floors` grids of `w` by `h`, one after another, bytes 0 to 255. */
export interface Daylight {
	readonly x0: number;
	readonly z0: number;
	readonly w: number;
	readonly h: number;
	readonly floors: number;
	readonly data: Uint8Array;
}

interface Opening {
	readonly at: XZ;
	/** Into the room; null for a piece of open sky overhead (#2912). */
	readonly inward: XZ | null;
	readonly area: number;
}

/** A solid stretch of inside wall, its doorways left out. */
type Solid = readonly [XZ, XZ];

const lerp = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Do segments p-q and a-b cross? */
function cross(p: XZ, q: XZ, a: XZ, b: XZ): boolean {
	const side = (o: XZ, d: XZ, r: XZ) =>
		(d[0] - o[0]) * (r[1] - o[1]) - (d[1] - o[1]) * (r[0] - o[0]);
	return side(p, q, a) > 0 !== side(p, q, b) > 0 && side(a, b, p) > 0 !== side(a, b, q) > 0;
}

/** The openings of storey `f`; `sky`: its ceiling's hole is the roof's too (#2912), not a stair's. */
function openingsOf(f: Floor, sky: boolean): Opening[] {
	const out: Opening[] = [];
	if (sky && f.ceilingHole) {
		const { x0, x1, z0, z1 } = f.ceilingHole;
		const [nx, nz] = [Math.ceil((x1 - x0) / 2), Math.ceil((z1 - z0) / 2)];
		for (let n = 0; n < nx * nz; n++)
			out.push({
				at: [
					x0 + ((x1 - x0) * ((n % nx) + 0.5)) / nx,
					z0 + ((z1 - z0) * (Math.floor(n / nx) + 0.5)) / nz
				],
				inward: null,
				area: ((x1 - x0) * (z1 - z0)) / (nx * nz)
			});
	}
	for (const w of f.perimeter) {
		const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
		const add = (o: { u0: number; u1: number; y0: number; y1: number }, share: number) => {
			// A wide one as a few, so its light falls from all along it.
			const n = Math.max(1, Math.round((o.u1 - o.u0) / 1.5));
			for (let i = 0; i < n; i++)
				out.push({
					at: lerp(w.a, w.b, (o.u0 + ((o.u1 - o.u0) * (i + 0.5)) / n) / l),
					inward: [-w.out[0], -w.out[1]],
					area: (((o.u1 - o.u0) * (o.y1 - o.y0)) / n) * share
				});
		};
		for (const g of w.glass) add(g, 1);
		for (const d of w.doors) add(d, DAYLIGHT.door);
	}
	return out;
}

function solidsOf(f: Floor): Solid[] {
	return f.walls.flatMap((w) => {
		const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
		const out: Solid[] = [];
		let from = 0;
		for (const g of [...w.gaps].sort((p, q) => p.from - q.from)) {
			out.push([lerp(w.a, w.b, from / l), lerp(w.a, w.b, g.from / l)]);
			from = g.to;
		}
		out.push([lerp(w.a, w.b, from / l), w.b]);
		return out;
	});
}

/** The daylight in `inside`, a storey's row a slice; null for one with no floors. */
export function* daylightSteps(inside: Interior): Generator<void, Daylight | null, void> {
	const { floors } = inside;
	if (!floors.length) return null;
	const { cell } = DAYLIGHT;
	const all = floors.flatMap((f) => f.outline);
	const x0 = Math.min(...all.map((p) => p[0])),
		z0 = Math.min(...all.map((p) => p[1]));
	const w = Math.ceil((Math.max(...all.map((p) => p[0])) - x0) / cell),
		h = Math.ceil((Math.max(...all.map((p) => p[1])) - z0) / cell);
	const data = new Uint8Array(w * h * floors.length);
	for (let k = 0; k < floors.length; k++) {
		const openings = openingsOf(floors[k]!, k === floors.length - 1 && !inside.roof);
		const solids = solidsOf(floors[k]!);
		const centre = (i: number, j: number): XZ => [x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell];
		const open = (p: XZ, q: XZ) => !solids.some(([a, b]) => cross(p, q, a, b));
		const direct = new Float32Array(w * h);
		// Whether a spot's light passes to the next one along x, and along z.
		const east = new Uint8Array(w * h),
			north = new Uint8Array(w * h);
		for (let j = 0; j < h; j++) {
			for (let i = 0; i < w; i++) {
				const c = centre(i, j);
				let sum = 0;
				for (const o of openings) {
					const d: XZ = [c[0] - o.at[0], c[1] - o.at[1]];
					// In the wall's own depth, where a window's sides are: lit as just inside it.
					const deep = o.inward
						? Math.max(d[0] * o.inward[0] + d[1] * o.inward[1], 0.6)
						: DAYLIGHT.overhead;
					const r2 = d[0] * d[0] + d[1] * d[1] + (o.inward ? 0 : deep * deep);
					// Off the floor by as much as a window's middle: never brighter than beside the glass.
					const got =
						(DAYLIGHT.strength * o.area * deep) / Math.sqrt(Math.max(r2, deep * deep)) / (r2 + 4);
					if (got > 0.004 && open(o.at, c)) sum += got;
				}
				const n = i + j * w;
				// Never a wash of white, however much glass.
				direct[n] = 1 - Math.exp(-sum);
				east[n] = i + 1 < w && open(c, centre(i + 1, j)) ? 1 : 0;
				north[n] = j + 1 < h && open(c, centre(i, j + 1)) ? 1 : 0;
			}
			yield;
		}
		let spread = Float32Array.from(direct);
		for (let r = 0; r < DAYLIGHT.rounds; r++) {
			const next = new Float32Array(w * h);
			for (let j = 0; j < h; j++)
				for (let i = 0; i < w; i++) {
					const n = i + j * w;
					const from =
						(east[n] ? spread[n + 1]! : 0) +
						(i > 0 && east[n - 1] ? spread[n - 1]! : 0) +
						(north[n] ? spread[n + w]! : 0) +
						(j > 0 && north[n - w] ? spread[n - w]! : 0);
					next[n] = Math.max(direct[n]!, (DAYLIGHT.bounce * from) / 4);
				}
			spread = next;
			if (r % 7 === 6) yield;
		}
		for (let n = 0; n < w * h; n++) {
			const l = direct[n]! + DAYLIGHT.spread * (spread[n]! - direct[n]!);
			data[k * w * h + n] = Math.round(255 * Math.min(1, l));
		}
	}
	return { x0, z0, w, h, floors: floors.length, data };
}

/** `daylightSteps` drained: the same light. */
export function daylightIn(inside: Interior): Daylight | null {
	const steps = daylightSteps(inside);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
}

/** The light at (x, z) on storey `k`, 0 to 1, between the spots round it. */
export function daylightAt(d: Daylight, x: number, z: number, k: number): number {
	const f = Math.max(0, Math.min(d.floors - 1, k));
	const u = Math.max(0, Math.min(d.w - 1, (x - d.x0) / DAYLIGHT.cell - 0.5)),
		v = Math.max(0, Math.min(d.h - 1, (z - d.z0) / DAYLIGHT.cell - 0.5));
	const i = Math.min(d.w - 2, Math.floor(u)),
		j = Math.min(d.h - 2, Math.floor(v));
	const at = (a: number, b: number) => d.data[f * d.w * d.h + b * d.w + a]! / 255;
	const p = u - i,
		q = v - j;
	return (
		(at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) +
		(at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q
	);
}
