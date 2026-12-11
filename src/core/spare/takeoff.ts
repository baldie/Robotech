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
import { clamp, multiply, rotateVector, type Quat } from '../math';

export const TAKEOFF = {
	/** The pivot over the street with the gear down: as on the Prometheus's deck (intro/launch). */
	rideHeight: 3,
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
	runway: 600,
	runwayStep: 8,
	/** Half the span it needs clear (m): the VF-1's 14.8 m wings, and a little. */
	halfSpan: 8
} as const;

export type TakeoffTuning = typeof TAKEOFF;

/** The spare on its wheels (#674): brakes on until the pilot asks to go. */
export interface Wheels {
	/** Rolling: the brakes are off and it is gathering speed for the air. */
	readonly rolling: boolean;
	/** The throttle the pilot climbed in with; null while nobody is in it. */
	readonly throttle: number | null;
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
			for (const k of [0, -1, 1, -0.5, 0.5]) {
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
	return best;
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
