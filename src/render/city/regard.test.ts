// The Soldier, the Shock Trooper, the Enforcer and the Royal showing an order and what they notice (#4060): whole at every moment, on the place core has, and not a hair different where nobody keeps a mind.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Attention } from '../../core/earth/colony/attention';
import { MOOD_TICKS } from '../../core/earth/colony/expression';
import { enforcerAt, FRESH } from '../../core/earth/enforcer';
import { ORDERS } from '../../core/earth/invidOrders';
import type { RegisLine } from '../../core/earth/regis';
import { ROYAL, royalAt } from '../../core/earth/royal';
import type { Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { SOLDIER, soldierAt } from '../../core/earth/soldier';
import { trooperAt } from '../../core/earth/trooper';
import { STEP_MS } from '../../core/loop';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { followRegard, mindsNothing, NO_REGARD, REGARD, regardOf, type Regard } from './regard';
import { ENFORCER_URL, loadEnforcer } from './enforcerModel';
import { createEnforcerView } from './enforcerView';
import { loadShockTrooper, SHOCK_TROOPER_URL } from './shockTrooperModel';
import { createShockTrooperView } from './shockTrooperView';
import { loadSoldier, SOLDIER_URL } from './soldierModel';
import { BARREL } from './soldierMoves';
import { createSoldierView } from './soldierView';

// The decoders a file needs are the pipeline's own: no network.
beforeAll(async () => void (await loadInBabylon(`public${SOLDIER_URL}`)));

const { world } = townOf(5);
const AT = { x: -120, z: 0 };
const TICK = 100;

/** The way a Soldier's right gun points (./soldierMoves `BARREL`, the left's in a mirror). */
function pointsAt(root: TransformNode): Vector3 {
	root.computeWorldMatrix(true);
	const nodes = root.getChildTransformNodes(false);
	for (const n of nodes) n.computeWorldMatrix(true);
	const fore = nodes.find((n) => n.name === 'Fore.R')!;
	const barrel = new Vector3(-BARREL.x, BARREL.y, BARREL.z);
	return Vector3.TransformNormal(barrel, fore.getWorldMatrix());
}

describe('how it comes round to a thing (#4060)', () => {
	const chief = soldierAt(world, AT, 0, 2);
	const left = { x: AT.x - 20, y: 0, z: 0 };
	const called = (ms: number): Scout => ({
		...chief,
		told: { by: 7, rank: 2, phase: 'call', ms, at: left, leave: [] }
	});
	const over = (s: (ms: number) => Scout, ms: number, slow = 1, mind: number | null = TICK) => {
		const m = mindsNothing();
		const all: Regard[] = [];
		for (let t = 0; t <= ms; t += STEP_MS) {
			followRegard(m, s(t), STEP_MS, mind ?? undefined, slow);
			all.push(regardOf(m));
		}
		return all;
	};

	it('its eye goes first and its head after, and a heavier one takes longer over it', () => {
		const half = (all: readonly Regard[], k: 'eye' | 'head') =>
			all.findIndex((r) => r[k] > REGARD[k] / 2);
		const [light, heavy] = [over(called, 1500), over(called, 1500, 2.4)];
		expect(half(light, 'eye')).toBeLessThan(half(light, 'head'));
		expect(half(heavy, 'eye')).toBeGreaterThan(half(light, 'eye'));
		expect(light.at(-1)!.eye).toBeCloseTo(REGARD.eye, 1);
	});

	it('looks to the caller, then to the place, then goes: and comes back to nothing', () => {
		const right = { x: AT.x + 20, y: 0, z: 0 };
		const all = over(
			(ms) =>
				ms < 1000
					? called(ms)
					: {
							...chief,
							told: { by: 7, rank: 2, phase: 'go', ms: ms - 1000, at: right, leave: [] }
						},
			4500
		);
		const at = (ms: number) => all[Math.round(ms / STEP_MS)]!;
		expect(at(900).eye).toBeGreaterThan(0.8);
		expect(at(900).heed).toBeGreaterThan(0.9);
		expect(at(1700).eye).toBeLessThan(-0.8);
		expect(at(4400)).toMatchObject({ on: 0, eye: 0, head: 0, heed: 0 });
	});

	it('looks to both sides and sinks with its leader gone, for just as long as core has it stand', () => {
		const all = over(
			(ms) =>
				ms < ORDERS.lostMs
					? { ...chief, told: { by: 7, rank: 0, phase: 'lost', ms, at: left, leave: [] } }
					: chief,
			ORDERS.lostMs + 1500
		);
		expect(Math.max(...all.map((r) => r.eye))).toBeGreaterThan(0.4);
		expect(Math.min(...all.map((r) => r.eye))).toBeLessThan(-0.4);
		expect(all[Math.round(1000 / STEP_MS)]!.lost).toBeGreaterThan(0.9);
		expect(all.at(-1)!).toMatchObject({ on: 0, lost: 0, eye: 0 });
	});

	it('starts at something strong and gets over it, and looks the way it perceived it', () => {
		const where = { kind: 'patch', x: AT.x - 20, z: 0, radius: 4 } as const;
		const focus = { family: 'seen', where, salience: 0.9, novel: 1, onset: TICK, since: TICK };
		const attention = { focus: { ...focus, last: TICK, asked: 0, tried: [] }, known: [] };
		const s = { ...chief, attention: attention as Attention };
		const m = mindsNothing();
		const start: number[] = [];
		for (let t = 0; t < 90; t++) {
			followRegard(m, s, STEP_MS, TICK + t);
			start.push(regardOf(m).start);
		}
		expect(Math.max(...start.slice(0, MOOD_TICKS.startled))).toBeGreaterThan(0.4);
		expect(start.at(-1)).toBe(0);
		expect(regardOf(m).eye).toBeGreaterThan(0.8);
		// Busy with something that comes first, there is nothing of it.
		expect(regardOf(m, 1)).toMatchObject({ on: 0, eye: 0, head: 0, start: 0 });
	});

	it('is nothing at all, to the last bit, where nobody keeps a mind', () => {
		for (const r of over(called, 2000, 1, null)) expect(r).toEqual(NO_REGARD);
		const { arm, ...rest } = NO_REGARD;
		expect(arm).toBeNull();
		expect(Object.values(rest).every((v) => Object.is(v, 0))).toBe(true);
	});

	it('changes no record it is shown', () => {
		const all = [
			called(300),
			enforcerAt(world, AT, 0, 3),
			trooperAt(world, AT, 0, 4),
			royalAt(world, AT, 0, 5, ROYAL.high.watches)
		];
		const was = structuredClone(all.map((s) => ({ ...s })));
		for (const s of all) followRegard(mindsNothing(), s, STEP_MS, TICK);
		expect(all).toEqual(was);
		expect(FRESH.phase).toBe('walk');
	});
});

describe('the Soldiers drawn with a mind, and without (#4060)', () => {
	it('keeps its arm on the place after its order, only with one, and for no longer than a second', async () => {
		const scene = new Scene(new NullEngine());
		const file = `data:;base64,${readFileSync(`public${SOLDIER_URL}`).toString('base64')}`;
		const plain = soldierAt(world, { x: 0, z: 0 }, 0, 2);
		const place = { x: 8, y: 0, z: 30 };
		const { raiseMs, dropMs, restMs } = SOLDIER.point;
		const at = (ms: number): Scout => {
			const into = ms - raiseMs;
			const point =
				into < 0
					? ({ phase: 'raise', ms, at: place } as const)
					: into < dropMs
						? ({ phase: 'drop', ms: into, at: place } as const)
						: null;
			const said = into < 0 ? {} : { said: place, restMs: restMs - into };
			return { ...plain, soldier: { ...plain.soldier!, point, ...said } };
		};
		/** Which way its right forearm points, tick by tick. */
		const played = async (mind: number | undefined) => {
			const view = createSoldierView(scene, loadSoldier(scene, file));
			await view.ready;
			const way: Vector3[] = [];
			for (let ms = 0; ms < raiseMs + 2500; ms += STEP_MS) {
				view.frame([at(ms)], 1, ms, null, mind);
				const root = scene.transformNodes.find(
					(n) => n.name === 'Invid Soldier' && n.isEnabled(false)
				)!;
				way.push(pointsAt(root));
			}
			view.dispose();
			return (ms: number) => way[Math.round((raiseMs + ms) / STEP_MS)]!;
		};
		const [without, with_] = [await played(undefined), await played(TICK)];
		const same = (ms: number) => Vector3.Distance(with_(ms), without(ms));
		expect(with_(-100).y).toBeCloseTo(without(-100).y, 1);
		expect(Math.atan2(with_(800).x, with_(800).z)).toBeCloseTo(Math.atan2(8, 30), 1);
		expect(with_(800).y).toBeGreaterThan(-0.1);
		expect(without(800).y).toBeLessThan(-0.3);
		expect(same(2300)).toBeLessThan(0.05);
		scene.getEngine().dispose();
	});
});

describe('each kind drawn as it is called (#4060)', () => {
	const place = { x: 30, y: 0, z: 30 };
	const told = { by: 7, rank: 2, phase: 'call', ms: 0, at: place, leave: [] } as const;
	const url = (path: string) => `data:;base64,${readFileSync(`public${path}`).toString('base64')}`;
	const HERE = { x: 0, z: 0 };
	const up = { phase: 'up' as const, sunk: 0, sunkBefore: 0 };
	const digger = trooperAt(world, HERE, 0, 4);
	const cases: readonly (readonly [string, string, Scout, (scene: Scene) => Shown])[] = [
		[
			'Soldier',
			'Eye',
			soldierAt(world, HERE, 0, 2),
			(scene) => {
				const v = createSoldierView(scene, loadSoldier(scene, url(SOLDIER_URL)));
				return { ready: v.ready, frame: (s, ms, mind, line) => v.frame([s], 1, ms, line, mind) };
			}
		],
		[
			'Shock Trooper',
			'Eye',
			{ ...digger, trooper: { ...digger.trooper!, ...up } },
			(scene) => {
				const file = loadShockTrooper(scene, url(SHOCK_TROOPER_URL));
				const v = createShockTrooperView(scene, { lowPower: true }, file);
				const frame: Shown['frame'] = (s, ms, mind, line) =>
					v.frame([s], undefined, 1, ms, [], line, mind);
				return { ready: v.ready, frame };
			}
		],
		[
			'Enforcer',
			'Eye',
			enforcerAt(world, HERE, 0, 3),
			(scene) => {
				const v = createEnforcerView(scene, loadEnforcer(scene, url(ENFORCER_URL)));
				return { ready: v.ready, frame: (s, ms, mind, line) => v.frame([s], 1, ms, line, mind) };
			}
		]
	];
	interface Shown {
		readonly ready: Promise<void>;
		frame(s: Scout, ms: number, mind: number | undefined, line?: RegisLine): void;
	}
	/** Which way `joint` has turned in the world from how it was: above 0, to +x. */
	const facing = (scene: Scene, joint: string) => {
		const node = scene.transformNodes.find((n) => n.name === joint && n.isEnabled())!;
		const up: TransformNode[] = [];
		for (let n: TransformNode | null = node; n; n = n.parent as TransformNode | null) up.unshift(n);
		for (const n of up) n.computeWorldMatrix(true);
		return node.getWorldMatrix().clone();
	};
	it.each(cases)('the %s turns its eye toward its caller, not away', async (_, joint, s, make) => {
		const scene = new Scene(new NullEngine());
		const view = make(scene);
		await view.ready;
		const play = (one: Scout, from: number, mind?: number, line?: RegisLine) => {
			for (let ms = from; ms < from + 1500; ms += 50) view.frame(one, ms, mind, line);
			return facing(scene, joint);
		};
		// Looking where it looks with nothing on its mind, but for its own glancing about.
		const was = play({ ...s, told }, 0);
		const now = play({ ...s, told }, 1500, TICK);
		const ahead = Vector3.TransformNormal(new Vector3(0, 0, 1), was.clone().invert());
		const to = Vector3.TransformNormal(ahead, now);
		// Its caller is half a right angle off, to +x.
		expect(Math.atan2(to.x, to.z)).toBeGreaterThan(0.45);
		expect(Math.atan2(to.x, to.z)).toBeLessThan(1);
		// With the Regis speaking through it, its eye is hers.
		const hers = { who: s.id, ms: 500, lastsMs: 9000 } as RegisLine;
		const spoken = Vector3.TransformNormal(ahead, play({ ...s, told }, 3000, TICK, hers));
		expect(Math.abs(Math.atan2(spoken.x, spoken.z))).toBeLessThan(0.45);
		scene.getEngine().dispose();
	});
});
