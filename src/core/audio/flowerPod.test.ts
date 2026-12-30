import { describe, expect, it } from 'vitest';
import { FLOWER_POD, nextSnap, podPickup, podSnapTakes } from './flowerPod';
import { loudness, SYNTH_RATE } from './invidSynth';

const energy = (pcm: Float32Array, from: number, to: number) =>
	pcm
		.subarray(Math.round(from * SYNTH_RATE), Math.round(to * SYNTH_RATE))
		.reduce((sum, v) => sum + v * v, 0);

describe('a pod torn from a Flower of Life, made in code (#3459)', () => {
	const { snap, pickup } = FLOWER_POD;
	const snaps = podSnapTakes();
	const inHand = podPickup();

	it('is levelled, never clips, opens and closes on silence, and carries on a phone', () => {
		for (const [pcm, lufs] of [
			...snaps.map((s) => [s, snap.lufs] as const),
			[inHand, pickup.lufs] as const
		]) {
			expect(Math.abs(loudness(pcm) - lufs)).toBeLessThan(1);
			expect(loudness(pcm, 300)).toBeGreaterThan(lufs - 5);
			expect(pcm.every((v) => Math.abs(v) < 0.9)).toBe(true);
			expect(Math.abs(pcm[0]!)).toBeLessThan(1e-4);
			expect(Math.abs(pcm.at(-1)!)).toBeLessThan(1e-4);
		}
	});

	it('cracks first and stays wet after, and is over before the hand could pull again', () => {
		for (const pcm of snaps) {
			const crack = energy(pcm, 0, 0.08);
			const wet = energy(pcm, 0.1, 0.3);
			expect(crack).toBeGreaterThan(wet);
			expect(wet).toBeGreaterThan(crack * 0.05);
		}
		expect(pickup.afterS + pickup.seconds).toBeLessThan(1);
	});

	it('tears differently each time, never the same take twice running', () => {
		expect(snaps).toHaveLength(snap.takes);
		expect(snaps[0]!.some((v, i) => Math.abs(v - snaps[1]![i]!) > 0.01)).toBe(true);
		let last = -1;
		for (let i = 0; i < 12; i++) {
			const next = nextSnap(last, () => 0.3);
			expect(next).not.toBe(last);
			last = next;
		}
	});
});
