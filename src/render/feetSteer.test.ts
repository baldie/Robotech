/**
 * The Fighter's feet steer (#2979): the rule, the ease, and the turn on the rigs
 * the game loads (public/assets/vermillion, not LFS), the desktop's and the
 * phone's. The space model has no pivots: its one nozzle mesh is cut in four.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import { CRAFTS, PLAYER_CRAFT } from '../core/craft';
import type { Nozzle } from '../core/exhaust/nozzles';
import type { Gait } from '../core/guardian/guardian';
import { isKeptLive, keepNozzlesLive, NOZZLE_PART } from './craftPose';
import {
	createFeetView,
	FEET_LEVEL,
	FEET_PIVOTS,
	FEET_STEER,
	feetWant,
	FLAME_PIVOT,
	footTilt,
	FUSED_NOZZLES,
	leanFlames,
	partNozzles,
	pickFeetSteer,
	stepFeet,
	type FeetSteer
} from './feetSteer';
import { createTransformView, type TransformView } from './transform';

const AT_REST: Gait = { left: 0, right: 0, bob: 0 };
const NOZZLES = CRAFTS[PLAYER_CRAFT].nozzles;
/** The whole stick as the input record has it, the turn included. */
const stick = (pitch: number, yaw: number, roll: number) => ({ pitch, yaw, roll });
const pull = (s: Partial<FeetSteer>): FeetSteer => ({ ...FEET_LEVEL, ...s });

describe('the feet steer (#2979)', () => {
	it('ships standard, with ?feetsteer=off the kill switch', () => {
		expect(pickFeetSteer('')).toBe(true);
		expect(pickFeetSteer('?feetsteer=on')).toBe(true);
		expect(pickFeetSteer('?feetsteer=off')).toBe(false);
	});

	it('follows the stick only while the player flies the Fighter', () => {
		const intent = { pitch: 0.5, yaw: -3, roll: 1 };
		expect(feetWant(true, intent)).toEqual({ pitch: 0.5, roll: 1 });
		expect(feetWant(true, stick(-3, 0, 0))).toEqual({ pitch: -1, roll: 0 });
		expect(feetWant(false, intent)).toBe(FEET_LEVEL);
		expect(feetWant(true, null)).toBe(FEET_LEVEL);
	});

	it('gets there within a tenth of a second and lands exactly, and holds while paused', () => {
		const want = pull({ pitch: 1, roll: -1 });
		let at: FeetSteer = FEET_LEVEL;
		for (let ms = 0; ms < 100; ms += 16) at = stepFeet(at, want, 16);
		expect(at).toEqual(want);
		expect(stepFeet(at, want, 16)).toBe(at);
		expect(stepFeet(pull({ roll: 0.4 }), want, 0)).toEqual(pull({ roll: 0.4 }));
		for (let ms = 0; ms < 100; ms += 16) at = stepFeet(at, FEET_LEVEL, 16);
		expect(at).toEqual(FEET_LEVEL);
	});

	it('banks one foot up and the other down, and never tilts past the most', () => {
		const bank = pull({ roll: 1 });
		expect(footTilt(bank, 1)).toBeCloseTo(FEET_STEER.angle);
		expect(footTilt(bank, -1)).toBeCloseTo(-FEET_STEER.angle);
		expect(footTilt(pull({ pitch: 1, roll: 1 }), 1)).toBeCloseTo(FEET_STEER.angle);
	});

	it('tilts both feet the whole way up and down, turning or not (#3002)', () => {
		for (const yaw of [-1, 0, 1])
			for (const pitch of [-1, 1])
				for (const side of [1, -1] as const) {
					const want = feetWant(true, stick(pitch, yaw, 0));
					expect(footTilt(want, side)).toBeCloseTo(pitch * FEET_STEER.angle);
				}
	});

	it('leaves the feet level in a turn alone (#3002)', () => {
		expect(feetWant(true, stick(0, 1, 0))).toEqual(FEET_LEVEL);
	});

	it('leans the main flames with them and leaves the boosters alone', () => {
		expect(leanFlames(NOZZLES, FEET_LEVEL)).toBe(NOZZLES);
		const up = leanFlames(NOZZLES, pull({ pitch: 1 }));
		NOZZLES.forEach((n, i) => {
			if (n.group !== 'main') {
				expect(up[i]).toBe(n);
				return;
			}
			expect(up[i]!.direction.y).toBeCloseTo(Math.sin(FEET_STEER.angle));
			expect(up[i]!.position.y).toBeGreaterThan(n.position.y);
			expect(up[i]!.direction.x).toBe(n.direction.x);
			expect(up[i]!.position.x).toBe(n.position.x);
		});
	});
});

describe('the space model, whose nozzles are one mesh (#2979)', () => {
	const gltf = (v: string) =>
		JSON.parse(readFileSync(`public/assets/vermillion/${v}/scene.gltf`, 'utf8'));
	const bounds = (g: ReturnType<typeof gltf>, mesh: number) => {
		const [p] = g.meshes[mesh].primitives;
		return g.accessors[p.attributes.POSITION] as { min: number[]; max: number[]; count: number };
	};

	it('still has the same four nozzles as the transforming model, where the pivots expect them', () => {
		const slice = gltf('slice');
		const whole = bounds(
			slice,
			slice.nodes.find((n: { name: string }) => n.name === FUSED_NOZZLES.mesh).mesh
		);
		const rig = gltf('battloid');
		let count = 0;
		const min = [Infinity, Infinity, Infinity];
		const max = [-Infinity, -Infinity, -Infinity];
		for (const [name, at] of Object.entries(FEET_PIVOTS)) {
			const pivot = rig.nodes.find((n: { name: string }) => n.name === name);
			const b = bounds(rig, rig.nodes[pivot.children[0]].mesh);
			count += b.count;
			at.forEach((c, k) => {
				expect(pivot.translation[k]).toBeCloseTo(c, 3);
				min[k] = Math.min(min[k]!, b.min[k]! + c);
				max[k] = Math.max(max[k]!, b.max[k]! + c);
			});
		}
		expect(whole.count).toBe(count);
		for (let k = 0; k < 3; k++) {
			expect(Math.abs(whole.min[k]! - min[k]!)).toBeLessThan(0.01);
			expect(Math.abs(whole.max[k]! - max[k]!)).toBeLessThan(0.01);
		}
	});

	it('is cut into four on their pivots, every triangle where it was', () => {
		const engine = new NullEngine();
		const scene = new Scene(engine);
		const root = new TransformNode('AssetRoot', scene);
		const boxes = Object.entries(FEET_PIVOTS).map(([name, [x, y, z]]) => {
			const box = CreateBox(name, { size: 0.6 }, scene);
			box.position.set(x, y, z + 0.4);
			return box;
		});
		const fused = Mesh.MergeMeshes(boxes, true)!;
		fused.name = FUSED_NOZZLES.mesh;
		fused.parent = root;
		const triangles = fused.getTotalIndices() / 3;
		const hull = CreateBox('hull', { size: 1 }, scene);
		hull.parent = root;
		const { meshes, pivots } = partNozzles([hull, fused], [root]);
		expect(meshes[0]).toBe(hull);
		expect(fused.isDisposed()).toBe(true);
		expect(pivots.map((p) => p.name)).toEqual(Object.keys(FEET_PIVOTS));
		const parts = meshes.slice(1);
		expect(parts).toHaveLength(4);
		expect(parts.reduce((sum, m) => sum + m.getTotalIndices() / 3, 0)).toBe(triangles);
		parts.forEach((part, i) => {
			const [x, y, z] = Object.values(FEET_PIVOTS)[i]!;
			part.computeWorldMatrix(true);
			part.refreshBoundingInfo({});
			const { centerWorld, extendSizeWorld } = part.getBoundingInfo().boundingBox;
			expect(Vector3.Distance(centerWorld, new Vector3(x, y, z + 0.4))).toBeLessThan(1e-4);
			expect(extendSizeWorld.x).toBeCloseTo(0.3, 4);
		});
		keepNozzlesLive(meshes);
		expect(meshes.map(isKeptLive)).toEqual([false, true, true, true, true]);
		engine.dispose();
	});
});

describe.each(['battloid', 'battloid-lite', 'guardian', 'guardian-lite'])(
	'the feet of the %s rig (#2979)',
	(v) => {
		const engine = new NullEngine();
		let rig: AssetContainer;
		let transform: TransformView;
		let aimed: readonly Nozzle[] = NOZZLES;

		const pivots = () => rig.transformNodes.filter((n) => n.name.startsWith('Transform:'));
		const feet = () => pivots().filter((n) => NOZZLE_PART.test(n.name));
		const quats = () => pivots().map((n) => [n.name, n.rotationQuaternion?.asArray()] as const);
		const view = () => createFeetView(feet(), { aim: (n) => (aimed = n) }, NOZZLES);
		/** Which way the exhaust of `n` leaves, in the flight frame. */
		const aft = (n: TransformNode) => {
			for (let p = n.parent; p; p = p.parent) p.computeWorldMatrix(true);
			return Vector3.TransformNormal(new Vector3(0, 0, 1), n.computeWorldMatrix(true)).normalize();
		};

		beforeAll(async () => {
			const dir = `public/assets/vermillion/${v}/`;
			const g = JSON.parse(readFileSync(`${dir}scene.gltf`, 'utf8'));
			for (const n of g.nodes) delete n.mesh;
			for (const k of ['meshes', 'materials', 'textures', 'images', 'samplers']) delete g[k];
			g.extensionsRequired = [];
			g.extensionsUsed = [];
			const bin = readFileSync(`${dir}scene.bin`).toString('base64');
			g.buffers[0].uri = `data:application/octet-stream;base64,${bin}`;
			const scene = new Scene(engine);
			rig = await LoadAssetContainerAsync(`data:${JSON.stringify(g)}`, scene, {
				pluginExtension: '.gltf'
			});
			rig.addAllToScene();
			// The model's nose loads as -z: turned to the craft's +z, as render/scene hangs it.
			const heading = new TransformNode('heading', scene);
			heading.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), Math.PI);
			rig.rootNodes[0]!.parent = heading;
			transform = createTransformView(rig.animationGroups)!;
			transform.pose(0, AT_REST);
		});
		afterAll(() => engine.dispose());

		it('has the four, and FLAME_PIVOT is halfway between each leg’s two', () => {
			expect(feet()).toHaveLength(4);
			for (const side of [1, -1]) {
				const at = feet()
					.map((n) => {
						aft(n);
						return n.getAbsolutePosition();
					})
					.filter((p) => Math.sign(p.x) === side);
				expect(at).toHaveLength(2);
				const mid = Vector3.Center(at[0]!, at[1]!);
				const want = new Vector3(mid.x, FLAME_PIVOT.y, FLAME_PIVOT.z);
				expect(Vector3.Distance(mid, want)).toBeLessThan(0.06);
			}
		});

		it('tilts each nozzle exactly as its flame, whatever the stick, and moves nothing else', () => {
			const before = quats();
			const rest = feet().map(aft);
			const feetView = view();
			for (const steer of [
				pull({ pitch: 1 }),
				pull({ pitch: -1 }),
				pull({ roll: 1 }),
				pull({ pitch: -0.4, roll: 0.3 })
			]) {
				feetView.tilt(steer);
				feet().forEach((n, i) => {
					// Straight aft in the Fighter pose, near enough.
					expect(rest[i]!.z).toBeLessThan(-0.99);
					// In line with its foot, never sideways of it (#3002).
					expect(aft(n).x).toBeCloseTo(rest[i]!.x, 5);
					const flame = aimed.find(
						(f) =>
							f.group === 'main' && Math.sign(f.position.x) === Math.sign(n.getAbsolutePosition().x)
					)!;
					const d = flame.direction;
					expect(Vector3.Distance(aft(n), new Vector3(d.x, d.y, d.z))).toBeLessThan(0.02);
				});
			}
			const moved = quats().filter((q, i) => JSON.stringify(q) !== JSON.stringify(before[i]));
			expect(moved.every(([name]) => NOZZLE_PART.test(name))).toBe(true);
			feetView.tilt(pull({}));
			expect(quats()).toEqual(before);
			expect(aimed).toBe(NOZZLES);
		});

		it('tilts on top of a transform under way, never piling up', () => {
			const feetView = view();
			transform.pose(0.5, AT_REST);
			const mid = quats();
			for (let i = 0; i < 5; i++) {
				feetView.level();
				transform.pose(0.5, AT_REST);
				feetView.tilt(pull({ pitch: 0.5 }));
			}
			const once = quats();
			expect(once).not.toEqual(mid);
			feetView.tilt(pull({ pitch: 0.5 }));
			expect(quats()).toEqual(once);
			feetView.level();
			expect(quats()).toEqual(mid);
			transform.pose(0, AT_REST);
		});
	}
);
