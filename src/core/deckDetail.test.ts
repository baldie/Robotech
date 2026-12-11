import { describe, expect, it } from 'vitest';
import { seeded } from './breach/random';
import {
	CARRIER_UV_PER_CANON_METRE,
	cuts,
	DECK_DETAIL,
	deckDetailScale,
	paintDeckDetail,
	pickDeckDetail,
	takesDeckDetail
} from './deckDetail';
import { SDF1_SCALE } from './sdf1';

describe('deckDetailScale (#636: the deck tiled at the fighter’s scale)', () => {
	it('repeats the tile so one spans tileMetres of deck, the same both ways', () => {
		const { u, v } = deckDetailScale(64);
		// One tile's worth of the map, in canon metres, times the ship's scale.
		expect((1 / u / CARRIER_UV_PER_CANON_METRE.u) * SDF1_SCALE).toBeCloseTo(64, 6);
		expect((1 / v / CARRIER_UV_PER_CANON_METRE.v) * SDF1_SCALE).toBeCloseTo(64, 6);
	});
	it('the map is near enough square in metres: no stretch along the runway', () => {
		// 2048x1024 px: pixels a metre along u and v agree within 2%.
		const pxU = CARRIER_UV_PER_CANON_METRE.u * 2048;
		const pxV = CARRIER_UV_PER_CANON_METRE.v * 1024;
		expect(Math.abs(pxU / pxV - 1)).toBeLessThan(0.02);
	});
});

describe('pickDeckDetail and takesDeckDetail', () => {
	it('is on by default, off with ?deckdetail=off', () => {
		expect(pickDeckDetail('')).toBe(true);
		expect(pickDeckDetail('?deckdetail=OFF')).toBe(false);
		expect(pickDeckDetail('?deckdetail=on')).toBe(true);
	});
	it('goes on the carriers’ map only', () => {
		expect(takesDeckDetail('ARMD map')).toBe(true);
		for (const name of ['body map', 'ARMD thrust n ARM', 'black']) {
			expect(takesDeckDetail(name)).toBe(false);
		}
	});
});

describe('cuts', () => {
	it('closes the period with pieces near the asked range', () => {
		const rnd = seeded(1);
		for (let k = 0; k < 20; k++) {
			const seams = cuts(512, 80, 176, rnd);
			const pieces = seams.map((s, i) => (seams[(i + 1) % seams.length]! - s + 512) % 512 || 512);
			expect(pieces.reduce((a, b) => a + b, 0)).toBe(512);
			for (const p of pieces) {
				expect(p).toBeGreaterThan(40);
				expect(p).toBeLessThan(260);
			}
		}
	});
});

describe('paintDeckDetail', () => {
	const px = paintDeckDetail();
	const { size } = DECK_DETAIL;
	/** One channel's mean, min and max. */
	const stats = (c: number) => {
		let sum = 0,
			min = 255,
			max = 0;
		for (let i = c; i < px.length; i += 4) {
			sum += px[i]!;
			min = Math.min(min, px[i]!);
			max = Math.max(max, px[i]!);
		}
		return { mean: sum / (size * size), min, max };
	};

	it('is a square RGBA tile of the asked size', () => {
		expect(px.length).toBe(size * size * 4);
	});
	it('averages neutral in every channel, so its mips fade to the paint (no repeat from afar)', () => {
		for (const c of [0, 1, 2, 3]) expect(Math.abs(stats(c).mean - 127.5)).toBeLessThan(1);
	});
	it('stays a detail, not a repaint: albedo within a modest band of neutral', () => {
		const { min, max } = stats(0);
		expect(min).toBeGreaterThan(90);
		expect(max).toBeLessThan(165);
	});
	it('is the same tile every run', () => {
		const again = paintDeckDetail();
		let same = again.length === px.length;
		for (let i = 0; same && i < px.length; i++) same = again[i] === px[i];
		expect(same).toBe(true);
	});
});
