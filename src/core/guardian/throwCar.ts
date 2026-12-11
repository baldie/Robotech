/**
 * Battloid picks up a car and throws it (#702, slice 3 of #689: "Battloid is
 * the mode with hands"). Facing a parked car squarely, the one context button
 * (G, the pad's B, the on-screen slot) reads **Pick up**: the Battloid braces
 * down onto its knee, its free left hand grips the car, and it stands up with
 * the car held high over its shoulder. The button then reads **Throw**; it, or
 * the trigger, draws the arm back and hurls the car where the gun aims. A car
 * that strikes a pod hits it like a heavy round; wherever it comes down, it
 * lands crushed, a wreck, and stays there for the run.
 *
 * Weight over speed: every phase takes a beat. Moving (walking, strafing,
 * boosting: turning aims, as in cover) cancels it cleanly at any point. Before
 * the hand has closed, nothing has happened; after, the car is let go where it
 * is and falls, a wreck if it falls far. Firing before the car is up cancels
 * the same way; once it is up, the trigger throws. Nothing traps the player.
 *
 * Which car the button offers, beside #704's flip: a car within `facing`
 * degrees of the nose (squarely faced) is picked up; one further round
 * (beside it, out to the flip's own 80 degrees) is flipped for cover. So
 * turning picks, as David asked: face it to lift it, stand beside it to
 * flip it.
 *
 * Off by default, behind Options > Experimental (`?throwcar=on`, #255). Every
 * number is a guess (pacing, silhouettes), logged in Taste.md. Engine-free.
 */
import type { Placement } from '../city/dressing';
import { itemSize } from '../city/kits';
import { raycast, type Box } from '../collision/proxy';
import type { InputIntent } from '../input/intent';
import { smoothstep, type Vec3 } from '../math';
import { moving } from './cover';

/** A point in the machine's own frame: metres to its left, over its soles, ahead of its pivot. */
export interface FramePoint {
	readonly left: number;
	readonly up: number;
	readonly ahead: number;
}

export interface ThrowTuning {
	/** How near (m, the pivot to the car's footprint, level) a car must be to be picked up. */
	readonly reach: number;
	/** Within this many degrees of the nose: squarely faced. Further round, Use flips it (#704). */
	readonly facing: number;
	/** The car's street within this much (m) of the soles: not a car on a deck overhead. */
	readonly level: number;
	/** Brace: down onto its knee, the hand out to the car (ms). */
	readonly braceMs: number;
	/** Grip: the hand closes on it (ms). */
	readonly gripMs: number;
	/** Lift: it stands up with the car, the car coming up over its shoulder (ms). */
	readonly liftMs: number;
	/** Wind-up: the arm draws back and comes over, and the car leaves the hand at its end (ms). */
	readonly windMs: number;
	/** Follow-through: the arm comes back down; the gun waits (ms). */
	readonly followMs: number;
	/** Where the hand holds the car up, waiting; where it draws back to; where it lets go. */
	readonly held: FramePoint;
	readonly back: FramePoint;
	readonly release: FramePoint;
	/** M/s level the car flies at: a heavy lob, not a round. */
	readonly speed: number;
	/** The farthest (m, level) it is thrown. */
	readonly range: number;
	/** A foe within this many degrees (level) of the gun's line is what it is thrown at. */
	readonly assistDeg: number;
	/** A car whose centre passes this near (m) a foe's middle strikes it. */
	readonly hitRadius: number;
	/** What a car that strikes does to a foe (core/combat/damage: a grunt takes 6). */
	readonly damage: number;
	/** Comes down faster than this (m/s) and it lands crushed: about a 3.5 m drop. */
	readonly crushSpeed: number;
	/** Its tumble in the air, rad/s about its own length. */
	readonly spin: number;
	/** Gravity, m/s^2. */
	readonly gravity: number;
	/** The longest a car may fly (ms) before it is put on the street. */
	readonly maxFlightMs: number;
}

/*
 * Taste calls (pacing for the times and the throw, silhouettes for where the
 * car is held): guesses, not yet seen by David.
 */
export const defaultThrowTuning: ThrowTuning = {
	reach: 8.5,
	facing: 30,
	level: 2,
	braceMs: 650,
	gripMs: 250,
	liftMs: 1100,
	windMs: 500,
	followMs: 450,
	held: { left: 2.4, up: 14.2, ahead: 1.6 },
	back: { left: 2.6, up: 14.4, ahead: -1.4 },
	release: { left: 1.6, up: 13.4, ahead: 3.6 },
	speed: 40,
	range: 160,
	assistDeg: 10,
	hitRadius: 6.5,
	damage: 4.5,
	crushSpeed: 8.3,
	spin: 4,
	gravity: 9.81,
	maxFlightMs: 8000
};

/** `?throwcar=on` (#702): the Options > Experimental switch. Off unless it says on. */
export function pickThrowCar(search: string): boolean {
	const raw = new URLSearchParams(search).get('throwcar')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * A lift under way (#702), on the machine's mode: which car (its index in the
 * run's cars), ms since the press, and the throw once it is called for.
 */
export interface LiftState {
	readonly car: number;
	readonly ms: number;
	/** It wants to be down on its knee: bracing for the car, or gripping it. */
	readonly kneel: boolean;
	/** Ms since the throw was called (the wind-up). Absent: held, or not up yet. */
	readonly wind?: number;
	/** Ms since the car left the hand (the follow-through). Absent: still holding it. */
	readonly follow?: number;
}

export type LiftPhase = 'brace' | 'grip' | 'lift' | 'held' | 'wind' | 'follow';

/** Which phase a lift is in. */
export function liftPhase(lift: LiftState, t: ThrowTuning): LiftPhase {
	if (lift.follow !== undefined) return 'follow';
	if (lift.wind !== undefined) return 'wind';
	if (lift.ms < t.braceMs) return 'brace';
	if (lift.ms < t.braceMs + t.gripMs) return 'grip';
	if (lift.ms < t.braceMs + t.gripMs + t.liftMs) return 'lift';
	return 'held';
}

/** The hand has closed on the car: from here a cancel lets it go. */
export const gripped = (lift: LiftState, t: ThrowTuning): boolean =>
	lift.follow === undefined && lift.ms >= t.braceMs + t.gripMs;

/** Up and waiting for the throw: the button reads Throw. */
export const liftHeld = (lift: LiftState | null | undefined, t: ThrowTuning): boolean =>
	!!lift && liftPhase(lift, t) === 'held';

/** The car let go this step: thrown at the end of the wind-up, or dropped by a cancel. */
export interface LetGo {
	/** The lift as it was when the car left the hand: where the car was. */
	readonly lift: LiftState;
	readonly thrown: boolean;
}

/**
 * The lift after a step's input (#702). `press` is the car the button picks
 * up (null for none); `call` is the throw called for (the button or the
 * trigger, read once the car is held); `firing` is the trigger; `able` is a
 * Battloid on its feet, out of cover and not reaching in. Moving, or no longer
 * able, cancels it; so does firing before the car is up. A car let go is
 * reported in `letGo`.
 */
export function stepLift(
	lift: LiftState | null,
	input: {
		readonly press: number | null;
		readonly call: boolean;
		readonly firing: boolean;
		readonly intent: InputIntent;
		readonly able: boolean;
	},
	dtMs: number,
	t: ThrowTuning
): { lift: LiftState | null; letGo: LetGo | null } {
	if (!lift) {
		if (input.press === null || !input.able) return { lift: null, letGo: null };
		return { lift: { car: input.press, ms: 0, kneel: true }, letGo: null };
	}
	// The car is gone: the arm comes back down, whatever the player does.
	if (lift.follow !== undefined) {
		const follow = lift.follow + dtMs;
		return { lift: follow >= t.followMs ? null : { ...lift, follow }, letGo: null };
	}
	const phase = liftPhase(lift, t);
	const early = phase === 'brace' || phase === 'grip' || phase === 'lift';
	if (moving(input.intent) || !input.able || (early && input.firing)) {
		return { lift: null, letGo: gripped(lift, t) ? { lift, thrown: false } : null };
	}
	if (lift.wind !== undefined) {
		const wind = lift.wind + dtMs;
		if (wind >= t.windMs) {
			const at = { ...lift, wind: t.windMs };
			return {
				lift: { car: lift.car, ms: lift.ms, kneel: false, follow: 0 },
				letGo: { lift: at, thrown: true }
			};
		}
		return { lift: { ...lift, wind }, letGo: null };
	}
	if (phase === 'held' && input.call) return { lift: { ...lift, wind: 0 }, letGo: null };
	const ms = lift.ms + dtMs;
	return { lift: { ...lift, ms, kneel: ms < t.braceMs + t.gripMs }, letGo: null };
}

/** The level unit vector of `forward`, or null pointing straight up or down. */
function level(forward: Vec3): { x: number; z: number } | null {
	const flat = Math.hypot(forward.x, forward.z);
	return flat < 1e-6 ? null : { x: forward.x / flat, z: forward.z / flat };
}

/** A point given in the machine's frame, in the world. Its right is (f.z, -f.x). */
export function framePoint(at: Vec3, soles: number, forward: Vec3, p: FramePoint): Vec3 {
	const f = level(forward) ?? { x: 0, z: 1 };
	return {
		x: at.x - f.z * p.left + f.x * p.ahead,
		y: soles + p.up,
		z: at.z + f.x * p.left + f.z * p.ahead
	};
}

/** Babylon's yaw of a level heading: +z is 0, +x is a quarter turn. */
export const yawOf = (forward: Vec3): number => Math.atan2(forward.x, forward.z);

/** The car's own axes on the street (Babylon's yaw: local x -> (cos, -sin), z -> (sin, cos)). */
function axes(yaw: number) {
	const c = Math.cos(yaw),
		s = Math.sin(yaw);
	return { x: { x: c, z: -s }, z: { x: s, z: c } };
}

/** Level distance from `at` to the nearest point of car `p`'s footprint, and that point. */
function toFootprint(p: Placement, at: Vec3): { d: number; nx: number; nz: number } {
	const [w, , d] = itemSize(p.item);
	const hx = (w / 2) * p.scale,
		hz = (d / 2) * p.scale;
	const a = axes(p.yaw);
	const dx = at.x - p.x,
		dz = at.z - p.z;
	const lx = Math.max(-hx, Math.min(hx, dx * a.x.x + dz * a.x.z));
	const lz = Math.max(-hz, Math.min(hz, dx * a.z.x + dz * a.z.z));
	const nx = p.x + lx * a.x.x + lz * a.z.x;
	const nz = p.z + lx * a.x.z + lz * a.z.z;
	return { d: Math.hypot(nx - at.x, nz - at.z), nx, nz };
}

/**
 * How squarely a machine at `at`, soles at `soles`, facing `forward` faces
 * car `p`, as a cosine off its nose, within `reach` m and `facing` degrees;
 * or null. The middle of the car counts, so a car is faced by turning to it.
 */
export function facingCar(
	p: Placement,
	at: Vec3,
	soles: number,
	forward: Vec3,
	reach: number,
	facing: number,
	levelM: number
): number | null {
	const f = level(forward);
	if (!f || Math.abs(p.y - soles) > levelM) return null;
	const near = toFootprint(p, at);
	if (near.d > reach) return null;
	const dx = p.x - at.x,
		dz = p.z - at.z;
	const d = Math.hypot(dx, dz);
	if (d < 1e-6) return null;
	const cos = (dx * f.x + dz * f.z) / d;
	return cos >= Math.cos((facing * Math.PI) / 180) ? cos : null;
}

/**
 * The car Use would pick up now (#702): of `cars` not in `taken` (flipped,
 * thrown, or wrecked already), on the machine's street, within `reach` and
 * squarely faced; the one faced most squarely wins. Its index, or null.
 */
export function carToLift(
	cars: readonly Placement[],
	taken: (car: number) => boolean,
	at: Vec3,
	soles: number,
	forward: Vec3,
	t: ThrowTuning
): number | null {
	let best: number | null = null;
	let bestCos = -Infinity;
	cars.forEach((p, i) => {
		if (Math.hypot(p.x - at.x, p.z - at.z) > t.reach + 4) return;
		if (taken(i)) return;
		const cos = facingCar(p, at, soles, forward, t.reach, t.facing, t.level);
		if (cos !== null && cos > bestCos) {
			best = i;
			bestCos = cos;
		}
	});
	return best;
}

/** A car's height and length, scale included. */
function carSize(p: Placement): { w: number; h: number; d: number } {
	const [w, h, d] = itemSize(p.item);
	return { w: w * p.scale, h: h * p.scale, d: d * p.scale };
}

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const lerpV = (a: Vec3, b: Vec3, u: number): Vec3 => ({
	x: lerp(a.x, b.x, u),
	y: lerp(a.y, b.y, u),
	z: lerp(a.z, b.z, u)
});
/** The shorter way round from `a` to `b`, `u` of it. */
function lerpAngle(a: number, b: number, u: number): number {
	let d = (b - a) % (Math.PI * 2);
	if (d > Math.PI) d -= Math.PI * 2;
	if (d < -Math.PI) d += Math.PI * 2;
	return a + d * u;
}

/** How a car is posed: its middle, its yaw, its roll about its own length and pitch about its width, and how much of its height it keeps. */
export interface CarPose {
	readonly centre: Vec3;
	readonly yaw: number;
	readonly roll: number;
	readonly pitch: number;
	readonly flat: number;
}

/** Where the hand holds it: under the car's middle, so the car rides on the palm. */
function heldCentre(hand: Vec3, p: Placement): Vec3 {
	return { x: hand.x, y: hand.y + carSize(p).h / 2, z: hand.z };
}

/**
 * The car in the hand (#702) at this point of the lift, for a machine at
 * `at`, soles at `soles`, facing `forward`: on the street until gripped;
 * coming up over the shoulder through the lift, turned crosswise; held up;
 * drawn back and brought over through the wind-up.
 */
export function liftedCar(
	lift: LiftState,
	p: Placement,
	at: Vec3,
	soles: number,
	forward: Vec3,
	t: ThrowTuning
): CarPose {
	const { h } = carSize(p);
	const rest: CarPose = {
		centre: { x: p.x, y: p.y + h / 2, z: p.z },
		yaw: p.yaw,
		roll: 0,
		pitch: 0,
		flat: 1
	};
	const across = yawOf(forward) + Math.PI / 2;
	const held = heldCentre(framePoint(at, soles, forward, t.held), p);
	const phase = liftPhase(lift, t);
	if (phase === 'brace' || phase === 'grip') {
		// The near edge comes up off the street as the hand closes.
		const u = phase === 'grip' ? smoothstep(0, t.gripMs, lift.ms - t.braceMs) : 0;
		return { ...rest, centre: { ...rest.centre, y: rest.centre.y + 0.3 * u }, pitch: -0.15 * u };
	}
	if (phase === 'lift') {
		const u = smoothstep(0, t.liftMs, lift.ms - t.braceMs - t.gripMs);
		return {
			centre: lerpV(rest.centre, held, u),
			yaw: lerpAngle(p.yaw, across, u),
			roll: 0,
			pitch: -0.15 * (1 - u),
			flat: 1
		};
	}
	const up: CarPose = { centre: held, yaw: across, roll: 0, pitch: 0, flat: 1 };
	if (phase === 'held') return up;
	// The wind-up (and the follow, as it was let go): back over the shoulder, then over and out.
	const w = Math.min(lift.wind ?? t.windMs, t.windMs) / t.windMs;
	const back = heldCentre(framePoint(at, soles, forward, t.back), p);
	const out = heldCentre(framePoint(at, soles, forward, t.release), p);
	if (w < 0.55) return { ...up, centre: lerpV(held, back, smoothstep(0, 0.55, w)), roll: 0.25 * w };
	const k = (w - 0.55) / 0.45;
	return { ...up, centre: lerpV(back, out, k * k), roll: 0.14 * (1 - k) };
}

/**
 * Where the left fist goes for the lift (#702), and how far out the arm is
 * (0 at its side .. 1 there): to the car's near top through the brace, then
 * under it as it comes up and is held, drawn back and brought over; eased back
 * to its side through the follow-through.
 */
export function liftHand(
	lift: LiftState,
	p: Placement,
	at: Vec3,
	soles: number,
	forward: Vec3,
	t: ThrowTuning
): { target: Vec3; amount: number } {
	const phase = liftPhase(lift, t);
	const pose = liftedCar(lift, p, at, soles, forward, t);
	const { h } = carSize(p);
	const under = { x: pose.centre.x, y: pose.centre.y - h / 2, z: pose.centre.z };
	if (phase === 'brace' || phase === 'grip') {
		// Onto the car's top, at its side nearest the machine.
		const near = toFootprint(p, at);
		const target = { x: near.nx, y: p.y + h, z: near.nz };
		return { target, amount: phase === 'brace' ? smoothstep(0, t.braceMs, lift.ms) : 1 };
	}
	if (phase === 'follow') {
		const out = framePoint(at, soles, forward, t.release);
		return { target: out, amount: 1 - smoothstep(0, t.followMs, lift.follow ?? 0) };
	}
	return { target: under, amount: 1 };
}

/** A car let go (#702): in the air, or come down where it lies for the run. */
export interface ThrownCar {
	readonly car: number;
	/** Where its middle was, and its velocity (m/s), at `at` (ms of the run's clock). */
	readonly from: Vec3;
	readonly v: Vec3;
	readonly at: number;
	/** Its yaw as it left the hand, and its tumble (rad/s about its own length). */
	readonly yaw: number;
	readonly spin: number;
	/** It has struck a foe already: one hit a throw. */
	readonly struck?: boolean;
	/** Come down: where it lies, as it lies. Absent: in the air. */
	readonly landed?: CarPose;
}

/** The car in the air `now` (ms of the run's clock). */
export function flightAt(c: ThrownCar, now: number, t: ThrowTuning): CarPose {
	if (c.landed) return c.landed;
	const s = Math.max(0, now - c.at) / 1000;
	return {
		centre: {
			x: c.from.x + c.v.x * s,
			y: c.from.y + c.v.y * s - (t.gravity * s * s) / 2,
			z: c.from.z + c.v.z * s
		},
		yaw: c.yaw,
		roll: c.spin * s,
		pitch: 0,
		flat: 1
	};
}

/**
 * The velocity that carries a car from `from` to `to` (#702), `speed` m/s
 * level, over the arc gravity gives it: a lob, slower the nearer.
 */
export function throwVelocity(from: Vec3, to: Vec3, t: ThrowTuning): Vec3 {
	const dx = to.x - from.x,
		dz = to.z - from.z;
	const d = Math.hypot(dx, dz);
	const s = Math.max(d / t.speed, 0.3);
	return { x: dx / s, y: (to.y - from.y) / s + (t.gravity * s) / 2, z: dz / s };
}

/** A small number from a car's index, steady for the run: its landing's roll and pitch. */
function jitter(car: number, k: number): number {
	const x = Math.sin(car * 12.9898 + k * 78.233) * 43758.5453;
	return (x - Math.floor(x)) * 2 - 1;
}

/** Where the world stops a car: the ground under a point, and the walls. */
export interface ThrowWorld {
	readonly foes: readonly (Vec3 | null)[];
	/** The top of what is under (x, z) at or below `y`, or -Infinity for nothing. */
	floor(at: Vec3): number;
	readonly walls: readonly Box[];
}

/** What a car did in the air this step. */
export interface FlightStep {
	readonly car: ThrownCar;
	/** The foe it struck (an index into `foes`), and where. */
	readonly struck: { readonly foe: number; readonly at: Vec3 } | null;
	/** It came down this step: where it lies. */
	readonly landed: CarPose | null;
}

/** Distance from `p` to the segment a..b. */
function segmentDistance(a: Vec3, b: Vec3, p: Vec3): { d: number; at: Vec3 } {
	const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
	const len2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
	const u =
		len2 > 0
			? Math.max(
					0,
					Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / len2)
				)
			: 0;
	const at = { x: a.x + ab.x * u, y: a.y + ab.y * u, z: a.z + ab.z * u };
	return { d: Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z), at };
}

/** It comes down at `at` with downward speed `fall`: crushed if it fell hard. */
function lie(c: ThrownCar, p: Placement, at: Vec3, fall: number, t: ThrowTuning, now: number) {
	const crushed = fall >= t.crushSpeed;
	const { h } = carSize(p);
	const flat = crushed ? 0.5 : 1;
	const roll = crushed ? 0.1 * jitter(c.car, 1) : 0;
	return {
		centre: { x: at.x, y: at.y + (h * flat) / 2, z: at.z },
		yaw: c.yaw + (c.landed ? 0 : (c.spin * (now - c.at)) / 1000 / 4),
		roll,
		pitch: crushed ? 0.08 * jitter(c.car, 2) : 0,
		flat
	};
}

/**
 * One step of a car in the air (#702), from `now - dtMs` to `now`: it strikes
 * the first foe it passes within `hitRadius` of, once, and glances off it,
 * falling; it glances off a wall the same way; it comes down on the street or
 * a roof under it, crushed if it fell hard. A car down already is left be.
 */
export function stepThrown(
	c: ThrownCar,
	p: Placement,
	now: number,
	dtMs: number,
	world: ThrowWorld,
	t: ThrowTuning
): FlightStep {
	if (c.landed) return { car: c, struck: null, landed: null };
	const a = flightAt(c, now - dtMs, t).centre;
	const b = flightAt(c, now, t).centre;
	const s = (now - c.at) / 1000;
	const v = { x: c.v.x, y: c.v.y - t.gravity * s, z: c.v.z };
	/** It glances off what it struck at `at`: back a little, and falls from there. */
	const glance = (at: Vec3, struck: boolean): ThrownCar => ({
		...c,
		from: at,
		v: { x: -v.x * 0.12, y: Math.max(v.y, 0) * 0.2, z: -v.z * 0.12 },
		at: now,
		...(struck || c.struck ? { struck: true } : {})
	});
	if (!c.struck) {
		let best: { foe: number; at: Vec3; d: number } | null = null;
		world.foes.forEach((foe, i) => {
			if (!foe) return;
			const near = segmentDistance(a, b, foe);
			if (near.d <= t.hitRadius && (!best || near.d < best.d))
				best = { foe: i, at: near.at, d: near.d };
		});
		if (best) {
			const { foe, at } = best;
			return { car: glance(at, true), struck: { foe, at }, landed: null };
		}
	}
	const { h } = carSize(p);
	const floor = world.floor({ x: b.x, y: Math.max(a.y, b.y), z: b.z });
	if (b.y - h / 2 <= floor || now - c.at >= t.maxFlightMs) {
		const ground = Number.isFinite(floor) ? floor : b.y - h / 2;
		const landed = lie(c, p, { x: b.x, y: ground, z: b.z }, Math.max(0, -v.y), t, now);
		return { car: { ...c, landed }, struck: null, landed };
	}
	// A wall on the way: it glances off and falls.
	const dx = b.x - a.x,
		dy = b.y - a.y,
		dz = b.z - a.z;
	const len = Math.hypot(dx, dy, dz);
	if (len > 1e-6) {
		const dir = { x: dx / len, y: dy / len, z: dz / len };
		const hit = raycast(world.walls, a, dir, len);
		if (hit !== null) {
			const back = Math.min(hit, 1.5);
			const at = {
				x: a.x + dir.x * (hit - back),
				y: a.y + dir.y * hit,
				z: a.z + dir.z * (hit - back)
			};
			return { car: glance(at, false), struck: null, landed: null };
		}
	}
	return { car: c, struck: null, landed: null };
}

/**
 * A car's instance matrix (#702) posed as `pose`, written into `out` at
 * instance `at`: Babylon's row-major layout (a row is where a local axis
 * goes), as core/city/breakables writeBroken writes a dented one. Rolled
 * about its own length, pitched about its width, then turned to its yaw,
 * about its middle; squashed to `flat` of its height, spread a little.
 */
export function writeCarPose(out: Float32Array, at: number, p: Placement, pose: CarPose): void {
	const s = p.scale;
	const [, h] = itemSize(p.item);
	const spread = pose.flat < 1 ? 1 + (1 - pose.flat) * 0.12 : 1;
	const cr = Math.cos(pose.roll),
		sr = Math.sin(pose.roll);
	const cp = Math.cos(pose.pitch),
		sp = Math.sin(pose.pitch);
	const cy = Math.cos(pose.yaw),
		sy = Math.sin(pose.yaw);
	/** A local vector pitched (about x), rolled (about z), then yawed. */
	const turn = (v: readonly [number, number, number]): [number, number, number] => {
		// Pitch about x: y -> (0, cos, sin), z -> (0, -sin, cos).
		const p1 = [v[0], v[1] * cp - v[2] * sp, v[1] * sp + v[2] * cp] as const;
		// Roll about z: x -> (cos, sin, 0), y -> (-sin, cos, 0).
		const p2 = [p1[0] * cr - p1[1] * sr, p1[0] * sr + p1[1] * cr, p1[2]] as const;
		// Yaw: x -> (cos, 0, -sin), z -> (sin, 0, cos).
		return [p2[0] * cy + p2[2] * sy, p2[1], -p2[0] * sy + p2[2] * cy];
	};
	const ex = turn([s * spread, 0, 0]);
	const ey = turn([0, s * pose.flat, 0]);
	const ez = turn([0, 0, s * spread]);
	// The model's origin is the middle of its underside: half its (kept) height under the middle.
	const down = turn([0, (-h * s * pose.flat) / 2, 0]);
	const c = pose.centre;
	out.set([...ex, 0, ...ey, 0, ...ez, 0, c.x + down[0], c.y + down[1], c.z + down[2], 1], at * 16);
}
