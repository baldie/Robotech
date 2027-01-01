/**
 * The intruder's death explosion (#797): a fireball that builds for a few
 * tenths of a second, then rolls into billowing cel smoke that thins out over
 * the next two, in the wounded intruder's smoke look (#390, render/smoke).
 * David: "the explosion is too short, and not impressive enough ... make the
 * explosion larger using effects similar to the cel shaded smoke trails we
 * added. the explosion should shake."
 *
 * Engine-free. A fixed ring of booms, allocated once; a new boom over a full
 * ring takes the oldest's place, so the cap is hard. Every puff of a boom is a
 * pure function of the boom's seed and age (boomPuff), so nothing is stored
 * per puff and nothing is allocated per frame. render/boom draws them as one
 * mesh, one draw call. `?bigboom=off` (view) is the kill switch: no booms anywhere,
 * as before.
 *
 * Every explosion in the game (#1303): David, 2026-12-13, "the explosion that
 * is used for an intruder being destroyed should be used for when the hull is
 * breached during new waves ... when buildings are coming down ... all
 * explosions". So a boom has a size (1 is the intruder's death; a missile's hit
 * is a fifth, a building coming down twice) and a dust share (0 a fireball, 1 a
 * cloud of grey dust with barely any fire). Two rings, so a stream of small hits
 * never pushes a big one off: BOOM for the big ones, BOOM_SMALL for the hits.
 *
 * Taste calls (colour-lighting, pacing): sizes, timings and the shake are
 * guesses, not yet seen by David.
 */
export interface BoomTuning {
	/** Fireball puffs per boom: they build out, burn, then cool into smoke. */
	readonly fire: number;
	/** Smoke puffs per boom: rolling out of the fireball, rising, billowing. */
	readonly smoke: number;
	/** Booms drawn at once: the hard cap. */
	readonly capacity: number;
	/** Metres the fireball reaches from its centre. */
	readonly reach: number;
	/** Ms from the flash to the last of the smoke gone. */
	readonly lifeMs: number;
	/** Ms over which the fireball's puffs appear, one after another. */
	readonly buildMs: number;
	/** Ms a fireball puff burns hot before it has cooled to smoke. */
	readonly burnMs: number;
	/** Metres per second the smoke rises. */
	readonly rise: number;
}

export const BOOM: BoomTuning = {
	fire: 12,
	smoke: 16,
	capacity: 6,
	reach: 20,
	lifeMs: 2800,
	buildMs: 220,
	burnMs: 900,
	rise: 5
};

/** Phones and weak GPUs: about half the puffs, each a little bigger, and half as many booms at once. */
export const BOOM_LOW_POWER: BoomTuning = { ...BOOM, fire: 7, smoke: 9, capacity: 3 };

/**
 * The small ones (#1303): a missile's hit, the gun on a bare hull, a car going
 * up. Fewer puffs (each bigger, puffScale), and more of them at once: the gun's
 * small explosions come a few a second. Past the cap the oldest makes way.
 */
export const BOOM_SMALL: BoomTuning = { ...BOOM, fire: 6, smoke: 5, capacity: 10 };
export const BOOM_SMALL_LOW_POWER: BoomTuning = { ...BOOM, fire: 4, smoke: 3, capacity: 6 };

/** Sizes per use (#1303), against the intruder's death at 1. Taste call (pacing): guesses, not yet seen by David. */
export const BOOM_SIZE = {
	/** An intruder down: the reference. */
	kill: 1,
	/** An Enforcer down (#3693): half the intruder's visual width and height. */
	invid: 0.5,
	/** Any other Invid down (#4295): 60% of the Enforcer's, so the fight stays in view. */
	invidSmall: 0.3,
	/** A wall or ceiling of the hold blown in by a new wave, its centre... */
	breach: 1.15,
	/** ...and the smaller blasts round its edge. */
	breachEdge: 0.4,
	/** The SDF-1's hull torn open by the arrival (#390): the wound is 75 m across. */
	tear: 2.2,
	/** A building coming down: bigger, slower, mostly dust. */
	collapse: 1.6,
	/** A dumbfire's blast, or the Destroid's round landing. */
	dumbfire: 0.8,
	/** A car going up (#479): its fire and black smoke burn on after (core/smoke/carFire). */
	car: 0.35,
	/** A missile bursting, in the air, on a building or on a foe. */
	missile: 0.22,
	/** One of the gun's small explosions on a bare hull. */
	hull: 0.16
} as const;

/** How long a boom of `size` takes against the reference: bigger rolls on longer. */
export function boomTime(size: number): number {
	return Math.min(1.6, Math.max(0.55, Math.sqrt(size)));
}

/** Size boost for a low-power boom's fewer puffs, so it covers as much. */
export function puffScale(t: BoomTuning): number {
	return Math.sqrt((BOOM.fire + BOOM.smoke) / (t.fire + t.smoke));
}

/** `?bigboom=off` (view, debug) draws no booms at all, the kill's star alone; anything else gets them. */
export function pickBigBoom(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('bigboom')?.trim().toLowerCase() !== 'off';
}

export interface Booms {
	readonly tuning: BoomTuning;
	/** x, y, z, born (ms), seed, size, dust, per boom. */
	readonly data: Float64Array;
	/** Ring index of the newest boom; -1 when none. */
	head: number;
	count: number;
	serial: number;
}

export const BOOM_FIELDS = 7;

export function createBooms(tuning: BoomTuning = BOOM): Booms {
	return {
		tuning,
		data: new Float64Array(tuning.capacity * BOOM_FIELDS),
		head: -1,
		count: 0,
		serial: 0
	};
}

export function clearBooms(b: Booms): void {
	b.head = -1;
	b.count = 0;
}

/** What a boom looks like: its size against the intruder's death, and how much of it is dust. */
export interface BoomKind {
	readonly size?: number;
	readonly dust?: number;
}

/** Sets off a boom at `at`, at `now` (ms): the intruder's own unless `kind` says otherwise. */
export function startBoom(
	b: Booms,
	at: { x: number; y: number; z: number },
	now: number,
	kind: BoomKind = {}
): void {
	b.head = (b.head + 1) % b.tuning.capacity;
	const i = b.head * BOOM_FIELDS;
	b.data[i] = at.x;
	b.data[i + 1] = at.y;
	b.data[i + 2] = at.z;
	b.data[i + 3] = now;
	b.data[i + 4] = ++b.serial;
	b.data[i + 5] = kind.size ?? 1;
	b.data[i + 6] = Math.min(1, Math.max(0, kind.dust ?? 0));
	b.count = Math.min(b.count + 1, b.tuning.capacity);
}

/** The ring index of the `k`th newest boom. */
export function boomSlot(b: Booms, k: number): number {
	const c = b.tuning.capacity;
	return (((b.head - k) % c) + c) % c;
}

/** How long the boom in ring slot `slot` lasts, ms. */
export function boomLife(b: Booms, slot: number): number {
	return b.tuning.lifeMs * boomTime(b.data[slot * BOOM_FIELDS + 5]!);
}

/**
 * Booms that may still be going at `now`, newest first; the oldest finished are
 * let go. A short boom newer than a long one can be over while the long one is
 * not: its puffs are simply all gone (boomPuff false).
 */
export function liveBooms(b: Booms, now: number): number {
	while (b.count > 0) {
		const slot = boomSlot(b, b.count - 1);
		if (now - b.data[slot * BOOM_FIELDS + 3]! < boomLife(b, slot)) break;
		b.count--;
	}
	return b.count;
}

/** Puffs per boom. */
export const boomPuffs = (t: BoomTuning) => t.fire + t.smoke;

/** A puff's state: where, how big, how opaque, how hot (0 cold smoke, 1 white-hot). */
export interface BoomPuff {
	x: number;
	y: number;
	z: number;
	radius: number;
	alpha: number;
	heat: number;
	/** Turns its lumpy edge, so no two puffs share an outline. */
	seed: number;
	/** 0-1 through its life: the smoke ages from cream to grey. */
	age: number;
}

export function createBoomPuff(): BoomPuff {
	return { x: 0, y: 0, z: 0, radius: 0, alpha: 0, heat: 0, seed: 0, age: 0 };
}

/** A hash in [0, 1) of two integers. */
function hash(a: number, b: number): number {
	const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
	return s - Math.floor(s);
}

/** Fast out, slow in: the shove of a blast. */
const easeOut = (x: number) => 1 - (1 - x) * (1 - x) * (1 - x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Puff `i` of a boom of `seed`, `ageMs` after its flash, written into `out`.
 * Returns false when the puff is not showing at that age (not yet out, or
 * gone). Puffs 0..fire-1 are the fireball, the rest its smoke.
 */
export function boomPuff(
	t: BoomTuning,
	seed: number,
	i: number,
	ageMs: number,
	out: BoomPuff,
	size = 1
): boolean {
	if (size !== 1) {
		// A bigger or smaller boom is this one scaled, and slowed or quickened.
		if (!boomPuff(t, seed, i, ageMs / boomTime(size), out, 1)) return false;
		out.x *= size;
		out.y *= size;
		out.z *= size;
		out.radius *= size;
		return true;
	}
	const scale = puffScale(t);
	// A direction on the sphere, biased up: the blast climbs.
	const u = hash(seed, i * 3 + 1);
	const v = hash(seed, i * 3 + 2);
	const w = hash(seed, i * 3 + 3);
	const yaw = u * Math.PI * 2;
	const dy = -0.35 + v * 1.25;
	const flat = Math.sqrt(Math.max(0, 1 - Math.min(1, dy * dy)));
	const dx = Math.cos(yaw) * flat;
	const dz = Math.sin(yaw) * flat;
	out.seed = (seed * 7.31 + i * 2.399963) % (Math.PI * 2);
	if (i < t.fire) {
		// The fireball: the first puff is the flash at the centre, the rest burst out after it.
		const delay = i === 0 ? 0 : (i / t.fire) * t.buildMs;
		const life = t.lifeMs * (0.62 + 0.12 * w) - delay;
		const local = ageMs - delay;
		if (local < 0 || local >= life) return false;
		const a = local / life;
		const out01 = easeOut(clamp01(local / 520));
		const reach = i === 0 ? 0 : t.reach * (0.45 + 0.55 * w);
		out.x = dx * reach * out01;
		out.y = dy * reach * out01 + (t.rise * 0.6 * local) / 1000;
		out.z = dz * reach * out01;
		// Pops out fast, then swells slowly as it cools and billows.
		const pop = easeOut(clamp01(local / 160));
		const r0 = t.reach * (i === 0 ? 0.75 : 0.42 + 0.18 * v);
		out.radius = scale * r0 * (0.35 + 0.65 * pop) * (1 + 0.45 * a);
		out.heat = 1 - clamp01(local / (t.burnMs * (0.8 + 0.4 * u)));
		out.alpha = a < 0.55 ? 1 : 1 - (a - 0.55) / 0.45;
		out.age = clamp01((local - t.burnMs) / Math.max(1, life - t.burnMs));
		return true;
	}
	// The smoke: rolls out of the fireball as it cools, rises and thins.
	const j = i - t.fire;
	const n = t.smoke;
	const delay = t.buildMs * 0.6 + (j / n) * t.burnMs * 0.7;
	const life = t.lifeMs - delay - w * 200;
	const local = ageMs - delay;
	if (local < 0 || local >= life) return false;
	const a = local / life;
	const out01 = easeOut(clamp01(local / 1400));
	const reach = t.reach * (0.5 + 0.9 * w);
	out.x = dx * reach * (0.4 + 0.6 * out01);
	out.y = (dy * 0.6 + 0.2) * reach * (0.4 + 0.6 * out01) + (t.rise * local) / 1000;
	out.z = dz * reach * (0.4 + 0.6 * out01);
	const grow = 1 - (1 - a) * (1 - a);
	out.radius = scale * t.reach * (0.4 + 0.15 * v) * (0.6 + 0.9 * grow);
	// Lit from inside by the fire it rolls out of, a moment.
	out.heat = 0.45 * (1 - clamp01(local / 380));
	out.alpha = a < 0.4 ? clamp01(local / 120) : Math.max(0, 1 - (a - 0.4) / 0.6);
	out.age = a;
	return true;
}

/** The view's shake (#797): full near the blast, nothing far off; reduced motion gets a fraction. */
export const BOOM_SHAKE = {
	/** Metres of aim offset at or inside `near`: a little under the shield-down hit's 3. */
	max: 2.4,
	/** Metres within which the shake is full. */
	near: 40,
	/** Metres past which there is none. */
	far: 420,
	/** What reduced motion keeps of it. */
	reducedMotion: 0.25
} as const;

/** How hard a boom `distance` metres away shakes the view, metres of aim offset. */
export function boomShake(
	distance: number,
	reducedMotion: boolean,
	tuning: typeof BOOM_SHAKE = BOOM_SHAKE
): number {
	const fall = 1 - clamp01((distance - tuning.near) / (tuning.far - tuning.near));
	// Squared: the shake falls off fast once past arm's reach.
	const amp = tuning.max * fall * fall;
	return reducedMotion ? amp * tuning.reducedMotion : amp;
}
