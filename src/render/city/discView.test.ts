// The Invid's shot drawn (#3296), and the Shock Trooper firing it in "Model preview".
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DISC_POOL, discAt, DISCS, discsFrom, type Disc } from '../../core/earth/invidDiscs';
import { auditShadows } from '../shadowPolicy';
import { precompile } from '../precompile';
import { createDiscShow } from './discShow';
import { createDiscView, DISC_LOOK, upOf } from './discView';
import { trooperFile } from './shockTrooper.checks';
import { createTrooperModel } from './shockTrooperModel';
import { createTrooperLegs, poseAt, strike } from './shockTrooperMoves';
import { FIRST_PAIR, gunOf } from './shockTrooperPreview';

let scene: Scene;
beforeEach(() => {
	scene = new Scene(new NullEngine());
	new FreeCamera('eye', new Vector3(0, 1.6, 20), scene);
});
afterEach(() => scene.getEngine().dispose());

const L = { x: 1.3, y: 4, z: 1 };
const R = { x: -1.3, y: 4, z: 1 };
const flying = (ageMs = 200): Disc[] =>
	discsFrom('a', [L, R], { x: 0, y: 1.2, z: 17 }).map((d) => ({ ...d, ageMs }));
const compiled = () =>
	Object.keys(
		(scene.getEngine() as unknown as { _compiledEffects: Record<string, unknown> })._compiledEffects
	);
/** What the mesh draws now: each quad's middle and shape. */
function drawn(view: { mesh: ReturnType<typeof createDiscView>['mesh'] }) {
	if (!view.mesh.isEnabled()) return [];
	const at = view.mesh.getVerticesData('position')!;
	const shape = view.mesh.getVerticesData('shape')!;
	return Array.from({ length: view.mesh.subMeshes[0]!.indexCount / 6 }, (_, n) => ({
		at: { x: at[n * 12]!, y: at[n * 12 + 1]!, z: at[n * 12 + 2]! },
		wide: shape[n * 16]!,
		high: shape[n * 16 + 1]!
	}));
}
const near = (a: { x: number; y: number; z: number }, b: typeof a) =>
	Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('the discs drawn', () => {
	it('are where core has them, as wide as they strike and as thin as David’s frame has them', () => {
		const view = createDiscView(scene, { lowPower: false });
		const discs = flying();
		view.frame([], discs);
		scene.render();
		const now = drawn(view);
		expect(now).toHaveLength(2);
		now.forEach((d, n) => {
			expect(near(d.at, discAt(discs[n]!))).toBeLessThan(1e-4);
			expect(d.wide).toBeCloseTo(DISCS.radius, 5);
			expect(d.wide / d.high).toBeGreaterThanOrEqual(4);
			expect(d.wide / d.high).toBeLessThanOrEqual(6);
		});
		// Every quad has four corners apart: without them it draws nothing.
		expect([...view.mesh.getVerticesData('corner')!].slice(0, 8)).toEqual([
			-1, -1, 1, -1, 1, 1, -1, 1
		]);
		view.frame([], discs, 50);
		expect(near(drawn(view)[0]!.at, discAt(discs[0]!, 50))).toBeLessThan(1e-4);
	});

	it('lie flat along their way, each tipped down on its own outer side', () => {
		for (const d of flying()) {
			const up = upOf(d);
			expect(Math.hypot(up.x, up.y, up.z)).toBeCloseTo(1, 6);
			expect(up.x * d.dir.x + up.y * d.dir.y + up.z * d.dir.z).toBeCloseTo(0, 6);
			expect(up.y).toBeGreaterThan(0.9);
			// Its top leans the way its barrel is from the middle.
			expect(Math.sign(up.x)).toBe(Math.sign(d.from.x));
		}
	});

	it('are one mesh, hidden and drawing nothing when there are none, and cast no shadow', () => {
		const view = createDiscView(scene, { lowPower: false });
		expect(drawn(view)).toEqual([]);
		view.frame([{ at: L, swell: 0.5 }], flying());
		expect(drawn(view)).toHaveLength(3);
		expect(scene.meshes).toHaveLength(1);
		view.frame([{ at: L, swell: 0 }], []);
		expect(drawn(view)).toEqual([]);
		expect(auditShadows(scene)).toEqual([]);
		view.dispose();
		expect(scene.meshes).toEqual([]);
		expect(scene.materials).toEqual([]);
	});

	it('build no shader on the first shot (#3283)', async () => {
		const view = createDiscView(scene, { lowPower: true });
		precompile(scene);
		await view.ready;
		scene.render();
		const before = compiled();
		expect(before.some((k) => k.includes('invidDisc'))).toBe(true);
		view.frame([{ at: L, swell: 1 }], flying());
		scene.render();
		expect(compiled()).toEqual(before);
	});

	it('keep to the pool on a phone, the nearest first', () => {
		const view = createDiscView(scene, { lowPower: true });
		const many = Array.from({ length: 60 }, (_, n) => ({ at: { x: 0, y: 1, z: -n }, swell: 1 }));
		scene.render();
		view.frame([...many].reverse(), []);
		scene.render();
		const now = drawn(view);
		expect(now).toHaveLength(DISC_POOL.lowPower);
		expect(Math.min(...now.map((d) => d.at.z))).toBe(1 - DISC_POOL.lowPower);
	});
});

describe('the Shock Trooper fires them', () => {
	it('from its barrels as they are posed, as its guns kick, and the same however it got there', async () => {
		scene.getEngine().dispose();
		const loaded = await trooperFile();
		scene = loaded.scene;
		new FreeCamera('eye', new Vector3(0, 1.6, 20), scene);
		const model = createTrooperModel(scene, loaded.file, true);
		const legs = createTrooperLegs(model);
		const hold = (act: Parameters<typeof poseAt>[0], k: number) =>
			strike(model, poseAt(act, k), legs);
		let now: { act: Parameters<typeof poseAt>[0]; k: number } = { act: 'stand', k: 0 };
		const gun = gunOf(model, () => now, hold);
		const show = createDiscShow(scene, false);
		show.add(gun);
		const at = (act: typeof now.act, k: number) => {
			now = { act, k };
			hold(act, k);
			scene.render();
			return drawn(show.view);
		};
		const balls = (all: ReturnType<typeof at>) => all.filter((d) => d.wide === d.high);
		const discs = (all: ReturnType<typeof at>) => all.filter((d) => d.wide !== d.high);

		expect(at('stand', 0.5)).toEqual([]);
		expect(at('fire', 0.1)).toEqual([]);
		// Two, one at each barrel, growing.
		const small = at('fire', 0.27);
		const full = at('fire', 0.515);
		for (const all of [small, full]) {
			expect(balls(all)).toHaveLength(2);
			expect(discs(all)).toHaveLength(0);
		}
		expect(small[0]!.wide).toBeLessThan(DISC_LOOK.ball / 2);
		expect(full[0]!.wide).toBeGreaterThan(DISC_LOOK.ball * 0.9);
		gun.barrels().forEach((b, n) => {
			expect(near(b, full[n]!.at)).toBeLessThan(1e-4);
			expect(Math.abs(b.x)).toBeGreaterThan(1.1);
			expect(b.y).toBeGreaterThan(3.8);
			expect(b.z).toBeGreaterThan(0.8);
		});
		// The first pair as the move first kicks, the last as it kicks again.
		expect(discs(at('fire', FIRST_PAIR + 0.006))).toHaveLength(2);
		const last = FIRST_PAIR + ((DISCS.pairs - 1) * DISCS.gapMs) / 3400;
		expect(poseAt('fire', last + 0.006).muzzles).toBeGreaterThan(0.9);
		const burst = discs(at('fire', last + 0.012));
		expect(burst.length).toBe(DISCS.pairs * 2);
		// Held there at once, as a capture is, or gone back to.
		at('stand', 0);
		expect(discs(at('fire', last + 0.012))).toEqual(burst);
		// It all lands, and is gone by the next move but one.
		expect(at('down', 0)).toEqual([]);
		show.dispose();
		expect(scene.meshes.some((m) => m.name === 'Invid discs')).toBe(false);
	});
});
