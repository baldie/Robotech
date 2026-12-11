/**
 * The Regult's body for a learned mind (#627): hand-built, with constraints
 * that make sensible behaviour the cheap path. The mind (core/mind/net) reads
 * only this body's raw senses and drives only its motors; nothing here says
 * what to do.
 *
 * - **Eyes** in a cone on its pod, `REGULT.rays` sectors across `cone`
 *   degrees: each reports how near the nearest thing in it is, and what it
 *   is (a category, core/mind/world). Higher, it sees over more roofs, and
 *   further: its sight grows with its height over the street. It sees the
 *   pilot and the Veritech in through windows, never through walls (#731).
 * - **Two turn rates.** The pod (eyes and guns) swings fast, up to
 *   `headLimit` either side of its legs; the legs (where it walks) turn
 *   slowly. Looking before turning is cheap; turning to look is not.
 * - **Jump and fuel.** Its sole thrusters lift it while fuel lasts; fuel
 *   comes back on its feet. It can land on any roof it clears. A body with a
 *   hover (the Glaug's, `GLAUG`, #770) holds its jump over something low, a
 *   car or a low wall, at the hover's clearance instead of climbing on.
 * - **Ears.** Every sound in the world, not only the player's: car alarms
 *   too. It hears the loudest, as loudness and a direction.
 * - **A fading memory** of where it last saw its quarry and last heard a
 *   sound.
 * - **Guns** along its pod, that heat as they fire and lock when hot.
 *
 * - **Turning joints with weight** (#790). The legs and the pod take a turn
 *   motor through a lag and a deadband (`turnEase`, `turnDead`), and a
 *   joint that starts a turn one way cannot swing back for `turnHoldMs`: it
 *   holds still instead. A held turn spins up in a quarter second; a motor
 *   flipping sign each decision (the trained mind's habit at its limits)
 *   comes out a hold, not a left-right twitch ten times a second.
 * One rule here is hand-coded behaviour, not a constraint (#697): **trigger
 * discipline**. Its guns answer the fire motor only while it has a cue: it
 * saw the pilot or the Veritech, or heard the player, in the last
 * `cueSeconds`. With nothing seen or heard they hold. A mind trained without
 * it learned to fire five rounds a second at nothing, and one trained with a
 * price on every round learned never to fire at all. What it fires at, and
 * when, with a cue, is still the mind's.
 *
 * The same code steps it in the game (core/mind/learned) and in the headless
 * training sim (tools/mind/sim.ts). Engine-free and deterministic.
 */
import { raycast, type Box } from '../collision/proxy';
import { GLAUG_BOOSTERS, lowAhead, type Hover } from './boosters';
import { runNet, type Net, type NetShape } from './net';
import {
	blocked,
	castLevel,
	CATEGORIES,
	clearLine,
	groundAt,
	sightLine,
	thingsNear,
	type Category,
	type MindWorld,
	type Thing
} from './world';

const DEG = Math.PI / 180;

export const REGULT = {
	/** Its body's centre over its soles (core/foes/pods FOE_LOOKS), and its eyes over that, metres. */
	stand: 13,
	eye: 2,
	/** Its legs' reach round its centre, and its height over its soles, metres. */
	radius: 6,
	tall: 18,
	/** The legs turn this fast (rad/s); the pod this fast, up to `headLimit` either side. */
	bodyTurn: 50 * DEG,
	headTurn: 240 * DEG,
	headLimit: 100 * DEG,
	/** Top ground speed (m/s, under the 282 km/h of Canon.md) and its acceleration. */
	top: 30,
	accel: 30,
	/** The fall's pull, its fastest fall, and its thrusters' lift, m/s². */
	gravity: 24,
	fall: 50,
	thrust: 36,
	/** Fuel (0-1) a second of thrust burns, and a second on its feet gives back. */
	burn: 0.4,
	refuel: 0.15,
	/** Its eyes: sectors, the cone's width, how far at street level, and how much further a metre up. */
	rays: 7,
	cone: 120 * DEG,
	sight: 320,
	sightPerMetre: 1.5,
	/** Its mind decides this often, ms; the body moves every step between. */
	decideMs: 100,
	/** How fast its memory of a sight and of a sound fades, seconds. */
	seenTau: 8,
	heardTau: 6,
	/** Its guns: ms between rounds, heat a round, heat shed a second; locked hot till cooled to `unlock`. */
	roundMs: 90,
	heatPerRound: 0.05,
	cool: 0.25,
	unlock: 0.3,
	/** A round strikes what is within this of its line (rad), or its radius, and inside `range` m. */
	spread: 2.5 * DEG,
	range: 450,
	/** Trigger discipline (#697): its guns answer only this long after it saw its quarry or heard the player, seconds. */
	cueSeconds: 4,
	/**
	 * Its turning joints (#790): a turn motor eases in over `turnEase` seconds,
	 * one eased under `turnDead` turns nothing, and a joint swings back the
	 * other way no sooner than `turnHoldMs` after it started a turn.
	 */
	turnEase: 0.25,
	turnDead: 0.3,
	turnHoldMs: 400
} as const;

/** A pod's body as `move` steps it: the Regult's, or another pod's (#770). */
export type PodBody = { readonly [K in keyof typeof REGULT]: number } & {
	/** Its boost-hover (core/mind/boosters), if it has one. */
	readonly hover?: Hover | null;
};

/**
 * The officer's pod (Glaug) as a body (#770): lower on the same legs
 * (core/foes/pods FOE_LOOKS), its thrust surpassing the Regult's (Canon.md),
 * so a jump goes higher and further on less fuel, and its boost-hover. No
 * mind drives it yet (CutList.md, #627): this is the body one would.
 */
export const GLAUG: PodBody = {
	...REGULT,
	stand: 10.5,
	tall: 16.55,
	thrust: 44,
	burn: 0.3,
	hover: GLAUG_BOOSTERS.hover
};

/** Something that moves, seen as its category: the pilot or the Veritech. */
export interface Actor {
	readonly x: number;
	/** Its feet. */
	readonly y: number;
	readonly z: number;
	readonly height: number;
	readonly radius: number;
	readonly category: Category;
	/** Kneeling behind cars it flipped (#704, guardian/flipCar): their shelters. Absent: none. */
	readonly behind?: readonly Box[];
}

/** A sound in the world: where, how far it carries, and whose. */
export interface Sound {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly reach: number;
	readonly kind: 'player' | 'alarm';
}

interface Memory {
	readonly x: number;
	readonly z: number;
	/** Seconds since. */
	readonly age: number;
}

/** The motors, each -1..1: steer the legs, swing the pod, pace, jump (thrust), fire. */
export const MOTORS = ['steer', 'look', 'pace', 'jump', 'fire'] as const;

/**
 * A turning joint (#790): its motor as eased so far (-1..1), which way it
 * last started turning (0 for never), and ms since.
 */
export interface Joint {
	readonly eased: number;
	readonly way: -1 | 0 | 1;
	readonly ms: number;
}

export const JOINT_AT_REST: Joint = { eased: 0, way: 0, ms: 0 };

export interface RegultBody {
	/** Its body's centre; its soles are `stand` under. */
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Where its legs face (rad about +y, 0 = +z), and its pod off that. */
	readonly yaw: number;
	readonly head: number;
	/** Its legs' and its pod's turning joints (#790): what the steer and look motors move. */
	readonly hips: Joint;
	readonly neck: Joint;
	/** Where its pod faces, held like a joint (`eased` unused): it steadies its eyes. */
	readonly gaze: Joint;
	/** Ground speed along its legs, and its rise, m/s. */
	readonly speed: number;
	readonly vy: number;
	readonly grounded: boolean;
	readonly fuel: number;
	readonly heat: number;
	readonly hot: boolean;
	readonly gunMs: number;
	/** Metres walked: its footfalls. */
	readonly stride: number;
	/** Ms to its next decision, and the motors it holds till then. */
	readonly decideMs: number;
	readonly motor: readonly number[];
	readonly seen: Memory | null;
	readonly heard: (Memory & { readonly alarm: boolean }) | null;
}

export const SHAPE: NetShape = {
	inputs: REGULT.rays * CATEGORIES.length + 4 + 4 + 3 + 7 + MOTORS.length,
	hidden: 32,
	outputs: MOTORS.length
};

export function createBody(x: number, y: number, z: number, yaw: number): RegultBody {
	return {
		x,
		y,
		z,
		yaw,
		head: 0,
		hips: JOINT_AT_REST,
		neck: JOINT_AT_REST,
		gaze: JOINT_AT_REST,
		speed: 0,
		vy: 0,
		grounded: false,
		fuel: 1,
		heat: 0,
		hot: false,
		gunMs: 0,
		stride: 0,
		decideMs: 0,
		motor: MOTORS.map(() => 0),
		seen: null,
		heard: null
	};
}

const wrap = (a: number) => {
	let r = (a + Math.PI) % (2 * Math.PI);
	if (r < 0) r += 2 * Math.PI;
	return r - Math.PI;
};

export const headingOf = (b: RegultBody) => b.yaw + b.head;
export const feetOf = (b: RegultBody) => b.y - REGULT.stand;
export const eyeOf = (b: RegultBody) => b.y + REGULT.eye;
export const sightOf = (b: RegultBody) =>
	REGULT.sight + REGULT.sightPerMetre * Math.max(0, feetOf(b));

/**
 * One sector of its eyes: how near the nearest thing of each category in it
 * is (metres, Infinity for none), and the nearest of all, for drawing. A car
 * never hides a pilot behind it: only buildings stand in the way of a look.
 */
export interface Ray {
	readonly angle: number;
	readonly near: Readonly<Record<Category, number>>;
	readonly distance: number;
	readonly category: Category | null;
}

/** What one look took in: its eyes, the actor it saw nearest (if any), and the loudest sound. */
export interface Look {
	readonly rays: readonly Ray[];
	readonly saw: Actor | null;
	readonly sound: Sound | null;
	readonly loudness: number;
}

const C = CATEGORIES.length;

/** What its eyes and ears take in, from where it stands and faces. */
export function look(
	b: RegultBody,
	w: MindWorld,
	actors: readonly Actor[],
	sounds: readonly Sound[]
): Look {
	const n = REGULT.rays;
	const cone = REGULT.cone;
	const heading = headingOf(b);
	const eye = eyeOf(b);
	const range = sightOf(b);
	// best[i * C + c]: the nearest of category c in sector i; wall[i]: its level ray's building.
	const best = new Float64Array(n * C).fill(Infinity);
	const wall = new Float64Array(n);
	const angles: number[] = [];
	for (let i = 0; i < n; i++) {
		const a = heading + ((i + 0.5) / n - 0.5) * cone;
		angles.push(a);
		wall[i] = castLevel(w, b.x, eye, b.z, Math.sin(a), Math.cos(a), range);
		best[i * C] = wall[i]!;
	}
	let saw: Actor | null = null;
	let sawAt = Infinity;
	const consider = (t: Thing | Actor, actor: boolean) => {
		const dx = t.x - b.x;
		const dz = t.z - b.z;
		const centre = Math.hypot(dx, dz);
		const d = Math.max(0.1, centre - t.radius);
		if (d > range) return;
		const rel = wrap(Math.atan2(dx, dz) - heading);
		const half = Math.atan2(t.radius, Math.max(centre, 0.1));
		if (Math.abs(rel) - half > cone / 2) return;
		const lo = Math.max(0, Math.floor(((rel - half) / cone + 0.5) * n));
		const hi = Math.min(n - 1, Math.floor(((rel + half) / cone + 0.5) * n));
		const c = CATEGORIES.indexOf(t.category);
		// Nearer than what it has of that kind, and short of the wall its level look met.
		let nearer = false;
		// ...or nearer of its kind but past that wall: a pilot in at a window (#731).
		let inside = false;
		for (let i = lo; i <= hi; i++)
			if (d < best[i * C + c]!) {
				if (d < wall[i]!) nearer = true;
				else inside = true;
			}
		if (actor && w.glazing) {
			if (!nearer && !inside) return;
			const line = sightLine(w, b.x, eye, b.z, t.x, t.y + t.height * 0.7, t.z);
			if (line === 0 || (!nearer && line !== 2)) return;
		} else {
			if (!nearer) return;
			if (!clearLine(w, b.x, eye, b.z, t.x, t.y + t.height * 0.7, t.z)) return;
		}
		if (actor && blockedBy((t as Actor).behind, b.x, eye, b.z, t.x, t.y + t.height * 0.7, t.z))
			return;
		for (let i = lo; i <= hi; i++) if (d < best[i * C + c]!) best[i * C + c] = d;
		if (actor && d < sawAt) {
			sawAt = d;
			saw = t as Actor;
		}
	};
	thingsNear(w, b.x, b.z, range, (t) => consider(t, false));
	for (const a of actors) consider(a, true);
	let sound: Sound | null = null;
	let loudness = 0;
	for (const s of sounds) {
		const d = Math.hypot(s.x - b.x, s.y - eye, s.z - b.z);
		const l = 1 - d / s.reach;
		if (l > loudness) {
			loudness = l;
			sound = s;
		}
	}
	const rays: Ray[] = angles.map((angle, i) => {
		const near = {} as Record<Category, number>;
		let distance = Infinity;
		let category: Category | null = null;
		CATEGORIES.forEach((c, k) => {
			const d = best[i * C + k]!;
			near[c] = d;
			if (d < distance) {
				distance = d;
				category = c;
			}
		});
		return { angle, near, distance, category };
	});
	return { rays, saw, sound, loudness };
}

const fresh = (m: Memory | null, tau: number) => (m ? Math.exp(-m.age / tau) : 0);

/** The look and its state as the net's inputs, into `out`. */
export function senses(b: RegultBody, seen: Look, health: number, out: Float32Array): Float32Array {
	const range = sightOf(b);
	let k = 0;
	// Eyes: each sector, how near the nearest of each category is, 0 for none.
	for (const r of seen.rays)
		for (const c of CATEGORIES) out[k++] = r.near[c] < range ? 1 - r.near[c] / range : 0;
	const heading = headingOf(b);
	// Ears: the loudest, by its bearing off where the pod faces.
	if (seen.sound) {
		const a = Math.atan2(seen.sound.x - b.x, seen.sound.z - b.z) - heading;
		out[k++] = seen.loudness;
		out[k++] = Math.sin(a);
		out[k++] = Math.cos(a);
		out[k++] = seen.sound.kind === 'alarm' ? 1 : 0;
	} else for (let i = 0; i < 4; i++) out[k++] = 0;
	// Memory, by bearing off its legs.
	const toward = (m: Memory | null) => (m ? Math.atan2(m.x - b.x, m.z - b.z) - b.yaw : 0);
	const s = b.seen;
	out[k++] = fresh(s, REGULT.seenTau);
	out[k++] = s ? Math.sin(toward(s)) : 0;
	out[k++] = s ? Math.cos(toward(s)) : 0;
	out[k++] = s ? Math.min(1, Math.hypot(s.x - b.x, s.z - b.z) / 500) : 0;
	const h = b.heard;
	out[k++] = fresh(h, REGULT.heardTau);
	out[k++] = h ? Math.sin(toward(h)) : 0;
	out[k++] = h ? Math.cos(toward(h)) : 0;
	// Its own state.
	out[k++] = b.head / REGULT.headLimit;
	out[k++] = b.speed / REGULT.top;
	out[k++] = b.grounded ? 1 : 0;
	out[k++] = b.fuel;
	out[k++] = Math.min(1, Math.max(0, feetOf(b)) / 60);
	out[k++] = health;
	out[k++] = b.heat;
	for (const m of b.motor) out[k++] = m;
	return out;
}

/** Its memory after a look `dt` seconds after the last. */
export function remember(b: RegultBody, seen: Look, dt: number): RegultBody {
	const seenNow = seen.saw
		? { x: seen.saw.x, z: seen.saw.z, age: 0 }
		: b.seen
			? { ...b.seen, age: b.seen.age + dt }
			: null;
	const heardNow =
		seen.sound && seen.loudness > 0
			? { x: seen.sound.x, z: seen.sound.z, age: 0, alarm: seen.sound.kind === 'alarm' }
			: b.heard
				? { ...b.heard, age: b.heard.age + dt }
				: null;
	return { ...b, seen: seenNow, heard: heardNow };
}

/** Scratch for a decision's inputs and outputs. */
export interface Scratch {
	readonly inputs: Float32Array;
	readonly outputs: Float32Array;
}

export const createScratch = (): Scratch => ({
	inputs: new Float32Array(SHAPE.inputs),
	outputs: new Float32Array(SHAPE.outputs)
});

/** One decision: look, remember, and the net's motors held till the next. */
export function decide(
	b: RegultBody,
	net: Net,
	w: MindWorld,
	actors: readonly Actor[],
	sounds: readonly Sound[],
	health: number,
	scratch: Scratch
): { body: RegultBody; look: Look } {
	const seen = look(b, w, actors, sounds);
	const mem = remember(b, seen, REGULT.decideMs / 1000);
	senses(mem, seen, health, scratch.inputs);
	runNet(net, scratch.inputs, scratch.outputs);
	return {
		body: { ...mem, motor: Array.from(scratch.outputs), decideMs: REGULT.decideMs },
		look: seen
	};
}

/**
 * Whether it has something to shoot at (#697, hand-coded): it saw the pilot
 * or the Veritech, or heard the player (not a car alarm), in the last
 * `REGULT.cueSeconds`.
 */
export function cued(b: RegultBody): boolean {
	const fresh = (m: Memory | null) => m !== null && m.age <= REGULT.cueSeconds;
	return fresh(b.seen) || (fresh(b.heard) && !b.heard!.alarm);
}

/** What a step of its body did. */
export interface Moved {
	readonly body: RegultBody;
	/** A round left its guns. */
	readonly fired: boolean;
	/** A foot came down, or it landed from the air. */
	readonly stepped: 'step' | 'land' | null;
}

/**
 * A turn motor through its joint (#790): eased toward `cmd` over
 * `REGULT.turnEase`, nothing under `REGULT.turnDead` and full at full, and
 * held still rather than swung back within `REGULT.turnHoldMs` of starting a
 * turn. `turn` is the share of its full rate it turns this step, -1..1.
 */
export function bend(
	j: Joint,
	cmd: number,
	dtMs: number,
	R: PodBody = REGULT
): { joint: Joint; turn: number } {
	const eased = j.eased + (cmd - j.eased) * (1 - Math.exp(-dtMs / 1000 / R.turnEase));
	const over = Math.abs(eased) - R.turnDead;
	const held = hold(j, over > 0 ? (Math.sign(eased) * over) / (1 - R.turnDead) : 0, dtMs, R);
	return { joint: { ...held.joint, eased }, turn: held.turn };
}

/** A turn through a joint's hold (#790): 0 if it would swing back within `REGULT.turnHoldMs` of starting. */
function hold(j: Joint, turn: number, dtMs: number, R: PodBody): { joint: Joint; turn: number } {
	let way = j.way;
	let ms = j.ms + dtMs;
	const now = (Math.abs(turn) > 1e-9 ? Math.sign(turn) : 0) as -1 | 0 | 1;
	if (now !== 0 && now !== way) {
		if (way !== 0 && ms < R.turnHoldMs) return { joint: { ...j, ms }, turn: 0 };
		way = now;
		ms = 0;
	}
	return { joint: { ...j, way, ms }, turn };
}

/** The stride of its footfalls, metres (core/foes/pods GAIT). */
const STRIDE = 9;

/** One fixed step of its body on the motors it holds. */
export function move(b: RegultBody, w: MindWorld, dtMs: number, R: PodBody = REGULT): Moved {
	const dt = dtMs / 1000;
	const [steer = 0, lookCmd = 0, pace = 0, jump = 0, fire = 0] = b.motor;
	const hips = bend(b.hips, steer, dtMs, R);
	const neck = bend(b.neck, lookCmd, dtMs, R);
	const yaw = wrap(b.yaw + hips.turn * R.bodyTurn * dt);
	const limit = (h: number) => Math.max(-R.headLimit, Math.min(R.headLimit, h));
	let head = limit(b.head + neck.turn * R.headTurn * dt);
	// It steadies its eyes (#790): where its pod faces swings back no sooner than its joints
	// do. Inside the hold the pod counters what the legs turn, as far as its neck allows.
	const gaze = hold(b.gaze, wrap(yaw - b.yaw) + head - b.head, dtMs, R);
	if (gaze.turn === 0) head = limit(b.head - wrap(yaw - b.yaw));
	const want = ((pace + 1) / 2) * R.top;
	const speed =
		b.speed +
		Math.max(-R.accel * dt, Math.min(R.accel * dt, want - b.speed)) * (b.grounded ? 1 : 0.3);
	const feet0 = b.y - R.stand;
	let x = b.x;
	let z = b.z;
	const nx = x + Math.sin(yaw) * speed * dt;
	const nz = z + Math.cos(yaw) * speed * dt;
	let bumped = false;
	if (!blocked(w, nx, z, feet0, feet0 + R.tall, R.radius)) x = nx;
	else bumped = true;
	if (!blocked(w, x, nz, feet0, feet0 + R.tall, R.radius)) z = nz;
	else bumped = true;
	// Its thrusters, its fall, and where its soles meet a roof or the street.
	let vy = b.vy;
	let fuel = b.fuel;
	const thrusting = jump > 0 && fuel > 0;
	// A hover (#770): over something low on its way, its thrusters hold its soles clear of it.
	const over = thrusting && R.hover ? lowOnWay(w, x, z, yaw, R.hover, R.radius) : 0;
	if (thrusting && R.hover && over > 0 && feet0 >= over) {
		const want = over + R.hover.clear;
		vy = Math.max(-R.hover.climb, Math.min(R.hover.climb, (want - feet0) / 0.25));
		fuel = Math.max(0, fuel - R.burn * dt);
	} else if (thrusting) {
		vy = Math.min(R.fall, vy + (R.thrust - R.gravity) * dt);
		fuel = Math.max(0, fuel - R.burn * dt);
	} else vy = Math.max(-R.fall, vy - R.gravity * dt);
	let feet = feet0 + vy * dt;
	// Nothing over it: its head stops under a deck or a part it rises into.
	if (vy > 0 && blocked(w, x, z, feet, feet + R.tall, R.radius * 0.5)) {
		feet = feet0;
		vy = 0;
	}
	const ground = groundAt(w, x, z, Math.max(feet0, feet));
	let grounded = false;
	let stepped: Moved['stepped'] = null;
	if (feet <= ground && vy <= 0) {
		feet = ground;
		vy = 0;
		grounded = true;
		if (!b.grounded) stepped = 'land';
	}
	if (grounded) fuel = Math.min(1, fuel + R.refuel * dt);
	const walked = grounded ? Math.hypot(x - b.x, z - b.z) : 0;
	const stride = b.stride + walked;
	if (!stepped && Math.floor(stride / STRIDE) > Math.floor(b.stride / STRIDE)) stepped = 'step';
	// Its guns.
	let heat = Math.max(0, b.heat - R.cool * dt);
	let hot = b.hot && heat > R.unlock;
	let gunMs = b.gunMs - dtMs;
	let fired = false;
	if (fire > 0 && !hot && gunMs <= 0 && cued(b)) {
		fired = true;
		heat += R.heatPerRound;
		if (heat >= 1) hot = true;
		gunMs = R.roundMs;
	}
	if (gunMs < 0) gunMs = 0;
	return {
		body: {
			...b,
			x,
			y: feet + R.stand,
			z,
			yaw,
			head,
			hips: hips.joint,
			neck: neck.joint,
			gaze: gaze.joint,
			speed: bumped ? speed * 0.5 : speed,
			vy,
			grounded,
			fuel,
			heat,
			hot,
			gunMs,
			stride,
			decideMs: b.decideMs - dtMs
		},
		fired,
		stepped
	};
}

/**
 * The top of what is low under it or on its way (#770): parked cars, and
 * solids no taller than its hover's `low`, out to its hover's `look` along
 * where its legs face. 0 for nothing.
 */
export function lowOnWay(
	w: MindWorld,
	x: number,
	z: number,
	yaw: number,
	h: Hover,
	radius: number
): number {
	const reach = radius * 0.6;
	return lowAhead(
		(px, pz, r) => {
			let top = 0;
			thingsNear(w, px, pz, r, (t) => {
				if (t.category !== 'car' || Math.hypot(t.x - px, t.z - pz) >= r + t.radius) return;
				top = Math.max(top, t.y + t.height);
			});
			const g = groundAt(w, px, pz, h.low);
			return g > 0 ? Math.max(top, g) : top;
		},
		x,
		z,
		Math.sin(yaw),
		Math.cos(yaw),
		h.look,
		reach
	);
}

/** Where its guns are: at its pod's front. */
export function muzzleOf(b: RegultBody): { x: number; y: number; z: number } {
	const h = headingOf(b);
	return { x: b.x + Math.sin(h) * 5, y: b.y - 1, z: b.z + Math.cos(h) * 5 };
}

/** Whether a round fired now would strike `a`: on its line, in range, nothing in the way. */
export function onTarget(b: RegultBody, w: MindWorld, a: Actor): boolean {
	const m = muzzleOf(b);
	const dx = a.x - m.x;
	const dz = a.z - m.z;
	const d = Math.hypot(dx, dz);
	if (d > REGULT.range) return false;
	const off = Math.abs(wrap(Math.atan2(dx, dz) - headingOf(b)));
	if (off > Math.max(REGULT.spread, Math.atan2(a.radius, Math.max(d, 0.1)))) return false;
	return (
		clearLine(w, m.x, m.y, m.z, a.x, a.y + a.height * 0.5, a.z) &&
		!blockedBy(a.behind, m.x, m.y, m.z, a.x, a.y + a.height * 0.5, a.z)
	);
}

/** Whether the line from a to b crosses one of the shelters (#704). */
function blockedBy(
	behind: readonly Box[] | undefined,
	ax: number,
	ay: number,
	az: number,
	bx: number,
	by: number,
	bz: number
): boolean {
	if (!behind?.length) return false;
	const dx = bx - ax,
		dy = by - ay,
		dz = bz - az;
	const d = Math.hypot(dx, dy, dz);
	if (d < 1e-6) return false;
	return raycast(behind, { x: ax, y: ay, z: az }, { x: dx / d, y: dy / d, z: dz / d }, d) !== null;
}

/** The cars a body on the street stands on now: what it crushes. */
export function underfoot(b: RegultBody, w: MindWorld, visit: (t: Thing) => void): void {
	if (!b.grounded || feetOf(b) > 3) return;
	thingsNear(w, b.x, b.z, REGULT.radius, (t) => {
		if (t.category === 'car' && Math.hypot(t.x - b.x, t.z - b.z) < REGULT.radius * 0.6 + t.radius)
			visit(t);
	});
}
