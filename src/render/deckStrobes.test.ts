import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { PROMETHEUS_DECK } from '../core/intro/launch';
import {
	createDeckStrobes,
	DECK_STROBE_LOOK,
	deckStrobeMarkers,
	deckStrobeUniforms,
	STROBE_PAIRS
} from './deckStrobes';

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

describe('deck strobe layout (#2339, card #2269)', () => {
	it('ships Moderate: a quarter fewer metres between pairs and between pulses than the first look', () => {
		// The first look: 16 pairs, deck wave 0.55 and launch 2.1 lane lengths a second.
		expect(16 / DECK_STROBE_LOOK.pairs).toBeCloseTo(0.75, 1);
		expect(0.55 / DECK_STROBE_LOOK.deck.rate).toBeCloseTo(0.75, 2);
		expect(2.1 / DECK_STROBE_LOOK.launch.rate).toBeCloseTo(0.75, 2);
	});

	it('puts every strobe wholly on the Prometheus deck, none dropped', () => {
		const markers = deckStrobeMarkers();
		expect(markers).toHaveLength(STROBE_PAIRS * 2);
		for (const m of markers) {
			expect(m.minX).toBeGreaterThanOrEqual(PROMETHEUS_DECK.islandX);
			expect(m.maxX).toBeLessThanOrEqual(PROMETHEUS_DECK.bowX);
			expect(m.minZ).toBeGreaterThanOrEqual(PROMETHEUS_DECK.portZ);
			expect(m.maxZ).toBeLessThanOrEqual(PROMETHEUS_DECK.starboardZ);
		}
	});

	it('pulls a wider or longer look back onto the deck instead of drawing off it', () => {
		const wide = deckStrobeMarkers({ ...DECK_STROBE_LOOK, laneHalfWidth: 5000, markerHalfX: 40 });
		for (const m of wide) {
			expect(m.minX).toBeGreaterThanOrEqual(PROMETHEUS_DECK.islandX);
			expect(m.maxX).toBeLessThanOrEqual(PROMETHEUS_DECK.bowX);
			expect(m.minZ).toBeGreaterThanOrEqual(PROMETHEUS_DECK.portZ);
			expect(m.maxZ).toBeLessThanOrEqual(PROMETHEUS_DECK.starboardZ);
		}
	});

	it('builds the mesh from those same markers', () => {
		const engine = new NullEngine();
		const view = createDeckStrobes(new Scene(engine), false);
		const xs = view.mesh.getVerticesData('position')!.filter((_, i) => i % 3 === 0);
		expect(Math.min(...xs)).toBeGreaterThanOrEqual(PROMETHEUS_DECK.islandX);
		expect(Math.max(...xs)).toBeLessThanOrEqual(PROMETHEUS_DECK.bowX);
		view.dispose();
		engine.dispose();
	});
});
