// The Cyclone and its rider as the game loads them (#3068): the baked files in
// public/, through Babylon's own loader, skinned and measured in every pose.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { isCraftCel } from '../craftCel';
import { auditShadows } from '../shadowPolicy';
import {
	CHANGE_CLIP,
	CHANGE_SECONDS,
	createCycloneModel,
	createRiderAlone,
	CYCLONE_URLS,
	loadCyclone,
	LOCK,
	WHEEL_RADIUS,
	type CycloneModel,
	type CycloneModels
} from './cycloneModel';
import { ARMOUR } from '../../core/drive/armour';
import { leanOf, STANDING, type StancePose } from './cycloneStance';
import { pickCycloneShow, pickShowPose, SHOW, showAt } from './cycloneShow';

const file = (url: string) => `public${url}`;
const data = (url: string) => `data:;base64,${readFileSync(file(url)).toString('base64')}`;

/** The skinned corners' box in the scene (m). */
function box(meshes: readonly AbstractMesh[]) {
	const lo = new Vector3(Infinity, Infinity, Infinity);
	const hi = new Vector3(-Infinity, -Infinity, -Infinity);
	for (const mesh of meshes) {
		mesh.computeWorldMatrix(true);
		mesh.skeleton?.prepare(true);
		const at = mesh.getPositionData(true)!;
		for (let i = 0; i < at.length; i += 3) {
			const p = Vector3.TransformCoordinates(Vector3.FromArray(at, i), mesh.getWorldMatrix());
			lo.minimizeInPlace(p);
			hi.maximizeInPlace(p);
		}
	}
	return { lo, hi };
}

describe('the Cyclone, drawn (#3068)', () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	let files: CycloneModels;
	let model: CycloneModel;
	const node = (name: string): TransformNode => {
		const found = model.root.getChildTransformNodes(false, (n) => n.name === name)[0] as
			TransformNode | undefined;
		expect(found, name).toBeDefined();
		for (const n of model.root.getChildTransformNodes(false)) n.computeWorldMatrix(true);
		return found!;
	};
	/** Which way `axis` of a joint points in the scene. */
	const way = (name: string, axis: Vector3) =>
		Vector3.TransformNormal(axis, node(name).computeWorldMatrix(true)).normalize();
	const parts = () => ({
		bike: model.meshes.filter((m) => m.name.startsWith('Cyclone')),
		rider: model.meshes.filter((m) => m.name.startsWith('Rider'))
	});

	beforeAll(async () => {
		// The pipeline's loader sets the decoders to the local ones: no network.
		await loadInBabylon(file(CYCLONE_URLS.rider));
		files = await loadCyclone(scene, {
			cyclone: data(CYCLONE_URLS.cyclone),
			rider: data(CYCLONE_URLS.rider)
		});
		model = createCycloneModel(scene, files);
	});
	afterAll(() => engine.dispose());

	it('is two draws, a mesh, a paint and a skeleton each, in cel bands, and casts', () => {
		expect(parts().bike).toHaveLength(1);
		expect(parts().rider).toHaveLength(1);
		for (const mesh of model.meshes) {
			expect(mesh.subMeshes).toHaveLength(1);
			expect(mesh.skeleton).not.toBeNull();
			expect(mesh.morphTargetManager).toBeNull();
			expect(isCraftCel(mesh.material)).toBe(true);
		}
		expect(auditShadows(scene)).toEqual([]);
	});

	it('carries the change, as long as the game thinks it is', () => {
		for (const container of [files.cyclone, files.rider]) {
			const clip = container.animationGroups.find((g) => g.name === CHANGE_CLIP)!;
			const rate = clip.targetedAnimations[0]!.animation.framePerSecond;
			expect((clip.to - clip.from) / rate).toBeCloseTo(CHANGE_SECONDS, 2);
		}
	});

	it('is a 2.4 m motorcycle, then a machine on its feet, on the road all the way', () => {
		for (const k of [0, 0.15, 0.3, 0.45, 0.6, 0.8, 1]) {
			model.change(k);
			const { lo, hi } = box(model.meshes);
			// The feet and tyres stay on the road; within a few centimetres mid-change.
			expect(lo.y, `at ${k}`).toBeGreaterThan(-0.04);
			expect(lo.y, `at ${k}`).toBeLessThan(0.04);
			// Nothing torn loose: every corner stays in the box it is culled by.
			const size = model.meshes[0]!.getBoundingInfo().boundingBox;
			expect(lo.x, `at ${k}`).toBeGreaterThan(size.minimumWorld.x);
			expect(hi.x, `at ${k}`).toBeLessThan(size.maximumWorld.x);
			expect(lo.z, `at ${k}`).toBeGreaterThan(size.minimumWorld.z);
			expect(hi.z, `at ${k}`).toBeLessThan(size.maximumWorld.z);
			expect(hi.y, `at ${k}`).toBeLessThan(size.maximumWorld.y);
		}
		model.change(0);
		const bike = box(parts().bike);
		expect(bike.hi.z - bike.lo.z).toBeCloseTo(2.4, 1);
		model.change(1);
		const stood = box(parts().bike);
		expect(stood.hi.y).toBeGreaterThan(1.8);
		expect(stood.hi.z - stood.lo.z).toBeLessThan(2);
	});

	it('changes back to the very same motorcycle', () => {
		model.change(0);
		const before = box(model.meshes);
		model.change(1);
		model.change(0.4);
		model.change(0);
		const after = box(model.meshes);
		expect(Vector3.Distance(before.lo, after.lo)).toBeLessThan(1e-4);
		expect(Vector3.Distance(before.hi, after.hi)).toBeLessThan(1e-4);
	});

	it('steers the front alone, right to the right', () => {
		model.change(0);
		model.steer(0);
		const wheel = node('Wheel.Rear').getAbsolutePosition().clone();
		expect(way('Wheel.Front', Vector3.Right()).z).toBeCloseTo(0, 2);
		// Facing +z, the player's right is +x: the front of the wheel goes there.
		const ahead = () => {
			const x = way('Wheel.Front', Vector3.Right());
			const side = Vector3.Cross(x, Vector3.Up());
			return side.z > 0 ? side : side.scale(-1);
		};
		model.steer(1);
		expect(ahead().x).toBeGreaterThan(Math.sin(LOCK) * 0.8);
		model.steer(-1);
		expect(ahead().x).toBeLessThan(-Math.sin(LOCK) * 0.8);
		expect(Vector3.Distance(node('Wheel.Rear').getAbsolutePosition(), wheel)).toBeLessThan(1e-6);
		model.steer(0);
	});

	it('rolls both wheels ahead on their axles', () => {
		for (const name of ['Wheel.Front', 'Wheel.Rear']) {
			model.roll(0);
			const at = node(name).getAbsolutePosition().clone();
			expect(at.y).toBeCloseTo(WHEEL_RADIUS, 1);
			const up = way(name, Vector3.Up());
			// A quarter turn ahead: what was the top of the wheel is at its front.
			model.roll((Math.PI / 2) * WHEEL_RADIUS);
			const turned = way(name, Vector3.Up());
			expect(Vector3.Dot(up, turned), name).toBeCloseTo(0, 2);
			expect(Vector3.Cross(up, turned).x, name).toBeGreaterThan(0.95);
			expect(Vector3.Distance(node(name).getAbsolutePosition(), at)).toBeLessThan(1e-6);
		}
		model.roll(0);
	});

	describe('in armour, on its feet (#2915)', () => {
		const at = (name: string) => node(name).getAbsolutePosition().clone();
		const bones = () => [
			Vector3.Distance(at('upper_leg_L'), at('lower_leg_L')),
			Vector3.Distance(at('lower_leg_R'), at('foot_R')),
			Vector3.Distance(at('upper_arm_R'), at('lower_arm_R')),
			Vector3.Distance(at('hand_R'), at('Part.Arma002'))
		];
		const walk = (stride: number, more: Partial<StancePose> = {}) =>
			model.stand({ ...STANDING, stride, pace: 1.9, ahead: 7, ...more });

		it('goes from the change into its stance without a jump', () => {
			model.change(1);
			const names = ['head', 'foot_L', 'hand_R', 'Part.Arma002', 'Wheel.Front', 'Part.COSTIZ004'];
			const before = names.map(at);
			model.stand({ ...STANDING, settle: 0 });
			names.forEach((n, i) => expect(Vector3.Distance(at(n), before[i]!), n).toBeLessThan(0.03));
		});

		it('keeps every limb its length and the gun in its hand, whatever it does', () => {
			model.stand(STANDING);
			const whole = bones();
			for (let i = 0; i < 16; i++) {
				walk(i / 8, { aim: (i % 4) / 3, pitch: (i - 8) / 10, hurt: (i % 3) / 2 });
				bones().forEach((b, k) => expect(b).toBeCloseTo(whole[k]!, 3));
			}
		});

		it('hangs its feet in a jump and bends its knees as it lands, every limb its length (#3299)', () => {
			model.stand(STANDING);
			const whole = bones();
			const [left, right, head] = ['foot_L', 'foot_R', 'head'].map((n) => at(n).y) as number[];
			for (const rise of [1, 0.5, 0]) {
				walk(0.3, { air: 1, rise });
				expect(at('foot_L').y).toBeGreaterThan(left! + 0.08);
				expect(at('foot_R').y).toBeGreaterThan(right! + 0.03);
				bones().forEach((b, k) => expect(b).toBeCloseTo(whole[k]!, 3));
			}
			model.stand({ ...STANDING, squat: 1 });
			expect(at('head').y).toBeLessThan(head! - 0.2);
			expect(at('foot_L').y).toBeCloseTo(left!, 2);
			bones().forEach((b, k) => expect(b).toBeCloseTo(whole[k]!, 3));
		});

		it('skids leaning back on its heels, against the way it goes, both feet still (#3372)', () => {
			model.stand(STANDING);
			const whole = bones();
			const [left, head] = [at('foot_L'), at('head')];
			for (const way of [1, -1]) {
				const more = { ahead: 20 * way, skid: 1, lean: leanOf(20 * way, 0, 10, 16) };
				walk(0.3, more);
				const [foot, up] = [at('foot_L'), at('head')];
				expect((foot.z - left.z) * way).toBeGreaterThan(0.2);
				expect((foot.z - up.z) * way).toBeGreaterThan((left.z - head.z) * way + 0.4);
				expect(up.y).toBeLessThan(head.y - 0.1);
				expect(foot.y).toBeLessThan(left.y + 0.2);
				bones().forEach((b, k) => expect(b).toBeCloseTo(whole[k]!, 3));
				walk(0.8, more);
				expect(Vector3.Distance(at('foot_L'), foot)).toBeLessThan(0.01);
			}
		});

		it('glides with its soles just off the road, legs still, never stepping (#3393)', () => {
			model.stand(STANDING);
			const whole = bones();
			const head = at('head').y;
			for (const [ahead, right] of [
				[16, 0],
				[-16, 0],
				[0, 16]
			] as const) {
				const more = { ahead, right, hover: 1, pace: 3.3, sprint: 16 };
				const lean = leanOf(ahead, right, 10, 16);
				walk(0, { ...more, lean });
				const { lo } = box(model.meshes);
				expect(lo.y).toBeGreaterThan(0.05);
				expect(lo.y).toBeLessThan(0.2);
				const were = ['foot_L', 'foot_R', 'head', 'hand_L'].map(at);
				expect(were[2]!.y).toBeLessThan(head + 0.13);
				for (let i = 1; i < 16; i++) {
					walk(i / 8, { ...more, lean });
					['foot_L', 'foot_R', 'head', 'hand_L'].forEach((n, k) =>
						expect(Vector3.Distance(at(n), were[k]!), n).toBeLessThan(1e-3)
					);
				}
				bones().forEach((b, k) => expect(b).toBeCloseTo(whole[k]!, 3));
			}
		});

		it('leaves a planted foot where it is as the ground goes by', () => {
			const [pace, steps] = [1.9, 200];
			for (const side of ['L', 'R']) {
				let still = 0;
				let last: Vector3 | null = null;
				for (let i = 0; i <= steps; i++) {
					const stride = (2 * i) / steps;
					walk(stride, { pace });
					const foot = at(`foot_${side}`);
					foot.z += stride * pace;
					if (last && Vector3.Distance(foot, last) < 1e-3) still++;
					last = foot;
					expect(foot.y).toBeGreaterThan(0.1);
				}
				// Two strides are one turn of a leg: down for as far as it reaches.
				expect(still / steps, side).toBeGreaterThan(0.15);
			}
		});

		describe('running (#3303)', () => {
			const { jog, sprint, strideLength, sprintStrideLength } = ARMOUR.legs;
			const DEG = Math.PI / 180;
			/** It at `ahead` and `right` m/s, its step as long as that speed's. */
			const goes = (ahead: number, right: number, more: Partial<StancePose> = {}) => {
				const pace = Math.hypot(ahead, right) > jog ? sprintStrideLength! : strideLength;
				const lean = leanOf(ahead, right, jog, sprint);
				model.stand({ ...STANDING, ...{ pace, ahead, right, jog, sprint, lean }, ...more });
			};
			/** How far the hips and the back are turned from how they stand, forward (radians), over a stride. */
			const leant = (name: string, ahead: number, right = 0) => {
				model.stand(STANDING);
				const inv = node(name).computeWorldMatrix(true).clone().invert();
				const up = Vector3.TransformNormal(Vector3.Up(), inv);
				let sum = 0;
				for (let i = 0; i < 16; i++) {
					goes(ahead, right, { stride: i / 8 });
					const now = way(name, up);
					sum += Math.atan2(now.z, now.y) / 16;
				}
				return sum;
			};

			it('leans into it from the hips and the back, more the faster it goes, upright stood still', () => {
				expect(leanOf(0, 0, jog, sprint)).toEqual({ ahead: 0, right: 0 });
				expect(leant('chest', 0)).toBeCloseTo(0, 3);
				expect(leant('chest', jog) / DEG).toBeCloseTo(12, 0);
				expect(leant('chest', sprint) / DEG).toBeCloseTo(22, 0);
				expect(leant('hips', sprint) / DEG).toBeGreaterThan(6);
				let last = 0;
				for (let v = 1; v <= sprint; v++) {
					const { ahead } = leanOf(v, 0, jog, sprint);
					expect(ahead).toBeGreaterThan(last);
					last = ahead;
				}
			});

			it('backing off or going sideways it stays near upright, as fast as it goes', () => {
				expect(Math.abs(leant('chest', -sprint)) / DEG).toBeLessThan(9);
				expect(Math.abs(leant('chest', 0, sprint)) / DEG).toBeLessThan(2);
				expect(leanOf(0, sprint, jog, sprint).right / DEG).toBeCloseTo(8, 0);
			});

			it('keeps its head level and its gun and launchers on the look, flat out', () => {
				model.change(1);
				const barrel = (name: string, x: number) =>
					Vector3.TransformNormal(
						new Vector3(x, -0.73, 0.54),
						node(name).computeWorldMatrix(true).clone().invert()
					);
				const right = barrel('lower_arm_R', 0.41);
				const left = barrel('lower_arm_L', -0.41);
				model.stand(STANDING);
				const inv = node('head').computeWorldMatrix(true).clone().invert();
				const nose = Vector3.TransformNormal(Vector3.Forward(), inv);
				for (const pitch of [-0.5, 0, 0.5])
					for (const stride of [0, 0.3, 0.7, 1.2]) {
						goes(sprint, 0, { stride, pitch, aim: 1, launch: 1 });
						for (const points of [way('lower_arm_R', right), way('lower_arm_L', left)]) {
							expect(points.x).toBeCloseTo(0, 1);
							expect(Math.asin(points.y)).toBeCloseTo(pitch, 1);
							expect(points.z).toBeGreaterThan(0.8);
						}
						expect(Math.asin(way('head', nose).y)).toBeCloseTo(pitch, 1);
					}
			});

			it.each([
				['a jog', jog, 0],
				['a sprint', sprint, 0],
				['a sprint sideways', 0, sprint],
				['a jog backwards', -jog, 0]
			])('at %s no foot slides, nor goes through the ground', (_, ahead, right) => {
				const speed = Math.hypot(ahead, right);
				const pace = speed > jog ? sprintStrideLength! : strideLength;
				const steps = 400;
				model.stand(STANDING);
				const flat = Math.min(at('foot_L').y, at('foot_R').y);
				const legs = () => Vector3.Distance(at('lower_leg_L'), at('foot_L'));
				const shin = legs();
				for (const side of ['L', 'R']) {
					let still = 0;
					let slid = 0;
					let last: Vector3 | null = null;
					for (let i = 0; i <= steps; i++) {
						const stride = (2 * i) / steps;
						goes(ahead, right, { stride });
						const foot = at(`foot_${side}`);
						expect(foot.y).toBeGreaterThan(flat - 0.01);
						expect(box(model.meshes.slice(0, i % 40 ? 0 : 2)).lo.y).toBeGreaterThan(-0.02);
						expect(legs()).toBeCloseTo(shin, 3);
						const down = foot.y < flat + 2e-3;
						// The ground goes by under it.
						foot.x += ((stride * pace) / speed) * right;
						foot.z += ((stride * pace) / speed) * ahead;
						if (last && down) {
							const by = Vector3.Distance(foot, last);
							if (by < 2e-3) still++;
							else slid++;
						}
						last = foot;
					}
					expect(still / steps, side).toBeGreaterThan(0.12);
					// The one step as it lands or lifts, no more.
					expect(slid, side).toBeLessThan(steps * 0.02);
				}
			});
		});

		it('points its gun along the look, up and down', () => {
			// Its barrel as the change leaves it (measured: down the forearm, the player's right +x).
			model.change(1);
			const barrel = Vector3.TransformNormal(
				new Vector3(0.41, -0.73, 0.54),
				node('Part.Arma002').computeWorldMatrix(true).clone().invert()
			);
			for (const pitch of [-0.5, 0, 0.5]) {
				model.stand({ ...STANDING, aim: 1, pitch });
				const points = way('Part.Arma002', barrel);
				expect(points.x).toBeCloseTo(0, 1);
				expect(Math.asin(points.y)).toBeCloseTo(pitch, 1);
				expect(points.z).toBeGreaterThan(0.8);
				expect(at('lower_arm_R').x).toBeGreaterThan(0.1);
			}
		});

		it('has its muzzle at the tip of the gun, out ahead of the hand along the look', () => {
			model.stand({ ...STANDING, aim: 1 });
			const tip = model.muzzle()!;
			const hand = at('hand_R');
			expect(tip.z - hand.z).toBeGreaterThan(0.3);
			expect(Math.abs(tip.y - hand.y)).toBeLessThan(0.35);
			expect(tip.x).toBeGreaterThan(0);
			model.change(0.5);
			expect(model.muzzle()).toBeNull();
		});

		it('folds back into the very same motorcycle', () => {
			model.change(0);
			const names = files.cyclone.transformNodes
				.map((n) => n.name)
				.filter((n) => /^(Part|Steer|Hub)/.test(n));
			expect(names.length).toBeGreaterThan(40);
			const before = names.map(at);
			model.change(1);
			walk(0.4, { aim: 1, launch: 1, hurt: 1 });
			model.change(0);
			names.forEach((n, i) => expect(Vector3.Distance(at(n), before[i]!), n).toBeLessThan(1e-3));
		});
	});

	it('stands the rider alone on their soles, untouched by the clip', () => {
		model.change(1);
		const alone = createRiderAlone(scene, files);
		const { lo, hi } = box(alone.meshes);
		expect(lo.y).toBeCloseTo(0, 2);
		expect(hi.y).toBeCloseTo(1.95, 1);
		// Square on both feet, arms out alike: Blender's importer once left one leg in the saddle.
		expect(lo.x - alone.root.position.x).toBeCloseTo(-(hi.x - alone.root.position.x), 1);
		expect(hi.z - lo.z).toBeLessThan(0.65);
		alone.dispose();
	});

	it('has no face in it: nothing by a head’s name, and one painted sheet each', () => {
		for (const url of Object.values(CYCLONE_URLS)) {
			const glb = readFileSync(file(url));
			const json = glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8');
			expect(json).not.toMatch(/eye|teeth|tongue|brow|lash|hair|skin_head|CC_Base/i);
			const { materials, images } = JSON.parse(json) as { materials: []; images: [] };
			expect(materials).toHaveLength(1);
			expect(images).toHaveLength(1);
		}
	});
});

describe('the show (#3068)', () => {
	it('is off unless asked for', () => {
		expect(pickCycloneShow('')).toBe(false);
		expect(pickCycloneShow('?cycloneshow=on')).toBe(true);
	});

	it('goes there and back without a jump, wheels still through the change', () => {
		const round = SHOW.ride + SHOW.stand + 2 * CHANGE_SECONDS;
		let last = showAt(0);
		let most = 0;
		for (let t = 0; t <= round * 2; t += 1 / 60) {
			const now = showAt(t);
			expect(Math.abs(now.change - last.change)).toBeLessThan(0.02);
			expect(Math.abs(now.steer - last.steer)).toBeLessThan(0.05);
			if (now.change > 0) expect(now.steer).toBe(0);
			most = Math.max(most, now.change);
			last = now;
		}
		expect(most).toBe(1);
	});

	it('holds one moment for a capture', () => {
		expect(pickShowPose('')).toBeNull();
		expect(pickShowPose('?cycloneat=0.5')).toEqual({ change: 0.5, steer: 0, rolled: 0 });
		expect(pickShowPose('?cycloneat=0,1,2')).toEqual({ change: 0, steer: 1, rolled: 2 });
		expect(pickShowPose('?cycloneat=x')).toBeNull();
	});
});
