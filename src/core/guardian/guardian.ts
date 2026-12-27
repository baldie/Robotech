/**
 * Guardian mode (#218): the Veritech's half-fighter, half-robot form, legs
 * down, gun pod in hand, and the city's ground movement. One press transforms
 * Fighter to Guardian and back (Canon.md: Fighter, Guardian, Battloid; never
 * the Macross word). Battloid (#219) stands up out of Guardian on a hold.
 *
 * The run (core/run.ts) keeps flying the craft with the flight model while the
 * form is Fighter and the transform is at rest; from the press on, this steps
 * it instead: the transform itself, gravity, the walk, the stomp, the landing
 * thud, and the takeoff that hands back to the flight model at flying speed.
 *
 * Engine-free, on the run's fixed steps. The craft stays a FlightState (the
 * pivot is the model's centre, as in flight), so the camera, the renderer and
 * the HUD read it unchanged. In Guardian its orientation is a pure heading:
 * it never pitches or rolls under gravity, so the player never wonders which
 * way is up.
 *
 * Every number in `defaultGuardianTuning` (./mode) is a taste guess (#251).
 *
 * Loaded only with Guardian mode on (main.ts imports it dynamically, like the
 * city): the run reaches it through `rules.guardian.step`.
 */
import type { Graze } from '../collision/graze';
import type { NearColumns } from '../collision/near';
import { chamferCut, localTop, type Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import type { FlightState } from '../flight/model';
import { heightAbove } from '../gear/gear';
import { pushClear } from '../onfoot/pilot';
import { GRAVITY_SCALE } from '../gravityScale';
import type { InputIntent } from '../input/intent';
import { groundInput } from '../input/strafe';
import { approach, clamp, multiply, rotateVector, slerp, smoothstep, type Quat } from '../math';
import { stepKneel } from './cover';
import { bodyHeight, buriedTop, insideAny, openSpot, roofOver } from './headroom';
import { canHop } from './hop';
import { floorAt, type Floor } from './floor';
import { tuningAt, type GuardianTuning, type ModeState } from './mode';
import { thrustTarget, type SpaceThrustTuning } from './space';

export {
	createMode,
	defaultBattloidTuning,
	defaultGuardianTuning,
	grounded,
	pickGuardian,
	battloidForm,
	holdForm,
	tapForm,
	tuningAt,
	type BattloidTuning,
	type Form,
	type GuardianTuning,
	type ModeState
} from './mode';

/** A level craft turned `psi` radians about +Y: nose +Z swung toward +X. */
export function level(psi: number): Quat {
	return { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) };
}

/** The heading of a craft's nose, flattened onto the ground (radians, as `level`). */
export function heading(q: Quat): number {
	const f = rotateVector(q, { x: 0, y: 0, z: 1 });
	if (Math.hypot(f.x, f.z) < 1e-6) {
		// Straight up or down: the belly says which way it faces.
		const u = rotateVector(q, { x: 0, y: f.y > 0 ? -1 : 1, z: 0 });
		return Math.atan2(u.x, u.z);
	}
	return Math.atan2(f.x, f.z);
}

/** Nose up by `radians` about the craft's own wing axis. */
function pitchUp(q: Quat, radians: number): Quat {
	const h = -radians / 2;
	return multiply(q, { x: Math.sin(h), y: 0, z: 0, w: Math.cos(h) });
}

export interface GuardianWorld {
	/** What it collides with: the run's hull graze (the city). */
	readonly graze: Graze;
	/** That graze's sphere radius: the sphere rides high enough to clear the street. */
	readonly grazeRadius: number;
	/** What it stands on. */
	readonly ground: readonly Box[];
	/** `ground` on a grid (#2999, collision/near), for the few boxes round it. Absent: every box, each time. */
	readonly near?: NearColumns;
	/** The flight model's floor: takeoff hands over no slower. */
	readonly minSpeed: number;
	/**
	 * Space (#905, ./space): no gravity and no ground. The thrusters move it in
	 * three dimensions, along the view's tilt (`look`, radians, up positive),
	 * and the graze stops it every way. Absent: the city's ground and weight.
	 */
	readonly zeroG?: { readonly look: number; readonly tuning: SpaceThrustTuning };
	/**
	 * The street's top (#902, ./floor): the ground probe never starts under
	 * it, so soles unfolded under the road stand on it. Absent: no floor.
	 * A function where the floor is not flat: the tunnel's ramps and road (#671).
	 */
	readonly floor?: Floor;
	/**
	 * The intruders' bodies near it (#953, core/foes/bodies): the legs and the
	 * body slide along them as along a building, and a pod stepping onto it
	 * shoves it aside. Absent: none. Never in space.
	 */
	readonly bodies?: readonly Box[];
}

export interface GuardianStep {
	readonly mode: ModeState;
	readonly craft: FlightState;
	/** A foot came down this step. */
	readonly footfall: boolean;
	/** It landed this step, this fast (m/s down); null otherwise. Thuds above thudSpeed. */
	readonly landed: number | null;
	/** It pushed off on a thruster hop this step (#705): the takeoff's sound and dust. Absent: no. */
	readonly hopped?: true;
}

export function stepGuardian(
	mode: ModeState,
	craft: FlightState,
	intent: InputIntent,
	dtMs: number,
	tuning: GuardianTuning,
	world: GuardianWorld,
	/** The pilot is out on foot (#222, #398): the canopy opens and the legs stand. */
	out = false
): GuardianStep {
	const dt = dtMs / 1000;
	// The two unfoldings run in order: the legs come down (progress) before it
	// stands (#219), and it crouches before the legs fold. Battloid's stand runs
	// on its own clock.
	const toGuardian = mode.form !== 'fighter';
	const rate = dt / tuning.transformSeconds;
	const standRate = dt / tuning.battloid.transformSeconds;
	let progress = mode.progress;
	let stand = mode.stand;
	// Parked (#398): stopped, or the pilot out, a settled Guardian puts its feet
	// down; anything else that moves it (a stick, a turn, boost, a fall) lifts
	// them again. The fold or the stand waits for the legs to come back up.
	const park = stepPark(mode, Math.hypot(craft.speed, mode.side ?? 0), intent, dt, tuning, out);
	// Off its knee (#689) first too, before it crouches back to Guardian.
	const unparking =
		(mode.park > 0 && mode.form !== 'guardian') ||
		((mode.crouch ?? 0) > 0 && mode.form !== 'battloid');
	if (unparking) {
		// Legs first.
	} else if (mode.form === 'battloid' && progress >= 1) stand = Math.min(1, stand + standRate);
	else if (stand > 0) stand = Math.max(0, stand - standRate);
	else progress = clamp(progress + (toGuardian ? rate : -rate), 0, 1);
	const taking = !toGuardian && !unparking;
	// Down on one knee in cover (#689, ./cover), or back up: core/run sets the cover.
	const crouch = stepKneel(mode, dt, tuning.cover);
	// Guardian's numbers, Battloid's eased in as it stands.
	const t = tuningAt(tuning, stand, park, crouch);
	const was = tuningAt(tuning, mode.stand, mode.park, mode.crouch ?? 0);

	// Heading: the turn inputs steer; nothing rolls. With strafing (#657, the
	// default) A/D, the left stick's x and the first thumb's move it sideways
	// instead (core/input/strafe); `?strafe=off`: the yaw and the roll both turn.
	const steer = groundInput(intent);
	const turn = steer.turn * ((t.turnRate * Math.PI) / 180) * dt;
	const psi = heading(craft.orientation) + turn;
	const flat = level(psi);

	// The speed along the heading, and the vertical one.
	let speed = craft.speed;
	let side = mode.side ?? 0;
	let vy = mode.vy;
	const hop = tuning.hop;
	// The change back to Fighter ends the burn (#2681): kept, it would kick the next Guardian up.
	let burn = taking ? 0 : (mode.hop ?? 0);
	let hopped = false;
	const forward = rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });
	if (mode.progress === 0 && toGuardian) {
		// The press, from flight: carry the flight path's climb or dive into vy.
		speed = craft.speed * Math.hypot(forward.x, forward.z);
		vy = craft.speed * forward.y;
	}
	let orientation: Quat;
	const zeroG = world.zeroG;
	if (taking && zeroG) {
		// Back to the fighter in space: it gathers flying speed along the view
		// line and the climb damps out; nothing to climb away from.
		const target = Math.max(world.minSpeed * 1.2, speed);
		speed = approach(speed, target, dtMs, t.transformSeconds / 4);
		vy = approach(vy, 0, dtMs, t.transformSeconds / 4);
		side = approach(side, 0, dtMs, t.transformSeconds / 4);
		orientation = slerp(craft.orientation, pitchUp(flat, zeroG.look), -Math.expm1(-dt / 0.08));
	} else if (taking) {
		// Takeoff: thrust takes over from gravity, it climbs out and gathers speed.
		const target = Math.max(world.minSpeed * 1.2, speed);
		speed = approach(speed, target, dtMs, t.transformSeconds / 4);
		vy = approach(vy, t.takeoffClimb, dtMs, t.transformSeconds / 4);
		side = approach(side, 0, dtMs, t.transformSeconds / 4);
		const lift = ((1 - progress) * t.takeoffPitch * Math.PI) / 180;
		orientation = slerp(craft.orientation, pitchUp(flat, lift), -Math.expm1(-dt / 0.08));
	} else {
		const dash = intent.boost && mode.grounded;
		// The stick (W/S, the pad's and the touch stick's forward) walks it, and
		// nothing else: the throttle is the fighter's and stays where flight
		// left it, so it would walk on its own (#296). Let go and it stands.
		const drive = clamp(-intent.pitch, -1, 1);
		const target = dash ? t.dashSpeed : drive >= 0 ? drive * t.walkSpeed : drive * t.reverseSpeed;
		// Sideways against the heading (#657): its own, slower walk.
		const sideways = steer.strafe * t.strafeSpeed;
		if (zeroG) {
			// Space (#905): the thrusters damp it toward the stick's velocity, in 3D.
			const want = thrustTarget(
				drive,
				steer.strafe,
				intent.boost,
				zeroG.look,
				{ forward: t.walkSpeed, reverse: t.reverseSpeed, strafe: t.strafeSpeed },
				zeroG.tuning
			);
			speed = approach(speed, want.speed, dtMs, zeroG.tuning.response);
			side = approach(side, want.side, dtMs, zeroG.tuning.response);
			vy = approach(vy, want.vy, dtMs, zeroG.tuning.response);
		} else {
			speed = approach(speed, target, dtMs, mode.grounded ? t.groundResponse : t.airResponse);
			side = approach(side, sideways, dtMs, mode.grounded ? t.groundResponse : t.airResponse);
			// The high hop (#2354, ./hop): a Battloid off its feet is heavier.
			const air =
				mode.form === 'battloid' && mode.progress >= 1 && !mode.grounded ? hop?.gravity : undefined;
			// 2.0x gravity (#3022) weighs on a fall. Thrusters that out-lift gravity, and
			// the hop's burn, work against the city's own.
			const lifted = burn > 0 || (intent.boost && t.hoverThrust > t.gravity);
			const weight = mode.grounded || lifted ? 1 : GRAVITY_SCALE;
			vy -= (air ?? t.gravity) * weight * dt;
			if (intent.boost && !mode.grounded) vy += t.hoverThrust * dt;
		}
		// The thruster hop (#705, ./hop): one push from its feet, then the burn.
		if (hop && intent.hop && !out && canHop(mode)) {
			hopped = true;
			vy = Math.max(vy, hop.speed);
			burn = hop.burnSeconds;
		}
		if (hop && burn > 0) {
			vy += hop.thrust * Math.min(dt, burn);
			burn = Math.max(0, burn - dt);
		}
		orientation =
			progress >= 1 && mode.progress >= 1
				? flat
				: slerp(craft.orientation, flat, -Math.expm1(-dt / t.levelSeconds));
	}

	const ahead = rotateVector(flat, { x: 0, y: 0, z: 1 });
	const right = rotateVector(flat, { x: 1, y: 0, z: 0 });
	// Crouching on its feet (#219): the pivot comes down with the legs, so the
	// soles stay on the street rather than the machine dropping onto it.
	const drop = mode.grounded ? Math.max(0, was.footHeight - t.footHeight) : 0;
	const moved: FlightState = {
		orientation,
		speed,
		position: {
			x: craft.position.x + (ahead.x * speed + right.x * side) * dt,
			y: craft.position.y + vy * dt - drop,
			z: craft.position.z + (ahead.z * speed + right.z * side) * dt
		}
	};
	// The graze's sphere rides above a step's height: it stops what the body
	// would hit, and only sideways. Height is the feet's business, so a sphere
	// riding up over an edge never lifts the machine (#252 review).
	const lift = Math.max(0, world.grazeRadius + t.stepUp + 0.3 - t.footHeight);
	// The intruders (#953) before the city: their bodies push the step aside,
	// and the graze's sweep then still stops it at any building beyond.
	if (world.bodies?.length && !zeroG) {
		const p = moved.position;
		const soles = p.y - t.footHeight;
		pushClear(world.bodies, p, soles + t.stepUp, soles + t.footHeight * 2, FOOT_RADIUS);
		const body = p.y + lift;
		pushClear(
			world.bodies,
			p,
			body - world.grazeRadius,
			body + world.grazeRadius,
			world.grazeRadius
		);
	}
	const raise = (s: FlightState): FlightState => ({
		...s,
		position: { ...s.position, y: s.position.y + lift }
	});
	if (zeroG)
		return drift(
			mode,
			craft,
			moved,
			{ progress, stand, vy, side, park, crouch, burn, out },
			dtMs,
			tuning,
			world
		);
	const raised = raise(moved);
	const hit = world.graze(raise(craft), raised, dtMs).state.position;
	const position = { x: hit.x, y: moved.position.y, z: hit.z };
	// Except from above: a ceiling or an overhang pushing the sphere down stops
	// the climb, so hovering or taking off never carries it through (#295).
	if (hit.y < raised.position.y - 1e-6) {
		position.y = hit.y - lift;
		vy = Math.min(vy, 0);
	}
	// Below the sphere, the legs: anything taller than a step stops them.
	const soleBefore = Math.min(craft.position.y - was.footHeight, position.y - t.footHeight);
	walkClear(world, position, soleBefore + t.stepUp, soleBefore + t.footHeight * 2);
	// What could be under, round or over it where it is now (#2999): the whole city without the grid.
	const round = world.near?.(position.x, position.z, LEGS_LOOK) ?? world.ground;

	// The ground under the soles, found from a step's height above where they
	// were or are, whichever is higher: a fall of more than a step's height in
	// one step still finds the surface it passed (#295). Never from under the
	// floor (#902): a press low over the street unfolds the legs under it.
	const sole = position.y - t.footHeight;
	const under =
		world.floor === undefined
			? -Infinity
			: floorAt(world.floor, position.x, position.z, craft.position.y);
	const from = Math.max(sole, craft.position.y - was.footHeight, under);
	const probe = { x: position.x, y: from + t.stepUp, z: position.z };
	let top = probe.y - heightAbove(round, probe);
	// Buried legs (#865, ./headroom): a press low over a roof puts the soles
	// under it, and a probe inside a box finds nothing of it. They stand on
	// what they are in, while its top is under the pivot, never fall through.
	const buried = buriedTop(round, probe, position.y);
	if (buried !== null && buried > top) top = buried;
	let isGrounded = false;
	let landed: number | null = null;
	if (sole <= top && vy <= 0) {
		position.y = top + t.footHeight;
		if (!mode.grounded) landed = -vy;
		vy = 0;
		isGrounded = true;
		// Down on something, the burn is over: it never lifts off again on its own.
		burn = 0;
	}
	// Room for the whole machine (#865): a landing under anything lower than
	// its height, or a machine found inside a solid however it got there, is
	// put on the nearest open ground outside, the street as a rule.
	const height = bodyHeight(t.footHeight);
	const cramped =
		isGrounded &&
		!mode.grounded &&
		roofOver(round, position.x, position.z, top + t.stepUp, top + height) !== null;
	if (cramped || insideAny(round, position)) {
		const floor = isGrounded ? top : position.y - t.footHeight;
		const spot = openSpot(
			world.ground,
			position.x,
			position.z,
			floor,
			t.stepUp,
			height,
			FOOT_RADIUS
		);
		if (spot) {
			position.x = spot.x;
			position.z = spot.z;
			position.y = spot.ground + t.footHeight;
			vy = 0;
			isGrounded = true;
			burn = 0;
		}
	}

	// The walk cycle: stride from distance and from turning on the spot.
	// On its knee (#689) it turns on the spot without a step: the legs hold the kneel.
	const walking = isGrounded && !taking && !(intent.boost && isGrounded) && crouch === 0;
	const pace = Math.hypot(speed, side) + (Math.abs(turn) / dt) * t.turnStride;
	const cadence = walking ? Math.min(pace / t.strideLength, t.maxCadence) : 0;
	const stride = mode.stride + cadence * dt;
	const footfall = walking && pace > 0.5 && Math.floor(stride) > Math.floor(mode.stride);
	const gaitTarget = walking && pace > 0.5 ? 1 : 0;

	return {
		mode: {
			form: mode.form,
			progress,
			stand,
			vy,
			...(side !== 0 || mode.side !== undefined ? { side } : {}),
			grounded: isGrounded,
			stride,
			gait: approach(mode.gait, gaitTarget, dtMs, 0.2),
			park,
			canopy: clamp(mode.canopy + (out ? dt : -dt) / tuning.canopySeconds, 0, 1),
			...(mode.cover !== undefined ? { cover: mode.cover } : {}),
			...(crouch > 0 || mode.crouch !== undefined ? { crouch } : {}),
			...(mode.peekMs !== undefined ? { peekMs: mode.peekMs } : {}),
			...(burn > 0 || mode.hop !== undefined ? { hop: burn } : {}),
			...(mode.reach !== undefined ? { reach: mode.reach } : {}),
			...(mode.grip !== undefined ? { grip: mode.grip } : {}),
			...(mode.carry !== undefined ? { carry: mode.carry } : {}),
			...(mode.threw !== undefined ? { threw: mode.threw } : {})
		},
		craft: { ...moved, position },
		footfall,
		landed,
		...(hopped ? { hopped: true as const } : {})
	};
}

/**
 * The rest of a step in space (#905): the graze stops the body every way, and
 * there is nothing to stand on, land on or walk on.
 */
function drift(
	mode: ModeState,
	craft: FlightState,
	moved: FlightState,
	now: {
		progress: number;
		stand: number;
		vy: number;
		side: number;
		park: number;
		crouch: number;
		burn: number;
		out: boolean;
	},
	dtMs: number,
	tuning: GuardianTuning,
	world: GuardianWorld
): GuardianStep {
	const dt = dtMs / 1000;
	// The hull slides it along; the thrusters' own damping does the rest.
	const { state } = world.graze(craft, moved, dtMs);
	return {
		mode: {
			form: mode.form,
			progress: now.progress,
			stand: now.stand,
			vy: now.vy,
			...(now.side !== 0 || mode.side !== undefined ? { side: now.side } : {}),
			grounded: false,
			stride: mode.stride,
			gait: approach(mode.gait, 0, dtMs, 0.2),
			park: now.park,
			canopy: clamp(mode.canopy + (now.out ? dt : -dt) / tuning.canopySeconds, 0, 1),
			...(mode.cover !== undefined ? { cover: mode.cover } : {}),
			...(now.crouch > 0 || mode.crouch !== undefined ? { crouch: now.crouch } : {}),
			...(mode.peekMs !== undefined ? { peekMs: mode.peekMs } : {}),
			...(now.burn > 0 || mode.hop !== undefined ? { hop: now.burn } : {}),
			...(mode.reach !== undefined ? { reach: mode.reach } : {}),
			...(mode.grip !== undefined ? { grip: mode.grip } : {}),
			...(mode.carry !== undefined ? { carry: mode.carry } : {}),
			...(mode.threw !== undefined ? { threw: mode.threw } : {})
		},
		craft: { ...moved, position: state.position },
		footfall: false,
		landed: null
	};
}

/**
 * Whether Guardian wants its feet planted (#398): it is a settled Guardian on
 * the ground, and either the pilot is out or it is stopped (under `parkSpeed`,
 * no stick, turn or boost held).
 */
export function wantsPark(
	mode: ModeState,
	speed: number,
	intent: InputIntent,
	tuning: GuardianTuning,
	out: boolean
): boolean {
	if (mode.form !== 'guardian' || mode.progress < 1 || mode.stand > 0 || !mode.grounded)
		return false;
	if (out) return true;
	const steer = groundInput(intent);
	const held =
		Math.abs(intent.pitch) > 0.05 ||
		Math.abs(steer.turn) > 0.05 ||
		Math.abs(steer.strafe) > 0.05 ||
		intent.boost;
	return !held && Math.abs(speed) < tuning.parkSpeed;
}

/** The legs' progress into the standing pose after `dt` seconds: down over `parkSeconds`, up over `unparkSeconds`. */
export function stepPark(
	mode: ModeState,
	speed: number,
	intent: InputIntent,
	dt: number,
	tuning: GuardianTuning,
	out: boolean
): number {
	const down = wantsPark(mode, speed, intent, tuning, out);
	return clamp(mode.park + (down ? dt / tuning.parkSeconds : -dt / tuning.unparkSeconds), 0, 1);
}

/** The foot thrusters' glow while it walks, at its fastest (#398); boost takes them to 1. */
export const FOOT_IDLE = 0.22;

/**
 * The thrust the feet's nozzles burn at (#398), 0..1, for the plumes
 * (render/exhaust, group `foot`): a small glow that grows with the walk,
 * the full plume on boost, and nothing parked, with the pilot out, or while
 * the machine is still a fighter (its tail burner is that one's). Eased by the
 * burner itself, so this is a target.
 */
export function footThrust(
	mode: ModeState,
	boost: boolean,
	speed: number,
	out: boolean,
	tuning: GuardianTuning
): number {
	if (out || mode.form === 'fighter') return 0;
	const down = smoothstep(0.9, 1, mode.progress);
	// The hop's burn (#705): the full plume while it lasts.
	if ((mode.hop ?? 0) > 0) return down;
	const walk = clamp(Math.abs(speed) / tuning.walkSpeed, 0, 1) * FOOT_IDLE;
	return (boost ? 1 : walk) * down * (1 - mode.park);
}

/**
 * The thrust the two upper nozzles burn at (#2245), 0..1, for the plumes
 * (render/exhaust/upper): the FAST pack's rear-facing boosters on Guardian's
 * back fire while the stick drives it forward in the air, as hard as the stick
 * is pushed, and go out the moment it is let go, coasting or not. The feet
 * (footThrust) keep showing the lift either way. Dark on the ground (the walk
 * is the feet's), as a fighter (its tail burner is that one's), in Battloid,
 * and with the pilot out. Render only: `intent` is the step's input record
 * (core/net InputRecord `stick`), read, never changed; eased by the burner.
 */
export function upperThrust(
	mode: ModeState | null,
	intent: Pick<InputIntent, 'pitch'> | null,
	out: boolean
): number {
	if (!mode || !intent || out || mode.form === 'fighter' || mode.grounded) return 0;
	// Forward on the stick, as the step reads it (W, the stick's forward: -pitch).
	const drive = clamp(-intent.pitch, 0, 1);
	if (drive <= 0) return 0;
	return drive * smoothstep(0.9, 1, mode.progress) * (1 - mode.stand);
}

/** How far (m) the legs reach out from the pivot, seen from above. */
export const FOOT_RADIUS = 3.5;

/** How far (m) from the pivot the legs' boxes are looked for on the grid (#2999): their reach, and room for the shoves below. */
const LEGS_LOOK = 20;

/**
 * `footWalls` over the boxes near `p` (#2999), ending exactly where one over
 * them all does: the boxes keep their order, and in the rare step whose shoves
 * add up to more than the look left room for, it starts over on every box.
 */
function walkClear(
	world: GuardianWorld,
	p: { x: number; z: number },
	above: number,
	below: number
): void {
	if (world.near) {
		const { x, z } = p;
		const shoved = footWalls(world.near(x, z, LEGS_LOOK), p, above, below);
		if (shoved <= LEGS_LOOK - FOOT_RADIUS) return;
		p.x = x;
		p.z = z;
	}
	footWalls(world.ground, p, above, below);
}

/**
 * Pushes `p` sideways out of every box that stands taller than `above` and
 * starts below `below` (the legs' span), by the legs' reach: out along the
 * shallower side, or an angled corner's face (#3353), so it slides along a wall
 * rather than sticking.
 * Returns how far its shoves add up to, m.
 */
function footWalls(
	boxes: readonly Box[],
	p: { x: number; z: number },
	above: number,
	below: number
): number {
	let shoved = 0;
	for (const b of boxes) {
		// Worked out once a box (#795, collision/reach): the same numbers.
		const r = reachOf(b);
		// A slanted roof (#793, upright): its top where the legs meet it, not its box's.
		const top = b.slope
			? b.center.y + localTop(b, p.x - b.center.x, p.z - b.center.z)
			: b.center.y + r.y;
		if (top <= above || b.center.y - r.y >= below) continue;
		const dx = p.x - b.center.x;
		const dz = p.z - b.center.z;
		const ox = r.x + FOOT_RADIUS - Math.abs(dx);
		const oz = r.z + FOOT_RADIUS - Math.abs(dz);
		if (ox <= 0 || oz <= 0) continue;
		// An angled corner (#3353): its face stands across the square one, as far off as a wall.
		const cut = r.yaw ? chamferCut(b) : 0;
		const od = cut > 0 ? (ox + oz - cut) * Math.SQRT1_2 - FOOT_RADIUS * (Math.SQRT2 - 1) : Infinity;
		if (od <= 0) continue;
		// Legs deeper in than their own reach did not walk into it this step:
		// they are inside it, which is the ground's business, never a shove
		// across a whole slab and out of the hold (#295).
		const least = Math.min(ox, oz, od);
		if (least > 2 * FOOT_RADIUS) continue;
		if (od === least) {
			p.x += Math.sign(dx || 1) * od * Math.SQRT1_2;
			p.z += Math.sign(dz || 1) * od * Math.SQRT1_2;
		} else if (ox < oz) p.x += Math.sign(dx || 1) * ox;
		else p.z += Math.sign(dz || 1) * oz;
		shoved += least;
	}
	return shoved;
}

export interface Gait {
	/** Each leg's swing about its hip, radians; positive carries the foot forward. */
	readonly right: number;
	readonly left: number;
	/** The body's drop (m, negative down) onto the footfall. */
	readonly bob: number;
}

/**
 * The legs and body for the walk cycle's phase. A footfall lands on each whole
 * stride, legs at full spread and the body at its lowest; mid-stride the legs
 * pass and the body rides highest.
 */
export function gait(mode: ModeState, tuning: GuardianTuning): Gait {
	// Feet planted (#398): the walk gives way to the stance.
	const g = mode.gait * (1 - mode.park);
	if (g === 0) return { right: 0, left: 0, bob: 0 };
	const t = tuningAt(tuning, mode.stand);
	const phase = Math.PI * mode.stride;
	const right = t.swing * g * Math.cos(phase);
	return {
		right,
		left: -right,
		bob: t.bob * g * (Math.abs(Math.sin(phase)) - 1)
	};
}
