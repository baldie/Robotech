import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { CassettePhase, CassetteShown } from '../../core/cassette/cassette';
import { OWN_DESK, OWN_DESK_TOP, type CassetteSites, type Shop } from '../../core/cassette/sites';
import { ITEM_SIZES } from '../../core/city/kits';
import { CARRY, carriedTape } from '../../core/depot/carry';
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
import { placementMatrix } from './kitView';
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
const sites = { stores: [shop(0)], stereos: [shop(10)] } as unknown as CassetteSites;
/** One record store and one radio shop, as a run with the disc `phase` shows them (#1482). */
const sh = (phase: CassettePhase): CassetteShown => ({
	discs: [phase === 'shelf'],
	stereos: [phase === 'playing' ? 'playing' : phase === 'silent' ? 'silent' : 'shelf'],
	loose: phase === 'carried' || phase === 'dropped'
});
const eye = { x: 5, y: 1.7, z: 5 };
const items = (phase: CassettePhase) =>
	cassettePlacements(sites, sh(phase), eye).map((p) => p.item);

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
		const placed = cassettePlacements(sites, sh('shelf'), eye);
		expect(placed.map((p) => p.item)).toEqual(['tape/tape', 'boombox/boombox']);
		for (const p of placed) {
			expect(p.y).toBeCloseTo(OWN_DESK_TOP, 5);
			expect(p.yaw).toBe(0.3);
		}
		// At its shop's `top`, whatever height that is.
		const higher = { stores: [shop(0, 0.98)], stereos: [shop(10)] };
		expect(cassettePlacements(higher, sh('shelf'), eye)[0]!.y).toBeCloseTo(0.98, 5);
	});

	it('draws the boombox at half its kit, a real one’s size on the desk, its display with it (#748)', () => {
		expect(CASSETTE_LOOK.boombox).toBe(0.5);
		const placed = cassettePlacements(sites, sh('playing'), eye);
		const box = placed.find((p) => p.item === 'boombox/boombox')!;
		const display = placed.find((p) => p.item === 'boombox/display')!;
		// The display scales with the box about the same point, so it stays on its face.
		expect(box.scale).toBe(CASSETTE_LOOK.boombox);
		expect(display.scale).toBe(box.scale);
		expect([display.x, display.y, display.z, display.yaw]).toEqual([box.x, box.y, box.z, box.yaw]);
		// The tape on its own desk is not scaled.
		expect(cassettePlacements(sites, sh('shelf'), eye)[0]!.scale).toBe(1);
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
			cassettePlacements(sites, sh(phase), eye, (b) => fallen && b === 10, dead).map((p) => p.item);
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
		view.frame(sh('playing'), eye, undefined, 1000);
		const playing = view.stats();
		let clock = 1000;
		for (let i = 0; i < 120; i++) view.frame(sh('silent'), eye, undefined, (clock += 50));
		const smoking = view.stats();
		expect(smoking.drawCalls).toBe(playing.drawCalls + 1);
		expect(smoking.triangles).toBeGreaterThan(playing.triangles);
		// Its building down: nothing of the stereo, and the smoke dies away.
		for (let i = 0; i < 200; i++) view.frame(sh('silent'), eye, (b) => b === 10, (clock += 50));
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
		view.frame(sh('playing'), eye, undefined, 1000);
		const before = view.stats();
		view.frame(sh('silent'), eye, undefined, 2000);
		expect(view.stats().triangles).toBeLessThan(before.triangles);
		view.dispose();
	});

	it('draws nothing far from both shops', () => {
		expect(cassettePlacements(sites, sh('playing'), { x: 500, y: 2, z: 500 })).toEqual([]);
	});

	it('draws its stand-ins till the models are in, the same before and after play', () => {
		const view = createCassetteView(new Scene(new NullEngine()), sites, CITY_LOOK, false);
		view.frame(sh('carried'), eye);
		const before = view.stats();
		expect(before.drawCalls).toBeGreaterThan(0);
		view.frame(sh('playing'), eye);
		expect(view.stats()).toEqual(before);
		// Destroyed, the deck stays (#787); its building down, it is gone.
		view.frame(sh('silent'), eye, (b) => b === 10);
		expect(view.stats().triangles).toBeLessThan(before.triangles);
		view.dispose();
	});
});

describe("Minmei's tape out of its shop (#918)", () => {
	const fist = { x: 5.2, y: 1.1, z: 5.1, yaw: 0.7 };

	it('shows in the pilot’s hand while carried, and where it lies once put down', () => {
		for (const phase of ['carried', 'dropped'] as const) {
			const tape = cassettePlacements(sites, sh(phase), eye, undefined, true, fist).find(
				(p) => p.item === 'tape/tape'
			);
			// Half again its size, as its stand-in (#918, core/depot/carry tapeScale).
			expect(tape).toMatchObject({ x: fist.x, y: fist.y, z: fist.z, yaw: fist.yaw, scale: 1.5 });
		}
	});

	it('never twice: not on the desk once taken, not loose while on the shelf or played', () => {
		const count = (phase: CassettePhase) =>
			cassettePlacements(sites, sh(phase), eye, undefined, true, fist).filter(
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
			cassettePlacements(sites, sh('dropped'), eye, undefined, true, far).some(
				(p) => p.item === 'tape/tape'
			)
		).toBe(false);
	});
});

describe("Minmei's disc case held upright (#955)", () => {
	const [w, h, d] = ITEM_SIZES['tape/tape']!;
	/** The model's own box (its foot the origin, as baked), in the scene by the placement's matrix. */
	function heldBox(facing: number, grip: { x: number; y: number; z: number }) {
		const pilot = { x: grip.x - 0.3, y: grip.y - 0.85, z: grip.z, facing, grip };
		const loose = carriedTape(pilot);
		const p = cassettePlacements(sites, sh('carried'), eye, undefined, true, loose).find(
			(q) => q.item === 'tape/tape'
		)!;
		const m = new Float32Array(16);
		placementMatrix(m, 0, p);
		const at = (x: number, y: number, z: number) => ({
			x: x * m[0]! + y * m[4]! + z * m[8]! + m[12]!,
			y: x * m[1]! + y * m[5]! + z * m[9]! + m[13]!,
			z: x * m[2]! + y * m[6]! + z * m[10]! + m[14]!
		});
		const len = Math.hypot(m[4]!, m[5]!, m[6]!);
		const normal = { x: m[4]! / len, y: m[5]! / len, z: m[6]! / len };
		// A grid through the whole box, faces and inside.
		const points: { x: number; y: number; z: number }[] = [];
		const n = 8;
		for (let i = 0; i <= n; i++)
			for (let j = 0; j <= n; j++)
				for (let k = 0; k <= n; k++)
					points.push(at(-w / 2 + (w * i) / n, (h * j) / n, -d / 2 + (d * k) / n));
		return { points, normal, pilot };
	}
	const grip = { x: 5.2, y: 1.1, z: 5.1 };

	for (const facing of [0, 0.7, -2.4, Math.PI]) {
		it(`stands on its edge, its face upright and turned to the pilot's sides (facing ${facing})`, () => {
			const { normal } = heldBox(facing, grip);
			// The face's normal horizontal within 2°.
			expect(Math.abs(normal.y)).toBeLessThan(Math.sin((2 * Math.PI) / 180));
			// ...and across the way the pilot faces: its label to their right, not to the camera behind.
			const right = { x: Math.cos(facing), z: -Math.sin(facing) };
			expect(normal.x * right.x + normal.z * right.z).toBeGreaterThan(0.999);
		});

		it(`is gripped by its top edge, the fist going into nothing else (facing ${facing})`, () => {
			const { points } = heldBox(facing, grip);
			const top = Math.max(...points.map((p) => p.y));
			const bottom = Math.min(...points.map((p) => p.y));
			// Upright: as tall as its depth at its scale, its top edge just over the fist's centre.
			expect(top - bottom).toBeCloseTo(d * CARRY.tapeScale, 3);
			expect(top - grip.y).toBeCloseTo(CARRY.tapeBite, 6);
			// Hanging under the fist: most of it clear below the hand.
			expect(grip.y - CARRY.fist - bottom).toBeGreaterThan(0.1);
			// Where the hand is, only the gripped edge: no point of the case inside the fist lower
			// than the fist reaches, and none above the edge (the wrist).
			const edge = CARRY.tapeBite + CARRY.fist;
			for (const p of points) {
				const r = Math.hypot(p.x - grip.x, p.y - grip.y, p.z - grip.z);
				if (r < CARRY.fist) expect(top - p.y).toBeLessThanOrEqual(edge + 1e-9);
			}
			// The fist closes around the edge: its centre within the case's thickness and length.
			const thick = CARRY.tapeThick * CARRY.tapeScale;
			const ahead = { x: Math.sin(facing), z: Math.cos(facing) };
			const across = points.map(
				(p) => (p.x - grip.x) * Math.cos(facing) - (p.z - grip.z) * Math.sin(facing)
			);
			const along = points.map((p) => (p.x - grip.x) * ahead.x + (p.z - grip.z) * ahead.z);
			expect(Math.min(...across)).toBeCloseTo(-thick / 2, 3);
			expect(Math.max(...across)).toBeCloseTo(thick / 2, 3);
			expect(Math.min(...along)).toBeLessThan(-0.1);
			expect(Math.max(...along)).toBeGreaterThan(0.1);
		});
	}

	it('rests on the floor when the hand comes lower than it is tall (the kneel)', () => {
		const low = carriedTape({ x: 0, y: 2, z: 0, facing: 0, grip: { x: 0.3, y: 2.1, z: 0 } });
		expect(low.y - (d * CARRY.tapeScale) / 2).toBeCloseTo(2, 6);
	});

	it('lies flat once put down: only the fist stands it up', () => {
		const tape = cassettePlacements(sites, sh('dropped'), eye, undefined, true, {
			x: 5.2,
			y: 0,
			z: 5.1,
			yaw: 0.7
		}).find((p) => p.item === 'tape/tape');
		expect(tape?.tip ?? 0).toBe(0);
	});
});
