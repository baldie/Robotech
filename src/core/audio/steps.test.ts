import { describe, expect, it } from 'vitest';
import {
	JUMP_LUFS,
	jumpSound,
	pickJumpSfx,
	STEP_CLIPS,
	STEP_SLICES,
	STEP_STRETCH,
	STEPS_IDLE,
	stepSound,
	type StepState,
	type StepSurface
} from './steps';

const fixed = (v: number) => () => v;

describe('the pilot’s footsteps (#416)', () => {
	it('play a slice of the surface’s own file, inside it', () => {
		for (const surface of Object.keys(STEP_SLICES) as StepSurface[]) {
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

describe('indoors and on metal (#1257)', () => {
	it('step at the concrete’s cadence: each run sped up by its period over the concrete’s', () => {
		for (const clip of ['footsteps_indoor', 'footsteps_metal'] as const) {
			const { period, atempo } = STEP_STRETCH[clip];
			expect(atempo).toBeCloseTo(period / STEP_STRETCH.period, 3);
		}
		// Their slices, read off the stretched masters, are a concrete step apart, give or take.
		for (const surface of ['indoor', 'metal'] as const) {
			const { starts, length } = STEP_SLICES[surface];
			expect(length).toBeLessThanOrEqual(STEP_SLICES.concrete.length);
			const gaps = starts.slice(1).map((t, i) => t - starts[i]!);
			const single = gaps.filter((g) => g < 1.5 * STEP_STRETCH.period);
			const mean = single.reduce((a, b) => a + b, 0) / single.length;
			expect(mean).toBeGreaterThan(STEP_STRETCH.period - 0.02);
			expect(mean).toBeLessThan(STEP_STRETCH.period + 0.02);
		}
	});

	it('indoor sits at the concrete’s level, metal a shade over', () => {
		const at = (s: StepSurface) => {
			const { play } = stepSound(STEPS_IDLE, s, fixed(0.5));
			return STEP_CLIPS[play.clip].lufs + 20 * Math.log10(play.gain);
		};
		expect(at('indoor')).toBeCloseTo(at('concrete'), 6);
		expect(at('metal')).toBeGreaterThan(at('concrete'));
		expect(at('metal')).toBeLessThan(at('glass') + 1e-9);
	});
});

describe('wooden floors on Earth (#3456)', () => {
	it('plays slices of David’s wood run without repeating the same step back to back', () => {
		let state: StepState = STEPS_IDLE;
		const seen = new Set<number>();
		let last = -1;
		for (let i = 0; i < 40; i++) {
			const r = stepSound(state, 'wood', () => (i * 0.37) % 1);
			expect(r.play.clip).toBe('earth_footstep_wood_loop');
			expect(r.play.offset).not.toBe(last);
			expect(r.play.offset + r.play.duration).toBeLessThanOrEqual(
				STEP_CLIPS.earth_footstep_wood_loop.seconds + 1e-9
			);
			seen.add(r.play.offset);
			last = r.play.offset;
			state = r.state;
		}
		expect(seen.size).toBe(STEP_SLICES.wood.starts.length);
	});

	it('sits a shade over indoor concrete and lands heavier after a jump', () => {
		const at = (s: StepSurface) => {
			const { play } = stepSound(STEPS_IDLE, s, fixed(0.5));
			return STEP_CLIPS[play.clip].lufs + 20 * Math.log10(play.gain);
		};
		expect(at('wood')).toBeGreaterThan(at('indoor'));
		expect(at('wood')).toBeLessThan(at('glass') + 1e-9);
		const step = stepSound(STEPS_IDLE, 'wood', fixed(0.5)).play;
		const landed = stepSound(STEPS_IDLE, 'wood', fixed(0.5), 6).play;
		expect(landed.gain).toBeGreaterThan(step.gain);
		expect(landed.rate).toBeLessThan(step.rate);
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
