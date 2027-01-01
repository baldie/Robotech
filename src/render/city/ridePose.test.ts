// The rider works the Cyclone (#4085), on the baked rider: hands on the grips and
// limbs their length whatever they do, the knee on the road and never in it.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { createCycloneModel, CYCLONE_URLS, loadCyclone, type CycloneModel } from './cycloneModel';
import { leantBy, RIDE_LOOK, roadUnder, TYRE } from './rideLook';
import { LEVEL_ROAD, RIDE, SEATED, type RidePose } from './ridePose';
import { CYCLONE_HANDLING } from '../../core/drive';

const file = (url: string) => `public${url}`;
const data = (url: string) => `data:;base64,${readFileSync(file(url)).toString('base64')}`;
const FLAT = { pitch: 0, roll: 0, lift: 0 };
const LIMBS = ['upper_leg', 'lower_leg', 'foot', 'upper_arm', 'lower_arm', 'hand'];
/** Core's most lean. */
const MOST = Math.abs(CYCLONE_HANDLING.lean.roll);

describe('the rider, posed on the bike (#4085)', () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	const root = new TransformNode('root', scene);
	let model: CycloneModel;
	beforeAll(async () => {
		await loadInBabylon(file(CYCLONE_URLS.rider));
		model = createCycloneModel(
			scene,
			await loadCyclone(scene, {
				cyclone: data(CYCLONE_URLS.cyclone),
				rider: data(CYCLONE_URLS.rider)
			})
		);
		model.root.parent = root;
	});
	afterAll(() => engine.dispose());
	const at = (name: string) => {
		for (const n of root.getChildTransformNodes(false)) n.computeWorldMatrix(true);
		return (model.nodes.rider.get(name) ?? model.nodes.bike.get(name))!.absolutePosition.clone();
	};
	/** Poses it leant `roll` (+ its right side up) over a road that climbs and lies across as `road`, at y = 0 under it. */
	const ride = (
		more: Partial<RidePose>,
		roll = 0,
		road = { pitch: 0, roll: 0, lift: 0 },
		steer = 0
	) => {
		const pose = { ...SEATED, ...more };
		const turn = leantBy({ pitch: road.pitch, roll });
		const lift = TYRE * Math.abs(roll);
		root.position.y = lift;
		root.rotationQuaternion = new Quaternion(turn.x, turn.y, turn.z, turn.w);
		const { up, over } = roadUnder(road, turn, lift);
		model.steer(steer);
		model.ride(pose, { up, over: over - pose.squash * up.y });
		const off = new Vector3(-Math.tan(road.roll), 1, Math.tan(road.pitch)).normalize();
		return (p: Vector3) => Vector3.Dot(p, off);
	};
	/** The least height of any of the rider's skin over the road. */
	const lowest = (over: (p: Vector3) => number) => {
		at('hips');
		let low = Infinity;
		for (const mesh of model.rider) {
			mesh.computeWorldMatrix(true);
			mesh.skeleton!.prepare(true);
			const skin = mesh.getPositionData(true)!;
			const p = new Vector3();
			for (let i = 0; i < skin.length; i += 3) {
				p.set(skin[i]!, skin[i + 1]!, skin[i + 2]!);
				low = Math.min(low, over(Vector3.TransformCoordinates(p, mesh.getWorldMatrix())));
			}
		}
		return low;
	};
	const JOINTS = ['hips', 'head', ...['L', 'R'].flatMap((s) => LIMBS.map((j) => `${j}_${s}`))];
	const all = () => JOINTS.map((j) => at(j));
	/** Where a hand is in the steering: it never leaves the grip. */
	const grip = (side: 'L' | 'R') => {
		const hand = at(`hand_${side}`);
		const steer = model.nodes.bike.get('Steer')!.getWorldMatrix().clone().invert();
		return Vector3.TransformCoordinates(hand, steer);
	};
	const over = (hang: number) => hang * -(MOST + RIDE_LOOK.over);

	const ROADS = [
		['flat', FLAT],
		['downhill, falling away', { pitch: 0.2, roll: 0.15, lift: 0 }],
		['uphill, rising to it', { pitch: -0.2, roll: -0.15, lift: 0 }]
	] as const;
	describe.each(ROADS)('%s', (_, road) => {
		it.each([
			['right', 1, 'R'],
			['left', -1, 'L']
		] as const)('puts the %s knee on the road, not in it', (_side, hang, side) => {
			const high = ride({ hang }, over(hang), road);
			expect(high(at(`lower_leg_${side}`))).toBeCloseTo(RIDE.puck, 2);
			const low = lowest(high);
			expect(low).toBeGreaterThan(-0.015);
			expect(low).toBeLessThan(0.03);
			// The other leg stays up, hooked over the bike.
			expect(high(at(`lower_leg_${side === 'R' ? 'L' : 'R'}`))).toBeGreaterThan(0.35);
		});
	});

	it('keeps its hips and legs moving smoothly through the change to the old armour, whatever it was doing (#4158)', () => {
		const SEAT = [
			'hips',
			...['L', 'R'].flatMap((s) => ['upper_leg', 'lower_leg', 'foot'].map((j) => `${j}_${s}`))
		];
		const worst = (more: Partial<RidePose>) => {
			ride(more, 0);
			let was: Vector3[] | null = null;
			let most = 0;
			for (let i = 0; i <= 60; i++) {
				model.change(i / 120);
				const now = SEAT.map((j) => at(j));
				if (was) now.forEach((p, n) => (most = Math.max(most, Vector3.Distance(p, was![n]!))));
				was = now;
			}
			return most;
		};
		try {
			const plain = worst({});
			const posed = worst({ foot: -1, hang: 1 });
			expect(posed).toBeLessThan(plain + 0.03);
		} finally {
			model.change(0);
		}
	});

	it('goes from one knee to the other with no pop, and nothing in the road on the way', () => {
		ride({ hang: -1 }, over(-1));
		let last = all();
		for (let i = 1; i <= 100; i++) {
			const hang = i / 50 - 1;
			const high = ride({ hang }, over(hang));
			const now = all();
			now.forEach((p, k) => expect(Vector3.Distance(p, last[k]!), JOINTS[k]).toBeLessThan(0.09));
			if (i % 10 === 0) expect(lowest(high), `at ${hang}`).toBeGreaterThan(-0.02);
			last = now;
		}
	});

	const MOVES: readonly (readonly [string, Partial<RidePose>, number])[] = [
		['tucked', { tuck: 1 }, 0],
		['braking', { sit: 1 }, 0],
		['knee down', { hang: 1 }, over(1)],
		['knee down the other way', { hang: -1 }, over(-1)],
		['knee down flat out', { hang: 1, tuck: 1 }, over(1)],
		['sliding', { foot: 1, slide: 1 }, -MOST],
		['stopped', { foot: -1 }, RIDE_LOOK.tilt],
		['in the air', { rise: 1 }, 0],
		['landing', { fold: 1, squash: 0.13 }, 0],
		['pushing off', { push: 1, stroke: 0.3 }, 0]
	];
	it.each(MOVES)('%s, keeps both hands on the grips and every limb its length', (_, more, roll) => {
		const bones = () =>
			['L', 'R'].flatMap((s) =>
				[
					['upper_leg', 'lower_leg'],
					['lower_leg', 'foot'],
					['upper_arm', 'lower_arm'],
					['lower_arm', 'hand']
				].map(([a, b]) => Vector3.Distance(at(`${a}_${s}`), at(`${b}_${s}`)))
			);
		ride({});
		const [long, left, right] = [bones(), grip('L'), grip('R')];
		for (const steer of [-1, 0, 1]) {
			ride(more, roll, FLAT, steer);
			bones().forEach((b, i) => expect(b).toBeCloseTo(long[i]!, 3));
			// Within a finger's width at full lock.
			expect(Vector3.Distance(grip('L'), left)).toBeLessThan(0.03);
			expect(Vector3.Distance(grip('R'), right)).toBeLessThan(0.03);
		}
	});

	it('sets a boot flat on the road, sliding and stopped', () => {
		for (const [foot, slide, roll] of [
			[1, 1, -MOST],
			[-1, 1, MOST],
			[-1, 0, RIDE_LOOK.tilt],
			[1, 0, -RIDE_LOOK.tilt]
		] as const)
			expect(Math.abs(lowest(ride({ foot, slide }, roll)))).toBeLessThan(0.02);
	});

	it('tucks low, sits up to brake and rises in the air', () => {
		const head = (more: Partial<RidePose>) => {
			ride(more);
			return at('head').y;
		};
		const sat = head({});
		expect(head({ tuck: 1 })).toBeLessThan(sat - 0.2);
		expect(head({ sit: 1 })).toBeGreaterThan(sat + 0.05);
		ride({});
		const hips = at('hips').y;
		ride({ rise: 1 });
		expect(at('hips').y).toBeGreaterThan(hips + 0.1);
	});

	it('squashes the bike down and leaves its wheels where they were', () => {
		ride({});
		const [wheel, hips] = [at('Wheel.Front'), at('hips').y];
		const rear = at('Wheel.Rear');
		ride({ squash: 0.1 });
		expect(Vector3.Distance(at('Wheel.Front'), wheel)).toBeLessThan(2e-3);
		expect(Vector3.Distance(at('Wheel.Rear'), rear)).toBeLessThan(2e-3);
		expect(at('hips').y).toBeCloseTo(hips - 0.1, 3);
	});

	describe.each([
		['left', -1, 'R', 'L'],
		['right', 1, 'L', 'R']
	] as const)('swings a leg over from the %s (#4086)', (_, side, swung, planted) => {
		/** + out to the side they get on from. */
		const outward = (p: Vector3) => p.x * side;
		const stand = (beside: number) =>
			ride({ beside, side, foot: side * (1 - beside) }, 0.14 * beside);

		it('from both boots on the road to the seat, with no pop and nothing in the road', () => {
			const high = stand(1);
			expect(Math.abs(lowest(high))).toBeLessThan(0.02);
			expect(outward(at('hips'))).toBeGreaterThan(0.4);
			expect(at('head').y).toBeGreaterThan(1.45);
			let last = all();
			for (let i = 1; i <= 100; i++) {
				const over = stand(1 - i / 100);
				const now = all();
				now.forEach((p, k) =>
					expect(Vector3.Distance(p, last[k]!), `${JOINTS[k]} at ${i}`).toBeLessThan(0.09)
				);
				if (i % 10 === 0) expect(lowest(over), `at ${i}`).toBeGreaterThan(-0.03);
				last = now;
			}
			ride({ foot: side });
			all().forEach((p, i) => expect(Vector3.Distance(p, last[i]!)).toBeLessThan(0.01));
		});

		it('over the seat, not through it, off the boot that stays down', () => {
			let across = 0;
			for (let i = 5; i <= 95; i++) {
				stand(i / 100);
				const foot = at(`foot_${swung}`);
				if (Math.abs(foot.x) < 0.15) {
					across++;
					expect(foot.y, `at ${i}`).toBeGreaterThan(1.2);
				}
				if (i >= 30) expect(at(`foot_${planted}`).y, `at ${i}`).toBeLessThan(0.25);
			}
			expect(across).toBeGreaterThan(0);
		});

		it('no wider than a rider sat on it at the far side, nor than one stood by it at the near', () => {
			const reach = () => {
				at('hips');
				let [far, near] = [0, 0];
				for (const mesh of model.rider) {
					mesh.computeWorldMatrix(true);
					mesh.skeleton!.prepare(true);
					const skin = mesh.getPositionData(true)!;
					for (let i = 0; i < skin.length; i += 3) {
						const x = outward(
							Vector3.TransformCoordinates(
								new Vector3(skin[i]!, skin[i + 1]!, skin[i + 2]!),
								mesh.getWorldMatrix()
							)
						);
						far = Math.max(far, -x);
						near = Math.max(near, x);
					}
				}
				return { far, near };
			};
			ride({});
			const sat = reach().far;
			for (let i = 0; i <= 10; i++) {
				stand(i / 10);
				const { far, near } = reach();
				expect(far, `at ${i}`).toBeLessThan(sat + 0.12);
				// Core's own room for getting off: 0.75 m out, and a pilot's half width.
				expect(near, `at ${i}`).toBeLessThan(1.05);
			}
		});
	});

	it('pushes off with both boots left where they were put, as the bike goes on (#4086)', () => {
		const feet = (stroke: number) => {
			const high = ride({ push: 1, stroke });
			expect(Math.abs(lowest(high)), `${stroke} m on`).toBeLessThan(0.035);
			return [at('foot_L').z + stroke, at('foot_R').z + stroke];
		};
		const put = feet(0);
		for (const stroke of [0.2, 0.4, 0.6])
			feet(stroke).forEach((z, i) => expect(z).toBeCloseTo(put[i]!, 1));
	});

	it('is sat as made with nothing asked of it, and again after', () => {
		model.ride(null, LEVEL_ROAD);
		const made = all();
		ride({ hang: 1, squash: 0.1 }, 0);
		ride({}, 0);
		all().forEach((p, i) => expect(Vector3.Distance(p, made[i]!)).toBeLessThan(1e-3));
		ride({ hang: 1 }, 0);
		model.ride(null, LEVEL_ROAD);
		all().forEach((p, i) => expect(Vector3.Distance(p, made[i]!)).toBeLessThan(1e-3));
		// The change starts from there too.
		model.change(0.5);
		const half = all();
		model.change(0);
		ride({ hang: 1 }, 0);
		model.ride(null, LEVEL_ROAD);
		model.change(0.5);
		all().forEach((p, i) => expect(Vector3.Distance(p, half[i]!)).toBeLessThan(1e-3));
		model.change(0);
	});
});
