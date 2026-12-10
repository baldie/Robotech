import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import type { CassettePhase } from '../../core/cassette/cassette';
import { OWN_DESK, OWN_DESK_TOP, type CassetteSites, type Shop } from '../../core/cassette/sites';
import { ITEM_SIZES } from '../../core/city/kits';
import {
	CASSETTE_TRIANGLES,
	cassettePlacements,
	cassetteTriangles,
	createCassetteView,
	deskGeometry,
	deskPlacements,
	stereoDeckGeometry,
	stereoShows,
	tapeShellGeometry
} from './cassetteView';
import { CITY_LOOK } from './looks';

const shop = (x: number, desk: Shop['desk'] = null, top = OWN_DESK_TOP): Shop =>
	({
		building: x,
		at: { x, y: 0, z: 0 },
		out: { x: 0, z: 1 },
		door: { a: [x - 1, 0], b: [x + 1, 0], y0: 0, y1: 3 },
		sign: null,
		desk,
		top,
		yaw: 0.3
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
			2 * tris(deskGeometry()) + tris(tapeShellGeometry()) + tris(stereoDeckGeometry()) + 4
		).toBeLessThanOrEqual(CASSETTE_TRIANGLES);
	});

	it('rests the tape and the stereo on the desktop, square to the desk (#655)', () => {
		const top = (g: { positions: number[] }) =>
			Math.max(...g.positions.filter((_, i) => i % 3 === 1));
		const bottom = (g: { positions: number[] }) =>
			Math.min(...g.positions.filter((_, i) => i % 3 === 1));
		// The desk's stand-in is the desk's height; the stand-ins on it start at its top.
		expect(bottom(deskGeometry())).toBeCloseTo(0, 5);
		expect(top(deskGeometry())).toBeCloseTo(OWN_DESK_TOP, 5);
		expect(OWN_DESK_TOP).toBeCloseTo(ITEM_SIZES[OWN_DESK]![1]!, 5);
		expect(bottom(tapeShellGeometry())).toBeCloseTo(0, 5);
		expect(bottom(stereoDeckGeometry())).toBeCloseTo(0, 5);
		// The models rest at the desktop, `top` over the floor, turned as the desk is.
		const placed = cassettePlacements(sites, 'shelf', eye);
		expect(placed.map((p) => p.item)).toEqual(['tape/tape', 'boombox/boombox']);
		for (const p of placed) {
			expect(p.y).toBeCloseTo(OWN_DESK_TOP, 5);
			expect(p.yaw).toBe(0.3);
		}
		// On a shop's own table: its top, whatever height it is.
		const onTable = { store: shop(0, 'office/table-high', 0.98), stereo: shop(10) };
		expect(cassettePlacements(onTable, 'shelf', eye)[0]!.y).toBeCloseTo(0.98, 5);
		const stereoTop = OWN_DESK_TOP + ITEM_SIZES['boombox/boombox']![1]!;
		expect(stereoTop).toBeGreaterThan(1.3);
		expect(stereoTop).toBeLessThan(2.2);
	});

	it('brings a desk in only where the shop had none with room, and not into a fallen shop', () => {
		expect(deskPlacements(sites, eye).map((p) => [p.item, p.x, p.y])).toEqual([
			[OWN_DESK, 0, 0],
			[OWN_DESK, 10, 0]
		]);
		const onTable = { store: shop(0, 'office/desk'), stereo: shop(10) };
		expect(deskPlacements(onTable, eye).map((p) => p.x)).toEqual([10]);
		expect(deskPlacements(sites, eye, (b) => b === 10).map((p) => p.x)).toEqual([0]);
		expect(deskPlacements(sites, { x: 500, y: 2, z: 500 })).toEqual([]);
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
