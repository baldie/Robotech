/**
 * The Invid Soldier (#3424): the smart one. David: "In the show, the soldiers were
 * the smart ones. But they only walked. Never ran. They should direct the other
 * invid". So a crowd of Scouts (./scout), who are dumb, is clever while there is
 * one of these behind it, and dumb again when there is not.
 *
 * By Decision 0021 it is given senses, things it can do and things it cares about:
 *
 * - **What it senses.** Its eyes and its ears (guide/alert, with guide/skill
 *   `INVID_SOLDIER`). It feels no protoculture, so no decoy fools it. The Scouts
 *   tell it nothing.
 * - **What it knows.** Where it last saw or heard its quarry itself (`Alert.at`),
 *   and nothing of where one it cannot see has gone.
 * - **What it can do.** Walk, never faster than `walk`. Fly over the houses, from open
 *   ground to open ground, where that is sooner (#4163, ./bigFly). Put an arm up, call, and
 *   as it drops tell every Invid near where that was (./invidOrders). Fire a thin,
 *   straight laser from the other forearm at somebody close.
 * - **What it cares about.** Getting clear of a house coming down (#3418, ./houseHarm); an order from higher up; keeping its quarry in sight
 *   from well behind its crowd; going to look where it lost it; going after its own
 *   when it sees them run at something; and its rounds of the streets, near them.
 *
 * It is the only Invid that comes indoors (./indoors). A quarry it lost in a house, or
 * at the door of one, it goes in after, its Scouts sent to watch the doors: to where it
 * last had it, then a look round from room to room, and out again. In there it is alone,
 * it sees no more than its eyes do, and nothing behind it. A house new to it, or one whose
 * furniture has been thrown about since, takes it a second to think of a way round (#3569).
 *
 * Both of its attacks are seen coming, and each goes where its quarry was, not where
 * it is: out of sight before the arm drops, or a step aside before the laser fires.
 *
 * It is one of `Run.scouts`, by `kind`, so all that hurts, stops or finds an Invid
 * does it too; its own state is on its record (`Scout.soldier`). Its quarry is
 * handed to `stepSoldier`. Engine-free, on the fixed tick, nothing random.
 *
 * Kept by David, standard on Earth (#3745); `?bigger=off` is the debug kill switch.
 */
import {
	ALERT,
	clearLine,
	createAlert,
	stepAlert,
	type AlertTuning,
	type Noise
} from '../guide/alert';
import { INVID_SOLDIER } from '../guide/skill';
import { clamp, type Quat, type Vec3 } from '../math';
import { BLASTER } from '../onfoot/blaster';
import { skyward } from './airTuning';
import { aloft, falling, hopTo, keptOff, onFeet, SOLDIER_WINGS, unflown } from './bigFly';
import { holdsFire, type Shelter } from './flowers';
import { clearOfFall, shakenBy, type Rumble } from './houseHarm';
import { INDOORS, seesFrom, wayLong, type HouseWays, type Lookout } from './indoors';
import { heeds, housePosts, ORDERS, RANK, rankOf, type Caller, type Order } from './invidOrders';
import { outwards, RINGS } from './land';
import { onGround, stepOn, type OpenGround, type Spot } from './openGround';
import {
	bleeding,
	floorUnder,
	landsBy,
	SCOUT,
	scoutAt,
	scoutUp,
	SOLDIER_SIZE,
	stepKnocked,
	unKnocked,
	type Place,
	type Scout,
	type ScoutMind,
	type ScoutQuarry,
	type ScoutStep,
	type ScoutWorld
} from './scout';
import { FLY, placed, skyOf, skyOpen, type Landing, type Sky } from './scoutFly';
import { soldierGround } from './soldierGround';

export { soldierGround } from './soldierGround';

export const SOLDIER = {
	size: SOLDIER_SIZE,
	/** Its eye, over the ground (m). */
	eye: 2.05,
	/** The fastest it ever goes, m/s: a walk. Up to it, and to a stand, m/s². */
	walk: 1.5,
	accel: 4,
	brake: 8,
	/** Radians a second it turns, and m/s up or down over a kerb. */
	turn: 2.4,
	climb: 2,
	/** A footfall every this many metres. */
	stride: 0.75,
	/** What it takes to put down: this many shots of the hand blaster. */
	health: 4 * BLASTER.damage,
	/** What it goes round in the street, and how far off. */
	ground: INDOORS.outside,
	/** It works out where to go this often, ms. */
	thinkMs: 250,
	/** At a spot inside this (m), where it stands and looks about for this long (ms). */
	there: 1,
	dwellMs: 2200,
	/** With its quarry in sight it stands this far off (m), and follows once that is past the other. */
	stand: { near: 34, far: 44 },
	/** Gone to look where it lost it, it stops this far short (m), if it can see the place. */
	look: 14,
	/** Its rounds keep this far in (m, land `outwards`): the streets, not the sand. */
	rounds: RINGS.green[1],
	/**
	 * The order: the arm comes up and is held `raiseMs`, comes down in `dropMs`, and
	 * is not up again for `restMs`. It says a thing twice only if its quarry has
	 * moved `anew` (m) since, or there is somebody with nothing to do.
	 */
	point: { raiseMs: 1100, dropMs: 350, restMs: 5000, anew: 12 },
	/**
	 * The laser: at somebody nearer than `reach` (m) that it sees. The arm is up
	 * `aimMs`, following them for all but the last `lockMs` of it, and then it fires
	 * `range` (m), and rests.
	 */
	laser: { reach: 16, aimMs: 900, lockMs: 250, restMs: 1800, range: 45, from: 1.4, at: 1.1 },
	/**
	 * With a Flower of Life in its laser's way (#3586) it goes round its quarry, no nearer
	 * and no further than this (m), looking for a clear line every so far round (radians).
	 */
	skirt: { near: 6, far: 13, step: Math.PI / 12 },
	/**
	 * In a house: it notices what is behind it only this near (m), and looks round
	 * from a spot this far either way (radians) for this long (ms). Through a narrow
	 * place it goes with its head down and a shoulder first, which takes this long to
	 * get into (ms), at this share of its walk; it starts this far short of one (m).
	 */
	indoors: { near: 1.2, wide: 1.25, lookMs: 2600, duckMs: 450, slow: 0.6, ahead: 0.5 },
	/** Its Scouts watch a house's door from this far off (m). */
	post: 4
} as const;

/** Its senses in guide/alert's words. */
const EYES: AlertTuning = { ...ALERT, ...INVID_SOLDIER, lookMs: 0 };
/** ...on a jet in the sky (#4364), which it only ever points at. */
const EYES_UP = skyward(EYES);

/** Who comes in Earth's waves besides Scouts (`?bigger=`, standard since #3745): in their waves by default (./waveCounts has which: the Soldier, Shock Troopers #3425, the Enforcer #3426 and the Royal Command Battloids #3432); `?bigger=off` is the debug kill switch, or `soldier|trooper|enforcer|pink|green|black` (black, #4359, comes in no wave yet) for "Meet one now". `sim`. */
export type Bigger =
	'off' | 'waves' | 'soldier' | 'trooper' | 'enforcer' | 'pink' | 'green' | 'black';
export function pickBigger(search: string): Bigger {
	const word = new URLSearchParams(search).get('bigger')?.trim().toLowerCase();
	const words = [
		'off',
		'waves',
		'soldier',
		'trooper',
		'enforcer',
		'pink',
		'green',
		'black'
	] as const;
	return words.find((w) => w === word) ?? 'waves';
}

/** Its arm up, or coming down. */
export interface Pointing {
	readonly phase: 'raise' | 'drop';
	readonly ms: number;
	/** Where it points: where it last saw or heard its quarry. */
	readonly at: Vec3;
}
/** Its laser's arm up, or resting. */
export interface Lasing {
	readonly phase: 'aim' | 'rest';
	readonly ms: number;
	/** What it is on. */
	readonly at: Vec3;
}
/** A house it goes over. */
export interface HouseSearch {
	readonly house: number;
	/** On its way to a door; in there; or on its way out. */
	readonly phase: 'to' | 'in' | 'out';
	/** The door it goes by, of the house's. */
	readonly door: number;
	/** The last it knew of its quarry in there, and whether it has still to go and see. */
	readonly at: Vec3;
	readonly fresh: boolean;
	/** The lookouts it has looked round from, and the one it is at or on its way to. */
	readonly looked: readonly number[];
	readonly next: number | null;
	/** The spots left to walk through, and what they lead to; null: it has to think. */
	readonly way: readonly Vec3[];
	readonly bound: 'door' | 'quarry' | 'look' | 'out' | null;
	/** Ms it has looked round from here. */
	readonly dwellMs: number;
	/** Whether the furniture was thrown about when it last thought. */
	readonly wrecked: boolean;
}
/** A house it knows its way about, as it was with its furniture thrown about or not, or is thinking about. */
export interface HouseThought {
	readonly house: number;
	readonly wrecked: boolean;
	/** Ticks it has thought about it: known at `INDOORS.study.ticks`, and counted no further. */
	readonly ticks: number;
}
/** What is a Soldier's own. */
export interface SoldierMind {
	readonly point: Pointing | null;
	/** Ms until its arm can go up again. */
	readonly restMs: number;
	/** Where it last sent them; null once it has lost interest. */
	readonly said: Vec3 | null;
	readonly laser: Lasing | null;
	/** How far it has its head down and a shoulder turned, 0 to 1. */
	readonly duck: number;
	readonly search: HouseSearch | null;
	/** The house whose doors it last had watched. */
	readonly posted?: number;
	/** The houses it has thought about; absent for none. */
	readonly thoughts?: readonly HouseThought[];
}
const FRESH: SoldierMind = {
	point: null,
	restMs: 0,
	said: null,
	laser: null,
	duck: 0,
	search: null
};

/** What it has to go on besides its quarry in its eyes. */
export interface SoldierSenses {
	/** What there is to hear. */
	readonly noise?: readonly Noise[];
	/** The rest of the Invid. */
	readonly others?: readonly Scout[];
	/** Cracked cells the Scouts crowd round: it feels nothing of them, and may see them. */
	readonly lures?: readonly Vec3[];
	readonly fallen?: (building: number) => boolean;
	/** The houses whose furniture has been thrown about (#531). */
	readonly wrecked?: (building: number) => boolean;
	/** The houses about to come down (#3418). */
	readonly rumbles?: readonly Rumble[];
	/** Its own plants that it will not fire through (#3586, ./flowers). Absent: none. */
	readonly shelter?: Shelter;
	/** Where the players are, that it never lands on one (#4163): nothing it knows, or goes by. */
	readonly players?: readonly Vec3[];
}

export interface SoldierStep extends ScoutStep {
	/** Its arm has just gone up, and it calls. */
	readonly calls?: true;
	/** Its arm has come down on this. */
	readonly order?: Order;
	/** Its laser fires, from here, that way (a unit vector). */
	readonly beam?: { readonly from: Vec3; readonly dir: Vec3 };
	/** It has done with a house: nobody need watch its doors. */
	readonly over?: true;
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const toward = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const upright = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const eased = (v: number, to: number, most: number) => v + clamp(to - v, -most, most);
const over = (p: Vec3, by: number): Vec3 => ({ x: p.x, y: p.y + by, z: p.z });

const streets = new WeakMap<ScoutWorld['places'], readonly number[]>();
/** Which of the Scouts' places it goes round: those among the houses, and no Flower of Life. */
function roundsOf({ places }: ScoutWorld): readonly number[] {
	let mine = streets.get(places);
	if (!mine) {
		mine = places.rounds.flatMap((p, k) =>
			p.plant === undefined && outwards(p.x, p.z) < SOLDIER.rounds ? [k] : []
		);
		streets.set(places, mine);
	}
	return mine;
}

/** Whether two making for `a` and for `b` would keep each other off them (`scoutsApart`): some rounds are the one spot twice. */
const oneStop = (a: Spot, b: Spot) => apart(a, b) < SCOUT.apart.least;

/** Whether another Soldier has `place`, where this one (`id`) is going: whoever is nearer keeps it (#4119). */
const beaten = (w: ScoutWorld, place: Spot, here: Spot, id: number, others: readonly Scout[]) =>
	others.some((s) => {
		const theirs = s.kind === 'soldier' && scoutUp(s) && w.places.rounds[s.mind.next];
		if (!theirs || !oneStop(theirs, place)) return false;
		const nearer = apart(here, place) - apart(s.position, place);
		return nearer > 0 || (nearer === 0 && s.id < id);
	});

/** The place on its rounds most worth the walk: left long, not far, not far from the rest of them, and no other Soldier's (#4119). */
function nextRound(
	w: ScoutWorld,
	been: ScoutMind['been'],
	ms: number,
	here: Spot,
	others: readonly Scout[]
): number {
	const near = others.filter((s) => scoutUp(s) && apart(s.position, here) < ORDERS.reach);
	const middle = near.length
		? {
				x: near.reduce((sum, s) => sum + s.position.x, 0) / near.length,
				z: near.reduce((sum, s) => sum + s.position.z, 0) / near.length
			}
		: here;
	const taken = others.flatMap((s) =>
		s.kind === 'soldier' && scoutUp(s) ? (w.places.rounds[s.mind.next] ?? []) : []
	);
	let best = 0;
	let most = -Infinity;
	for (const k of roundsOf(w)) {
		const p = w.places.rounds[k]!;
		if (taken.some((q) => oneStop(p, q))) continue;
		const left = Math.min((ms - been[k]!) / 1000, 600);
		const worth = left - apart(p, here) / SOLDIER.walk - apart(p, middle) / 2;
		if (worth <= most) continue;
		most = worth;
		best = k;
	}
	return best;
}

/** A Soldier stood at `spot`, on its rounds, knowing nothing. */
export function soldierAt(
	w: ScoutWorld,
	spot: Spot,
	heading: number,
	id = 1,
	fallen?: (building: number) => boolean
): Scout {
	const s = scoutAt(w, spot, heading, id, fallen);
	const ground = soldierGround(w.layout, w.world, fallen);
	const position = onGround(ground, ground.free(spot));
	return {
		...s,
		kind: 'soldier',
		soldier: FRESH,
		// It has come a long way: it walks before it flies (#4163).
		flyMs: SOLDIER_WINGS.restMs,
		position,
		before: { position, heading },
		health: { max: SOLDIER.health, left: SOLDIER.health },
		mind: { ...s.mind, next: nextRound(w, s.mind.been, 0, position, []) }
	};
}

const NOBODY: ScoutQuarry = { position: { x: 1e9, y: 0, z: 0 }, afoot: true };

/** Who calls, when `s` does. */
export const callerOf = (s: Scout): Caller => ({
	id: s.id,
	rank: rankOf(s),
	position: s.position
});

/** Whether it sees `q` from in a house: in front of it, or right by it, with nothing between. */
function seesIn(ways: HouseWays, w: ScoutWorld, eye: Vec3, yaw: number, q: ScoutQuarry): boolean {
	const to = over(q.position, q.afoot ? 1.4 : 0.8);
	const far = Math.hypot(to.x - eye.x, to.y - eye.y, to.z - eye.z);
	if (far > (q.afoot ? EYES.sight.foot : EYES.sight.machine)) return false;
	const off = Math.abs(wrap(toward(eye, to) - yaw));
	if (far > SOLDIER.indoors.near && off > (EYES.cone * Math.PI) / 180) return false;
	return seesFrom(ways, w.sight, eye, to);
}

/** Where a house is watched from while it is in there: out from each door, then each side that has none, spaced apart. */
function postsOf(
	w: ScoutWorld,
	{ house, doors }: HouseWays,
	want: number,
	fallen?: (building: number) => boolean
): readonly Place[] {
	return housePosts(w, house, doors, SOLDIER.post, want, fallen);
}

/** The door whose porch `p`, out of the house, is on: by where it is, for the one it makes for may be another. */
function porchAt({ doors }: HouseWays, p: Spot): number {
	const off = ({ gate, at }: HouseWays['doors'][number]) => {
		const [x, z] = [at.x - gate.x, at.z - gate.z];
		const k = clamp(((p.x - gate.x) * x + (p.z - gate.z) * z) / (x * x + z * z), 0, 1);
		return apart(p, { x: gate.x + x * k, z: gate.z + z * k });
	};
	return doors.reduce((best, d, k) => (off(d) < off(doors[best]!) ? k : best), 0);
}

/**
 * The way from `here` to `to`, both in the house. From out on the porch of door
 * `porch` that is over its threshold first: a house's ways end at its walls.
 */
function wayTo(ways: HouseWays, here: Vec3, porch: number | null, to: Vec3): Vec3[] | null {
	if (porch === null) return ways.way(here, to);
	const { gate, out, at, inside } = ways.doors[porch]!;
	const way = ways.way(inside, to);
	// Beside the line in at the door, it goes round by the gate.
	const beside = Math.abs((here.x - at.x) * out.z - (here.z - at.z) * out.x) > 0.1;
	return way && [...(beside ? [{ ...gate, y: here.y }] : []), at, inside, ...way];
}

/** The lookout it has not looked round from that is the shortest walk off, on this floor if there is one. */
function nextLookout(
	ways: HouseWays,
	here: Vec3,
	porch: number | null,
	looked: readonly number[]
): { readonly next: number; readonly way: Vec3[] } | null {
	const off = (l: Lookout) => apart(l, here) + 20 * Math.abs(l.y - here.y);
	const [best] = ways.lookouts
		.flatMap((l, k) => (looked.includes(k) ? [] : [{ l, k }]))
		.sort((a, b) => off(a.l) - off(b.l))
		.slice(0, 3)
		.flatMap(({ l, k }) => {
			const way = wayTo(ways, here, porch, l);
			return way ? [{ next: k, way }] : [];
		})
		.sort((a, b) => wayLong(here, a.way) - wayLong(here, b.way));
	return best ?? null;
}

/** The way out from `here`, by the door that is the shortest walk to `to`. */
function wayOut(
	ways: HouseWays,
	here: Vec3,
	porch: number | null,
	to: Spot,
	y: (p: Spot) => number
) {
	const outs = ways.doors.flatMap((d, door) => {
		const gate = { ...d.gate, y: y(d.gate) };
		// On this door's own porch it is out already.
		const there = porch === door ? null : wayTo(ways, here, porch, d.inside);
		if (!there && porch !== door) return [];
		const way = there ? [...there, d.at, gate] : [gate];
		return [{ door, way, long: wayLong(here, way) + apart(d.gate, to) }];
	});
	return outs.length ? outs.reduce((a, b) => (b.long < a.long ? b : a)) : null;
}

/** The building `p` stands in or on the porch of, if any. */
function houseAt(w: ScoutWorld, p: Vec3): number | undefined {
	const inside = w.indoors?.at(p);
	if (inside !== undefined) return inside;
	const lot = w.layout.buildings.findIndex(
		({ lot: r }) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1
	);
	return lot >= 0 ? lot : w.indoors?.near(p);
}

/** The town as it flies over it (#4163): it lands where it can walk. */
const skyFor = (w: ScoutWorld, fallen?: (building: number) => boolean): Sky => ({
	...skyOf(w.layout, w.world, fallen),
	ground: soldierGround(w.layout, w.world, fallen)
});

/** Where a flight toward `goal` could come down, `short` of it (m), the furthest first: with nothing overhead. */
function* landings(sky: Sky, here: Spot, goal: Spot, short: number): Generator<Spot> {
	const long = apart(here, goal);
	const far = Math.min(SOLDIER_WINGS.maxHop, long - short);
	for (const share of [1, 0.85, 0.7, 0.5]) {
		const k = (far * share) / Math.max(1, long);
		const p = sky.ground.free({
			x: here.x + (goal.x - here.x) * k,
			z: here.z + (goal.z - here.z) * k
		});
		if (skyOpen(sky, p, undefined)) yield p;
	}
}

/** A step of one that is down: it stops, and falls if its house has gone (#3548) or it was shot out of the sky. */
function dead(
	was: Scout,
	w: ScoutWorld,
	dtMs: number,
	fallen?: (building: number) => boolean
): SoldierStep {
	const { position: here } = was;
	const before = { position: here, heading: was.heading };
	// Shot out of the air (#4163), or falling since: onto whatever is under it.
	const house = fallen ? houseAt(w, here) : undefined;
	if (was.flight?.phase === 'air' || (was.drop && !(house !== undefined && fallen?.(house)))) {
		const lying = unKnocked(unflown(was));
		const still: Scout = { ...lying, before, speed: 0, soldier: FRESH, fell: true as const };
		const fell = falling(skyFor(w, fallen), was, still, dtMs);
		const at = fell.scout.position;
		return {
			...bleeding(was, fell.scout, w, dtMs, { ...at, y: floorUnder(w, at, fallen) }),
			...(was.fell ? {} : { down: here }),
			...(fell.landed ? { landed: fell.landed } : {})
		};
	}
	const gone = house !== undefined && !!fallen?.(house);
	const dropping = was.drop !== undefined;
	if (was.fell && !dropping && !gone) return { scout: was };
	const { drop, ...rest } = unKnocked(unflown(was));
	const still: Scout = { ...rest, before, speed: 0, soldier: FRESH, fell: true as const };
	const first = was.fell ? {} : { down: here };
	if (drop === 0 || (!dropping && !gone)) return { ...bleeding(was, still, w, dtMs), ...first };
	const floor = soldierGround(w.layout, w.world, fallen).height(here.x, here.z);
	if (!dropping && here.y <= floor + 1e-6) {
		if (was.fell) return { scout: was };
		return { ...bleeding(was, still, w, dtMs), ...first };
	}
	const dt = dtMs / 1000;
	const v = (drop ?? 0) + FLY.fall * dt;
	const y = Math.max(floor, here.y - v * dt);
	const down = y <= floor;
	const position = { ...here, y };
	const now: Scout = { ...still, position, drop: down ? 0 : v };
	return {
		...bleeding(was, now, w, dtMs, { ...position, y: floor }),
		...first,
		...(down ? { landed: { at: position, speed: v } } : {})
	};
}

/**
 * Where it goes for a clear shot at `at` past its own plant (#3586): the nearest spot round
 * them, either way, that has one. Null: there is none, for they are in among the vines.
 */
function clearOf(ground: OpenGround, here: Spot, at: Vec3, shelter: Shelter): Spot | null {
	const turns = Math.round(Math.PI / SOLDIER.skirt.step);
	for (let k = 1; k <= turns; k++)
		for (const by of [k, -k]) {
			if (shelter(skirting(here, at, by), at)) continue;
			const p = stands(ground, skirting(here, at, by));
			if (p) return p;
		}
	return null;
}
/** The spot `by` steps on round `at` from `here`. */
function skirting(here: Spot, at: Spot, by: number): Spot {
	const { near, far, step } = SOLDIER.skirt;
	const off = clamp(apart(here, at), near, far);
	const a = toward(at, here) + by * step;
	return { x: at.x + Math.sin(a) * off, z: at.z + Math.cos(a) * off };
}
/** On round `at` from `here`, always the same way: a step or two at a time, past what stands there. */
function roundOn(ground: OpenGround, here: Spot, at: Spot): Spot | null {
	for (const by of [2, 3, 4, 1]) {
		const p = stands(ground, skirting(here, at, by));
		if (p) return p;
	}
	return null;
}
/** `p`, if it can stand there. */
const stands = (ground: OpenGround, p: Spot): Spot | null =>
	apart(ground.free(p), p) < 0.05 ? p : null;

/** One fixed step of `was` in `w`, after `quarry` (null: nobody it could see). */
export function stepSoldier(
	was: Scout,
	quarry: ScoutQuarry | null,
	w: ScoutWorld,
	dtMs: number,
	{
		noise,
		others = [],
		lures = [],
		fallen,
		wrecked,
		rumbles = [],
		shelter,
		players = []
	}: SoldierSenses = {}
): SoldierStep {
	if (!scoutUp(was)) return dead(was, w, dtMs, fallen);
	const { position: here, soldier: own = FRESH } = was;
	const before = { position: here, heading: was.heading };
	const t = SOLDIER;
	const dt = dtMs / 1000;
	const ground = soldierGround(w.layout, w.world, fallen);
	if (was.knocked) {
		const inside =
			!!own.search && own.search.phase !== 'to' && w.indoors?.at(here) === own.search.house;
		const speed = Math.hypot(was.knocked.vx, was.knocked.vz);
		const to = { x: here.x + was.knocked.vx * dt, z: here.z + was.knocked.vz * dt };
		const spot = !inside && speed > 1e-6 ? stepOn(ground, here, to, speed * dt) : here;
		const y = inside ? here.y : eased(here.y, ground.height(spot.x, spot.z), t.climb * dt);
		const next = stepKnocked(was.knocked, dtMs);
		const scout: Scout = {
			// Its ball, if it was swelling, goes out (#4163).
			...onFeet(unKnocked(was), was.flyMs ?? 0),
			position: { x: spot.x, y, z: spot.z },
			before,
			speed: 0,
			mind: { ...was.mind, ms: was.mind.ms + dtMs, thinkMs: 0, way: [] },
			soldier: { ...own, point: null, laser: null },
			...(next ? { knocked: next } : {})
		};
		return bleeding(was, scout, w, dtMs);
	}

	// The house it goes over, and whether it is in it, or at its door.
	const rooms = w.indoors;
	let search = own.search && rooms && !fallen?.(own.search.house) ? own.search : null;
	const thrown = (id: number) => !!wrecked?.(id);
	const thought = (id: number) =>
		own.thoughts?.find((h) => h.house === id && h.wrecked === thrown(id));
	const knows = (id: number) => (thought(id)?.ticks ?? 0) >= INDOORS.study.ticks;
	/** Whether it goes by the furniture of `id` as thrown about: in a house it goes over, not till it has thought again. */
	const goesBy = (id: number) =>
		own.search?.house === id && !knows(id) ? own.search.wrecked : thrown(id);
	const waysIn = (id: number) => rooms!.house(id, goesBy(id));
	const ways = search && waysIn(search.house);
	const within = !!search && search.phase !== 'to';
	const inHouse = within && rooms!.at(here) === search!.house;

	/** It is after a jet up in the air (#4364): it points the rest at it, and stays where it is. */
	const jet = !!quarry?.flying;
	// What it sees and hears, itself.
	const eye = over(here, t.eye - 0.3 * own.duck);
	const looked = stepAlert(
		was.alert,
		w.sight,
		eye,
		upright(was.heading),
		{ ...(quarry ?? NOBODY), ...(noise?.length ? { noise } : {}) },
		dtMs,
		jet ? EYES_UP : EYES,
		null,
		inHouse
			? () => (quarry && seesIn(ways!, w, eye, was.heading, quarry) ? 'open' : null)
			: undefined
	);
	let alert = placed(looked.alert, quarry, { ground });
	const sees = alert.state === 'spotted' && alert.sees;
	const known = alert.state === 'unaware' ? null : alert.at;
	const off = known ? apart(known, here) : Infinity;
	const landsOff = () => {
		const sky = skyFor(w, fallen);
		return [
			...keptOff(players, SOLDIER_WINGS.room),
			...others.flatMap((o) => landsBy(sky, was, o, 0.4))
		];
	};
	if (was.flight) {
		// Its ball swelling, in the air, or just down (#4163): it looks and listens, and does nothing else.
		const sky = skyFor(w, fallen);
		const { scout, landed } = aloft(sky, was, landsOff(), dtMs, SOLDIER_WINGS, t.turn, known);
		const now: Scout = {
			...scout,
			before,
			alert,
			mind: { ...was.mind, ms: was.mind.ms + dtMs, thinkMs: 0, way: [] },
			soldier: {
				...own,
				...{ point: null, laser: null, duck: 0 },
				restMs: Math.max(0, own.restMs - dtMs),
				said: known ? own.said : null
			}
		};
		const at = now.position;
		const over = scout.flight?.phase === 'air';
		return {
			...bleeding(was, now, w, dtMs, over ? { ...at, y: floorUnder(w, at, fallen) } : at),
			...(landed ? { step: at, landed } : {}),
			...(looked.raised ? { raised: looked.raised } : {})
		};
	}
	/** Whether it faces `p`, near enough. */
	const faces = (p: Spot) => Math.abs(wrap(toward(here, p) - was.heading)) < 0.5;

	// A house is coming down on it: that before anything (#3418).
	const falls = shakenBy(rumbles, here, sees);
	const flees = falls && !within ? clearOfFall(falls, here, ground.free) : null;
	/** In it, or at its door, it makes for the way out. */
	const leaves = !!falls && within;
	const scared = !!flees || leaves;

	// From higher up: called, it stands and looks; sent, it goes, with nothing of its own to say but what it sees.
	let { told } = was;
	// Something is there, and it has not made out what: it stops and looks.
	const halts = scared
		? undefined
		: (told?.look ?? (alert.sees && !sees && quarry ? quarry.position : undefined));
	const sent = told?.phase === 'go' ? told : null;

	// Its quarry in a house, as far as it knows, or gone in at the door of one: it goes in after it.
	const lead = known ?? sent?.at ?? null;
	// Seen going over it in the air (#4260), they are not in it.
	const inIt = (p: Vec3) => rooms!.at(quarry?.aloft ? quarry.position : p);
	const found = lead && rooms && !jet ? (sees ? inIt(lead) : rooms.near(lead)) : undefined;
	const taken = (id: number) => others.some((s) => s.soldier?.search?.house === id);
	const wanted = found === undefined || fallen?.(found) || taken(found) ? undefined : found;
	// It thinks about one house at a time, that one it is in first: what it has made of it counts from the next step.
	const thinks = [search?.house, wanted].find((id) => id !== undefined && !knows(id));
	let { thoughts } = own;
	if (thinks !== undefined) {
		const had = thought(thinks);
		const now = { house: thinks, wrecked: thrown(thinks), ticks: (had?.ticks ?? 0) + 1 };
		rooms!.study(now.house, now.wrecked, now.ticks);
		thoughts = [...(thoughts ?? []).filter((h) => h !== had), now];
	}
	const house =
		wanted === undefined ||
		(!knows(wanted) && wanted !== search?.house) ||
		!waysIn(wanted).doors.length
			? undefined
			: wanted;
	if (search && lead && (apart(lead, search.at) > 1 || Math.abs(lead.y - search.at.y) > 1)) {
		const fresh = { at: lead, fresh: true, looked: [], next: null, dwellMs: 0 };
		const bound = search.bound === 'door' ? search.bound : null;
		if (house === search.house)
			search = { ...search, ...fresh, bound, phase: within ? 'in' : 'to' };
		else search = within ? { ...search, ...fresh, fresh: false, bound: null, phase: 'out' } : null;
	} else if (!search && house !== undefined && lead && !scared) {
		const { doors } = waysIn(house);
		const off = doors.map((d) =>
			wayLong(
				here,
				ground.way(here, d.gate).map((p) => ({ ...p, y: 0 }))
			)
		);
		search = {
			house,
			phase: 'to',
			door: off.indexOf(Math.min(...off)),
			at: lead,
			fresh: true,
			looked: [],
			next: null,
			way: [],
			bound: null,
			dwellMs: 0,
			wrecked: goesBy(house)
		};
	}
	if (search && flees) search = null;
	if (search && leaves && search.phase !== 'out') search = { ...search, phase: 'out', bound: null };

	// Its arm.
	const restMs = Math.max(0, own.restMs - dtMs);
	let point = own.point && {
		...own.point,
		ms: own.point.ms + dtMs,
		at: own.point.phase === 'raise' ? (known ?? own.point.at) : own.point.at
	};
	let { said } = own;
	if (!known) said = null;
	let rests = restMs;
	let calls = false;
	let order: Order | null = null;
	let { posted } = own;
	if (point?.phase === 'raise' && point.ms >= t.point.raiseMs) {
		const { at } = point;
		const leave = lures.filter((l) => clearLine(w.sight, eye, over(l, 0.4)));
		const want = Math.max(4, others.filter((s) => !s.kind && scoutUp(s)).length);
		const posts = house === undefined ? undefined : postsOf(w, waysIn(house), want, fallen);
		if (house !== undefined) posted = house;
		order = { by: was.id, rank: RANK.soldier, at, leave, ...(posts ? { posts } : {}) };
		point = { phase: 'drop', ms: 0, at };
		said = at;
		rests = t.point.restMs;
	} else if (point?.phase === 'drop' && point.ms >= t.point.dropMs) point = null;

	// Its laser, for somebody close.
	let laser = own.laser && { ...own.laser, ms: own.laser.ms + dtMs };
	let beam: SoldierStep['beam'];
	// Never through its own plant (#3586): its arm comes down.
	const barred = holdsFire(shelter, [here], [known, laser?.phase === 'aim' ? laser.at : null]);
	if (barred && laser?.phase === 'aim') laser = null;
	if (laser?.phase === 'aim') {
		if (sees && quarry && laser.ms < t.laser.aimMs - t.laser.lockMs)
			laser = { ...laser, at: over(quarry.position, t.laser.at) };
		if (laser.ms >= t.laser.aimMs) {
			const from = over(here, t.laser.from);
			const way = { x: laser.at.x - from.x, y: laser.at.y - from.y, z: laser.at.z - from.z };
			const far = Math.hypot(way.x, way.y, way.z) || 1;
			beam = { from, dir: { x: way.x / far, y: way.y / far, z: way.z / far } };
			laser = { phase: 'rest', ms: 0, at: laser.at };
		}
	} else if (laser && laser.ms >= t.laser.restMs) laser = null;
	if (scared) point = laser = null;
	// Halfway through a doorway is no place to stop, but with somebody right in the way.
	const tight = within && ways!.tight(here);
	const squeezes = tight && !!search?.way.length && !(sees && off < 1.6);
	/** From in a house, what it sees over it may not hit over: then it comes nearer. */
	const shoots = () =>
		!inHouse ||
		seesFrom(ways!, w.sight, over(here, t.laser.from), over(quarry!.position, t.laser.at));
	const close =
		!scared && !squeezes && !barred && !jet && sees && !!quarry && off < t.laser.reach && shoots();
	if (!laser && !point && !halts && close && faces(known!))
		laser = { phase: 'aim', ms: 0, at: over(quarry!.position, t.laser.at) };

	// Something to say, and somebody to say it to.
	if (
		!scared &&
		!within &&
		!point &&
		!rests &&
		known &&
		!halts &&
		laser?.phase !== 'aim' &&
		(sees || !sent)
	) {
		const me = callerOf(was);
		const hear = others.filter((s) => heeds(s, me));
		const idle = (s: Scout) =>
			(s.alert.state === 'unaware' && !s.told?.post) ||
			lures.some((l) => apart(l, s.position) < ORDERS.leave);
		const watched = house === undefined || posted === house;
		if (
			hear.length &&
			(!watched || !said || apart(said, known) > t.point.anew || hear.some(idle))
		) {
			point = { phase: 'raise', ms: 0, at: known };
			calls = true;
		}
	}
	const busy = !squeezes && (!!halts || !!point || laser?.phase === 'aim');

	// Where it goes, and what it looks at there.
	let mind: ScoutMind = {
		...was.mind,
		ms: was.mind.ms + dtMs,
		thinkMs: was.mind.thinkMs - dtMs
	};
	/** One of its own it can see that is after somebody: worth walking after, whoever it is. */
	const chaser =
		known || busy || sent || search
			? undefined
			: others.find(
					(s) =>
						scoutUp(s) &&
						s.alert.state === 'spotted' &&
						apart(s.position, here) < ORDERS.reach &&
						clearLine(w.sight, eye, over(s.position, 1.5))
				);
	/** Round them, for a clear line past its own plant; in among the vines they give it none, and it goes on round while it has them. */
	const skirts =
		barred && shelter && known && off < t.laser.reach
			? (clearOf(ground, here, known, shelter) ??
				(alert.state === 'spotted' ? roundOn(ground, here, known) : null))
			: null;
	let goal: Spot | null = null;
	/** Flying there, it comes down this far short (m): short of its quarry, or of a door (#4163). */
	const short = search ? 8 : sees ? t.stand.near : known || chaser ? t.look : sent ? 10 : 0;
	let look: Spot | null = halts ?? (laser?.phase === 'aim' ? laser.at : (point?.at ?? known));
	if (flees) {
		goal = flees;
		look = null;
	} else if (busy) mind = { ...mind, dwellMs: 0 };
	else if (within) mind = { ...mind, dwellMs: 0 };
	else if (search) {
		goal = waysIn(search.house).doors[search.door]!.gate;
		look = null;
		if (apart(goal, here) < t.there) {
			const { gate, at, inside } = waysIn(search.house).doors[search.door]!;
			const way = [{ ...gate, y: ground.height(gate.x, gate.z) }, at, inside];
			search = { ...search, phase: 'in', way, bound: 'door' };
			goal = null;
		}
	} else if (skirts) goal = skirts;
	else if (sent && !sees) goal = off > t.there ? sent.at : null;
	else if (jet && known) goal = null;
	else if (sees) goal = off > (was.speed > 0.1 ? t.stand.near : t.stand.far) ? known : null;
	else if (known) goal = off > t.look || !clearLine(w.sight, eye, over(known, 1.2)) ? known : null;
	else if (chaser) {
		look = chaser.position;
		goal = apart(look, here) > t.look ? look : null;
	} else {
		let place = w.places.rounds[mind.next];
		// Nudged off it by one going by as it stands there, it has still got to it (#4119).
		const arrived =
			!!place && apart(ground.free(place), here) < (mind.dwellMs > 0 ? SCOUT.apart.least : t.there);
		if (arrived && mind.dwellMs >= t.dwellMs) {
			const been = mind.been.map((ms, k) => (k === mind.next ? mind.ms : ms));
			const next = nextRound(w, been, mind.ms, here, others);
			mind = { ...mind, been, next, dwellMs: 0, thinkMs: 0 };
			place = w.places.rounds[next];
		} else if (place && beaten(w, place, here, was.id, others)) {
			const next = nextRound(w, mind.been, mind.ms, here, others);
			mind = { ...mind, next, dwellMs: 0, thinkMs: 0 };
			place = w.places.rounds[next];
		} else mind = { ...mind, dwellMs: arrived ? mind.dwellMs + dtMs : 0 };
		look = place?.look ?? null;
		goal = arrived && mind.dwellMs > 0 ? null : (place ?? null);
	}
	let hop: Landing | null = null;
	if (goal && apart(ground.free(goal), here) < t.there * 0.6) goal = null;
	if (!goal) mind = { ...mind, way: [], thinkMs: 0 };
	else if (mind.thinkMs <= 0) {
		const way = ground.way(here, goal);
		const sky = was.flyMs || flees || skirts || jet ? null : skyFor(w, fallen);
		if (sky && skyOpen(sky, here, undefined)) {
			const walk = wayLong(
				here,
				way.map((p) => ({ ...p, y: here.y }))
			);
			const going = { here, goal, walk, pace: t.walk, lead: known, taken: landsOff() };
			hop = hopTo(sky, going, landings(sky, here, goal, short), SOLDIER_WINGS);
		}
		// It stops first, and thinks again.
		mind = { ...mind, way: hop ? [] : way, thinkMs: t.thinkMs };
	}
	let { way } = mind;
	while (way.length > 1 && apart(way[0]!, here) < 0.3) way = way.slice(1);
	if (way !== mind.way) mind = { ...mind, way };

	/** Its head goes down and a shoulder round, or back. */
	const ducks = (to: 0 | 1) => clamp(own.duck + (to ? dtMs : -dtMs) / t.indoors.duckMs, 0, 1);
	const ended = () => !!own.search && !search;
	const done = (went: Scout): SoldierStep => {
		const lifts = hop && was.speed < 0.05 ? hop : null;
		const now = onFeet(went, (was.flyMs ?? 0) - dtMs, lifts);
		const { walked, position } = now;
		const steps = Math.floor(walked / t.stride) > Math.floor(was.walked / t.stride);
		return {
			...bleeding(was, now, w, dtMs),
			...(steps ? { step: position } : {}),
			...(looked.raised ? { raised: looked.raised } : {}),
			...(calls ? { calls: true as const } : {}),
			...(order ? { order } : {}),
			...(beam ? { beam } : {}),
			...(ended() ? { over: true as const } : {})
		};
	};
	const minds = (duck: number): SoldierMind => ({
		point,
		restMs: rests,
		said,
		laser,
		duck,
		search,
		// Its Scouts let go, the same house is to be watched again another time.
		...(posted === undefined || ended() ? {} : { posted }),
		...(thoughts ? { thoughts } : {})
	});

	if (within && search && ways) {
		const now = goesBy(search.house);
		if (now !== search.wrecked)
			search = { ...search, wrecked: now, ...(search.bound === 'door' ? {} : { bound: null }) };
		const height = (p: Spot) => ground.height(p.x, p.z);
		const porch = inHouse ? null : porchAt(ways, here);
		const stands = busy || (sees && !squeezes && (close || off < 1.6));
		if (sees && !stands && search.phase === 'in' && search.bound === 'look')
			search = { ...search, fresh: true, bound: null };
		// Got to where it was going: it has seen that; it looks round; or it is out.
		if (!search.way.length && !stands) {
			if (search.bound === 'door') search = { ...search, bound: null };
			else if (search.bound === 'quarry') search = { ...search, fresh: false, bound: null };
			else if (search.bound === 'look') {
				const dwellMs = search.dwellMs + dtMs;
				search =
					dwellMs < t.indoors.lookMs
						? { ...search, dwellMs }
						: { ...search, dwellMs: 0, bound: null, looked: [...search.looked, search.next!] };
			}
		}
		if (search.phase === 'in' && !search.bound && !stands) {
			const to = search.fresh ? wayTo(ways, here, porch, search.at) : null;
			const next = to ? null : nextLookout(ways, here, porch, search.looked);
			if (to) search = { ...search, way: to, bound: 'quarry' };
			else if (next) search = { ...search, ...next, fresh: false, bound: 'look' };
			else {
				// It has looked everywhere: whoever it was is not here.
				search = { ...search, phase: 'out' };
				alert = createAlert();
				if (sent && rooms!.near(sent.at) === search.house) told = undefined;
			}
		}
		if (search.phase === 'out' && !search.bound) {
			const out = wayOut(ways, here, porch, lead ?? here, height);
			if (out) search = { ...search, door: out.door, way: out.way, bound: 'out' };
		}
		let path = search.way;
		while (path.length && apart(path[0]!, here) < 0.02) path = path.slice(1);
		const [to] = path;
		const goes = !!to && !stands;
		const far = to ? apart(to, here) : 0;
		const lookout = search.bound === 'look' && !path.length ? ways.lookouts[search.next!] : null;
		const facing = goes
			? toward(here, to)
			: look && apart(look, here) > 0.3 && (busy || sees)
				? toward(here, look)
				: lookout
					? lookout.yaw +
						t.indoors.wide * Math.sin((search.dwellMs / t.indoors.lookMs) * 2 * Math.PI)
					: was.heading;
		const heading = wrap(
			was.heading + clamp(wrap(facing - was.heading), -t.turn * dt, t.turn * dt)
		);
		const by = goes ? Math.min(1, t.indoors.ahead / Math.max(far, 1e-6)) : 0;
		const on = to
			? { x: here.x + (to.x - here.x) * by, y: here.y, z: here.z + (to.z - here.z) * by }
			: here;
		const narrow = tight || ways.tight(on);
		const duck = ducks(narrow ? 1 : 0);
		const pace = narrow ? t.walk * t.indoors.slow * (duck > 0.95 ? 1 : 0.4) : t.walk;
		const wish = goes
			? Math.min(pace, Math.sqrt(2 * t.brake * wayLong(here, path))) *
				Math.max(0, Math.cos(wrap(facing - heading)))
			: 0;
		const speed = eased(was.speed, wish, (wish > was.speed ? t.accel : t.brake) * dt);
		const gone = goes ? Math.min(1, (speed * dt) / Math.max(far, 1e-6)) : 0;
		const position = to
			? {
					x: here.x + (to.x - here.x) * gone,
					y: here.y + (to.y - here.y) * gone,
					z: here.z + (to.z - here.z) * gone
				}
			: here;
		search = { ...search, way: path };
		// Out at the gate: the street again.
		if (search.phase === 'out' && search.bound === 'out' && !path.length) search = null;
		const next: { -readonly [K in keyof Scout]: Scout[K] } = { ...was };
		if (!told) delete next.told;
		return done({
			...next,
			position,
			heading,
			before,
			speed: goes ? speed : 0,
			walked: was.walked + apart(position, here),
			alert,
			mind,
			soldier: minds(duck)
		});
	}

	// Its body.
	const to = way[0];
	const left = way.reduce((d, p, k) => d + apart(p, k ? way[k - 1]! : here), 0);
	const going = !!to && left > 0.05;
	const facing = going
		? toward(here, to)
		: look && apart(look, here) > 0.3
			? toward(here, look) +
				(known || busy ? 0 : 0.7 * Math.sin((mind.dwellMs / t.dwellMs) * 2 * Math.PI))
			: was.heading;
	const turned = wrap(facing - was.heading);
	const heading = wrap(was.heading + clamp(turned, -t.turn * dt, t.turn * dt));
	const wish = going
		? Math.min(t.walk, Math.sqrt(2 * t.brake * left)) *
			Math.max(0, Math.cos(wrap(facing - heading)))
		: 0;
	const speed = eased(was.speed, wish, (wish > was.speed ? t.accel : t.brake) * dt);
	const gone = Math.min(speed * dt, going ? left : speed * dt);
	const clear = ground.out({
		x: here.x + Math.sin(heading) * gone,
		z: here.z + Math.cos(heading) * gone
	});
	// Put out of something's way too, no faster than it walks.
	const k = Math.min(1, (t.walk * dt) / Math.max(1e-9, apart(clear, here)));
	const spot = { x: here.x + (clear.x - here.x) * k, z: here.z + (clear.z - here.z) * k };
	const y = eased(here.y, ground.height(spot.x, spot.z), t.climb * dt);
	const position = { x: spot.x, y, z: spot.z };
	const walked = was.walked + apart(position, here);
	return done({
		...was,
		position,
		heading,
		before,
		speed,
		walked,
		alert,
		mind,
		soldier: minds(ducks(0))
	});
}
