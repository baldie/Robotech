/**
 * The wings back on boost (#2978): the rule, the ease, and the turn on the rigs
 * the game loads (public/assets/vermillion, not LFS), the desktop's and the
 * phone's: both tips go back and in, about their own hinges, nothing else
 * moves, and spread is exactly the clip's own pose again.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import type { Gait } from '../core/guardian/guardian';
import { WING_PART } from './craftPose';
import { createTransformView, type TransformView } from './transform';
import {
	pickWingSweep,
	stepWingSweep,
	sweepAngle,
	sweptPoint,
	WING_HINGE,
	WING_SWEEP,
	wingsBack
} from './wingSweep';
import { WINGTIP_LOOK, wingtipWorldPositions } from './wingtipTrails';

const AT_REST: Gait = { left: 0, right: 0, bob: 0 };

describe('the wings back on boost (#2978)', () => {
	it('ships standard, with ?wingsweep=off the kill switch', () => {
		expect(pickWingSweep('')).toBe(true);
		expect(pickWingSweep('?wingsweep=off')).toBe(false);
		expect(pickWingSweep('?wingsweep=on')).toBe(true);
	});

	it('only on boost, in Fighter, in the city, off its wheels', () => {
		const cue = { inCity: true, form: 'fighter', onWheels: false, boost: true } as const;
		expect(wingsBack(cue)).toBe(true);
		expect(wingsBack({ ...cue, boost: false })).toBe(false);
		expect(wingsBack({ ...cue, inCity: false })).toBe(false);
		expect(wingsBack({ ...cue, onWheels: true })).toBe(false);
		for (const form of ['guardian', 'battloid', 'foot'] as const)
			expect(wingsBack({ ...cue, form })).toBe(false);
	});

	it('takes about a third of a second each way, landing exactly on either end', () => {
		let k = 0;
		let ms = 0;
		for (; k < 1; ms += 16) k = stepWingSweep(k, true, 16);
		expect(ms).toBeGreaterThan(300);
		expect(ms).toBeLessThan(360);
		expect(sweepAngle(k)).toBe(WING_SWEEP.angle);
		expect(stepWingSweep(k, true, 16)).toBe(1);
		for (; k > 0;) k = stepWingSweep(k, false, 16);
		expect(k).toBe(0);
		expect(sweepAngle(k)).toBe(0);
		// A paused frame holds it part way.
		expect(stepWingSweep(0.4, true, 0)).toBe(0.4);
	});

	it('carries the ribbons back with the tips, and leaves them alone while spread', () => {
		const level = { x: 0, y: 0, z: 0, w: 1 };
		const at = { x: 0, y: 0, z: 0 };
		expect(wingtipWorldPositions(at, level, 0)).toEqual(wingtipWorldPositions(at, level));
		const [left, right] = wingtipWorldPositions(at, level, WING_SWEEP.angle);
		expect(left.x).toBeCloseTo(-right.x, 9);
		expect(left.z).toBeCloseTo(right.z, 9);
		expect(right.x).toBeLessThan(WINGTIP_LOOK.tipX - 1);
		expect(right.z).toBeLessThan(WINGTIP_LOOK.tipZ - 1);
	});
});

describe.each([
	'vermillion/battloid',
	'vermillion/battloid-lite',
	'vermillion/guardian',
	'new-veritech/battloid',
	'new-veritech/battloid-lite'
])('the wings of the %s rig (#2978)', (v) => {
	const engine = new NullEngine();
	let rig: AssetContainer;
	let view: TransformView;

	const pivots = () => rig.transformNodes.filter((n) => n.name.startsWith('Transform:'));
	const wings = () => pivots().filter((n) => WING_PART.test(n.name));
	/** `local` of `n`, in the flight frame: the craft sits at the origin, unturned. */
	const at = (n: TransformNode, local = Vector3.Zero()) => {
		for (let p = n.parent; p; p = p.parent) p.computeWorldMatrix(true);
		return Vector3.TransformCoordinates(local, n.computeWorldMatrix(true));
	};
	const places = () => pivots().map((n) => [n.name, n.position.asArray(), quat(n)] as const);
	const quat = (n: TransformNode) => n.rotationQuaternion?.asArray();

	beforeAll(async () => {
		const dir = `public/assets/${v}/`;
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
		view = createTransformView(rig.animationGroups)!;
		view.pose(0, AT_REST);
	});
	afterAll(() => engine.dispose());

	it('hinges both wings where WING_HINGE says', () => {
		expect(wings()).toHaveLength(2);
		const xs = wings().map((n) => at(n));
		expect(Math.sign(xs[0]!.x)).toBe(-Math.sign(xs[1]!.x));
		for (const p of xs) {
			expect(Math.abs(Math.abs(p.x) - WING_HINGE.x)).toBeLessThan(0.05);
			expect(Math.abs(p.z - WING_HINGE.z)).toBeLessThan(0.05);
		}
	});

	it('takes each wing back where the ribbons take its tip, and moves nothing else', () => {
		const before = places();
		const tips = wings().map((n) => {
			const side = Math.sign(at(n).x);
			const tip = new Vector3(side * WINGTIP_LOOK.tipX, 0, WINGTIP_LOOK.tipZ);
			const local = Vector3.TransformCoordinates(tip, n.getWorldMatrix().clone().invert());
			return { n, tip, local };
		});
		view.sweep(WING_SWEEP.angle);
		for (const { n, tip, local } of tips) {
			const now = at(n, local);
			const ribbon = sweptPoint(tip, WING_SWEEP.angle);
			expect(now.z).toBeLessThan(tip.z - 1);
			expect(Math.abs(now.x)).toBeLessThan(Math.abs(tip.x) - 1);
			expect(Vector3.Distance(now, new Vector3(ribbon.x, ribbon.y, ribbon.z))).toBeLessThan(0.05);
		}
		const moved = places().filter((p, i) => JSON.stringify(p) !== JSON.stringify(before[i]));
		expect(moved.map(([name]) => name).every((name) => WING_PART.test(name))).toBe(true);
		view.sweep(0);
		expect(places()).toEqual(before);
	});

	it('turns on top of a transform under way, never piling up, and hands back its pose', () => {
		const spread = (progress: number) => {
			view.pose(progress, AT_REST);
			view.sweep(0);
			return wings().map(quat);
		};
		const mid = spread(0.5);
		for (let i = 0; i < 5; i++) {
			view.pose(0.5, AT_REST);
			view.sweep(0.2);
		}
		const once = wings().map(quat);
		view.sweep(0.2);
		expect(wings().map(quat)).toEqual(once);
		expect(once).not.toEqual(mid);
		view.sweep(0);
		expect(wings().map(quat)).toEqual(mid);
	});
});
