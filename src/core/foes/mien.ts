/**
 * Intruders show what they are thinking (#1394). David, 2026-12-14: "Limp,
 * alien character only when there is more than 1 in the biome. And when
 * they're talking to each other they should face each other and gesticulate
 * (point towards area of interest for officer and boss) or nod vigorously for
 * battlepod. And yes, they should react and have a beat before acting. It
 * would be good to see them pause and squat to look inside windows as well,
 * or gently prod vehicles to see if someone is in there. Looking towards the
 * sky when a noise alerts them that is not nearby."
 *
 * A foe's `mien` is how it carries itself: gameplay state on its own record,
 * stepped on the fixed tick (core/run), seeded by its own salt. The render
 * side only reads the pose it leaves (`mienAt`): its body's pitch, a squat,
 * a prodding foot, a nod; its legs' limp.
 *
 * - **A beat before acting.** It goes up an alert state (heard you, spotted
 *   you, or was called): it brakes to a stand, turns to face what it heard
 *   (its whole body, on the AI's own facing, `face` rad/s at most: a turn
 *   that settles, never a spin, #691) and holds for `beatMs` before its roam
 *   picks up again. Its body's look (#805) turns to it first.
 * - **A distant noise: it looks up.** Heard further off than `far`, it
 *   tilts its body up toward the sky that way (`sky`), and turns at a
 *   steadier rate than for a sound beside it.
 * - **A limp.** A blow that lands on its legs (under its hips) lames that
 *   leg; it limps on it from then on (podGait `limp`). Its pace is the AI's.
 * - **Talking to each other, only with company.** A call to the others (a
 *   find shouted, the officer's callout, the boss's sweep; the chatter of
 *   #1257) with another foe within `talk.near` and alive: both hold, face
 *   each other, and gesture by kind. The officer (Glaug) and the boss point
 *   toward the place of interest (where it had you or heard you, never where
 *   you are); the battle pod nods. A lone intruder does none of it, and makes
 *   no chatter (core/body/report).
 * - **Searching like soldiers.** Unaware or looking for you (not seeing
 *   you), walking, now and then (`search.everyMs`) it stops by a parked car
 *   and gently prods it with a foot, or by a building and squats to look in
 *   at its windows from the street (no Zentradi inside: the doors are too small).
 * - **A squat is one move** (#1514). David, 2026-12-14: "the squat -> stand
 *   back up should essentially be 1 animation." It squats only once braked
 *   to a stand, down at `peek.sink` m/s, and stands back up at `peek.rise`;
 *   while its legs are bent at all it holds (`holding`): no step, no turn,
 *   no run, no hop. Alerted halfway (it hears, is called, or is shot, #1486)
 *   it rises at once, at `peek.quick`, but all the way, and only then turns
 *   and goes. Its squat is its record's `pose.crouch`, the one number both
 *   its hold and its drawn body height read, so its feet stay on the street.
 *
 * The hold delays what it does, so this is `sim` (the run's rules change);
 * the poses alone would be `view`. Behind Options > Experimental, off until
 * David has played it (#255). Engine-free.
 * Taste calls (silhouettes, pacing): every number in MIEN is a guess, not yet
 * seen by David (Taste.md).
 */
import { raycast, type Box } from '../collision/proxy';
import { isDown } from '../combat/damage';
import type { Alert, Awareness } from '../guide/alert';
import type { Lead } from '../guide/lead';
import { rotateVector, type Quat, type Vec3 } from '../math';
import type { DollSense } from './dollStare';
import type { FoeModelId } from './pods';
import { idOf, slotOf } from '../body/foes';

/** How they show it. Ms, metres, radians. */
export interface MienTuning {
	/** The beat it holds after something alerts it, ms: [least, most]. */
	readonly beatMs: readonly [number, number];
	/** Heard further off than this (m, on plan), it looks up toward the sky that way. */
	readonly far: number;
	/** Its body tilts up this much to the sky (rad), for this long (ms). */
	readonly sky: { readonly pitch: number; readonly ms: number };
	/** Its fastest turn to face what it holds for, rad/s; and how fast its brakes stop it, m/s². */
	readonly face: number;
	readonly brake: number;
	/** Talking to each other. */
	readonly talk: {
		/** The other is within this, m. */
		readonly near: number;
		/** How long they talk, ms. */
		readonly ms: number;
		/** The officer and the boss point between these shares of it. */
		readonly point: readonly [number, number];
		/** ...their body raised this much as they point, rad. */
		readonly pointPitch: number;
		/** The battle pod nods between these shares, this often (Hz) and this deep (rad). */
		readonly nod: readonly [number, number];
		readonly nodHz: number;
		readonly nodPitch: number;
	};
	/** Searching: peeking in at windows and prodding cars. */
	readonly search: {
		/** Ms between its looks round, while unaware and while searching: [least, most]. */
		readonly everyMs: readonly [number, number];
		readonly searchingMs: readonly [number, number];
		/** It walks no faster than this to stop for one, m/s. */
		readonly slow: number;
	};
	/** A peek: a building's face within these (m), held this long, this deep a squat (m), eyes a little down. */
	readonly peek: {
		readonly near: readonly [number, number];
		readonly ms: number;
		readonly crouch: number;
		readonly pitch: number;
		/**
		 * Its squat's pace (#1514), m/s: down, back up at its leisure, and back
		 * up startled (alerted mid-squat). Linear, so it lands on its feet exactly.
		 */
		readonly sink: number;
		readonly rise: number;
		readonly quick: number;
	};
	/** A prod: a car within this (m), held this long, two taps, eyes down on it. */
	readonly prod: {
		readonly near: number;
		readonly ms: number;
		readonly taps: number;
		readonly pitch: number;
	};
	/** Its pose eases to each new one at this rate, 1/s. */
	readonly ease: number;
}

export const MIEN: MienTuning = {
	beatMs: [450, 800],
	far: 220,
	sky: { pitch: 0.32, ms: 1800 },
	face: 1.6,
	brake: 40,
	talk: {
		near: 260,
		ms: 2200,
		point: [0.3, 0.75],
		pointPitch: 0.1,
		nod: [0.3, 0.85],
		nodHz: 3.2,
		nodPitch: 0.16
	},
	search: { everyMs: [14000, 26000], searchingMs: [7000, 14000], slow: 30 },
	peek: { near: [6, 34], ms: 2800, crouch: 3, pitch: -0.06, sink: 6, rise: 4, quick: 12 },
	prod: { near: 16, ms: 2400, taps: 2, pitch: -0.18 },
	ease: 5
};

/** What it holds for. */
export type Hold = 'beat' | 'talk' | 'peek' | 'prod';

/** A talk with another foe (#1394). */
export interface Talk {
	/** The other's id (#1540, body/foes `idOf`): its slot in `allFoes` shifts as foes go down. */
	readonly with: number;
	/** The place of interest it points to (the officer and the boss). */
	readonly point: Vec3;
	/** Ms into the talk. */
	readonly ms: number;
	/** Points (officer, boss) or nods (battle pod). */
	readonly gesture: 'point' | 'nod';
}

/** Its pose, as the render side draws it. */
export interface MienPose {
	/** Its body's tilt on its hips, rad: positive, nose up. */
	readonly pitch: number;
	/** Its squat, metres its body sinks on bent legs. */
	readonly crouch: number;
	/** Its side A foot's prod, 0-1 (out and up over a car's roof). */
	readonly prod: number;
}

export const REST_POSE: MienPose = { pitch: 0, crouch: 0, prod: 0 };

/**
 * A squat under way (#1514), from its peek's start until it stands again:
 * what it knew when it went down (its alert's state and point), and whether
 * something has startled it up since.
 */
export interface Squat {
	readonly state: Awareness;
	readonly at: Vec3 | null;
	readonly startled: boolean;
}

export interface Mien {
	/** Ms it still holds still for `hold`; 0, it is about its business. */
	readonly holdMs: number;
	readonly hold: Hold | null;
	/** Ms its hold lasts in all: a prod and a nod time from it. */
	readonly holdOf: number;
	/** Where its hold faces: what it heard, the other, the window, the car. */
	readonly look: Vec3 | null;
	/** Ms it still looks up to the sky (a far noise). */
	readonly skyMs: number;
	readonly talk: Talk | null;
	/** Its lamed leg: side A (0, +x) or B (1); null, sound. */
	readonly limp: 0 | 1 | null;
	/** Ms to its next look round (a peek or a prod). */
	readonly searchMs: number;
	/** The generator's state. */
	readonly seed: number;
	readonly pose: MienPose;
	/** ...a step back, to draw it between steps. */
	readonly was: MienPose;
	/** Its squat under way (#1514); null, on its feet. */
	readonly squat: Squat | null;
	/** What it makes of the window dolls (#2582, core/foes/dollStare). Absent: nothing, or the stare is off. */
	readonly dolls?: DollEye;
}

/** A pod's eye for the window dolls (#2582). */
export interface DollEye {
	/** Ms to its next look for one. */
	readonly lookMs: number;
	/** The dolls it has fallen for: never the same one twice. */
	readonly stared: readonly string[];
	/** The one it stares at while it peeks, and the way it tilts first; null for none. */
	readonly now: { readonly id: string; readonly side: 1 | -1 } | null;
}

/** mulberry32, one draw: the next state and a number in [0, 1). */
function draw(seed: number): { seed: number; value: number } {
	const s = (seed + 0x6d2b79f5) >>> 0;
	let t = s;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	return { seed: s, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

/** A foe's first mien: nothing held, its generator seeded by `salt`. */
export function createMien(salt: number, t: MienTuning = MIEN): Mien {
	const a = draw((salt * 2246822519) >>> 0);
	return {
		holdMs: 0,
		hold: null,
		holdOf: 0,
		look: null,
		skyMs: 0,
		talk: null,
		limp: null,
		searchMs: t.search.everyMs[0] * (0.5 + a.value),
		seed: a.seed,
		pose: REST_POSE,
		was: REST_POSE,
		squat: null
	};
}

/** How a model talks with its body: the battle pod nods, the officer and the boss point. */
export function gestureOf(model: FoeModelId): Talk['gesture'] {
	return model === 'regult' ? 'nod' : 'point';
}

const RANK: Readonly<Record<Awareness, number>> = { unaware: 0, heard: 1, spotted: 2 };

/** What the world gives its search: the parked cars, and the buildings' lots near a point. */
export interface MienWorld {
	readonly cars?: readonly Vec3[];
	/** The lots of the buildings near (x, z). */
	lotsNear(x: number, z: number): readonly { x0: number; x1: number; z0: number; z1: number }[];
}

/** What it goes on this step, besides itself. */
export interface MienSense {
	/** Its body's height over its soles (its eye on a window), m; 0 for a flyer. */
	readonly stand: number;
	/** On its legs: only a walker peeks, prods or limps. */
	readonly legs: boolean;
	readonly world: MienWorld | null;
	/** The window dolls, to one that would stop for them (#2582). Absent or null: not this one. */
	readonly dolls?: DollSense | null;
}

function holdFor(m: Mien, hold: Hold, ms: number, look: Vec3 | null): Mien {
	// A talk is never cut short by a beat; anything else gives way to the newer.
	if (m.hold === 'talk' && hold !== 'talk' && m.holdMs > 0) return m;
	return { ...m, hold, holdMs: ms, holdOf: ms, look };
}

/** The point of the rect `lot` nearest (x, z), and how far; null when (x, z) is inside it. */
function nearestOn(
	lot: { x0: number; x1: number; z0: number; z1: number },
	x: number,
	z: number
): { x: number; z: number; d: number } | null {
	const px = Math.min(lot.x1, Math.max(lot.x0, x));
	const pz = Math.min(lot.z1, Math.max(lot.z0, z));
	const d = Math.hypot(px - x, pz - z);
	return d < 1e-6 ? null : { x: px, z: pz, d };
}

/** Its look round: a car to prod, else a window to peek in at; null for nothing at hand. */
function lookRound(
	foe: Lead,
	sense: MienSense,
	t: MienTuning,
	r: number
): { hold: 'peek' | 'prod'; look: Vec3 } | null {
	const w = sense.world;
	if (!w) return null;
	const p = foe.position;
	let car: Vec3 | null = null;
	let best = t.prod.near;
	for (const c of w.cars ?? []) {
		const d = Math.hypot(c.x - p.x, c.z - p.z);
		if (d < best) {
			best = d;
			car = c;
		}
	}
	let face: { x: number; z: number; d: number } | null = null;
	for (const lot of w.lotsNear(p.x, p.z)) {
		const n = nearestOn(lot, p.x, p.z);
		if (n && n.d >= t.peek.near[0] && n.d <= t.peek.near[1] && (!face || n.d < face.d)) face = n;
	}
	const soles = p.y - sense.stand;
	const peek = face
		? {
				hold: 'peek' as const,
				look: { x: face.x, y: soles + sense.stand - t.peek.crouch, z: face.z }
			}
		: null;
	const prod = car ? { hold: 'prod' as const, look: { x: car.x, y: soles, z: car.z } } : null;
	// Both at hand: a car about one time in three.
	if (peek && prod) return r < 0.35 ? prod : peek;
	return peek ?? prod;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Whether `alert` is news to a foe that squatted knowing `squat` (#1514): it
 * went up a state, or has a new point to go to (a shot, #1486, set on its
 * record between steps, so never `raised` within one).
 */
function startles(squat: Squat, alert: Alert | undefined): boolean {
	if (!alert || alert.state === 'unaware') return false;
	if (RANK[alert.state] > RANK[squat.state]) return true;
	const a = alert.at;
	const b = squat.at;
	return !!a && (!b || a.x !== b.x || a.y !== b.y || a.z !== b.z);
}

/** It hears something this very step (guide/alert `stepAlert` starts its count again at each sound). */
const hearsNow = (alert: Alert | undefined) => alert?.state === 'heard' && alert.ms === 0;

/** Its eye for dolls `dtMs` on; a first look a while off. */
function eyed(eye: DollEye | undefined, dolls: DollSense, dtMs: number): DollEye {
	if (!eye) return { lookMs: dolls.tuning.firstMs, stared: [], now: null };
	return { ...eye, lookMs: Math.max(0, eye.lookMs - dtMs) };
}

/** The nearest window doll it sees this look and has not fallen for (#2582); null for none, or no look due. */
function dollInView(foe: Lead, m: Mien, dolls: DollSense | null | undefined) {
	if (!dolls || !m.dolls || m.dolls.lookMs > 0) return null;
	const [least, most] = dolls.tuning.near;
	const off = (at: Vec3) => Math.hypot(at.x - foe.position.x, at.z - foe.position.z);
	const near = dolls
		.out()
		.filter((d) => off(d.at) >= least && off(d.at) <= most && !m.dolls!.stared.includes(d.id))
		.sort((a, b) => off(a.at) - off(b.at));
	return near.find((d) => dolls.sees(d.at)) ?? null;
}

/** Whether it faces `look` within `tol` rad, on plan. */
function squared(foe: Lead, look: Vec3 | null, tol: number): boolean {
	if (!look) return true;
	const to = Math.atan2(look.x - foe.position.x, look.z - foe.position.z);
	return Math.abs(wrap(to - yawOf(foe.orientation))) <= tol;
}

/**
 * One fixed step of a foe's mien, after its roam step: `was` the foe before
 * the step, `now` after it. Starts a beat when it went up an alert state,
 * a look round when it is due and something is at hand; counts down its
 * hold, its look to the sky and its talk; eases its pose.
 */
export function stepMien(
	was: Lead,
	now: Lead,
	sense: MienSense,
	dtMs: number,
	t: MienTuning,
	salt: number
): Mien {
	let m = now.mien ?? was.mien ?? createMien(salt, t);
	if (isDown(now.health)) return { ...m, holdMs: 0, hold: null, talk: null };
	let seed = m.seed;
	const roll = () => {
		const d = draw(seed);
		seed = d.seed;
		return d.value;
	};
	const before = was.roam?.alert;
	const after = now.roam?.alert;
	const raised =
		!!after?.at &&
		after.state !== 'unaware' &&
		RANK[after.state] > RANK[before?.state ?? 'unaware'];
	const grounded = !now.walker || now.walker.grounded;
	const v = now.roam?.velocity;
	const still = !v || Math.hypot(v.x, v.z) < 1e-6;
	// Staring at a doll (#2582): it squats, and its stare counts, once it faces the window.
	const rapt = m.hold === 'peek' && !!m.dolls?.now;
	const settled =
		still && (!rapt || !sense.dolls || squared(now, m.look, sense.dolls.tuning.square));
	// Counted down first: a hold begun this step stands its whole length.
	m = {
		...m,
		holdMs: rapt && !settled ? m.holdMs : Math.max(0, m.holdMs - dtMs),
		skyMs: Math.max(0, m.skyMs - dtMs),
		searchMs: m.searchMs - dtMs,
		talk: m.talk ? { ...m.talk, ms: m.talk.ms + dtMs } : null
	};
	if (sense.dolls) m = { ...m, dolls: eyed(m.dolls, sense.dolls, dtMs) };
	// The doll taken, or gone with its building: nothing left to stare at.
	if (rapt && !sense.dolls?.out().some((d) => d.id === m.dolls!.now!.id)) m = { ...m, holdMs: 0 };
	if (m.holdMs <= 0) m = { ...m, hold: null, look: null, talk: null };
	if (m.dolls?.now && m.hold !== 'peek') m = { ...m, dolls: { ...m.dolls, now: null } };
	// Alerted mid-squat (#1514): it is startled up, and remembers what startled it.
	const startled = !!m.squat && (startles(m.squat, after) || (rapt && hearsNow(after)));
	if (startled) m = { ...m, squat: { state: after!.state, at: after!.at, startled: true } };
	const searching = after?.state === 'heard';
	const calm = !after || after.state === 'unaware' || (searching && !after.sees);
	const strolling =
		sense.legs && grounded && calm && (v ? Math.hypot(v.x, v.z) : 0) <= t.search.slow;
	const free = m.holdMs <= 0 && !m.squat;
	const doll = free && strolling && !hearsNow(after) ? dollInView(now, m, sense.dolls) : null;
	if (free && sense.dolls && m.dolls!.lookMs <= 0)
		m = { ...m, dolls: { ...m.dolls!, lookMs: sense.dolls.tuning.lookMs } };
	const down = {
		state: after?.state ?? 'unaware',
		at: after?.at ?? null,
		startled: false
	} as const;
	if ((raised || startled) && grounded && after?.at) {
		const at = after.at;
		const beat = t.beatMs[0] + roll() * (t.beatMs[1] - t.beatMs[0]);
		const far = Math.hypot(at.x - now.position.x, at.z - now.position.z) > t.far;
		m = holdFor(m, 'beat', beat, at);
		if (far) m = { ...m, skyMs: t.sky.ms };
	} else if (doll) {
		const [least, most] = sense.dolls!.tuning.ms;
		m = holdFor(m, 'peek', least + roll() * (most - least), doll.at);
		const now = { id: doll.id, side: roll() < 0.5 ? (1 as const) : (-1 as const) };
		m = { ...m, squat: down, dolls: { ...m.dolls!, stared: [...m.dolls!.stared, doll.id], now } };
	} else if (free && m.searchMs <= 0) {
		const range = searching ? t.search.searchingMs : t.search.everyMs;
		m = { ...m, searchMs: range[0] + roll() * (range[1] - range[0]) };
		if (strolling) {
			const look = lookRound(now, sense, t, roll());
			if (look) m = holdFor(m, look.hold, look.hold === 'peek' ? t.peek.ms : t.prod.ms, look.look);
			if (look?.hold === 'peek') m = { ...m, squat: down };
		}
	}
	// Anything but its peek holding it now (a beat, a talk): it was cut short, so it rises quick.
	if (m.squat && m.hold !== null && m.hold !== 'peek' && !m.squat.startled)
		m = { ...m, squat: { ...m.squat, startled: true } };
	const pose = posed(m, dtMs, t, settled);
	// Stood up again: its squat is over.
	const squat = m.squat && pose.crouch <= 0 && m.hold !== 'peek' ? null : m.squat;
	return { ...m, seed, was: m.pose, pose, squat };
}

/**
 * Its squat this step (#1514): down while it peeks, braked `still`; up at
 * its leisure once its peek is done, or quick, startled; at a steady pace,
 * so it reaches the street exactly. Never on its way up and down again.
 */
function crouched(m: Mien, dtMs: number, t: MienTuning, still: boolean): number {
	const c = m.pose.crouch;
	const s = m.squat;
	if (!s) return 0;
	const dt = dtMs / 1000;
	const down = m.hold === 'peek' && !s.startled && still;
	if (down) return Math.min(t.peek.crouch, c + t.peek.sink * dt);
	return Math.max(0, c - (s.startled ? t.peek.quick : t.peek.rise) * dt);
}

/** Its pose this step: eased toward what it does now, a nod laid over the top. */
function posed(m: Mien, dtMs: number, t: MienTuning, still: boolean): MienPose {
	const k = 1 - Math.exp((-t.ease * dtMs) / 1000);
	const u = m.holdOf > 0 ? 1 - m.holdMs / m.holdOf : 0;
	let pitch = 0;
	let prod = 0;
	if (m.skyMs > 0) pitch = t.sky.pitch;
	const talk = m.hold === 'talk' ? m.talk : null;
	if (talk?.gesture === 'point' && u >= t.talk.point[0] && u <= t.talk.point[1])
		pitch = t.talk.pointPitch;
	if (m.hold === 'peek') pitch = t.peek.pitch;
	if (m.hold === 'prod') {
		pitch = t.prod.pitch;
		// Two taps, out and back, inside the middle of its hold.
		const w = (u - 0.15) / 0.7;
		prod = w > 0 && w < 1 ? Math.sin(Math.PI * w * t.prod.taps) ** 2 : 0;
	}
	const p = m.pose;
	const eased = {
		pitch: p.pitch + (pitch - p.pitch) * k,
		crouch: crouched(m, dtMs, t, still),
		// A prod is its own motion: drawn as it is, not eased away.
		prod
	};
	if (talk?.gesture === 'nod' && u >= t.talk.nod[0] && u <= t.talk.nod[1]) {
		const s = ((u - t.talk.nod[0]) * m.holdOf) / 1000;
		// Down and back up, from where it was: a vigorous grunt's nod.
		const nod = -t.talk.nodPitch * Math.abs(Math.sin(Math.PI * t.talk.nodHz * s));
		return { ...eased, pitch: clamp(nod, -t.talk.nodPitch, 0) };
	}
	return eased;
}

/** Its pose `alpha` of the way through a step. */
export function mienAt(
	m: Mien | null | undefined,
	alpha: number
): MienPose & { limp: 0 | 1 | null } {
	if (!m) return { ...REST_POSE, limp: null };
	const a = m.was;
	const b = m.pose;
	return {
		pitch: a.pitch + (b.pitch - a.pitch) * alpha,
		crouch: a.crouch + (b.crouch - a.crouch) * alpha,
		prod: b.prod,
		limp: m.limp
	};
}

/**
 * Whether `foe` holds this step (its beat, a talk, a peek or a prod), on its
 * feet or flying; and, whatever its hold, while it is squatting at all
 * (#1514): it stands all the way up before it takes a step.
 */
export function holding(foe: Lead): boolean {
	const m = foe.mien;
	return (
		!!m &&
		(m.holdMs > 0 || squatting(foe)) &&
		(!foe.walker || foe.walker.grounded) &&
		!!foe.roam &&
		!foe.drop
	);
}

/** Its legs bent in a squat (#1514): it neither steps nor turns until it stands. */
export function squatting(foe: Lead): boolean {
	return (foe.mien?.pose.crouch ?? 0) > 0;
}

function yawOf(q: Quat): number {
	const f = rotateVector(q, { x: 0, y: 0, z: 1 });
	return Math.atan2(f.x, f.z);
}

function wrap(a: number): number {
	return a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
}

/** Where its hold faces this step: the other, in a talk; else its `look`. */
export function facing(foe: Lead, others: readonly (Lead | null)[]): Vec3 | null {
	const m = foe.mien;
	if (!m) return null;
	if (m.hold === 'talk' && m.talk) {
		const other = others[slotOf(others, m.talk.with)];
		if (other && !isDown(other.health)) return other.position;
	}
	return m.look;
}

/**
 * A step held (#1394): it brakes to a stand on the street (its legs walking
 * down to a stop, its stride counted) and turns its whole body toward
 * `toward`, no faster than `face` rad/s; a flyer holds its height. Its guns,
 * its eyes and its plans wait out the hold.
 */
export function holdStep(
	foe: Lead,
	toward: Vec3 | null,
	dtMs: number,
	t: Pick<MienTuning, 'face' | 'brake'>
): Lead {
	const roam = foe.roam!;
	const dt = dtMs / 1000;
	const v = roam.velocity;
	const sp = Math.hypot(v.x, v.z);
	const left = Math.max(0, sp - t.brake * dt);
	const k = sp > 1e-9 ? left / sp : 0;
	const velocity = { x: v.x * k, y: 0, z: v.z * k };
	const position = {
		x: foe.position.x + velocity.x * dt,
		y: foe.position.y,
		z: foe.position.z + velocity.z * dt
	};
	let orientation = foe.orientation;
	// Squatting (#1514), it turns only once it stands.
	if (toward && !squatting(foe)) {
		const dx = toward.x - position.x;
		const dz = toward.z - position.z;
		if (Math.hypot(dx, dz) > 1) {
			const now = yawOf(orientation);
			const err = wrap(Math.atan2(dx, dz) - now);
			const yaw = now + clamp(err, -t.face * dt, t.face * dt);
			orientation = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
		}
	}
	const walker = foe.walker
		? { ...foe.walker, stride: foe.walker.stride + left * dt, reverse: false }
		: foe.walker;
	return {
		...foe,
		before: foe.position,
		position,
		orientation,
		moving: left > 0.5,
		roam: { ...roam, velocity },
		...(walker ? { walker } : {})
	};
}

/** Where its body's look turns (#805) this step, and whether at a far noise's steadier rate. */
export function gazeTarget(
	foe: Lead,
	others: readonly (Lead | null)[],
	t: MienTuning
): { at: Vec3; far: boolean } | null {
	const m = foe.mien;
	if (!m || m.holdMs <= 0) return null;
	if (m.hold === 'talk' && m.talk?.gesture === 'point') {
		const u = 1 - m.holdMs / m.holdOf;
		if (u >= t.talk.point[0] && u <= t.talk.point[1]) return { at: m.talk.point, far: false };
	}
	const at = facing(foe, others);
	return at ? { at, far: m.skyMs > 0 } : null;
}

/** Live and loose in the city: one that can talk. */
function live(f: Lead): boolean {
	return !isDown(f.health) && !!f.roam && !f.drop;
}

/**
 * The foes talk to each other (#1394), once a step after the orders: each
 * foe that called to the others this step (`calls`, its slot to the place of
 * interest) turns to the nearest other foe within `talk.near` that is not
 * already talking, and the two hold, face each other and gesture by kind.
 * With no other foe alive, nothing: a lone intruder keeps its own counsel.
 */
export function converse(
	foes: readonly (Lead | null)[],
	calls: ReadonlyMap<number, Vec3>,
	gesture: (foe: Lead) => Talk['gesture'],
	t: MienTuning
): (Lead | null)[] {
	const out = [...foes];
	if (!calls.size || out.filter((f) => !!f && live(f)).length < 2) return out;
	const about = (f: Lead | null | undefined): f is Lead => !!f && live(f);
	const talking = (f: Lead) => (f.mien?.hold === 'talk' && f.mien.holdMs > 0) || false;
	for (const [k, point] of calls) {
		const me = out[k];
		if (!about(me) || !me.mien || talking(me)) continue;
		let best = -1;
		let near = t.talk.near;
		out.forEach((f, j) => {
			if (j === k || !about(f) || !f.mien || talking(f)) return;
			// Already in active combat (#2105): do not halt an engaged ally to chat.
			if (f.roam?.alert?.state === 'spotted') return;
			const d = Math.hypot(f.position.x - me.position.x, f.position.z - me.position.z);
			if (d < near) {
				near = d;
				best = j;
			}
		});
		if (best < 0) continue;
		const you = out[best]!;
		const start = (f: Lead, other: number): Lead => ({
			...f,
			mien: {
				...f.mien!,
				hold: 'talk',
				holdMs: t.talk.ms,
				holdOf: t.talk.ms,
				look: null,
				talk: { with: other, point, ms: 0, gesture: gesture(f) }
			}
		});
		out[k] = start(me, idOf(you, best));
		out[best] = start(you, idOf(me, k));
	}
	return out;
}

/** A talk just begun this step: its chatter plays (#1257) with it. */
export function talkBegun(foe: Lead | null | undefined): boolean {
	const m = foe?.mien;
	return !!m && m.hold === 'talk' && !!m.talk && m.talk.ms === 0;
}

/** Cut a conversation hold short when struck in combat (#2105): never leaves a foe chatting under fire. */
export function interruptTalk(foe: Lead): Lead {
	const m = foe.mien;
	if (!m || m.hold !== 'talk') return foe;
	return { ...foe, mien: { ...m, hold: null, holdMs: 0, holdOf: 0, look: null, talk: null } };
}

/**
 * Where a blow along `direction` from `origin` struck `body` (a foe's boxes,
 * core/foes/bodies), the nearest box it meets; else the point on its line
 * nearest `fallback` (a round the aim help put on it).
 */
export function struckAt(
	body: readonly Box[],
	origin: Vec3,
	direction: Vec3,
	fallback: Vec3
): Vec3 {
	const d = raycast(body, origin, direction, 4000);
	const s =
		d ??
		Math.max(
			0,
			(fallback.x - origin.x) * direction.x +
				(fallback.y - origin.y) * direction.y +
				(fallback.z - origin.z) * direction.z
		);
	return {
		x: origin.x + direction.x * s,
		y: origin.y + direction.y * s,
		z: origin.z + direction.z * s
	};
}

/**
 * The leg a blow at `at` lamed (#1394), for a walker standing `stand` metres
 * over its soles on legs whose hips are `hip` metres up: side A (+x of its
 * facing) or B; null when it struck above its hips.
 */
export function legStruck(foe: Lead, at: Vec3, stand: number, hip: number): 0 | 1 | null {
	const soles = foe.position.y - stand;
	if (at.y - soles >= hip) return null;
	const right = rotateVector(foe.orientation, { x: 1, y: 0, z: 0 });
	const side = (at.x - foe.position.x) * right.x + (at.z - foe.position.z) * right.z;
	return side >= 0 ? 0 : 1;
}
