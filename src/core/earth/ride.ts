/**
 * The ride out of the yard (#2914; the design is #2734, beats 6 to 8): the game
 * takes the handlebars. Into the tunnel with one Invid right behind, its discs
 * going by on either side (#4337) and its claw coming down just short in the
 * bend's dark; out into daylight, where its last disc goes high, strikes the top
 * of the mouth and brings the rocks down behind it; and out on the sand, where
 * the eye comes round behind the rider and, `RIDE.handMs` after it has settled
 * there, the controls are the player's, it still coming.
 *
 * David: "What I don't want to do is have the player turn the engine on and then
 * die in the bridge." So it is a set piece: the same every time, and nothing in
 * it can touch the player: the discs are aimed past the rider, nothing asks whether
 * one hit, and the last is long gone when the controls come back. The Invid runs at
 * the show's own pace here (Canon.md), more than twice what it does in town (./scout,
 * #3417): it is staged, and the gap at the end is one the player has watched open, and why.
 *
 * What is here is where the two of them are at each moment, worked out a tick
 * at a time (`rideAt`), and where they are seen from. Places are in a
 * mesa's own frame (./passage), the yard's and the town's alike, so the bend's
 * change from the one to the other is nothing here; ./openingStep plays it.
 *
 * Engine-free, nothing random. Every number is the builder's guess
 * (taste:pacing), not yet seen by David.
 */
import { clamp, EPSILON_MS, length, scale, sub, type Vec3 } from '../math';
import { STEP_MS } from '../loop';
import { openingBike, posesAt, OPENING } from './opening';
import { discGun, DISCS, stepDiscGun, stepDiscs, type Disc, type DiscGun } from './invidDiscs';
import { fromMesa, inMesa, offLine, TUNNEL, YARD, type Side, type Spot } from './passage';
import { SCOUT, type Claw } from './scout';
import { notchesAt } from './scoutDiscs';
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
	/** The most the Invid run (m/s): canon's 64 km/h, and the ride's alone. In town they are slower (#3417). */
	chase: 64 / 3.6,
	/** The Cyclone's speed (m/s) by how far along it is (a mesa's own x): evenly from each to the next. */
	pace: [
		[-119, 0],
		[-97, 18.0],
		[-70, 17.4],
		[-58, 16.2],
		[-38, 16.6],
		[-20, 17.4],
		[4, 18.4],
		[60, 19.8],
		[180, 20.4]
	] as readonly (readonly [x: number, speed: number])[],
	/** How far behind the Invid keeps (m, middle to middle) down the straight and through the bend: it never closes the last of it. */
	behind: { straight: 6.4, bend: 5 },
	/** Its swing, in the bend: no further off than this (m), and begun between these (its own x). */
	swing: { near: 6.6, from: -66, to: -50 },
	/** With the rocks coming down on it, it comes on out for so long, then stands stunned till so long after they came loose, ms. */
	rocked: { outMs: 760, stunMs: 1100 },
	/** The eye comes round to behind the Cyclone this long after the rocks come loose, and takes so long over it, ms (`rideView`). */
	round: { fromMs: 3200, ms: 4800 },
	/** The controls are the player's this long after it has settled there, ms (#4337). */
	handMs: 1000,
	/** The others set off for the tunnel this long after it, each so long behind the last, ms; none gets further than this in (its own x). */
	others: { afterMs: 900, eachMs: 420, far: -78 },
	/** Over the fence in one leap: from this far before it to so far past (m), so high (m); the one that follows goes as fast as this (m/s), and gets there as hard (m/s²). */
	leap: { from: 5.4, to: 12, high: 3.7, speed: 26, accel: 30 }
} as const;

/** Where a disc is as it draws level with the rider: so far to their right, so far over the ground (m). */
type Past = readonly [right: number, up: number];
/** At the mouth's top edge, and not past anyone. */
type Shot = Past | 'mouth';
/**
 * Its bursts (#4337), each begun as it comes to `from` (its own x), and where every pair of it
 * goes, its left barrel's first. None comes within a disc's edge of the rider (./ride.test), nor
 * of the eye ahead of them. The last shot of all is a lone one: it strikes the mouth.
 */
const BURSTS: readonly { readonly from: number; readonly pairs: readonly (readonly Shot[])[] }[] = [
	{
		from: -106,
		pairs: [
			[
				[-1.65, 1.0],
				[1.0, 2.65]
			],
			[
				[-0.5, 2.75],
				[1.6, 2.45]
			],
			[
				[-0.9, 2.75],
				[0.8, 2.65]
			],
			[
				[-1.7, 0.8],
				[0.3, 2.7]
			]
		]
	},
	{
		from: -34,
		pairs: [
			[
				[-1.6, 1.2],
				[0.9, 2.65]
			],
			[
				[-0.4, 2.7],
				[1.5, 2.55]
			],
			// A beat, and then the one: nothing else is near it as it flies.
			[],
			['mouth']
		]
	}
];
/** Where the last one strikes: the top edge of the town's mouth, in the mesa's own frame. */
export const MOUTH_TOP: Vec3 = { x: -0.2, y: TUNNEL.tall, z: 0 };
/** A disc's name that is the last one's. */
const LAST = 'ride:last';

/** The Cyclone's way: off between the crates, through the tunnel's middle, and straight over the sand toward where the chase begins for whoever skips it. */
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
/** Discs let go on a tick: from the middle of the barrels they left. */
interface RideFires {
	readonly at: Vec3;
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
	/** Ms since its last disc brought the rocks down; null till then. */
	readonly rocks: number | null;
	/** What its barrels are at, and how many of its bursts it has begun (#4337). */
	readonly gun: DiscGun;
	readonly bursts: number;
	/** Its discs in the air, in the mesa's own frame; whether it let any go on this tick; and where any came down on it. */
	readonly discs: readonly Disc[];
	readonly fires: RideFires | null;
	readonly struck: readonly { readonly at: Vec3; readonly last: boolean }[];
}

const STEP = STEP_MS / 1000;

/** How far along their ways the others come to a stop, one behind another. */
const JAMMED = invidWays.slice(1).map((w, k) => w.to(RIDE.others.far - 4.5 * k));

/** How fast the Cyclone goes at `x`. */
function paceAt(x: number): number {
	const { pace } = RIDE;
	const next = pace.findIndex(([at]) => at > x);
	const k = next < 0 ? pace.length - 1 : Math.max(1, next);
	const [[a, u], [b, v]] = [pace[k - 1]!, pace[k]!];
	// Evenly gained over the ground between; never quite none, or it would not set off.
	return Math.max(0.6, Math.sqrt(mix(u * u, v * v, clamp((x - a) / (b - a), 0, 1))));
}

/** How far over the ground the leap across the fence has it at `x`. */
function leapAt(x: number): number {
	const { from, to, high } = RIDE.leap;
	const past = x - (TUNNEL.line[0].x - YARD.deep);
	const k = past / (past < 0 ? from : to);
	return Math.abs(k) < 1 ? high * (1 - k * k) : 0;
}
/** Whether it is still short of where that leap comes down. */
const leaping = (x: number): boolean => x < TUNNEL.line[0].x - YARD.deep + RIDE.leap.to;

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
const paced = (was: number, want: number, accel: number = SCOUT.accel) =>
	was + clamp(want - was, -SCOUT.brake * STEP, accel * STEP);

/** Where a disc on its way to `to` has met the rock, the tunnel's floor or the sand; null in the clear. */
function meets(to: Vec3): Vec3 | null {
	const inside = to.x <= TUNNEL.line[3].x && to.x >= TUNNEL.line[0].x;
	if (!inside) return to.y <= 0.05 ? to : null;
	const low = to.y <= TUNNEL.floor + 0.05;
	const high = to.y >= TUNNEL.tall - 0.1;
	return low || high || offLine(to) >= TUNNEL.half - 0.1 ? to : null;
}

/** A disc from `from`, let go with the Cyclone `s` along its way at `speed`, to go by it as `shot` has it, or to the mouth. */
function discTo(shot: Shot, id: string, from: Vec3, side: -1 | 1, s: number, speed: number): Disc {
	let to = MOUTH_TOP;
	if (shot !== 'mouth') {
		// Where they will be as it gets there: a few goes at it are as near as no matter.
		let t = 0;
		for (let k = 0; k < 8; k++) {
			const p = bikeWay.way.at(s + speed * t);
			const [right, up] = shot;
			to = {
				x: p.x + Math.cos(p.heading) * right,
				y: TUNNEL.floor + up,
				z: p.z - Math.sin(p.heading) * right
			};
			t = length(sub(to, from)) / DISCS.speed;
		}
	}
	const way = sub(to, from);
	const dir = scale(way, 1 / length(way));
	return { id, from, dir, side, ageMs: 0, beforeMs: 0, who: 'scout' };
}

/** What the one that follows, at `i`, lets go of: pair `pair` of burst `burst`. */
function letGo(i: OnWay, burst: number, pair: number, s: number, speed: number): Disc[] {
	const position = { x: i.x, y: TUNNEL.floor, z: i.z };
	const barrels = notchesAt({ position, heading: i.heading });
	return BURSTS[burst]!.pairs[pair]!.map((shot, k) => {
		const id = shot === 'mouth' ? LAST : `ride:${burst}.${pair}:${k}`;
		return discTo(shot, id, barrels[k]!, k ? 1 : -1, s, speed);
	});
}

function start(): RideTick {
	return {
		bike: { ...bikeWay.way.at(0), s: 0, speed: 0, turn: 0 },
		invid: FROM.map((p) => ({ ...p, s: 0, up: 0, speed: 0, claw: null })),
		rocks: null,
		...{ gun: discGun(), bursts: 0, discs: [], fires: null, struck: [] }
	};
}

function onward(was: RideTick, ms: number): RideTick {
	const speed = paceAt(was.bike.x);
	const s = was.bike.s + speed * STEP;
	const place = bikeWay.way.at(s);
	const bike = { ...place, s, speed, turn: wrap(place.heading - was.bike.heading) / STEP };

	const [first, ...others] = was.invid as [RideInvid, ...RideInvid[]];
	const { behind, swing, rocked, chase } = RIDE;
	// Its discs go on, and the last of them brings the rocks down where it strikes (#4337).
	const flown = stepDiscs(was.discs, (_, to) => meets(to), STEP_MS);
	const struck = flown.landed.map(({ id, at }) => ({ at, last: id === LAST }));
	const loose = struck.some((d) => d.last);
	const rocks = loose ? 0 : was.rocks === null ? null : was.rocks + STEP_MS;
	const gap = s - bikeWay.way.to(first.x) + Math.max(0, start().bike.x - first.x);
	const want = mix(behind.straight, behind.bend, eased(bike.x, -72, -52));
	const leaps = leaping(first.x);
	const pace = leaps
		? RIDE.leap.speed
		: rocks === null
			? clamp(speed + (gap - want) * 2, 0, chase)
			: rocks < rocked.outMs || rocks >= rocked.stunMs
				? chase
				: 0;
	const claw = clawOn(first.claw, gap < swing.near && first.x > swing.from && first.x < swing.to);
	const move = (i: RideInvid, k: number, wish: number, held: Claw | null): RideInvid => {
		const v = paced(i.speed, wish, !k && leaps ? RIDE.leap.accel : SCOUT.accel);
		const on = i.s + v * STEP;
		const at = invidWays[k]!.at(on);
		// Turned as fast as it turns, onto its way.
		const by = clamp(wrap(at.heading - i.heading), -SCOUT.turn * STEP, SCOUT.turn * STEP);
		return { ...at, heading: wrap(i.heading + by), s: on, up: leapAt(at.x), speed: v, claw: held };
	};
	const follows = move(first, 0, pace, claw);
	const due = BURSTS[was.bursts];
	const pull = was.gun.heldMs === null && !!due && follows.x >= due.from;
	const bursts = was.bursts + (pull ? 1 : 0);
	const { gun, pairs } = stepDiscGun(was.gun, { pull, up: true }, STEP_MS);
	const fresh = pairs ? letGo(follows, bursts - 1, was.gun.gone, s, speed) : [];
	const [one, other] = fresh.map((d) => d.from);
	return {
		bike,
		invid: [
			follows,
			...others.map((i, k) => {
				const { afterMs, eachMs } = RIDE.others;
				const off = ms >= afterMs + eachMs * k;
				// Jammed in the tunnel's mouth, one behind another.
				const room = JAMMED[k]! - i.s;
				const wish = off ? Math.min(chase, Math.sqrt(Math.max(0, SCOUT.brake * room))) : 0;
				return move(i, k + 1, wish, null);
			})
		],
		rocks,
		gun,
		bursts,
		discs: [...flown.discs, ...fresh],
		fires: one
			? {
					at: other
						? scale({ x: one.x + other.x, y: one.y + other.y, z: one.z + other.z }, 0.5)
						: one
				}
			: null,
		struck
	};
}

/** The ticks worked out so far: each as the ride first comes to it, so none of its frames pays for the rest. */
const ticks: RideTick[] = [];
/** How long after the rocks came loose the eye has settled behind them, and the controls come back, ms. */
export const SETTLED_MS = RIDE.round.fromMs + RIDE.round.ms;
const OVER_MS = SETTLED_MS + RIDE.handMs;
const over = (t: RideTick) => t.rocks !== null && t.rocks >= OVER_MS - EPSILON_MS;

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
	/**
	 * Coming out (#4337) it draws further off, so far ahead, and looks up, at this over the ground (m),
	 * so the last disc is seen to strike the mouth and the rocks to come down for it: between
	 * the first two of these (the Cyclone's own x), and its look down again between the others.
	 */
	mouth: { ahead: 11, look: 3.3, from: -24, by: -3, back: 30, level: 62 },
	/** ...and this far off to the side (m), so the rider never hides what is behind them. */
	aside: 1.9,
	back: 3.2,
	/** Round to behind it (`RIDE.round`), so far off and so high on its way, then behind it as the player's own seat is (drive/camera). */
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
	const { ahead, up, aside, back, mouth, wide, high } = RIDE_VIEW;
	const { round } = RIDE;
	const since = a.rocks === null ? 0 : a.rocks + part * STEP_MS;
	const turn = eased(since, round.fromMs, round.fromMs + round.ms);
	const out = eased(bike.x, mouth.from, mouth.by);
	const front = mix(ahead, mouth.ahead, out);
	const looks = mix(1.05, mouth.look, out * (1 - eased(bike.x, mouth.back, mouth.level)));
	// In the tunnel it keeps to the tunnel's own line, so never in a wall; out on the sand that is straight.
	const lead = bikeWay.way.at(s + front);
	const off = mix(mix(front, ahead, turn), wide, Math.sin(turn * Math.PI));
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
		target: { ...fromMesa(mesa, target.x, target.z), y: floor + mix(looks, 1.1, turn) },
		own: eased(since, SETTLED_MS - RIDE_VIEW.own, SETTLED_MS)
	};
}
