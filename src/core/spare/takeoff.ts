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
 * rolls, gathering speed down the street (`stepRoll`), its nose comes up over
 * the last `rotateSeconds` (#2507), and at `rotate` the flight model has it. A
 * car on the runway costs speed as anything run over does (#413, main.ts
 * breakThroughStreet), never a stop; a wall stops it dead. Transforming to Guardian stays a press away the whole
 * time, so a pilot boxed in is never stuck.
 *
 * Only the spare ever stands on its wheels: no other street takeoff or landing.
 * Engine-free, on the run's fixed steps. Every number is a guess
 * (taste:pacing), not yet seen by David.
 */
import type { FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { groundInput } from '../input/strafe';
import { FIGHTER_SHAPE } from '../collision/fighterShape';
import { floorBelow } from '../collision/floor';
import { localTop, pastChamfer, type Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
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
	/** At this speed (m/s), its nose up, it flies: over the flight model's 40 m/s floor. */
	rotate: 70,
	/** The nose comes up this far (degrees) by the time it leaves the street... */
	pitch: 10,
	/** ...over this long (s), still on its wheels (#2507): begun early enough to be up at `rotate`. */
	rotateSeconds: 0.25,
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
 * A box with cuts (the SDF-1's plates, #2931) stands only where they leave it:
 * a sloped deck is no wall, though the box round it is. So does a slanted roof
 * (#2960), and the one whose slant the wheels stand on, at `on`, is their ground
 * however high it climbs: a wall is a face to run into, not a rise to ride up.
 */
export function blockedOver(
	boxes: readonly Box[],
	street: number,
	t: { readonly kerb: number; readonly clearHeight: number } = TAKEOFF,
	on: { readonly x: number; readonly z: number } | null = null
): (x: number, z: number) => boolean {
	const lo = street + t.kerb;
	const hi = street + t.clearHeight;
	const near: { x0: number; x1: number; z0: number; z1: number; yaw: number; c: Box }[] = [];
	for (const b of boxes) {
		const r = reachOf(b);
		if (b.center.y + r.y < lo || b.center.y - r.y > hi) continue;
		if (on && b.slope && standsOnSlant(b, on, street, t.kerb)) continue;
		const q = b.orientation;
		near.push({
			x0: b.center.x - r.x,
			x1: b.center.x + r.x,
			z0: b.center.z - r.z,
			z1: b.center.z + r.z,
			yaw: r.yaw ? 2 * Math.atan2(q.y, q.w) : NaN,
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
			if (Math.abs(lx) > n.c.half.x || Math.abs(lz) > n.c.half.z) continue;
			if (n.c.cuts && !cutStands(n.c, lx, lz, lo, hi)) continue;
			// Nothing stands past an angled corner (#3353).
			if (pastChamfer(n.c, lx, lz)) continue;
			// A slanted roof (#2960) stands only as high as its slant there.
			if (n.c.slope && n.c.center.y + localTop(n.c, lx, lz) < lo) continue;
			return true;
		}
		return false;
	};
}

/** Whether the top of slanted box `b` at `on` is the ground at height `street`, within `kerb` either way. */
function standsOnSlant(
	b: Box,
	on: { readonly x: number; readonly z: number },
	street: number,
	kerb: number
): boolean {
	// Off its footprint `floorBelow` finds nothing: -Infinity.
	return floorBelow([b], on.x, street + kerb, on.z) >= street - kerb;
}

/** Whether a cut box, upright, has anything between heights `lo` and `hi` over box-local (x, z). */
function cutStands(b: Box, x: number, z: number, lo: number, hi: number): boolean {
	let bottom = Math.max(-b.half.y, lo - b.center.y);
	let top = Math.min(b.half.y, hi - b.center.y);
	for (const { normal: n, offset } of b.cuts!) {
		const rest = offset - n.x * x - n.z * z;
		if (n.y > 1e-9) top = Math.min(top, rest / n.y);
		else if (n.y < -1e-9) bottom = Math.max(bottom, rest / n.y);
		else if (rest < 0) return false;
	}
	return bottom <= top;
}

/** How far (m) ahead of its pivot the nose reaches: a wall there stops the craft. */
export const NOSE = 7;
/** The way to the nose is tested at least this often (m): the SDF-1's plates are 1 m thick. */
const NOSE_STEP = 0.9;

/**
 * `blocked` for the nose of `craft`, tested all the way out to the point asked
 * about from the craft's pivot, not only at that point (#2931, #2943): a step
 * can be longer than a hull plate is thick, and a craft stopped at one goes on
 * turning, its nose swinging out past it. Nothing but this keeps the pivot from
 * following. It may always turn on until its way is clear. What already stands
 * over the pivot, a low overhang it came to rest under, is no wall: it may roll
 * out from under it.
 */
export function noseBlocked(
	craft: FlightState,
	blocked: (x: number, z: number) => boolean
): (x: number, z: number) => boolean {
	const { x: x0, z: z0 } = craft.position;
	return (x, z) => {
		if (blocked(x, z)) return true;
		const far = Math.hypot(x - x0, z - z0);
		const n = Math.ceil(far / NOSE_STEP);
		let clear = false;
		for (let i = 0; i < n; i++) {
			const wall = blocked(x0 + ((x - x0) * i) / n, z0 + ((z - z0) * i) / n);
			if (wall && (clear || (far * i) / n > NOSE)) return true;
			if (!wall) clear = true;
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

/** How far (m) the hull (collision/fighterShape) reaches under its pivot, the nose `pitch` radians up. */
function hullReach(pitch: number): number {
	const s = Math.sin(pitch),
		c = Math.cos(pitch);
	return Math.max(...FIGHTER_SHAPE.map(({ at, radius }) => radius - at.y * c - at.z * s));
}

/** How far (radians) the nose stands over the horizon; 0 level or below. */
function noseUp(q: Quat): number {
	return Math.asin(clamp(rotateVector(q, { x: 0, y: 0, z: 1 }).y, 0, 1));
}

const FULL_PITCH = (TAKEOFF.pitch * Math.PI) / 180;
/** How much further (m) under the pivot the tail reaches, the nose fully up, than the wheels do level. */
const ROTATE_LIFT = hullReach(FULL_PITCH) - TAKEOFF.rideHeight;

/**
 * The pivot's height (m) over the ground of a Fighter on its wheels as it sits
 * (#2507): `rideHeight` level, and more as the nose comes up for the take-off,
 * until fully up its tail just clears the ground. So the hull test finds
 * nothing to push out of the street the step the wheels leave it.
 */
export function wheelHeight(orientation: Quat): number {
	return TAKEOFF.rideHeight + ROTATE_LIFT * Math.min(1, noseUp(orientation) / FULL_PITCH);
}

/** Banked this far (radians), what reaches under the wheels is a wing, not the hull's loose fit (#2639). */
const FULL_BANK = (8 * Math.PI) / 180;

/** How far (radians) the wings stand off level, either way. */
function banked(q: Quat): number {
	return Math.asin(Math.min(1, Math.abs(rotateVector(q, { x: 1, y: 0, z: 0 }).y)));
}

/**
 * How far (m) the hull's balls (fitted a little loose) reach below the ground a
 * craft on its wheels stands on: 0.25 level, none from the nose fully up, nor
 * from `FULL_BANK`: a wing eased out that slowly sinks into a roof's edge until
 * the hull throws it out sideways, a hit.
 */
export function hullUnderWheels(orientation: Quat): number {
	const level = Math.max(0, 1 - banked(orientation) / FULL_BANK);
	const under = hullReach(Math.min(FULL_PITCH, noseUp(orientation))) - wheelHeight(orientation);
	return level * Math.max(0, under);
}

/**
 * The craft at `x`, `z` on its wheels, on heading `psi`, its nose a step
 * nearer fully `up` or level, the pivot rising or sinking with it.
 */
export function noseStep(
	craft: FlightState,
	to: { readonly x: number; readonly z: number; readonly psi: number; readonly speed: number },
	up: boolean,
	dtMs: number
): { readonly craft: FlightState; readonly up: boolean } {
	const by = (FULL_PITCH * dtMs) / 1000 / TAKEOFF.rotateSeconds;
	const pitch = clamp(noseUp(craft.orientation) + (up ? by : -by), 0, FULL_PITCH);
	const h = -pitch / 2;
	const orientation =
		pitch > 0
			? multiply(levelAt(to.psi), { x: Math.sin(h), y: 0, z: 0, w: Math.cos(h) })
			: levelAt(to.psi);
	const y = craft.position.y + (wheelHeight(orientation) - wheelHeight(craft.orientation));
	return {
		craft: { position: { x: to.x, y, z: to.z }, orientation, speed: to.speed },
		up: pitch >= FULL_PITCH - 1e-9
	};
}

/** Held where it stands on its wheels: stopped, its nose coming down if it was up. */
export function heldOnWheels(craft: FlightState, dtMs: number): FlightState {
	if (noseUp(craft.orientation) === 0) return { ...craft, speed: 0 };
	const { x, z } = craft.position;
	return noseStep(craft, { x, z, psi: headingOn(craft.orientation), speed: 0 }, false, dtMs).craft;
}

export interface Roll {
	readonly craft: FlightState;
	readonly wheels: Wheels;
	/** At `rotate` with its nose up this step: the flight model has it from the next. */
	readonly airborne: boolean;
}

/**
 * One step on the wheels, the pilot in: the brakes hold until they ask to go,
 * then it gathers speed down its heading, the stick turning the nosewheel, its
 * nose coming up as it nears `rotate`, until it flies. `blocked` as for
 * `runwayHeading`: a wall ahead of the nose stops it dead.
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
	if (!rolling) return { craft: heldOnWheels(craft, dtMs), wheels, airborne: false };
	const steer = groundInput(intent);
	const stick = clamp(steer.turn + steer.strafe, -1, 1);
	const pace = clamp(craft.speed / t.rotate, 0, 1);
	const rate = t.steerRate * (1 - (1 - t.steerAtSpeed) * pace);
	const psi = headingOn(craft.orientation) + ((stick * rate * Math.PI) / 180) * dt;
	const gain = intent.boost ? t.boostAccel : t.accel;
	const speed = Math.max(0, craft.speed) + gain * dt;
	const fx = Math.sin(psi),
		fz = Math.cos(psi);
	const x = craft.position.x + fx * speed * dt,
		z = craft.position.z + fz * speed * dt;
	const on = { ...wheels, rolling: true };
	// The nose's reach: a wall there stops it where it is.
	if (blocked(x + fx * NOSE, z + fz * NOSE)) {
		const at = { x: craft.position.x, z: craft.position.z, psi, speed: 0 };
		return { craft: noseStep(craft, at, false, dtMs).craft, wheels: on, airborne: false };
	}
	// Rotate (#2507): the nose up about the wing axis, in time to be up at `rotate`.
	const rotating = speed >= t.rotate - gain * t.rotateSeconds;
	const next = noseStep(craft, { x, z, psi, speed }, rotating, dtMs);
	return { craft: next.craft, wheels: on, airborne: next.up && speed >= t.rotate };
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
