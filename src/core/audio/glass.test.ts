import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { SHATTER, SHATTER_IDLE, stepShatter, type Shatter } from './glass';

/** Twenty panes going over 300 ms, heard frame by frame. */
function ripple(variants = 4) {
	const random = seeded(7);
	let state = SHATTER_IDLE;
	const played: (Shatter & { at: number })[] = [];
	for (let at = 0; at <= 1000; at += 16) {
		const heard = at <= 300 ? [{ distance: 20 + at / 30, shop: true }] : [];
		const step = stepShatter(state, at, heard, variants, random);
		state = step.state;
		if (step.play) played.push({ ...step.play, at });
	}
	return played;
}

describe('the shatters of a ripple', () => {
	it('plays a cascade, not a wash: fewer shatters than breaks, spaced by the gap', () => {
		const played = ripple();
		expect(played.length).toBeGreaterThan(3);
		expect(played.length).toBeLessThan(19);
		const close = played.filter((p, i) => i > 0 && p.at - played[i - 1]!.at < SHATTER.gapMs);
		expect(close).toEqual([]);
	});

	it('leads with the loudest, and tails off to a floor', () => {
		const played = ripple();
		const first = played[0]!.gain;
		expect(played.slice(1).every((p) => p.gain < first)).toBe(true);
		expect(played.at(-1)!.gain).toBeGreaterThan(0);
	});

	it('never plays the same sound twice running', () => {
		const played = ripple();
		const repeats = played.filter((p, i) => i > 0 && p.variant === played[i - 1]!.variant);
		expect(repeats).toEqual([]);
		expect(ripple(1).every((p) => p.variant === 0)).toBe(true);
	});

	it('starts a new cascade, at full level, after a quiet spell', () => {
		const random = seeded(1);
		const a = stepShatter(SHATTER_IDLE, 0, [{ distance: 10, shop: false }], 4, random);
		const b = stepShatter(a.state, 100, [{ distance: 10, shop: false }], 4, random);
		const c = stepShatter(
			b.state,
			100 + SHATTER.cascadeMs + 1,
			[{ distance: 10, shop: false }],
			4,
			random
		);
		expect(b.play!.gain).toBeLessThan(a.play!.gain);
		expect(c.play!.gain).toBeCloseTo(a.play!.gain, 5);
	});

	it('is quieter far off and silent past the farthest', () => {
		const random = seeded(2);
		const near = stepShatter(SHATTER_IDLE, 0, [{ distance: 5, shop: true }], 4, random).play!;
		const far = stepShatter(SHATTER_IDLE, 0, [{ distance: 200, shop: true }], 4, random).play!;
		expect(far.gain).toBeLessThan(near.gain);
		expect(
			stepShatter(SHATTER_IDLE, 0, [{ distance: SHATTER.farthest + 1, shop: true }], 4, random).play
		).toBeNull();
	});
});

describe('the shatters at once (#225)', () => {
	it('sound three at a time on desktop, two on low power', () => {
		expect(SHATTER.voices).toEqual({ desktop: 3, lowPower: 2 });
	});
});

describe('glass in the building the pilot hides in (#719)', () => {
	it('plays clear when the nearest break is inside it, else as ever', () => {
		const inside = stepShatter(
			SHATTER_IDLE,
			0,
			[
				{ distance: 4, shop: false, inside: true },
				{ distance: 30, shop: false }
			],
			4,
			() => 0
		);
		expect(inside.play?.inside).toBe(true);
		const outside = stepShatter(
			SHATTER_IDLE,
			0,
			[
				{ distance: 4, shop: false },
				{ distance: 30, shop: false, inside: true }
			],
			4,
			() => 0
		);
		expect(outside.play).not.toHaveProperty('inside');
	});
});
