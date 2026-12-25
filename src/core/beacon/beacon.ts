/**
 * The targeting beacon and the Destroid strike (#927, on for everyone since
 * #1082; `?beacon=off` the kill switch). David, 2026-12-11: "when you go up to the
 * rooftop ... you place the beacon and it will pinpoint the enemies and then
 * they can like step out from somewhere and fire mortars."
 *
 * - **One beacon a run,** lying inside a shop door somewhere in Macross City
 *   (core/beacon/site), found on foot and on the radar as the tape and the kit
 *   are. It is the pilot's to carry under the hand's rules (#918, #924): one
 *   item in hand, G drops it, left lying it goes home.
 * - **It plants only on a rooftop:** on a roof the Use (F) plants it; anywhere
 *   else the prompt says it needs one (`beaconOffer` 'roof'), and the press
 *   does nothing.
 * - **Planted, it marks** every Zentraedi within `markRadius` on plan, a
 *   block or two, until the volley leaves; the marks show over them.
 * - **Then the Destroid:** `arriveMs` later a UN Spacy Destroid Monster steps
 *   out from a side street a few blocks off (`destroidPost`), each footfall
 *   shaking the ground, stops, turns to face its targets, and fires one
 *   volley of cannon shells and arm missiles onto them (`volley`): `perFoe`
 *   each, scattered, and a few more on the street round them. Each lands as a
 *   dumbfire-sized blast (`shellHits`): it can kill the officer or the boss,
 *   not only grunts. Then it withdraws the way it came, and the beacon is
 *   spent for the run.
 * - **Its targets are always Zentraedi (#1282, `strikeTargets`):** the marked;
 *   with none marked, the `fallback` live foes nearest the beacon within
 *   `range` of its post (marked then, so the player sees them). With none in
 *   range either it holds fire (`held`) and withdraws: it never shells the
 *   player's own zone.
 * - **The player's roof is safe:** no shell lands within `safe` m on plan of
 *   the beacon (`keepOff`), wider than any blast's reach.
 *
 * Engine-free and seeded. Every number in BEACON is a pacing guess
 * (taste:pacing, Taste.md), not yet seen by David.
 */
import { carriedHere, dropSpot, HAND, type Dropper } from '../hand/hand';
import type { Vec3 } from '../math';
import type { PlayerId } from '../players/id';
import type { FootSurroundings } from '../onfoot/exit';

export const BEACON = {
	/** On foot, within this on plan (m) of the beacon on its shelf, the Use takes it (the tape's reach). */
	reach: 2.2,
	/** ...and this far over or under the pilot's feet (m). */
	sameFloor: 1.5,
	/** A roof stands at least this high over the street (m): a storey and more, not a kerb or a step. */
	roofMin: 6,
	/** The pilot's soles within this of a roof's top (m) stand on it: not the top floor under it. */
	roofSlack: 1.2,
	/**
	 * Planting, the pilot crouches and sets it down this far in front of their
	 * soles (m, #1255): a little ahead, not at their feet. Blocked, off the
	 * roof's edge or off the open roof, at their feet as before.
	 */
	plantAhead: 0.9,
	/** ...and stays down this long (ms) from the plant, the crouch's own pose (#416). */
	plantCrouchMs: 700,
	/** Every Zentraedi within this on plan (m) of the planted beacon is marked: a block or two. */
	markRadius: 190,
	/** From the plant to the Destroid stepping out (ms). */
	arriveMs: 4500,
	/** It walks out of its side street this far (m)... */
	walkIn: 42,
	/** ...this fast (m/s): a slow, heavy stride. */
	walkSpeed: 7,
	/** A footfall every this many metres of its walk: the ground shakes at each. */
	stride: 7,
	/** At its post it settles and aims this long (ms) before the first round leaves. */
	aimMs: 1400,
	/** The rounds leave this far apart (ms): cannons and arm missiles in turn. */
	spacingMs: 240,
	/** A cannon shell is in the air this long (ms), on a high arc this tall over the higher end (m). */
	shellMs: 2600,
	shellArc: 160,
	/** An arm missile, quicker and lower. */
	missileMs: 1700,
	missileArc: 60,
	/** Rounds on each marked Zentraedi, landing within `scatter` m of it on plan. */
	perFoe: 3,
	scatter: 9,
	/** ...and this many more on the street round them, within `spread` m: the street is wrecked. */
	extra: 4,
	spread: 34,
	/** No volley is more than this many rounds. */
	maxRounds: 18,
	/**
	 * With no Zentraedi marked (#1282), it fires on the `fallback` live foes
	 * nearest the beacon within `range` on plan (m) of its post: past the
	 * farthest hatch (core/beacon/hatch `max` 900) from a block or two off, so
	 * in practice any foe in the city. None in range: it holds fire.
	 */
	range: 1200,
	fallback: 3,
	/** A round's blast: every foe within `blast` m takes `hitsAtCentre` dumbfire hits, falling to `hitsAtEdge`. */
	blast: 42,
	hitsAtCentre: 6,
	hitsAtEdge: 2,
	/** No round lands within this on plan (m) of the beacon: the player's roof is safe. */
	safe: 60,
	/** After the last round lands it holds this long (ms), then walks back the way it came. */
	holdMs: 1800,
	/** Its post: a junction this far from the beacon on plan (m), the nearest to `postAt` first. */
	postMin: 220,
	postMax: 420,
	postAt: 300
} as const;

export type BeaconTuning = { readonly [K in keyof typeof BEACON]: number };

/** The beacon is in the city (#927): on for everyone (#1082); `?beacon=off` is the kill switch. */
export function beaconEnabled(search: string): boolean {
	const word = new URLSearchParams(search).get('beacon')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(word === 'off' || word === '0' || word === 'false');
}

/** Where the beacon lies this run: its shelf, its building, which way out of the door. */
export interface BeaconSite {
	readonly building: number;
	/** On the shop's floor, a step in from its street door. */
	readonly at: Vec3;
	/** Its facing about +y (radians, 0 = +z): out of the door. */
	readonly yaw: number;
}

/** A building's roof parts as the plant reads them: each part's footprint and its top. */
export interface RoofPart {
	readonly building: number;
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly y0: number;
	readonly y1: number;
	/**
	 * The roofed rooms standing on this top (#1096, core/city/roofRooms): the
	 * headhouse over the stair and the lift. Inside one the pilot is under a
	 * ceiling, not out on the roof.
	 */
	readonly rooms?: readonly Room[];
}

/** A roofed room on a roof: its walls on plan, and from under its floor to its roof (m). */
interface Room {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly y0: number;
	readonly y1: number;
}

/**
 * Where the beacon is: on its shelf, in the pilot's hand, put down (#918),
 * planted on a roof with the strike on its way, or spent (the strike over,
 * or never to come: its shelf's building fell).
 */
export type BeaconPhase = 'shelf' | 'carried' | 'dropped' | 'planted' | 'spent';

/** One round of the volley: where it leaves and lands, when, and what it is. */
export interface Round {
	readonly kind: 'shell' | 'missile';
	readonly from: Vec3;
	readonly to: Vec3;
	readonly launchAt: number;
	readonly landAt: number;
	/** How high its arc rises over the straight line between its ends, at the middle (m). */
	readonly arc: number;
}

/** The Destroid's errand: where it waits hidden, where it fires from, its volley. */
export interface Strike {
	/** In its side street, out of sight: it steps out from here and goes back. */
	readonly from: Vec3;
	/** Its post at the junction: soles on the street. */
	readonly post: Vec3;
	/** The run's clock it steps out at, and fires at (once there). */
	readonly outAt: number;
	readonly fireAt: number;
	/** The volley, worked out when it fires; empty before. */
	readonly rounds: readonly Round[];
	/**
	 * It held fire (#1282): no Zentraedi in range when it was to fire, so no
	 * rounds, and it withdraws. Absent: it fired, or has yet to.
	 */
	readonly held?: boolean;
	/** How many of `rounds` have landed. */
	readonly landed: number;
	/** The clock it starts back at, once the last round is down; then it walks home. */
	readonly backAt: number | null;
	/**
	 * What it turns to face and fires at (#1282): the middle of where its volley
	 * lands on its targets (`volleyAim`), kept up to date on them until the
	 * volley leaves, then fixed. Absent (no target seen yet): it keeps the
	 * heading it came with, never turning to the beacon.
	 */
	readonly aim?: Vec3;
	/**
	 * The strike as a cutscene (#1030, core/beacon/cutscene): the clock the cut
	 * starts at, and the hatch it comes up through (`from` and `post` both its
	 * centre). Absent: the walk-out strike of #927 (`?destroidcut=off`).
	 */
	readonly cut?: StrikeCut;
}

/** The cutscene's own facts (#1030): when it starts, the hatch's street, the Monster's first heading. */
export interface StrikeCut {
	readonly at: number;
	/** The hatch's street on plan (radians about +y, 0 = +z). */
	readonly yaw: number;
	/**
	 * How far off its aim (radians) the Monster faces as the lift brings it up,
	 * before it turns to face what it fires at (#1282).
	 */
	readonly turn: number;
	/**
	 * Where the impact shot's camera stands (#3076, core/beacon/cutscene
	 * `impactStand`): worked out as the volley leaves, clear of the buildings.
	 * Absent: no volley yet, or a world with nothing to stand in the way.
	 */
	readonly stand?: Vec3;
}

export interface Beacon {
	readonly phase: BeaconPhase;
	/** Planted: on which roof, where, and when. */
	readonly planted: {
		readonly at: Vec3;
		readonly building: number;
		readonly clock: number;
		/** Who planted it (#2428): what the strike hits is theirs. Absent: a player alone. */
		readonly by?: PlayerId;
	} | null;
	readonly strike: Strike | null;
	/** The foes marked now (#927), by id (#1540, body/foes `idOf`): drawn over them. */
	readonly marked: readonly number[];
	/**
	 * The Use went down on a roof with it in hand (#1868) and has not been let
	 * go: its short hold (core/hold `HOLDS.beacon`, from that press) plants it.
	 * A hold begun anywhere else (off the roof, on the pick-up) never does.
	 */
	readonly pressed?: true;
	/** `carried` in another player's hand (#2427): their id. Absent: this one's own, or nobody's. */
	readonly heldBy?: string;
}

export function createBeacon(): Beacon {
	return { phase: 'shelf', planted: null, strike: null, marked: [] };
}

/** What the Use does about the beacon now: take it, plant it, or (off a roof) say it needs one. */
export type BeaconOffer = 'take' | 'plant' | 'roof' | null;

/**
 * The roof part the soles at `p` stand on, or null: its footprint holds them,
 * its top is within `roofSlack` of them and `roofMin` or more over the street,
 * and the sky is open over them (#1096): no part stands over their head (a
 * tower's lowest storey on its podium, the top floor under the roof) and no
 * roofed room on the roof holds them (a stairwell's headhouse, the lift's R).
 */
export function roofUnder(
	parts: readonly RoofPart[],
	p: Vec3,
	t: BeaconTuning = BEACON
): RoofPart | null {
	let best: RoofPart | null = null;
	for (const r of parts) {
		if (p.x < r.x0 || p.x > r.x1 || p.z < r.z0 || p.z > r.z1) continue;
		if (r.y1 < t.roofMin || Math.abs(p.y - r.y1) > t.roofSlack) continue;
		if (!best || r.y1 > best.y1) best = r;
	}
	if (!best) return null;
	const head = p.y + 0.5;
	// A part over the pilot's head: they are inside it, or under it.
	const over = parts.some(
		(r) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1 && r.y1 > head
	);
	return over || parts.some((r) => r.rooms?.some((m) => inRoom(m, p))) ? null : best;
}

/** Inside the room's walls on plan, between its floor and roof (as core/city/roofRooms inRoofRoom). */
const inRoom = (m: Room, p: Vec3) =>
	p.x > m.x0 && p.x < m.x1 && p.z > m.z0 && p.z < m.z1 && p.y >= m.y0 && p.y < m.y1;

/** The pilot's feet at `pilot` (null in the machine): what a Use does about the beacon. */
export function beaconOffer(
	b: Beacon | null | undefined,
	site: BeaconSite | null | undefined,
	pilot: Vec3 | null,
	roofs: readonly RoofPart[],
	t: BeaconTuning = BEACON
): BeaconOffer {
	if (!b || !site || !pilot) return null;
	if (b.phase === 'shelf') {
		const near =
			Math.hypot(pilot.x - site.at.x, pilot.z - site.at.z) <= t.reach &&
			Math.abs(pilot.y - site.at.y) <= t.sameFloor;
		return near ? 'take' : null;
	}
	if (!carriedHere(b)) return null;
	return roofUnder(roofs, pilot, t) ? 'plant' : 'roof';
}

/**
 * Where the crouching pilot sets the beacon down (#1255): `plantAhead` in
 * front of their soles, on the face there within a step (the hand's drop,
 * core/hand `dropSpot`: a wall or a parapet ahead keeps it back), and only if
 * that spot is still out on the same roof, open to the sky (`roofUnder`).
 * Otherwise at their feet, as before.
 */
export function plantSpot(
	pilot: Dropper,
	roofs: readonly RoofPart[],
	world: FootSurroundings,
	t: BeaconTuning = BEACON
): Vec3 {
	const feet = { ...pilot.position };
	const roof = roofUnder(roofs, feet, t);
	if (!roof) return feet;
	const spot = dropSpot(pilot, world, { ...HAND, ahead: t.plantAhead });
	const there = roofUnder(roofs, spot, t);
	return there && there.building === roof.building && there.y1 === roof.y1 ? spot : feet;
}

/**
 * Planted on the roof under `pilot` at `clock`: the strike on its way. It
 * stands at `at` (`plantSpot`, a step ahead on the same roof; the feet by
 * default). The same beacon off a roof.
 */
export function plant(
	b: Beacon,
	pilot: Vec3,
	roofs: readonly RoofPart[],
	clock: number,
	post: { from: Vec3; post: Vec3 },
	t: BeaconTuning = BEACON,
	at: Vec3 = pilot
): Beacon {
	const roof = carriedHere(b) ? roofUnder(roofs, pilot, t) : null;
	if (!roof) return b;
	const walk =
		(Math.hypot(post.post.x - post.from.x, post.post.z - post.from.z) / t.walkSpeed) * 1000;
	const outAt = clock + t.arriveMs;
	return {
		phase: 'planted',
		planted: { at: { ...at }, building: roof.building, clock },
		strike: {
			from: post.from,
			post: post.post,
			outAt,
			fireAt: outAt + walk + t.aimMs,
			rounds: [],
			landed: 0,
			backAt: null
		},
		marked: []
	};
}

const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** The foes (indices; null for down or not yet in the city) within `markRadius` of the planted beacon. */
export function marks(
	b: Beacon,
	foes: readonly (Vec3 | null)[],
	t: BeaconTuning = BEACON
): number[] {
	const at = b.planted?.at;
	if (!at) return [];
	const out: number[] = [];
	foes.forEach((f, i) => {
		if (f && flat(f, at) <= t.markRadius) out.push(i);
	});
	return out;
}

/**
 * What the Destroid fires at (#1282): the marked foes (`marks`); with none,
 * the `fallback` live foes nearest the beacon within `range` on plan of its
 * `post`. Empty: no Zentraedi in range, and it holds fire. Never the beacon's
 * zone for want of a foe.
 */
export function strikeTargets(
	b: Beacon,
	foes: readonly (Vec3 | null)[],
	post: Vec3,
	t: BeaconTuning = BEACON
): number[] {
	const marked = marks(b, foes, t);
	const at = b.planted?.at;
	if (marked.length || !at) return marked;
	return foes
		.flatMap((f, i) => (f && flat(f, post) <= t.range ? [{ i, d: flat(f, at) }] : []))
		.sort((p, q) => p.d - q.d || p.i - q.i)
		.slice(0, t.fallback)
		.map((p) => p.i)
		.sort((p, q) => p - q);
}

/**
 * `p` pushed out on plan to `safe` m from the beacon at `beacon` if it is
 * nearer: no round lands on the player's roof. On the street's height (`y`).
 */
export function keepOff(p: Vec3, beacon: Vec3, t: BeaconTuning = BEACON): Vec3 {
	const d = flat(p, beacon);
	if (d >= t.safe) return p;
	const ux = d > 1e-6 ? (p.x - beacon.x) / d : 1;
	const uz = d > 1e-6 ? (p.z - beacon.z) / d : 0;
	return { x: beacon.x + ux * t.safe, y: p.y, z: beacon.z + uz * t.safe };
}

/** A seeded generator: the same volley for the same plant. */
function rng(seed: number): () => number {
	let s = seed >>> 0 || 1;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let r = Math.imul(s ^ (s >>> 15), 1 | s);
		r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
		return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * A launch point on the Monster in its own frame (#1282): right of its centre
 * line (m, +x when it faces +z), over its soles, and forward along its heading.
 */
export interface Mount {
	readonly side: number;
	readonly up: number;
	readonly forward: number;
}

/**
 * Where its rounds leave the baked model (#1282, kit `destroid/body`, its
 * forward +z as strikeView DESTROID_FORWARD): the four 406 mm cannons' tips,
 * and the front of each arm's missile tubes (Canon.md: four cannons on its
 * back, a triple launcher on each arm). Measured off the baked geometry, not
 * by eye: the SD model's barrels are not level or even, so each has its own.
 * The one source for the rounds' `from`, the muzzle flash (core/run
 * `launched`) and the cutscene's gun smoke (core/beacon/cutscene).
 */
export const MUZZLES: { readonly cannons: readonly Mount[]; readonly arms: readonly Mount[] } = {
	cannons: [
		{ side: 8.99, up: 20.51, forward: 14.21 },
		{ side: 4.53, up: 21.67, forward: 14.84 },
		{ side: -2.47, up: 21.34, forward: 15.26 },
		{ side: -6.45, up: 19.19, forward: 15.58 }
	],
	arms: [
		{ side: 8.57, up: 8.53, forward: 2.79 },
		{ side: -9.93, up: 9.32, forward: 3.23 }
	]
};

export type Muzzles = typeof MUZZLES;

/** `m` on the Monster standing at `at` (its soles) facing `yaw`, in the world. */
export function mountAt(at: Vec3, yaw: number, m: Mount): Vec3 {
	const fx = Math.sin(yaw),
		fz = Math.cos(yaw);
	return {
		x: at.x + fx * m.forward + fz * m.side,
		y: at.y + m.up,
		z: at.z + fz * m.forward - fx * m.side
	};
}

/**
 * Where round `i` of a volley leaves: shells (even rounds) from the cannons
 * in turn, missiles (odd) from the arms in turn.
 */
export function roundMount(i: number, m: Muzzles = MUZZLES): Mount {
	const k = Math.floor(i / 2);
	return i % 2 === 0 ? m.cannons[k % m.cannons.length]! : m.arms[k % m.arms.length]!;
}

/** The heading (radians about +y, 0 = +z) from `from` to `to` on plan. */
export function headingTo(from: Vec3, to: Vec3): number {
	return Math.atan2(to.x - from.x, to.z - from.z);
}

/**
 * Where each round of the volley lands: `perFoe` on each of the marked foes
 * at `targets` (where each stands: its soles, on the street or a roof, or its
 * body if it flies), within `scatter` on plan at its height (#1098: a blast
 * on the street never reached a foe high over it), and `extra` on the street
 * round them. No targets, no rounds: it never shells the zone for want of a
 * foe (#1282). None within `safe` of the beacon. `ground` is the street's
 * height.
 */
function aimsOf(
	beacon: Vec3,
	targets: readonly Vec3[],
	seed: number,
	ground: number,
	t: BeaconTuning
): Vec3[] {
	const r = rng(seed);
	const around = (c: Vec3, radius: number, y: number): Vec3 => {
		const a = r() * Math.PI * 2;
		const d = Math.sqrt(r()) * radius;
		return keepOff({ x: c.x + Math.cos(a) * d, y, z: c.z + Math.sin(a) * d }, beacon, t);
	};
	const aims: Vec3[] = [];
	for (let k = 0; k < t.perFoe; k++)
		for (const f of targets) aims.push(around(f, k ? t.scatter : 0, f.y));
	if (targets.length)
		for (let k = 0; k < t.extra; k++)
			aims.push(around(targets[k % targets.length]!, t.spread, ground));
	return aims.slice(0, t.maxRounds);
}

/** The middle of `points` (none: null). */
function middle(points: readonly Vec3[]): Vec3 | null {
	if (!points.length) return null;
	let x = 0,
		y = 0,
		z = 0;
	for (const p of points) {
		x += p.x;
		y += p.y;
		z += p.z;
	}
	const n = points.length;
	return { x: x / n, y: y / n, z: z / n };
}

/**
 * What the Destroid faces and fires at (#1282): the middle of where the
 * volley on these targets would land (`volley`'s aims). Null with no target:
 * it has nothing to face, and never faces the beacon for want of one.
 */
export function volleyAim(
	beacon: Vec3,
	targets: readonly Vec3[],
	seed: number,
	ground = 0,
	t: BeaconTuning = BEACON
): Vec3 | null {
	return middle(aimsOf(beacon, targets, seed, ground, t));
}

/** The aim a fired volley's rounds give: the middle of where they land; null for none. */
export function roundsAim(rounds: readonly Round[]): Vec3 | null {
	return middle(rounds.map((r) => r.to));
}

/**
 * The volley, fired at `clock` from `post` onto `targets` (see `aimsOf`):
 * cannon shells and arm missiles in turn, `spacingMs` apart, each leaving a
 * muzzle of the Monster standing at `post` facing its aim (#1282,
 * `volleyAim`): the cannons in turn for the shells, the arms for the
 * missiles. None lands within `safe` of the beacon. No targets: no rounds.
 */
export function volley(
	post: Vec3,
	beacon: Vec3,
	targets: readonly Vec3[],
	clock: number,
	seed: number,
	ground = 0,
	t: BeaconTuning = BEACON,
	m: Muzzles = MUZZLES
): Round[] {
	const aims = aimsOf(beacon, targets, seed, ground, t);
	const mid = middle(aims);
	if (!mid) return [];
	const yaw = headingTo(post, mid);
	return aims.map((to, i): Round => {
		const shell = i % 2 === 0;
		const launchAt = clock + i * t.spacingMs;
		return {
			kind: shell ? 'shell' : 'missile',
			from: mountAt(post, yaw, roundMount(i, m)),
			to,
			launchAt,
			landAt: launchAt + (shell ? t.shellMs : t.missileMs),
			arc: shell ? t.shellArc : t.missileArc
		};
	});
}

/** Where `round` is at `clock`: along its arc, from its muzzle to where it lands. */
export function roundAt(round: Round, clock: number): Vec3 {
	const k = Math.min(1, Math.max(0, (clock - round.launchAt) / (round.landAt - round.launchAt)));
	const { from, to } = round;
	return {
		x: from.x + (to.x - from.x) * k,
		y: from.y + (to.y - from.y) * k + 4 * round.arc * k * (1 - k),
		z: from.z + (to.z - from.z) * k
	};
}

/** Dumbfire hits a round landing at `at` does to a foe at `foe`: 0 outside its blast. */
export function shellHits(at: Vec3, foe: Vec3, t: BeaconTuning = BEACON): number {
	const d = Math.hypot(at.x - foe.x, at.y - foe.y, at.z - foe.z);
	if (d > t.blast) return 0;
	return Math.round(t.hitsAtCentre + (t.hitsAtEdge - t.hitsAtCentre) * (d / t.blast));
}

/**
 * The Destroid at `clock` (#927): where its soles are, which way it faces, how
 * far it has walked (its stride), and whether it is in the city at all. It
 * steps out of its side street at `outAt`, walks to its post, fires, holds,
 * then walks back and is gone.
 */
export interface DestroidPose {
	readonly at: Vec3;
	/** Its heading on plan (radians about +y, 0 = +z). */
	readonly yaw: number;
	/** Metres walked so far: the legs' phase. */
	readonly walked: number;
	/** 0 standing, 1 mid-stride: how much it is walking now. */
	readonly walking: number;
	/** Ms since its last round left, for the recoil; Infinity before any. */
	readonly sinceShot: number;
}

export function destroidPose(
	s: Strike,
	/** Unread since #1282: it faces its aim, never the beacon. */
	_beacon: Vec3,
	clock: number,
	t: BeaconTuning = BEACON
): DestroidPose | null {
	if (clock < s.outAt) return null;
	const span = flat(s.from, s.post);
	const walkMs = (span / t.walkSpeed) * 1000;
	const out = Math.atan2(s.post.x - s.from.x, s.post.z - s.from.z);
	// No target seen: it keeps the heading it walked out on (#1282), never the beacon's.
	const face = s.aim ? headingTo(s.post, s.aim) : out;
	const lerp = (k: number): Vec3 => ({
		x: s.from.x + (s.post.x - s.from.x) * k,
		y: s.post.y,
		z: s.from.z + (s.post.z - s.from.z) * k
	});
	let sinceShot = Infinity;
	for (const r of s.rounds) if (r.launchAt <= clock) sinceShot = clock - r.launchAt;
	const into = clock - s.outAt;
	if (into < walkMs) {
		const k = into / walkMs;
		return { at: lerp(k), yaw: out, walked: span * k, walking: 1, sinceShot };
	}
	if (s.backAt === null || clock < s.backAt) {
		// At its post, turning from the way it came to face what it fires at (#1282).
		const turn = Math.min(1, (into - walkMs) / Math.max(1, t.aimMs * 0.7));
		const d = Math.atan2(Math.sin(face - out), Math.cos(face - out));
		return { at: lerp(1), yaw: out + d * turn, walked: span, walking: 0, sinceShot };
	}
	const back = clock - s.backAt;
	if (back >= walkMs) return null;
	const k = back / walkMs;
	return {
		at: lerp(1 - k),
		yaw: out + Math.PI,
		walked: span + span * k,
		walking: 1,
		sinceShot
	};
}

/** The strike is over: the Destroid has walked back out of sight. */
export function strikeOver(s: Strike, clock: number, t: BeaconTuning = BEACON): boolean {
	if (s.backAt === null) return false;
	return clock - s.backAt >= (flat(s.from, s.post) / t.walkSpeed) * 1000;
}

/** Whether a footfall came down between `before` and `now` (walked metres): one every `stride`. */
export function footfell(before: number, now: number, t: BeaconTuning = BEACON): boolean {
	return Math.floor(now / t.stride) > Math.floor(before / t.stride);
}

/** A street grid as guide/roam keeps it: the streets' lines. */
export interface Grid {
	readonly xs: readonly number[];
	readonly zs: readonly number[];
}

/**
 * The Destroid's post (#927): a junction `postMin` to `postMax` m from the
 * beacon, the nearest to `postAt` with a building between (it steps out from
 * between buildings, `hidden`), and where it waits: `walkIn` m back up the
 * street from it, away from the beacon. `inCity` keeps both on the streets'
 * grid. Null on a city with no such junction.
 */
export function destroidPost(
	grid: Grid,
	beacon: Vec3,
	hidden: (a: Vec3, b: Vec3) => boolean,
	ground = 0,
	t: BeaconTuning = BEACON
): { from: Vec3; post: Vec3 } | null {
	const xs = grid.xs,
		zs = grid.zs;
	const best: { from: Vec3; post: Vec3; score: number }[] = [];
	// Never the outermost streets: they run along the hold's walls, too tight for its 24 m.
	for (let i = 1; i < xs.length - 1; i++)
		for (let j = 1; j < zs.length - 1; j++) {
			const post = { x: xs[i]!, y: ground, z: zs[j]! };
			const d = flat(post, beacon);
			if (d < t.postMin || d > t.postMax) continue;
			// Back up the street that leads away from the beacon most.
			const away = [
				{ x: 1, z: 0, ok: i + 1 < xs.length },
				{ x: -1, z: 0, ok: i > 0 },
				{ x: 0, z: 1, ok: j + 1 < zs.length },
				{ x: 0, z: -1, ok: j > 0 }
			]
				.filter((a) => a.ok)
				.map((a) => ({ ...a, dot: (a.x * (post.x - beacon.x) + a.z * (post.z - beacon.z)) / d }))
				.sort((a, b) => b.dot - a.dot)[0];
			if (!away || away.dot <= 0) continue;
			const from = { x: post.x + away.x * t.walkIn, y: ground, z: post.z + away.z * t.walkIn };
			const score = Math.abs(d - t.postAt) + (hidden(from, beacon) ? 0 : 1000);
			best.push({ from, post, score });
		}
	best.sort((a, b) => a.score - b.score);
	const pick = best[0];
	return pick ? { from: pick.from, post: pick.post } : null;
}
