// The hall's shadows (#1489): the Destroids and the generators cast them onto
// the hall's floor, as silhouettes dropped along the hall's light.
import { describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import type { ItemRef } from '../../core/city/kits';
import { cityLayout } from '../../core/city/simCity';
import type { SpacyHangar } from '../../core/city/spacyHangar';
import { spacyDress } from '../../core/city/spacyDress';
import { createLift } from '../../core/spacy/lift';
import { overlayKindOf } from '../coplanar';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { loadKit, proceduralSource, type KitItems } from './kitView';
import { CITY_LOOK } from './looks';
import {
	createSpacyHangarView,
	dropShadows,
	HALL_LIGHT,
	hallCasters,
	SPACY_LOOK
} from './spacyHangarView';

// The hall's kits stand in as one cube each: the view's own wiring is what is under test.
vi.mock('./kitView', async (original) => ({
	...(await original<typeof import('./kitView')>()),
	loadKit: vi.fn()
}));
// The player's own glTF (veritech/slice) came in through here: the hall must never fetch it (#1602).
vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<typeof import('@babylonjs/core/Loading/sceneLoader')>()),
	LoadAssetContainerAsync: vi.fn(() => new Promise(() => {}))
}));

/** A unit cube's triangles, its foot on y = 0, centred on the origin on plan. */
function cube(): { positions: number[]; indices: number[] } {
	const positions: number[] = [];
	const indices: number[] = [];
	const quad = (a: number[], b: number[], c: number[], d: number[]) => {
		const n = positions.length / 3;
		positions.push(...a, ...b, ...c, ...d);
		indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
	};
	const p = (x: number, y: number, z: number) => [x * 0.5, y, z * 0.5];
	quad(p(-1, 1, -1), p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1));
	quad(p(-1, 0, -1), p(1, 0, -1), p(1, 0, 1), p(-1, 0, 1));
	quad(p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1));
	quad(p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1));
	quad(p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1));
	quad(p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1));
	return { positions, indices };
}

describe("the hangar hall's shadow casters (#1489)", () => {
	for (const seed of [1, 9])
		it(`city ${seed}: every Destroid's parts and every generator cast`, () => {
			const h = cityLayout('?unhangar=on', seed).spacyHangars?.[0] as SpacyHangar;
			const casters = hallCasters(h);
			for (const d of h.destroids)
				for (const item of ['destroid/body', 'destroid/legA', 'destroid/legB'])
					expect(
						// Each leg stands a little off the Destroid's place, its sole flat (#1648).
						casters.some(
							(p) => p.item === item && Math.hypot(p.x - d.x, p.z - d.z) < 2 && p.yaw === d.yaw
						),
						`${item} at ${d.x}, ${d.z}`
					).toBe(true);
			expect(casters.filter((p) => p.item === 'depotstores/generator').length).toBe(
				h.veritechs.length
			);
		});

	for (const seed of [1, 9])
		it(`city ${seed}: each parked fighter is cho3dman's VF-1 kit on its rig, and casts (#1602)`, () => {
			const h = cityLayout('?unhangar=on', seed).spacyHangars?.[0] as SpacyHangar;
			const casters = hallCasters(h);
			const fighters = casters.filter((p) => p.item === 'parkedvf1/fighter');
			expect(fighters.length).toBe(h.veritechs.length);
			for (const v of h.veritechs)
				expect(
					fighters.some(
						(p) =>
							Math.hypot(p.x - v.x, p.z - v.z) < 1e-6 &&
							p.y === v.y + SPACY_LOOK.rigHeight &&
							p.yaw === v.yaw
					),
					`fighter on the rig at ${v.x}, ${v.z}`
				).toBe(true);
			// Never the player's own model, whatever is selected.
			expect(casters.some((p) => p.item.startsWith('veritech'))).toBe(false);
		});

	it("drops a caster's silhouette flat on the floor, from its foot away from the light", () => {
		const floor = -30;
		const item = 'test/cube' as ItemRef;
		const g = dropShadows(
			new Map([[item, [cube()]]]),
			[{ item, x: 10, y: floor, z: 20, yaw: 0, scale: 4, prop: -1 }],
			floor
		);
		expect(g.positions.length).toBeGreaterThan(0);
		const lift = floor + SPACY_LOOK.shadowLift;
		for (let i = 0; i < g.positions.length; i += 3) {
			expect(g.positions[i + 1]).toBeCloseTo(lift, 6);
			// Every face up, drawn as the floor is.
			expect(g.normals[i + 1]).toBeCloseTo(1, 6);
		}
		// Covers the cube's own foot, and reaches past it away from the light.
		const covers = (x: number, z: number) => {
			const p = g.positions;
			for (let i = 0; i < p.length; i += 9) {
				const [ax, az, bx, bz, cx, cz] = [
					p[i]!,
					p[i + 2]!,
					p[i + 3]!,
					p[i + 5]!,
					p[i + 6]!,
					p[i + 8]!
				];
				const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
				const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
				const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
				if (l1 >= -1e-6 && l2 >= -1e-6 && l1 + l2 <= 1 + 1e-6) return true;
			}
			return false;
		};
		expect(covers(10, 20)).toBe(true);
		const run = 4 / -HALL_LIGHT.y;
		expect(covers(10 + HALL_LIGHT.x * run * 0.9, 20 + HALL_LIGHT.z * run * 0.9)).toBe(true);
		expect(covers(10 - HALL_LIGHT.x * run * 0.9 - 3, 20 - HALL_LIGHT.z * run * 0.9 - 3)).toBe(
			false
		);
	});
});

// The review of #1614: nothing tested that the view draws the shadows at all.
describe('the hangar view draws its shadows once the models load (#1489)', () => {
	it('builds one shadow mesh on the floor, ordered over it, shown with the hall', async () => {
		const engine = new NullEngine();
		const scene = new Scene(engine);
		const h = cityLayout('?unhangar=on', 5).spacyHangars?.[0] as SpacyHangar;
		const items = new Set<ItemRef>([
			...hallCasters(h).map((p) => p.item),
			...spacyDress(h, true).map((p) => p.placement.item)
		]);
		const { positions, indices } = cube();
		const kit: KitItems = new Map(
			[...items].map((item) => [
				item,
				proceduralSource(scene, `stand-in ${item}`, {
					positions: new Float32Array(positions),
					indices: new Uint32Array(indices),
					colors: new Float32Array((positions.length / 3) * 4).fill(1)
				})
			])
		);
		vi.mocked(loadKit).mockResolvedValue(kit);
		const view = createSpacyHangarView(scene, h, CITY_LOOK, { lowPower: true });
		for (let i = 0; i < 5; i++) await Promise.resolve();
		const shadows = scene.getMeshByName('Hangar: shadows');
		expect(shadows, 'the shadow mesh').toBeTruthy();
		expect(shadows!.getTotalVertices()).toBeGreaterThan(0);
		expect(overlayKindOf(shadows!.material)).toBe('hallShadow');
		const lift = SPACY_LOOK.shadowLift;
		const ys = shadows!.getVerticesData('position')!.filter((_, i) => i % 3 === 1);
		for (const y of ys) expect(y).toBeCloseTo(h.floor + lift, 5);
		// In the hall, shown; up on the street, not.
		const r = h.hall;
		view.frame(createLift(), { x: (r.x0 + r.x1) / 2, y: h.floor + 2, z: (r.z0 + r.z1) / 2 });
		expect(shadows!.isEnabled()).toBe(true);
		view.frame(createLift(), { x: r.x0 - 200, y: h.ground + 2, z: r.z0 - 200 });
		expect(shadows!.isEnabled()).toBe(false);
		view.dispose();
		scene.dispose();
		engine.dispose();
	});
});

// #1602: the parked fighters are their own kit, on a desktop and a phone alike, never the player's glTF.
describe("the hangar's parked fighters (#1602)", () => {
	for (const lowPower of [false, true])
		it(`load the parkedvf1 kit and never veritech/slice${lowPower ? ', low power' : ''}`, async () => {
			vi.mocked(loadKit).mockClear();
			vi.mocked(LoadAssetContainerAsync).mockClear();
			vi.mocked(loadKit).mockResolvedValue(new Map());
			const engine = new NullEngine();
			const scene = new Scene(engine);
			const h = cityLayout('?unhangar=on', 5).spacyHangars?.[0] as SpacyHangar;
			const view = createSpacyHangarView(scene, h, CITY_LOOK, { lowPower });
			for (let i = 0; i < 5; i++) await Promise.resolve();
			expect(vi.mocked(loadKit).mock.calls.map((c) => c[1])).toContain('parkedvf1');
			expect(LoadAssetContainerAsync).not.toHaveBeenCalled();
			view.dispose();
			scene.dispose();
			engine.dispose();
		});
});

// #2569: leaving the hall used to empty the dressing's list without uploading it.
describe('the hangar dressing is not drawn once you leave the hall (#2569)', () => {
	it('enabled in the hall, none enabled after leaving, all again on re-entering', async () => {
		const engine = new NullEngine();
		const scene = new Scene(engine);
		const h = cityLayout('?unhangar=on', 5).spacyHangars?.[0] as SpacyHangar;
		const items = new Set<ItemRef>([
			...hallCasters(h).map((p) => p.item),
			...spacyDress(h, true).map((p) => p.placement.item)
		]);
		const { positions, indices } = cube();
		const kit: KitItems = new Map(
			[...items].map((item) => [
				item,
				proceduralSource(scene, `stand-in ${item}`, {
					positions: new Float32Array(positions),
					indices: new Uint32Array(indices),
					colors: new Float32Array((positions.length / 3) * 4).fill(1)
				})
			])
		);
		vi.mocked(loadKit).mockResolvedValue(kit);
		const view = createSpacyHangarView(scene, h, CITY_LOOK, { lowPower: true });
		for (let i = 0; i < 5; i++) await Promise.resolve();
		const dressing = () =>
			scene.meshes.filter(
				(m) =>
					m.name.startsWith('Hangar: dressing') && !m.name.includes('stand-in') && m.isEnabled()
			).length;
		const r = h.hall;
		const inside = { x: (r.x0 + r.x1) / 2, y: h.floor + 2, z: (r.z0 + r.z1) / 2 };
		const outside = { x: r.x0 - 200, y: h.ground + 2, z: r.z0 - 200 };
		view.frame(createLift(), outside);
		expect(dressing(), 'before entering').toBe(0);
		view.frame(createLift(), inside);
		const shown = dressing();
		expect(shown, 'in the hall').toBeGreaterThan(0);
		view.frame(createLift(), outside);
		view.frame(createLift(), outside);
		expect(dressing(), 'after leaving').toBe(0);
		view.frame(createLift(), inside);
		expect(dressing(), 'entering again').toBe(shown);
		view.dispose();
		scene.dispose();
		engine.dispose();
	});
});
