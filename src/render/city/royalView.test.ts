// A Royal Command Battloid as the game draws it (#3432): whole at every moment of a fight, where core has it, its shot leaving the gun it is drawn with.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { muzzleAt, podAt, royalAt, type RoyalMind } from '../../core/earth/royal';
import { launched } from '../../core/earth/royalSwarm';
import { scoutAt, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { greenCount, pinkCount } from '../../core/earth/waveCounts';
import { isCraftCel } from '../craftCel';
import { auditShadows } from '../shadowPolicy';
import { barrelsOf } from './barrels';
import { isCityHazed } from './hazePlugin';
import { amiss, royal, type Royal } from './royal.checks';
import { isRoyalBlack } from './royalBlack';
import { liveAt, type RoyalLiving } from './royalLive';
import { loadRoyal, ROYAL_URL } from './royalModel';
import { createRoyalRig, FLIGHT, strike } from './royalMoves';
import { createRoyalView } from './royalView';

const { world } = townOf(5);
const HANGS: RoyalLiving = {
	air: 1,
	lean: 0,
	bank: 0,
	s: 0,
	crouch: 0,
	point: 0,
	waver: 0,
	aim: 0,
	guard: 0,
	pods: 0,
	kick: 0,
	lit: 0,
	struck: 0,
	hurt: 0,
	fallen: 0
};
/** The same with its feet on the ground: in the air no more. */
const stood = (more: Partial<Scout> = {}): Scout => {
	const { flight, ...s } = one({ phase: 'ground' });
	void flight;
	return { ...s, position: { ...s.position, y: 0 }, ...more };
};
const one = (mind: Partial<RoyalMind> = {}, more: Partial<Scout> = {}): Scout => {
	const s = royalAt(world, { x: 0, z: 40 }, 0, 3, 6);
	return { ...s, ...more, royal: { ...s.royal!, ...mind } };
};

describe('its body in a fight (#3432)', () => {
	let t: Royal;
	beforeAll(async () => {
		t = await royal();
	});
	afterAll(() => t.scene.getEngine().dispose());
	const hold = (now: Partial<RoyalLiving>) => {
		const pose = liveAt({ ...HANGS, ...now });
		strike(t.model, pose, createRoyalRig(t.model));
		t.settle();
		return pose;
	};

	it.each([
		['leans into its flight', (k: number) => ({ lean: k, bank: 0.3 * k, s: k }), 'lean'],
		['points, its gun coming half up', (k: number) => ({ point: k, waver: k, s: 2 * k }), 'arm'],
		['points and levels its gun', (k: number) => ({ point: 1 - k, waver: 1 - k, aim: k }), 'arm'],
		['fires', (k: number) => ({ aim: 1, kick: 1 - k, lit: k }), 'arm'],
		['fires on its feet', (k: number) => ({ air: 0, aim: 1, kick: 1 - k }), 'arm'],
		['puts its shields up', (k: number) => ({ guard: k }), 'arm'],
		['puts its shields up on its feet', (k: number) => ({ air: 0, guard: k }), 'arm'],
		['opens its pods', (k: number) => ({ pods: k, kick: k }), 'pods'],
		['lands', (k: number) => ({ air: 1 - k, crouch: k }), 'down'],
		['is hurt', (k: number) => ({ struck: 1 - k, hurt: 1 }), 'arm'],
		['falls', (k: number) => ({ air: 0, hurt: 1, fallen: k }), 'down']
	] as const)('%s with no piece through another, or off it', (_, at, what) => {
		const start = hold(at(0));
		const wrong: string[] = [];
		for (let n = 0; n <= 10; n++) {
			hold(at(n / 10));
			wrong.push(...amiss(t).map((w) => `${n}/10 ${w}`));
		}
		expect(wrong).toEqual([]);
		// It did do something.
		const end = hold(at(1));
		const of = (p: typeof start) =>
			what === 'pods' ? p.pods : what === 'arm' ? [p.arms, p.eye] : [p.body, p.fallen];
		expect(of(end)).not.toEqual(of(start));
	});

	it('has its gun’s mouth and its pods where core lets its shots go from', () => {
		hold({ aim: 1 });
		const [m] = barrelsOf(t.model, 'muzzle', ['Fore.R'])();
		const core = muzzleAt({ ...one(), position: { x: 0, y: 0, z: 0 } });
		expect(Math.hypot(m!.x - core.x, m!.y - FLIGHT.high - core.y, m!.z - core.z)).toBeLessThan(0.6);
		hold({ pods: 1 });
		const [x0, y0, z0, x1, y1, z1] = t.parts().get('rounds.Body')!.box as readonly number[];
		for (const side of [-1, 1] as const) {
			const p = podAt({ ...one(), position: { x: 0, y: 0, z: 0 } }, side);
			expect(p.x > x0! - 0.2 && p.x < x1! + 0.2).toBe(true);
			expect(p.y > y0! - FLIGHT.high - 0.3 && p.y < y1! - FLIGHT.high + 0.3).toBe(true);
			expect(p.z > z0! - 0.4 && p.z < z1! + 0.4).toBe(true);
		}
	});
});

describe('drawn (#3432)', () => {
	it('each in its own paint, both at once, and never one in the other’s', async () => {
		const scene = new Scene(new NullEngine());
		const url = `data:;base64,${readFileSync(`public${ROYAL_URL}`).toString('base64')}`;
		const view = createRoyalView(scene, (paint) => loadRoyal(scene, paint, url));
		await view.ready;
		const [pink, green] = [one(), { ...one({ hue: 'green' }), id: 4 }];
		const sheets = () =>
			scene.transformNodes
				.filter((n) => n.name === 'Royal Command Battloid' && n.isEnabled(false))
				.map((n) => {
					const shell = n.getChildMeshes(false).find((m) => m.name.endsWith('shell'))!;
					return shell.material!.getActiveTextures()[0]!.name;
				});
		view.frame([pink, green], undefined, 1, 100);
		const both = sheets();
		expect(new Set(both).size).toBe(2);
		view.frame([green], undefined, 1, 200);
		expect(sheets()).toEqual([both[1]]);
		// A pink one's body is let go: a new green one does not take it up.
		view.frame([green, { ...green, id: 5 }], undefined, 1, 300);
		expect(sheets()).toEqual([both[1], both[1]]);
		view.dispose();
		scene.getEngine().dispose();
	});

	it('the black ones (#4359), several at once, on Sera’s very sheet, and hers never black', async () => {
		const scene = new Scene(new NullEngine());
		const url = `data:;base64,${readFileSync(`public${ROYAL_URL}`).toString('base64')}`;
		const read: string[] = [];
		const view = createRoyalView(
			scene,
			(paint) => (read.push(paint), loadRoyal(scene, paint, url))
		);
		await view.ready;
		expect(read).toEqual(['Sera', 'Corg']);
		const textures = scene.textures.length;
		const shells = () =>
			scene.transformNodes
				.filter((n) => n.name === 'Royal Command Battloid' && n.isEnabled(false))
				.map((n) => n.getChildMeshes(false).find((m) => m.name.endsWith('shell'))!.material!);
		const black = one({ hue: 'black' });
		const all = [one(), { ...black, id: 4 }, { ...one({ hue: 'green' }), id: 5 }];
		view.frame([...all, { ...black, id: 6 }], undefined, 1, 100);
		const made = shells();
		expect(made.map(isRoyalBlack).sort()).toEqual([false, false, true, true]);
		for (const paint of made) expect(isCraftCel(paint) && isCityHazed(paint)).toBe(true);
		expect(new Set(made.map((m) => m.getActiveTextures()[0])).size).toBe(2);
		expect(scene.textures.length).toBe(textures);
		expect(auditShadows(scene)).toEqual([]);
		// Hers let go, a black one does not take it up, nor she a black one's.
		view.frame([{ ...black, id: 7 }], undefined, 1, 200);
		expect(shells().map(isRoyalBlack)).toEqual([true]);
		view.frame([{ ...one(), id: 8 }], undefined, 1, 300);
		expect(shells().map(isRoyalBlack)).toEqual([false]);
		view.dispose();
		expect(scene.meshes).toEqual([]);
		expect(scene.materials.filter((m) => m.name.startsWith('RoyalCommand'))).toEqual([]);
		scene.getEngine().dispose();
	});

	it('has one of each colour waiting, as many as a wave ever has, so none is made as it flies in (#3716)', async () => {
		const scene = new Scene(new NullEngine());
		const url = `data:;base64,${readFileSync(`public${ROYAL_URL}`).toString('base64')}`;
		const view = createRoyalView(scene, (paint) => loadRoyal(scene, paint, url));
		await view.ready;
		const made = scene.meshes.length;
		const shown = () =>
			scene.transformNodes.filter((n) => n.name === 'Royal Command Battloid' && n.isEnabled(false));
		expect(shown()).toHaveLength(0);
		const waves = Array.from({ length: 60 }, (_, wave) => wave);
		expect(Math.max(...waves.map((w) => pinkCount(w)))).toBe(1);
		expect(Math.max(...waves.map((w) => greenCount(w)))).toBe(1);
		view.frame([one(), { ...one({ hue: 'green' }), id: 4 }], undefined, 1, 0);
		expect(shown()).toHaveLength(2);
		expect(scene.meshes.length).toBe(made);
		view.dispose();
		expect(scene.meshes).toEqual([]);
		scene.getEngine().dispose();
	});

	it('stands where core has it, in the air or on its feet, with its ball and its missiles, and goes when it is done', async () => {
		const scene = new Scene(new NullEngine());
		const url = `data:;base64,${readFileSync(`public${ROYAL_URL}`).toString('base64')}`;
		const view = createRoyalView(scene, (paint) => loadRoyal(scene, paint, url));
		await view.ready;
		let clock = 0;
		const on = (s: Scout, ms = 100, swarm?: Parameters<typeof view.frame>[1]) => {
			for (let n = 0; n < ms; n += 100)
				view.frame([scoutAt(world, { x: 9, z: 0 }, 0, 1), s], swarm, 1, (clock += 100));
		};
		const bodies = () =>
			scene.transformNodes.filter((n) => n.name === 'Royal Command Battloid' && n.isEnabled(false));
		const missiles = () =>
			scene.meshes.filter((m) => m.name.startsWith('Royal missile') && m.isEnabled(false));
		on(one(), 1500);
		expect(bodies()).toHaveLength(1);
		expect(bodies()[0]!.position.y + FLIGHT.high).toBeCloseTo(one().position.y, 1);
		expect(view.balls()).toHaveLength(0);
		expect(missiles()).toHaveLength(0);
		on(one({ act: { kind: 'gun', ms: 800, at: { x: 0, y: 1, z: 80 } } }));
		expect(view.balls()[0]!.swell).toBeGreaterThan(0.5);
		const m = launched(
			{ id: 'a', nth: 0, from: podAt(one(), 1), at: { x: 0, y: 1, z: 80 }, heading: 0 },
			3
		);
		on(one(), 100, [m]);
		expect(missiles().length).toBeGreaterThan(0);
		// Its nose the way it goes, its tail behind it, and thickest where the two meet.
		const spread = (name: string) => {
			const mesh = missiles().find((x) => x.name === name) as Mesh;
			const [world] = mesh.thinInstanceGetWorldMatrices();
			const at = mesh.getVerticesData('position')!;
			const along: { by: number; off: number }[] = [];
			for (let k = 0; k < at.length; k += 3) {
				const p = Vector3.TransformCoordinates(Vector3.FromArray(at, k), world!);
				const by = [p.x - m.at.x, p.y - m.at.y, p.z - m.at.z] as const;
				const on = by[0] * m.dir.x + by[1] * m.dir.y + by[2] * m.dir.z;
				along.push({ by: on, off: Math.sqrt(Math.max(0, Math.hypot(...by) ** 2 - on ** 2)) });
			}
			const widest = along.reduce((a, b) => (b.off > a.off ? b : a)).by;
			return { widest, front: Math.max(...along.map((a) => a.by)) };
		};
		const [body, tail] = [spread('Royal missile'), spread('Royal missile tail')];
		expect(body.front).toBeGreaterThan(0.4);
		expect(body.widest).toBeCloseTo(-body.front, 2);
		expect(tail.front).toBeCloseTo(body.widest, 2);
		expect(tail.widest).toBeCloseTo(tail.front, 2);
		on(one());
		expect(missiles()).toHaveLength(0);
		on(stood(), 1500);
		expect(bodies()[0]!.position.y).toBeCloseTo(0, 1);
		expect(auditShadows(scene)).toEqual([]);
		on(stood({ health: { max: 30, left: 0 }, fell: true }), 12_000);
		expect(bodies()).toHaveLength(0);
		view.dispose();
		scene.getEngine().dispose();
	});
});
