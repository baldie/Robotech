/**
 * A raid's foes fly in smoothly (#1471). David, 2026-12-14: "for the cut
 * scene for next waves, the enemy trajectory is too rigid. They turn on a
 * dime and fly at the same speed throughout. It needs to be smoother and more
 * natural." Before, `stepDrop` flew three straight legs at one pace, the nose
 * snapping round at each corner.
 *
 * Now, through the same points (where it waits, `via` inside the hole, `to`
 * over its landing spot):
 *
 *   path    straight and level through the hole to `via`, then one smooth
 *           curve (a Hermite spline, its tangent along the hole's heading at
 *           `via`, straight down at `to`) that tips over into the drop, so
 *           the fall onto the street carries on its line. Never above `via`.
 *   speed   picks up out of the hole, cruises at the raid's pace, slows into
 *           the drop; then falls, quickening, and brakes to its touchdown.
 *           It changes by at most `accel` a second, a second.
 *   facing  its nose follows its way, eased, never turning faster than
 *           `turnRate`, banking a little into the turn; coming down, it
 *           comes upright the same way, so nothing snaps.
 *   spread  each foe's own bow sideways, reach and pace, and the escorts'
 *           delays, drawn from the raid's seed (`flightSeed`): a wave does
 *           not fly in lockstep.
 *   moment  the boss slows as she clears the hole and drifts in for
 *           `moment.ms` (the cut camera pushes in on her then: raidView,
 *           `?bosszoom=off`), then flies on.
 *
 * State lives on the foe's `drop.flight`, stepped only on the fixed tick.
 * Every number is a guess (taste:pacing, Taste.md). `?raidflight=rigid` is
 * the kill switch (sim): the three straight legs as before.
 */
import { seeded } from '../breach/random';
import { STEP_MS } from '../loop';
import type { DropFlight, Drop, Lead } from '../guide/lead';
import {
	clamp,
	decay,
	multiply,
	normalizeQuat,
	rotateVector,
	slerp,
	smoothstep,
	type Quat,
	type Vec3
} from '../math';

export const FLIGHT = {
	/** Its cruise, a share of the raid's pace: quicker than the straight legs, which never slowed. */
	cruise: 1.2,
	/** Out of the hole: it picks up to its cruise over this many metres... */
	out: 120,
	/** ...cruises, and slows over the last this many metres of its curve... */
	into: 170,
	/** ...to this as it tips over into the drop, m/s. */
	drop: 85,
	/** Without a landing (`?landing=off`) it eases to this over its spot before it roams, m/s: the straight legs' 8. */
	hover: 8,
	/** Its speed changes by at most this, m/s per second. */
	accel: 170,
	/** Falling onto the street it quickens by at most this, m/s per second... */
	fall: 110,
	/** ...and brakes at this to its touchdown speed (LANDING.touch), m/s per second. */
	brake: 150,
	/** Its curve leaves `via` along the hole's heading this share of the way's length. */
	reach: 0.85,
	/** Its nose eases onto its way with this time constant, s... */
	faceS: 0.22,
	/** ...never turning faster than this, rad/s (about 92 degrees a second)... */
	turnRate: 1.6,
	/** ...nor slower than this while it has a turn left, so it settles. */
	turnFloor: 0.2,
	/** It banks this far, rad, per rad/s of turn, at most `bankMax` (about 23 degrees). */
	bank: 0.9,
	bankMax: 0.4,
	/** Its nose points at most this far down its way, rad (about 57 degrees). */
	dive: 1,
	/** Each foe's own: a bow sideways, metres either way; reach, a share either way. */
	bow: 24,
	reachSpread: 0.15,
	/** ...pace, a share either way; and an escort's delay, ms either way. */
	paceSpread: 0.06,
	delaySpread: 180,
	/** Its way stays this far inside the hull, metres (checked, flight.checks). */
	hullClear: 12,
	/** The boss's moment: through the hole she slows to `speed`, m/s, over `slow` metres, and drifts for `ms`. */
	moment: { ms: 1500, speed: 22, slow: 150 }
} as const;

export type FlightTuning = typeof FLIGHT;

/** A raid's own seed for its foes' flights (#1471): the run's raid seed and the wave. */
export function flightSeed(seed: number, wave: number): { readonly seed: number } {
	return { seed: (seed ^ Math.imul(wave + 1, 0x85ebca6b) ^ 0x5bd1e995) >>> 0 };
}

/** Foe `k`'s own flight state, drawn from the raid's flight seed, and its delay as spread. */
export function foeFlight(
	seed: number,
	k: number,
	boss: boolean,
	delayMs: number,
	pace: number,
	t: FlightTuning = FLIGHT
): { flight: DropFlight; delayMs: number; pace: number } {
	const rnd = seeded((seed ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0);
	const either = () => rnd() * 2 - 1;
	const bow = either() * t.bow;
	const reach = t.reach * (1 + either() * t.reachSpread);
	const paceK = 1 + either() * t.paceSpread;
	const late = either() * t.delaySpread;
	return {
		flight: {
			from: null,
			u: 0,
			s: 0,
			length: 0,
			bow,
			reach,
			...(boss ? { moment: null } : {})
		},
		// The lead keeps its time: the cut camera turns onto it as the smoke clears.
		delayMs: k === 0 ? delayMs : Math.max(0, delayMs + late),
		pace: pace * paceK
	};
}

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (v: Vec3) => Math.hypot(v.x, v.y, v.z);
const SAMPLES = 48;
const SUBSTEPS = 4;

/** The curve's shape between `via` and `to`, fixed by the drop and the foe's own flight. */
interface Curve {
	readonly from: Vec3;
	readonly via: Vec3;
	readonly to: Vec3;
	readonly t0: Vec3;
	readonly t1: Vec3;
	readonly side: Vec3;
	readonly bow: number;
	/** The straight through the hole, metres. */
	readonly first: number;
}

function curveOf(drop: Drop, f: DropFlight, from: Vec3): Curve {
	const via = drop.via ?? from;
	const to = drop.to;
	const chord = sub(to, via);
	const span = Math.max(1, len(chord));
	const ahead = sub(via, from);
	const a = len(ahead);
	const h = a > 1e-6 ? { x: ahead.x / a, y: 0, z: ahead.z / a } : { x: 0, y: 0, z: 0 };
	const t0 = { x: h.x * span * f.reach, y: 0, z: h.z * span * f.reach };
	const flat = Math.hypot(chord.x, chord.z);
	const drop_ = Math.max(0, via.y - to.y);
	// Landing, it arrives over its spot heading straight down; never so hard it climbs first (m <= 3 dy).
	const t1 =
		drop.land != null
			? { x: 0, y: -Math.max(5, Math.min(3 * drop_, span * 0.6)), z: 0 }
			: flat > 1e-6
				? { x: (chord.x / flat) * span * 0.5, y: 0, z: (chord.z / flat) * span * 0.5 }
				: { x: 0, y: -span * 0.5, z: 0 };
	const side = flat > 1e-6 ? { x: chord.z / flat, y: 0, z: -chord.x / flat } : { x: 0, y: 0, z: 0 };
	return { from, via, to, t0, t1, side, bow: f.bow, first: a };
}

/** Its point at `u`: 0 to 1 the straight through the hole, 1 to 2 the curve. */
function pointAt(c: Curve, u: number): Vec3 {
	if (u <= 1) {
		return {
			x: c.from.x + (c.via.x - c.from.x) * u,
			y: c.from.y + (c.via.y - c.from.y) * u,
			z: c.from.z + (c.via.z - c.from.z) * u
		};
	}
	const w = Math.min(1, u - 1);
	const w2 = w * w;
	const w3 = w2 * w;
	const h00 = 2 * w3 - 3 * w2 + 1;
	const h10 = w3 - 2 * w2 + w;
	const h01 = -2 * w3 + 3 * w2;
	const h11 = w3 - w2;
	const b = c.bow * Math.sin(Math.PI * w) ** 2;
	return {
		x: h00 * c.via.x + h10 * c.t0.x + h01 * c.to.x + h11 * c.t1.x + c.side.x * b,
		y: h00 * c.via.y + h10 * c.t0.y + h01 * c.to.y + h11 * c.t1.y,
		z: h00 * c.via.z + h10 * c.t0.z + h01 * c.to.z + h11 * c.t1.z + c.side.z * b
	};
}

/** Metres per unit of `u` at `u`. */
function rateAt(c: Curve, u: number): number {
	if (u < 1) return Math.max(1e-3, c.first);
	const w = Math.min(1, u - 1);
	const w2 = w * w;
	const d00 = 6 * w2 - 6 * w;
	const d10 = 3 * w2 - 4 * w + 1;
	const d01 = -6 * w2 + 6 * w;
	const d11 = 3 * w2 - 2 * w;
	const db = c.bow * Math.PI * Math.sin(2 * Math.PI * w);
	const d = {
		x: d00 * c.via.x + d10 * c.t0.x + d01 * c.to.x + d11 * c.t1.x + c.side.x * db,
		y: d00 * c.via.y + d10 * c.t0.y + d01 * c.to.y + d11 * c.t1.y,
		z: d00 * c.via.z + d10 * c.t0.z + d01 * c.to.z + d11 * c.t1.z + c.side.z * db
	};
	return Math.max(1e-3, len(d));
}

function lengthOf(c: Curve): number {
	let total = c.first;
	let last = c.via;
	for (let i = 1; i <= SAMPLES; i++) {
		const p = pointAt(c, 1 + i / SAMPLES);
		total += len(sub(p, last));
		last = p;
	}
	return total;
}

/** `u` moved on `metres` along the way, capped at its end. */
function along(c: Curve, u: number, metres: number): number {
	let left = metres;
	let at = u;
	if (at < 1) {
		const room = (1 - at) * Math.max(1e-3, c.first);
		if (left <= room) return at + left / Math.max(1e-3, c.first);
		left -= room;
		at = 1;
	}
	const piece = left / SUBSTEPS;
	for (let i = 0; i < SUBSTEPS && at < 2; i++) {
		// Midpoint: the rate half a piece on, for an even step.
		const half = at + piece / 2 / rateAt(c, at);
		at = Math.min(2, at + piece / rateAt(c, half));
	}
	return at;
}

/** Its nose's heading (yaw about up), from its orientation. */
function yawOf(q: Quat): number {
	const f = rotateVector(q, { x: 0, y: 0, z: 1 });
	return Math.atan2(f.x, f.z);
}

/** Heading `yaw`, nose down `pitch`, banked `roll` (right wing up when positive). */
function attitude(yaw: number, pitch: number, roll: number): Quat {
	const y = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
	const p = { x: Math.sin(pitch / 2), y: 0, z: 0, w: Math.cos(pitch / 2) };
	const r = { x: 0, y: 0, z: Math.sin(roll / 2), w: Math.cos(roll / 2) };
	return normalizeQuat(multiply(y, multiply(p, r)));
}

/** The angle between two orientations, radians. */
function arc(a: Quat, b: Quat): number {
	const d = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
	return 2 * Math.acos(Math.min(1, d));
}

/**
 * `q` turned toward `target` over `dtMs`: eased (`faceS`), never faster than
 * `turnRate` nor, with a turn left, slower than `turnFloor`, so it gets there.
 */
export function turnToward(q: Quat, target: Quat, dtMs: number, t: FlightTuning = FLIGHT): Quat {
	const angle = arc(q, target);
	if (angle < 1e-9) return target;
	const dt = dtMs / 1000;
	const step = clamp(angle * (1 - decay(dtMs, t.faceS)), t.turnFloor * dt, t.turnRate * dt);
	if (step >= angle) return target;
	return normalizeQuat(slerp(q, target, step / angle));
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Its speed `dtMs` on toward `want`, by no more than `accel` a second. */
const ease = (v: number, want: number, dtMs: number, up: number, down: number) =>
	v + clamp(want - v, (-down * dtMs) / 1000, (up * dtMs) / 1000);

/**
 * One fixed step of a smooth flight in (#1471): along its way at its eased
 * speed, its nose following. Done (`u` at 2) it is over `to` exactly: then
 * down onto the street (`stage: 'down'`), or, without a `land`, loose.
 */
export function stepFlight(lead: Lead, dtMs: number, pace: number, t: FlightTuning = FLIGHT): Lead {
	const drop = lead.drop!;
	const f0 = drop.flight!;
	const from = f0.from ?? lead.position;
	const c = curveOf(drop, f0, from);
	const length = f0.length || lengthOf(c);
	const f = { ...f0, from, length };
	const left = Math.max(0, length - f.s);
	const top = pace * t.cruise;
	// Out of the hole, cruise, into the drop.
	let want = Math.min(
		top,
		t.drop + (top - t.drop) * smoothstep(0, t.into, left),
		top * smoothstep(-t.out * 0.25, t.out, f.s)
	);
	// Not landing, it brakes to a hover over its spot: the roam takes it from there.
	if (drop.land == null) want = Math.min(want, Math.sqrt(t.hover * t.hover + 2 * t.brake * left));
	// The boss's moment: slowing to the hole's mouth, drifting, then on.
	let moment = f.moment;
	if (moment !== undefined) {
		const m = t.moment;
		if (moment === null) {
			const toVia = Math.max(0, (1 - f.u) * c.first);
			want = Math.min(want, m.speed + (top - m.speed) * smoothstep(0, m.slow, toVia));
		} else if (moment < m.ms) want = Math.min(want, m.speed);
	}
	const speed = ease(drop.speed, want, dtMs, t.accel, t.accel);
	const u = along(c, f.u, (speed * dtMs) / 1000);
	if (moment === null && u >= 1) moment = 0;
	else if (moment != null && moment < t.moment.ms) moment = Math.min(t.moment.ms, moment + dtMs);
	const position = u >= 2 ? { ...drop.to } : pointAt(c, u);
	// The nose follows its way: heading and dive from this step, bank from the turn.
	const v = sub(position, lead.position);
	const flat = Math.hypot(v.x, v.z);
	const was = sub(lead.position, lead.before);
	const wasFlat = Math.hypot(was.x, was.z);
	const yaw =
		flat > 1e-3 * Math.max(1e-6, len(v)) && flat > 1e-6
			? Math.atan2(v.x, v.z)
			: yawOf(lead.orientation);
	const pitch = clamp(Math.atan2(-v.y, flat), -0.3, t.dive);
	const turning =
		flat > 1e-6 && wasFlat > 1e-6
			? wrap(Math.atan2(v.x, v.z) - Math.atan2(was.x, was.z)) / (dtMs / 1000)
			: 0;
	const roll = clamp(-turning * t.bank, -t.bankMax, t.bankMax);
	const orientation = turnToward(lead.orientation, attitude(yaw, pitch, roll), dtMs, t);
	const flight: DropFlight = {
		...f,
		u,
		s: f.s + (speed * dtMs) / 1000,
		...(moment !== undefined ? { moment } : {})
	};
	const base = { ...lead, before: lead.position, position, orientation, moving: true };
	if (u < 2) return { ...base, drop: { ...drop, speed, flight } };
	if (drop.land != null) return { ...base, drop: { ...drop, speed, flight, stage: 'down' } };
	return { ...base, drop: null };
}

/** Its speed coming down onto the street (#1471): quickening as it falls, braking to `touch`. */
export function fallSpeed(
	speed: number,
	left: number,
	pace: number,
	touch: number,
	dtMs: number,
	t: FlightTuning = FLIGHT
): number {
	const want = Math.min(pace, Math.sqrt(touch * touch + 2 * t.brake * Math.max(0, left)));
	return Math.max(touch, ease(speed, want, dtMs, t.fall, t.accel));
}

/**
 * The boss's moment as the cut camera reads it (#1471): 0 as she clears the
 * hole to 1 at its end, `alpha` of a step past the last tick; null for any
 * other foe, before it, or after.
 */
export function bossMoment(
	lead: Lead | null | undefined,
	t: FlightTuning = FLIGHT,
	alpha = 0
): number | null {
	const m = lead?.drop?.flight?.moment;
	if (m == null) return null;
	// Drawn between ticks (`alpha`), it runs on as the frame does, not in 60 Hz steps.
	const at = m + alpha * STEP_MS;
	return at >= t.moment.ms ? null : at / t.moment.ms;
}

/** The cut camera's pull toward her (#1471, raidView): 1 untouched, down to `tight`, back to 1. */
export function momentZoom(moment: number | null | undefined, tight = 0.5): number {
	if (moment == null) return 1;
	const k = smoothstep(0, 0.22, moment) * (1 - smoothstep(0.62, 1, moment));
	return 1 - (1 - tight) * k;
}

/** `?raidflight=rigid` (`sim`, #1471): the three straight legs as before. Smooth ships. */
export function pickRaidFlight(search: string): 'smooth' | 'rigid' {
	const raw = new URLSearchParams(search).get('raidflight')?.trim().toLowerCase();
	// `sim`: how a raid's foes fly in.
	return raw === 'rigid' || raw === 'off' || raw === '0' || raw === 'false' ? 'rigid' : 'smooth';
}

/** `?bosszoom=off` (`view`, #1471): the raid's cut camera stays on its follow shot for the boss. */
export function pickBossZoom(search: string): boolean {
	const raw = new URLSearchParams(search).get('bosszoom')?.trim().toLowerCase();
	// `view`: the cut camera only.
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
