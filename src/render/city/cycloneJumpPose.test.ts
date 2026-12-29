/**
 * Cyclone armor one-knee-up jump pose (#3694): straight-jump silhouette on the
 * real Rand armor rig, takeoff/landing easing across short hops and full-height
 * jumps, and smooth blending with #3657 airborne strafing.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { ARMOUR, createArmour } from '../../core/drive/armour';
import type { Drive } from '../../core/drive/drive';
import { dot, length, sub, type Vec3 } from '../../core/math';
import { createRiderRig, RAND, type RiderRig } from './armouredRiderMoves';
import { createArmourLook } from './cycloneArmour';
import { STANDING, type StancePose } from './cycloneStance';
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

/** Simulates a straight vertical jump using ARMOUR.legs & ARMOUR.jump physics. */
function simulateJump(burnTicks: number) {
	const { jumpSpeed, gravity } = ARMOUR.legs;
	const { burnMs, thrust, hard, bentMs } = ARMOUR.jump;
	const dt = TICK / 1000;
	let y = 0;
	let vy = jumpSpeed;
	let leftBurn = burnTicks > 0 ? burnMs : 0;
	let peakY = 0;
	const frames: Drive[] = [];
	for (let i = 0; i < 200; i++) {
		const burning = i < burnTicks && leftBurn > 0 && vy > 0;
		const acc = burning ? thrust - gravity : -gravity;
		if (burning) leftBurn = Math.max(0, leftBurn - TICK);
		vy += acc * dt;
		y += vy * dt;
		if (y > peakY) peakY = y;
		if (y <= 0) {
			const landedSpeed = Math.abs(vy);
			const bent = landedSpeed >= hard ? { ms: bentMs } : undefined;
			frames.push(
				armouredDrive({
					y: 0,
					vy: 0,
					armour: { ...createArmour(), up: true, k: 1, ...(bent ? { bent } : {}) }
				})
			);
			// Settle on ground after touchdown.
			let rem = bent?.ms ?? 0;
			for (let g = 0; g < 45; g++) {
				rem = Math.max(0, rem - TICK);
				frames.push(
					armouredDrive({
						y: 0,
						vy: 0,
						armour: {
							...createArmour(),
							up: true,
							k: 1,
							...(rem > 0 ? { bent: { ms: rem } } : {})
						}
					})
				);
			}
			break;
		}
		frames.push(
			armouredDrive({
				y,
				vy,
				air: true,
				armour: { ...createArmour(), up: true, k: 1, ...(burning ? { burnMs: leftBurn } : {}) }
			})
		);
	}
	return { frames, peakY };
}

describe('Cyclone armor one-knee-up jump pose (#3694)', () => {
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

	it('lifts one knee forward and tucks the lower leg back while extending the other leg downward on a straight jump', () => {
		const standFootL = rig.stance.place('foot_L', STANDING);
		const standFootR = rig.stance.place('foot_R', STANDING);
		const standKneeR = rig.stance.place('lower_leg_R', STANDING);
		const standHipR = rig.stance.place('upper_leg_R', STANDING);
		const thighLen = length(sub(standKneeR, standHipR));
		const shinLen = length(sub(standFootR, standKneeR));

		// Straight jump with zero sideways movement (no airStrafe).
		const pose: StancePose = { ...STANDING, air: 1, rise: 1 };
		const hipL = rig.stance.place('upper_leg_L', pose);
		const kneeL = rig.stance.place('lower_leg_L', pose);
		const footL = rig.stance.place('foot_L', pose);
		const hipR = rig.stance.place('upper_leg_R', pose);
		const kneeR = rig.stance.place('lower_leg_R', pose);
		const footR = rig.stance.place('foot_R', pose);

		// Right knee lifts high and forward; lower leg tucks sharply back behind the knee.
		expect(kneeR.y).toBeGreaterThan(kneeL.y + 0.1);
		expect(kneeR.z).toBeGreaterThan(hipR.z + 0.2);
		expect(kneeR.z).toBeGreaterThan(standKneeR.z + 0.08);
		expect(footR.z).toBeLessThan(kneeR.z - 0.35);
		expect(footR.y).toBeGreaterThan(standFootR.y + 0.35);

		// Left leg extends downward clearly below the raised foot and clear of standing ground.
		expect(footR.y - footL.y).toBeGreaterThan(0.3);
		expect(footL.y).toBeGreaterThan(standFootL.y);

		// Strong knee bend contrast: right knee sharply bent, left leg nearly straight.
		const angL = kneeAngle(hipL, kneeL, footL);
		const angR = kneeAngle(hipR, kneeR, footR);
		expect(angR).toBeLessThan(1.3);
		expect(angL).toBeGreaterThan(2.4);
		expect(angL - angR).toBeGreaterThan(1.1);

		// Bone lengths preserved exactly.
		expect(length(sub(kneeR, hipR))).toBeCloseTo(thighLen, 3);
		expect(length(sub(footR, kneeR))).toBeCloseTo(shinLen, 3);

		// Descending (rise = 0) relaxes slightly while keeping the one-knee-up silhouette unmistakable.
		const falling: StancePose = { ...STANDING, air: 1, rise: 0 };
		const fallFootR = rig.stance.place('foot_R', falling);
		const fallFootL = rig.stance.place('foot_L', falling);
		const fallAngR = kneeAngle(
			rig.stance.place('upper_leg_R', falling),
			rig.stance.place('lower_leg_R', falling),
			fallFootR
		);
		const fallAngL = kneeAngle(
			rig.stance.place('upper_leg_L', falling),
			rig.stance.place('lower_leg_L', falling),
			fallFootL
		);
		expect(fallFootR.y).toBeLessThan(footR.y);
		expect(fallFootR.y - fallFootL.y).toBeGreaterThan(0.22);
		expect(fallAngL - fallAngR).toBeGreaterThan(0.9);
	});

	it('blends smoothly at takeoff, holds through short hops and full-height jumps, and eases into landing without popping', () => {
		const pilot = { pitch: 0, stride: 0, gait: 0 };

		for (const [label, burnTicks] of [
			['short hop', 1],
			['full-height jump', 34]
		] as const) {
			const look = createArmourLook();
			let clock = 0;
			const step = (drive: Drive) => {
				clock += TICK;
				return look(drive, pilot, clock)!.stance!;
			};
			// Settle standing on the ground first.
			for (let i = 0; i < 30; i++) step(armouredDrive());

			const { frames } = simulateJump(burnTicks);
			let maxAir = 0;
			let maxKneeContrast = 0;
			let prevFootR = rig.stance.place('foot_R', STANDING);
			let prevFootL = rig.stance.place('foot_L', STANDING);
			let landed = false;
			let prevAirAfterLand = 1;
			let prevRiseAfterLand = 1;

			for (const drive of frames) {
				const stance = step(drive);
				const air = stance.air ?? 0;
				const rise = stance.rise ?? 0;
				const hipL = rig.stance.place('upper_leg_L', stance);
				const kneeL = rig.stance.place('lower_leg_L', stance);
				const footL = rig.stance.place('foot_L', stance);
				const hipR = rig.stance.place('upper_leg_R', stance);
				const kneeR = rig.stance.place('lower_leg_R', stance);
				const footR = rig.stance.place('foot_R', stance);

				// Smooth per-tick foot motion throughout takeoff, flight, and landing.
				expect(length(sub(footR, prevFootR)), `${label} foot_R step`).toBeLessThan(0.14);
				expect(length(sub(footL, prevFootL)), `${label} foot_L step`).toBeLessThan(0.12);
				prevFootR = footR;
				prevFootL = footL;

				if (drive.air) {
					maxAir = Math.max(maxAir, air);
					maxKneeContrast = Math.max(
						maxKneeContrast,
						kneeAngle(hipL, kneeL, footL) - kneeAngle(hipR, kneeR, footR)
					);
				} else {
					if (!landed) {
						landed = true;
						prevAirAfterLand = air;
						prevRiseAfterLand = rise;
					} else {
						// Monotonic ease back to landing stance with no upward pop in rise.
						expect(air, `${label} air landing`).toBeLessThanOrEqual(prevAirAfterLand + 1e-9);
						expect(rise, `${label} rise landing`).toBeLessThanOrEqual(prevRiseAfterLand + 1e-9);
						prevAirAfterLand = air;
						prevRiseAfterLand = rise;
					}
				}
			}

			expect(maxAir, label).toBeGreaterThan(0.95);
			expect(maxKneeContrast, label).toBeGreaterThan(1.0);
			expect(prevAirAfterLand, `${label} settled`).toBe(0);
		}
	});

	it('blends smoothly between the straight one-knee-up jump pose and #3657 airborne strafing', () => {
		const steps = 20;
		for (const dir of [1, -1] as const) {
			let prevL = rig.stance.place('foot_L', { ...STANDING, air: 1, rise: 0.8, airStrafe: 0 });
			let prevR = rig.stance.place('foot_R', { ...STANDING, air: 1, rise: 0.8, airStrafe: 0 });
			for (let i = 1; i <= steps; i++) {
				const pose: StancePose = { ...STANDING, air: 1, rise: 0.8, airStrafe: (dir * i) / steps };
				const curL = rig.stance.place('foot_L', pose);
				const curR = rig.stance.place('foot_R', pose);
				expect(length(sub(curL, prevL)), `dir=${dir} i=${i} L`).toBeLessThan(0.06);
				expect(length(sub(curR, prevR)), `dir=${dir} i=${i} R`).toBeLessThan(0.06);
				prevL = curL;
				prevR = curR;
			}
		}
	});
});
