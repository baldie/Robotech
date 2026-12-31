// The Cyclone's change into the new armour (#3428), on the three models as the game loads them.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { ARMOUR } from '../../core/drive/armour';
import { createCycloneModel, CYCLONE_URLS, loadCyclone, type CycloneModel } from './cycloneModel';
import { leanOf, STANDING, type StancePose } from './cycloneStance';
import {
	FLASH,
	flashAt,
	LOCK_ORDER,
	lockedAt,
	lockOf,
	LOCKS,
	SHOULDER_WHEEL,
	type Lock
} from './cycloneSwap';
import { createCycloneSwapModel, pickNewArmour, type CycloneSwapModel } from './cycloneSwapModel';
import { loadRand, RAND_URL } from './randModel';

/** One frame of the change at 60 a second. */
const FRAME = 1000 / 60 / ARMOUR.changeMs;

describe('the beat (#3428)', () => {
	it('is David’s nine, evenly from near the start, each flash out before the next', () => {
		expect(LOCK_ORDER).toHaveLength(9);
		const at = LOCK_ORDER.map((lock) => LOCKS[lock]);
		expect(at[0]).toBeLessThan(0.15);
		at.slice(1).forEach((t, n) => {
			expect(t - at[n]!).toBeGreaterThan(0.09);
			expect(t - at[n]!).toBeLessThan(0.12);
			expect(at[n]! + FLASH.fall).toBeLessThanOrEqual(t - FLASH.rise + 1e-9);
		});
		for (const lock of LOCK_ORDER) expect(flashAt(LOCKS[lock])).toEqual({ lock, glow: 1 });
		expect(flashAt(0)).toBeNull();
		expect(flashAt(1)).toBeNull();
	});

	it('has a kill switch in the link', () => {
		expect(pickNewArmour('')).toBe(true);
		expect(pickNewArmour('?armour=old')).toBe(false);
	});
});

describe('the change (#3428)', () => {
	const scene = new Scene(new NullEngine());
	const data = (url: string) => `data:;base64,${readFileSync(`public${url}`).toString('base64')}`;
	let bare: CycloneModel;
	let model: CycloneSwapModel;
	const node = (name: string): TransformNode =>
		bare.nodes.bike.get(name) ?? bare.nodes.rider.get(name)!;
	const suit = (name: string) => model.joint(name)!;
	const at = (n: TransformNode): Vector3 => {
		const chain: TransformNode[] = [];
		for (let x: TransformNode | null = n; x; x = x.parent as TransformNode | null) chain.unshift(x);
		for (const x of chain) x.computeWorldMatrix(true);
		return n.getAbsolutePosition().clone();
	};
	const shell = () => model.meshes.find((m) => m.name.endsWith('shell'))!;
	/** Which parts of a mesh are drawn, by the joint that holds each corner. */
	const drawn = (mesh: AbstractMesh, of: (joint: string) => Lock | null): Set<Lock> => {
		if (!mesh.isEnabled(false)) return new Set();
		const { indexStart, indexCount } = mesh.subMeshes[0]!;
		const names: string[] = [];
		for (const b of mesh.skeleton!.bones)
			names[b.getIndex()] = b.getTransformNode()?.name ?? b.name;
		const by = mesh.getVerticesData('matricesIndices')!;
		const weights = mesh.getVerticesData('matricesWeights')!;
		const count = new Map<Lock, number>();
		const indices = mesh.getIndices()!;
		for (let i = indexStart; i < indexStart + indexCount; i++) {
			const v = indices[i]! * 4;
			// Where the skin is held by two, either may say.
			if (weights[v]! < 0.95) continue;
			const lock = of(names[by[v]!]!);
			if (lock) count.set(lock, (count.get(lock) ?? 0) + 1);
		}
		return new Set([...count].filter(([, n]) => n > 30).map(([lock]) => lock));
	};

	beforeAll(async () => {
		await loadInBabylon(`public${CYCLONE_URLS.rider}`);
		const files = await loadCyclone(scene, {
			cyclone: data(CYCLONE_URLS.cyclone),
			rider: data(CYCLONE_URLS.rider)
		});
		bare = createCycloneModel(scene, files);
		model = createCycloneSwapModel(scene, bare, await loadRand(scene, data(RAND_URL)));
	});
	afterAll(() => scene.getEngine().dispose());
	beforeEach(() => {
		model.steer(0);
		model.change(0);
	});

	it.each([0, 0.7, -1])(
		'never moves the rider’s hips forward, back or sideways, bars at %s: they only rise, once',
		(steer) => {
			model.steer(steer);
			model.change(0);
			const seat = at(node('hips'));
			let last = seat.y;
			for (let k = FRAME; k <= 1; k += FRAME / 2) {
				model.change(k);
				for (const hips of [at(node('hips')), at(suit('hips'))]) {
					expect(Math.hypot(hips.x - seat.x, hips.z - seat.z)).toBeLessThan(1e-3);
					expect(hips.y).toBeGreaterThan(last - 1e-3);
				}
				last = at(suit('hips')).y;
			}
			model.stand({ ...STANDING, settle: 0 });
			const stood = at(suit('hips'));
			expect(Math.hypot(stood.x - seat.x, stood.z - seat.z)).toBeLessThan(1e-3);
			expect(stood.y - seat.y).toBeLessThan(0.12);
		}
	);

	it('straightens the back and the head in one move: no dip, no nod', () => {
		const height = (k: number) => {
			model.change(k);
			return at(node('head')).y;
		};
		let last = height(0);
		for (let k = FRAME; k <= LOCKS.head; k += FRAME) {
			const now = height(k);
			expect(now, `at ${k.toFixed(2)}`).toBeGreaterThan(last - 2e-3);
			last = now;
		}
	});

	it('shows each limb once: the bike’s and the rider’s till it locks, the armour’s after', () => {
		const times = LOCK_ORDER.map((lock) => LOCKS[lock]);
		const moments = [0, ...times.flatMap((t) => [t - 0.01, t + 0.001]), 1];
		for (const k of moments) {
			model.change(k);
			const on = LOCK_ORDER.filter((lock) => k >= LOCKS[lock]);
			expect(lockedAt(k)).toBe(on.length);
			const off = LOCK_ORDER.filter((lock) => k < LOCKS[lock]);
			// But for the exhaust pipes, there all through it (#4276, cyclonePipes.test.ts).
			const armour = drawn(shell(), (j) => (j.startsWith('pipe_') ? null : lockOf(j, 'armour')));
			expect([...armour].sort(), `armour at ${k}`).toEqual([...on].sort());
			// The chest is only ever the bike's cowl on the rider's own trunk, which shows till the pack is on.
			const rider = drawn(model.rider[0]!, (j) => lockOf(j, 'rider'));
			expect([...rider].sort(), `rider at ${k}`).toEqual(off.filter((l) => l !== 'chest').sort());
			// A part of the bike's that has gone is drawn at no size, and none goes before its time.
			for (const [name, part] of bare.nodes.bike)
				if (name.startsWith('Part.') && k > 0 && k < 1) {
					at(part);
					const lock = model.lock(name)!;
					expect(part.absoluteScaling.length() > 1e-6, `${name} at ${k}`).toBe(k < LOCKS[lock]);
				}
		}
	});

	it('draws nothing of the bike or its rider once the armour stands, and nothing of it before but its pipes (#4276)', () => {
		expect(shell().subMeshes[0]!.indexCount / 3).toBeLessThan(1500);
		expect(model.bike[0]!.isEnabled(false)).toBe(true);
		model.stand(STANDING);
		expect(shell().isEnabled(false)).toBe(true);
		expect(model.bike[0]!.isEnabled(false)).toBe(false);
		expect(model.rider[0]!.isEnabled(false)).toBe(false);
	});

	it('keeps all the faces each of the three models has', () => {
		// Never fewer than they had as this began (#3428).
		expect(model.bike[0]!.getTotalIndices() / 3).toBeGreaterThanOrEqual(29_900);
		expect(model.rider[0]!.getTotalIndices() / 3).toBeGreaterThanOrEqual(27_900);
		expect(shell().getTotalIndices() / 3).toBeGreaterThanOrEqual(31_900);
	});

	/** How far apart two parts of the bike are now, m. */
	const apart = (a: string, b: string) => Vector3.Distance(at(node(a)), at(node(b)));

	it('never lets the front wheel or the left launcher go: on the fork, and the fork in the hand', () => {
		const [wheel, fork, launcher, top] = [
			'Wheel.Front',
			'Part.suspension_izq002',
			'Part.Gengon008',
			'Part.suspension_izq003'
		];
		const were = { wheel: apart(wheel, fork), launcher: apart(launcher, fork) };
		const held = apart(top, 'hand_L');
		for (let k = 0; k < LOCKS.arm_L; k += FRAME) {
			model.change(k);
			expect(apart(wheel, fork), `wheel at ${k.toFixed(2)}`).toBeLessThan(were.wheel + 0.02);
			expect(apart(launcher, fork), `launcher at ${k.toFixed(2)}`).toBeLessThan(
				were.launcher + 0.02
			);
			expect(apart(top, 'hand_L'), `hand at ${k.toFixed(2)}`).toBeLessThan(held + 0.02);
		}
		// Then it is where the armour's own wheel comes, and waits for it.
		for (const k of [LOCKS.arm_L + 0.01, LOCKS.pack - 0.01]) {
			model.change(k);
			const pack = suit('pack');
			at(pack);
			const { x, y, z } = SHOULDER_WHEEL.at;
			const hub = new Vector3(x, y, z).subtract(PACK);
			const spot = Vector3.TransformCoordinates(hub, pack.getWorldMatrix());
			expect(Vector3.Distance(at(node('Wheel.Front')), spot)).toBeLessThan(0.02);
		}
	});
	/** Where the armour's chest, and so its pack, is in its file. */
	const PACK = new Vector3(-0.015, 1.45, -0.011);

	it('has no limb or part jump, there or back, or turned round half way', () => {
		const names = [
			'Wheel.Front',
			'Wheel.Rear',
			'Part.Turbina002',
			'Part.Arma002',
			'Part.Pechera002'
		];
		const bodies = ['head', 'hand_L', 'hand_R', 'chest', 'foot_L', 'foot_R'];
		const places = (k: number) => {
			model.change(k);
			return new Map([
				// What has gone is nowhere.
				...names.filter((n) => node(n).scaling.x > 0).map((n) => [n, at(node(n))] as const),
				// The rider's own till the armour's is on.
				...bodies.map((n) => {
					const on = k >= LOCKS[lockOf(n, 'armour')];
					return [on ? `armour ${n}` : n, at(on ? suit(n) : node(n))] as const;
				})
			]);
		};
		const up = Array.from({ length: 46 }, (_, i) => i / 45);
		const ways = {
			there: up,
			back: [...up].reverse(),
			turned: [...up.slice(0, 24), ...up.slice(0, 23).reverse()]
		};
		for (const [name, ks] of Object.entries(ways)) {
			let last = places(ks[0]!);
			for (const k of ks.slice(1)) {
				const now = places(k);
				for (const [part, p] of now) {
					const was = last.get(part);
					// The front wheel goes over in 0.3 s: a quarter of a metre a frame at its quickest.
					if (was) expect(Vector3.Distance(p, was), `${name} ${part} at ${k}`).toBeLessThan(0.26);
				}
				last = now;
			}
		}
		// Wherever it was turned round, there is one place for each moment.
		const once = places(0.4);
		places(0.9);
		for (const [part, p] of places(0.4))
			expect(Vector3.Distance(p, once.get(part)!)).toBeLessThan(1e-6);
	});

	it('begins as it is ridden and ends in its stance: no jump at either end', () => {
		model.steer(0.6);
		model.change(0);
		const [parts, limbs] = [
			['Wheel.Front', 'Steer', 'Part.Turbina002', 'Part.COSTIZ005'],
			['head', 'hand_L', 'hand_R', 'foot_L', 'hips']
		];
		const ridden = [...parts!, ...limbs!].map((n) => at(node(n)));
		model.change(1e-4);
		[...parts!, ...limbs!].forEach((n, i) =>
			expect(Vector3.Distance(at(node(n)), ridden[i]!), n).toBeLessThan(5e-3)
		);
		const joints = ['head', 'hand_L', 'hand_R', 'foot_L', 'foot_R', 'kneecap_L', 'pack'];
		model.change(1);
		const ends = joints.map((n) => at(suit(n)));
		model.stand({ ...STANDING, settle: 0 });
		joints.forEach((n, i) => expect(Vector3.Distance(at(suit(n)), ends[i]!), n).toBeLessThan(2e-3));
	});

	it('folds back into the very same motorcycle, its bars and wheels as they are', () => {
		model.steer(0.5);
		model.roll(1.3);
		model.change(0);
		const names = [...bare.nodes.bike.keys(), ...bare.nodes.rider.keys()];
		const shapes = () => names.map((n) => (at(node(n)), node(n).getWorldMatrix().clone()));
		const before = shapes();
		model.change(0.6);
		model.stand({ ...STANDING, aim: 1, stride: 0.4, ahead: 7, pace: 1.9 });
		model.change(0.3);
		model.change(0);
		shapes().forEach((m, i) =>
			m.asArray().forEach((v, k) => expect(v, names[i]).toBeCloseTo(before[i]!.m[k]!, 4))
		);
		model.roll(0);
	});

	describe('the armour on its feet', () => {
		const { jog, sprint, strideLength, sprintStrideLength } = ARMOUR.legs;
		const goes = (ahead: number, right: number, more: Partial<StancePose> = {}) => {
			const pace = Math.hypot(ahead, right) > jog ? sprintStrideLength! : strideLength;
			const lean = leanOf(ahead, right, jog, sprint);
			model.stand({ ...STANDING, ...{ pace, ahead, right, jog, sprint, lean }, ...more });
		};

		/** The lowest corner of it over the road, m. */
		const lowest = () => {
			const mesh = shell();
			at(suit('foot_L'));
			for (const n of armourNodes()) n.computeWorldMatrix(true);
			mesh.computeWorldMatrix(true);
			mesh.skeleton!.prepare(true);
			const p = mesh.getPositionData(true)!;
			let low = Infinity;
			// Its frame is the scene's but for a mirror: up is up.
			for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i]!);
			return low;
		};
		const armourNodes = () => model.root.getChildTransformNodes(false);

		it.each([
			['a jog', jog, 0],
			['a sprint', sprint, 0],
			['a sprint sideways', 0, sprint],
			['a jog backwards', -jog, 0]
		])('at %s slides no foot, nor puts one through the ground', (_, ahead, right) => {
			const speed = Math.hypot(ahead, right);
			const pace = speed > jog ? sprintStrideLength! : strideLength;
			const steps = 200;
			for (const side of ['L', 'R']) {
				model.stand(STANDING);
				const flat = at(suit(`foot_${side}`)).y;
				let [still, slid] = [0, 0];
				let last: Vector3 | null = null;
				for (let i = 0; i <= steps; i++) {
					const stride = (2 * i) / steps;
					goes(ahead, right, { stride });
					const foot = at(suit(`foot_${side}`));
					expect(foot.y).toBeGreaterThan(flat - 0.01);
					if (i % 10 === 0) expect(lowest(), `stride ${stride}`).toBeGreaterThan(-0.03);
					const down = foot.y < flat + 2e-3;
					foot.x += ((stride * pace) / speed) * right;
					foot.z += ((stride * pace) / speed) * ahead;
					if (last && down) {
						if (Vector3.Distance(foot, last) < 4e-3) still++;
						else slid++;
					}
					last = foot;
				}
				expect(still / steps, side).toBeGreaterThan(0.1);
				expect(slid, side).toBeLessThanOrEqual(steps * 0.02);
			}
		});

		it('points the gun on its left arm along the look, the blade left hanging', () => {
			for (const pitch of [-0.5, 0, 0.5]) {
				model.stand({ ...STANDING, aim: 1, pitch });
				const [tip, elbow, hand] = [model.muzzle()!, at(suit('lower_arm_L')), at(suit('hand_R'))];
				// The player's left is -x.
				expect(tip.x).toBeLessThan(-0.1);
				const way = new Vector3(tip.x - elbow.x, tip.y - elbow.y, tip.z - elbow.z).normalize();
				expect(way.z, `at ${pitch}`).toBeGreaterThan(0.7);
				expect(Math.asin(way.y)).toBeCloseTo(pitch, 0);
				expect(hand.y).toBeLessThan(1.2);
			}
			model.change(0.5);
			expect(model.muzzle()).toBeNull();
		});

		it('keeps its free arm as clear firing in a skid as in one without (#3695)', () => {
			const hand = (more: Partial<StancePose>) => {
				model.stand({ ...STANDING, skid: 1, ...more });
				return at(suit('hand_R'));
			};
			expect(Vector3.Distance(hand({ aim: 1, brace: 1 }), hand({}))).toBeLessThan(0.02);
		});

		it('lifts off in a jump, sits in a skid and glides with its legs still', () => {
			model.stand(STANDING);
			const [foot, footR, head] = [at(suit('foot_L')), at(suit('foot_R')), at(suit('head'))];
			goes(4, 0, { air: 1, rise: 1 });
			expect(at(suit('foot_R')).y).toBeGreaterThan(footR.y + 0.3);
			expect(at(suit('foot_L')).y).toBeLessThan(at(suit('foot_R')).y - 0.25);
			expect(at(suit('foot_L')).y).toBeGreaterThan(foot.y);
			goes(18, 0, { skid: 1 });
			expect(at(suit('head')).y).toBeLessThan(head.y - 0.1);
			goes(sprint, 0, { hover: 1, steps: 0, stride: 0.2 });
			const gliding = at(suit('foot_L'));
			expect(gliding.y).toBeGreaterThan(foot.y + 0.05);
			goes(sprint, 0, { hover: 1, steps: 0, stride: 0.9 });
			expect(Vector3.Distance(at(suit('foot_L')), gliding)).toBeLessThan(1e-3);
		});
	});
});
