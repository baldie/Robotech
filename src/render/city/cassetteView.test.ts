import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { CassettePhase } from '../../core/cassette/cassette';
import { OWN_DESK, OWN_DESK_TOP, type CassetteSites, type Shop } from '../../core/cassette/sites';
import { ITEM_SIZES } from '../../core/city/kits';
import {
	CASSETTE_LOOK,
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

const shop = (x: number, top = OWN_DESK_TOP): Shop =>
	({
		building: x,
		at: { x, y: 0, z: 0 },
		out: { x: 0, z: 1 },
		door: { a: [x - 1, 0], b: [x + 1, 0], y0: 0, y1: 3 },
		sign: null,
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
		// At its shop's `top`, whatever height that is.
		const higher = { store: shop(0, 0.98), stereo: shop(10) };
		expect(cassettePlacements(higher, 'shelf', eye)[0]!.y).toBeCloseTo(0.98, 5);
	});

	it('draws the boombox at half its kit, a real one’s size on the desk, its display with it (#748)', () => {
		expect(CASSETTE_LOOK.boombox).toBe(0.5);
		const placed = cassettePlacements(sites, 'playing', eye);
		const box = placed.find((p) => p.item === 'boombox/boombox')!;
		const display = placed.find((p) => p.item === 'boombox/display')!;
		// The display scales with the box about the same point, so it stays on its face.
		expect(box.scale).toBe(CASSETTE_LOOK.boombox);
		expect(display.scale).toBe(box.scale);
		expect([display.x, display.y, display.z, display.yaw]).toEqual([box.x, box.y, box.z, box.yaw]);
		// The tape on its own desk is not scaled.
		expect(cassettePlacements(sites, 'shelf', eye)[0]!.scale).toBe(1);
		// About 0.7 m long and 0.5 m tall: a real boombox, its top at a standing pilot's chest.
		const size = ITEM_SIZES['boombox/boombox']!;
		const [w, h, d] = [0, 1, 2].map((i) => size[i]! * box.scale) as [number, number, number];
		expect(w).toBeGreaterThan(0.55);
		expect(w).toBeLessThan(0.8);
		expect(h).toBeGreaterThan(0.4);
		expect(h).toBeLessThan(0.6);
		expect(w).toBeLessThan(ITEM_SIZES[OWN_DESK]![0]!);
		expect(d).toBeLessThan(ITEM_SIZES[OWN_DESK]![2]!);
		const stereoTop = OWN_DESK_TOP + h;
		expect(stereoTop).toBeGreaterThan(1.1);
		expect(stereoTop).toBeLessThan(1.4);
		// The stand-in deck is halved with it, and stays inside the model's footprint.
		const g = stereoDeckGeometry();
		const xs = g.positions.filter((_, i) => i % 3 === 0);
		const ys = g.positions.filter((_, i) => i % 3 === 1);
		expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(w + 1e-6);
		expect(Math.max(...ys)).toBeLessThanOrEqual(h + 1e-6);
	});

	it('stands a desk under each, near the eye, and none in a fallen shop', () => {
		expect(deskPlacements(sites, eye).map((p) => [p.item, p.x, p.y])).toEqual([
			[OWN_DESK, 0, 0],
			[OWN_DESK, 10, 0]
		]);
		expect(deskPlacements(sites, eye, (b) => b === 10).map((p) => p.x)).toEqual([0]);
		expect(deskPlacements(sites, { x: 500, y: 2, z: 500 })).toEqual([]);
	});

	it("lights the stereo's PLAYING display only once the tape is in, and puts it out when the stereo is destroyed", () => {
		expect(stereoShows('shelf').display).toBe(false);
		expect(stereoShows('carried').display).toBe(false);
		expect(stereoShows('playing').display).toBe(true);
		expect(stereoShows('silent', { played: true })).toEqual({
			stereo: true,
			display: false,
			smoke: true,
			cracked: true
		});
		expect(items('shelf')).toEqual(['tape/tape', 'boombox/boombox']);
		expect(items('carried')).toEqual(['boombox/boombox']);
		expect(items('playing')).toEqual(['boombox/boombox', 'boombox/display']);
	});

	it('leaves a destroyed stereo on its desk, dark, unless its building fell (#787)', () => {
		const at = (phase: CassettePhase, fallen = false, dead = true) =>
			cassettePlacements(sites, phase, eye, (b) => fallen && b === 10, { played: true, dead }).map(
				(p) => p.item
			);
		expect(at('silent')).toEqual(['boombox/boombox']);
		expect(at('silent', true)).toEqual([]);
		// `?deadradio=off`: gone, as before.
		expect(at('silent', false, false)).toEqual([]);
	});

	it('smokes a destroyed stereo in one draw call, near, and not otherwise (#787)', () => {
		const scene = new Scene(new NullEngine());
		// The smoke is drawn for the eye: one at `eye`, looking at the stereo.
		const camera = new FreeCamera('eye', new Vector3(eye.x, eye.y, eye.z), scene);
		camera.setTarget(new Vector3(10, 1.5, 0));
		const view = createCassetteView(scene, sites, CITY_LOOK, false);
		view.frame('playing', eye, undefined, true, 1000);
		const playing = view.stats();
		let clock = 1000;
		for (let i = 0; i < 120; i++) view.frame('silent', eye, undefined, true, (clock += 50));
		const smoking = view.stats();
		expect(smoking.drawCalls).toBe(playing.drawCalls + 1);
		expect(smoking.triangles).toBeGreaterThan(playing.triangles);
		// Its building down: nothing of the stereo, and the smoke dies away.
		for (let i = 0; i < 200; i++) view.frame('silent', eye, (b) => b === 10, true, (clock += 50));
		expect(view.stats().drawCalls).toBeLessThan(playing.drawCalls);
		view.dispose();
	});

	it('keeps the old vanish with ?deadradio=off', () => {
		const view = createCassetteView(
			new Scene(new NullEngine()),
			sites,
			CITY_LOOK,
			false,
			[],
			false
		);
		view.frame('playing', eye, undefined, true, 1000);
		const before = view.stats();
		view.frame('silent', eye, undefined, true, 2000);
		expect(view.stats().triangles).toBeLessThan(before.triangles);
		view.dispose();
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
		// Destroyed, the deck stays (#787); its building down, it is gone.
		view.frame('silent', eye, (b) => b === 10, true);
		expect(view.stats().triangles).toBeLessThan(before.triangles);
		view.dispose();
	});
});

describe("Minmei's tape out of its shop (#918)", () => {
	const fist = { x: 5.2, y: 1.1, z: 5.1, yaw: 0.7 };

	it('shows in the pilot’s hand while carried, and where it lies once put down', () => {
		for (const phase of ['carried', 'dropped'] as const) {
			const tape = cassettePlacements(sites, phase, eye, undefined, {}, fist).find(
				(p) => p.item === 'tape/tape'
			);
			// Half again its size, as its stand-in (#918, core/depot/carry tapeScale).
			expect(tape).toMatchObject({ x: fist.x, y: fist.y, z: fist.z, yaw: fist.yaw, scale: 1.5 });
		}
	});

	it('never twice: not on the desk once taken, not loose while on the shelf or played', () => {
		const count = (phase: CassettePhase) =>
			cassettePlacements(sites, phase, eye, undefined, {}, fist).filter(
				(p) => p.item === 'tape/tape'
			).length;
		expect(count('shelf')).toBe(1);
		expect(count('carried')).toBe(1);
		expect(count('dropped')).toBe(1);
		expect(count('playing')).toBe(0);
		expect(count('silent')).toBe(0);
		// Out of sight, not drawn.
		const far = { ...fist, x: 5000 };
		expect(
			cassettePlacements(sites, 'dropped', eye, undefined, {}, far).some(
				(p) => p.item === 'tape/tape'
			)
		).toBe(false);
	});
});
