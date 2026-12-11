import { describe, expect, it } from 'vitest';
import {
	JUMP_LUFS,
	jumpSound,
	pickJumpSfx,
	STEP_CLIPS,
	STEP_SLICES,
	STEPS_IDLE,
	stepSound,
	type StepState,
	type StepSurface
} from './steps';

const fixed = (v: number) => () => v;

describe('the pilot’s footsteps (#416)', () => {
	it('play a slice of the surface’s own file, inside it', () => {
		for (const surface of ['concrete', 'grass', 'glass'] as StepSurface[]) {
			const { play } = stepSound(STEPS_IDLE, surface, fixed(0.5));
			expect(play.clip).toBe(STEP_SLICES[surface].clip);
			expect(play.offset + play.duration).toBeLessThanOrEqual(STEP_CLIPS[play.clip].seconds + 1e-9);
			expect(play.gain).toBeGreaterThan(0);
		}
		// The slices never overlap the next step in the file.
		for (const { starts, length } of Object.values(STEP_SLICES))
			for (let i = 1; i < starts.length; i++)
				expect(starts[i]! - starts[i - 1]!).toBeGreaterThanOrEqual(length - 1e-9);
	});

	it('never plays the same step twice in a row', () => {
		let state: StepState = STEPS_IDLE;
		let last = -1;
		for (let i = 0; i < 40; i++) {
			const r = stepSound(state, 'concrete', fixed(0.3));
			expect(r.play.offset).not.toBe(last);
			last = r.play.offset;
			state = r.state;
		}
	});

	it('a landing is the same floor, heavier: louder and slower, more so the harder', () => {
		const step = stepSound(STEPS_IDLE, 'grass', fixed(0.5)).play;
		const soft = stepSound(STEPS_IDLE, 'grass', fixed(0.5), 3).play;
		const hard = stepSound(STEPS_IDLE, 'grass', fixed(0.5), 12).play;
		expect(soft.clip).toBe(step.clip);
		expect(soft.gain).toBeGreaterThan(step.gain);
		expect(hard.gain).toBeGreaterThan(soft.gain);
		expect(soft.rate).toBeLessThan(step.rate);
		expect(hard.rate).toBeLessThan(soft.rate);
	});

	it('grass is quieter underfoot than concrete, glass the sharpest', () => {
		const at = (s: StepSurface) => {
			const { play } = stepSound(STEPS_IDLE, s, fixed(0.5));
			// Loudness at the ear: the file's, moved by the gain.
			return STEP_CLIPS[play.clip].lufs + 20 * Math.log10(play.gain);
		};
		expect(at('grass')).toBeLessThan(at('concrete'));
		expect(at('glass')).toBeGreaterThan(at('concrete'));
	});
});

describe('the pilot’s jump (#757)', () => {
	it('plays David’s whole file, level with the concrete footstep', () => {
		const play = jumpSound(fixed(0.5));
		expect(play.clip).toBe('pilot_jump');
		expect(play.offset + play.duration).toBeLessThanOrEqual(STEP_CLIPS.pilot_jump.seconds + 1e-9);
		const concrete = stepSound(STEPS_IDLE, 'concrete', fixed(0.5)).play;
		const at = (p: { clip: keyof typeof STEP_CLIPS; gain: number }) =>
			STEP_CLIPS[p.clip].lufs + 20 * Math.log10(p.gain);
		expect(at(play)).toBeCloseTo(JUMP_LUFS, 6);
		expect(at(play)).toBeCloseTo(at(concrete), 6);
	});

	it('is silenced by ?jumpsfx=off alone', () => {
		expect(pickJumpSfx('')).toBe(true);
		expect(pickJumpSfx('?jumpsfx=on')).toBe(true);
		for (const off of ['off', '0', 'false']) expect(pickJumpSfx(`?jumpsfx=${off}`)).toBe(false);
	});
});
