/**
 * Small poses on foot tied to what the player just did (#4080). David,
 * 2026-12-30: the body leans the way it goes ("Let's keep it subtle though");
 * the head looks first, "and then if the turn is too far for the neck and
 * torso to handle it, then the player should like properly turn"; and a sprint
 * let go is braked ("Yes"). The city pilot and the Earth rider share them.
 *
 * Two parts. The rules' (`stepRound`, `stepBrake`, called by ./pilot on the
 * fixed tick): which way the body faces decides where a dropped item or a mine
 * lands, so the turn is core's; the brake is only said there, and nothing the
 * pilot does reads it. The drawing's (`createFootPoser`): each view's own
 * easing, local (render/city/footStage) and remote (render/mp/remoteGait)
 * alike, handed to ./pilotRig, which puts it on the joints.
 *
 * Every angle and time here is a guess (Taste.md), not yet seen by David.
 */
import { approach, clamp, smoothstep } from '../math';

/** Which foot, as the rig names them. */
export type Side = 'L' | 'R';

/** One foot stepping round on the spot. */
export interface FootTurn {
	/** How far (rad) it stands turned from the body, to the model's left. */
	readonly yaw: number;
	/** 0 planted .. 1 at the top of its step. */
	readonly up: number;
}

/** What the poses add to the body this frame (./pilotRig PilotBodyInput). Left is positive, as the model's +x. */
export interface FootPoses {
	/** The ground velocity along the body and to its left (m/s), eased: which way it leans. */
	readonly ahead: number;
	readonly left: number;
	/** The lean into a corner (rad). */
	readonly bank: number;
	/** How far the helmet is turned off the hips, and how much of that the chest has (rad). */
	readonly look: number;
	readonly chest: number;
	readonly feet: Readonly<Record<Side, FootTurn>>;
	/** `k` 0 .. 1 into the brake, the way it was going (a unit vector), and the foot it plants. */
	readonly brake: {
		readonly k: number;
		readonly ahead: number;
		readonly left: number;
		readonly foot: Side;
	};
}

export interface FootPoseInput {
	readonly facing: number;
	/** The look's heading off the body's, right positive (rad). */
	readonly look: number;
	readonly vx: number;
	readonly vz: number;
	readonly grounded: boolean;
	readonly braking: boolean;
	/** Footfalls so far: which foot is ahead as the brake begins. */
	readonly stride: number;
}

export interface FootPoser {
	step(input: FootPoseInput, dtMs: number): FootPoses;
}

/**
 * Looking round, stood still (move 10). The neck and torso reach `reach` rad
 * between them. Past it the body turns to the look, `gain` times the gap a
 * second and at most `rate` rad/s, up to speed over `rampMs`, until it is
 * within `done`. The helmet gets there in about three `head` seconds; the
 * chest has `chest` of what is past `free`, about three `ease` behind.
 */
export const LOOK_ROUND = {
	reach: 1.15,
	rate: 4.8,
	gain: 6,
	slowest: 0.8,
	rampMs: 120,
	done: 0.04,
	free: 0.35,
	chest: 0.45,
	head: 0.06,
	ease: 0.14
} as const;

/** The feet stepping round (move 10): one lifts once it is `lag` rad behind (`square` with the turn over), for `slow` ms down to `quick` at the full rate, and lands ahead of the turn. */
const STEP_ROUND = {
	lag: 0.14,
	square: 0.06,
	slow: 180,
	quick: 110,
	lead: 0.55,
	most: 0.9
} as const;

/** The lean into a corner (move 9): rad per m/s² of the bend, at most `most`, eased over `ease` s. */
const BANK = { per: 0.012, most: 0.13, ease: 0.15 } as const;
/** Seconds the lean's direction and pace ease over: ./pilotRig PILOT_LEAN's. */
const LEAN_EASE = 0.2;

/**
 * Braking (move 12): let go at `from` m/s or faster, over a jog (./pilot), the
 * pose is held `ms`, about as long as the ground takes to stop them. In over
 * about three `on` s, out over three `off`, or three `cut` when something was pressed.
 */
export const BRAKE = { from: 7, ms: 380, on: 0.04, off: 0.09, cut: 0.03 } as const;

/** Faster than this (m/s) the walk's own steps have the feet. */
const WALKS = 0.3;

/** `a`, the short way round. */
const short = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/**
 * A step of the body turning on the spot to a look `gap` rad off it, `turning`
 * ms into it already or not begun: how far it turns, and whether it goes on.
 */
export function stepRound(
	gap: number,
	turning: number | undefined,
	dtMs: number
): { by: number; turning?: number } {
	const L = LOOK_ROUND;
	const off = Math.abs(gap);
	if (off <= (turning === undefined ? L.reach : L.done)) return { by: 0 };
	const ms = (turning ?? 0) + dtMs;
	const rate = Math.min(1, ms / L.rampMs) * clamp(off * L.gain, L.slowest, L.rate);
	return { by: Math.sign(gap) * Math.min(off, (rate * dtMs) / 1000), turning: ms };
}

/** Ms into the brake after a step in which the pilot, going `speed`, was `coasting` (on its feet, nothing pressed); undefined: none, or over. */
export function stepBrake(
	brake: number | undefined,
	coasting: boolean,
	speed: number,
	dtMs: number
): number | undefined {
	if (!coasting || (brake === undefined && speed < BRAKE.from)) return undefined;
	const ms = brake === undefined ? 0 : brake + dtMs;
	return ms < BRAKE.ms ? ms : undefined;
}

/**
 * How far the look is off the body as others see it (rad, right positive), to
 * a hundredth and no further than the neck goes. 0: straight ahead, not worth a byte.
 */
export function lookSeen(facing: number, yaw: number): number {
	const off = clamp(short(yaw - facing), -LOOK_ROUND.reach, LOOK_ROUND.reach);
	return Math.abs(off) < 0.05 ? 0 : Math.round(off * 100) / 100;
}

/** A foot as the poser has it: `t` 0 .. 1 through a step from `from`, or planted. */
interface Foot {
	yaw: number;
	from: number;
	t: number | null;
}

/** One view's poses, stepped a frame at a time. */
export function createFootPoser(): FootPoser {
	let facing: number | null = null;
	let ahead = 0;
	let left = 0;
	let bank = 0;
	let look = 0;
	let chest = 0;
	let brakeK = 0;
	let braked = false;
	let way = { ahead: 1, left: 0 };
	let plant: Side = 'L';
	const feet: Record<Side, Foot> = {
		L: { yaw: 0, from: 0, t: null },
		R: { yaw: 0, from: 0, t: null }
	};

	/** The feet, the body having turned `turned` to its right this frame at `rate` rad/s. */
	function stepFeet(still: boolean, turned: number, rate: number, dtMs: number): void {
		const S = STEP_ROUND;
		if (!still) {
			// The walk has them: whatever turn is left goes in a step or so.
			for (const f of [feet.L, feet.R]) {
				f.yaw = approach(f.yaw, 0, dtMs, 0.05);
				f.t = null;
			}
			return;
		}
		// Planted, a foot stays as it was on the ground: left behind by the turn.
		for (const f of [feet.L, feet.R])
			if (f.t === null) f.yaw = clamp(f.yaw + turned, -S.most, S.most);
		// It lands past the body by some of the turn to come, so it is square part way through the other's step.
		const quick = clamp(Math.abs(rate) / LOOK_ROUND.rate, 0, 1);
		const ms = S.slow + (S.quick - S.slow) * quick;
		const to = clamp(-(rate * S.lead * ms) / 1000, -0.4, 0.4);
		for (const f of [feet.L, feet.R]) {
			if (f.t === null) continue;
			f.t = Math.min(1, f.t + dtMs / ms);
			f.yaw = f.from + (to - f.from) * smoothstep(0, 1, f.t);
			if (f.t >= 1) f.t = null;
		}
		if (feet.L.t !== null || feet.R.t !== null) return;
		// The one further behind; level, the one on the side it turns to opens first.
		const by = Math.abs(feet.L.yaw) - Math.abs(feet.R.yaw);
		const next = feet[Math.abs(by) > 1e-6 ? (by > 0 ? 'L' : 'R') : rate > 0 ? 'R' : 'L'];
		if (Math.abs(next.yaw) > (quick > 0.02 ? S.lag : S.square)) {
			next.from = next.yaw;
			next.t = 0;
		}
	}

	const foot = ({ yaw, t }: Foot): FootTurn => ({
		yaw,
		up: t === null ? 0 : Math.sin(Math.PI * t)
	});

	return {
		step(input, dtMs) {
			const turned = facing === null ? 0 : short(input.facing - facing);
			facing = input.facing;
			const rate = dtMs > 0 ? (turned * 1000) / dtMs : 0;
			const { vx, vz } = input;
			const s = Math.sin(facing);
			const c = Math.cos(facing);
			ahead = approach(ahead, vx * s + vz * c, dtMs, LEAN_EASE);
			// The left is against ./pilot rightOf: (cos, -sin) of the heading.
			left = approach(left, vz * s - vx * c, dtMs, LEAN_EASE);
			const bend = input.grounded ? -BANK.per * rate * ahead : 0;
			bank = approach(bank, clamp(bend, -BANK.most, BANK.most), dtMs, BANK.ease);

			const L = LOOK_ROUND;
			// The helmet keeps to what it looks at while the body turns under it.
			const to = clamp(-short(input.look), -L.reach, L.reach);
			look = approach(clamp(look + turned, -L.reach, L.reach), to, dtMs, L.head);
			const past = Math.sign(to) * Math.max(0, Math.abs(to) - L.free) * L.chest;
			chest = approach(chest, past, dtMs, L.ease);

			const speed = Math.hypot(vx, vz);
			stepFeet(input.grounded && speed < WALKS, turned, rate, dtMs);

			if (input.braking && !braked) {
				const v = Math.max(speed, 1e-6);
				way = { ahead: (vx * s + vz * c) / v, left: (vz * s - vx * c) / v };
				if (speed < WALKS) way = { ahead: 1, left: 0 };
				// Sideways, the foot on that side; else the one coming through (./pilotRig footTrack: L is ahead at an even footfall).
				const l = way.left;
				const even = Math.round(input.stride) % 2 === 0;
				plant = Math.abs(l) > 0.4 ? (l > 0 ? 'L' : 'R') : even ? 'L' : 'R';
			}
			braked = input.braking;
			const off = speed > 2 || !input.grounded ? BRAKE.cut : BRAKE.off;
			brakeK = approach(brakeK, braked ? 1 : 0, dtMs, braked ? BRAKE.on : off);
			if (!braked && brakeK < 1e-3) brakeK = 0;

			return {
				ahead,
				left,
				bank,
				look,
				chest,
				feet: { L: foot(feet.L), R: foot(feet.R) },
				brake: { k: brakeK, ...way, foot: plant }
			};
		}
	};
}

const isOff = (search: string) =>
	['off', '0', 'false'].includes(
		new URLSearchParams(search).get('footpose')?.trim().toLowerCase() ?? ''
	);

/** `?footpose=off` (#4080), the debug kill switch: none of the poses, for you and the others drawn. `view`. */
export function pickFootPoses(search: string): boolean {
	return !isOff(search);
}

/** The same word stops the body turning on the spot, as it did not before #4080 (`PilotTuning.stepRound`). `sim`. */
export function pickStepRound(search: string): boolean {
	return !isOff(search);
}
