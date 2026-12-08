import { describe, expect, it } from 'vitest';
import {
	pickAmbienceLevel,
	pickWhooshLevel,
	stepWhoosh,
	turnRate,
	WHOOSH_GAIN,
	WHOOSH_GAP_MS,
	WHOOSH_IDLE,
	WHOOSH_REPEAT_GAIN,
	WHOOSH_REPEAT_MS,
	type Whoosh,
	type WhooshState
} from './ambience';
import { defaultTouchTuning, touchCommands } from '../input/touch';

/** Feeds `rolls` one 16 ms frame each; returns every whoosh with the frame it fired on. */
function play(rolls: number[], start: WhooshState = WHOOSH_IDLE, dtMs = 16) {
	let state = start;
	const fired: { frame: number; whoosh: Whoosh }[] = [];
	rolls.forEach((roll, frame) => {
		const step = stepWhoosh(state, roll, dtMs);
		state = step.state;
		if (step.whoosh) fired.push({ frame, whoosh: step.whoosh });
	});
	return { fired, state };
}

const hold = (roll: number, frames: number) => Array<number>(frames).fill(roll);

describe('stepWhoosh', () => {
	it('is silent while the craft holds level', () => {
		expect(play(hold(0, 300)).fired).toEqual([]);
	});

	it('whooshes once as a bank starts, not every frame it is held', () => {
		const { fired } = play([...hold(0, 5), ...hold(1, 60)]);
		expect(fired).toHaveLength(1);
		expect(fired[0]!.frame).toBe(5);
	});

	it('ignores a small wobble of the stick, as tilt and drag give', () => {
		expect(play([0, 0.3, 0.1, 0.4, 0.2, 0.35, 0]).fired).toEqual([]);
	});

	it('scales with the roll rate: a harder bank is louder and brighter', () => {
		const soft = play([0, 0.55]).fired[0]!.whoosh;
		const hard = play([0, 1]).fired[0]!.whoosh;
		expect(hard.gain).toBeCloseTo(WHOOSH_GAIN);
		expect(soft.gain).toBeLessThan(hard.gain);
		expect(soft.rate).toBeLessThan(hard.rate);
		expect(soft.gain).toBeGreaterThan(0);
	});

	it('rate-limits quick taps: one whoosh per gap, however fast the stick flicks', () => {
		// Tap, release, tap, release... every 4 frames (64 ms) for a second.
		const taps = Array.from({ length: 64 }, (_, i) => (i % 4 < 2 ? 1 : 0));
		const { fired } = play(taps);
		expect(fired.length).toBeGreaterThan(1);
		for (let i = 1; i < fired.length; i++) {
			expect((fired[i]!.frame - fired[i - 1]!.frame) * 16).toBeGreaterThanOrEqual(WHOOSH_GAP_MS);
		}
	});

	it('whooshes again when the bank reverses straight through, without levelling off', () => {
		const frames = Math.ceil(WHOOSH_GAP_MS / 16) + 2;
		const { fired } = play([0, ...hold(-1, frames), ...hold(1, 4)]);
		expect(fired.map((f) => f.frame)).toEqual([1, frames + 1]);
	});

	it('repeats, softer, while a roll is held, so a long roll is not silent', () => {
		const frames = Math.ceil((2.5 * WHOOSH_REPEAT_MS) / 16);
		const { fired } = play([0, ...hold(1, frames)]);
		expect(fired).toHaveLength(3);
		expect(fired[1]!.whoosh.gain).toBeCloseTo(WHOOSH_GAIN * WHOOSH_REPEAT_GAIN);
		expect((fired[1]!.frame - fired[0]!.frame) * 16).toBeGreaterThanOrEqual(WHOOSH_REPEAT_MS);
	});

	it('does not count time that never passed: a zero or bad frame changes nothing', () => {
		const { state } = play([0, 1]);
		expect(stepWhoosh(state, 1, 0).state).toEqual(state);
		expect(stepWhoosh(state, Number.NaN, 16).whoosh).toBeNull();
	});
});

describe('ambience switches', () => {
	it('are on by default, off with =off, and trim with =<dB>', () => {
		expect(pickWhooshLevel('')).toBe(1);
		expect(pickAmbienceLevel('')).toBe(1);
		expect(pickWhooshLevel('?whoosh=off')).toBeNull();
		expect(pickAmbienceLevel('?ambience=off')).toBeNull();
		expect(pickAmbienceLevel('?ambience=-6')).toBeCloseTo(0.501, 3);
		// One does not turn off the other.
		expect(pickAmbienceLevel('?whoosh=off')).toBe(1);
	});
});

describe('turnRate: every input that turns the craft can whoosh (#228 review)', () => {
	/** The tilt scheme's commands for a device tilted to `yaw` (-1..1), no fingers down. */
	const tilt = (yaw: number) =>
		touchCommands(
			{ scheme: 'tilt', fingers: [], radius: 60, tilt: { pitch: 0, yaw }, throttle: 0.5 },
			defaultTouchTuning
		);
	/** Two seconds of 16 ms frames of `yaw(frame)`, through turnRate and stepWhoosh. */
	const fly = (yaw: (frame: number) => number) => {
		const frames = Array.from({ length: 125 }, (_, i) => {
			const c = tilt(yaw(i));
			return turnRate(c.roll, c.yaw);
		});
		return play([0, ...frames]).fired;
	};

	it('takes the larger of the roll and the yaw, with its side', () => {
		expect(turnRate(0, 0)).toBe(0);
		expect(turnRate(0.3, -0.8)).toBe(-0.8);
		expect(turnRate(-1, 0.4)).toBe(-1);
		expect(turnRate(Number.NaN, 0.6)).toBe(0.6);
	});

	it('whooshes on a full phone tilt, which steers by yaw alone', () => {
		expect(tilt(1).roll).toBe(0);
		expect(fly(() => 1).length).toBeGreaterThanOrEqual(1);
	});

	it('gives a smaller tilt a quieter whoosh than a full one', () => {
		const small = fly(() => 0.6)[0]!.whoosh;
		const full = fly(() => 1)[0]!.whoosh;
		expect(small.gain).toBeLessThan(full.gain);
		expect(small.rate).toBeLessThan(full.rate);
	});

	it('cannot be spammed by tilt noise', () => {
		let seed = 7;
		const noise = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32 - 0.5) * 2;
		// Jitter around level: never a whoosh.
		expect(fly(() => 0.15 * noise())).toEqual([]);
		// A held half tilt that wobbles across the trigger: the first bank, then at most one repeat.
		expect(fly(() => 0.5 + 0.2 * noise()).length).toBeLessThanOrEqual(2);
	});
});
