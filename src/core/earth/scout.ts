/**
 * The Invid Scout (#2895; the design is #2734): one small, quick, clawed thing
 * that walks the Earth town. It has to reach you to hurt you, and all it knows
 * of you is what its own eyes have told it.
 *
 * By Decision 0021 it is given senses and things it cares about, and no tricks:
 *
 * - **What it senses.** Its eyes (guide/alert `stepAlert`, the city's own, with
 *   guide/skill `INVID_SCOUT`), a look a step. A blow tells it where it came from.
 * - **What it knows.** Where it last saw its quarry and which way that was
 *   heading, which places it has looked in since, and how long ago it was last
 *   at each place on its rounds. Never where a quarry it cannot see is.
 * - **What it cares about,** the first of these there is: the quarry; where it
 *   lost it, then the places near there it has not looked in yet
 *   (guide/search); the place on its rounds it has left the longest.
 * - **What it can do.** Walk anywhere on the ground, round what stands there
 *   (./openGround), and swipe with a claw at what is in reach.
 *
 * So looking in at a window, coming round behind a house, or giving up and
 * going back to its rounds are nowhere written as such.
 *
 * Its quarry is handed to `stepScout`, never "the player". Everything it
 * remembers is on its own record, stepped on the fixed tick; nothing here rolls
 * a die but the order of its first round, off the town's own seed. Engine-free.
 *
 * Taste call (taste:pacing): every number in SCOUT is Scout's pick or a guess,
 * not yet seen by David.
 */
import { seeded } from '../breach/random';
import type { CityLayout, Rect } from '../city/layout';
import { box, type Box } from '../collision/proxy';
import { createHealth, isDown, type Health } from '../combat/damage';
import {
	ALERT,
	clearLine,
	createAlert,
	stepAlert,
	type Alert,
	type AlertTuning
} from '../guide/alert';
import type { RoamWorld } from '../guide/roam';
import { searchGoal, stepSearch, type Search, type Searcher } from '../guide/search';
import { INVID_SCOUT } from '../guide/skill';
import { clamp, type Quat, type Vec3 } from '../math';
import type { World } from '../world/world';
import { onGround, openGroundOf, type OpenGround, type Spot, type Standing } from './openGround';

export const SCOUT = {
	/** Its body, metres (Canon.md, official): 2.5 high, 3.75 wide, 3.25 deep. */
	size: { x: 3.75, y: 2.5, z: 3.25 },
	/** Its eye, over the ground (m). */
	eye: 1.7,
	/**
	 * Ground speeds, m/s: on its rounds, looking for what it lost, and after it.
	 * The last is canon's 64 km/h: no one outruns it on foot (a sprint is 8.5),
	 * and a Cyclone leaves it behind.
	 */
	speed: { rounds: 6, search: 10, chase: 64 / 3.6 },
	/** m/s² getting up to speed and pulling up. */
	accel: 16,
	brake: 30,
	/** Radians a second it turns, and how slow it goes when it faces quite the wrong way, as a share. */
	turn: 4.2,
	about: 0.2,
	/** m/s up or down as it climbs over a car or a pile. */
	climb: 7,
	/** It works out where to go this often, ms. */
	thinkMs: 100,
	/** At a spot it was making for inside this, m. */
	there: 1.2,
	/** ...where it looks about this long, ms: on its rounds, and on a search. */
	dwellMs: { rounds: 900, search: 700 },
	/** Looking about, it sweeps this far either side (radians), once every this many ms. */
	sweep: { wide: 0.9, everyMs: 1800 },
	/** One footfall a this many metres. */
	stride: 2.4,
	/**
	 * Its claw: it reaches this far from its middle on plan, and this far up or
	 * down (m). It goes up for `raiseMs`, comes down in `swipeMs` on whoever is
	 * still in front of it (`arc`, radians either side) and no more than `slack`
	 * further off, and takes `restMs` to come back. Once it is up it is committed,
	 * and turns only `turn` as fast: running from it is no use, and a dive to the
	 * side is.
	 */
	claw: {
		reach: 3.3,
		high: 2.6,
		raiseMs: 450,
		swipeMs: 110,
		restMs: 500,
		slack: 0.5,
		arc: 0.8,
		turn: 0.2
	},
	/** It comes no nearer than this to what it is after, middle to middle (m). */
	stand: 2.35,
	/** It starts at a place on its rounds about this far from where the quarry starts, out of sight of it (m). */
	startOff: 170
} as const;

/** How it looks for what it lost: guide/search's row for it. */
export const SCOUT_SEARCH: Searcher = { corners: 5, chance: 1, maxMs: 35000, straight: 1 };

/** Which places it looks in, near where it lost its quarry. */
const HIDING = {
	/** No further from there than this, m. */
	within: 45,
	/** What each place costs: a metre from where it lost it, a metre from itself... */
	fromLost: 1,
	fromHere: 0.5,
	/** ...and lying the way the quarry was heading takes this much off, m. */
	ahead: 22
} as const;

/**
 * A place on its rounds: a second of not having been there is worth this many
 * metres of walking, up to `most` seconds. Before it has been to any, each is as
 * if left up to `first` seconds ago.
 */
const ROUNDS = { metresASecond: 5, most: 1200, first: 240 } as const;

/** Its eyes: guide/alert's tuning with its senses. */
const EYES: AlertTuning = { ...ALERT, ...INVID_SCOUT, lookMs: 0 };

/** Its claw going up, coming down, or on its way back. */
export interface Claw {
	readonly phase: 'raise' | 'swipe' | 'rest';
	/** Ms into the phase. */
	readonly ms: number;
}

/** What it remembers. */
export interface ScoutMind {
	/** How its quarry was moving when it last saw it, m/s on plan; null if it was standing. */
	readonly fled: Spot | null;
	readonly search?: Search;
	/** Places (`ScoutPlaces.hiding`) it has looked in on this search. */
	readonly looked: readonly number[];
	/** The place it is making for on a search; null while that is where it lost its quarry. */
	readonly place: number | null;
	/** When it was last at each place on its rounds (`ScoutPlaces.rounds`), ms of its own time. */
	readonly been: readonly number[];
	/** The one it is making for. */
	readonly next: number;
	/** Ms it has stood looking where it was making for. */
	readonly dwellMs: number;
	/** Its own time, ms. */
	readonly ms: number;
	/** The spots left to walk through, and ms until it works them out again. */
	readonly way: readonly Spot[];
	readonly thinkMs: number;
}

/** One Scout: everything there is to it. */
export interface Scout {
	readonly id: number;
	/** The ground under its middle. */
	readonly position: Vec3;
	readonly heading: number;
	/** Where it was and faced a step back, to draw it between steps. */
	readonly before: { readonly position: Vec3; readonly heading: number };
	/** m/s along its heading. */
	readonly speed: number;
	/** Metres walked, for its feet. */
	readonly walked: number;
	readonly health: Health;
	readonly alert: Alert;
	readonly claw: Claw | null;
	readonly mind: ScoutMind;
	/** Down, and said so (`ScoutStep.down`). */
	readonly fell?: true;
}

/** What a Scout is after: handed to it, whoever it is. */
export interface ScoutQuarry {
	/** Its soles. */
	readonly position: Vec3;
	readonly afoot: boolean;
}

/** Somewhere to stand, and what to look at from there. */
export interface Place extends Spot {
	readonly look: Spot;
}

export interface ScoutPlaces {
	/** All it walks between when it has nothing to look for. */
	readonly rounds: readonly Place[];
	/** Each side of everything big enough to hide behind or in. */
	readonly hiding: readonly Place[];
}

/** Where a Scout lives, and what it sees by. */
export interface ScoutWorld {
	readonly layout: CityLayout;
	readonly world: World;
	/** The place as the shared eyes read it (guide/roam `roamWorld`). */
	readonly sight: RoamWorld;
	readonly places: ScoutPlaces;
}

/** What a Scout did this step. */
export interface ScoutStep {
	readonly scout: Scout;
	/** A foot came down here. */
	readonly step?: Vec3;
	/** Its alert went up: it has its quarry (`spotted`, the !). */
	readonly raised?: 'heard' | 'spotted';
	/** Its claw came down on its quarry. */
	readonly struck?: true;
	/** It went down, here. */
	readonly down?: Vec3;
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
/** `v` moved to `to`, by no more than `most`. */
const eased = (v: number, to: number, most: number) => v + clamp(to - v, -most, most);
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const toward = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const upright = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

export const scoutUp = (s: Scout): boolean => !isDown(s.health);

/** How far up its claw is, 0 to 1: up over the raise, down in the swipe. */
export function clawLift(claw: Claw | null): number {
	// Stub (#2895).
	return claw ? 0 : 0;
}

/** The one box round its body, where it stands: what the pilot walks into, and a weapon hits. */
export function scoutBody(s: Scout): Box {
	// Stub (#2895).
	return box(s.position, { x: 0.1, y: 0.1, z: 0.1 }, upright(s.heading));
}

/** The bodies of those of `scouts` still up within `reach` of (x, z). */
export function scoutBodiesNear(
	scouts: readonly Scout[] | undefined,
	x: number,
	z: number,
	reach: number
): Box[] {
	const near = (s: Scout) => scoutUp(s) && apart(s.position, { x, z }) < SCOUT.size.x + reach;
	return (scouts ?? []).filter(near).map(scoutBody);
}

/** The middle of each side of `r`, `off` out from it, looking in. */
const sidesOf = (r: Rect, off: number): Place[] => {
	const x = (r.x0 + r.x1) / 2;
	const z = (r.z0 + r.z1) / 2;
	return [
		{ x: r.x0 - off, z, look: { x: r.x0, z } },
		{ x: r.x1 + off, z, look: { x: r.x1, z } },
		{ x, z: r.z0 - off, look: { x, z: r.z0 } },
		{ x, z: r.z1 + off, look: { x, z: r.z1 } }
	];
};

const PLACES = {
	/** It looks at a wall from this far off it, m. */
	off: 4,
	/** Anything at least this wide either way can be hidden behind, m. */
	wide: 1.5,
	/** Out on the open ground, this far past the last house or street, this many places round the town. */
	out: 70,
	round: 8
} as const;

/** The places in a town a Scout has business at. */
export function scoutPlaces(layout: CityLayout, ground: OpenGround): ScoutPlaces {
	// Stub (#2895).
	void [layout, ground];
	return { rounds: [], hiding: [] };
}

/** The world a Scout walks in: `layout`'s, with `world`'s boxes in it. */
export function scoutWorld(layout: CityLayout, world: World, sight: RoamWorld): ScoutWorld {
	return { layout, world, sight, places: scoutPlaces(layout, openGroundOf(layout, world)) };
}

/** A Scout stood at `spot`, on its rounds, knowing nothing. */
export function scoutAt(w: ScoutWorld, spot: Spot, heading: number, id = 1): Scout {
	const ground = openGroundOf(w.layout, w.world);
	const position = onGround(ground, ground.free(spot));
	// The order of its first round: as if it had last been round them at odd times.
	const rnd = seeded((w.layout.seed ^ 0x2895_0a ^ (id - 1)) >>> 0);
	const been = w.places.rounds.map(() => -Math.round(rnd() * ROUNDS.first * 1000));
	return {
		id,
		position,
		heading,
		before: { position, heading },
		speed: 0,
		walked: 0,
		health: createHealth('grunt'),
		alert: createAlert(),
		claw: null,
		mind: {
			fled: null,
			looked: [],
			place: null,
			been,
			next: longestLeft(w.places.rounds, been, 0, position),
			dwellMs: 0,
			ms: 0,
			way: [],
			thinkMs: 0
		}
	};
}

/** The Scouts a town starts with: one, on its rounds, a good way from `from` and out of sight of it. */
export function startScouts(w: ScoutWorld, from: Vec3): Scout[] {
	// Stub (#2895).
	void [w, from];
	return [];
}

/** The place on its rounds most worth going to: left the longest, less the walk there. */
function longestLeft(
	rounds: readonly Place[],
	been: readonly number[],
	ms: number,
	from: Spot
): number {
	let best = 0;
	let most = -Infinity;
	rounds.forEach((p, k) => {
		const left = Math.min((ms - been[k]!) / 1000, ROUNDS.most);
		const worth = left - apart(p, from) / ROUNDS.metresASecond;
		if (worth > most) {
			most = worth;
			best = k;
		}
	});
	return best;
}

/**
 * The place it has not looked in where its quarry is likeliest to be, going by
 * where it lost it and which way it was heading; null when it has looked in all
 * of them. Everything it reads is its own.
 */
function likeliest(w: ScoutWorld, from: Spot, here: Spot, mind: ScoutMind): number | null {
	let best: number | null = null;
	let least = Infinity;
	w.places.hiding.forEach((p, k) => {
		const d = apart(p, from);
		if (d > HIDING.within || mind.looked.includes(k)) return;
		const { fled } = mind;
		const ahead =
			fled && d > 1e-6
				? ((p.x - from.x) * fled.x + (p.z - from.z) * fled.z) / (d * Math.hypot(fled.x, fled.z))
				: 0;
		const cost = d * HIDING.fromLost + apart(p, here) * HIDING.fromHere - ahead * HIDING.ahead;
		if (cost < least) {
			least = cost;
			best = k;
		}
	});
	return best;
}

/** Whether its claw, from where it is, would come down on `q`: in reach, in front, and nothing between. */
function inReach(s: Scout, q: ScoutQuarry, w: ScoutWorld, slack: number): boolean {
	const { claw } = SCOUT;
	const { position: a } = s;
	const { position: b } = q;
	if (apart(a, b) > claw.reach + slack || Math.abs(b.y - a.y) > claw.high) return false;
	if (Math.abs(wrap(toward(a, b) - s.heading)) > claw.arc) return false;
	// All the way to them, so a wall they stand just inside of still keeps it off.
	const lift = (p: Vec3) => ({ x: p.x, y: p.y + 1.2, z: p.z });
	return !solidBetween(w, lift(a), lift(b));
}

/** Nobody to see: out past the end of any look. */
const NOBODY: ScoutQuarry = { position: { x: 1e9, y: 0, z: 0 }, afoot: true };

const solidBetween = (w: ScoutWorld, a: Vec3, b: Vec3): boolean => {
	// guide/alert's line stops half a metre short of its end: carry it on by that.
	const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
	if (d < 1e-6) return false;
	const k = (d + 0.5) / d;
	return !clearLine(w.sight, a, {
		x: a.x + (b.x - a.x) * k,
		y: a.y + (b.y - a.y) * k,
		z: a.z + (b.z - a.z) * k
	});
};

/**
 * One fixed step of `was` in `w`, after `quarry` (null: nobody). `fallen` says
 * which buildings are down: it walks over those.
 */
export function stepScout(
	was: Scout,
	quarry: ScoutQuarry | null,
	w: ScoutWorld,
	dtMs: number,
	fallen?: (building: number) => boolean
): ScoutStep {
	// Stub (#2895).
	void [quarry, w, dtMs, fallen];
	return { scout: was };
}

/** `mind` with its search over, whatever it had looked in forgotten. */
function unsearched(mind: ScoutMind): ScoutMind {
	const out: { -readonly [K in keyof ScoutMind]: ScoutMind[K] } = {
		...mind,
		looked: [],
		place: null
	};
	delete out.search;
	return out;
}

/** How far off straight ahead it looks, `ms` into looking about. */
const sweeping = (ms: number) =>
	SCOUT.sweep.wide * Math.sin((ms / SCOUT.sweep.everyMs) * 2 * Math.PI);

/** Whether there is a Scout in the town: `?scout=off` for none. A `sim` switch: it changes who can hurt you. */
export function pickScout(search: string): boolean {
	return new URLSearchParams(search).get('scout')?.trim().toLowerCase() !== 'off';
}
