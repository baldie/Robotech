/**
 * On foot (#222): the pilot out of the Veritech in Macross City, at human
 * scale, moved with shooter controls. W/S/A/D (the left stick, the left thumb)
 * run relative to where the camera looks; the mouse (the right stick, the
 * right thumb) turns the look. The body turns to face the look as it moves
 * (#657), so A/D strafe; nothing rolls: no roll on foot, by the issue.
 *
 * The pilot is an upright cylinder against the city's boxes: walls, cars,
 * terraces, stairs and the floors, walls and stairs of a building's inside
 * (core/city/interior), which stand in for its solid shell once the pilot is
 * at its door (./world). A ledge up to `stepUp` is stepped onto; the ground is
 * found from a step above where the feet were or are, whichever is higher, so
 * a fall never passes through a floor.
 *
 * Engine-free and on the run's fixed steps. Every number in `PILOT` is a taste
 * guess (pacing, ship-and-log, Taste.md): quick and light after the machine.
 *
 * The feel (#1008, David: "the feel of GoldSrc / Quake III"): Quake's
 * friction and capped acceleration on the ground, its momentum and small air
 * acceleration in the air (strafe-jumping and chained hops gain speed, as
 * there, by David's word), gravity 20 and a jump buffer. Scale: 1 Quake unit
 * = 1 inch = 0.0254 m, so 320 u/s is 8.13 m/s, 800 u/s² is 20.3 m/s².
 * The feel is standard since #1082 (David kept it). At speed the move is cut into substeps no longer than half the radius, so a fast pilot
 * never skips through a thin wall (`pushClear` is an overlap test).
 */
import { outOfCut } from '../collision/cuts';
import { chamferCut, localTop, nearestOnPlan, type Box } from '../collision/proxy';
import { floorBelow } from '../collision/floor';
import { approach, clamp, rotateVector, type Quat, type Vec3 } from '../math';
import { stepBrake, stepRound } from './footPoses';
import { jobOn, type HandJob } from './handJobs';
import { landingOf, reactionOn, reactTo, type Reaction } from './reactions';
import { SCOPE_WALK, scoping, stepSuitRadar, type SuitRadar } from './suitRadar';
import { drawnTo, tossedIntent, tossedOn, type Tossed } from './tossed';
import { rollKeeps, tumbleOn, type Tumble } from './tumble';

/**
 * The slide off the Cyclone (#4042, drive/bail): the bike's speed taken off by
 * `brake` (m/s²), so a faster one slides further: 1 m at 8 m/s, 19 m at 34,
 * about 50 flat out. Under `until` (m/s) they stand. Pacing guesses.
 */
export const SLIDE = { brake: 30, until: 1 } as const;

export interface PilotTuning {
	/** Metres, feet to the top of the helmet. */
	height: number;
	/**
	 * Metres the body needs over the feet to pass under something. Less than
	 * the height: the stair cores' half landings have 1.67 m under the flight
	 * above (core/city/interior), and the helmet may brush it.
	 */
	headroom: number;
	/** Metres: the body's radius against walls. */
	radius: number;
	/** Run speed (m/s) with the stick full forward. */
	jog: number;
	/** Shift, the pad's A, the thumb pushed past its gate. */
	sprint: number;
	/** Quake (#1008): the push toward the stick, per second, times the wished speed (pm_accelerate). */
	accelerate: number;
	/** Quake (#1008): the air's push, the same way (pm_airaccelerate). */
	airAccelerate: number;
	/**
	 * Loose horizontal speed cap in the air (m/s, #4573): air acceleration may
	 * carry speed up to this, never past it, while preserving any higher speed
	 * already carried into the air (e.g. from a Cyclone skid). Absent on foot,
	 * where strafe-jumping stays uncapped (#1008).
	 */
	airCap?: number;
	/** Quake (#1008): ground friction, per second (pm_friction). */
	friction: number;
	/** Quake (#1008): under this speed (m/s) friction takes off a fixed amount, so it stops dead (pm_stopspeed). */
	stopSpeed: number;
	/** Seconds a jump pressed in the air is kept for the landing (#1008); 0 for none. */
	jumpBuffer: number;
	/** Radians a second the body turns to face the way it runs (or the look, `faceLook`). */
	turnRate: number;
	/**
	 * Strafing (#657): moving, the body turns to face the look, so the sideways
	 * keys and stick side-step and S backs off (pilotRig steps each way). False
	 * (`?strafe=off`): it turns to face the way it runs, as before.
	 */
	faceLook: boolean;
	/** Standing, a look past the neck's reach turns the body round to it (#4080). Absent or false: it stays as it
	 * stood. On for a pilot on foot only (net/cityRules): the Cyclone's armour copies `PILOT` and turns its own way. */
	stepRound?: boolean;
	/** A ledge this high (m) is stepped onto rather than walked into. */
	stepUp: number;
	/** Down a step this deep (m) it keeps its feet rather than falling. */
	stepDown: number;
	/**
	 * A drop deeper than this (m) is an edge it stops at, as a person would at
	 * a roof's edge: nobody strands themselves off the roof the machine is on.
	 * A kerb, a stair or a terrace's step is far less.
	 */
	ledge: number;
	gravity: number;
	/** The look's pitch limits, radians: down, then up. */
	pitchMin: number;
	pitchMax: number;
	/** Metres per footfall at a jog: the run cycle's length. */
	strideLength: number;
	/**
	 * Metres per footfall at the slowest walk (#541): the stride grows with the
	 * pace to `strideLength` at a jog, so a slow walk takes short steps rather
	 * than a jog's long ones slowly. pilotRig's stand matches it.
	 */
	walkStrideLength: number;
	/** Metres per footfall at a sprint (#3303), longer than a jog's. Absent: a jog's. */
	sprintStrideLength?: number;
	/** m/s up at the jump's push (#416): about a metre's hop. */
	jumpSpeed: number;
	/** Metres, feet to the top of the helmet, crouched (#416). */
	crouchHeight: number;
	/** Run speed (m/s) crouched: no sprinting. */
	crouchSpeed: number;
	/** Seconds to go down or come back up. */
	crouchTime: number;
	/**
	 * Metres per footfall crouched (#521): short, quick steps, the cycle
	 * running faster per metre so the planted foot keeps pace with the ground.
	 * pilotRig's crouch-walk swings its legs to match (pilotRig.test.ts).
	 */
	crouchStrideLength: number;
	/** A landing this fast (m/s down) or harder is heard as one (#416 footsteps). */
	landSpeed: number;
	/** A landing this fast (m/s down) is heard at its heaviest (core/audio/steps LANDING_FULL is the old 8). */
	landFull: number;
}

export const PILOT: PilotTuning = {
	height: 1.75,
	headroom: 1.6,
	radius: 0.3,
	jog: 5.2,
	sprint: 8.5,
	accelerate: 10,
	airAccelerate: 1,
	friction: 6,
	stopSpeed: 2.5,
	jumpBuffer: 0.1,
	turnRate: 12,
	faceLook: true,
	stepUp: 0.45,
	stepDown: 0.5,
	ledge: 2,
	gravity: 20,
	pitchMin: -1.38,
	pitchMax: 1.38,
	strideLength: 1.5,
	walkStrideLength: 0.6,
	jumpSpeed: 6.8,
	crouchHeight: 1.15,
	crouchSpeed: 2.2,
	crouchTime: 0.12,
	crouchStrideLength: 0.6,
	landSpeed: 4.4,
	landFull: 12
};

/**
 * The jump's push (m/s) the rig's air pose is drawn for (render/city/footStage):
 * the jump before #1008, so a Quake hop's rise is read on that scale.
 */
export const POSE_JUMP = 4.6;

/** No substep moves the pilot further than this share of its radius (#1008). */
export const SUBSTEP_RADII = 0.5;
/** Substeps in one step at most: a hundred times a sprint is still safe. */
const MAX_SUBSTEPS = 128;

/** How far (m) a stick held into a wall takes the body into it before it is pushed out again. */
const LEANS = 0.02;

/** What a step of on-foot input asks for (input/foot). */
export interface FootIntent {
	/** -1 back .. 1 forward, along the look. */
	forward: number;
	/** -1 left .. 1 right, across it. */
	right: number;
	/** Radians to turn the look this step, positive to the right. */
	turn: number;
	/** Radians to tilt the look this step, positive up. */
	tilt: number;
	sprint: boolean;
	/** A jump's press this step (#416), consumed; absent reads as none. */
	jump?: boolean;
	/** Jump held this step (#3596): Cyclone armour's back thrusters keep pushing up while held. Absent reads as not held. */
	up?: boolean;
	/** Crouch held (#416); absent reads as standing. */
	crouch?: boolean;
	/** A use press this step (#577), consumed: a lift's button under the reticle. Absent reads as none. */
	use?: boolean;
	/**
	 * The suit's radar button held this step (#1158, ./suitRadar): the use
	 * press's keys and buttons, latched so a click between steps counts. The
	 * press edge is found in the step against the pilot's record. Absent reads
	 * as not held.
	 */
	radar?: boolean;
	/**
	 * The Accelerate button held (#3294): Guardian's thruster button (`KEYS.boost`,
	 * `PAD.boost`), or the phone's own. Only what the pilot drives reads it
	 * (drive/drive `pedals`); apart from `sprint`, which a thumb pushed far also
	 * says. Absent reads as not held.
	 */
	gas?: boolean;
}

export const STAND_STILL: FootIntent = { forward: 0, right: 0, turn: 0, tilt: 0, sprint: false };

export interface Pilot {
	/** The soles, on the ground when grounded. */
	readonly position: Vec3;
	/** The body's heading (radians, as guardian `level`: 0 faces +z, turning toward +x). */
	readonly facing: number;
	/** The look's heading and pitch (up positive): the camera's. */
	readonly yaw: number;
	readonly pitch: number;
	/** Ground velocity, m/s. */
	readonly vx: number;
	readonly vz: number;
	readonly vy: number;
	readonly grounded: boolean;
	/** Footfalls so far, fractional: the run cycle's phase. */
	readonly stride: number;
	/** 0 standing .. 1 at a jog and over: how much the legs run. */
	readonly gait: number;
	/** 0 standing .. 1 crouched (#416), eased; absent reads as standing. */
	readonly crouch?: number;
	/**
	 * Sliding to a stop off the Cyclone (#4042, `SLIDE`): low, one hand on the
	 * ground, free to look and shoot and nothing else until it is over. Absent: not.
	 */
	readonly slide?: true;
	/** In something's hands, thrown by it, or down from that (#4073, ./tossed). Absent: none of it. */
	readonly tossed?: Tossed;
	/** Thrown off the Cyclone, in a tuck and roll (#4093, ./tumble). Absent: not. */
	readonly tumble?: Tumble;
	/**
	 * Braking from a sprint let go (#4080, ./footPoses `BRAKE`): ms into it. Said
	 * for the pose alone: nothing the pilot does reads it. Absent: not.
	 */
	readonly brake?: number;
	/** Stepping round on the spot to face the look (#4080, ./footPoses `LOOK_ROUND`): ms into it. Absent: not. */
	readonly turning?: number;
	/** What their body does for a claw, a window, a big drop or a blast (#4082, ./reactions): for the pose alone. Absent: nothing. */
	readonly reaction?: Reaction;
	/** What their hands are at, and how far into it (#4083, ./handJobs): for the pose alone. Absent: nothing. */
	readonly job?: HandJob;
	/** Seconds left on a jump pressed in the air (#1008); absent reads as none. */
	readonly jumpBuffer?: number;
	/**
	 * In the air (#1127): the highest the soles have been since they last
	 * stood on something, so a landing knows how far it fell. Absent on its
	 * feet, and absent reads as where the soles are now.
	 */
	readonly fallFrom?: number;
	/** The suit's radar button (#1158, ./suitRadar): absent until first pressed. */
	readonly radar?: SuitRadar;
}

export function createPilot(position: Vec3, facing: number): Pilot {
	return {
		position: { ...position },
		facing,
		yaw: facing,
		pitch: -0.12,
		vx: 0,
		vz: 0,
		vy: 0,
		grounded: true,
		stride: 0,
		gait: 0
	};
}

/** The unit vector ahead at heading `psi`, flat. */
export const ahead = (psi: number) => ({ x: Math.sin(psi), z: Math.cos(psi) });
/** And to its right. */
export const rightOf = (psi: number) => ({ x: Math.cos(psi), z: -Math.sin(psi) });

/** The shortest signed turn from `a` to `b`, radians. */
export function turnBetween(a: number, b: number): number {
	let d = (b - a) % (2 * Math.PI);
	if (d > Math.PI) d -= 2 * Math.PI;
	if (d < -Math.PI) d += 2 * Math.PI;
	return d;
}

/** Into a wall slower than this (m/s) is walking against it: the push of a step or two, no bump. */
export const BUMP = 2;

export interface PilotStep {
	readonly pilot: Pilot;
	/** A foot came down this step. */
	readonly footfall: boolean;
	/** It landed this step from a jump or a fall, this fast (m/s down); null otherwise (#416). */
	readonly landed?: number | null;
	/**
	 * It ran into something this step, this fast (m/s into its face, `BUMP` and
	 * over); null otherwise (#3466). One that only just reached it is stopped by
	 * the next step, and says so on both.
	 */
	readonly bump?: number | null;
	/** It jumped this step (#416). */
	readonly jumped?: boolean;
	/**
	 * It came down onto something this step from the air (#1127): metres from
	 * the highest point since it last stood on something down to where it
	 * stands now, however softly. Null otherwise. Walking down a stair or a
	 * ramp keeps its feet and is never a fall.
	 */
	readonly fell?: number | null;
}

/**
 * One step. `boxes` is everything the pilot could touch here (./world near,
 * plus the parked machine): walls stop it below the head and above a step,
 * tops under it are the ground.
 */
export function stepPilot(
	pilot: Pilot,
	intent: FootIntent,
	dtMs: number,
	tuning: PilotTuning,
	boxes: readonly Box[]
): PilotStep {
	const dt = dtMs / 1000;
	// In something's hands, or down from them (#4073): the look theirs, and nothing else.
	const { tossed } = pilot;
	if (tossed) intent = tossedIntent(intent, tossed);
	// In a tuck and roll off the Cyclone (#4093): the same, and low all through it.
	const { tumble } = pilot;
	if (tumble) intent = { ...tossedIntent(intent, LOW), crouch: true };
	// The suit's radar held (#1236, ./suitRadar): a slow walk and a slow turn,
	// no sprint, jump or crouch, from the step the press is made to the step
	// it is let go.
	const radar = withRadar(pilot, intent, dtMs);
	const scoped = scoping(radar.radar);
	if (scoped) intent = scopeIntent(intent, dt);
	// The slide (#4042): down low, the look theirs, the way it goes and its end not.
	if (pilot.slide)
		intent = { ...intent, forward: 0, right: 0, sprint: false, jump: false, crouch: true };
	const yaw = pilot.yaw + intent.turn;
	const pitch = clamp(pilot.pitch + intent.tilt, tuning.pitchMin, tuning.pitchMax);
	if (tossed?.how === 'held') {
		const position = drawnTo(pilot.position, tossed.at ?? pilot.position, dt);
		const crouch = approach(pilot.crouch ?? 0, 0, dtMs, tuning.crouchTime / 3);
		return {
			pilot: {
				...{ position, facing: pilot.facing, yaw: wrap(yaw), pitch, vx: 0, vz: 0, vy: 0 },
				...{ grounded: false, stride: pilot.stride, crouch, fallFrom: position.y },
				gait: approach(pilot.gait, 0.3, dtMs, 0.12),
				tossed: tossedOn(tossed, false, dtMs)!,
				...radar
			},
			footfall: false
		};
	}
	/** Along the ground on their side, slowed as the slide off the Cyclone is. */
	const slides = !!pilot.slide || tossed?.how === 'down';

	// The stick, along the look: a diagonal is no faster than straight on.
	let fwd = clamp(intent.forward, -1, 1);
	let side = clamp(intent.right, -1, 1);
	const push = Math.hypot(fwd, side);
	if (push > 1) {
		fwd /= push;
		side /= push;
	}
	// Crouched (#416): down over crouchTime, slow, and no sprint. Let go (or
	// the radar held, the beacon's plant over), it comes up only as far as
	// the boxes over it let it (#1679): under a low landing it stays down.
	const was = pilot.crouch ?? 0;
	const eased = approach(was, intent.crouch ? 1 : 0, dtMs, tuning.crouchTime / 3);
	const crouch = intent.crouch
		? eased
		: Math.max(eased, Math.min(was, lowestCrouch(pilot, was, tuning, boxes)));
	const upright = intent.sprint ? tuning.sprint : tuning.jog;
	const crouched = upright + (Math.min(upright, tuning.crouchSpeed) - upright) * crouch;
	const speed = scoped ? Math.min(crouched, SCOPE_WALK.speed) : crouched;
	const f = ahead(yaw);
	const r = rightOf(yaw);
	const wantX = (f.x * fwd + r.x * side) * speed;
	const wantZ = (f.z * fwd + r.z * side) * speed;

	// The jump (#416): only from its feet, one push. Pressed in the air, it is
	// kept for `jumpBuffer` and fires on the first step on its feet (#1008).
	const pressed = !!intent.jump;
	const kept = pressed
		? tuning.jumpBuffer
		: pilot.slide || tossed || tumble
			? 0
			: (pilot.jumpBuffer ?? 0);
	// A jump kept from before the radar's press is dropped (#1236).
	const jumped = !scoped && pilot.grounded && (pressed || kept > 1e-9);
	const jumpBuffer = jumped || scoped ? 0 : pressed ? kept : Math.max(0, kept - dt);

	// Quake's (#1008): friction on the ground, then a capped push toward the
	// stick. Jumping this step counts as the air, so a hop keeps its speed.
	let vx = pilot.vx;
	let vz = pilot.vz;
	const air = !pilot.grounded || jumped;
	if (!air)
		({ vx, vz } = tumble
			? rolling(vx, vz, dt)
			: slides
				? sliding(vx, vz, dt)
				: friction(vx, vz, dt, tuning));
	const beforeAir = air && tuning.airCap !== undefined ? Math.hypot(vx, vz) : 0;
	({ vx, vz } = accelerate(
		vx,
		vz,
		wantX,
		wantZ,
		(air ? tuning.airAccelerate : tuning.accelerate) * dt
	));
	if (air && tuning.airCap !== undefined) {
		const limit = Math.max(tuning.airCap, beforeAir);
		const now = Math.hypot(vx, vz);
		if (now > limit) {
			vx *= limit / now;
			vz *= limit / now;
		}
	}

	// The body turns to face the look as it moves (#657), or with `?strafe=off`
	// the way it is told to run.
	let facing = pilot.facing;
	// Sliding, always: the gun hand is up along the look.
	if (Math.min(1, push) > 0.1 || pilot.slide) {
		const toward = tuning.faceLook || pilot.slide ? yaw : Math.atan2(wantX, wantZ);
		const gap = turnBetween(facing, toward);
		const most = tuning.turnRate * dt;
		facing += clamp(gap, -most, most);
	}
	// On its feet with nothing pressed (#4080, ./footPoses): a look past the
	// neck's reach turns the body round to it, and a sprint let go is braked.
	const idle = push <= 0.1 && !air && !scoped && !intent.crouch && !pilot.slide && !tossed;
	const round =
		idle && crouch < 0.1 && tuning.faceLook && tuning.stepRound
			? stepRound(turnBetween(facing, yaw), pilot.turning, dtMs)
			: { by: 0 };
	facing += round.by;
	// Run up to by their own legs, not knocked to it.
	const ran = pilot.gait > 0.9 ? Math.hypot(pilot.vx, pilot.vz) : 0;
	const brake = stepBrake(pilot.brake, idle, ran, dtMs);

	// The move, cut so no piece goes further than half the radius on plan, or
	// half a step up or down (#1008): a fast pilot meets a thin wall in some
	// piece rather than passing it, and a hard fall finds the floor as ground
	// before it is deep enough in to be taken for a wall.
	const reach = Math.hypot(vx, vz) * dt;
	const vy0 = jumped ? tuning.jumpSpeed : pilot.vy;
	const drop = (Math.abs(vy0) + tuning.gravity * dt) * dt;
	const pieces = Math.min(
		MAX_SUBSTEPS,
		Math.max(
			1,
			Math.ceil(reach / (tuning.radius * SUBSTEP_RADII) - 1e-9),
			Math.ceil(drop / (tuning.stepUp * SUBSTEP_RADII) - 1e-9)
		)
	);
	const h = dt / pieces;
	const start = pilot.position;
	const body = { position: { ...start }, vy: pilot.vy, grounded: pilot.grounded, into: 0 };
	let landed: number | null = null;
	// The fall (#1127): the highest point since it last stood on something,
	// to where it comes down. Something it lands on part way breaks the fall.
	let peak = pilot.grounded ? start.y : Math.max(start.y, pilot.fallFrom ?? start.y);
	let fell: number | null = null;
	for (let i = 0; i < pieces; i++) {
		const air = !body.grounded;
		const hard = moveBody(body, vx, vz, h, i === 0 && jumped, crouch, tuning, boxes);
		landed ??= hard;
		if (body.grounded) {
			if (air) fell = Math.max(fell ?? 0, peak - body.position.y);
			peak = body.position.y;
		} else peak = Math.max(peak, body.position.y);
	}
	const { position, grounded } = body;
	const vy = body.vy;
	// What the walls took off the run is gone from the speed too, so it never
	// pushes on. What a wall's push-out added is never speed (#1679): the
	// carried speed is the move's direction at no more than the run's speed,
	// or one step's shove out of a box would slide on for metres.
	if (dt > 0) {
		const run = Math.hypot(vx, vz);
		vx = (position.x - start.x) / dt;
		vz = (position.z - start.z) / dt;
		const moved = Math.hypot(vx, vz);
		if (moved > run + 1e-9) {
			vx *= run / moved;
			vz *= run / moved;
		}
	}

	// Its speed gone, to the ground or to a wall, the slide is over (#4042).
	const slide = !!pilot.slide && (!grounded || Math.hypot(vx, vz) >= SLIDE.until);
	if (pilot.slide && !slide) vx = vz = 0;
	// Nobody runs who slides or rolls: no stride, no footfall.
	const pace = slides || tumble ? 0 : Math.hypot(vx, vz);
	const rolls = tumble && tumbleOn(tumble, grounded, Math.hypot(vx, vz), reach / dt, dtMs);
	const next = tossed && tossedOn(tossed, grounded, dtMs);
	const gaitTarget = grounded ? Math.min(1, pace / tuning.jog) : 0.3;
	const gait = approach(pilot.gait, gaitTarget, dtMs, 0.12);
	// Over the stride the rig is stepping at this gait, so the planted foot keeps pace (#541).
	// Quake's start (#1008) is at speed before the gait has eased up: the
	// cycle counts the stride of the pace it is at, or the feet would spin.
	// Over a jog it lengthens on with the pace, where the tuning has it (#3303).
	const strideGait = Math.max(gait, gaitTarget, grounded ? pace / tuning.jog : 0);
	const cadence = grounded ? pace / strideLengthAt(crouch, tuning, strideGait) : 0;
	const stride = pilot.stride + cadence * dt;
	// For the pose alone (#4082): a big drop's crouch, over once a direction is pressed.
	const pushes = push > 0.1;
	const aged = reactionOn(pilot.reaction, grounded, pushes, dtMs);
	const lands = slides || tossed || tumble ? undefined : landingOf(fell, pushes);
	const reaction = lands ? reactTo(aged, lands) : aged;
	// ...and what the hands are at (#4083).
	const job = jobOn(pilot.job, grounded, pushes, dtMs);
	const footfall = grounded && pace > 0.5 && Math.floor(stride) > Math.floor(pilot.stride);
	return {
		pilot: {
			position,
			facing: wrap(facing),
			yaw: wrap(yaw),
			pitch,
			vx,
			vz,
			vy,
			grounded,
			stride,
			gait,
			crouch,
			...(slide ? { slide: true as const } : {}),
			...(next ? { tossed: next } : {}),
			...(rolls ? { tumble: rolls } : {}),
			...(brake === undefined ? {} : { brake }),
			...(reaction ? { reaction } : {}),
			...(job ? { job } : {}),
			...(round.turning === undefined ? {} : { turning: round.turning }),
			...(jumpBuffer > 0 ? { jumpBuffer } : {}),
			...(grounded ? {} : { fallFrom: peak }),
			...radar
		},
		footfall,
		landed,
		bump: body.into >= BUMP ? body.into : null,
		jumped,
		fell
	};
}

/**
 * Quake's ground friction (#1008, PM_Friction): above `stopSpeed` the speed
 * decays at `friction` a second; under it a fixed amount goes, so it stops dead.
 */
function friction(vx: number, vz: number, dt: number, t: PilotTuning) {
	const speed = Math.hypot(vx, vz);
	if (speed < 1e-9) return { vx: 0, vz: 0 };
	const k = Math.max(0, speed - Math.max(speed, t.stopSpeed) * t.friction * dt) / speed;
	return { vx: vx * k, vz: vz * k };
}

/** What a tumble has of the hands (#4093): what somebody dropped has. */
const LOW: Tossed = { how: 'dropped', ms: 0 };

/** A roll along the ground (#4093, ./tumble), one step of it. */
function rolling(vx: number, vz: number, dt: number) {
	const k = rollKeeps(dt);
	return { vx: vx * k, vz: vz * k };
}

/** The slide's drag (#4042, `SLIDE`), one step of it. */
function sliding(vx: number, vz: number, dt: number) {
	const speed = Math.hypot(vx, vz);
	const k = speed > 1e-9 ? Math.max(0, speed - SLIDE.brake * dt) / speed : 0;
	return { vx: vx * k, vz: vz * k };
}

/**
 * Quake's accelerate (#1008, PM_Accelerate): push along the wished direction
 * by `rate` times the wished speed, never past the wished speed *along that
 * direction*. Only the projection is capped, not the length: held across the
 * velocity, it gains speed (the strafe-jump, kept by David's word).
 */
function accelerate(vx: number, vz: number, wantX: number, wantZ: number, rate: number) {
	const wish = Math.hypot(wantX, wantZ);
	if (wish < 1e-9) return { vx, vz };
	const dx = wantX / wish;
	const dz = wantZ / wish;
	const add = wish - (vx * dx + vz * dz);
	if (add <= 0) return { vx, vz };
	const push = Math.min(add, rate * wish);
	return { vx: vx + dx * push, vz: vz + dz * push };
}

/**
 * One piece of a step's move (#1008): gravity, the walls, the ground, the
 * edge and the landing, over `h` seconds at (vx, vz). `body` is moved in
 * place; returns the landing speed if it came down in this piece.
 */
function moveBody(
	body: {
		position: { x: number; y: number; z: number };
		vy: number;
		grounded: boolean;
		/** The fastest it has gone into a wall this step (m/s). */
		into: number;
	},
	vx: number,
	vz: number,
	h: number,
	jumped: boolean,
	crouch: number,
	tuning: PilotTuning,
	boxes: readonly Box[]
): number | null {
	const was = { ...body.position };
	let vy = jumped ? tuning.jumpSpeed : body.vy;
	// Half the step's gravity before the move and half after: the arc is
	// the same at any step rate (#1008, as both references).
	const dy = vy * h - 0.5 * tuning.gravity * h * h;
	vy -= tuning.gravity * h;
	const position = body.position;
	position.x = was.x + vx * h;
	position.y = was.y + dy;
	position.z = was.z + vz * h;

	// A ceiling (#1137): rising, the head stops under anything it was below,
	// rather than the walls' push taking it for a wall and shoving the body
	// out sideways (through a tram car's side, at a jump's top).
	if (dy > 0) {
		const head = headroomAt(crouch, tuning);
		// A wall it only leans on as it rises (#3299) is not over it: the push below takes it off that.
		const reach = tuning.radius - LEANS;
		const under = ceilingOver(boxes, position, was.y + head, position.y + head, reach);
		if (under !== null) {
			position.y = Math.max(was.y, under - head);
			vy = Math.min(vy, 0);
		}
	}

	// Walls: anything between a step's height and the head, pushed out sideways.
	const [wantX, wantZ] = [position.x, position.z];
	pushClear(
		boxes,
		position,
		Math.min(was.y, position.y) + tuning.stepUp,
		position.y + headroomAt(crouch, tuning),
		tuning.radius
	);
	const [outX, outZ] = [position.x - wantX, position.z - wantZ];
	const out = Math.hypot(outX, outZ);
	if (out > 1e-6) body.into = Math.max(body.into, -(vx * outX + vz * outZ) / out);

	// The ground, found from a step above where the feet were or are.
	// The one floor query (#1039, collision/floor), as the glass's shards land on.
	const groundAt = (x: number, z: number) =>
		floorBelow(boxes, x, Math.max(position.y, was.y) + tuning.stepUp, z);
	let top = groundAt(position.x, position.z);
	// An edge: on its feet, it goes no further than a drop it would not jump
	// down. It slides along the edge on whichever axis keeps it up, or stops.
	// Not off a broken window's sill (#4506): it climbed up there to go through.
	if (body.grounded && !jumped && was.y - top > tuning.ledge && !onSill(boxes, was)) {
		const along = [
			{ x: position.x, z: was.z },
			{ x: was.x, z: position.z }
		].find((p) => was.y - groundAt(p.x, p.z) <= tuning.ledge) ?? { x: was.x, z: was.z };
		position.x = along.x;
		position.z = along.z;
		position.y = was.y;
		vy = 0;
		top = groundAt(position.x, position.z);
	}
	let landed: number | null = null;
	const wasGrounded = body.grounded;
	body.grounded = false;
	if (vy <= 0 && (position.y <= top || (wasGrounded && was.y - top <= tuning.stepDown))) {
		if (!wasGrounded && -vy >= tuning.landSpeed) landed = -vy;
		position.y = top;
		vy = 0;
		body.grounded = true;
	}
	body.vy = vy;
	return landed;
}

/** Whether soles at `p` stand on a broken window's sill (`Box.sill`, #4506). */
const onSill = (boxes: readonly Box[], p: Vec3): boolean =>
	boxes.some((b) => b.sill && Math.abs(floorBelow([b], p.x, p.y + 1e-6, p.z) - p.y) < 1e-3);

/**
 * One step standing in a moving lift car (#634): on its floor at `y`, where
 * they stood, still. The look turns; nothing else in the intent counts, so
 * the pilot cannot walk out of the car or jump through its ceiling while it moves.
 */
export function ridePilot(
	pilot: Pilot,
	intent: FootIntent,
	y: number,
	dtMs: number,
	tuning: PilotTuning,
	taken = false
): Pilot {
	return {
		position: { x: pilot.position.x, y, z: pilot.position.z },
		facing: pilot.facing,
		yaw: wrap(pilot.yaw + intent.turn),
		pitch: clamp(pilot.pitch + intent.tilt, tuning.pitchMin, tuning.pitchMax),
		vx: 0,
		vz: 0,
		vy: 0,
		grounded: true,
		stride: pilot.stride,
		gait: approach(pilot.gait, 0, dtMs, 0.12),
		crouch: approach(pilot.crouch ?? 0, 0, dtMs, tuning.crouchTime / 3),
		...withRadar(pilot, intent, dtMs, taken)
	};
}

/**
 * The intent while the suit's radar is held (#1236): the look turned no
 * faster than `SCOPE_WALK.turnRate`, and no sprint, jump or crouch. The stick
 * is kept; the step caps the speed it asks for.
 */
export function scopeIntent(intent: FootIntent, dt: number): FootIntent {
	const most = SCOPE_WALK.turnRate * Math.max(0, dt);
	return {
		...intent,
		turn: clamp(intent.turn, -most, most),
		tilt: clamp(intent.tilt, -most, most),
		sprint: false,
		jump: false,
		up: false,
		crouch: false
	};
}

/** The suit radar's record a step on (#1158), as a field to spread: none until first pressed. */
function withRadar(
	pilot: Pilot,
	intent: FootIntent,
	dtMs: number,
	taken = false
): { radar?: SuitRadar } {
	const radar = stepSuitRadar(pilot.radar, !!intent.radar, taken, dtMs);
	return radar ? { radar } : {};
}

const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

function conjugate(q: Quat): Quat {
	return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
}

/** A box's half height along world y (exact upright, generous tilted). */
function halfHeight(b: Box): number {
	const q = b.orientation;
	if (Math.abs(q.x) < 1e-9 && Math.abs(q.z) < 1e-9) return b.half.y;
	const along = (v: Vec3) => Math.abs(rotateVector(q, v).y);
	return (
		along({ x: b.half.x, y: 0, z: 0 }) +
		along({ x: 0, y: b.half.y, z: 0 }) +
		along({ x: 0, y: 0, z: b.half.z })
	);
}

/**
 * The lowest underside (#1137) of an upright box over the circle at `p` (radius
 * `radius`, on plan) that was at or over `from` and is under `to`: a ceiling
 * a head rising from `from` to `to` meets. Null for none.
 */
export function ceilingOver(
	boxes: readonly Box[],
	p: { x: number; z: number },
	from: number,
	to: number,
	radius: number
): number | null {
	let low: number | null = null;
	for (const b of boxes) {
		// Upright boxes only: a tilted one's underside is not one height.
		if (Math.abs(b.orientation.x) > 1e-9 || Math.abs(b.orientation.z) > 1e-9) continue;
		const under = b.center.y - b.half.y;
		if (under < from - 1e-6 || under >= to) continue;
		const local = rotateVector(conjugate(b.orientation), {
			x: p.x - b.center.x,
			y: 0,
			z: p.z - b.center.z
		});
		const on = nearestOnPlan(b, local.x, local.z);
		if (Math.hypot(local.x - on.x, local.z - on.z) >= radius - 1e-9) continue;
		if (low === null || under < low) low = under;
	}
	return low;
}

/**
 * Pushes the circle at `p` (radius `radius`, on plan) out of every box that
 * reaches above `above` and starts below `below`: in the box's own frame, out
 * along the nearest way, so it slides along a wall rather than sticking.
 */
export function pushClear(
	boxes: readonly Box[],
	p: { x: number; z: number },
	above: number,
	below: number,
	radius: number
): void {
	for (let pass = 0; pass < 3; pass++) {
		let moved = false;
		for (const b of boxes) {
			const hy = halfHeight(b);
			if (b.center.y + hy <= above || b.center.y - hy >= below) continue;
			const { w, x: tiltX, y: turn, z: tiltZ } = b.orientation;
			// An upright one plainly out of reach, a hair generous: most of what stands about (#4032).
			if (tiltX === 0 && tiltZ === 0) {
				const dx = p.x - b.center.x,
					dz = p.z - b.center.z;
				const c = 1 - 2 * turn * turn,
					s = 2 * w * turn;
				if (
					Math.abs(dx * c - dz * s) > b.half.x + radius + 1e-3 ||
					Math.abs(dx * s + dz * c) > b.half.z + radius + 1e-3
				)
					continue;
			}
			const inv = conjugate(b.orientation);
			const local = rotateVector(inv, { x: p.x - b.center.x, y: 0, z: p.z - b.center.z });
			// A slanted roof (#793): its top where the pilot meets it, not its box's.
			if (b.slope && b.center.y + localTop(b, local.x, local.z) <= above) continue;
			// A cut solid (#2891, a heap of rubble): out of what its cuts leave at that height. A dune is ground, never a wall.
			if (b.cuts) {
				const out = b.gentle ? null : outOfCut(b, local.x, above - b.center.y, local.z, radius);
				if (!out) continue;
				const world = rotateVector(b.orientation, { x: out.x, y: 0, z: out.z });
				p.x = b.center.x + world.x;
				p.z = b.center.z + world.z;
				moved = true;
				continue;
			}
			const { x: cx, z: cz } = nearestOnPlan(b, local.x, local.z);
			const dx = local.x - cx;
			const dz = local.z - cz;
			const d = Math.hypot(dx, dz);
			if (d >= radius - 1e-9) continue;
			let nx: number, nz: number;
			if (d > 1e-9) {
				nx = cx + (dx / d) * radius;
				nz = cz + (dz / d) * radius;
			} else {
				// The centre is inside: out through the nearer side.
				const ox = b.half.x - Math.abs(local.x);
				const oz = b.half.z - Math.abs(local.z);
				nx = ox < oz ? Math.sign(local.x || 1) * (b.half.x + radius) : local.x;
				nz = ox < oz ? local.z : Math.sign(local.z || 1) * (b.half.z + radius);
				// Or out through the angled corner (#3353), if that is nearer.
				const cut = chamferCut(b);
				const od = (ox + oz - cut) * Math.SQRT1_2;
				if (cut > 0 && od < Math.min(ox, oz)) {
					nx = local.x + Math.sign(local.x || 1) * (od + radius) * Math.SQRT1_2;
					nz = local.z + Math.sign(local.z || 1) * (od + radius) * Math.SQRT1_2;
				}
			}
			const world = rotateVector(b.orientation, { x: nx, y: 0, z: nz });
			p.x = b.center.x + world.x;
			p.z = b.center.z + world.z;
			moved = true;
		}
		if (!moved) break;
	}
}

/**
 * Metres per footfall at `gait` (0 standing .. 1 at a jog), `crouch` of the
 * way down: standing, the walk's short step growing to the jog's (#541);
 * crouched, the crouch's (#521). Over 1 it is the pace in jogs, and the step
 * grows on to a sprint's where the tuning has one (#3303).
 */
export function strideLengthAt(crouch: number, tuning: PilotTuning, gait = 1): number {
	const { jog, sprint, strideLength, sprintStrideLength = strideLength } = tuning;
	const over = gait > 1 ? clamp((gait - 1) / (sprint / jog - 1), 0, 1) : 0;
	const stand =
		tuning.walkStrideLength +
		(strideLength - tuning.walkStrideLength) * clamp(gait, 0, 1) ** 2 +
		(sprintStrideLength - strideLength) * over;
	return stand + (tuning.crouchStrideLength - stand) * clamp(crouch, 0, 1);
}

/** Feet to the top of the helmet, `crouch` of the way down (#416). */
export function heightAt(crouch: number, tuning: PilotTuning): number {
	return tuning.height + (tuning.crouchHeight - tuning.height) * clamp(crouch, 0, 1);
}

/** The headroom it needs, crouched as far as `crouch`: under something low, crouch to pass. */
export function headroomAt(crouch: number, tuning: PilotTuning): number {
	return tuning.headroom - (tuning.height - heightAt(crouch, tuning));
}

/**
 * The least crouch (0 standing .. 1 down) the pilot at its soles can stand up
 * to (#1679): its headroom kept under the lowest box over it, from the head
 * where it is now (`crouch` down) up to standing. 0 with nothing over it.
 */
export function lowestCrouch(
	pilot: Pick<Pilot, 'position'>,
	crouch: number,
	tuning: PilotTuning,
	boxes: readonly Box[]
): number {
	const feet = pilot.position.y;
	const under = ceilingOver(
		boxes,
		pilot.position,
		feet + headroomAt(crouch, tuning),
		feet + tuning.headroom,
		tuning.radius
	);
	if (under === null) return 0;
	const drop = tuning.height - tuning.crouchHeight;
	if (drop <= 0) return 0;
	return clamp((tuning.headroom - (under - feet)) / drop, 0, 1);
}

/** Where the look starts and points: the head, and the unit vector along the look. */
export function lookFrom(pilot: Pilot, tuning: PilotTuning) {
	const c = Math.cos(pilot.pitch);
	const h = heightAt(pilot.crouch ?? 0, tuning);
	return {
		head: { x: pilot.position.x, y: pilot.position.y + h - 0.12, z: pilot.position.z },
		dir: { x: Math.sin(pilot.yaw) * c, y: Math.sin(pilot.pitch), z: Math.cos(pilot.yaw) * c }
	};
}
