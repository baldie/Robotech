/**
 * Minmei's cassette (#450, the roguelike loop, PR #429's design note). Straight
 * out of the show, where Minmei's songs stun the Zentraedi:
 *
 * - A cassette lies in a **record store**, and a **stereo** stands in a
 *   separate electronics shop, far across the city (#439 `spread`). Both are
 *   shop units of ordinary generated buildings, found on foot, never spotted:
 *   the record store has its signs only up close (render/city/cassetteView).
 * - **Carrying it is protoculture** (#444): one tick on every bar. **Playing
 *   it costs that tick** (David).
 * - Played, it **loops until the stereo is destroyed** (David), no timer.
 *   The disc goes in first with David's click (#881, `insertMs`): the song
 *   starts when that ends. It plays **alone for a beat** first (#748, `leadMs`). Then every
 *   Zentraedi in earshot (#449's `heard`) is **transfixed**: it turns,
 *   looks up, drifts slowly to the music and holds there, guns quiet, until
 *   attacked. A battle pod on its legs runs there down the streets instead
 *   (#892, core/cassette/songRun, `?songrun=off`). A quick cutscene watches
 *   the nearest from behind.
 * - **A hit wakes only the one hit** (the note's open question 3; its
 *   recommendation, shipped as a logged guess).
 * - **The boss only staggers** (David): it reels for a few seconds, then
 *   shakes it off and comes back angrier, spotting you at once with its guns
 *   cool. Its escorts stay held.
 * - **The stereo is destroyed** by a Zentraedi blowing up beside it, by a
 *   dumbfire's big blast, or with its building (`wreckBuilding`, with
 *   Building destruction on, #454). The song cuts out, and every held
 *   Zentraedi wakes. Either shop falling before the song is played loses it
 *   for the run (#531).
 *
 * Standard since David kept it (#606, #623); `?cassette=off` is the kill switch.
 * Engine-free and seeded. Every number in CASSETTE is a guess (taste:pacing),
 * not yet seen by David.
 */
import type { Lead } from '../guide/lead';
import { heard, type Noise } from '../guide/alert';
import { clamp, length, multiply, rotateVector, slerp, sub, type Quat, type Vec3 } from '../math';
import { CRAFTS } from '../craft';
import { lookRotation } from '../mission/sequencer';
import type { CassetteSites } from './sites';
import { FILM_CLIPS, pickFilmSet } from '../audio/film';
import { alongRoute, routeLength } from './songRun';

export const CASSETTE = {
	/** The record store keeps this much clear ground from the stereo's lot (m): a walk across the city. */
	apart: 550,
	/** Metres in through the shop door the tape lies, and the stereo stands. */
	tapeIn: 2.2,
	stereoIn: 2.6,
	/** On foot, within this on plan (m) of the tape or the stereo, the context press takes or plays. */
	reach: 2.2,
	/** And this far over or under the pilot's feet (m): not from the floor above. */
	sameFloor: 1.5,
	/**
	 * Its earshot (m, #449): the loudest sound in the city (the note), past
	 * the afterburner's 850.
	 */
	earshot: 900,
	/**
	 * A held Zentraedi stands on its feet on the street before the shop (#786,
	 * David: "standing on the ground in front of the radio, not floating in
	 * mid air"): its spot is `holdOut` out from the door (the middle of the
	 * street), the next `holdSpread` along it (core/cassette/sites holdSpots
	 * moves each clear of buildings, cars, posts and the others).
	 */
	holdSpread: 18,
	holdOut: 14,
	/** A spot keeps this much ground clear round it (m): a battle pod's legs. */
	holdClear: 6,
	/** ...this high (m): it stands under nothing. */
	holdTall: 22,
	/**
	 * A foe without legs (the Female Power Armor, with the pods off) stands
	 * upright, its body this far over its soles (m): the model's feet are at
	 * y = -8.4 as loaded (core/craft queadluun).
	 */
	armourStand: 8.4,
	/** It turns to the sound (ms), looks up (ms), then drifts to it this fast (m/s). */
	turnMs: 1200,
	lookMs: 900,
	walk: 9,
	/**
	 * A pod on its legs runs down the streets to it instead (#892, David: "have
	 * them run down the streets"; core/cassette/songRun): this fast (m/s), up
	 * to it at `runAccel` (m/s²), after dropping to the street at `drop` (m/s)
	 * if the song caught it mid-jump. Its stride, and so its legs' cadence,
	 * follows the ground it covers (core/foes/podGait).
	 */
	run: 30,
	runAccel: 20,
	drop: 30,
	/** Rising over the roofs between, m/s, and the margin over them (m). */
	climb: 10,
	overRoofs: 12,
	/**
	 * The song plays alone this long (ms) before any Zentraedi notices it and
	 * the cutscene cuts to the nearest turning (#748): a beat of music over the
	 * empty street first. `?cassettebeat=off` makes it 0.
	 */
	leadMs: 2000,
	/**
	 * The disc going into the boombox (#881): David's insert click plays this
	 * long (ms, the whole clip, core/audio/film boombox_disc_insert) before the
	 * song starts. Everything timed off the song (the beat, the hold, the
	 * cutscene) counts from the song, not the press.
	 */
	insertMs: Math.round(FILM_CLIPS.boombox_disc_insert.seconds * 1000),
	/** The cutscene (ms): from behind the nearest held one. */
	cutsceneMs: 4800,
	/** ...this far behind it and this high over it (m). */
	cutBack: 38,
	cutUp: 9,
	/** The boss reels this long (ms), then comes back angrier. */
	staggerMs: 3500,
	/** Its head shakes this far (radians) this fast (Hz) while it reels. */
	reel: 0.35,
	reelHz: 2.2,
	/** A Zentraedi blowing up within this (m) of the stereo takes it out. */
	foeBlast: 80,
	/** A dumbfire bursting within this (m) does (core/missile/dumbfire's 48 m blast, and a little). */
	dumbBlast: 55
} as const;

export type CassetteTuning = { readonly [K in keyof typeof CASSETTE]: number };

const switchedOff = (search: string, name: string) => {
	const word = new URLSearchParams(search).get(name)?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return word === 'off' || word === '0' || word === 'false';
};

/** Minmei's cassette is in the city (#450, standard since #623); false with `?cassette=off`, `0` or `false`. */
export function cassetteEnabled(search: string): boolean {
	return !switchedOff(search, 'cassette');
}

/**
 * The cassette's numbers this run: CASSETTE, with no lead-in beat (#748)
 * under `?cassettebeat=off`, `0` or `false`: the Zentraedi notice at once.
 * Under `?newsfx=off` there is no insert click (#881), so the song starts on
 * the press, as before it.
 */
export function cassetteTuning(search: string): CassetteTuning {
	const noBeat = switchedOff(search, 'cassettebeat');
	const noClick = !pickFilmSet(search).fresh;
	if (!noBeat && !noClick) return CASSETTE;
	return { ...CASSETTE, ...(noBeat ? { leadMs: 0 } : {}), ...(noClick ? { insertMs: 0 } : {}) };
}

/** Where the tape is this run: on its shelf, in the pilot's hand, put down in the street (#918, core/hand: where), in the stereo, or the stereo destroyed. */
export type CassettePhase = 'shelf' | 'carried' | 'dropped' | 'playing' | 'silent';

export interface Cassette {
	readonly phase: CassettePhase;
	/**
	 * The run's clock when the song starts: `insertMs` after the press that put
	 * the disc in (#881), so for that long it lies ahead of the clock. Null
	 * before the press.
	 */
	readonly playedAt: number | null;
	/** The cutscene's subject (an index into the run's foes: 0 the lead), and where the eye stands. */
	readonly shot: { readonly foe: number; readonly eye: Vec3 } | null;
}

export function createCassette(): Cassette {
	return { phase: 'shelf', playedAt: null, shot: null };
}

/** What the context press does now (the Get out slot, #222): take the tape, play it, or nothing. */
export type CassetteOffer = 'take' | 'play' | null;

const within = (pilot: Vec3, at: Vec3, t: CassetteTuning) =>
	Math.hypot(pilot.x - at.x, pilot.z - at.z) <= t.reach && Math.abs(pilot.y - at.y) <= t.sameFloor;

/** The pilot's feet at `pilot` (null in the machine): what a press does. */
export function cassetteOffer(
	c: Cassette | null | undefined,
	s: CassetteSites | null | undefined,
	pilot: Vec3 | null,
	t: CassetteTuning = CASSETTE
): CassetteOffer {
	if (!c || !s || !pilot) return null;
	if (c.phase === 'shelf' && within(pilot, s.store.at, t)) return 'take';
	if (c.phase === 'carried' && within(pilot, s.stereo.at, t)) return 'play';
	return null;
}

/** Float slack on the run's clock, a sum of 1000/60 ms steps. */
const SLACK_MS = 1e-6;

/**
 * The song is heard at `clock` (#881): the disc is in and its insert click
 * has played out. False while the click plays, and once the stereo is gone.
 */
export function songOn(c: Cassette | null | undefined, clock: number): boolean {
	return !!c && c.phase === 'playing' && c.playedAt !== null && clock >= c.playedAt - SLACK_MS;
}

/**
 * The song has played alone its beat by `clock` (#748): the Zentraedi in
 * earshot notice it from now on. False before it is put on.
 */
export function beatOver(
	c: Cassette | null | undefined,
	clock: number,
	t: CassetteTuning = CASSETTE
): boolean {
	return !!c && c.playedAt !== null && clock - c.playedAt >= t.leadMs - SLACK_MS;
}

/** The beat ends at the step of `stepMs` ending at `clock`: the one the cutscene picks its Zentraedi in. */
export function beatEnds(
	c: Cassette | null | undefined,
	clock: number,
	stepMs: number,
	t: CassetteTuning = CASSETTE
): boolean {
	return beatOver(c, clock, t) && !beatOver(c, clock - stepMs, t);
}

/** The cutscene is on at `clock`: from the beat's end (#748), for `cutsceneMs`. */
export function cutsceneOn(
	c: Cassette | null | undefined,
	clock: number,
	t: CassetteTuning = CASSETTE
) {
	return (
		!!c?.shot &&
		c.playedAt !== null &&
		beatOver(c, clock, t) &&
		clock - c.playedAt < t.leadMs + t.cutsceneMs
	);
}

// --- Held -------------------------------------------------------------------

/**
 * A Zentraedi the song holds. `held`: turning, looking up, drifting to the
 * music, then standing there. `reeling`: the boss, clutching its head.
 * `woken`: attacked, shaken off, or the stereo gone; the song never holds it
 * again this run.
 */
export interface Transfix {
	readonly state: 'held' | 'reeling' | 'woken';
	/** Ms in this state. */
	readonly ms: number;
	/** Where it drifts to and stands, and the height it crosses the roofs at. */
	readonly hold: Vec3;
	readonly cruise: number;
	/** Where it faced when it heard it: it turns from here. */
	readonly from: Quat;
	/**
	 * A pod's run down the streets (#892, core/cassette/songRun): where it
	 * starts, at its standing height, then each corner, then `hold`. Absent
	 * or null: it drifts over the roofs (#786).
	 */
	readonly route?: readonly Vec3[] | null;
	/** Metres run along `route`, and its pace now (m/s). */
	readonly along?: number;
	readonly speed?: number;
}

/** Still in the song's hold: held, or the boss reeling. */
export const spellbound = (lead: Lead | null | undefined): boolean =>
	!!lead?.transfix && lead.transfix.state !== 'woken';

/** The song, as #449's ears hear it: a noise at the stereo, `earshot` round. */
export const song = (s: CassetteSites, t: CassetteTuning = CASSETTE): Noise => ({
	at: s.stereo.at,
	reach: t.earshot
});

/** Whether a Zentraedi at `at` hears the song. */
export const hearsSong = (at: Vec3, s: CassetteSites, t: CassetteTuning = CASSETTE): boolean =>
	heard(at, [song(s, t)]) !== null;

/**
 * Where held Zentraedi stand, on plan, with no city to clear them against:
 * on the street before the stereo's shop, `holdOut` out from the door, each
 * `holdSpread` along the street from the last (`slot` 0, 1, 2...: centre, one
 * side, the other). `y` is the street (0, where guide/roam keeps a walker's soles): their soles, not
 * their bodies (`standAt`). core/cassette/sites holdSpots is the real thing.
 */
export function holdPoint(s: CassetteSites, slot: number, t: CassetteTuning = CASSETTE): Vec3 {
	const { door, out } = s.stereo;
	const mx = (door.a[0] + door.b[0]) / 2;
	const mz = (door.a[1] + door.b[1]) / 2;
	const side = slot === 0 ? 0 : (slot % 2 === 1 ? 1 : -1) * Math.ceil(slot / 2) * t.holdSpread;
	return {
		x: mx + out.x * t.holdOut - out.z * side,
		y: 0,
		z: mz + out.z * t.holdOut + out.x * side
	};
}

/** A foe's body over its soles, standing (m): a walker's `stand`, else the power armour's. */
export const standOf = (lead: Lead, t: CassetteTuning = CASSETTE): number =>
	lead.walker?.stand ?? t.armourStand;

/** Where `lead`'s body is, standing on its feet at the spot `feet`. */
export const standAt = (lead: Lead, feet: Vec3, t: CassetteTuning = CASSETTE): Vec3 => ({
	x: feet.x,
	y: feet.y + standOf(lead, t),
	z: feet.z
});

/**
 * Which of `spots` (best first) a Zentraedi the song takes now stands at: the
 * first no other held one stands at (`taken`, their holds' soles or bodies,
 * on plan). Past them all, `holdPoint`'s along the street.
 */
export function freeSpot(
	spots: readonly Vec3[],
	taken: readonly Vec3[],
	s: CassetteSites,
	t: CassetteTuning = CASSETTE
): Vec3 {
	const used = (p: Vec3) => taken.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1);
	const free = spots.find((p) => !used(p));
	if (free) return free;
	for (let slot = 0; ; slot++) {
		const p = holdPoint(s, slot, t);
		if (!used(p)) return p;
	}
}

/** The roofs a straight line on plan from `a` to `b` crosses: the highest, from `tops(x, z)`. */
function highestBetween(a: Vec3, b: Vec3, tops: (x: number, z: number) => number): number {
	const d = Math.hypot(b.x - a.x, b.z - a.z);
	const n = Math.max(1, Math.ceil(d / 16));
	let top = 0;
	for (let k = 0; k <= n; k++) {
		const f = k / n;
		top = Math.max(top, tops(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f));
	}
	return top;
}

/**
 * The song takes `lead`: it will stand at `hold` (its body, on its feet:
 * `standAt`), crossing the roofs between at `cruise`. A boss reels instead. `tops(x, z)` is the roof height there
 * (0 over the street).
 */
export function transfix(
	lead: Lead,
	hold: Vec3,
	tops: (x: number, z: number) => number,
	t: CassetteTuning = CASSETTE,
	/** Its run down the streets to `hold` (#892, songRun songRoute), corners then `hold`: a pod on its legs only. */
	route: readonly Vec3[] | null = null
): Lead {
	if (lead.transfix) return lead;
	const run =
		route && lead.walker && lead.role !== 'boss'
			? [{ x: lead.position.x, y: hold.y, z: lead.position.z }, ...route]
			: null;
	// Over a roof, its soles clear it by `overRoofs`; over the street it keeps its height.
	const roofs = highestBetween(lead.position, hold, tops);
	const cruise = Math.max(
		hold.y,
		lead.position.y,
		roofs > 0 ? roofs + t.overRoofs + standOf(lead, t) : 0
	);
	return {
		...lead,
		before: lead.position,
		moving: false,
		transfix: {
			state: lead.role === 'boss' ? 'reeling' : 'held',
			ms: 0,
			hold,
			cruise,
			from: lead.orientation,
			...(run ? { route: run, along: 0, speed: 0 } : {})
		}
	};
}

/** Attacked, shaken off or the song gone: it is itself again, and the song never holds it again. */
export function wake(lead: Lead): Lead {
	if (!lead.transfix || lead.transfix.state === 'woken') return lead;
	return { ...lead, transfix: { ...lead.transfix, state: 'woken', ms: 0 } };
}

const flat = (v: Vec3): Vec3 => {
	const l = Math.hypot(v.x, v.z);
	return l > 1e-6 ? { x: v.x / l, y: 0, z: v.z / l } : { x: 0, y: 0, z: 1 };
};

/**
 * One fixed step of a held Zentraedi: it turns to the sound, looks up, then
 * rises over the roofs between if it must, drifts to its spot, and settles
 * there facing the shop. A boss reels where it is for `staggerMs`; then it is
 * `woken` (the caller makes it angrier: core/run). Its guns are quiet.
 */
export function stepHeld(
	lead: Lead,
	stereo: Vec3,
	dtMs: number,
	t: CassetteTuning = CASSETTE,
	/** It wears the power armour, which flies pitched (core/craft); false, a figure standing as it flies (#1289, Miriya). */
	pitched = true
): Lead {
	const tf = lead.transfix!;
	const ms = tf.ms + dtMs;
	const p = lead.position;
	const toSong = flat(sub(stereo, p));
	if (tf.state === 'reeling') {
		if (ms >= t.staggerMs) return wake({ ...lead, before: p });
		// Clutching its head: a shake, side to side, under a stoop.
		const shake = Math.sin((ms / 1000) * t.reelHz * 2 * Math.PI) * t.reel;
		const fwd = rotateVector(tf.from, { x: 0, y: 0, z: 1 });
		const f = flat(fwd);
		const c = Math.cos(shake),
			s = Math.sin(shake);
		const look = { x: f.x * c - f.z * s, y: -0.35, z: f.x * s + f.z * c };
		return {
			...lead,
			before: p,
			moving: false,
			orientation: lookRotation(look),
			transfix: { ...tf, ms }
		};
	}
	if (tf.state !== 'held') return lead;
	const base = { ...lead, before: p, transfix: { ...tf, ms } };
	// Turning to the sound...
	if (ms < t.turnMs) {
		const k = clamp(ms / t.turnMs, 0, 1);
		const eased = k * k * (3 - 2 * k);
		return { ...base, moving: false, orientation: slerp(tf.from, lookRotation(toSong), eased) };
	}
	// ...and looking up, as if it heard something.
	if (ms < t.turnMs + t.lookMs) {
		const k = (ms - t.turnMs) / t.lookMs;
		const up = Math.sin(k * Math.PI) * 0.45;
		return { ...base, moving: false, orientation: lookRotation({ ...toSong, y: up }) };
	}
	if (tf.route) return runHeld(lead, base, stereo, dtMs, t);
	// Then slowly to the music: over the roofs if they stand between, across
	// to its spot, then down onto its feet there (#786): never held in the air.
	const step = (t.walk * dtMs) / 1000;
	const rise = (t.climb * dtMs) / 1000;
	const away = Math.hypot(tf.hold.x - p.x, tf.hold.z - p.z);
	let next: Vec3;
	if (away > 0.05 && p.y < tf.cruise - 0.05) {
		next = { ...p, y: Math.min(tf.cruise, p.y + rise) };
	} else if (away > 0.05) {
		const k = Math.min(1, step / away);
		next = { x: p.x + (tf.hold.x - p.x) * k, y: p.y, z: p.z + (tf.hold.z - p.z) * k };
	} else {
		const dy = tf.hold.y - p.y;
		next = { ...tf.hold, y: p.y + Math.sign(dy) * Math.min(Math.abs(dy), rise) };
	}
	const moving = length(sub(next, p)) > 1e-4;
	const facing = flat(sub(stereo, next));
	// On its feet: at its standing height (the street's, its spot's).
	const onFeet = Math.abs(next.y - tf.hold.y) < 1e-3;
	const there = away <= 0.05;
	// The power armour stands upright at its spot, undoing the pitch it flies at (core/craft).
	const upright =
		!lead.walker && there && pitched
			? multiply(lookRotation(facing), conjugate(CRAFTS.queadluun.alignment))
			: lookRotation(facing);
	const walker = lead.walker && {
		...lead.walker,
		grounded: onFeet,
		stride: lead.walker.stride + (onFeet ? Math.hypot(next.x - p.x, next.z - p.z) : 0)
	};
	const dt = dtMs / 1000;
	const roam = lead.roam && {
		...lead.roam,
		velocity: { x: (next.x - p.x) / dt, y: (next.y - p.y) / dt, z: (next.z - p.z) / dt }
	};
	return {
		...base,
		position: next,
		moving,
		orientation: slerp(lead.orientation, upright, Math.min(1, dtMs / 250)),
		...(walker ? { walker } : {}),
		...(roam ? { roam } : {})
	};
}

/**
 * A pod's run to the music (#892): down onto the street if the song caught it
 * in the air, then along its route on its feet, picking up to `run`, turning
 * at the corners, till it stands at its spot facing the shop.
 */
function runHeld(lead: Lead, base: Lead, stereo: Vec3, dtMs: number, t: CassetteTuning): Lead {
	const tf = base.transfix!;
	const route = tf.route!;
	const p = lead.position;
	const dt = dtMs / 1000;
	const start = route[0]!;
	const floor = start.y;
	let next: Vec3;
	let along = tf.along ?? 0;
	let speed = tf.speed ?? 0;
	let heading: Vec3 | null = null;
	const airborne = p.y > floor + 1e-3;
	const total = routeLength(start, route);
	if (airborne) {
		next = { ...p, y: Math.max(floor, p.y - t.drop * dt) };
	} else if (along < total) {
		speed = Math.min(t.run, speed + t.runAccel * dt);
		along = Math.min(total, along + speed * dt);
		const on = alongRoute(start, route, along);
		next = on.at;
		heading = on.heading;
	} else {
		speed = 0;
		next = { ...route[route.length - 1]! };
	}
	const there = !airborne && along >= total;
	const onFeet = Math.abs(next.y - floor) < 1e-3;
	const facing = there || !heading ? flat(sub(stereo, next)) : heading;
	const walker = lead.walker && {
		...lead.walker,
		grounded: onFeet,
		stride: lead.walker.stride + (onFeet ? Math.hypot(next.x - p.x, next.z - p.z) : 0)
	};
	const roam = lead.roam && {
		...lead.roam,
		velocity: { x: (next.x - p.x) / dt, y: (next.y - p.y) / dt, z: (next.z - p.z) / dt }
	};
	return {
		...base,
		position: next,
		moving: length(sub(next, p)) > 1e-4,
		orientation: slerp(lead.orientation, lookRotation(facing), Math.min(1, dtMs / 150)),
		transfix: { ...tf, along, speed },
		...(walker ? { walker } : {}),
		...(roam ? { roam } : {})
	};
}

const conjugate = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

/** The cutscene's eye: behind the Zentraedi, as it faced when it heard the song, and over it. */
export function shotEye(lead: Lead, t: CassetteTuning = CASSETTE): Vec3 {
	const back = flat(rotateVector(lead.orientation, { x: 0, y: 0, z: 1 }));
	return {
		x: lead.position.x - back.x * t.cutBack,
		y: lead.position.y + t.cutUp,
		z: lead.position.z - back.z * t.cutBack
	};
}

/**
 * Whether what blew up this step takes the stereo with it: a Zentraedi
 * destroyed within `foeBlast` (`killed`), or a dumbfire burst within
 * `dumbBlast` (`dumbs`).
 */
export function stereoBlown(
	stereo: Vec3,
	killed: readonly Vec3[],
	dumbs: readonly Vec3[],
	t: CassetteTuning = CASSETTE
): boolean {
	const near = (at: Vec3, r: number) => length(sub(at, stereo)) <= r;
	return killed.some((k) => near(k, t.foeBlast)) || dumbs.some((d) => near(d, t.dumbBlast));
}

/**
 * A building came down (core/run buildingFell, #454): the stereo's cuts the
 * song out with it (David), or (#531) leaves the tape nothing to play on;
 * the record store's, with the tape still on its shelf, buries it. Either
 * way there is no song this run, and nothing for the boss to stagger at.
 */
export function wreckBuilding(c: Cassette, s: CassetteSites, building: number): Cassette {
	if (c.phase === 'silent') return c;
	const stereo = s.stereo.building === building;
	const store = s.store.building === building && c.phase === 'shelf';
	return stereo || store ? { ...c, phase: 'silent' } : c;
}

/**
 * The cutscene's camera (#450): from `eye`, on the Zentraedi at `foe` (drawn
 * between steps), looking a little over it, as it turns and goes to the music.
 */
export function shotView(
	eye: Vec3,
	foe: Vec3
): { eye: Vec3; target: Vec3; up: Vec3; boomOrientation: Quat } {
	const target = { x: foe.x, y: foe.y + 4, z: foe.z };
	const d = sub(target, eye);
	return { eye, target, up: { x: 0, y: 1, z: 0 }, boomOrientation: lookRotation(d) };
}
