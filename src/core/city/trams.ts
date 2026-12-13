/**
 * The trams (#1016): a train on each of the line's two tracks, shuttling
 * between the end stations, the second always running the other way; at each
 * station it arrives, its doors open by themselves onto the island platform,
 * and after a dwell they close and it departs, speeding up and slowing down
 * smoothly (no step in speed or in acceleration).
 *
 * Each train is a moving solid (core/world/movers): its cars' floors, walls,
 * ends, roofs and door leaves are boxes that move with it, so the pilot walks
 * in and out of a car like any other geometry, stands on its floor and is
 * carried with it, and a closed door is a wall while an open one is not.
 *
 * A train's time is the run's clock less what its doors have been held
 * (`held`, ms): a pilot in a doorway as the doors close makes them open again
 * and wait (`holdTrams`), never trap or push them, and that train runs that
 * much later from then on. The same clock and the same holds are the same
 * place, so the run, the draw and the tests all agree. Engine-free.
 *
 * Pacing guesses (Taste.md): the dwell, the door times, the top speed and
 * the ramps.
 */
import type { Box } from '../collision/proxy';
import { LAYER } from '../world/layers';
import type { Cabin, MoverFrame, MovingSolid } from '../world/movers';
import type { Vec3 } from '../math';
import {
	PLATFORM_EDGE,
	platformTop,
	TRACKS,
	trackSide,
	trackZ,
	TRAIN_LENGTH,
	TRAM,
	type Track,
	type Tram
} from './levels';

/**
 * The doors through a dwell (#1016), in seconds from the train's arrival:
 * they start to open at `openAt`, take `travel` to open or shut, start to
 * close at `closeAt`, and the train departs at TRAM.dwell, its doors shut.
 */
export const TRAM_DOORS = {
	openAt: 0.8,
	travel: 1.4,
	closeAt: 6.6
} as const;

/**
 * A car's insides and doors (#1016), along the car from its ends and across
 * from its middle (m). The ends are rounded (the draw's `nose`), so the end
 * walls stand `end` in from the car's ends.
 */
export const TRAM_CAR = {
	/** The end walls' inner faces, in from each end of the car. */
	end: 1.1,
	/** The side and end walls' thickness. */
	wall: 0.12,
	/** The roof's thickness, under the car's top. */
	roof: 0.25,
	/** Two doors a side, their middles this far along from the car's middle; each this wide and tall. */
	doors: [-3.75, 3.75],
	door: { width: 1.4, height: 2.1 },
	/** The step plate under each door, out from the car's side over the island's edge. */
	sill: 0.4
} as const;

/**
 * A car's furnishings (#1088), in metres: longitudinal benches along both
 * walls, as on a Japanese city tram, broken at the doorways; grab poles at
 * each bench's end by a doorway and one mid-bench; two overhead rails along
 * the aisle, with straps hanging over the benches; two rows of lights in the
 * ceiling; a strip of ad cards over the windows and a route map over each
 * door; and at the train's two outer ends, the driver's console across the
 * cab. Across from the track's middle, up from the floor. Silhouette guesses
 * (Taste.md).
 */
export const TRAM_FIT = {
	/**
	 * The benches' seat top, depth out from the wall's inner face, and their
	 * back's top and thickness. The top is over the pilot's step (0.45 m), so a
	 * bench is a bench brushed past in the aisle, not a ledge to step onto.
	 */
	seat: { top: 0.47, depth: 0.48, back: 0.9, backDepth: 0.1 },
	/** How far a bench stops short of a doorway's edge or an end wall. */
	clear: 0.15,
	/** A pole's square section, and its middle's distance out from a doorway's edge. */
	pole: { size: 0.05, inset: 0.1 },
	/** The rails' height and offset across from the middle; their section. */
	rail: { y: 1.95, z: 0.85, size: 0.035 },
	/** A strap: its band's length under the rail, its handle's size, the spacing between straps. */
	strap: { band: 0.22, handle: 0.09, every: 0.45 },
	/** The console's depth in from the end wall, height and half width across. */
	console: { depth: 0.55, height: 1.0, half: 0.9 },
	/** The ceiling's lights: offset across from the middle, width, each panel's length and the gap between. */
	light: { z: 0.55, width: 0.12, length: 1.1, gap: 0.7 },
	/** The ad strip over the windows: from and to, up from the floor. */
	ads: { y0: 2.18, y1: 2.52 }
} as const;

/** What a fitting is: solid (benches, poles, the console) or only drawn. */
export type FittingKind =
	| 'seat'
	| 'back'
	| 'pole'
	| 'rail'
	| 'hanger'
	| 'band'
	| 'handle'
	| 'console'
	| 'light'
	| 'ad'
	| 'map';

/** One fitting (#1088): a box in its car's frame, x along from the car's middle, y up from the floor, z across from the track's middle. */
export interface Fitting {
	readonly kind: FittingKind;
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z0: number;
	readonly z1: number;
}

/** The fittings a pilot meets: the benches, the poles and the console. */
export const SOLID_FITTINGS: ReadonlySet<FittingKind> = new Set(['seat', 'pole', 'console']);

/**
 * The cabin as drawn (#1088), across from the track's middle and up from the
 * floor: the side walls' inner face, and the ceiling. The fittings stand
 * against these, so the draw and the solids agree.
 */
export const CABIN = {
	inner: TRAM.car.width / 2 - 0.16,
	ceiling: TRAM.car.height - 0.3 - TRAM.floor
} as const;

/**
 * Car `index`'s fittings (#1088), in its own frame (see `Fitting`). The first
 * car has its cab at its -x end, the last at its +x end; between them the
 * cars are the same.
 */
export function carFittings(index: number): Fitting[] {
	const { inner, ceiling } = CABIN;
	const out: Fitting[] = [];
	const add = (
		kind: FittingKind,
		x0: number,
		x1: number,
		y0: number,
		y1: number,
		z0: number,
		z1: number
	) => out.push({ kind, x0, x1, y0, y1, z0, z1 });
	const { seat, clear, pole, rail, strap } = TRAM_FIT;
	const half = TRAM.car.length / 2 - TRAM_CAR.end;
	const door = TRAM_CAR.door.width / 2;
	const doors = TRAM_CAR.doors
		.map((d) => [d - door, d + door] as const)
		.sort((p, q) => p[0] - q[0]);
	// The stretches of wall between the end walls and the doorways, each a bench.
	const benches: [number, number][] = [];
	let from = -half;
	for (const [d0, d1] of doors) {
		benches.push([from + clear, d0 - clear]);
		from = d1;
	}
	benches.push([from + clear, half - clear]);
	const front = inner - seat.depth;
	const p = pole.size / 2;
	for (const s of [-1, 1] as const) {
		const lo = (a: number, b: number) => Math.min(s * a, s * b);
		const hi = (a: number, b: number) => Math.max(s * a, s * b);
		for (const [b0, b1] of benches) {
			add('seat', b0, b1, 0, seat.top, lo(front, inner), hi(front, inner));
			add(
				'back',
				b0,
				b1,
				seat.top,
				seat.back,
				lo(inner - seat.backDepth, inner),
				hi(inner - seat.backDepth, inner)
			);
		}
		// A pole either side of each doorway, floor to ceiling, at the seats' front edge;
		// one more mid-bench, in the long stretch between the doors.
		const zp = front - p;
		const poles = [...doors.flatMap(([d0, d1]) => [d0 - pole.inset, d1 + pole.inset]), 0];
		for (const x of poles)
			add('pole', x - p, x + p, 0, ceiling, lo(zp - p, zp + p), hi(zp - p, zp + p));
		// The rail along the aisle, its hangers to the ceiling, and its straps over the benches.
		const r = rail.size / 2;
		const zr = rail.z;
		add(
			'rail',
			-half + 0.2,
			half - 0.2,
			rail.y - r,
			rail.y + r,
			lo(zr - r, zr + r),
			hi(zr - r, zr + r)
		);
		for (const x of [-half + 0.6, 0, half - 0.6])
			add('hanger', x - r, x + r, rail.y + r, ceiling, lo(zr - r, zr + r), hi(zr - r, zr + r));
		for (const [b0, b1] of benches) {
			const n = Math.max(1, Math.floor((b1 - b0) / strap.every));
			const step = (b1 - b0) / n;
			for (let i = 0; i < n; i++) {
				const x = b0 + step * (i + 0.5);
				const top = rail.y - r;
				const t = 0.012;
				add('band', x - t, x + t, top - strap.band, top, lo(zr - t, zr + t), hi(zr - t, zr + t));
				const h = strap.handle / 2;
				add(
					'handle',
					x - h,
					x + h,
					top - strap.band - strap.handle,
					top - strap.band,
					lo(zr - t, zr + t),
					hi(zr - t, zr + t)
				);
			}
		}
		// The ceiling's lights on this side of the middle: a row of tube panels.
		const { light } = TRAM_FIT;
		const lz0 = lo(light.z - light.width / 2, light.z + light.width / 2),
			lz1 = hi(light.z - light.width / 2, light.z + light.width / 2);
		const run = 2 * half - 0.6;
		const lamps = Math.max(1, Math.floor((run + light.gap) / (light.length + light.gap)));
		const lead = -half + 0.3 + (run - lamps * light.length - (lamps - 1) * light.gap) / 2;
		for (let i = 0; i < lamps; i++) {
			const x = lead + i * (light.length + light.gap);
			add('light', x, x + light.length, ceiling - 0.03, ceiling, lz0, lz1);
		}
		// Ad cards over each bench's windows, a route map over each door: flat on the wall.
		const { ads } = TRAM_FIT;
		const face = inner - 0.01;
		for (const [b0, b1] of benches) {
			const n = Math.max(1, Math.round((b1 - b0) / 0.9));
			const w = (b1 - b0) / n;
			for (let i = 0; i < n; i++)
				add(
					'ad',
					b0 + w * i + 0.04,
					b0 + w * (i + 1) - 0.04,
					ads.y0,
					ads.y1,
					lo(face, inner),
					hi(face, inner)
				);
		}
		for (const [d0, d1] of doors)
			add('map', d0 + 0.1, d1 - 0.1, ads.y0, ads.y1, lo(face, inner), hi(face, inner));
	}
	// The driver's console across the cab, at the train's outer ends.
	const { console: desk } = TRAM_FIT;
	const cabs: number[] = [];
	if (index === 0) cabs.push(-1);
	if (index === TRAM.cars - 1) cabs.push(1);
	for (const e of cabs) {
		const x0 = e * half,
			x1 = e * (half - desk.depth);
		add('console', Math.min(x0, x1), Math.max(x0, x1), 0, desk.height, -desk.half, desk.half);
	}
	return out;
}

/** Car `index`'s solid fittings, worked out once: every fixed step asks for them twice a car. */
const solidCache = new Map<number, readonly Fitting[]>();
function solidFittings(index: number): readonly Fitting[] {
	let fits = solidCache.get(index);
	if (!fits) {
		fits = carFittings(index).filter((f) => SOLID_FITTINGS.has(f.kind));
		solidCache.set(index, fits);
	}
	return fits;
}

/** A train `seconds` into its time (#1016). */
export interface TramState {
	/** Its middle along the line. */
	readonly x: number;
	/** Its speed along x (m/s, signed) and its acceleration (m/s^2). */
	readonly v: number;
	readonly a: number;
	/** The station it waits at, or -1 running. */
	readonly stop: number;
	/** Seconds into its wait at `stop`; -1 running. */
	readonly dwell: number;
	/** How open its doors are, 0 shut .. 1 open. */
	readonly doors: number;
}

/** The ramp's length (s): from rest to the top speed, its acceleration a half sine peaking at TRAM.accel. */
const rampTime = () => (TRAM.speed * Math.PI) / (2 * TRAM.accel);

/** Seconds to run `d` metres from rest to rest. */
export function runTime(d: number): number {
	const tu = rampTime();
	const reach = TRAM.speed * tu;
	return d >= reach ? 2 * tu + (d - reach) / TRAM.speed : 2 * tu;
}

/**
 * Metres covered `t` seconds into a run of `d` metres, with the speed and the
 * acceleration then. Each ramp eases the speed up (or down) as a raised
 * cosine, so the acceleration starts and ends at nothing: on a run too short
 * to reach the top speed, the ramps keep their length and peak lower.
 */
export function runAt(d: number, t: number): { x: number; v: number; a: number } {
	const tu = rampTime();
	const total = runTime(d);
	if (t <= 0) return { x: 0, v: 0, a: 0 };
	if (t >= total) return { x: d, v: 0, a: 0 };
	const top = Math.min(TRAM.speed, d / tu);
	const w = Math.PI / tu;
	const up = (s: number) => ({
		x: (top / 2) * (s - Math.sin(w * s) / w),
		v: (top / 2) * (1 - Math.cos(w * s)),
		a: (top / 2) * w * Math.sin(w * s)
	});
	if (t <= tu) return up(t);
	if (t <= total - tu) return { x: (top * tu) / 2 + top * (t - tu), v: top, a: 0 };
	const r = up(total - t);
	return { x: d - r.x, v: r.v, a: -r.a };
}

/** How open the doors are `u` seconds into a dwell. */
export function doorsAt(u: number): number {
	const { openAt, travel, closeAt } = TRAM_DOORS;
	const ease = (k: number) => {
		const c = Math.min(1, Math.max(0, k));
		return c * c * (3 - 2 * c);
	};
	if (u < openAt) return 0;
	if (u < closeAt) return ease((u - openAt) / travel);
	return 1 - ease((u - closeAt) / travel);
}

/** The order the stops come in, there and back: 0, 1, ..., n-1, n-2, ..., 1. */
function legsOf(tram: Tram) {
	const stops = tram.stations.map((s) => (s.x0 + s.x1) / 2);
	const order = [...stops.keys(), ...[...stops.keys()].slice(1, -1).reverse()];
	const legs = order.map((from, i) => ({ from, to: order[(i + 1) % order.length]! }));
	const length = (l: { from: number; to: number }) => stops[l.to]! - stops[l.from]!;
	const time = (l: { from: number; to: number }) => TRAM.dwell + runTime(Math.abs(length(l)));
	const cycle = legs.reduce((t, l) => t + time(l), 0);
	return { stops, legs, length, time, cycle };
}

/** The time a train on `track` is offset by: the second runs half a round behind, so the other way. */
export function trackOffset(tram: Tram, track: Track): number {
	return track === 0 ? 0 : legsOf(tram).cycle / 2;
}

/**
 * Where the train on `track` is `seconds` into the run, its doors held
 * `heldMs` so far (#1016): waiting at a station (its doors through their
 * dwell), or running to the next.
 */
export function tramState(tram: Tram, track: Track, seconds: number, heldMs = 0): TramState {
	const { stops, legs, length, time, cycle } = legsOf(tram);
	if (stops.length < 2) {
		const x = stops[0] ?? (tram.x0 + tram.x1) / 2;
		return { x, v: 0, a: 0, stop: stops.length - 1, dwell: -1, doors: 0 };
	}
	const local = seconds - heldMs / 1000 + trackOffset(tram, track);
	let t = ((local % cycle) + cycle) % cycle;
	for (const l of legs) {
		const span = time(l);
		if (t >= span) {
			t -= span;
			continue;
		}
		const from = stops[l.from]!;
		if (t < TRAM.dwell) return { x: from, v: 0, a: 0, stop: l.from, dwell: t, doors: doorsAt(t) };
		const d = length(l);
		const s = Math.sign(d);
		const r = runAt(Math.abs(d), t - TRAM.dwell);
		return { x: from + s * r.x, v: s * r.v, a: s * r.a, stop: -1, dwell: -1, doors: 0 };
	}
	return { x: stops[0]!, v: 0, a: 0, stop: 0, dwell: 0, doors: 0 };
}

/** What a train did between two of its states: arrived at a station, or began to leave it. */
export function tramEvent(was: TramState, now: TramState): 'arrive' | 'depart' | null {
	if (was.stop < 0 && now.stop >= 0) return 'arrive';
	const { closeAt } = TRAM_DOORS;
	if (now.stop >= 0 && was.stop === now.stop && was.dwell < closeAt && now.dwell >= closeAt)
		return 'depart';
	return null;
}

/** Each car's span along x from its train's middle. */
export function carSpans(): { a: number; b: number }[] {
	const out: { a: number; b: number }[] = [];
	let a = -TRAIN_LENGTH / 2;
	for (let i = 0; i < TRAM.cars; i++) {
		out.push({ a, b: a + TRAM.car.length });
		a += TRAM.car.length + TRAM.car.gap;
	}
	return out;
}

/** The side of its car a track's doors open on: toward the island, between the tracks. */
export const doorSide = (k: Track): 1 | -1 => (trackSide(k) > 0 ? -1 : 1);

/** Each door's span along x from its train's middle, car by car. */
export function doorSpans(): { a: number; b: number }[] {
	const half = TRAM_CAR.door.width / 2;
	return carSpans().flatMap((c) =>
		TRAM_CAR.doors.map((at) => {
			const m = (c.a + c.b) / 2 + at;
			return { a: m - half, b: m + half };
		})
	);
}

/** The trains' door holds, one per track (ms), none yet. */
export const NO_HOLDS: readonly [number, number] = [0, 0];

/** How near (m) a doorway a body must be to hold its doors: the pilot's width and a little. */
const DOORWAY_REACH = 0.4;

/** Whether `p` (soles) is in a doorway of the train on `track`, at its middle `x`. */
export function inDoorway(tram: Tram, track: Track, x: number, p: Vec3): boolean {
	const floor = platformTop(tram);
	if (p.y < floor - 0.6 || p.y > floor + TRAM_CAR.door.height) return false;
	const c = trackZ(tram, track);
	const w = TRAM.car.width / 2;
	const side = doorSide(track);
	// Across: from the island's edge to inside the wall, each grown by the reach.
	const z0 = c + side * (w - TRAM_CAR.wall - DOORWAY_REACH);
	const z1 = tram.z + trackSide(track) * (PLATFORM_EDGE - DOORWAY_REACH);
	if (p.z < Math.min(z0, z1) || p.z > Math.max(z0, z1)) return false;
	const along = p.x - x;
	return doorSpans().some((d) => along >= d.a - DOORWAY_REACH && along <= d.b + DOORWAY_REACH);
}

/**
 * The holds after a step to `seconds` (#1016): a train whose doors are
 * closing, or shut but not yet gone, with a body in a doorway opens them
 * again, from as far shut as they had got, and waits its full open time
 * again before it closes them: its time is set back that far. Never past
 * the doors' opening, so nothing it does moves the train.
 */
export function holdTrams(
	tram: Tram,
	held: readonly [number, number],
	seconds: number,
	bodies: readonly Vec3[]
): readonly [number, number] {
	let out = held;
	for (const k of TRACKS) {
		const s = tramState(tram, k, seconds, held[k]);
		if (s.stop < 0 || s.dwell < TRAM_DOORS.closeAt) continue;
		if (!bodies.some((p) => inDoorway(tram, k, s.x, p))) continue;
		const { openAt, travel, closeAt } = TRAM_DOORS;
		const shut = Math.min(1, (s.dwell - closeAt) / travel);
		const back = openAt + (1 - shut) * travel;
		const next = [...out] as [number, number];
		next[k] = held[k] + (s.dwell - back) * 1000;
		out = next;
	}
	return out;
}

/** An upright box from its extents. */
function span(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box {
	return {
		center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
		half: { x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 },
		orientation: { x: 0, y: 0, z: 0, w: 1 }
	};
}

const SOLID = LAYER.STRUCTURE | LAYER.MOVING;
const FLOOR = LAYER.STRUCTURE | LAYER.DECK | LAYER.MOVING;

/**
 * One train's solids (#1016) with its middle at `x` and its doors `doors`
 * open: each car's floor and roof (which carry what stands on them), its
 * ends, its sides with the doorways cut through, the leaves in them (each
 * slid back into its wall as far as the doors are open), and a step plate
 * under each doorway on the island's side, out over the platform's edge, so
 * a foot never meets the gap.
 */
export function trainSolids(tram: Tram, track: Track, x: number, doors: number): MovingSolid[] {
	const out: MovingSolid[] = [];
	const add = (box: Box, layers: number, carries: boolean) =>
		out.push({ box, layers, carries, mover: track });
	const c = trackZ(tram, track);
	const w = TRAM.car.width / 2;
	const { wall, end, roof, door, sill } = TRAM_CAR;
	const floor = platformTop(tram);
	const top = tram.y + TRAM.car.height;
	const ceiling = top - roof;
	const head = floor + door.height;
	const side = doorSide(track);
	const half = door.width / 2;
	for (const [index, car] of carSpans().entries()) {
		const a = x + car.a,
			b = x + car.b;
		const mid = (a + b) / 2;
		// The benches, poles and console (#1088): the benches and console carry
		// what stands on them, as the floor does; the poles are only in the way.
		for (const f of solidFittings(index)) {
			const box = span(mid + f.x0, mid + f.x1, floor + f.y0, floor + f.y1, c + f.z0, c + f.z1);
			if (f.kind === 'pole') add(box, SOLID, false);
			else add(box, FLOOR, true);
		}
		// The floor, out under the walls; the roof, standing on which carries too.
		add(span(a + end - wall, b - end + wall, floor - 0.4, floor, c - w, c + w), FLOOR, true);
		add(span(a + end - wall, b - end + wall, ceiling, top, c - w, c + w), FLOOR, true);
		// The ends, inside the rounded noses.
		add(span(a + end - wall, a + end, floor, ceiling, c - w, c + w), SOLID, false);
		add(span(b - end, b - end + wall, floor, ceiling, c - w, c + w), SOLID, false);
		for (const s of [-1, 1] as const) {
			const z0 = s > 0 ? c + w - wall : c - w,
				z1 = s > 0 ? c + w : c - w + wall;
			// Between and beyond the doorways, full height; over them, the lintels.
			const cuts = TRAM_CAR.doors.map((d) => [mid + d - half, mid + d + half] as const);
			let from = a + end;
			for (const [d0, d1] of cuts) {
				add(span(from, d0, floor, ceiling, z0, z1), SOLID, false);
				add(span(d0, d1, head, ceiling, z0, z1), SOLID, false);
				from = d1;
			}
			add(span(from, b - end, floor, ceiling, z0, z1), SOLID, false);
			// The leaves: the far side's always shut; the island side's as open as the doors.
			const shut = s === side ? 1 - doors : 1;
			const leaf = half * shut;
			for (const [d0, d1] of cuts) {
				if (leaf < 0.01) continue;
				add(span(d0, d0 + leaf, floor, head, z0, z1), SOLID, false);
				add(span(d1 - leaf, d1, floor, head, z0, z1), SOLID, false);
			}
			// The step plate, level with the floor, over the island's edge.
			if (s === side)
				for (const [d0, d1] of cuts) {
					const p = s > 0 ? c + w : c - w;
					const q = p + s * sill;
					add(span(d0, d1, floor - 0.3, floor, Math.min(p, q), Math.max(p, q)), FLOOR, false);
				}
		}
	}
	return out;
}

/**
 * One train's cabins (#1137) with its middle at `x`: each car's room, from
 * its floor's top to its roof's underside, between the inner faces of its
 * ends and sides, the same spans `trainSolids` builds its walls on.
 */
export function trainCabins(tram: Tram, track: Track, x: number): Cabin[] {
	const c = trackZ(tram, track);
	const w = TRAM.car.width / 2 - TRAM_CAR.wall;
	const floor = platformTop(tram);
	const ceiling = tram.y + TRAM.car.height - TRAM_CAR.roof;
	return carSpans().map((car) => ({
		box: span(x + car.a + TRAM_CAR.end, x + car.b - TRAM_CAR.end, floor, ceiling, c - w, c + w),
		mover: track
	}));
}

/** The trains' places, solids and cabins `seconds` into the run, their doors held `held` (#1016). */
export function tramFrame(
	tram: Tram,
	seconds: number,
	held: readonly [number, number] = NO_HOLDS
): MoverFrame {
	const states = TRACKS.map((k) => tramState(tram, k, seconds, held[k]));
	return {
		at: states.map((s) => ({ x: s.x, y: 0, z: 0 })),
		solids: TRACKS.flatMap((k) => trainSolids(tram, k, states[k]!.x, states[k]!.doors)),
		cabins: TRACKS.flatMap((k) => trainCabins(tram, k, states[k]!.x))
	};
}
