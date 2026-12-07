import { describe, expect, it } from 'vitest';
import { PROMETHEUS_DECK, catapultX, defaultIntroTuning } from '../../core/intro/launch';
import { HULLS } from './looks';
import {
	CATAPULT,
	DEFAULT_SURFACE,
	SURFACES,
	partOf,
	pickSurface,
	surfaceFor,
	surfaceForDevice
} from './surfaces';

describe('pickSurface (?surface=, #183)', () => {
	it('reads each look, case and space tolerant', () => {
		expect(pickSurface('?surface=off').id).toBe('off');
		expect(pickSurface('?surface=A').id).toBe('a');
		expect(pickSurface('?surface= b ').id).toBe('b');
	});

	it('falls back to the shipped guess', () => {
		for (const s of ['', '?surface=', '?surface=zz', '?surface=toString']) {
			expect(pickSurface(s).id).toBe(DEFAULT_SURFACE);
		}
		expect(DEFAULT_SURFACE).not.toBe('off');
	});
});

describe('parts', () => {
	it('tells the Prometheus, the Daedalus, the tower and the gun booms by material', () => {
		expect(partOf('1011')).toBe('carrier');
		// The Daedalus is an amphibious assault ship (Canon.md), not a carrier.
		expect(partOf('1009')).toBe('assault');
		for (const m of ['1016', '1017', '1018']) expect(partOf(m)).toBe('tower');
		for (const m of ['1001', '1002']) expect(partOf(m)).toBe('boom');
		for (const m of ['1010', '1007', '1012', 'toString']) expect(partOf(m)).toBe('hull');
	});
});

describe('the looks', () => {
	it('off varies nothing; every candidate has a deck and panelled sides', () => {
		expect(SURFACES.off.deck).toBeNull();
		expect(SURFACES.off.sides).toBeNull();
		for (const id of ['a', 'b'] as const) {
			expect(SURFACES[id].deck).not.toBeNull();
			expect(SURFACES[id].sides?.rivets).not.toBeNull();
			expect(SURFACES[id].sides?.access).not.toBeNull();
		}
	});

	it('give the Daedalus a flat deck: plated and worn, but no tie-downs or launch lane', () => {
		for (const id of ['a', 'b'] as const) {
			const flat = SURFACES[id].flatDeck!;
			expect(flat).not.toBeNull();
			expect(flat.tieDowns).toBeNull();
			expect(flat.catapult).toBe(false);
			expect(flat.slabs).toBeDefined();
		}
		expect(SURFACES.off.flatDeck).toBeNull();
	});

	it('panel the sides so they read side-on from the spawn, about 6 km out', () => {
		// At the spawn the hull is ~6 km away; at fov 0.83 on 720 px a pixel is ~7 m.
		const pixel = (2 * 6000 * Math.tan(0.83 / 2)) / 720;
		for (const id of ['a', 'b'] as const) {
			const sides = SURFACES[id].sides!;
			const panels = sides.sections!;
			// Panels at least ten pixels across, lined up, and seams that darken a
			// pixel by at least a tenth: what carries the read at that range.
			expect(Math.min(...panels.size) / pixel).toBeGreaterThan(10);
			expect(panels.stagger).toBe(false);
			expect(Math.min(1, panels.width / pixel) * panels.depth).toBeGreaterThan(0.1);
			// Hatches at least four pixels across inside their outline.
			const hatch = sides.access!;
			expect((Math.min(...hatch.size) - 2 * hatch.inset) / pixel).toBeGreaterThan(4);
			// Tone stays subtle: the seams carry it, not a checkerboard.
			expect(sides.tone).toBeLessThanOrEqual(0.08);
		}
	});

	it('only ride on a plated hull: paint-only and off keep their look', () => {
		expect(surfaceFor(HULLS.b, SURFACES.a)).toBe(SURFACES.a);
		expect(surfaceFor(HULLS.c, SURFACES.b)).toBe(SURFACES.b);
		expect(surfaceFor(HULLS.a, SURFACES.a)).toBeNull();
		expect(surfaceFor(HULLS.off, SURFACES.a)).toBeNull();
		expect(surfaceFor(HULLS.b, SURFACES.off)).toBeNull();
	});

	it('keep every dot and seam smaller than the cell it repeats in', () => {
		for (const look of Object.values(SURFACES)) {
			for (const part of [look.sides, look.tower, look.booms]) {
				if (!part) continue;
				if (part.rivets && part.plates) {
					expect(part.rivets.radius * 2).toBeLessThan(part.rivets.spacing);
					expect(part.rivets.inset).toBeLessThan(part.plates.size[1] / 4);
				}
				if (part.access) expect(part.access.inset * 2).toBeLessThan(part.access.size[1]);
			}
			const deck = look.deck;
			if (deck?.tieDowns) expect(deck.tieDowns.radius * 2).toBeLessThan(deck.tieDowns.spacing[1]);
		}
	});

	it('low power drops the pixel-sized detail and keeps the shapes', () => {
		const cheap = surfaceForDevice(SURFACES.b, true);
		expect(cheap.deck?.grain).toBe(0);
		expect(cheap.deck?.tieDowns).toBeNull();
		expect(cheap.deck?.slabs).toBe(SURFACES.b.deck?.slabs);
		expect(cheap.sides?.rivets).toBeNull();
		expect(cheap.sides?.fine).toBeNull();
		expect(cheap.sides?.access).toBe(SURFACES.b.sides?.access);
		expect(cheap.flatDeck?.grain).toBe(0);
		expect(surfaceForDevice(SURFACES.b, false)).toBe(SURFACES.b);
		expect(surfaceForDevice(SURFACES.off, true)).toBe(SURFACES.off);
	});
});

describe('the catapult lane', () => {
	it('runs down the line the fighter is thrown along, from behind its start to the bow', () => {
		expect(CATAPULT.z).toBe(PROMETHEUS_DECK.z);
		expect(CATAPULT.x1).toBeLessThanOrEqual(PROMETHEUS_DECK.bowX);
		expect(CATAPULT.x0).toBeLessThan(catapultX(defaultIntroTuning));
		expect(CATAPULT.x0).toBeGreaterThan(PROMETHEUS_DECK.islandX);
	});
});
