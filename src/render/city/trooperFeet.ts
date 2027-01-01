// Where a walking Shock Trooper puts its feet (#4289): each comes down on a spot of the
// ground and stays there, dead still, till it is picked up again, however fast its body
// goes, starts, stops or turns over it. In step with core's strides, so it lands as it is
// heard to. Drawn only: it reads where core has the body, and nothing reads it back.
import { clamp, mix, smooth, type FootPlace } from './jointedMoves';
import type { Side } from './shockTrooperModel';

/** Where the body is on plan, and which way it faces. */
export interface Stance {
	readonly x: number;
	readonly z: number;
	readonly heading: number;
}
export interface Going {
	/** Strides walked so far, how long one is (m), and how fast it goes (m/s). */
	readonly steps: number;
	readonly stride: number;
	readonly speed: number;
}

/** A foot: where the body stood, or will stand, over it. */
interface Foot {
	at: Stance;
	/** How far through the step it is taking it is, 0 to 1; 0 is down. */
	over: number;
	/** That step's own time so far (ms), or null for one that keeps to the stride, picked up `from` of the way into its turn. */
	step: { ms: number | null; readonly from: number } | null;
}
export type Feet = Record<Side, Foot>;

export const TREAD = {
	/** A walking foot is in the air for this much of a stride, and goes this high (m, for one 6.4 m tall). */
	air: 1,
	/** Its feet work this far back of where they stand, in strides: that keeps its long shins off the ground. */
	back: 0.15,
	high: 0.33,
	/** Slower than this it is stopping, and brings its feet under it (m/s). */
	slow: 0.5,
	/** Off its place by less than this it leaves a foot be (m, and radians). */
	off: 0.14,
	round: 0.22,
	/** A step to put that right (ms). */
	ms: 230,
	/** Further off than this, in strides, a foot is out of reach: it is thrown about, and is dragged. */
	reach: 0.78
} as const;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const between = (a: Stance, b: Stance, k: number): Stance => ({
	x: mix(a.x, b.x, k),
	z: mix(a.z, b.z, k),
	heading: a.heading + wrap(b.heading - a.heading) * k
});

/** Both feet under a body that has just come down on them. */
export const feetUnder = (at: Stance): Feet => ({
	L: { at, over: 0, step: null },
	R: { at, over: 0, step: null }
});

/** `feet` `ms` on, the body now at `body`, that was at `was`. */
export function tread(feet: Feet, was: Stance, body: Stance, going: Going, ms: number): void {
	if (ms <= 0) return;
	const { steps, stride, speed } = going;
	const gone = Math.hypot(body.x - was.x, body.z - was.z);
	const walks = speed > TREAD.slow && gone > 1e-6;
	const [ux, uz] = walks ? [(body.x - was.x) / gone, (body.z - was.z) / gone] : [0, 0];
	const spin = wrap(body.heading - was.heading) / ms;
	/** Half of what the body goes while a foot is down. */
	const half = ((2 - TREAD.air) / 2) * stride;
	const back = TREAD.back * stride;
	const on = (d: number, inMs: number): Stance => ({
		x: body.x + ux * d,
		z: body.z + uz * d,
		// It comes down square to where the body will be facing.
		heading: body.heading + Math.max(-0.4, Math.min(0.4, spin * inMs))
	});
	for (const side of ['L', 'R'] as const) {
		const foot = feet[side];
		const other = feet[side === 'L' ? 'R' : 'L'];
		// Down on the whole number, the left on the even ones, and up `air` before its next.
		const late = side === 'L' ? 0 : 1;
		const u = (((steps + late + TREAD.air) % 2) + 2) % 2;
		const swings = u < TREAD.air ? u / TREAD.air : null;
		if (!foot.step) {
			const dx = foot.at.x - body.x;
			const dz = foot.at.z - body.z;
			const turned = Math.abs(wrap(foot.at.heading - body.heading));
			const behind = -(dx * ux + dz * uz);
			// Setting off late into its turn, it takes a quick one of its own.
			if (walks && swings !== null)
				foot.step = swings < 0.6 ? { ms: null, from: swings } : { ms: 0, from: 0 };
			else if (
				!other.step &&
				(walks
					? behind > half * 1.02 + back || turned > 0.6
					: Math.hypot(dx, dz) > TREAD.off || turned > TREAD.round)
			)
				foot.step = { ms: 0, from: 0 };
		}
		const { step } = foot;
		if (step) {
			// Stopped in the middle of one, it puts it down under it.
			if (step.ms === null && !walks) step.ms = foot.over * TREAD.ms;
			const was = smooth(foot.over);
			let to: Stance;
			if (step.ms === null) {
				const left = swings === null ? 0 : (1 - swings) * TREAD.air * stride;
				foot.over =
					swings === null ? 1 : Math.max(foot.over, (swings - step.from) / (1 - step.from));
				to = on(left + half - back, (left / speed) * 1000);
			} else {
				step.ms += ms;
				foot.over = clamp(step.ms / TREAD.ms);
				const left = TREAD.ms * (1 - foot.over);
				to = on(walks ? (speed * left) / 1000 + half * 0.6 - back : 0, left);
			}
			// So much of what is left of the way: a mark that moves makes no jump of it.
			foot.at = between(foot.at, to, foot.over >= 1 ? 1 : 1 - (1 - smooth(foot.over)) / (1 - was));
			if (foot.over >= 1) {
				foot.over = 0;
				foot.step = null;
			}
		}
		const dx = foot.at.x - body.x;
		const dz = foot.at.z - body.z;
		const off = Math.hypot(dx, dz);
		const most = TREAD.reach * stride;
		if (off > most)
			foot.at = { ...foot.at, x: body.x + (dx * most) / off, z: body.z + (dz * most) / off };
	}
}

/** `feet` as the body at `body` has them, in the model's own metres: `scale` is how many times those it is drawn. */
export function footPlaces(feet: Feet, body: Stance, scale: number): Record<Side, FootPlace> {
	const [sin, cos] = [Math.sin(body.heading), Math.cos(body.heading)];
	const place = ({ at, over }: Foot): FootPlace => {
		const [dx, dz] = [(at.x - body.x) / scale, (at.z - body.z) / scale];
		const up = Math.sin(Math.PI * over);
		return {
			x: dx * cos - dz * sin,
			z: dx * sin + dz * cos,
			yaw: wrap(at.heading - body.heading),
			up: TREAD.high * up,
			hang: 0.2 * up * up
		};
	};
	return { L: place(feet.L), R: place(feet.R) };
}
