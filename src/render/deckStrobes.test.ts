import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { PROMETHEUS_DECK } from '../core/intro/launch';
import {
	createDeckStrobes,
	deckStrobeUniforms,
	pickDeckStrobeSpacing,
	pickDeckStrobes,
	STROBE_PAIRS,
	strobePairsFor
} from './deckStrobes';

describe('pickDeckStrobes', () => {
	it('is off by default and turns on with ?deckstrobes=on', () => {
		expect(pickDeckStrobes('')).toBe(false);
		expect(pickDeckStrobes('?deckstrobes=off')).toBe(false);
		expect(pickDeckStrobes('?deckstrobes=on')).toBe(true);
		expect(pickDeckStrobes('?foo=1&deckstrobes=ON')).toBe(true);
	});
});

describe('deckStrobeUniforms', () => {
	it('returns steady dim markers with no chase pulse when reduced motion is preferred', () => {
		const deck = deckStrobeUniforms('deck', 1500, true);
		const launch = deckStrobeUniforms('launch', 500, true);
		expect(deck.pulse).toBe(0);
		expect(launch.pulse).toBe(0);
		expect(deck.base).toBeGreaterThan(0);
		expect(deck.base).toBeLessThan(0.5);
	});

	it('advances a slow bow-ward wave during deck phase', () => {
		const t0 = deckStrobeUniforms('deck', 0, false);
		const t1 = deckStrobeUniforms('deck', 1000, false);
		expect(t0.pulse).toBeGreaterThan(0);
		expect(t1.wavePos).toBeGreaterThan(t0.wavePos);
	});

	it('snaps to a faster, brighter chase ripple during launch phase', () => {
		const deck0 = deckStrobeUniforms('deck', 0, false);
		const deck1 = deckStrobeUniforms('deck', 250, false);
		const launch0 = deckStrobeUniforms('launch', 0, false);
		const launch1 = deckStrobeUniforms('launch', 250, false);
		const deckRate = deck1.wavePos - deck0.wavePos;
		const launchRate = launch1.wavePos - launch0.wavePos;
		expect(launchRate).toBeGreaterThan(deckRate * 2);
		expect(launch0.pulse).toBeGreaterThanOrEqual(deck0.pulse);
	});

	it('settles to steady dim markers once airborne', () => {
		const flight = deckStrobeUniforms('flight', 3000, false);
		const none = deckStrobeUniforms(null, 0, false);
		expect(flight.pulse).toBe(0);
		expect(none.pulse).toBe(0);
		expect(flight.base).toBeGreaterThan(0);
		expect(flight.base).toBeLessThan(0.5);
	});
});

describe('createDeckStrobes', () => {
	let engine: NullEngine | null = null;
	afterEach(() => {
		engine?.dispose();
		engine = null;
	});

	it('builds a single low-triangle mesh along PROMETHEUS_DECK.top + 0.08 with no shadows', () => {
		engine = new NullEngine();
		const scene = new Scene(engine);
		const view = createDeckStrobes(scene, false);

		expect(view.mesh.getTotalIndices() / 3).toBe(STROBE_PAIRS * 4);
		expect(view.mesh.getTotalIndices() / 3).toBeLessThan(100);
		expect(view.mesh.receiveShadows).toBe(false);
		expect(view.mesh.isPickable).toBe(false);

		const positions = view.mesh.getVerticesData('position');
		expect(positions).not.toBeNull();
		const expectedY = PROMETHEUS_DECK.top + 0.08;
		for (let i = 1; i < positions!.length; i += 3) {
			expect(positions![i]).toBeCloseTo(expectedY, 4);
		}

		// Calling update across all phases does not throw
		view.update('title', 0);
		view.update('deck', 1200);
		view.update('launch', 400);
		view.update('flight', 2000);
		view.update(null, 0);
		view.dispose();
	});
});

describe('deck strobe spacing (#2276, card #2269)', () => {
	let engine: NullEngine | null = null;
	afterEach(() => {
		engine?.dispose();
		engine = null;
	});

	it('is today’s spacing unless the link says moderate or dense', () => {
		expect(pickDeckStrobeSpacing('')).toBe('current');
		expect(pickDeckStrobeSpacing('?strobespacing=current')).toBe('current');
		expect(pickDeckStrobeSpacing('?strobespacing=bogus')).toBe('current');
		expect(pickDeckStrobeSpacing('?strobespacing=moderate')).toBe('moderate');
		expect(pickDeckStrobeSpacing('?x=1&strobespacing=DENSE')).toBe('dense');
	});

	it('closes the gap between pairs by 25 % (moderate) and half (dense)', () => {
		expect(strobePairsFor('current')).toBe(STROBE_PAIRS);
		expect(STROBE_PAIRS / strobePairsFor('moderate')).toBeCloseTo(0.75, 1);
		expect(strobePairsFor('dense')).toBe(STROBE_PAIRS * 2);
		for (const spacing of ['current', 'moderate', 'dense'] as const) {
			engine?.dispose();
			engine = new NullEngine();
			const view = createDeckStrobes(new Scene(engine), false, spacing);
			expect(view.mesh.getTotalIndices() / 3).toBe(strobePairsFor(spacing) * 4);
			view.dispose();
		}
	});

	it('shortens the pulse interval by the same scale, keeping brightness', () => {
		for (const phase of ['deck', 'launch'] as const) {
			const a = deckStrobeUniforms(phase, 1000, false, 'current');
			const b = deckStrobeUniforms(phase, 750, false, 'moderate');
			const c = deckStrobeUniforms(phase, 500, false, 'dense');
			expect(b.wavePos).toBeCloseTo(a.wavePos, 6);
			expect(c.wavePos).toBeCloseTo(a.wavePos, 6);
			expect(b.pulse).toBe(a.pulse);
			expect(c.base).toBe(a.base);
			expect(c.waveWidth).toBe(a.waveWidth);
		}
	});
});
