/**
 * The opening on Earth (#2913; the design is #2734, beats 1 to 5): hidden
 * behind crates in the yard beyond the mesa while the Invid patrol past its
 * board fence, the player picks up one of the two canisters lying near an empty
 * Cyclone (#4505), fills it (#4330), and starts it. Then every one of them turns,
 * at the same moment, and the Regis, through one of them, says what she felt.
 *
 * David: "The player can have a lot of time." So the yard is safe for as long
 * as they like: the patrol walks set rounds (`posesAt`) and finds nobody, and
 * the turn is the player's own doing. The lesson is the town's rule (./feel).
 *
 * What is here is where everyone stands at each moment and where it is seen
 * from, all of it a function of the opening's own record; ./openingStep plays
 * it. Of its parts, all but the yard hold the player:
 *
 * - `land`: a shadow passes over, one lands just past the fence, its eye sweeps
 *   along it from its right to its left, and the Regis, through it, has them go
 *   on looking (#4330).
 * - `yard`: the player's, till the engine catches.
 * - `start`: close on the engine, running.
 * - `turn`: the Invid, walking, and then not. A cut, so they are where the
 *   picture wants them (`MARKS`). As they come round the Regis cries out (#4505).
 * - `ride`: out through the mesa and over the sand (#2914, ./ride).
 *
 * Engine-free, nothing random. Every number is the builder's guess
 * (taste:pacing), not yet seen by David.
 */
import type { Placement } from '../city/dressing';
import type { Carried } from '../continue/continue';
import { clamp, type Vec3 } from '../math';
import { YARD, YARD_MOUTH, type Spot } from './passage';
import { FLY, type Flight } from './scoutFly';

export type OpeningPhase = 'land' | 'yard' | 'start' | 'turn' | 'ride';

/** Where a run has got to in it (`Run.opening`): gone once it is over. */
export interface Opening {
	readonly phase: OpeningPhase;
	/** Ms into the phase. */
	readonly ms: number;
	/** The patrol's own time, ms: from the start of it to the turn. */
	readonly walkMs: number;
	/** The seed the waves in town begin with, once there. */
	readonly seed: number;
	/** The score brought from the level before (#2907), for the waves in town to count on from. */
	readonly carried?: Carried;
	/** On the ride (#2914): the ground under the Cyclone, evened out, for its camera (m). */
	readonly floor?: number;
	/** The clip the Regis said last in the opening (#4330, #4505), carried into town so she never repeats it next (#4528). Absent: none yet. */
	readonly lastClip?: string;
}

/** One of the Invid at a moment. */
export interface Pose extends Spot {
	/** Over the ground, m: in the air as it comes in to land. */
	readonly y: number;
	readonly heading: number;
	/** m/s along it, and metres gone, for its feet. */
	readonly speed: number;
	readonly walked: number;
	/** Reared up, staring at the engine. */
	readonly sees: boolean;
	/** On its ball of thrust (#3301). */
	readonly flight?: Flight;
}

export const OPENING = {
	/** How long each part that holds the player lasts, ms. */
	landMs: 6800,
	startMs: 2000,
	turnMs: 2800,
	/** A press this soon into the landing was meant for what came before it, ms: it skips nothing. */
	deafMs: 600,
	/** Into the turn, ms: they walk on this long, then all come round in so long. */
	beatMs: 500,
	aboutMs: 420,
	/** How many there are. */
	patrol: 5
} as const;

/** A spot in the yard or round it: so far west of its mouth, so far north. */
const yardAt = (west: number, north: number): Spot => ({
	x: YARD_MOUTH.x - west,
	z: YARD_MOUTH.z + north
});
const WEST = -Math.PI / 2;
const EAST = Math.PI / 2;
const SOUTH = Math.PI;
const toward = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const ease = (k: number) => k * k * (3 - 2 * k);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Where the player hides, looking out at the fence. */
export const openingStart = (): Spot & { heading: number } => ({
	...yardAt(46.6, 16.9),
	heading: WEST
});
/** Where the Cyclone was left, facing the tunnel. */
export const openingBike = (): Vec3 & { heading: number } => ({
	...yardAt(27, -8.5),
	y: 0,
	heading: EAST
});

/**
 * The canisters for it (#4505), on the open ground between the hiding place and the
 * Cyclone: the first on the straight way there, the second a few steps off it, so one is
 * picked up at a time. Neither so near the Cyclone that it flies into the tank of
 * whoever only gets on it (./pickups `PICKUP.ride`): filling it is the player's to do.
 */
export const openingCans = (): Vec3[] =>
	[yardAt(31.8, -2.3), yardAt(28.9, -0.6)].map((at) => ({ ...at, y: 0 }));

/** The crates the player hides behind, two high with a gap to look through: how far west, north and up. */
const HIDE: readonly (readonly [number, number, number])[] = [
	...[14.7, 15.8, 16.9, 18, 19.1].map((n) => [48, n, 0] as const),
	...[15.2, 18.6].map((n) => [48, n, 1.012] as const)
];
export const openingStores = (): Placement[] =>
	HIDE.map(([west, north, y], k) => ({
		item: 'breakprops/crate-large',
		...yardAt(west, north),
		y,
		yaw: 0.05 * Math.sin(k * 2.3),
		scale: 1,
		prop: -1
	}));

// ---- The patrol ----

/** A round: two straights `half` long either way of its middle, joined by half circles, walked clockwise. */
interface Round {
	readonly mid: Spot;
	readonly heading: number;
	readonly half: number;
	readonly r: number;
}
/** How it is walked: m/s, stops a lap, how long each is (s), and seconds to get up to speed and to pull up. */
const WALK = { speed: 4, stops: 4, stopS: 2.4, rampS: 0.7 } as const;

const NEAR: Round = { mid: yardAt(65, 0), heading: SOUTH, half: 18, r: 8 };
const NORTH: Round = { mid: yardAt(36, 43), heading: EAST, half: 16, r: 5.5 };
const FAR_SOUTH: Round = { mid: yardAt(36, -43), heading: WEST, half: 16, r: 5.5 };
const FAR: Round = { mid: yardAt(98, 4), heading: SOUTH, half: 26, r: 9 };

const lapOf = ({ half, r }: Round) => 4 * half + 2 * Math.PI * r;

/** Where a walker `s` metres round `loop` is, and which way it goes. */
function round({ mid, heading, half, r }: Round, s: number): Spot & { heading: number } {
	const bend = Math.PI * r;
	const lap = 4 * half + 2 * bend;
	let d = s % lap;
	// The second half is the first, turned about the middle.
	const back = d >= lap / 2;
	if (back) d -= lap / 2;
	const turn = Math.max(0, d - 2 * half) / r;
	const [u, v] = d < 2 * half ? [d - half, -r] : [half + r * Math.sin(turn), -r * Math.cos(turn)];
	const h = heading + (back ? Math.PI : 0);
	const [sin, cos] = [Math.sin(h), Math.cos(h)];
	return {
		x: mid.x + sin * u + cos * v,
		z: mid.z + cos * u - sin * v,
		heading: wrap(h + turn)
	};
}

/** Seconds from one stop of a round to the next, the stop with it. */
const legS = (loop: Round) => lapOf(loop) / WALK.stops / WALK.speed + WALK.rampS + WALK.stopS;

/** One `s` seconds into walking `loop` from `from` metres round it. */
function walking(loop: Round, from: number, s: number): Pose {
	const { speed, rampS, stopS, stops } = WALK;
	const leg = lapOf(loop) / stops;
	const legs = Math.floor(s / legS(loop));
	const t = s - legs * legS(loop);
	const long = legS(loop) - stopS;
	// Up to speed, along, and pulled up: as far from the end as from the start.
	const gone = (at: number) =>
		at < rampS ? (speed * at * at) / (2 * rampS) : speed * (at - rampS / 2);
	const on = t < long / 2 ? gone(t) : leg - gone(Math.max(0, long - t));
	const now = speed * clamp(Math.min(t, long - t) / rampS, 0, 1);
	const walked = legs * leg + on;
	return { ...round(loop, from + walked), y: 0, speed: now, walked, sees: false };
}

/** The others' rounds, each begun so many legs in. The first shares the lander's, half a lap from it. */
const OTHERS: readonly { readonly loop: Round; readonly from: number; readonly legs: number }[] = [
	{ loop: NEAR, from: 1, legs: 6 },
	{ loop: NORTH, from: 0, legs: 1.4 },
	{ loop: FAR_SOUTH, from: 9, legs: 1.8 },
	{ loop: FAR, from: 20, legs: 1.1 }
];

// ---- The one that lands ----

/** Where it comes down: just past the fence from the player, on its round. */
const LANDS = round(NEAR, 1);
/** Toward the sun, by the metre up (render/city/townLight): it comes down the light, so its shadow comes over the yard. */
export const DOWN_SUN = { x: -2.014, z: 2.578 } as const;
/** Down at so many ms, from so high (m), its shadow from here; its legs come under it from so high (m, #3301). */
const LANDING = { downMs: 2100, up: 22, shade: yardAt(24, 17), feet: 4 } as const;
/** Which way it faces from then on: from its right to its left, past the crates; there while she speaks; and off along its round. Ms and radians. */
const LOOKS: readonly (readonly [number, number])[] = [
	[2500, 2.95],
	[3900, 1.1],
	[5900, 1.1],
	[6700, SOUTH]
];
/** While its eye is lit, ms: for the sweep, and no longer. */
const LIT = [2600, 4050] as const;
/** How far its light goes (m), from so high to so high, and how wide it is there, to its edge. */
const LIGHT = { from: 1.3, far: 11, eye: 1.7, low: 0.6, wide: 0.95 } as const;

/** The sweep over, when the Regis has them go on looking (#4330, ./regisLines `SEARCH_ORDER`), ms. */
const ORDER_MS = 4150;
/** Whether she gives it between two moments of the landing. */
export const ordersSearch = (from: number, to: number): boolean =>
	from < ORDER_MS && to >= ORDER_MS;

function looksAt(ms: number): number {
	const next = LOOKS.findIndex(([at]) => at > ms);
	if (next === 0) return LOOKS[0]![1];
	if (next < 0) return LOOKS.at(-1)![1];
	const [[a, from], [b, to]] = [LOOKS[next - 1]!, LOOKS[next]!];
	return from + (to - from) * ease((ms - a) / (b - a));
}

/** Its flight on the way down (#3301): on its ball, its feet under it for the last of it, and the ball out once they are down. */
function landingFlight(ms: number, up: number): Flight | null {
	const past = ms - LANDING.downMs;
	if (past >= FLY.outMs) return null;
	return {
		phase: past < 0 ? 'air' : 'out',
		ms: past < 0 ? ms : past,
		to: { x: LANDS.x, z: LANDS.z },
		vy: 0,
		legs: ease(clamp(up / LANDING.feet, 0, 1))
	};
}

function landing(ms: number): Pose {
	const k = clamp(ms / LANDING.downMs, 0, 1);
	const up = LANDING.up * (1 - k) ** 1.6;
	const { shade } = LANDING;
	const flight = landingFlight(ms, up);
	return {
		x: shade.x + (LANDS.x - shade.x) * k + DOWN_SUN.x * up,
		y: up,
		z: shade.z + (LANDS.z - shade.z) * k + DOWN_SUN.z * up,
		heading: looksAt(ms),
		speed: 0,
		walked: 0,
		sees: false,
		...(flight ? { flight } : {})
	};
}

/** Whether it touches down between two moments of the landing. */
export const touchesDown = (from: number, to: number): boolean =>
	from < LANDING.downMs && to >= LANDING.downMs;

// ---- The turn ----

/** Where each is as the picture cuts to them, and which way it was going: none of them the engine's. */
const MARKS: readonly (readonly [west: number, north: number, heading: number])[] = [
	[57.5, -2.5, SOUTH],
	[61, 3, 0.2],
	[64, -11.5, WEST - 0.3],
	[72, 8, WEST + 0.4],
	[76, -4, SOUTH]
];
const STRIDES = { speed: 3, stopS: 0.15 } as const;

function turning([west, north, heading]: (typeof MARKS)[number], ms: number): Pose {
	const { speed, stopS } = STRIDES;
	const [t, stop] = [ms / 1000, OPENING.beatMs / 1000];
	const left = Math.max(0, stop - t);
	const now = speed * Math.min(1, left / stopS);
	const slow = Math.max(0, stopS - left);
	const walked = speed * (Math.min(t, stop) - (slow * slow) / (2 * stopS));
	const from = yardAt(west, north);
	const at = { x: from.x + Math.sin(heading) * walked, z: from.z + Math.cos(heading) * walked };
	const by = wrap(toward(at, openingBike()) - heading);
	const k = clamp((ms - OPENING.beatMs) / OPENING.aboutMs, 0, 1);
	return {
		...at,
		y: 0,
		heading: wrap(heading + by * ease(k)),
		speed: now,
		walked,
		sees: ms >= OPENING.beatMs
	};
}

/** Whether the Regis cries out between two moments of the turn (#4505, ./regisLines `ALARM`): as they all begin to come round. */
export const criesOut = (from: number, to: number): boolean =>
	from < OPENING.beatMs && to >= OPENING.beatMs;

/** Every one of them at a moment, the one that lands first. */
export function posesAt({ phase, ms, walkMs }: Pick<Opening, 'phase' | 'ms' | 'walkMs'>): Pose[] {
	if (phase === 'turn') return MARKS.map((m) => turning(m, ms));
	const s = (walkMs - OPENING.landMs) / 1000;
	return [
		s < 0 ? landing(walkMs) : walking(NEAR, 1, s),
		...OTHERS.map(({ loop, from, legs }) => walking(loop, from, s + legs * legS(loop)))
	];
}

// ---- Where it is seen from ----

/** The eye and what it looks at while it holds the player; `near` a lens for close work (m). Null in the yard: it is theirs; and on the ride, which has its own (./ride `rideView`). */
export function openingView(
	o: Opening | undefined,
	/** Ms past the record's own. */
	past: number
): { eye: Vec3; target: Vec3; near: number | null } | null {
	if (!o || o.phase === 'yard' || o.phase === 'ride') return null;
	const ms = o.ms + past;
	const at = (west: number, north: number, y: number): Vec3 => ({ ...yardAt(west, north), y });
	if (o.phase === 'land') {
		// Over the player's shoulder, high enough to see over the boards: up at the shadow's maker, then down with it.
		const k = ease(clamp(ms / LANDING.downMs, 0, 1));
		return { eye: at(39.5, 14.6, 4.6), target: at(57, 19 - 1.8 * k, 5 - 3.4 * k), near: null };
	}
	if (o.phase === 'start') {
		const bike = openingBike();
		const off = 1.75 - 0.25 * (ms / OPENING.startMs);
		return {
			// A few millimetres of shake: it runs.
			eye: { x: bike.x + 0.1, y: 0.72 + 0.004 * Math.sin(ms * 0.13), z: bike.z + off },
			target: { x: bike.x - 0.02, y: 0.52, z: bike.z },
			near: 0.1
		};
	}
	// Over the top of the fence, creeping in once they have turned.
	const on = 0.8 * ease(clamp((ms - OPENING.beatMs) / (OPENING.turnMs - OPENING.beatMs), 0, 1));
	return { eye: at(49.5 + on, -4.5, 3.2), target: at(70, -3, 1.5), near: null };
}

/** The light of the lander's eye: from where, to where, and whether that is the ground or the fence's boards (#4330). Null while it is not looking for anyone. */
export function gazeAt(
	o: Opening | undefined,
	past: number
): { from: Vec3; to: Vec3; ground: boolean } | null {
	if (o?.phase !== 'land') return null;
	const ms = o.ms + past;
	if (ms < LIT[0] || ms >= LIT[1]) return null;
	const p = landing(ms);
	const along = (d: number, y: number): Vec3 => ({
		x: p.x + Math.sin(p.heading) * d,
		y,
		z: p.z + Math.cos(p.heading) * d
	});
	const { from, far, eye, low, wide } = LIGHT;
	// The boards stop it, all its width.
	const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
	const fence = YARD_MOUTH.x - YARD.deep - p.x - wide * Math.abs(cos);
	const to = sin > 0 ? Math.min(far, fence / sin) : far;
	return {
		from: along(from, eye),
		to: along(to, eye + ((low - eye) * (to - from)) / (far - from)),
		ground: to === far
	};
}
