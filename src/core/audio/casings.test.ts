import { describe, expect, it } from 'vitest';
import {
	CASINGS,
	CASINGS_IDLE,
	SHELL_CLIP_NAMES,
	SHELL_CLIPS,
	casingClink,
	pickGunBrass
} from './casings';

const strike = (speed: number, first = true) => ({ at: { x: 0, y: 0, z: 0 }, speed, first });
const ring = (speed: number, surface: 'concrete' | 'grass' = 'concrete', r = 0.5) =>
	casingClink(CASINGS_IDLE, strike(speed), surface, 4, () => r).play!;

describe('pickGunBrass', () => {
	it('is on by default and off only on off, 0, or false (#2310)', () => {
		expect(pickGunBrass('')).toBe(true);
		expect(pickGunBrass('?gunbrass=on')).toBe(true);
		expect(pickGunBrass('?gunbrass=off')).toBe(false);
		expect(pickGunBrass('?gunbrass=OFF')).toBe(false);
		expect(pickGunBrass('?gunbrass=0')).toBe(false);
		expect(pickGunBrass('?gunbrass=false')).toBe(false);
	});
});

describe('casingClink (#2310)', () => {
	it("plays only David's two shell recordings", () => {
		expect(SHELL_CLIP_NAMES).toEqual(['shells_1', 'shells_2']);
	});

	it('plays a whole clatter on the first strike and nothing on a bounce', () => {
		expect(ring(6).clip).toMatch(/^shells_/);
		const bounce = casingClink(CASINGS_IDLE, strike(6, false), 'concrete', 4, () => 0.5);
		expect(bounce.play).toBeNull();
		expect(bounce.state).toBe(CASINGS_IDLE);
	});

	it('never plays the same recording twice running, whatever the dice say', () => {
		let state = CASINGS_IDLE;
		let last = '';
		const seen = new Set<string>();
		for (let i = 0; i < 20; i++) {
			const next = casingClink(state, strike(6), 'concrete', 4, () => 0.3);
			state = next.state;
			expect(next.play!.clip).not.toBe(last);
			last = next.play!.clip;
			seen.add(last);
		}
		expect(seen.size).toBe(2);
	});

	it('levels the two files to the same loudness at the ear', () => {
		const a = casingClink(0, strike(7), 'concrete', 0, () => 0.9).play!;
		const b = casingClink(1, strike(7), 'concrete', 0, () => 0.1).play!;
		expect(a.clip).not.toBe(b.clip);
		const lufsAt = (p: typeof a) => SHELL_CLIPS[p.clip].lufs + 20 * Math.log10(p.gain);
		expect(lufsAt(a)).toBeCloseTo(CASINGS.lufs, 5);
		expect(lufsAt(b)).toBeCloseTo(CASINGS.lufs, 5);
	});

	it('is softer for a softer strike, and quieter and muffled on grass', () => {
		const hard = ring(7);
		const soft = ring(1);
		const grass = ring(7, 'grass');
		expect(soft.gain).toBeLessThan(hard.gain);
		expect(grass.gain).toBeCloseTo(hard.gain * CASINGS.grassGain);
		expect(hard.lowpassHz).toBeNull();
		expect(grass.lowpassHz).toBe(CASINGS.grassLowpassHz);
	});

	it('wanders the pitch play to play, within the jitter', () => {
		const a = ring(5, 'concrete', 0.1);
		const b = ring(5, 'concrete', 0.9);
		expect(a.rate).not.toBe(b.rate);
		for (const p of [a, b]) expect(Math.abs(p.rate - 1)).toBeLessThanOrEqual(CASINGS.jitter);
	});

	it('is silent with the pod high above the floor', () => {
		for (const h of [CASINGS.maxHeightM, Infinity])
			expect(casingClink(CASINGS_IDLE, strike(6), 'concrete', h, () => 0.5).play).toBeNull();
	});
});
