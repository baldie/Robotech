/**
 * The ride out of the yard (#2914; the design is #2734, beats 6 to 8): the game
 * takes the handlebars. Into the tunnel with one Invid right behind, its claw
 * coming down just short in the bend's dark; out into daylight, where its
 * last swing at the mouth brings the rocks down behind it; and across the sand,
 * till the controls are the player's just outside the ruins, it still coming.
 *
 * David: "What I don't want to do is have the player turn the engine on and then
 * die in the bridge." So it is a set piece: the same every time, and nothing in
 * it can touch the player. The Invid goes at the show's own pace here (Canon.md),
 * more than twice what it does in town (./scout, #3417): it is staged, and the gap
 * at the end is one the player has watched open, and why.
 *
 * What is here is where the two of them are at each moment, worked out a tick
 * at a time (`rideAt`), and where they are seen from. Places are in a
 * mesa's own frame (./passage), the yard's and the town's alike, so the bend's
 * change from the one to the other is nothing here; ./openingStep plays it.
 *
 * Engine-free, nothing random. Every number is the builder's guess
 * (taste:pacing), not yet seen by David.
 */
import { clamp, type Vec3 } from '../math';
import { STEP_MS } from '../loop';
import { openingBike, posesAt, OPENING } from './opening';
import { fromMesa, inMesa, TUNNEL, YARD, type Side, type Spot } from './passage';
import { SCOUT, type Claw } from './scout';
import { cycloneSpot, townSpawn } from './town';

/** A place on a way: where, and which way it goes there (radians, 0 = +z). */
export interface OnWay extends Spot {
	readonly heading: number;
}

/** A way over the ground: straights, their corners rounded. */
export interface Way {
	readonly long: number;
	/** The place `s` metres along it, on past either end in a straight line. */
	at(s: number): OnWay;
	/** How far along it first comes to `x`: every way here goes one way along x. */
	to(x: number): number;
}

/** The way through `spots`, each corner rounded as widely as its own `r` (m) and its straights allow. */
export function wayThrough(spots: readonly (Spot & { readonly r?: number })[]): Way {
	interface Piece {
		readonly from: number;
		readonly long: number;
		readonly at: Spot;
		readonly heading: number;
		/** Radians a metre. */
		readonly bend: number;
	}
	const pieces: Piece[] = [];
	let long = 0;
	const add = (at: Spot, heading: number, l: number, bend: number) => {
		if (l < 1e-9) return;
		pieces.push({ from: long, long: l, at, heading, bend });
		long += l;
	};
	const leg = (k: number) => {
		const [a, b] = [spots[k]!, spots[k + 1]!];
		const [dx, dz] = [b.x - a.x, b.z - a.z];
		return { l: Math.hypot(dx, dz), h: Math.atan2(dx, dz) };
	};
	/** How far short of its corner a bend begins. */
	let cut = 0;
	for (let k = 0; k + 1 < spots.length; k++) {
		const { l, h } = leg(k);
		const [sin, cos] = [Math.sin(h), Math.cos(h)];
		const a = spots[k]!;
		const last = k + 2 >= spots.length;
		const after = last ? null : leg(k + 1);
		const by = after ? wrap(after.h - h) : 0;
		const half = Math.tan(Math.abs(by) / 2);
		const r =
			after && half > 1e-9 ? Math.min(spots[k + 1]!.r ?? 0, l / 2 / half, after.l / 2 / half) : 0;
		const next = r * half;
		add({ x: a.x + sin * cut, z: a.z + cos * cut }, h, l - cut - next, 0);
		if (r > 0) {
			const from = { x: a.x + sin * (l - next), z: a.z + cos * (l - next) };
			add(from, h, r * Math.abs(by), Math.sign(by) / r);
		}
		cut = next;
	}
	const at = (s: number): OnWay => {
		let k = pieces.length - 1;
		while (k > 0 && pieces[k]!.from > s) k--;
		const p = pieces[k]!;
		const d = s - p.from;
		// Past the end of a bend, which no way here ends on, it would go on round.
		const heading = wrap(p.heading + p.bend * d);
		if (!p.bend)
			return { x: p.at.x + Math.sin(p.heading) * d, z: p.at.z + Math.cos(p.heading) * d, heading };
		return {
			x: p.at.x + (Math.cos(p.heading) - Math.cos(p.heading + p.bend * d)) / p.bend,
			z: p.at.z + (Math.sin(p.heading + p.bend * d) - Math.sin(p.heading)) / p.bend,
			heading
		};
	};
	return {
		long,
		at,
		to(x) {
			let [a, b] = [0, long];
			for (let k = 0; k < 40; k++) {
				const m = (a + b) / 2;
				if (at(m).x < x) a = m;
				else b = m;
			}
			return b;
		}
	};
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * (3 - 2 * k);
/** How far through a..b `v` is, 0 to 1, slow at both ends. */
const eased = (v: number, a: number, b: number) => ease(clamp((v - a) / (b - a), 0, 1));

export const RIDE = {
	/** The most the Invid go (m/s): canon's 64 km/h, and the ride's alone. In town they are slower (#3417). */
	chase: 64 / 3.6,
	/** The Cyclone's speed (m/s) by how far along it is (a mesa's own x): evenly from each to the next. */
	pace: [
		[-119, 0],
		[-97, 17.2],
		[-70, 16.5],
		[-58, 15.0],
		[-38, 15.5],
		[-20, 17.0],
		[4, 18.0],
		[60, 19.6],
		[335, 19.6]
	] as readonly (readonly [x: number, speed: number])[],
	/** Its speed as the controls come back (m/s): the chase's own (./invidWaves). */
	end: 25,
	/** How far behind the Invid keeps (m, middle to middle) down the straight and through the bend: it never closes the last of it. */
	behind: { straight: 7, bend: 5 },
	/** Its swings: none further off than this (m), and one as it comes to the mouth, begun this far (m) inside it. */
	swing: { near: 6.6, mouth: 12 },
	/** With the rocks coming down on it, it comes on out for so long, then stands stunned till so long after they came loose, ms. */
	rocked: { outMs: 760, stunMs: 1500 },
	/** The others set off for the tunnel this long after it, each so long behind the last, ms; none gets further than this in (its own x). */
	others: { afterMs: 900, eachMs: 420, far: -78 },
	/** Over the fence in one leap: from this far before it to as far past (m), so high (m). */
	leap: { half: 9, high: 3.7 }
} as const;

/** The Cyclone's way: off between the crates, through the tunnel's middle, and straight over the sand to where the chase begins. */
const bikeWay = (() => {
	const from = inMesa('yard', openingBike().x, openingBike().z);
	const [yard, bend, out, mouth] = TUNNEL.line;
	const to = cycloneSpot(townSpawn('?at=chase'));
	const end = inMesa('town', to.x, to.z);
	return {
		end: end.x,
		way: wayThrough([
			from,
			{ x: from.x + 8, z: from.z, r: 20 },
			{ x: yard.x - 5, z: yard.z, r: 20 },
			{ ...bend, r: 16 },
			{ ...out, r: 16 },
			{ x: mouth.x + 40, z: mouth.z, r: 200 },
			{ x: end.x - 60, z: end.z, r: 200 },
			end
		])
	};
})();

/** Where each of the Invid stands as the turn ends, the one that landed first. */
const FROM = posesAt({ phase: 'turn', ms: OPENING.turnMs, walkMs: 0 }).map((p) => ({
	...inMesa('yard', p.x, p.z),
	heading: p.heading
}));
/** Its way in: between the crates to the tunnel, and from there the Cyclone's. */
const invidWays = FROM.map((from, k) => {
	const [yard, bend, out, mouth] = TUNNEL.line;
	const fence = yard.x - YARD.deep;
	return wayThrough([
		from,
		// The others come together on the way.
		...(k ? [{ x: fence + 12, z: yard.z - 0.6, r: 12 }] : []),
		{ x: yard.x - 5, z: yard.z, r: 20 },
		{ ...bend, r: 16 },
		{ ...out, r: 16 },
		{ x: mouth.x + 40, z: mouth.z, r: 200 },
		{ x: bikeWay.end - 60, z: inMesa('town', 0, cycloneSpot(townSpawn('?at=chase')).z).z, r: 200 },
		{ x: bikeWay.end, z: inMesa('town', 0, cycloneSpot(townSpawn('?at=chase')).z).z }
	]);
});

/** One of the Invid at a tick of the ride, in the mesa's own frame. */
export interface RideInvid extends OnWay {
	readonly s: number;
	/** Over the ground (m). */
	readonly up: number;
	readonly speed: number;
	readonly claw: Claw | null;
}
/** A tick of the ride. */
export interface RideTick {
	readonly bike: OnWay & {
		readonly s: number;
		readonly speed: number;
		/** Which way it turns, radians a second, + right. */
		readonly turn: number;
	};
	/** The one that follows, then the others. */
	readonly invid: readonly RideInvid[];
	/** Ms since it brought the rocks down; null till then. */
	readonly rocks: number | null;
}

const STEP = STEP_MS / 1000;

/** How far along their ways the others come to a stop, one behind another. */
const JAMMED = invidWays.slice(1).map((w, k) => w.to(RIDE.others.far - 4.5 * k));

/** How fast the Cyclone goes at `x`. */
function paceAt(x: number): number {
	const { pace, end } = RIDE;
	const all = [...pace, [bikeWay.end, end] as const];
	const k = clamp(
		all.findIndex(([at]) => at > x),
		1,
		all.length - 1
	);
	const [[a, u], [b, v]] = [all[k - 1]!, all[k]!];
	// Evenly gained over the ground between; never quite none, or it would not set off.
	return Math.max(0.6, Math.sqrt(mix(u * u, v * v, clamp((x - a) / (b - a), 0, 1))));
}

/** How far over the ground the leap across the fence has it at `x`. */
function leapAt(x: number): number {
	const { half, high } = RIDE.leap;
	const k = (x - (TUNNEL.line[0].x - YARD.deep)) / half;
	return Math.abs(k) < 1 ? high * (1 - k * k) : 0;
}

/** Its claw a step on, `strikes` whether to begin a swing. */
function clawOn(was: Claw | null, strikes: boolean): Claw | null {
	const { raiseMs, swipeMs, restMs } = SCOUT.claw;
	if (!was) return strikes ? { phase: 'raise', ms: 0 } : null;
	const ms = was.ms + STEP_MS;
	if (was.phase === 'raise') return ms < raiseMs ? { ...was, ms } : { phase: 'swipe', ms: 0 };
	if (was.phase === 'swipe') return ms < swipeMs ? { ...was, ms } : { phase: 'rest', ms: 0 };
	return ms < restMs ? { ...was, ms } : null;
}

/** A speed toward `want`, as fast as one of them gets there. */
const paced = (was: number, want: number) =>
	was + clamp(want - was, -SCOUT.brake * STEP, SCOUT.accel * STEP);

function start(): RideTick {
	return {
		bike: { ...bikeWay.way.at(0), s: 0, speed: 0, turn: 0 },
		invid: FROM.map((p) => ({ ...p, s: 0, up: 0, speed: 0, claw: null })),
		rocks: null
	};
}

function onward(was: RideTick, ms: number): RideTick {
	const speed = paceAt(was.bike.x);
	const s = was.bike.s + speed * STEP;
	const place = bikeWay.way.at(s);
	const bike = { ...place, s, speed, turn: wrap(place.heading - was.bike.heading) / STEP };

	const [first, ...others] = was.invid as [RideInvid, ...RideInvid[]];
	const { behind, swing, rocked, chase } = RIDE;
	const rocks = was.rocks === null ? null : was.rocks + STEP_MS;
	const gap = s - bikeWay.way.to(first.x) + Math.max(0, start().bike.x - first.x);
	const want = mix(behind.straight, behind.bend, eased(bike.x, -72, -52));
	const pace =
		rocks === null
			? clamp(speed + (gap - want) * 2, 0, chase)
			: rocks < rocked.outMs || rocks >= rocked.stunMs
				? chase
				: 0;
	/** Its last swing is the mouth's: none it might still be at the end of as it gets there. */
	const mouthed = first.x > -swing.mouth;
	const near = gap < swing.near && first.x > TUNNEL.line[0].x && first.x < -swing.mouth - 20;
	const claw = clawOn(first.claw, rocks === null && (mouthed || near));
	const loose =
		rocks === null && mouthed && first.claw?.phase === 'swipe' && claw?.phase === 'rest';
	const move = (i: RideInvid, k: number, wish: number, held: Claw | null): RideInvid => {
		const v = paced(i.speed, wish);
		const on = i.s + v * STEP;
		const at = invidWays[k]!.at(on);
		// Turned as fast as it turns, onto its way.
		const by = clamp(wrap(at.heading - i.heading), -SCOUT.turn * STEP, SCOUT.turn * STEP);
		return { ...at, heading: wrap(i.heading + by), s: on, up: leapAt(at.x), speed: v, claw: held };
	};
	return {
		bike,
		invid: [
			move(first, 0, pace, claw),
			...others.map((i, k) => {
				const { afterMs, eachMs } = RIDE.others;
				const off = ms >= afterMs + eachMs * k;
				// Jammed in the tunnel's mouth, one behind another.
				const room = JAMMED[k]! - i.s;
				const wish = off ? Math.min(chase, Math.sqrt(Math.max(0, SCOUT.brake * room))) : 0;
				return move(i, k + 1, wish, null);
			})
		],
		rocks: loose ? 0 : rocks
	};
}

/** The ticks worked out so far: each as the ride first comes to it, so none of its frames pays for the rest. */
const ticks: RideTick[] = [];
const over = (t: RideTick) => t.bike.x >= bikeWay.end;

/** The tick `ms` into it, the last of them past its end. */
export function rideAt(ms: number): RideTick {
	const k = Math.max(0, Math.round(ms / STEP_MS));
	if (!ticks.length) ticks.push(start());
	while (ticks.length <= k && !over(ticks.at(-1)!))
		ticks.push(onward(ticks.at(-1)!, ticks.length * STEP_MS));
	return ticks[Math.min(k, ticks.length - 1)]!;
}
/** Whether it is done, `ms` in: the controls come back. */
export const rideOver = (ms: number): boolean => over(rideAt(ms));
/** How many are worked out: for a test that a step works out no more than its own. */
export const rideMade = (): number => ticks.length;

/** Which of the two mesas the Cyclone is in or by at a tick: it changes in the bend's dark. */
export const rideSide = ({ bike }: RideTick): Side => (bike.x > TUNNEL.swap ? 'town' : 'yard');
/** The one that follows is where the Cyclone is; the others never get through. */
export const invidSide = (t: RideTick, k: number): Side => (k ? 'yard' : rideSide(t));

// ---- Where it is seen from ----

export const RIDE_VIEW = {
	/** Ahead of the Cyclone (m), looking back: how far, how high, and what it looks at, behind the rider. */
	ahead: 5.6,
	up: 1.7,
	/** ...and this far off to the side (m), so the rider never hides what is behind them. */
	aside: 1.9,
	back: 3.2,
	/** Round to behind it, from this long after the rocks come loose, for so long, ms. */
	round: { fromMs: 5200, ms: 6400 },
	/** ...so far off and so high on its way, then behind it as the player's own seat is (drive/camera). */
	wide: 6.6,
	high: 2.1,
	/** The last of it is the player's own seat's, eased into over this long, ms. */
	own: 1600
} as const;

/**
 * What draws the ride, `part` of the way through the step that brought it to `ms`: the eye and
 * what it looks at, over ground at `floor`, and how much of it is by now the player's own seat's (0 to 1).
 */
export function rideView(
	ms: number,
	part: number,
	floor: number
): { eye: Vec3; target: Vec3; own: number } {
	const [a, b] = [rideAt(ms - STEP_MS), rideAt(ms)];
	const s = mix(a.bike.s, b.bike.s, part);
	const bike = bikeWay.way.at(s);
	const { ahead, up, aside, back, round, wide, high } = RIDE_VIEW;
	const since = a.rocks === null ? 0 : a.rocks + part * STEP_MS;
	const turn = eased(since, round.fromMs, round.fromMs + round.ms);
	// In the tunnel it keeps to the tunnel's own line, so never in a wall; out on the sand that is straight.
	const lead = bikeWay.way.at(s + ahead);
	const off = mix(ahead, wide, Math.sin(turn * Math.PI));
	const by = bike.heading + turn * Math.PI;
	const from = turn > 0 ? { x: bike.x + Math.sin(by) * off, z: bike.z + Math.cos(by) * off } : lead;
	const side = aside * (1 - turn);
	const eye = {
		x: from.x + Math.cos(lead.heading) * side,
		z: from.z - Math.sin(lead.heading) * side
	};
	// (Late: side on, it is the rider it looks at.)
	const look = mix(-back, 12, turn ** 3);
	const aim = turn > 0 ? null : bikeWay.way.at(s - back);
	const target = aim ?? {
		x: bike.x + Math.sin(bike.heading) * look,
		z: bike.z + Math.cos(bike.heading) * look
	};
	// Through the bend, all of it was a step ago where it is now (./openingStep).
	const mesa = rideSide(b);
	return {
		eye: { ...fromMesa(mesa, eye.x, eye.z), y: floor + mix(up, high, turn) },
		target: { ...fromMesa(mesa, target.x, target.z), y: floor + mix(1.05, 1.1, turn) },
		own: eased(since, round.fromMs + round.ms - RIDE_VIEW.own, round.fromMs + round.ms)
	};
}
