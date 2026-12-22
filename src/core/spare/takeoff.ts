/**
 * The spare waits on its wheels (#674). David, on the playtest call
 * (2026-12-10): the spare should wait as a Fighter on its landing gear in the
 * street, "so you have to kind of take off", and the trip to it should be
 * about surviving, not a race.
 *
 * The spare comes up its bay as a Fighter, gear down, canopy open, its nose
 * down the longest clear stretch of street from the bay (`runwayHeading`).
 * Climbed into, it sits on its brakes until the pilot asks to go: the
 * throttle opened past where it was, boost, or any stick (`wantsGo`). Then it
 * rolls, gathering speed down the street (`stepRoll`), and at `rotate` it
 * lifts its nose and the flight model has it. A car on the runway costs speed
 * as anything run over does (#413, main.ts breakThroughStreet), never a stop;
 * a wall stops it dead. Transforming to Guardian stays a press away the whole
 * time, so a pilot boxed in is never stuck.
 *
 * Only the spare ever stands on its wheels: no other street takeoff or landing.
 * Engine-free, on the run's fixed steps. Every number is a guess
 * (taste:pacing), not yet seen by David.
 */
import type { FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { groundInput } from '../input/strafe';
import type { Box } from '../collision/proxy';
import { clamp, multiply, rotateVector, type Quat } from '../math';

export const TAKEOFF = {
	/**
	 * The pivot over the ground with the gear down and its tyres resting on it
	 * (#2487), measured off the committed `vermillion` model: the nose tyre
	 * reaches 2.54 m under the pivot, the main ones 2.53 m (left) and 2.59 m
	 * (right). tools/assets/gear-contact.test.ts holds it to them.
	 */
	rideHeight: 2.55,
	/**
	 * m/s^2 down the street, and on boost. To `rotate` in about 3.5 s and 120
	 * m, or 2.2 s and 80 m on boost: a scramble, inside a long block.
	 */
	accel: 20,
	boostAccel: 32,
	/** At this speed (m/s) the nose comes up and it flies: over the flight model's 40 m/s floor. */
	rotate: 70,
	/** The nose comes up this far (degrees) as it leaves the street. */
	pitch: 10,
	/** Degrees a second the nosewheel turns it at full stick, at a crawl... */
	steerRate: 40,
	/** ...falling to this share of it by `rotate`. */
	steerAtSpeed: 0.3,
	/** A stick past this (any axis) asks to go, as does boost or the throttle opened past it. */
	go: 0.2,
	/** How far (m) down the street `runwayHeading` looks, and in what steps. */
	runway: 300,
	runwayStep: 2,
	/** Half the span it needs clear (m): the VF-1's 14.8 m wings, and a little. */
	halfSpan: 8,
	/**
	 * The run the street must give it from the bay (#792): the roll to `rotate`
	 * (120 m, the longer of the two without boost) and a margin for the climb-out.
	 */
	clearRun: 200,
	/** What stands this far (m) up over the street, past a kerb's height, is a wall to the takeoff. */
	kerb: 1.5,
	clearHeight: 30
} as const;

export type TakeoffTuning = typeof TAKEOFF;

/** The spare on its wheels (#674): brakes on until the pilot asks to go. */
export interface Wheels {
	/** Rolling: the brakes are off and it is gathering speed for the air. */
	readonly rolling: boolean;
	/** The throttle the pilot climbed in with; null while nobody is in it. */
	readonly throttle: number | null;
	/**
	 * Landed on its gear (#1513, gear/landing): it taxis at low throttle and
	 * rolls for take-off past it, rather than the spare's one scramble. Absent: the spare.
	 */
	readonly taxi?: true;
}

export function parkedWheels(): Wheels {
	return { rolling: false, throttle: null };
}

/** The pilot asks to go: boost, the throttle opened past where they found it, or any stick. */
export function wantsGo(w: Wheels, intent: InputIntent, t: TakeoffTuning = TAKEOFF): boolean {
	if (w.throttle === null) return false;
	if (intent.boost || intent.throttle > w.throttle + 0.01) return true;
	const steer = groundInput(intent);
	return (
		Math.abs(intent.pitch) > t.go ||
		Math.abs(steer.turn) > t.go ||
		Math.abs(steer.strafe) > t.go ||
		Math.abs(intent.yaw) > t.go
	);
}

/** The pilot is in and the brakes still hold (#769): the HUD asks them to throttle up. */
export function waitingOnBrakes(w: Wheels | null | undefined): boolean {
	return !!w && !w.rolling && w.throttle !== null;
}

/** `?takeoffhint=off` (#769's kill switch) drops the takeoff line from the HUD. */
export function pickTakeoffHint(search: string): boolean {
	const word = new URLSearchParams(search).get('takeoffhint')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(word === 'off' || word === '0' || word === 'false');
}

/** A level craft turned `psi` radians about +y: nose +z swung toward +x. */
export function levelAt(psi: number): Quat {
	return { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) };
}

/** The heading of a craft's nose on plan (radians, as `levelAt`). */
export function headingOn(q: Quat): number {
	const f = rotateVector(q, { x: 0, y: 0, z: 1 });
	return Math.atan2(f.x, f.z);
}

/**
 * The nose's heading for a spare coming up at `at`: whichever of the bay's
 * four sides (the bays sit square on the street grid, spare/bays) has the
 * longest clear run of street ahead of it, its wings' span wide. `blocked`
 * says whether something too tall to roll over stands at a point on plan.
 */
export function runwayHeading(
	at: { readonly x: number; readonly z: number },
	blocked: (x: number, z: number) => boolean,
	t: TakeoffTuning = TAKEOFF
): number {
	return runway(at, blocked, t).heading;
}

/**
 * Whether anything solid stands at (x, z) between `kerb` and `clearHeight`
 * over the street at height `street` (#792): a wall, a building, a bridge
 * deck, a girder. Not the hold's ceiling, far over a craft's head: the first
 * cut of this probed down from 500 m and met the ceiling slab everywhere, so
 * every point was a wall, every run was 0 m, and the heading was always +z.
 */
export function blockedOver(
	boxes: readonly Box[],
	street: number,
	t: { readonly kerb: number; readonly clearHeight: number } = TAKEOFF
): (x: number, z: number) => boolean {
	const lo = street + t.kerb;
	const hi = street + t.clearHeight;
	const near: { x0: number; x1: number; z0: number; z1: number; yaw: number; c: Box }[] = [];
	for (const b of boxes) {
		const q = b.orientation;
		const flat = Math.abs(q.x) < 1e-9 && Math.abs(q.z) < 1e-9;
		let rx: number, ry: number, rz: number;
		if (flat) {
			const yaw = 2 * Math.atan2(q.y, q.w);
			const c = Math.abs(Math.cos(yaw)),
				sn = Math.abs(Math.sin(yaw));
			rx = c * b.half.x + sn * b.half.z;
			ry = b.half.y;
			rz = sn * b.half.x + c * b.half.z;
		} else {
			const reach = (v: { x: number; y: number; z: number }) => {
				const r = rotateVector(q, v);
				return { x: Math.abs(r.x), y: Math.abs(r.y), z: Math.abs(r.z) };
			};
			const ax = reach({ x: b.half.x, y: 0, z: 0 });
			const ay = reach({ x: 0, y: b.half.y, z: 0 });
			const az = reach({ x: 0, y: 0, z: b.half.z });
			rx = ax.x + ay.x + az.x;
			ry = ax.y + ay.y + az.y;
			rz = ax.z + ay.z + az.z;
		}
		if (b.center.y + ry < lo || b.center.y - ry > hi) continue;
		near.push({
			x0: b.center.x - rx,
			x1: b.center.x + rx,
			z0: b.center.z - rz,
			z1: b.center.z + rz,
			yaw: flat ? 2 * Math.atan2(q.y, q.w) : NaN,
			c: b
		});
	}
	return (x, z) => {
		for (const n of near) {
			if (x < n.x0 || x > n.x1 || z < n.z0 || z > n.z1) continue;
			if (Number.isNaN(n.yaw)) return true;
			// Turned about +y only: its true footprint.
			const dx = x - n.c.center.x,
				dz = z - n.c.center.z;
			const lx = dx * Math.cos(n.yaw) - dz * Math.sin(n.yaw);
			const lz = dx * Math.sin(n.yaw) + dz * Math.cos(n.yaw);
			if (Math.abs(lx) <= n.c.half.x && Math.abs(lz) <= n.c.half.z) return true;
		}
		return false;
	};
}

/** The best of the bay's four sides: its heading, and the clear run (m) down it. */
export function runway(
	at: { readonly x: number; readonly z: number },
	blocked: (x: number, z: number) => boolean,
	t: TakeoffTuning = TAKEOFF
): { readonly heading: number; readonly run: number } {
	let best = 0;
	let bestRun = -1;
	for (const psi of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
		const fx = Math.round(Math.sin(psi)),
			fz = Math.round(Math.cos(psi));
		let run = 0;
		for (let d = t.runwayStep; d <= t.runway; d += t.runwayStep) {
			const x = at.x + fx * d,
				z = at.z + fz * d;
			// Across the span, every few metres.
			let clear = true;
			for (const k of [0, -1, 1, -0.5, 0.5, -0.25, 0.25, -0.75, 0.75]) {
				const s = k * t.halfSpan;
				if (blocked(x + fz * s, z - fx * s)) {
					clear = false;
					break;
				}
			}
			if (!clear) break;
			run = d;
		}
		if (run > bestRun) {
			bestRun = run;
			best = psi;
		}
	}
	return { heading: best, run: Math.max(bestRun, 0) };
}

export interface Roll {
	readonly craft: FlightState;
	readonly wheels: Wheels;
	/** It reached `rotate` this step: its nose is up, and the flight model has it from the next. */
	readonly airborne: boolean;
}

/**
 * One step on the wheels, the pilot in: the brakes hold until they ask to go,
 * then it gathers speed down its heading, the stick turning the nosewheel,
 * until it flies. `blocked` as for `runwayHeading`: a wall ahead of the nose
 * stops it dead.
 */
export function stepRoll(
	craft: FlightState,
	wheels: Wheels,
	intent: InputIntent,
	dtMs: number,
	blocked: (x: number, z: number) => boolean,
	t: TakeoffTuning = TAKEOFF
): Roll {
	const dt = dtMs / 1000;
	const rolling = wheels.rolling || wantsGo(wheels, intent, t);
	if (!rolling) return { craft: { ...craft, speed: 0 }, wheels, airborne: false };
	const steer = groundInput(intent);
	const stick = clamp(steer.turn + steer.strafe, -1, 1);
	const pace = clamp(craft.speed / t.rotate, 0, 1);
	const rate = t.steerRate * (1 - (1 - t.steerAtSpeed) * pace);
	const psi = headingOn(craft.orientation) + ((stick * rate * Math.PI) / 180) * dt;
	const speed = Math.max(0, craft.speed) + (intent.boost ? t.boostAccel : t.accel) * dt;
	const fx = Math.sin(psi),
		fz = Math.cos(psi);
	const position = {
		x: craft.position.x + fx * speed * dt,
		y: craft.position.y,
		z: craft.position.z + fz * speed * dt
	};
	// The nose's reach: a wall there stops it where it is.
	if (blocked(position.x + fx * 7, position.z + fz * 7))
		return {
			craft: { ...craft, orientation: levelAt(psi), speed: 0 },
			wheels: { ...wheels, rolling: true },
			airborne: false
		};
	if (speed < t.rotate)
		return {
			craft: { position, orientation: levelAt(psi), speed },
			wheels: { ...wheels, rolling: true },
			airborne: false
		};
	// Rotate: the nose up about the wing axis, and the air has it.
	const h = -((t.pitch * Math.PI) / 180) / 2;
	const orientation = multiply(levelAt(psi), { x: Math.sin(h), y: 0, z: 0, w: Math.cos(h) });
	return {
		craft: { position, orientation, speed },
		wheels: { ...wheels, rolling: true },
		airborne: true
	};
}

/**
 * The climb-out (#2279): the steps after the wheels leave the ground, the
 * flight model's speed held to the roll's own gain, `accel` (`boostAccel` on
 * boost). That model chases its throttle's speed on a 0.2 s response
 * (flight/arcade), so from the 70 m/s rotation it would surge some 300 m/s^2;
 * held here, the speed carries on building as it did on the wheels. `before`
 * is the craft as the step began, `after` as the flight model moved it; the
 * step's travel shrinks with its speed, along the same line. Once the model
 * gains no more than the roll would, the climb-out is over: `climbing` false,
 * the step as the model gave it, and the flight model has it from then on.
 */
export function climbOut(
	before: FlightState,
	after: FlightState,
	boost: boolean,
	dtMs: number,
	t: TakeoffTuning = TAKEOFF
): { readonly craft: FlightState; readonly climbing: boolean } {
	const cap = before.speed + ((boost ? t.boostAccel : t.accel) * dtMs) / 1000;
	if (!(after.speed > cap) || after.speed <= 0) return { craft: after, climbing: false };
	const k = cap / after.speed;
	const b = before.position,
		a = after.position;
	return {
		craft: {
			...after,
			speed: cap,
			position: { x: b.x + (a.x - b.x) * k, y: b.y + (a.y - b.y) * k, z: b.z + (a.z - b.z) * k }
		},
		climbing: true
	};
}
