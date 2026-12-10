/**
 * The SDF-1's pinpoint barrier (#265): every 5 to 9 s a burst of Zentraedi
 * fire reaches the battle-facing hull, and a disc of light about 300 m across
 * slides over to catch it, rings where the shots land, then dims and drifts
 * back. Engine-free: where the disc goes, when, and what each moment of it
 * looks like. render/barrier.ts draws it.
 *
 * Standard since David kept it (2026-12-09), with more fire than at first.
 * At most one disc is up at a time. The clock is the caller's: the battle's
 * frame time, so the visual capture's fake clock steps it.
 */
import { add, cross, scale, type Vec3 } from '../math';
import { PROMETHEUS_DECK } from '../intro/launch';
import { sdf1Layout, type Sdf1Layout } from '../mission/breach';
import { shipLength, shipPoint, type Sdf1Model } from '../sdf1';

/** The disc's radius, metres: about 300 m across, at the ship's 5x scale (Canon: a few small discs). */
export const DISC_RADIUS = 150;
/** How far the disc stands off the hull's face, metres. */
export const STAND_OFF = shipLength(0.5);
/** Room kept between the disc's rim and anything it must not cover, metres. */
export const KEEP_CLEAR = shipLength(8);

/** Start-to-start gap between events, ms: [least, most]. */
export const GAP_MS: readonly [number, number] = [5000, 9000];
/** A low-power device sees it half as often. */
export const GAP_LOW_MS: readonly [number, number] = [10000, 18000];
/** Bolts in a burst: half as many again as the first cut's 5 and 3 (David, 2026-12-09). */
export const BURST_BOLTS = 8;
export const BURST_BOLTS_LOW = 5;

/** The event's beats, ms from its start. */
export const SLIDE_MS = 700;
export const BOLT_FLIGHT_MS = 450;
export const HOLD_END_MS = 1800;
export const EVENT_MS = 3000;
/** How long a hit's rings take to spread and go. */
export const RING_MS = 650;
/** The flash's fall, ms. */
export const FLASH_MS = 160;

/** The sheet of fire's direction: the bow front, where the battle's gunfire sits (battle/plan BOW_FRONT_CENTRE). */
const FIRE_FROM: Vec3 = { x: 1, y: 0.06, z: 0 };
/** How far out the bolts start, metres. */
const FIRE_RANGE = 2600;

interface Face {
	/**
	 * Canon-size face the disc rides: x of the face, and the span the disc's
	 * centre may take (the face's span less the disc's radius).
	 */
	readonly x: number;
	readonly y: readonly [number, number];
	readonly z: readonly [number, number];
}

/** Where the barrier plays on one SDF-1 (#589): canon-size figures. */
interface BarrierHull {
	/** The battle-facing hull the disc slides over. */
	readonly faces: readonly Face[];
	/** The first event, as the deck beat sees it: the centre's range. */
	readonly first: { readonly y: readonly [number, number]; readonly z: readonly [number, number] };
	/** A known-good spot, if every draw misses. */
	readonly fallback: { readonly y: number; readonly z: number };
}

/**
 * The old ship (`?sdf1=old`): the +X face of the torso's front 15 m
 * (core/collision/sdf1, x -435, y -201..-37, z -54..52). The shoulders'
 * fronts are not used: the carriers' blocks stand in front of them. The way in
 * to the breach, which passes in front of it, is kept clear (keepOuts). From
 * the Prometheus the right half of the chest is behind the carrier's blocks,
 * so the first disc lands on the chest's left and lower part; the fallback is
 * low on the chest, above the way in.
 */
const OLD_HULL: BarrierHull = {
	faces: [{ x: -435, y: [-201, -37], z: [-52, 52] }],
	first: { y: [-88, -70], z: [-22, -4] },
	fallback: { y: -80, z: 0 }
};

/**
 * The new ship (#589), measured on the posed model as mission/breach.ts's
 * NEW_SDF1_LAYOUT was: its torso is 60 m across (z -85..-25), its front a
 * face at x -304..-309 from the neck (y 0) down to y -60, sloping back to
 * x -329 by y -120 and on down to y -250. A turret stands out of the middle
 * of the upper face (z -60..-50, y -70..-20) to x -289, and another low on
 * the lower one. The lower face is not used: the way in passes in front of it
 * (its keep-out reaches down to y -151, and the turret below takes the rest).
 * So the disc rides the upper chest, a plane just proud of the turret's muzzle
 * (x -289, 15 m in front of the plating), the shield floating before the
 * ship's chest, a few metres of wander around its middle. It is in full view
 * from the Prometheus (render/barrier's first look).
 */
const NEW_HULL: BarrierHull = {
	faces: [{ x: -289.5, y: [-75, 15], z: [-95, -15] }],
	first: { y: [-40, -24], z: [-60, -50] },
	fallback: { y: -30, z: -55 }
};

/** The barrier's hull for the SDF-1 shown. */
function barrierHull(model: Sdf1Model): BarrierHull {
	return model === 'old' ? OLD_HULL : NEW_HULL;
}

/** An axis-aligned keep-out, metres. */
export interface KeepOut {
	readonly name: string;
	readonly min: Vec3;
	readonly max: Vec3;
}

/**
 * The breach's window and the way in to it (#391: mission/breach.ts
 * Sdf1Layout, the intruder's and the autopilot's route), as one box: every
 * corner of the window and every point of the way in, grown by the window's
 * half-width on every side.
 */
function wayInBox(ship: Sdf1Layout): { min: Vec3; max: Vec3 } {
	const { center: c, up, normal, halfWidth: w, halfHeight: h } = ship.breach;
	const side = cross(normal, up);
	const points: Vec3[] = [...ship.wayIn];
	for (const [v, u] of [
		[-h, -w],
		[-h, w],
		[h, -w],
		[h, w]
	] as const) {
		points.push(add(add(c, scale(up, v)), scale(side, u)));
	}
	const min = { x: Infinity, y: Infinity, z: Infinity };
	const max = { x: -Infinity, y: -Infinity, z: -Infinity };
	for (const p of points) {
		for (const a of ['x', 'y', 'z'] as const) {
			min[a] = Math.min(min[a], p[a] - w);
			max[a] = Math.max(max[a], p[a] + w);
		}
	}
	return { min, max };
}

/**
 * Where the disc must not be: the Prometheus's deck lane (the takeoff run and
 * the camera over it, up to 40 m canon over the deck: both ships launch from
 * the same deck), and the breach with the way in to it (mission/breach.ts,
 * the intruder's route at the end).
 */
export function keepOuts(model: Sdf1Model): readonly KeepOut[] {
	return KEEP_OUTS[model];
}

const KEEP_OUTS: Readonly<Record<Sdf1Model, readonly KeepOut[]>> = (() => {
	const deck: KeepOut = {
		name: 'deck lane',
		min: shipPoint({ x: -395, y: -118, z: 114 }),
		max: { x: PROMETHEUS_DECK.bowX, y: shipLength(-118 + 40), z: shipLength(245) }
	};
	const of = (model: Sdf1Model): readonly KeepOut[] => [
		deck,
		{ name: 'breach and run-in', ...wayInBox(sdf1Layout(model)) }
	];
	return { old: of('old'), new: of('new') };
})();

/** Distance from `p` to the box, 0 inside it. */
function boxDistance(p: Vec3, box: KeepOut): number {
	const dx = Math.max(box.min.x - p.x, 0, p.x - box.max.x);
	const dy = Math.max(box.min.y - p.y, 0, p.y - box.max.y);
	const dz = Math.max(box.min.z - p.z, 0, p.z - box.max.z);
	return Math.hypot(dx, dy, dz);
}

/** The keep-outs a disc at `centre` would touch, with room KEEP_CLEAR to spare: empty when it is clear. */
export function barrierConflicts(centre: Vec3, model: Sdf1Model = 'new'): string[] {
	return keepOuts(model)
		.filter((box) => boxDistance(centre, box) < DISC_RADIUS + KEEP_CLEAR)
		.map((box) => box.name);
}

/** One shot's landing on the disc: its offset from the disc's centre in radii (right, up), ms into the event. */
export interface BarrierHit {
	readonly atMs: number;
	readonly right: number;
	readonly up: number;
}

export interface BarrierEvent {
	/** Where the disc stops to catch the fire, world metres. */
	readonly point: Vec3;
	/** Where it slid from, and drifts back towards. */
	readonly rest: Vec3;
	readonly hits: readonly BarrierHit[];
	/** Where each bolt comes from, one per hit. */
	readonly sources: readonly Vec3[];
}

/** Disc axes: the face's normal is +X; right is +Z, up is +Y. */
export const DISC_NORMAL: Vec3 = { x: 1, y: 0, z: 0 };

/** A hash to [0, 1): the event's own numbers, from the run's seed, so a given run is repeatable. */
function rand(seed: number, event: number, k: number): number {
	let t = (seed + Math.imul(event + 1, 0x9e3779b1) + Math.imul(k + 1, 0x85ebca6b)) | 0;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Plans event number `n`: a clear point on the chest's front, and the burst that lands on it. */
export function planBarrier(
	seed: number,
	n: number,
	lowPower = false,
	model: Sdf1Model = 'new'
): BarrierEvent {
	const { faces, first, fallback } = barrierHull(model);
	let point: Vec3 | null = null;
	let face = faces[0]!;
	for (let k = 0; k < 24 && !point; k++) {
		face = faces[Math.floor(rand(seed, n, 10 + k * 3) * faces.length)]!;
		const [y0, y1] =
			n === 0
				? [shipLength(first.y[0]), shipLength(first.y[1])]
				: [shipLength(face.y[0]) + DISC_RADIUS, shipLength(face.y[1]) - DISC_RADIUS];
		const [z0, z1] =
			n === 0
				? [shipLength(first.z[0]), shipLength(first.z[1])]
				: [shipLength(face.z[0]) + DISC_RADIUS, shipLength(face.z[1]) - DISC_RADIUS];
		const candidate: Vec3 = {
			x: shipLength(face.x) + STAND_OFF,
			y: lerp(y0, y1, rand(seed, n, 11 + k * 3)),
			z: lerp(z0, z1, rand(seed, n, 12 + k * 3))
		};
		if (barrierConflicts(candidate, model).length === 0) point = candidate;
	}
	// Every draw missed: a known-good spot on the chest, clear of the way in.
	if (!point) {
		face = faces[0]!;
		point = {
			x: shipLength(face.x) + STAND_OFF,
			y: shipLength(fallback.y),
			z: shipLength(fallback.z)
		};
	}
	// It slides in from along the face: up or down, and to the side,
	// kept on the face and out of the keep-outs the whole way.
	const side = rand(seed, n, 1) < 0.5 ? -1 : 1;
	const slideY = lerp(-420, 420, rand(seed, n, 3));
	const slideZ = lerp(120, 240, rand(seed, n, 2));
	const slid = (sign: number): Vec3 => ({
		x: point!.x,
		y: Math.min(shipLength(face.y[1]), Math.max(shipLength(face.y[0]), point!.y + slideY)),
		z: Math.min(shipLength(face.z[1]), Math.max(shipLength(face.z[0]), point!.z + sign * slideZ))
	});
	const clearWay = (from: Vec3) =>
		[0, 0.25, 0.5, 0.75, 1].every(
			(t) =>
				barrierConflicts(
					{
						x: from.x,
						y: lerp(from.y, point!.y, t),
						z: lerp(from.z, point!.z, t)
					},
					model
				).length === 0
		);
	const rest = [slid(side), slid(-side)].find(clearWay) ?? point;
	const count = lowPower ? BURST_BOLTS_LOW : BURST_BOLTS;
	const hits: BarrierHit[] = [];
	const sources: Vec3[] = [];
	for (let i = 0; i < count; i++) {
		hits.push({
			atMs: SLIDE_MS + ((i + rand(seed, n, 20 + i)) / count) * (HOLD_END_MS - SLIDE_MS - 250),
			right: lerp(-0.55, 0.55, rand(seed, n, 30 + i)),
			up: lerp(-0.55, 0.55, rand(seed, n, 40 + i))
		});
		const spread = {
			x: FIRE_FROM.x,
			y: FIRE_FROM.y + lerp(-0.12, 0.12, rand(seed, n, 50 + i)),
			z: lerp(-0.28, 0.28, rand(seed, n, 60 + i))
		};
		const len = Math.hypot(spread.x, spread.y, spread.z);
		sources.push({
			x: (spread.x / len) * FIRE_RANGE,
			y: (spread.y / len) * FIRE_RANGE,
			z: (spread.z / len) * FIRE_RANGE
		});
	}
	return { point, rest, hits, sources };
}

export interface BarrierState {
	readonly seed: number;
	/** Events planned so far. */
	readonly count: number;
	/** ms until the next event starts; counts down only while none is up. */
	readonly waitMs: number;
	readonly event: BarrierEvent | null;
	/** ms into the event up now. */
	readonly ageMs: number;
	/** The SDF-1 it plays on (#589). */
	readonly model: Sdf1Model;
}

/** The first event follows the deck beat's start at once, so the first look is the deck's. */
export const FIRST_WAIT_MS = 0;

export function startBarrier(seed: number, model: Sdf1Model = 'new'): BarrierState {
	return { seed, count: 0, waitMs: FIRST_WAIT_MS, event: null, ageMs: 0, model };
}

export interface BarrierStep {
	readonly state: BarrierState;
	/** The event began this step. */
	readonly began: boolean;
}

/**
 * Advances by `dtMs`. `allowed` is false whenever the disc must not be seen:
 * before the launch press, and from first contact on (#67's beat). It cuts a
 * running event and holds the next back; a cut event's wait restarts from a short beat
 * when it opens again.
 */
export function stepBarrier(
	state: BarrierState,
	dtMs: number,
	allowed: boolean,
	lowPower = false
): BarrierStep {
	if (!allowed) {
		return {
			state: {
				...state,
				event: null,
				ageMs: 0,
				// Cut mid-event: a beat before the next. Never begun (the title): at once on opening.
				waitMs: state.event ? Math.max(state.waitMs, 1500) : state.waitMs
			},
			began: false
		};
	}
	if (state.event) {
		const ageMs = state.ageMs + dtMs;
		if (ageMs >= EVENT_MS) {
			return { state: { ...state, event: null, ageMs: 0 }, began: false };
		}
		return { state: { ...state, ageMs }, began: false };
	}
	const waitMs = state.waitMs - dtMs;
	if (waitMs > 0) return { state: { ...state, waitMs }, began: false };
	// The overshoot carries into the new event, so a long frame loses no time.
	const event = planBarrier(state.seed, state.count, lowPower, state.model);
	const [lo, hi] = lowPower ? GAP_LOW_MS : GAP_MS;
	const gap = lerp(lo, hi, rand(state.seed, state.count, 99));
	return {
		state: {
			seed: state.seed,
			model: state.model,
			count: state.count + 1,
			// Start to start: the gap runs from this event's beginning.
			waitMs: Math.max(0, gap - EVENT_MS),
			event,
			ageMs: -waitMs
		},
		began: true
	};
}

export interface BoltLook {
	readonly from: Vec3;
	readonly to: Vec3;
	/** 0 at launch, 1 on arrival; the bolt is drawn while it is between. */
	readonly progress: number;
}

export interface RingLook {
	readonly right: number;
	readonly up: number;
	/** 0 as the shot lands, 1 as its ring is gone. */
	readonly age: number;
}

export interface BarrierLook {
	readonly position: Vec3;
	/** The disc's overall light, 0 (not drawn) to 1. */
	readonly fade: number;
	/** The sheet of light as a shot lands, 0 to 1. */
	readonly flash: number;
	readonly rings: readonly RingLook[];
	readonly bolts: readonly BoltLook[];
}

const smooth = (t: number) => {
	const x = Math.min(1, Math.max(0, t));
	return x * x * (3 - 2 * x);
};

/** What the event looks like `ageMs` into it; null before it starts and after it ends. */
export function barrierLook(event: BarrierEvent, ageMs: number): BarrierLook | null {
	if (ageMs < 0 || ageMs >= EVENT_MS) return null;
	const slide = smooth(ageMs / SLIDE_MS);
	// Out again after the burst, only partway: it dims as it drifts.
	const back = smooth((ageMs - HOLD_END_MS) / (EVENT_MS - HOLD_END_MS));
	const along = slide * (1 - 0.45 * back);
	const position = {
		x: event.point.x,
		y: lerp(event.rest.y, event.point.y, along),
		z: lerp(event.rest.z, event.point.z, along)
	};
	const fadeIn = smooth(ageMs / 300);
	const fadeOut = 1 - smooth((ageMs - HOLD_END_MS) / (EVENT_MS - HOLD_END_MS));
	const rings: RingLook[] = [];
	let flash = 0;
	const bolts: BoltLook[] = [];
	event.hits.forEach((hit, i) => {
		const since = ageMs - hit.atMs;
		if (since >= 0 && since < RING_MS) {
			rings.push({ right: hit.right, up: hit.up, age: since / RING_MS });
		}
		if (since >= 0 && since < FLASH_MS) flash = Math.max(flash, 1 - since / FLASH_MS);
		const progress = (ageMs - (hit.atMs - BOLT_FLIGHT_MS)) / BOLT_FLIGHT_MS;
		if (progress > 0 && progress < 1) {
			bolts.push({
				from: {
					x: event.point.x + event.sources[i]!.x,
					y: event.point.y + event.sources[i]!.y,
					z: event.point.z + event.sources[i]!.z
				},
				// The disc's face: right is +Z, up is +Y.
				to: {
					x: event.point.x + 2,
					y: event.point.y + hit.up * DISC_RADIUS,
					z: event.point.z + hit.right * DISC_RADIUS
				},
				progress
			});
		}
	});
	return { position, fade: Math.min(fadeIn, fadeOut), flash, rings, bolts };
}
