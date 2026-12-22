/**
 * A pod looks around (#805, David: "I do want left and right rotation of
 * enemies - they're currently too rigid looking. That can sit in for eyes
 * movement. Legs should only be involved when moving on foot.").
 *
 * Its body turns on its hips, on planted feet, by `Gaze.yaw` off the way the
 * pod faces (render/podRig turns the body bone and holds the legs where they
 * stand). This is only how the look is drawn: where a foe faces, hears and
 * aims (#193, #449, #627) is untouched, and the drawing follows it.
 *
 * - **Standing, unaware:** a calm sweep. It holds a glance a second or three,
 *   then turns slowly to another within `arc`, now one side, now the other,
 *   now ahead. A short sweep that settles, never a spin (#691).
 * - **Heard you, or has you (the ? and the !):** a quick, sharp turn toward
 *   where the sound was or where it last had you, as far as `alertArc`. Its
 *   whole body then comes round on the AI's own turn, and the gaze settles back.
 * - **Walking, or off its feet:** the body comes back in line; legs walk.
 *
 * Silent: the actuator creak (#482) stays with the AI's sharp turns.
 * Behind Options > Experimental, off until David has played it (#255).
 * Stepped on the fixed tick by core/run.ts; render reads `gazeAt`. Engine-free.
 * Taste calls (pacing): the arc, the holds and the rates are guesses, not yet
 * seen by David (Taste.md).
 */
import type { Alert } from '../guide/alert';
import type { Quat, Vec3 } from '../math';

/** How a pod looks around. Radians, ms, and 1/s. */
export interface LookAround {
	/** Widest a calm glance turns off its facing, rad. */
	readonly arc: number;
	/** Widest it turns toward a sound or toward you, rad. */
	readonly alertArc: number;
	/** How long it holds each calm glance, ms: [least, most]. */
	readonly holdMs: readonly [number, number];
	/** Its calm turn: the spring's rate (1/s) and the fastest it turns (rad/s). */
	readonly calm: { readonly rate: number; readonly top: number };
	/** Its sharp turn toward a sound or toward you. */
	readonly sharp: { readonly rate: number; readonly top: number };
	/** Over this ground speed (m/s) it is walking: its body faces where it goes. */
	readonly walking: number;
	/** The share of calm glances that come back to straight ahead. */
	readonly ahead: number;
}

export const LOOK_AROUND: LookAround = {
	arc: 0.55,
	alertArc: 0.9,
	holdMs: [1200, 3400],
	calm: { rate: 3, top: 0.8 },
	sharp: { rate: 9, top: 3 },
	walking: 1.5,
	ahead: 0.25
};

/** Its body's look this step (#805). */
export interface Gaze {
	/** Its body's turn off its facing, rad: positive turns its front toward its +x (right). */
	readonly yaw: number;
	/** ...a step back, to draw it between steps. */
	readonly was: number;
	/** rad/s. */
	readonly rate: number;
	/** The calm glance it turns to. */
	readonly target: number;
	/** Ms it still holds that glance. */
	readonly holdMs: number;
	/** The generator's state. */
	readonly seed: number;
}

/** What it goes on: where it is and faces, whether it walks, what it knows of you. */
export interface GazeSense {
	readonly position: Vec3;
	readonly orientation: Quat;
	/** Ground speed, m/s. */
	readonly speed: number;
	/** On its feet. */
	readonly grounded: boolean;
	readonly alert: Alert | null | undefined;
	/**
	 * What its mien turns it to (#1394, core/foes/mien): what it holds for,
	 * the other it talks to, where it points. Absent: as its alert says.
	 */
	readonly at?: Vec3 | null;
	/** ...a far noise (#1394): it turns to it at the steadier `far` rate, not the sharp one. */
	readonly far?: boolean;
}

/** A far noise's turn (#1394): it looks up and round, steadier than at a sound beside it. */
const FAR_TURN: LookAround['calm'] = { rate: 4.5, top: 1.4 };

/**
 * Enemies look around (#805): standard since David kept it (#1176).
 * A `sim` switch: `?lookaround=off` (or `0`, `false`) is the kill switch, null,
 * the body stays in line. Anything else: LOOK_AROUND.
 */
export function pickLookAround(search: string): LookAround | null {
	const raw = new URLSearchParams(search).get('lookaround')?.trim().toLowerCase();
	return raw === 'off' || raw === '0' || raw === 'false' ? null : LOOK_AROUND;
}

function wrap(a: number): number {
	return a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** mulberry32, one draw: the next state and a number in [0, 1). */
function draw(seed: number): { seed: number; value: number } {
	const s = (seed + 0x6d2b79f5) >>> 0;
	let t = s;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	return { seed: s, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

/** The bearing of `to` off the facing of `orientation`, rad, positive to its right (+x). */
function bearing(position: Vec3, orientation: Quat, to: Vec3): number {
	const { x, y, z, w } = orientation;
	const fx = 2 * (x * z + w * y);
	const fz = 1 - 2 * (x * x + y * y);
	const dx = to.x - position.x;
	const dz = to.z - position.z;
	if (Math.hypot(dx, dz) < 1e-6 || Math.hypot(fx, fz) < 1e-6) return 0;
	return wrap(Math.atan2(dx, dz) - Math.atan2(fx, fz));
}

/**
 * One fixed step of its look. `gaze` null: it starts looking ahead, its
 * generator seeded by `salt` (a foe's own, so a wave does not look in step).
 */
export function stepGaze(
	gaze: Gaze | null | undefined,
	sense: GazeSense,
	dtMs: number,
	tuning: LookAround,
	salt: number
): Gaze {
	const g: Gaze = gaze ?? {
		yaw: 0,
		was: 0,
		rate: 0,
		target: 0,
		holdMs: tuning.holdMs[0],
		seed: (salt * 2654435761) >>> 0
	};
	let { target, holdMs, seed } = g;
	let goal: number;
	let turn: LookAround['calm'];
	const alert = sense.alert;
	if (sense.grounded && sense.at) {
		goal = clamp(
			bearing(sense.position, sense.orientation, sense.at),
			-tuning.alertArc,
			tuning.alertArc
		);
		turn = sense.far ? FAR_TURN : tuning.sharp;
	} else if (!sense.grounded || sense.speed > tuning.walking) {
		goal = 0;
		turn = tuning.calm;
	} else if (alert && alert.state !== 'unaware' && alert.at) {
		goal = clamp(
			bearing(sense.position, sense.orientation, alert.at),
			-tuning.alertArc,
			tuning.alertArc
		);
		turn = tuning.sharp;
	} else {
		holdMs -= dtMs;
		if (holdMs <= 0) {
			const a = draw(seed);
			const b = draw(a.seed);
			const c = draw(b.seed);
			seed = c.seed;
			// Straight ahead now and then; else over to the other side from the last.
			const side = target > 0.05 ? -1 : target < -0.05 ? 1 : a.value < 0.5 ? -1 : 1;
			target = b.value < tuning.ahead ? 0 : side * tuning.arc * (0.45 + 0.55 * c.value);
			holdMs = tuning.holdMs[0] + c.value * (tuning.holdMs[1] - tuning.holdMs[0]);
		}
		goal = target;
		turn = tuning.calm;
	}
	// A critically damped spring toward the goal, no faster than its top rate.
	const dt = dtMs / 1000;
	const w = turn.rate;
	let rate = g.rate + (w * w * (goal - g.yaw) - 2 * w * g.rate) * dt;
	rate = clamp(rate, -turn.top, turn.top);
	const yaw = clamp(g.yaw + rate * dt, -tuning.alertArc, tuning.alertArc);
	return { yaw, was: g.yaw, rate, target, holdMs, seed };
}

/** Its body's turn as drawn `alpha` of the way through a step, rad; 0 with no gaze. */
export function gazeAt(gaze: Gaze | null | undefined, alpha: number): number {
	if (!gaze) return 0;
	return gaze.was + (gaze.yaw - gaze.was) * alpha;
}
