// What the ridden Cyclone's armour looks to be doing (#2915), read off the run:
// how far through its change, and once it stands, its stance (cycloneStance.ts).
// Render only reads: the kick is the gun's own wait, the jolt the blow's own grace.
import { ARMOUR, inArmour, standsArmoured } from '../../core/drive/armour';
import type { Drive } from '../../core/drive/drive';
import { approach, clamp, smoothstep } from '../../core/math';
import { strideLengthAt, type Pilot } from '../../core/onfoot/pilot';
import { createArmourMoves, shareOf } from './armourMoves';
import { createArmourSalvo, salvoShare } from './armourSalvo';
import { leanOf, type StancePose } from './cycloneStance';

/** Seconds: how fast the arms come up and go down, how fast it settles onto its feet, into its lean, off the ground and onto its knees, and its thrusters light and go out (#3299). */
const EASE = {
	up: 0.05,
	down: 0.25,
	// Into and out of the braced firing stance (#3695).
	braceIn: 0.08,
	braceOut: 0.22,
	settle: 0.12,
	lean: 0.12,
	air: 0.08,
	airLand: 0.08,
	squat: 0.05,
	squatUp: 0.09,
	skid: 0.07,
	light: 0.03,
	out: 0.08,
	// Up into its glide, and its feet back down (#3393).
	rise: 0.12,
	set: 0.16,
	// Into and out of the airborne sideways leg pose (#3657).
	strafe: 0.09,
	strafeLand: 0.07
} as const;
/** Soft landing knee bend (#3695): squat amplitude and duration (ms) for short hops up to full-height jumps. */
const LAND = { soft: 0.44, hard: 0.72, ms: 260, extraMs: 100, minSpeed: 3 } as const;
/** Sideways speed (m/s) deadzone and full-pose threshold for airborne strafing (#3657). */
const STRAFE = { dead: 0.4, full: 4.5 } as const;
/** Ms after a round or a salvo with the arms still up. */
const HOLD = { gun: 900, missiles: 700 } as const;

/** The last of the change, over which its stance goes into the fold and comes out of it (#3298). */
const HANDOVER = 0.3;
/** How much of its stance is in the change at `k`: none till near the end, all of it stood up. */
export const stanceIn = (k: number): number => smoothstep(1 - HANDOVER, 1, k);

export interface ArmourLook {
	/** 0 the motorcycle .. 1 the armour. */
	readonly k: number;
	/** How it stands, once it does, and as it leaves its stance for the fold (`stanceIn`); null for the change alone. */
	readonly stance: StancePose | null;
	/** How hard the thrusters on its back burn (#3299), 0 to 1. Absent: out. */
	readonly burn?: number;
	/** How hard its jets hold it up in a glide (#3393), 0 to 1. Absent: out. */
	readonly glide?: number;
	/** Lost with its rider in it (#4089, ./armourFall): how burnt it is, 0 to 1. Absent: it is not lost. */
	readonly fell?: number;
}

export type Walker = Pick<Pilot, 'pitch' | 'stride' | 'gait'>;

/** Rising at this (m/s) it is all in its jump's push; falling at it, all reaching for the ground. */
const RISING = 6;

/**
 * The armour of one Cyclone, eased frame to frame; null for a motorcycle.
 * `landed` is core's word that it came down (`RunStep.armour.landed`, m/s): the
 * next frame's knees bend for it. `moves`: with #4087's four (./armourMoves);
 * `salvo`: with its brace for its missiles, and their panels (#4088, ./armourSalvo).
 */
export function createArmourLook({
	moves = true,
	salvo = true
}: { readonly moves?: boolean; readonly salvo?: boolean } = {}) {
	const four = moves ? createArmourMoves() : null;
	const sends = salvo ? createArmourSalvo() : null;
	let aim = 0;
	let brace = 0;
	let launch = 0;
	let settle = 0;
	// Off the ground, and on its knees after (#3299, #3694, #3695).
	let air = 0;
	let rise = 0;
	let airStrafe = 0;
	let squat = 0;
	// Core's landing (m/s) not yet drawn, and the knee bend it set going (#3695).
	let touched = 0;
	let landMs = 0;
	let landDur = 1;
	let landPeak = 0;
	let burn = 0;
	// Leaning back on its heels (#3372).
	let skid = 0;
	// Up on its jets at a sprint (#3393).
	let hover = 0;
	// How much of its run its legs do (#3393), and how much of it was seen last.
	let steps = 1;
	let ran = 0;
	// Its lean, which a wall that stops it dead must not take at once (#3303).
	let lean = { ahead: 0, right: 0 };
	let last = Number.NaN;
	const clear = () => {
		aim = brace = launch = settle = air = rise = airStrafe = squat = burn = skid = hover = ran = 0;
		touched = landMs = landPeak = 0;
		landDur = 1;
		steps = 1;
		lean = { ahead: 0, right: 0 };
		four?.clear();
		sends?.clear();
	};
	const at = (drive: Drive | null, pilot: Walker | null, clock: number): ArmourLook | null => {
		if (clock < last) clear();
		const dt = Math.min(100, Math.max(0, clock - last)) || 0;
		last = clock;
		const a = drive?.armour;
		if (!drive || !a || !inArmour(drive)) {
			clear();
			return null;
		}
		const stands = standsArmoured(drive);
		// Folding, it goes out of its stance as it goes into the change: never at once.
		if (!stands) settle = Math.min(settle, stanceIn(a.k));
		if (!pilot || (!stands && settle < 1e-3)) {
			clear();
			four?.changes(a.up && !stands);
			return { k: a.k, stance: null };
		}
		const { gun, missiles: m } = a;
		const fires = gun.gunIdleMs !== null && gun.gunIdleMs < HOLD.gun;
		const launches = m.queued > 0 || m.reloadMs > ARMOUR.missiles.reloadMs - HOLD.missiles;
		const toward = (from: number, to: number) =>
			approach(from, to, dt, to > from ? EASE.up : EASE.down);
		aim = toward(aim, fires ? 1 : 0);
		brace = approach(brace, fires ? 1 : 0, dt, fires ? EASE.braceIn : EASE.braceOut);
		if (!fires && brace < 1e-3) brace = 0;
		launch = toward(launch, launches ? 1 : 0);
		if (stands) settle = approach(settle, 1, dt, EASE.settle);
		if (drive.air) {
			// Off again already: a jump never waits for the knees.
			touched = landMs = 0;
		} else if (touched) {
			// Brief knee bend & hip drop even on short hops (#3695).
			const impact = clamp(
				(touched - LAND.minSpeed) / (ARMOUR.legs.landFull - LAND.minSpeed),
				0,
				1
			);
			landPeak = LAND.soft + (LAND.hard - LAND.soft) * impact;
			landDur = LAND.ms + LAND.extraMs * impact;
			landMs = landDur;
			touched = 0;
		} else if (landMs > 0) {
			landMs = Math.max(0, landMs - dt);
		}
		const riseWant = drive.air ? smoothstep(-RISING, RISING, drive.vy) : 0;
		rise = drive.air && air < 1e-3 ? riseWant : approach(rise, riseWant, dt, EASE.air);
		air = approach(air, drive.air ? 1 : 0, dt, drive.air ? EASE.air : EASE.airLand);
		if (!drive.air && air < 1e-3) air = 0;
		const landSquat = landMs > 0 ? landPeak * (landMs / landDur) : 0;
		const squatWant = drive.air ? 0 : Math.max((a.bent?.ms ?? 0) / ARMOUR.jump.bentMs, landSquat);
		squat = approach(squat, squatWant, dt, squatWant > squat ? EASE.squat : EASE.squatUp);
		if (squatWant === 0 && squat < 1e-3) squat = 0;
		// Into its glide from a stand, a landing or a skid, its legs never start to run.
		if (a.hover && ran < 0.2) steps = 0;
		steps = approach(steps, a.hover ? 0 : 1, dt, a.hover ? EASE.rise : EASE.set);
		skid = approach(skid, a.skid && !drive.air ? 1 : 0, dt, EASE.skid);
		const [sin, cos] = [Math.sin(drive.heading), Math.cos(drive.heading)];
		const { jog, sprint } = ARMOUR.legs;
		const [ahead, right] = [drive.vx * sin + drive.vz * cos, drive.vx * cos - drive.vz * sin];
		const strafeWant = drive.air
			? Math.sign(right) * smoothstep(STRAFE.dead, STRAFE.full, Math.abs(right))
			: 0;
		airStrafe = approach(airStrafe, strafeWant, dt, drive.air ? EASE.strafe : EASE.strafeLand);
		if (strafeWant === 0 && Math.abs(airStrafe) < 1e-3) airStrafe = 0;
		const leans = leanOf(ahead, right, jog, sprint);
		lean = {
			ahead: approach(lean.ahead, leans.ahead, dt, EASE.lean),
			right: approach(lean.right, leans.right, dt, EASE.lean)
		};
		const pace = Math.hypot(ahead, right) / jog;
		// Slower than a jog, less of it: it sinks and its jets fade as it glides out.
		hover = approach(hover, a.hover ? Math.min(1, pace) : 0, dt, a.hover ? EASE.rise : EASE.set);
		const doing = four?.(drive, a, dt, { stands, hover, ran });
		const sending = sends?.(m, dt);
		ran = smoothstep(0.2, 1.4, Math.hypot(ahead, right)) * (1 - air) * (1 - skid) * steps;
		burn = approach(burn, a.burnMs ? 1 : 0, dt, a.burnMs ? EASE.light : EASE.out);
		return {
			k: a.k,
			burn,
			glide: settle * hover,
			// All of it by how far it has settled: it moves, looks and aims only as it comes out of the change.
			stance: {
				stride: pilot.stride,
				pace: strideLengthAt(0, ARMOUR.legs, Math.max(pilot.gait, pace)),
				ahead: settle * ahead,
				right: settle * right,
				jog,
				sprint,
				lean: { ahead: settle * lean.ahead, right: settle * lean.right },
				pitch: settle * pilot.pitch,
				aim: settle * aim,
				brace: settle * brace,
				kick: gun.fired ? settle * Math.min(1, gun.waitMs / ARMOUR.gun.gapMs) : 0,
				launch: settle * launch,
				air: settle * air,
				rise,
				...(airStrafe !== 0 ? { airStrafe: settle * airStrafe } : {}),
				squat: settle * squat,
				skid: settle * skid,
				hover: settle * hover,
				steps: 1 - settle * (1 - steps),
				...(a.slash ? { slash: a.slash.ms } : {}),
				...(doing ? { moves: shareOf(doing, settle) } : {}),
				...(sending ? { salvo: salvoShare(sending, settle) } : {}),
				hurt: (settle * a.graceMs) / ARMOUR.grace,
				time: clock / 1000,
				settle
			}
		};
	};
	return Object.assign(at, {
		landed(speed: number) {
			touched = Math.max(touched, speed);
		}
	});
}
