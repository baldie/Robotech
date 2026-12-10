import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import type { CassettePhase } from '../../core/cassette/cassette';
import type { CassetteSites, Shop } from '../../core/cassette/sites';
import { ITEM_SIZES } from '../../core/city/kits';
import {
	CASSETTE_TRIANGLES,
	STEREO_COUNTER_TOP,
	TAPE_STAND_TOP,
	cassettePlacements,
	cassetteTriangles,
	createCassetteView,
	stereoCounterGeometry,
	stereoDeckGeometry,
	stereoShows,
	tapeShellGeometry,
	tapeStandGeometry
} from './cassetteView';
import { CITY_LOOK } from './looks';

const shop = (x: number): Shop =>
	({
		building: 0,
		at: { x, y: 0, z: 0 },
		out: { x: 0, z: 1 },
		door: { a: [x - 1, 0], b: [x + 1, 0], y0: 0, y1: 3 }
	}) as unknown as Shop;
const sites = { store: shop(0), stereo: shop(10) } as unknown as CassetteSites;
const eye = { x: 5, y: 1.7, z: 5 };
const items = (phase: CassettePhase) => cassettePlacements(sites, phase, eye).map((p) => p.item);

describe("Minmei's cassette on screen (#450, #539)", () => {
	it('keeps the tape, the stereo and the signs inside the triangles it holds back from the lobbies', () => {
		expect(cassetteTriangles()).toBeLessThanOrEqual(CASSETTE_TRIANGLES);
		const tris = (g: { positions: number[] }) => g.positions.length / 9;
		// The stand-ins are cheaper than the models they stand in for.
		expect(
			tris(tapeStandGeometry()) +
				tris(stereoCounterGeometry()) +
				tris(tapeShellGeometry()) +
				tris(stereoDeckGeometry()) +
				4
		).toBeLessThanOrEqual(CASSETTE_TRIANGLES);
	});

	it('stands the tape and the stereo on their counters, at hand height', () => {
		const top = (g: { positions: number[] }) =>
			Math.max(...g.positions.filter((_, i) => i % 3 === 1));
		const bottom = (g: { positions: number[] }) =>
			Math.min(...g.positions.filter((_, i) => i % 3 === 1));
		expect(bottom(tapeStandGeometry())).toBeCloseTo(0, 5);
		expect(top(tapeStandGeometry())).toBeCloseTo(TAPE_STAND_TOP, 5);
		expect(bottom(stereoCounterGeometry())).toBeCloseTo(0, 5);
		expect(top(stereoCounterGeometry())).toBeCloseTo(STEREO_COUNTER_TOP, 5);
		const stereoTop = STEREO_COUNTER_TOP + ITEM_SIZES['boombox/boombox']![1]!;
		expect(stereoTop).toBeGreaterThan(1.3);
		expect(stereoTop).toBeLessThan(2.2);
		for (const p of cassettePlacements(sites, 'shelf', eye))
			expect(p.y).toBe(p.item === 'tape/tape' ? TAPE_STAND_TOP : STEREO_COUNTER_TOP);
	});

	it("lights the stereo's PLAYING display only once the tape is in, and puts it out when the stereo is destroyed", () => {
		expect(stereoShows('shelf').display).toBe(false);
		expect(stereoShows('carried').display).toBe(false);
		expect(stereoShows('playing').display).toBe(true);
		expect(stereoShows('silent')).toEqual({ stereo: false, display: false });
		expect(items('shelf')).toEqual(['tape/tape', 'boombox/boombox']);
		expect(items('carried')).toEqual(['boombox/boombox']);
		expect(items('playing')).toEqual(['boombox/boombox', 'boombox/display']);
		expect(items('silent')).toEqual([]);
	});

	it('draws nothing far from both shops', () => {
		expect(cassettePlacements(sites, 'playing', { x: 500, y: 2, z: 500 })).toEqual([]);
	});

	it('draws its stand-ins till the models are in, the same before and after play', () => {
		const view = createCassetteView(new Scene(new NullEngine()), sites, CITY_LOOK, false);
		view.frame('carried', eye);
		const before = view.stats();
		expect(before.drawCalls).toBeGreaterThan(0);
		view.frame('playing', eye);
		expect(view.stats()).toEqual(before);
		view.frame('silent', eye);
		expect(view.stats().triangles).toBeLessThan(before.triangles);
		view.dispose();
	});
});
