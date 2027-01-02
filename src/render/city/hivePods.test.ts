// The sleepers in the hive's wall, drawn (#4502): each whole behind its cover, broken one at a time, and few draws.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Hive } from '../../core/earth/hive';
import { PODS } from '../../core/earth/hivePods';
import { townLayout } from '../../core/earth/town';
import { auditShadows } from '../shadowPolicy';
import { ASLEEP, sleeperShape, wakes } from './hiveSleeper';
import { coverAt, coverOf, nicheShape, POD_LOOK } from './hivePods';
import { createHiveView } from './hiveView';
import { CITY_LOOK } from './looks';
import { liveAt } from './shockTrooperLive';
import { trooperFile } from './shockTrooper.checks';

const layout = townLayout(5, false, true, true, false, true);
const hive: Hive = layout.hive!;
const UP = liveAt({
	...{ out: 1, climbs: true, aim: 0, kick: 0, lit: 0, struck: 0, fallen: 0, look: 0 }
});

describe('the sleepers in the hive’s wall, drawn (#4502)', () => {
	let scene: Scene;
	let file: AssetContainer;
	beforeAll(async () => {
		({ scene, file } = await trooperFile());
	});
	afterAll(() => scene.getEngine().dispose());

	it('fits one behind its cover, and is light enough for a wall of them', () => {
		const one = sleeperShape(scene, file, PODS.sunk - PODS.deep);
		expect(one.positions.length / 9).toBeGreaterThan(3000);
		expect(one.positions.length / 9).toBeLessThan(13_000);
		let worst = -Infinity;
		let wide = 0;
		for (let i = 0; i < one.positions.length; i += 3) {
			const [x, y, z] = [0, 1, 2].map((k) => one.positions[i + k]!) as [number, number, number];
			// In the pod's own frame, its lean aside.
			const [u, v, w] = [x, y - PODS.mouth[1] + PODS.feet, z - PODS.sunk];
			const r =
				((Math.abs(u) / PODS.mouth[0]) ** PODS.square +
					(Math.abs(v) / PODS.mouth[1]) ** PODS.square) **
				(1 / PODS.square);
			wide = Math.max(wide, r);
			worst = Math.max(worst, w - coverAt(Math.min(1, r)));
		}
		expect(wide, 'within the mouth').toBeLessThan(1);
		expect(worst, 'through the cover (m)').toBeLessThan(0);
		one.dispose();
	});

	it('wakes from as it slept into how it stands', () => {
		expect(wakes(0, UP).arms).toEqual(ASLEEP.arms);
		expect(wakes(0, UP).eye).toBe(0);
		expect(wakes(PODS.wakeMs * 2, UP)).toEqual(UP);
	});

	it('shows each cover whole, stirring, cracked, in pieces and gone, by the run’s clock', () => {
		expect(coverOf(undefined, 0)).toEqual([0, 0, -1]);
		expect(coverOf({ hits: 1 }, 0)![1]).toBeCloseTo(1 / PODS.hits);
		expect(coverOf({ hits: 0, stirs: 1000 }, 1000 + PODS.stirMs / 2)![0]).toBeCloseTo(0.5);
		expect(coverOf({ hits: 3, broke: 1000 }, 1500)![2]).toBeCloseTo(0.5);
		expect(coverOf({ hits: 3, broke: 1000 }, 1000 + POD_LOOK.shardMs)).toBeNull();
	});

	it('takes one cover and one sleeper off the wall at a time, in three draws', async () => {
		const view = createHiveView(scene, layout, CITY_LOOK, false, Promise.resolve(file))!;
		await view.ready;
		const named = (n: string) => view.meshes.find((m) => m.name === n)!;
		const [niches, covers, sleepers] = ['Hive pods', 'Hive pod covers', 'Hive sleepers'].map(named);
		const many = hive.pods.length;
		const middle = { x: hive.x, y: 2, z: hive.z };
		const shown = (pods: NonNullable<Parameters<typeof view.frame>[0]>['pods'], now = 99_000) => {
			view.frame({ alarm: null, ...(pods ? { pods } : {}) }, null, 0, middle, now);
			return [covers!.thinInstanceCount, sleepers!.thinInstanceCount];
		};
		expect(shown(undefined)).toEqual([many, many]);
		// Broken by the player: its dead one stays. Broken out of: nobody is left.
		expect(shown({ 3: { hits: 3, broke: 0 } })).toEqual([many - 1, many]);
		expect(shown({ 3: { hits: 0, stirs: 0, broke: 1, freed: true } })).toEqual([
			many - 1,
			many - 1
		]);
		expect(shown({ 3: { hits: 3, broke: 98_500 } })).toEqual([many, many]);
		expect(niches!.getTotalIndices() / 3).toBeLessThan(9000);
		expect((covers!.getTotalIndices() / 3) * many).toBeLessThan(8000);
		expect(auditShadows(scene)).toEqual([]);
		// Nobody who cannot see in draws any of it.
		view.frame({ alarm: null }, null, 0, { ...middle, y: 200 }, 0);
		for (const m of [niches, covers, sleepers]) expect(m!.isEnabled()).toBe(false);
		view.dispose();
	});

	it('keeps every pod off amber and cyan, and over the floor', () => {
		const g = nicheShape(hive.pods);
		expect([...g.positions, ...g.normals, ...g.colors].every(Number.isFinite)).toBe(true);
		for (let i = 0; i < g.positions.length / 3; i++) {
			expect(g.positions[i * 3 + 1]).toBeGreaterThan(0);
			const [r, gr, b] = [0, 1, 2].map((k) => g.colors[i * 4 + k]!) as [number, number, number];
			expect(b).toBeGreaterThanOrEqual(Math.max(r, gr));
			expect(gr).toBeLessThan(0.85 * b);
		}
	});
});
