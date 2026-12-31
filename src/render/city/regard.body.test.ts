// The Soldier, the Shock Trooper, the Enforcer and the Royal holding an order or a thing noticed (#4060): no piece through another at any moment of it, and each arm on its place.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SOLDIER } from '../../core/earth/soldier';
import { amiss as enforcerAmiss, enforcer, type Enforcer } from './enforcer.checks';
import { liveAt as enforcerLive } from './enforcerLive';
import { createEnforcerRig, strike as strikeEnforcer } from './enforcerMoves';
import { clashes, gaps } from './modelParts.checks';
import { NO_REGARD, REGARD, type Regard } from './regard';
import { amiss as royalAmiss, royal, type Royal } from './royal.checks';
import { liveAt as royalLive } from './royalLive';
import { createRoyalRig, strike as strikeRoyal } from './royalMoves';
import { trooper, trooperFile, type Trooper } from './shockTrooper.checks';
import { liveAt as trooperLive } from './shockTrooperLive';
import { strike as strikeTrooper } from './shockTrooperMoves';
import { trooperMeetings, trooperPiece } from './shockTrooperParts.checks';
import { amiss as soldierAmiss, soldier, type Soldier } from './soldier.checks';
import {
	BARREL,
	createSoldierRig,
	liveAt as soldierLive,
	strike as strikeSoldier
} from './soldierMoves';

/** Every corner of what a body may be asked for: each to one side and the other, coming on. */
const LOOKS: readonly (readonly [string, (k: number) => Partial<Regard>])[] = [
	['looks to its left', (k) => ({ on: k, eye: REGARD.eye * k, head: REGARD.head * k })],
	['looks to its right', (k) => ({ on: k, eye: -REGARD.eye * k, head: -REGARD.head * k })],
	['listens', (k) => ({ on: 1, heed: k, eye: REGARD.eye * (1 - k) })],
	['is left without a leader', (k) => ({ on: 1, lost: k, eye: 0.7 - 1.4 * k, head: 0.5 - k })],
	['starts', (k) => ({ on: 1, start: k, eye: -REGARD.eye, head: -REGARD.head * k })]
];
const steps = (n: number) => Array.from({ length: n + 1 }, (_, k) => k / n);
/** The way a Soldier's right gun points (./soldierMoves `BARREL`, the left's in a mirror). */
function pointsAt(root: TransformNode): Vector3 {
	root.computeWorldMatrix(true);
	const nodes = root.getChildTransformNodes(false);
	for (const n of nodes) n.computeWorldMatrix(true);
	const fore = nodes.find((n) => n.name === 'Fore.R')!;
	const barrel = new Vector3(-BARREL.x, BARREL.y, BARREL.z);
	return Vector3.TransformNormal(barrel, fore.getWorldMatrix());
}
const regard = (r: Partial<Regard>): Regard => ({ ...NO_REGARD, ...r });

describe('no piece of it goes through another, or off it (#4060)', () => {
	describe('the Soldier', () => {
		let one: Soldier;
		beforeAll(async () => void (one = await soldier()));
		afterAll(() => one.scene.getEngine().dispose());
		const still = { steps: 0, walk: 0, up: 0, down: 0, aim: 0, lit: 0, kick: 0, struck: 0 };
		const hold = (r: Partial<Regard>, more: object = {}) => {
			const now = { ...still, fallen: 0, ...more, regard: regard(r) };
			const short = strikeSoldier(
				one.model,
				soldierLive(now, SOLDIER.stride),
				createSoldierRig(one.model)
			);
			one.settle();
			return [...soldierAmiss(one), ...(short > 0.01 ? [`a foot ${short} short`] : [])];
		};
		it.each(LOOKS)('%s, stood and walking', (_, at) => {
			for (const k of steps(3)) {
				expect(hold(at(k)), `${k}`).toEqual([]);
				expect(hold(at(k), { walk: 1, steps: 2 * k }), `walking ${k}`).toEqual([]);
			}
		});
		it('points to either side, and its forearm goes there', () => {
			for (const arm of [-2, -0.5, -0.2, 0, 0.35, 1.5]) {
				for (const k of steps(3))
					expect(hold({ arm }, { up: 1 - k, down: k }), `${arm} ${k}`).toEqual([]);
				const way = pointsAt(one.model.root);
				if (Math.abs(arm) < 1)
					expect(Math.abs(-Math.atan2(way.x, way.z) - arm), `${arm}`).toBeLessThan(0.05);
			}
		});
	});

	describe('the Shock Trooper', () => {
		let scene: Scene;
		let t: Trooper;
		beforeAll(async () => {
			const made = await trooperFile();
			scene = made.scene;
			t = trooper(scene, made.file, true);
		});
		afterAll(() => scene.getEngine().dispose());
		it.each(LOOKS)('%s, stood and walking', (_, at) => {
			const meetings = trooperMeetings(true);
			const sits = { out: 1, climbs: true, aim: 0, kick: 0, lit: 0, struck: 0, fallen: 0, look: 0 };
			for (const k of steps(3))
				for (const walk of [0, 1]) {
					const now = { ...sits, walk, steps: 2 * k, regard: regard(at(k)) };
					strikeTrooper(t.model, trooperLive(now), t.legs);
					t.model.root.computeWorldMatrix(true);
					for (const n of t.model.root.getChildTransformNodes(false)) n.computeWorldMatrix(true);
					expect(clashes(t.model.meshes, meetings, trooperPiece), `${k} ${walk}`).toEqual([]);
					expect(gaps(t.model.meshes, meetings, trooperPiece), `${k} ${walk}`).toEqual([]);
				}
		});
	});

	describe('the Enforcer', () => {
		let one: Enforcer;
		beforeAll(async () => void (one = await enforcer()));
		afterAll(() => one.scene.getEngine().dispose());
		it.each(LOOKS)('%s, stood, turning and walking', (_, at) => {
			const rig = createEnforcerRig(one.model);
			const stands = { aim: 0, point: { up: 6.5, ahead: 10 }, shove: 0, chin: 0, bows: 0 };
			for (const k of steps(2))
				for (const [ahead, round] of [
					[0, 0],
					[0, 1],
					[1, 0]
				] as const) {
					const now = { ...stands, ports: [0, 0, 0] as const, struck: 0, look: 0 };
					const pose = enforcerLive({ ...now, tread: 2 * k, ahead, round, regard: regard(at(k)) });
					strikeEnforcer(one.model, pose, rig);
					one.settle();
					expect(enforcerAmiss(one), `${k} ${ahead} ${round}`).toEqual([]);
				}
		});
	});

	describe('the Royal Command Battloid', () => {
		let one: Royal;
		beforeAll(async () => void (one = await royal()));
		afterAll(() => one.scene.getEngine().dispose());
		const hangs = {
			...{ air: 1, lean: 0, bank: 0, s: 0, crouch: 0, point: 0, waver: 0, aim: 0, guard: 0 },
			...{ pods: 0, kick: 0, lit: 0, struck: 0, hurt: 0, fallen: 0 }
		};
		const hold = (r: Partial<Regard>, more: object = {}) => {
			const pose = royalLive({ ...hangs, ...more, regard: regard(r) });
			strikeRoyal(one.model, pose, createRoyalRig(one.model));
			one.settle();
			return royalAmiss(one);
		};
		it.each(LOOKS)('%s', (_, at) => {
			for (const k of steps(5)) expect(hold(at(k)), `${k}`).toEqual([]);
		});
		it('puts its arm up to call, and down on a place to either side and under it', () => {
			for (const k of steps(8)) {
				expect(hold({}, { call: k }), `up ${k}`).toEqual([]);
				expect(hold({}, { call: k, air: 0 }), `up on its feet ${k}`).toEqual([]);
				for (const arm of [-1, 0, 1])
					expect(hold({ arm }, { call: 1 - k, point: k, down: 0.8 * k }), `${arm} ${k}`).toEqual(
						[]
					);
			}
		});
		it('has its hand far higher as it calls than as it points: two things from down the street', () => {
			const hand = (more: object) => {
				hold({}, more);
				const nodes = one.model.root.getChildTransformNodes(false);
				return nodes
					.find((n) => n.name === 'Hand.L')!
					.getAbsolutePosition()
					.clone();
			};
			const [call, point] = [hand({ call: 1 }), hand({ point: 1 })];
			expect(call.y - point.y).toBeGreaterThan(1.5);
			expect(point.z - call.z).toBeGreaterThan(1);
			expect(hand({ point: 1, down: 0.7 }).y).toBeLessThan(point.y - 0.5);
		});
	});
});
