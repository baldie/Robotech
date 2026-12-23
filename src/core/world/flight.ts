/**
 * A flight of stairs (#533, #992): one kind of thing wherever it stands, a
 * building's stair, the steps up to a terrace or a deck, a road ramp's
 * staircase, a tunnel mouth's. Whatever its steps look like and whatever the
 * other bodies collide with, what a pilot's feet stand on is one smooth walk
 * surface, `walkSurface`: a ramp from half a tread before the foot, through
 * the risers' middles, up to the head, in slices `SLICE` high. A pilot climbs
 * it a few centimetres a step, not a riser at a jolt, up and down alike.
 *
 * Engine-free: plain boxes the on-foot pilot (core/onfoot/pilot) stands on.
 */
import { box, type Box } from '../collision/proxy';

type XZ = readonly [number, number];

export interface Flight {
	/** Centre of the foot (the first riser) and of the head (the last riser), on plan. */
	readonly from: XZ;
	readonly to: XZ;
	readonly width: number;
	/** The floor at the foot and the head. */
	readonly y0: number;
	readonly y1: number;
	/** Risers. */
	readonly steps: number;
	/**
	 * Its steps are slabs this thick, open underneath (a tram stair's, #932):
	 * its walk surface is too. Absent, it is solid down to under its foot.
	 */
	readonly slab?: number;
	/**
	 * Drawn as one smooth slope, foot to head, over its steps (a road ramp, a
	 * tunnel's mouth; #2676): its walk surface is that slope, with no half tread
	 * before the foot, which stood whoever was on it 13 to 25 cm over the road.
	 */
	readonly smooth?: true;
}

/** How high one slice of a flight's walking surface rises (#533): fine enough to climb as a ramp. */
export const SLICE = 0.04;

/** One tread's run: the risers are `steps - 1` treads apart, foot to head. */
export function treadOf(f: Flight): number {
	return Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]) / Math.max(1, f.steps - 1);
}

/** Where the walk surface starts, before the foot (m along the flight): half a tread, or at a smooth one's foot. */
export const leadOf = (f: Flight) => (f.smooth ? 0 : treadOf(f) / 2);

/**
 * The walk surface's height at `m` metres along the flight from its foot
 * riser, on its line (clamped to the floors past either end). What the slices
 * of `walkSurface` step round, within a slice.
 */
export function walkHeight(f: Flight, m: number): number {
	const run = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
	const m0 = -leadOf(f);
	const t = Math.min(1, Math.max(0, (m - m0) / (run - m0)));
	return f.y0 + (f.y1 - f.y0) * t;
}

/**
 * The flight's walk surface, as boxes: slices SLICE high from half a tread
 * before the foot up to the head, each solid from under the flight's lower
 * floor (`bottom`, 0.2 m under it unless given) up to its own top, or on a
 * flight of slabs, `slab` deep under its top. A pilot
 * stands within a riser of the tread drawn, and never more than a slice above
 * the line `walkHeight` draws.
 */
export function walkSurface(f: Flight, bottom = Math.min(f.y0, f.y1) - 0.2): Box[] {
	const dx = f.to[0] - f.from[0],
		dz = f.to[1] - f.from[1];
	const run = Math.hypot(dx, dz);
	const dir: XZ = [dx / run, dz / run];
	const side: XZ = [-dir[1], dir[0]];
	const at = (m: number, s: number): XZ => [
		f.from[0] + dir[0] * m + side[0] * s,
		f.from[1] + dir[1] * m + side[1] * s
	];
	// Every flight so far runs along x or z: each slice is an upright box.
	const rectBox = (m0: number, m1: number, y0: number, y1: number): Box => {
		const p = at(m0, -f.width / 2),
			q = at(m1, f.width / 2);
		const x0 = Math.min(p[0], q[0]),
			x1 = Math.max(p[0], q[0]),
			z0 = Math.min(p[1], q[1]),
			z1 = Math.max(p[1], q[1]);
		return box(
			{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
			{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
		);
	};
	const out: Box[] = [];
	const n = Math.max(1, Math.ceil(Math.abs(f.y1 - f.y0) / SLICE));
	// From the floor half a tread before the foot, where the line through the risers'
	// middles starts, to the head's edge at the top: the floor above begins there.
	const m0 = -leadOf(f),
		m1 = run;
	for (let i = 0; i < n; i++) {
		// A smooth one's first slice is level with the road at its foot, its last with the floor at its head.
		const k = f.smooth && n > 1 ? i / (n - 1) : (i + 0.5) / n;
		const top = f.y0 + (f.y1 - f.y0) * k;
		out.push(
			rectBox(
				m0 + ((m1 - m0) * i) / n,
				m0 + ((m1 - m0) * (i + 1)) / n,
				f.slab === undefined ? bottom : Math.max(bottom, top - f.slab),
				top
			)
		);
	}
	return out;
}

/**
 * A flight filling an upright rect, climbing along one axis (`high`: the end
 * that is up) in `steps` equal steps from `y0` to `y1`, each step a tread
 * of the rect's length over `steps`, the last one level with the top: the
 * outdoor flights' and ramps' shape (core/world/structure `steps`). `smooth`:
 * drawn as a slope over them, end to end of the rect.
 */
export function flightIn(
	r: { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number },
	high: 'x0' | 'x1' | 'z0' | 'z1',
	y0: number,
	y1: number,
	steps: number,
	smooth = false
): Flight {
	const alongX = high[0] === 'x';
	const up = high[1] === '1' ? 1 : -1;
	const a = alongX ? (up > 0 ? r.x0 : r.x1) : up > 0 ? r.z0 : r.z1;
	const length = alongX ? r.x1 - r.x0 : r.z1 - r.z0;
	// The last riser is a tread short of the top end: the last step is the top's level.
	const head = a + up * length * (smooth ? 1 : (steps - 1) / steps);
	const mid = alongX ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2;
	const width = alongX ? r.z1 - r.z0 : r.x1 - r.x0;
	const on = (s: number): XZ => (alongX ? [s, mid] : [mid, s]);
	const flight: Flight = { from: on(a), to: on(head), width, y0, y1, steps };
	return smooth ? { ...flight, smooth } : flight;
}
