/**
 * Another player's pilot on foot, its legs (#2348): the walk, run, lean,
 * crouch-walk and jump the local pilot's stage gives its own pilot
 * (render/city/footStage), worked out from the drawn poses alone. The pace,
 * which way it moves and how fast it rises come from how far the interpolated
 * pose moved since the last frame, in the sender's own ticks; the crouch and
 * the air (and the slide, #4042) from the pose's `stance`, the one thing the motion cannot say. No
 * animation frame crosses the wire.
 *
 * Render only reads: this is the view's own easing, as footStage's is, and it
 * changes nothing in the run.
 */
import { approach, clamp } from '../../core/math';
import type { Pose } from '../../core/net/mp/messages';
import { PILOT, POSE_JUMP, strideLengthAt } from '../../core/onfoot/pilot';
import {
	BREATH_START,
	easeMoving,
	easePace,
	easeTravel,
	isStill,
	SLIDE_EASE,
	SPRAWL_EASE,
	stepBreath,
	type BreathState
} from '../../core/onfoot/pilotRig';
import { createFootPoser, type FootPoses } from '../../core/onfoot/footPoses';
import { createHandPoser, type Working } from '../../core/onfoot/handJobs';
import { createReactionPoser, type Reacting } from '../../core/onfoot/reactions';
import { SUIT_PRESS } from '../../core/onfoot/suitRadar';
import type { Landed } from '../../core/onfoot/tossed';
import { tumbleSeen, type Tumble, type TumbleSeen } from '../../core/onfoot/tumble';
import type { PilotPose } from '../city/pilotView';

/** Milliseconds a sender tick lasts: the fixed 60 Hz step. */
const TICK_MS = 1000 / 60;
/** Seconds the body goes into or out of its jump: footStage's AIR_EASE (#421). */
const AIR_EASE = 0.08;
/** Seconds the gait eases over: core/onfoot/pilot's. */
const GAIT_EASE = 0.12;
/** Seconds the arm takes to have what it holds, or let it go (#3037): footStage's CARRY_EASE (#862). */
const CARRY_EASE = 0.06;
/**
 * Faster than this (m/s, either way) between two drawn poses is a cut, not a
 * run: a respawn, a lift's warp, a rejoin. The pilot's sprint is 8.5 m/s.
 */
const CUT_SPEED = 20;
/**
 * Sender ticks a landing may take to draw (#3003): between two snapshots the
 * stance is the newer one's (core/net/mp/interp), so a pilot is said to have
 * landed while still drawn coming down. Two lost 20 Hz snapshots, and no more,
 * so the stairs they run on to have their shadow.
 */
const LANDING_TICKS = 9;

export interface RemoteGait {
	/** The view's pose for the drawn pose `pose`: where it is, and what its legs do. */
	step(pose: Pose): PilotPose;
}

/** What the small poses (#4080) are stepped by: the drawn motion, and the look and the brake the pose says. */
const posed = (pose: Pose, facing: number, vx: number, vz: number, stride: number) => ({
	facing,
	look: pose.look ?? 0,
	vx,
	vz,
	grounded: pose.stance !== 'air' && pose.stance !== 'thrown',
	braking: pose.stance === 'brake',
	stride
});

/** `poses`: the small poses of #4080; `?footpose=off` is false. `reactions`: #4082's; `?reactions=off` is false. `jobs`: #4083's; `?handjobs=off` is false. */
export function createRemoteGait(poses = true, reactions = true, jobs = true): RemoteGait {
	const reactor = reactions ? createReactionPoser() : null;
	/** What the body does for a claw, a window, a big drop or a blast (#4082), as the pose says it. */
	let reacts: Reacting | undefined;
	const hands = jobs ? createHandPoser() : null;
	/** What their hands are at (#4083), as the pose says it. */
	let work: readonly Working[] = [];
	const poser = poses ? createFootPoser() : null;
	/** The lean the way they go, the look round and the brake (#4080), as the local pilot's stage has them. */
	let small: FootPoses | undefined;
	let last: Pick<Pose, 'tick' | 'x' | 'y' | 'z'> | null = null;
	let stride = 0;
	let gait = 0;
	let crouch = 0;
	let air = 0;
	let vy = 0;
	let moving = 0;
	let travel = 0;
	let pace = 0;
	let breath: BreathState = BREATH_START;
	/** 0 empty-handed .. 1 with an item in the right fist (#3037). */
	let carry = 0;
	/** 0 .. 1 pressing the suit radar button on the left cuff (#1158, #3646). */
	let press = 0;
	/** 0 .. 1 into the slide off the Cyclone (#4042). */
	let slide = 0;
	/** The tuck and roll off it (#4093): as it goes, timed here from the stance, and as it is drawn. */
	let tumble: Tumble | undefined;
	let ball: TumbleSeen | undefined;
	/** 0 .. 1 into lying where a throw left them (#4073), and on which side. */
	let lie = 0;
	let side: Landed = 'back';
	/** The sender's tick last drawn in the air; null for none. */
	let airTick: number | null = null;
	return {
		step(pose) {
			const flies = pose.stance === 'air' || pose.stance === 'thrown';
			if (flies) airTick = pose.tick;
			// Said to have landed, but still on the way to the ground they landed on.
			const landing =
				airTick !== null &&
				pose.tick - airTick <= LANDING_TICKS &&
				last !== null &&
				pose.y !== last.y;
			const aloft = flies || landing;
			const lies = pose.stance === 'back' || pose.stance === 'front';
			if (pose.stance === 'back' || pose.stance === 'front') side = pose.stance;
			const facing = 2 * Math.atan2(pose.qy, pose.qw);
			const dtMs = last ? (pose.tick - last.tick) * TICK_MS : 0;
			// First seen mid-animation (#3037, #3646): already in that stance/hold/press.
			if (!last) {
				carry = pose.held ? 1 : 0;
				crouch = pose.stance === 'crouch' ? 1 : 0;
				air = pose.stance === 'air' ? 1 : 0;
				press = pose.radar ? 1 : 0;
				slide = pose.stance === 'slide' ? 1 : 0;
				lie = lies ? 1 : 0;
				if (slide || lies) crouch = 1;
			}
			// A held stall, or the same pose again: the legs hold where they are.
			if (last && dtMs > 0) {
				const dt = dtMs / 1000;
				let vx = (pose.x - last.x) / dt;
				let vz = (pose.z - last.z) / dt;
				let rise = (pose.y - last.y) / dt;
				if (Math.hypot(vx, vz) > CUT_SPEED || Math.abs(rise) > CUT_SPEED) vx = vz = rise = 0;
				const grounded = !flies;
				const rolls = pose.stance === 'roll';
				if (rolls || pose.stance === 'thrown') {
					// Which way over is by the way they go when it is first seen.
					const back = tumble ? tumble.back : vx * Math.sin(facing) + vz * Math.cos(facing) < 0;
					const was = tumble?.down;
					const down = rolls ? (was === undefined ? 0 : was + dtMs) : was;
					tumble = {
						...(down === undefined ? {} : { down }),
						...(back ? { back: true as const } : {})
					};
				} else tumble = undefined;
				ball = tumbleSeen(ball, tumble, dtMs);
				air = approach(air, grounded ? 0 : 1, dtMs, AIR_EASE);
				const slides = pose.stance === 'slide';
				slide = approach(slide, slides ? 1 : 0, dtMs, SLIDE_EASE);
				lie = approach(lie, lies ? 1 : 0, dtMs, SPRAWL_EASE);
				const low = slides || lies || !!tumble || pose.stance === 'crouch';
				crouch = approach(crouch, low ? 1 : 0, dtMs, PILOT.crouchTime / 3);
				carry = approach(carry, pose.held ? 1 : 0, dtMs, CARRY_EASE);
				const pressRate = pose.radar
					? dtMs / SUIT_PRESS.reachMs
					: -dtMs / (SUIT_PRESS.restMs - SUIT_PRESS.holdMs);
				press = clamp(press + pressRate, 0, 1);
				vy = rise;
				// As core steps the local pilot's (core/onfoot/pilot): the gait toward the
				// pace over the jog, the stride by the ground covered at that gait's length.
				// A slide (#4042) takes no steps, nor a roll (#4093).
				const speed = slides || lies || tumble ? 0 : Math.hypot(vx, vz);
				const gaitTarget = grounded ? Math.min(1, speed / PILOT.jog) : 0.3;
				gait = approach(gait, gaitTarget, dtMs, GAIT_EASE);
				if (grounded)
					stride += (speed / strideLengthAt(crouch, PILOT, Math.max(gait, gaitTarget))) * dt;
				moving = easeMoving(moving, vx, vz, dtMs);
				travel = easeTravel(travel, vx, vz, facing, dtMs);
				pace = easePace(pace, vx, vz, dtMs);
				breath = stepBreath(breath, isStill(grounded, vx, vz, crouch), dtMs);
				small = poser?.step(posed(pose, facing, vx, vz, stride), dtMs);
				const drawn = Math.hypot(vx, vz);
				reacts = reactor?.step({ how: pose.reacts, shove: pose.shove, facing, speed: drawn }, dtMs);
			}
			// First seen at a job (#3646's rule), it begins there.
			work = hands?.step({ job: pose.job }, dtMs) ?? [];
			if (!last) small = poser?.step(posed(pose, facing, 0, 0, stride), 0);
			last = pose;
			return {
				x: pose.x,
				y: pose.y,
				z: pose.z,
				facing,
				stride,
				gait,
				crouch,
				air,
				// The air pose reads the rise on the scale it was drawn for (#1008).
				vy: (vy * POSE_JUMP) / PILOT.jumpSpeed,
				moving,
				travel,
				pace,
				carry,
				...(press > 0 ? { press } : {}),
				...(small ? { poses: small } : {}),
				...(reacts ? { reacts } : {}),
				...(work.length ? { work } : {}),
				// The gun up in the hand that has nothing in it, level: where they look does not cross the wire.
				...(slide > 0.01
					? {
							slide,
							blaster: pose.held ? ('L' as const) : ('R' as const),
							aim: slide,
							aimPitch: 0
						}
					: {}),
				...(ball ? { tumble: ball } : {}),
				...(lie > 0.01 ? { lying: { k: lie, side } } : {}),
				...(breath.idle > 0 ? { breath: breath.phase, idle: breath.idle } : {}),
				// The soles' height as the floor (#1737), for the contact shadow. In the air
				// there is none (#3003): what is under a jump does not cross the wire.
				floor: aloft ? null : pose.y
			};
		}
	};
}
