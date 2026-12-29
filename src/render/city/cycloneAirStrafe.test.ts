/**
 * Cyclone armor airborne sideways leg pose (#3657): easing in `createArmourLook`
 * and 2-bone IK pose on the real Rand armor model (public/assets/rand-cyclone).
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { createArmour } from '../../core/drive/armour';
import type { Drive } from '../../core/drive/drive';
import { dot, length, sub, type Vec3 } from '../../core/math';
import { createRiderRig, RAND, type RiderRig } from './armouredRiderMoves';
import { createArmourLook } from './cycloneArmour';
import { STANDING } from './cycloneStance';
import { createRandModel, loadRand, RAND_URL } from './randModel';

const TICK = 1000 / 60;

function kneeAngle(hip: Vec3, knee: Vec3, foot: Vec3): number {
	const u = sub(hip, knee);
	const v = sub(foot, knee);
	const c = dot(u, v) / (length(u) * length(v));
	return Math.acos(Math.max(-1, Math.min(1, c)));
}

function armouredDrive(more: Partial<Drive> = {}): Drive {
	return {
		id: 0,
		cls: 'cyclone',
		seat: 'driver',
		x: 0,
		y: 0,
		z: 0,
		heading: 0,
		vx: 0,
		vy: 0,
		vz: 0,
		steer: 0,
		roll: 0,
		pitch: 0,
		gas: 0,
		boost: 0,
		health: 10,
		dead: false,
		armour: { ...createArmour(), up: true, k: 1 },
		...more
	} as Drive;
}

describe('Cyclone armor airborne strafe easing (#3657)', () => {
	it('blends in while airborne strafing, mirrors on reversal, and returns to 0 on landing', () => {
		const look = createArmourLook();
		const pilot = { pitch: 0, stride: 0, gait: 0 };
		let clock = 0;
		const step = (drive: Drive) => {
			clock += TICK;
			return look(drive, pilot, clock)?.stance?.airStrafe ?? 0;
		};

		// Settle standing on the ground first.
		for (let i = 0; i < 30; i++) expect(step(armouredDrive({ vx: 8 }))).toBe(0);

		// Airborne strafing right (heading 0 faces +z, so +x is right).
		let val = 0;
		for (let i = 0; i < 25; i++) {
			const next = step(armouredDrive({ vx: 8, vy: 4, air: true }));
			expect(next).toBeGreaterThanOrEqual(val);
			val = next;
		}
		expect(val).toBeGreaterThan(0.9);

		// Reverse direction to strafe left (-x): passes smoothly through 0.
		let crossed = false;
		for (let i = 0; i < 35; i++) {
			const prev = val;
			val = step(armouredDrive({ vx: -8, vy: -2, air: true }));
			expect(Math.abs(val - prev)).toBeLessThan(0.35);
			if (prev > 0 && val <= 0) crossed = true;
		}
		expect(crossed).toBe(true);
		expect(val).toBeLessThan(-0.9);

		// Land: smoothly settles back to exact 0.
		for (let i = 0; i < 40; i++) val = step(armouredDrive({ vx: -8, vy: 0 }));
		expect(val).toBe(0);
	});
});

describe('Cyclone armor airborne strafe IK on Rand rig (#3657)', () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	let rig: RiderRig;

	beforeAll(async () => {
		await loadInBabylon(`public${RAND_URL}`);
		const data = `data:;base64,${readFileSync(`public${RAND_URL}`).toString('base64')}`;
		const file = await loadRand(scene, data);
		const armour = createRandModel(scene, file);
		rig = createRiderRig(armour, RAND, {
			gun: 'L',
			launchers: false,
			sole: { toe: 0.44, heel: 0.24 }
		});
	});
	afterAll(() => engine.dispose());

	it('extends the left leg diagonally out and bends the right knee under the torso when strafing right', () => {
		// In glTF: +x is rider left, -x is rider right, +y is up, +z is front.
		const pose = { ...STANDING, air: 1, rise: 0.5, airStrafe: 1 };
		const hipL = rig.stance.place('upper_leg_L', pose);
		const kneeL = rig.stance.place('lower_leg_L', pose);
		const footL = rig.stance.place('foot_L', pose);
		const hipR = rig.stance.place('upper_leg_R', pose);
		const kneeR = rig.stance.place('lower_leg_R', pose);
		const footR = rig.stance.place('foot_R', pose);

		// Left leg extends diagonally out to +x (left).
		expect(footL.x - hipL.x).toBeGreaterThan(0.35);
		// Right leg stays close under the right hip.
		expect(Math.abs(footR.x - hipR.x)).toBeLessThan(0.1);
		// Right knee is clearly more bent than the extended left leg.
		const angL = kneeAngle(hipL, kneeL, footL);
		const angR = kneeAngle(hipR, kneeR, footR);
		expect(angL).toBeGreaterThan(2.4);
		expect(angR).toBeLessThan(1.9);
		expect(angL - angR).toBeGreaterThan(0.7);
	});

	it('mirrors the pose cleanly when strafing left and preserves aiming and grounded stance', () => {
		const rightPose = { ...STANDING, air: 1, rise: 0.5, airStrafe: 1, aim: 1, pitch: 0.2 };
		const leftPose = { ...STANDING, air: 1, rise: 0.5, airStrafe: -1, aim: 1, pitch: 0.2 };
		const neutralAir = { ...STANDING, air: 1, rise: 0.5, aim: 1, pitch: 0.2 };

		const rFootL = rig.stance.place('foot_L', rightPose);
		const rFootR = rig.stance.place('foot_R', rightPose);
		const lFootL = rig.stance.place('foot_L', leftPose);
		const lFootR = rig.stance.place('foot_R', leftPose);
		const rHipL = rig.stance.place('upper_leg_L', rightPose);
		const rHipR = rig.stance.place('upper_leg_R', rightPose);
		const lHipL = rig.stance.place('upper_leg_L', leftPose);
		const lHipR = rig.stance.place('upper_leg_R', leftPose);

		// Symmetric lateral offsets from each hip.
		expect(lFootR.x - lHipR.x).toBeLessThan(-0.35);
		expect(Math.abs(lFootR.x - lHipR.x + (rFootL.x - rHipL.x))).toBeLessThan(0.05);
		expect(Math.abs(lFootL.x - lHipL.x + (rFootR.x - rHipR.x))).toBeLessThan(0.05);

		// Aiming hand & head remain identical regardless of airStrafe.
		for (const joint of ['head', 'lower_arm_L', 'hand_L']) {
			const a = rig.stance.place(joint, neutralAir);
			const b = rig.stance.place(joint, rightPose);
			const c = rig.stance.place(joint, leftPose);
			expect(length(sub(a, b)), joint).toBeLessThan(1e-5);
			expect(length(sub(a, c)), joint).toBeLessThan(1e-5);
		}

		// Grounded (air = 0): airStrafe has no effect.
		const g0 = rig.stance.place('foot_L', STANDING);
		const g1 = rig.stance.place('foot_L', { ...STANDING, air: 0, airStrafe: 1 });
		expect(length(sub(g0, g1))).toBeLessThan(1e-6);
	});
});
