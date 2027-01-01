/**
 * How the Invid arrive on Earth (#3431). David: "New waves of invid appear from
 * the sky". So a wave is something seen coming: small pink lights high up, a few
 * seconds of wondering, then shapes, then dust where they touch down. How many
 * and on which side can be counted from the street, and there is time to choose.
 *
 * - **Where.** On the open sand outside the ruins (`openSand`), in the bunches
 *   ./invidWaves lays out: on nothing that stands or is parked there, clear of each
 *   other, and never close to the player. Whoever would, comes down elsewhere: that
 *   is this module's rule for them, and nothing any of them knows.
 * - **How.** Each by its kind (./arrivals). Straight down on its ball of thrust,
 *   steadily, slowing over the last of it (`heightAt`).
 * - **What it knows.** Nothing of the player (Decision 0021): it neither looks nor
 *   listens nor takes an order till it stands on the sand. A wave a torn Flower of
 *   Life called (#3227) knows where that is, as it always did.
 * - **Hit on the way down,** it falls, and is done for: but for the big ones
 *   (`tough`), which fall only once killed.
 *
 * It is a `Flight` (./scoutFly) with `sky` on it, so all that asks whether an Invid
 * is in the air has the right answer already. Whoever it is, `comesDown` steps it
 * till it is on its feet; from there its own mind has it.
 *
 * A Royal Command Battloid (#3432, ./royal) never lands with them, so nothing here steps it.
 *
 * Engine-free, nothing random, on the fixed tick. Taste call (taste:pacing): what
 * each does is Scout's pick and every number a guess, not yet seen by David.
 */
import { clamp } from '../math';
import { STEP_MS } from '../loop';
import type { Run, RunRules } from '../run';
import { isGone, type World } from '../world/world';
import { reachOf } from '../collision/reach';
import { HIVE } from './hive';
import { outwards, RINGS } from './land';
import { ENFORCER_WINGS, SOLDIER_WINGS } from './bigFly';
import { atMesa } from './mesa';
import { EDGE_WIDE, openGroundOf, STANDS, type Spot } from './openGround';
import { atYard } from './passage';
import { scoutUp, stepScout, type Scout, type ScoutStep, type ScoutWorld } from './scout';
import { FLY } from './scoutFly';
import { stormDepth } from './storm';
import { ARRIVALS, inSky, skyOn } from './arrivals';

export const SKYFALL = {
	/** A bunch comes down about this far out (m, land `outwards`): bare sand, and well short of the storm (#3815). */
	out: 478,
	/** They come down this far from each other (m)... */
	apart: 9,
	/** ...this far from anything that stands or is parked there... */
	room: 6,
	/** ...and never nearer the player than this. */
	clear: 90,
	/** This long before it is down (ms) it is sure of its spot, whoever comes near. */
	sureMs: 3000,
	/** Each of a bunch is this much later than the last (ms): one after another, not all at once. */
	lateMs: 450,
	/** How fast it sinks, and as it touches down (m/s), slowing over the last `slowMs`. */
	sinks: 10,
	lands: 7,
	slowMs: 3000,
	/** It comes in from this much further out than it lands (m). */
	slant: 40,
	/** Making for another spot, it goes no faster than this along (m/s). */
	shifts: 30
} as const;

/** Where `s` will come down; null once it has. */
export const landsAt = (s: Scout): Spot | null => (inSky(s) ? s.flight!.to : null);

/** How high over where it lands one is, this long before it does (m). */
export function heightAt(leftMs: number): number {
	const { sinks, lands, slowMs } = SKYFALL;
	const [left, slow] = [Math.max(0, leftMs) / 1000, slowMs / 1000];
	const t = Math.min(left, slow);
	return lands * t + ((sinks - lands) * t * t) / (2 * slow) + sinks * (left - t);
}
/** ...and how fast it is sinking then (m/s). */
const sinkAt = (leftMs: number) =>
	SKYFALL.lands + (SKYFALL.sinks - SKYFALL.lands) * clamp(leftMs / SKYFALL.slowMs, 0, 1);

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** What stands out on the sand, on plan: low things too, which an Invid could walk over. */
function standingOut(world: World) {
	return world.boxes.flatMap((e) => {
		if (!(e.layers & STANDS) || isGone(world, e)) return [];
		const { x, z } = e.box.center;
		const r = reachOf(e.box);
		if (r.x > EDGE_WIDE || r.z > EDGE_WIDE || outwards(x, z) + r.x + r.z < RINGS.sand[0]) return [];
		return [{ x0: x - r.x, x1: x + r.x, z0: z - r.z, z1: z + r.z }];
	});
}

/** Whether a spot is open sand as things stand now, for a few looks at once: `cars` are where the ones that move are. */
function sandOf(
	{ layout, world }: ScoutWorld,
	cars: readonly Spot[],
	fallen?: (building: number) => boolean
): (p: Spot) => boolean {
	const ground = openGroundOf(layout, world, fallen);
	const standing = standingOut(world);
	const { room } = SKYFALL;
	return (p) =>
		outwards(p.x, p.z) >= RINGS.sand[1] &&
		stormDepth(p.x, p.z) === 0 &&
		!atMesa(p.x, p.z, 12) &&
		!atYard(p.x, p.z) &&
		apart(ground.free(p), p) < 1e-6 &&
		cars.every((c) => apart(c, p) > room) &&
		standing.every(
			(r) =>
				Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1), Math.max(r.z0 - p.z, 0, p.z - r.z1)) > room
		);
}
/** Whether one could come down at `p`. */
export const openSand = (rules: RunRules, cars: readonly Spot[], p: Spot): boolean =>
	sandOf(rules.scouts!.world, cars, rules.ruins?.fallen)(p);
/** ...any of `run`'s. */
export const sandIn = (run: Run, rules: RunRules): ((p: Spot) => boolean) =>
	sandOf(rules.scouts!.world, run.cars ?? [], rules.ruins?.fallen);

/**
 * `s`, that would stand at its own spot, up in the sky over it instead: the `nth` of its
 * bunch. With a `hive` (#4365) it starts at the crown of that, and goes up and over from there.
 */
export function fromSky(s: Scout, nth: number, hive?: Spot): Scout {
	const { ms, then } = ARRIVALS[s.kind ?? 'scout'];
	if (then === 'flies') return s;
	const leftMs = ms + nth * SKYFALL.lateMs;
	const { x, y, z } = s.position;
	const away = Math.hypot(x, z) || 1;
	const position = hive
		? { x: hive.x, y: HIVE.launch.up, z: hive.z }
		: {
				x: x + (x / away) * SKYFALL.slant,
				y: y + heightAt(leftMs),
				z: z + (z / away) * SKYFALL.slant
			};
	return {
		...s,
		position,
		before: { position, heading: s.heading },
		flight: {
			phase: 'air',
			ms: 0,
			to: { x, z },
			vy: -sinkAt(leftMs),
			// A Scout flies with its legs out behind it; a Soldier comes down standing.
			legs: s.kind ? 0 : 1,
			sky: { leftMs, ...(hive ? { rises: true as const } : {}) }
		}
	};
}

/** Another spot for one at `here`, `leftMs` from landing, that was making for `to`: the nearest to that it can still get to. */
function elsewhere(
	here: Spot,
	to: Spot,
	leftMs: number,
	player: Spot,
	good: (p: Spot) => boolean
): Spot {
	const far = (SKYFALL.shifts * leftMs) / 1000;
	let best = to;
	let least = Infinity;
	for (const off of [20, 60, 110, 170])
		for (let k = 0; k < 16; k++) {
			const a = (k / 16) * 2 * Math.PI;
			const r = SKYFALL.clear + off;
			const p = { x: player.x + Math.sin(a) * r, z: player.z + Math.cos(a) * r };
			const d = apart(p, to);
			if (d < least && apart(p, here) <= far && good(p)) [best, least] = [p, d];
		}
	return best;
}

/**
 * One step of `was`, one of `now`, if it is coming down out of the sky, or was
 * killed doing it; null for any other, whose own mind steps it.
 */
export function comesDown(
	was: Scout,
	run: Run,
	rules: RunRules,
	now: readonly Scout[]
): (ScoutStep & { readonly touched?: Scout['position'] }) | null {
	const world = rules.scouts!.world;
	const fallen = rules.ruins?.fallen;
	const flight = skyOn(was);
	// A Shock Trooper or an Enforcer has no falling of its own: shot down, it falls as a Scout does.
	const wreck =
		!scoutUp(was) &&
		(!!flight ||
			((was.kind === 'shockTrooper' || was.kind === 'enforcer') && was.drop !== undefined));
	if (wreck) {
		const out = stepScout(was, null, world, STEP_MS, fallen);
		return out.landed ? { ...out, touched: out.landed.at } : out;
	}
	if (!flight) return null;
	const kind = was.kind ?? 'scout';
	if (flight.phase === 'air' && was.health.left < was.health.max && !ARRIVALS[kind].tough) {
		const done = { ...was, health: { ...was.health, left: 0 } };
		return stepScout(done, null, world, STEP_MS, fallen);
	}
	const before = { position: was.position, heading: was.heading };
	const ms = flight.ms + STEP_MS;
	if (flight.phase !== 'air') {
		// On its feet, its ball going out: then it is its own.
		if (ms < FLY.outMs) return { scout: { ...was, before, flight: { ...flight, ms } } };
		const stood: { -readonly [K in keyof Scout]: Scout[K] } = { ...was, before };
		delete stood.flight;
		return { scout: stood };
	}
	const { position: here } = was;
	const { leftMs: had, rises } = flight.sky;
	const leftMs = Math.max(0, had - STEP_MS);
	let to: Spot = flight.to;
	const player = run.drive ?? run.foot?.position;
	const cars = run.cars ?? [];
	const taken = () =>
		(player && apart(player, to) < SKYFALL.clear) || cars.some((c) => apart(c, to) <= SKYFALL.room);
	if (leftMs > SKYFALL.sureMs && taken()) {
		const others = now.flatMap((o) =>
			o.id === was.id || !scoutUp(o) ? [] : [landsAt(o) ?? o.position]
		);
		const sand = sandIn(run, rules);
		to = elsewhere(
			here,
			to,
			leftMs,
			player ?? to,
			(p) => others.every((o) => apart(o, p) >= SKYFALL.apart) && sand(p)
		);
	}
	// Out of the hive (#4365) each waits its turn in there, then goes straight up before it goes along.
	const { straightMs, speed: rise } = HIVE.launch;
	const late = had - ARRIVALS[kind].ms;
	const waits = !!rises && late > 0;
	// Along, so as to be over its spot as it gets down to it.
	const k = rises && late > -straightMs ? 0 : had > 0 ? Math.min(1, STEP_MS / had) : 1;
	const ground = openGroundOf(world.layout, world.world, fallen).height(to.x, to.z);
	const up = heightAt(leftMs);
	const position = {
		x: here.x + (to.x - here.x) * k,
		// Its spot moved onto higher ground: it stops sinking till it is as it should be.
		y: Math.min(here.y + (rises && !waits ? (rise * STEP_MS) / 1000 : 0), ground + up),
		z: here.z + (to.z - here.z) * k
	};
	const down = leftMs === 0;
	const { restMs } =
		kind === 'enforcer' ? ENFORCER_WINGS : kind === 'soldier' ? SOLDIER_WINGS : FLY;
	const legs = was.kind ? 0 : Math.min(1, up / FLY.feet);
	return {
		scout: {
			...was,
			position,
			before,
			// It has flown: it rests before it does again, but for one that digs in.
			...(down && was.kind !== 'shockTrooper' ? { flyMs: restMs } : {}),
			flight: {
				...flight,
				phase: down ? 'out' : 'air',
				ms: down ? 0 : ms,
				to,
				vy: down ? 0 : -sinkAt(leftMs),
				legs,
				sky: { leftMs, ...(rises ? { rises } : {}) }
			}
		},
		...(down
			? {
					step: position,
					landed: { at: position, speed: SKYFALL.lands },
					touched: position
				}
			: {})
	};
}
