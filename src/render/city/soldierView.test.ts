// An Invid Soldier as the game draws it (#3424): its body does what its core record says, and never comes apart doing it.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INNER_DOOR } from '../../core/city/interior';
import { scoutAt, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { SOLDIER, soldierAt } from '../../core/earth/soldier';
import { soldierCount } from '../../core/earth/waveCounts';
import { auditShadows } from '../shadowPolicy';
import { amiss, soldier, type Soldier } from './soldier.checks';
import { loadSoldier, SOLDIER_URL } from './soldierModel';
import { createSoldierRig, liveAt, strike, type Living } from './soldierMoves';
import { createSoldierView, SOLDIER_FALL } from './soldierView';

const STILL: Living = {
	steps: 0,
	walk: 0,
	up: 0,
	down: 0,
	aim: 0,
	lit: 0,
	kick: 0,
	struck: 0,
	fallen: 0
};
const { world } = townOf(5);

describe('the Soldier’s body in the game (#3424)', () => {
	let one: Soldier;
	beforeAll(async () => {
		one = await soldier();
	});
	afterAll(() => one.scene.getEngine().dispose());
	const wrong = (now: Partial<Living>) => {
		const short = strike(
			one.model,
			liveAt({ ...STILL, ...now }, SOLDIER.stride),
			createSoldierRig(one.model)
		);
		one.settle();
		return [...amiss(one), ...(short > 0.01 ? [`a foot ${short} short`] : [])];
	};

	it.each([
		['walks', (k: number) => ({ walk: 1, steps: 2 * k })],
		['starts to walk', (k: number) => ({ walk: k, steps: 1.3 })],
		['puts its arm up', (k: number) => ({ up: k })],
		['points', (k: number) => ({ up: 1 - k, down: k })],
		['brings its arm back', (k: number) => ({ down: 1 - k })],
		['raises its laser', (k: number) => ({ aim: k, struck: 1 - k })],
		['fires', (k: number) => ({ aim: 1, kick: 1 - k, lit: 1 })],
		['turns a shoulder to a doorway', (k: number) => ({ duck: k, walk: 1, steps: 1.3 + k })],
		['goes through one', (k: number) => ({ duck: 1, walk: 1, steps: 2 * k })]
	] as const)('%s with no piece through another, or its feet off their marks', (_, at) => {
		for (let n = 0; n <= 12; n++) expect(wrong(at(n / 12)), `${n}/12`).toEqual([]);
	});

	it('gives a second body the first one’s measures, on its own joints (#4134)', () => {
		const first = createSoldierRig(one.model);
		const again = createSoldierRig(one.model, first);
		const fresh = createSoldierRig(one.model);
		expect(again.legs).toEqual(fresh.legs);
		expect(again.touch.map((t) => [t.node.name, t.points])).toEqual(
			fresh.touch.map((t) => [t.node.name, t.points])
		);
		expect(again.heels.map((h) => [h.node.name, h.point])).toEqual(
			fresh.heels.map((h) => [h.node.name, h.point])
		);
	});

	it('goes in under the head of an inside door', () => {
		const high = (now: Partial<Living>) => {
			strike(one.model, liveAt({ ...STILL, ...now }, SOLDIER.stride), createSoldierRig(one.model));
			one.settle();
			return Math.max(...[...one.parts().values()].map(({ box }) => box[4]));
		};
		expect(high({})).toBeGreaterThan(INNER_DOOR.height);
		for (let n = 0; n <= 12; n++)
			expect(high({ duck: 1, walk: 1, steps: n / 6 })).toBeLessThan(INNER_DOOR.height);
	});

	it('leaves a foot where it came down as it walks', () => {
		const at = (steps: number) => {
			const { feet } = liveAt({ ...STILL, walk: 1, steps }, SOLDIER.stride);
			return { up: feet.L.up ?? 0, z: (feet.L.z ?? 0) + steps * SOLDIER.stride };
		};
		const down = Array.from({ length: 11 }, (_, n) => at(2.05 + n * 0.1));
		for (const f of down) {
			expect(f.up).toBeLessThan(1e-6);
			expect(f.z).toBeCloseTo(down[0]!.z, 5);
		}
	});
});

describe('the Soldiers drawn (#3424)', () => {
	it('draws the Soldiers alone, lights the fist of one that calls, fires a line, and lets a wreck go', async () => {
		const scene = new Scene(new NullEngine());
		const file = `data:;base64,${readFileSync(`public${SOLDIER_URL}`).toString('base64')}`;
		const view = createSoldierView(scene, loadSoldier(scene, file));
		await view.ready;
		const plain = soldierAt(world, { x: 0, z: 0 }, 0, 2);
		const calling: Scout = {
			...plain,
			soldier: { ...plain.soldier!, point: { phase: 'raise', ms: 900, at: plain.position } }
		};
		let clock = 0;
		const on = (s: Scout, ms: number) => {
			for (let t = 0; t < ms; t += 100)
				view.frame([scoutAt(world, { x: 9, z: 0 }, 0, 1), s], 1, (clock += 100));
		};
		const bodies = () =>
			scene.transformNodes.filter((n) => n.name === 'Invid Soldier' && n.isEnabled(false)).length;
		const seen = (name: string) =>
			scene.meshes.filter((m) => m.name === name && m.isEnabled(false));
		on(plain, 300);
		expect(bodies()).toBe(1);
		expect(seen('Invid Soldier light')).toHaveLength(0);
		on(calling, 600);
		const [light] = seen('Invid Soldier light');
		expect(light).toBeDefined();
		// Out at its right side, over its shoulder.
		expect(light!.position.x).toBeGreaterThan(0.7);
		expect(light!.position.y).toBeGreaterThan(1.8);
		view.fire({ from: { x: 0, y: 1.4, z: 0 }, to: { x: 0, y: 1.4, z: 20 } });
		expect(seen('Invid Soldier laser')).toHaveLength(1);
		on(plain, 400);
		expect(seen('Invid Soldier laser')).toHaveLength(0);
		expect(auditShadows(scene)).toEqual([]);
		// A shoulder first in a doorway, and square again out of it.
		const turned = () =>
			scene.transformNodes.find((n) => n.name === 'Invid Soldier' && n.isEnabled(false))!.rotation
				.y;
		on({ ...plain, soldier: { ...plain.soldier!, duck: 1 } }, 100);
		expect(turned()).toBeGreaterThan(1);
		on(plain, 100);
		expect(turned()).toBeCloseTo(0);
		on({ ...plain, health: { ...plain.health, left: 0 } }, SOLDIER_FALL.goneMs + 300);
		expect(bodies()).toBe(0);
		view.dispose();
		scene.getEngine().dispose();
	});

	it('has a body waiting for each of a wave, each with its own joints, so none is made as one first lands (#4134)', async () => {
		const scene = new Scene(new NullEngine());
		const file = `data:;base64,${readFileSync(`public${SOLDIER_URL}`).toString('base64')}`;
		const view = createSoldierView(scene, loadSoldier(scene, file));
		await view.ready;
		const made = scene.meshes.length;
		const bodies = () =>
			scene.transformNodes.filter((n) => n.name === 'Invid Soldier' && n.isEnabled(false));
		expect(bodies()).toHaveLength(0);
		const most = Math.max(...Array.from({ length: 60 }, (_, wave) => soldierCount(wave)));
		expect(most).toBeGreaterThan(1);
		const wave = Array.from({ length: most }, (_, k) =>
			soldierAt(world, { x: 12 * k, z: 0 }, 0, k + 1)
		);
		view.frame(wave, 1, 0);
		expect(bodies()).toHaveLength(most);
		expect(scene.meshes.length).toBe(made);
		// The last one falls, about its own heels: the first still stands.
		const last = wave.at(-1)!;
		const fallen = [...wave.slice(0, -1), { ...last, health: { ...last.health, left: 0 } }];
		for (let t = 100; t <= SOLDIER_FALL.dropMs + 300; t += 100) view.frame(fallen, 1, t);
		const leans = bodies()
			.sort((a, b) => a.position.x - b.position.x)
			.map((root) => {
				root.computeWorldMatrix(true);
				for (const node of root.getChildTransformNodes(false)) node.computeWorldMatrix(true);
				const head = root.getChildTransformNodes(false).find((n) => n.name === 'Head')!;
				return head.getAbsolutePosition().y;
			});
		expect(leans[0]!).toBeGreaterThan(1.5);
		expect(leans.at(-1)!).toBeLessThan(1);
		view.dispose();
		expect(scene.meshes.filter((m) => m.name !== 'Invid Soldier laser')).toEqual([]);
		scene.getEngine().dispose();
	});

	it('draws the laser out of the left muzzle of the Soldier that fired, not its chest', async () => {
		const scene = new Scene(new NullEngine());
		const file = `data:;base64,${readFileSync(`public${SOLDIER_URL}`).toString('base64')}`;
		const view = createSoldierView(scene, loadSoldier(scene, file));
		await view.ready;
		const [a, b] = [
			soldierAt(world, { x: 0, z: 0 }, 0, 2),
			soldierAt(world, { x: 12, z: 0 }, 0, 3)
		];
		for (let t = 1; t <= 4; t++) view.frame([a, b], 1, t * 100);
		view.fire({ from: { x: 12, y: 1.4, z: 0 }, to: { x: 12, y: 1.4, z: 20 } });
		const beam = scene.meshes.find((m) => m.name === 'Invid Soldier laser' && m.isEnabled(false))!;
		beam.computeWorldMatrix(true);
		const near = Vector3.TransformCoordinates(new Vector3(0, -0.5, 0), beam.getWorldMatrix());
		// Off its centre line, out at its left arm, and of the Soldier at 12, not the one at 0.
		expect(Math.abs(near.x - 12)).toBeGreaterThan(0.3);
		expect(Math.abs(near.x - 12)).toBeLessThan(0.6);
		expect(near.z).toBeGreaterThan(0.2);
		view.dispose();
		scene.getEngine().dispose();
	});
});
