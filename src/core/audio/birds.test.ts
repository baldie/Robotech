import { describe, expect, it } from 'vitest';
import {
	BIRD_CLIPS,
	BIRD_CLIP_NAMES,
	BIRD_SOUND,
	BIRDS_IDLE,
	birdFalloff,
	birdGain,
	birdStepCues,
	pickBirdTake
} from './birds';
import type { Ear } from './intruder';

const ear: Ear = {
	eye: { x: 0, y: 1.6, z: 0 },
	target: { x: 0, y: 1.6, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};

describe('Earth rooftop bird sounds (#3467)', () => {
	it('lands every clip at its target loudness with safe peak headroom below full scale', () => {
		for (const clip of BIRD_CLIP_NAMES) {
			const gain = birdGain(clip);
			const heard = BIRD_CLIPS[clip].lufs + 20 * Math.log10(gain);
			const peak = BIRD_CLIPS[clip].peakDb + 20 * Math.log10(gain);
			expect(heard).toBeCloseTo(BIRD_SOUND.lufs, 6);
			expect(peak).toBeLessThan(-1.5);
		}
	});

	it('holds full level under the roof, carries two streets away, and fades smoothly to silence', () => {
		expect(birdFalloff(0)).toBe(1);
		expect(birdFalloff(BIRD_SOUND.near)).toBe(1);
		expect(birdFalloff(BIRD_SOUND.near + BIRD_SOUND.halfAt)).toBeCloseTo(0.5, 6);
		// Two streets away (~180 m): still clearly audible over the quiet town.
		expect(birdFalloff(180)).toBeGreaterThanOrEqual(0.2);
		expect(birdFalloff(180)).toBeLessThan(0.5);
		// Monotonic decline across the fade-out band.
		expect(birdFalloff(BIRD_SOUND.fadeFrom + 20)).toBeLessThan(birdFalloff(BIRD_SOUND.fadeFrom));
		expect(birdFalloff(BIRD_SOUND.far - 10)).toBeGreaterThan(0);
		expect(birdFalloff(BIRD_SOUND.far)).toBe(0);
		expect(birdFalloff(BIRD_SOUND.far + 50)).toBe(0);
		expect(birdFalloff(-5)).toBe(0);
		expect(birdFalloff(Number.NaN)).toBe(0);
	});

	it('never repeats the same take back to back for 2 or more takes', () => {
		// Two takes: strict alternation regardless of random draws.
		let last = pickBirdTake(BIRDS_IDLE, () => 0, 2);
		expect(last).toBe(0);
		for (let i = 0; i < 6; i++) {
			const next = pickBirdTake(last, () => 0, 2);
			expect(next).not.toBe(last);
			last = next;
		}
		// Three takes: never repeats last and visits every take.
		let prev = pickBirdTake(BIRDS_IDLE, () => 0.1, 3);
		const seen = new Set<number>([prev]);
		const seq = [0, 0.49, 0.5, 0.99, 0.1, 0.8, 0.2, 0.9];
		for (const r of seq) {
			const next = pickBirdTake(prev, () => r, 3);
			expect(next).not.toBe(prev);
			expect(next).toBeGreaterThanOrEqual(0);
			expect(next).toBeLessThan(3);
			seen.add(next);
			prev = next;
		}
		expect(seen).toEqual(new Set([0, 1, 2]));
		// Single take: always 0.
		expect(pickBirdTake(0, () => 0.5, 1)).toBe(0);
	});

	it('turns startled flocks into nearest-first panned cues without back-to-back repeats', () => {
		const mid = () => 0.5;
		expect(birdStepCues(BIRDS_IDLE, undefined, ear, mid)).toEqual({
			state: BIRDS_IDLE,
			cues: []
		});
		expect(birdStepCues(BIRDS_IDLE, { startled: [] }, ear, mid)).toEqual({
			state: BIRDS_IDLE,
			cues: []
		});
		expect(birdStepCues(BIRDS_IDLE, { startled: [{ x: 0, y: 8, z: 10 }] }, null, mid)).toEqual({
			state: BIRDS_IDLE,
			cues: []
		});
		// Out of earshot: ignored and does not advance take state.
		expect(
			birdStepCues(BIRDS_IDLE, { startled: [{ x: BIRD_SOUND.far + 10, y: 8, z: 0 }] }, ear, mid)
		).toEqual({ state: BIRDS_IDLE, cues: [] });

		// Two flocks at once: nearest first, opposite pans, different takes, louder nearer.
		const nearRight = { x: 25, y: 8, z: 0 };
		const farLeft = { x: -120, y: 8, z: 0 };
		const outOfRange = { x: 500, y: 8, z: 0 };
		const first = birdStepCues(
			BIRDS_IDLE,
			{ startled: [farLeft, outOfRange, nearRight] },
			ear,
			() => 0
		);
		expect(first.cues).toHaveLength(2);
		const [a, b] = first.cues;
		expect(a!.pan).toBeGreaterThan(0.4);
		expect(b!.pan).toBeLessThan(-0.4);
		expect(a!.clip).not.toBe(b!.clip);
		expect(a!.gain / birdGain(a!.clip)).toBeGreaterThan(b!.gain / birdGain(b!.clip));
		expect(a!.rate).toBeCloseTo(1 - BIRD_SOUND.rateJitter, 6);

		// Respects voice limit and never repeats the previous step's last take.
		const next = birdStepCues(
			first.state,
			{ startled: [{ x: 0, y: 8, z: 20 }, nearRight] },
			ear,
			() => 0,
			1
		);
		expect(next.cues).toHaveLength(1);
		expect(next.cues[0]!.clip).not.toBe(b!.clip);
		expect(next.cues[0]!.pan).toBeCloseTo(0, 6);
	});
});
