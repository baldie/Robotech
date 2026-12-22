import { describe, expect, it } from 'vitest';
import { NEW_SDF1_LAYOUT } from '../mission/breach';
import { add, scale } from '../math';
import { SPAWN_POSITION } from '../sdf1';
import { catapultX, defaultIntroTuning, PROMETHEUS_DECK } from '../intro/launch';
import { breachBudget, effectsAwake, EFFECTS_RANGE, pickBreach } from './look';

const { breach: SDF1_BREACH } = NEW_SDF1_LAYOUT;

describe('pickBreach', () => {
	it('defaults to the torn hole', () => {
		expect(pickBreach('')).toBe('torn');
		expect(pickBreach('?intro=0&at=breach')).toBe('torn');
		expect(pickBreach('?breach=nonsense')).toBe('torn');
	});

	it('keeps the old dark box behind ?breach=off', () => {
		expect(pickBreach('?breach=off')).toBe('box');
		expect(pickBreach('?breach=OFF')).toBe('box');
		expect(pickBreach('?breach=box')).toBe('box');
		expect(pickBreach('?breach=torn')).toBe('torn');
	});
});

describe('breachBudget', () => {
	const full = breachBudget({ lowPower: false, reducedMotion: false });
	const low = breachBudget({ lowPower: true, reducedMotion: false });

	it('gives a low-power device fewer particles and a smaller backdrop', () => {
		expect(low.smoke).toBeLessThan(full.smoke);
		expect(low.sparks).toBeLessThan(full.sparks);
		expect(low.backdrop.width).toBeLessThan(full.backdrop.width);
		expect(low.backdrop.height).toBeLessThan(full.backdrop.height);
	});

	it('keeps the backdrop high resolution where it can: the player flies right up to it', () => {
		expect(full.backdrop.width).toBeGreaterThanOrEqual(4096);
		expect(low.backdrop.width).toBeGreaterThanOrEqual(2048);
		// Power-of-two sides, so it mipmaps everywhere.
		for (const b of [full, low]) {
			expect(Math.log2(b.backdrop.width) % 1).toBe(0);
			expect(Math.log2(b.backdrop.height) % 1).toBe(0);
		}
	});

	it('bursts the sparks normally, and lets them trickle steadily for prefers-reduced-motion (#201 review)', () => {
		expect(full.sparkBursts).toBe(true);
		const calm = breachBudget({ lowPower: false, reducedMotion: true });
		expect(calm.sparkBursts).toBe(false);
		// A slow steady trickle: no flashes, a few sparks a second.
		expect(calm.sparkRate).toBeGreaterThan(0);
		expect(calm.sparkRate).toBeLessThanOrEqual(8);
		expect(breachBudget({ lowPower: true, reducedMotion: true }).sparkBursts).toBe(false);
	});

	it('halves the flicker of the sparks for prefers-reduced-motion', () => {
		const calm = breachBudget({ lowPower: false, reducedMotion: true });
		expect(calm.sparks).toBe(Math.round(full.sparks / 2));
		expect(calm.smoke).toBe(full.smoke);
	});
});

describe('effectsAwake', () => {
	const { center, normal } = SDF1_BREACH;

	it('runs the smoke and sparks only when the camera is near enough to see them', () => {
		expect(effectsAwake(add(center, scale(normal, EFFECTS_RANGE * 0.5)))).toBe(true);
		expect(effectsAwake(add(center, scale(normal, EFFECTS_RANGE * 1.5)))).toBe(false);
	});

	it('sleeps from the spawn and the deck, so the fixed screenshots stay repeatable', () => {
		expect(effectsAwake(SPAWN_POSITION)).toBe(false);
		// The parked fighter on the Prometheus, and the camera anywhere near it.
		const parked = {
			x: catapultX(defaultIntroTuning),
			y: PROMETHEUS_DECK.top,
			z: PROMETHEUS_DECK.z
		};
		for (const dx of [-100, 0, 100]) {
			for (const dz of [-100, 0, 100]) {
				expect(effectsAwake({ x: parked.x + dx, y: parked.y + 30, z: parked.z + dz })).toBe(false);
			}
		}
	});
});
