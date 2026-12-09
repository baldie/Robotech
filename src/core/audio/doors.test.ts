import { describe, expect, it } from 'vitest';
import { DOOR_CLIPS, DOOR_JITTER, DOOR_LUFS, DOOR_NEAR, DOORS_IDLE, doorSound } from './doors';

describe('the shutters’ sounds (#420)', () => {
	it('opens on door_1 or door_2, never the same twice running, and closes on door_3', () => {
		let state = DOORS_IDLE;
		const heard: string[] = [];
		for (let i = 0; i < 8; i++) {
			const next = doorSound(state, 'open', 1, () => 0.1);
			state = next.state;
			heard.push(next.play.clip);
		}
		expect(new Set(heard)).toEqual(new Set(['door_1', 'door_2']));
		for (let i = 1; i < heard.length; i++) expect(heard[i]).not.toBe(heard[i - 1]);
		expect(doorSound(state, 'close', 1, Math.random).play.clip).toBe('door_3');
	});

	it('lands at its level beside the pilot and falls off as one over distance', () => {
		const near = doorSound(DOORS_IDLE, 'close', 0.5, () => 0.5).play;
		expect(20 * Math.log10(near.gain) + DOOR_CLIPS.door_3.lufs).toBeCloseTo(DOOR_LUFS.close);
		const far = doorSound(DOORS_IDLE, 'close', DOOR_NEAR * 4, () => 0.5).play;
		expect(far.gain / near.gain).toBeCloseTo(0.25);
		expect(near.gain).toBeLessThan(1);
	});

	it('wanders in pitch only a little', () => {
		for (const r of [0, 0.5, 0.999]) {
			const { rate } = doorSound(DOORS_IDLE, 'open', 1, () => r).play;
			expect(Math.abs(rate - 1)).toBeLessThanOrEqual(DOOR_JITTER + 1e-9);
		}
	});
});
