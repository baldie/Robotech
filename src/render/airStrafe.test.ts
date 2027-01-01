/**
 * Battloid airborne sideways leg pose (#3657): easing rules and the real
 * desktop and phone Battloid rigs (public/assets/vermillion, not LFS).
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
import { CRAFTS, PLAYER_CRAFT } from '../core/craft';
import type { Gait } from '../core/guardian/guardian';
import { createMode } from '../core/guardian/mode';
import { STEP_MS } from '../core/loop';
import {
	airStrafeTarget,
	BATTLOID_STRAFE,
	battloidAirStrafeTarget,
	stepAirStrafe
} from './airStrafe';
import { createTransformView, type TransformView } from './transform';

const STILL: Gait = { left: 0, right: 0, bob: 0 };

describe('airStrafe easing (#3657)', () => {
	it('returns 0 on the ground, below deadzone, in Guardian, or crouched', () => {
		const battloid = { ...createMode(), form: 'battloid' as const, progress: 1, stand: 1 };
		expect(airStrafeTarget(10, false)).toBe(0);
		expect(airStrafeTarget(BATTLOID_STRAFE.dead * 0.5, true)).toBe(0);
		expect(battloidAirStrafeTarget({ ...battloid, grounded: true, side: 12 })).toBe(0);
		expect(battloidAirStrafeTarget({ ...battloid, grounded: false, stand: 0, side: 12 })).toBe(0);
		expect(battloidAirStrafeTarget({ ...battloid, grounded: false, crouch: 0.5, side: 12 })).toBe(
			0
		);
	});

	it('is symmetric for left and right airborne strafing and saturates cleanly', () => {
		const right = airStrafeTarget(BATTLOID_STRAFE.full, true);
		const left = airStrafeTarget(-BATTLOID_STRAFE.full, true);
		expect(right).toBe(1);
		expect(left).toBe(-1);
		const midR = airStrafeTarget(3.5, true);
		const midL = airStrafeTarget(-3.5, true);
		expect(midR).toBeGreaterThan(0.1);
		expect(midR).toBeLessThan(0.9);
		expect(midL).toBeCloseTo(-midR, 6);
	});

	it('blends smoothly in, reverses through 0, and settles to 0 on landing', () => {
		let v = 0;
		const trace: number[] = [];
		// Ramp right.
		for (let i = 0; i < 20; i++) {
			v = stepAirStrafe(v, 1, STEP_MS, false);
			trace.push(v);
		}
		expect(v).toBeGreaterThan(0.9);
		for (let i = 1; i < trace.length; i++) expect(trace[i]!).toBeGreaterThanOrEqual(trace[i - 1]!);

		// Reverse to left: smoothly crosses 0 without large jumps.
		let crossedZero = false;
		for (let i = 0; i < 30; i++) {
			const prev = v;
			v = stepAirStrafe(v, -1, STEP_MS, false);
			expect(Math.abs(v - prev)).toBeLessThan(0.35);
			if (prev > 0 && v <= 0) crossedZero = true;
		}
		expect(crossedZero).toBe(true);
		expect(v).toBeLessThan(-0.9);

		// Land: settles back to exact 0.
		for (let i = 0; i < 40; i++) v = stepAirStrafe(v, 0, STEP_MS, true);
		expect(v).toBe(0);
	});
});

/** Interior knee angle (radians, PI = straight, smaller = more bent). */
function kneeAngle(hip: Vector3, knee: Vector3, foot: Vector3): number {
	const u = hip.subtract(knee).normalize();
	const v = foot.subtract(knee).normalize();
	return Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(u, v))));
}

describe.each([
	'vermillion/battloid',
	'vermillion/battloid-lite',
	'new-veritech/battloid',
	'new-veritech/battloid-lite'
])('Battloid airborne strafe pose (#3657), %s', (v) => {
	const dir = `public/assets/${v}/`;
	const engine = new NullEngine();
	const scene = new Scene(engine);
	let rig: AssetContainer;
	let root: TransformNode;
	let align: TransformNode;
	let view: TransformView;

	const pose = (airStrafe: number, stand = 1) => {
		view.pose(1, STILL, stand, 0, 0, null, 0, airStrafe);
		root.computeWorldMatrix(true);
		align.computeWorldMatrix(true);
		for (const n of rig.rootNodes) n.computeWorldMatrix(true);
		for (const n of rig.transformNodes) n.computeWorldMatrix(true);
	};
	/** World-space position in flight frame (+x right, +y up, +z nose). */
	const at = (re: RegExp): Vector3 =>
		rig.transformNodes
			.find((n) => re.test(n.name))!
			.getAbsolutePosition()
			.clone();

	beforeAll(async () => {
		const g = JSON.parse(readFileSync(`${dir}scene.gltf`, 'utf8'));
		for (const n of g.nodes) delete n.mesh;
		for (const k of ['meshes', 'materials', 'textures', 'images', 'samplers']) delete g[k];
		g.extensionsRequired = [];
		g.extensionsUsed = [];
		const bin = readFileSync(`${dir}scene.bin`).toString('base64');
		g.buffers[0].uri = `data:application/octet-stream;base64,${bin}`;
		rig = await LoadAssetContainerAsync(`data:${JSON.stringify(g)}`, scene, {
			pluginExtension: '.gltf'
		});
		root = new TransformNode('craft', scene);
		align = new TransformNode('align', scene);
		align.parent = root;
		const a = CRAFTS[PLAYER_CRAFT].alignment;
		align.rotationQuaternion = new Quaternion(a.x, a.y, a.z, a.w);
		for (const n of rig.rootNodes) n.parent = align;
		rig.addAllToScene();
		view = createTransformView(rig.animationGroups)!;
	});
	afterAll(() => engine.dispose());

	it('extends the left leg diagonally out and bends the right leg under the torso when strafing right', () => {
		pose(0);
		const restFootL = at(/Exhaust\.LOWERx?\.L_/);
		const restFootR = at(/Exhaust\.LOWER\.R_/);

		pose(1);
		const hipL = at(/LEG\.UPPER\.L_/);
		const kneeL = at(/LEG\.LOWERx?\.L_/);
		const footL = at(/Exhaust\.LOWERx?\.L_/);
		const hipR = at(/LEG\.UPPER\.R_/);
		const kneeR = at(/LEG\.LOWER\.R_/);
		const footR = at(/Exhaust\.LOWER\.R_/);

		// Left leg extends noticeably further out to the left (-x).
		expect(footL.x).toBeLessThan(restFootL.x - 2);
		// Right leg pulls closer under the torso (smaller |x| than rest).
		expect(Math.abs(footR.x)).toBeLessThan(Math.abs(restFootR.x) - 0.5);
		// Right knee is clearly bent while left leg stays nearly straight.
		const angL = kneeAngle(hipL, kneeL, footL);
		const angR = kneeAngle(hipR, kneeR, footR);
		expect(angL).toBeGreaterThan(2.6);
		expect(angR).toBeLessThan(2.2);
		expect(angL - angR).toBeGreaterThan(0.6);
	});

	it('mirrors the pose cleanly when strafing left', () => {
		pose(1);
		const rFootL = at(/Exhaust\.LOWERx?\.L_/);
		const rFootR = at(/Exhaust\.LOWER\.R_/);
		const rAngL = kneeAngle(at(/LEG\.UPPER\.L_/), at(/LEG\.LOWERx?\.L_/), rFootL);
		const rAngR = kneeAngle(at(/LEG\.UPPER\.R_/), at(/LEG\.LOWER\.R_/), rFootR);

		pose(-1);
		const lFootL = at(/Exhaust\.LOWERx?\.L_/);
		const lFootR = at(/Exhaust\.LOWER\.R_/);
		const lAngL = kneeAngle(at(/LEG\.UPPER\.L_/), at(/LEG\.LOWERx?\.L_/), lFootL);
		const lAngR = kneeAngle(at(/LEG\.UPPER\.R_/), at(/LEG\.LOWER\.R_/), lFootR);

		// Right leg extends out to +x just as left extended out to -x.
		expect(lFootR.x).toBeGreaterThan(4.5);
		expect(Math.abs(lFootR.x + rFootL.x)).toBeLessThan(0.5);
		expect(Math.abs(lFootL.x + rFootR.x)).toBeLessThan(0.5);
		// Bent / extended knee angles swap symmetrically.
		expect(Math.abs(lAngR - rAngL)).toBeLessThan(0.15);
		expect(Math.abs(lAngL - rAngR)).toBeLessThan(0.15);
	});

	it('blends continuously through direction reversal and leaves gun, head, and Guardian untouched', () => {
		pose(0);
		const gun0 = at(/GUN_Bone/);
		const head0 = at(/Bone\.Head_\d+$/);

		let prevL: Vector3 | null = null;
		let prevR: Vector3 | null = null;
		for (let i = 0; i <= 20; i++) {
			const s = 1 - (2 * i) / 20;
			pose(s);
			const fL = at(/Exhaust\.LOWERx?\.L_/);
			const fR = at(/Exhaust\.LOWER\.R_/);
			if (prevL && prevR) {
				expect(Vector3.Distance(fL, prevL)).toBeLessThan(1.5);
				expect(Vector3.Distance(fR, prevR)).toBeLessThan(1.5);
			}
			prevL = fL;
			prevR = fR;
			expect(Vector3.Distance(at(/GUN_Bone/), gun0)).toBeLessThan(1e-5);
			expect(Vector3.Distance(at(/Bone\.Head_\d+$/), head0)).toBeLessThan(1e-5);
		}

		// Guardian (stand = 0) ignores airStrafe completely.
		pose(0, 0);
		const gFoot0 = at(/Exhaust\.LOWERx?\.L_/);
		pose(1, 0);
		expect(Vector3.Distance(at(/Exhaust\.LOWERx?\.L_/), gFoot0)).toBeLessThan(1e-5);
	});
});
