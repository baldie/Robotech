/**
 * Cyclone armor soft jump landings and braced firing stance (#3695):
 * - Short-hop and full-jump landing knee bend & hip drop with planted feet, blending from #3694
 * - Braced firing stance (wide staggered feet, slight knee bend, angled torso, raised weapon arm, low-out free arm)
 * - Single shots, sustained fire, movement transitions, and firing on landing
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

function armouredDrive(
	more: Partial<Drive> = {},
	armourMore: Partial<NonNullable<Drive['armour']>> = {}
): Drive {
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
		armour: { ...createArmour(), up: true, k: 1, ...armourMore },
		...more
	} as Drive;
}

/** Simulates a vertical jump with `burnTicks` of thruster burn, then `settleTicks` grounded after touchdown. */
function simulateJump(burnTicks: number, settleTicks = 60) {
	const { jumpSpeed, gravity } = ARMOUR.legs;
	const { burnMs, thrust, hard, bentMs } = ARMOUR.jump;
	const dt = TICK / 1000;
	let y = 0;
	let vy = jumpSpeed;
	let leftBurn = burnTicks > 0 ? burnMs : 0;
	const airFrames: Drive[] = [];
	const groundFrames: Drive[] = [];
	let landed = 0;
	for (let i = 0; i < 220; i++) {
		const burning = i < burnTicks && leftBurn > 0 && vy > 0;
		const acc = burning ? thrust - gravity : -gravity;
		if (burning) leftBurn = Math.max(0, leftBurn - TICK);
		vy += acc * dt;
		y += vy * dt;
		if (y <= 0) {
			landed = Math.abs(vy);
			const bent = landed >= hard ? { ms: bentMs } : undefined;
			let rem = bent?.ms ?? 0;
			for (let g = 0; g < settleTicks; g++) {
				groundFrames.push(armouredDrive({ y: 0, vy: 0 }, rem > 0 ? { bent: { ms: rem } } : {}));
				rem = Math.max(0, rem - TICK);
			}
			break;
		}
		airFrames.push(armouredDrive({ y, vy, air: true }, burning ? { burnMs: leftBurn } : {}));
	}
	return { airFrames, groundFrames, landed };
}

describe('Cyclone armor soft jump landings and braced firing stance (#3695)', () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	let rig: RiderRig;
	let rightGunRig: RiderRig;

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
		rightGunRig = createRiderRig(armour, RAND, {
			gun: 'R',
			launchers: false,
			sole: { toe: 0.44, heel: 0.24 }
		});
	});
	afterAll(() => engine.dispose());

	it('bends both knees and lowers hips on short hops and full jumps while keeping feet planted as it straightens', () => {
		const pilot = { pitch: 0, stride: 0, gait: 0 };
		const standHips = rig.stance.place('hips', STANDING);
		const standFootL = rig.stance.place('foot_L', STANDING);
		const standFootR = rig.stance.place('foot_R', STANDING);
		const standKneeL = kneeAngle(
			rig.stance.place('upper_leg_L', STANDING),
			rig.stance.place('lower_leg_L', STANDING),
			standFootL
		);
		const standKneeR = kneeAngle(
			rig.stance.place('upper_leg_R', STANDING),
			rig.stance.place('lower_leg_R', STANDING),
			standFootR
		);

		const peaks: Record<string, { drop: number; bendL: number; bendR: number }> = {};

		for (const [label, burnTicks] of [
			['short hop', 0],
			['full jump', 34]
		] as const) {
			const look = createArmourLook();
			let clock = 0;
			const step = (drive: Drive) => {
				clock += TICK;
				return look(drive, pilot, clock)!.stance!;
			};
			for (let i = 0; i < 30; i++) step(armouredDrive());

			const { airFrames, groundFrames, landed } = simulateJump(burnTicks, 75);
			for (const d of airFrames) step(d);
			look.landed(landed);

			// Short hop must NOT have core's hard-landing bent lock, yet still softens visually.
			if (label === 'short hop') expect(groundFrames[0]!.armour!.bent).toBeUndefined();

			let maxDrop = 0;
			let minKneeL = Math.PI;
			let minKneeR = Math.PI;
			let maxSquat = 0;
			let lastStance: StancePose = STANDING;
			for (let g = 0; g < groundFrames.length; g++) {
				const stance = step(groundFrames[g]!);
				lastStance = stance;
				const hips = rig.stance.place('hips', stance);
				const footL = rig.stance.place('foot_L', stance);
				const footR = rig.stance.place('foot_R', stance);
				const angL = kneeAngle(
					rig.stance.place('upper_leg_L', stance),
					rig.stance.place('lower_leg_L', stance),
					footL
				);
				const angR = kneeAngle(
					rig.stance.place('upper_leg_R', stance),
					rig.stance.place('lower_leg_R', stance),
					footR
				);
				maxDrop = Math.max(maxDrop, standHips.y - hips.y);
				maxSquat = Math.max(maxSquat, stance.squat ?? 0);
				// Once the airborne blend settles, both feet stay planted flat on the ground as it straightens.
				if ((stance.air ?? 0) < 0.02) {
					minKneeL = Math.min(minKneeL, angL);
					minKneeR = Math.min(minKneeR, angR);
					const tol = (stance.air ?? 0) === 0 ? 1e-3 : 0.015;
					expect(length(sub(footL, standFootL)), `${label} f${g} foot_L planted`).toBeLessThan(tol);
					expect(length(sub(footR, standFootR)), `${label} f${g} foot_R planted`).toBeLessThan(tol);
				}
			}

			peaks[label] = { drop: maxDrop, bendL: standKneeL - minKneeL, bendR: standKneeR - minKneeR };
			expect(maxSquat, `${label} squat`).toBeGreaterThan(0.25);
			expect(maxDrop, `${label} hip drop`).toBeGreaterThan(0.07);
			expect(peaks[label]!.bendL, `${label} left knee bend`).toBeGreaterThan(0.12);
			expect(peaks[label]!.bendR, `${label} right knee bend`).toBeGreaterThan(0.12);
			// Straightens back cleanly to standing.
			expect(lastStance.squat ?? 0, `${label} straightened`).toBeLessThan(0.02);
			expect(rig.stance.place('hips', lastStance).y).toBeCloseTo(standHips.y, 2);
		}

		// Full jump absorbs deeper than a short hop.
		expect(peaks['full jump']!.drop).toBeGreaterThan(peaks['short hop']!.drop + 0.06);
	});

	it('bends for core’s landing alone, never for what the frames show', () => {
		const pilot = { pitch: 0, stride: 0, gait: 0 };
		const start = () => {
			const look = createArmourLook();
			let clock = 0;
			const step = (drive: Drive, ms = TICK) => look(drive, pilot, (clock += ms))!.stance!.squat!;
			for (let i = 0; i < 30; i++) step(armouredDrive());
			const deepest = () => Math.max(...Array.from({ length: 40 }, () => step(armouredDrive())));
			return { look, step, deepest };
		};
		const falling = armouredDrive({ y: 1, vy: -12, air: true });

		// Down softly, core says nothing (no dust, no shake): the knees stay straight too.
		const soft = start();
		for (let i = 0; i < 10; i++) soft.step(falling);
		expect(soft.deepest()).toBe(0);

		// A hop over between two frames, never seen in the air, still bends them.
		const unseen = start();
		unseen.look.landed(8.5);
		const hop = unseen.deepest();
		expect(hop).toBeGreaterThan(0.25);
		expect(unseen.deepest()).toBeLessThan(0.01);

		// As deep as core's speed says, whatever fall speed the frames caught.
		const seen = start();
		for (let i = 0; i < 10; i++) seen.step(falling);
		seen.look.landed(8.5);
		const slow = start();
		slow.step(armouredDrive({ y: 1, vy: -2, air: true }), 100);
		slow.look.landed(28);
		expect(seen.deepest()).toBeLessThan(slow.deepest() - 0.1);

		// Off again before it is drawn: the landing is not kept for the next one.
		const again = start();
		again.look.landed(28);
		for (let i = 0; i < 10; i++) again.step(falling);
		expect(again.deepest()).toBe(0);
	});

	it('plants feet wide, bends knees, angles torso toward target, raises weapon arm, and holds free arm low and out', () => {
		const s = STANDING;
		const b: StancePose = { ...STANDING, aim: 1, brace: 1 };

		const sHips = rig.stance.place('hips', s);
		const bHips = rig.stance.place('hips', b);
		const sFootL = rig.stance.place('foot_L', s);
		const sFootR = rig.stance.place('foot_R', s);
		const bFootL = rig.stance.place('foot_L', b);
		const bFootR = rig.stance.place('foot_R', b);

		// Feet planted significantly wider apart while staying flat at ground level.
		const standSpan = sFootL.x - sFootR.x;
		const braceSpan = bFootL.x - bFootR.x;
		expect(braceSpan).toBeGreaterThan(standSpan + 0.3);
		expect(bFootL.y).toBeCloseTo(sFootL.y, 3);
		expect(bFootR.y).toBeCloseTo(sFootR.y, 3);

		// Hips lowered and both knees bent more than standing.
		expect(sHips.y - bHips.y).toBeGreaterThan(0.08);
		const sAngL = kneeAngle(
			rig.stance.place('upper_leg_L', s),
			rig.stance.place('lower_leg_L', s),
			sFootL
		);
		const sAngR = kneeAngle(
			rig.stance.place('upper_leg_R', s),
			rig.stance.place('lower_leg_R', s),
			sFootR
		);
		const bAngL = kneeAngle(
			rig.stance.place('upper_leg_L', b),
			rig.stance.place('lower_leg_L', b),
			bFootL
		);
		const bAngR = kneeAngle(
			rig.stance.place('upper_leg_R', b),
			rig.stance.place('lower_leg_R', b),
			bFootR
		);
		expect(bAngL).toBeLessThan(sAngL - 0.05);
		expect(bAngR).toBeLessThan(sAngR - 0.2);

		// Torso angled toward target: weapon shoulder (L) forward of free shoulder (R).
		const bShL = rig.stance.place('upper_arm_L', b);
		const bShR = rig.stance.place('upper_arm_R', b);
		expect(bShL.z).toBeGreaterThan(bShR.z + 0.18);

		// Weapon arm raised clearly higher and forward to aim.
		const sHandL = rig.stance.place('hand_L', s);
		const bHandL = rig.stance.place('hand_L', b);
		const bElbowL = rig.stance.place('lower_arm_L', b);
		expect(bHandL.y).toBeGreaterThan(sHandL.y + 0.25);
		expect(bHandL.z).toBeGreaterThan(bElbowL.z + 0.2);

		// Free arm held low and out to the side (-x in glTF for R) for balance.
		const sHandR = rig.stance.place('hand_R', s);
		const bHandR = rig.stance.place('hand_R', b);
		expect(bHandR.y).toBeLessThan(1.15);
		expect(bHandR.x).toBeLessThan(sHandR.x - 0.18);

		// Bone lengths preserved exactly.
		const sThigh = length(
			sub(rig.stance.place('lower_leg_L', s), rig.stance.place('upper_leg_L', s))
		);
		const sShin = length(sub(sFootL, rig.stance.place('lower_leg_L', s)));
		const sUpperArm = length(
			sub(rig.stance.place('lower_arm_R', s), rig.stance.place('upper_arm_R', s))
		);
		expect(
			length(sub(rig.stance.place('lower_leg_L', b), rig.stance.place('upper_leg_L', b)))
		).toBeCloseTo(sThigh, 3);
		expect(length(sub(bFootL, rig.stance.place('lower_leg_L', b)))).toBeCloseTo(sShin, 3);
		expect(
			length(sub(rig.stance.place('lower_arm_R', b), rig.stance.place('upper_arm_R', b)))
		).toBeCloseTo(sUpperArm, 3);

		// Mirrored gun side (right-hand weapon): right shoulder leads forward, left arm low and out.
		const rShL = rightGunRig.stance.place('upper_arm_L', b);
		const rShR = rightGunRig.stance.place('upper_arm_R', b);
		const rHandL = rightGunRig.stance.place('hand_L', b);
		const rStandHandL = rightGunRig.stance.place('hand_L', s);
		expect(rShR.z).toBeGreaterThan(rShL.z + 0.18);
		expect(rHandL.x).toBeGreaterThan(rStandHandL.x + 0.18);
	});

	it('holds the braced stance through single shots and bursts, eases back on stop, and never interrupts movement', () => {
		const pilot = { pitch: 0, stride: 0, gait: 0 };
		const look = createArmourLook();
		let clock = 0;
		const step = (drive: Drive) => {
			clock += TICK;
			return look(drive, pilot, clock)!.stance!;
		};
		for (let i = 0; i < 30; i++) step(armouredDrive());

		// Single shot: fires once (gunIdleMs starts at 0 and climbs past HOLD.gun = 900 ms).
		let peakAim = 0;
		let peakBrace = 0;
		let prevBrace = 0;
		for (let ms = 0; ms < 1700; ms += TICK) {
			const base = createArmour();
			const stance = step(
				armouredDrive(
					{},
					{ gun: { ...base.gun, gunIdleMs: ms, fired: ms < 50 ? 1 : 0, waitMs: ms < 50 ? 50 : 0 } }
				)
			);
			const cur = stance.brace ?? 0;
			expect(Math.abs(cur - prevBrace), `single shot step at ${ms.toFixed(0)}ms`).toBeLessThan(
				0.25
			);
			prevBrace = cur;
			peakAim = Math.max(peakAim, stance.aim);
			peakBrace = Math.max(peakBrace, cur);
		}
		expect(peakAim).toBeGreaterThan(0.95);
		expect(peakBrace).toBeGreaterThan(0.95);
		// Eased cleanly back to standing once firing stopped.
		expect(prevBrace).toBeLessThan(0.05);

		// Sustained burst: 10 shots 100 ms apart stays held solidly above 0.95 with zero dip between shots.
		let minBurstBrace = 1;
		for (let i = 0; i < 60; i++) {
			const idle = (i % 6) * TICK;
			const base = createArmour();
			const stance = step(
				armouredDrive(
					{},
					{
						gun: {
							...base.gun,
							gunIdleMs: idle,
							fired: i % 6 === 0 ? 1 : 0,
							waitMs: i % 6 === 0 ? 100 : 0
						}
					}
				)
			);
			if (i >= 20) minBurstBrace = Math.min(minBurstBrace, stance.brace ?? 0);
		}
		expect(minBurstBrace).toBeGreaterThan(0.95);

		// Moving while firing: legs stride smoothly without staying locked at wide stationary foot offsets.
		const stillFootL = rig.stance.place('foot_L', { ...STANDING, aim: 1, brace: 1 });
		const runFootL0 = rig.stance.place('foot_L', {
			...STANDING,
			aim: 1,
			brace: 1,
			ahead: 10,
			pace: 2.4,
			stride: 0
		});
		const runFootL1 = rig.stance.place('foot_L', {
			...STANDING,
			aim: 1,
			brace: 1,
			ahead: 10,
			pace: 2.4,
			stride: 0.5
		});
		expect(Math.abs(runFootL0.x)).toBeLessThan(Math.abs(stillFootL.x) - 0.12);
		expect(length(sub(runFootL1, runFootL0))).toBeGreaterThan(0.2);
	});

	it('blends smoothly when firing on landing from a jump into the braced stance', () => {
		const pilot = { pitch: 0, stride: 0, gait: 0 };
		const look = createArmourLook();
		let clock = 0;
		const step = (drive: Drive) => {
			clock += TICK;
			return look(drive, pilot, clock)!.stance!;
		};
		for (let i = 0; i < 30; i++) step(armouredDrive());

		const { airFrames, groundFrames, landed } = simulateJump(0, 55);
		const firing = (d: Drive): Drive => ({
			...d,
			armour: {
				...d.armour!,
				gun: { ...d.armour!.gun, gunIdleMs: 0, fired: 1, waitMs: 60 }
			}
		});

		let prevFootL = rig.stance.place('foot_L', STANDING);
		let prevFootR = rig.stance.place('foot_R', STANDING);
		// Jump without firing, then start firing right before and through touchdown.
		for (let i = 0; i < airFrames.length; i++) {
			const d = i >= airFrames.length - 5 ? firing(airFrames[i]!) : airFrames[i]!;
			const stance = step(d);
			prevFootL = rig.stance.place('foot_L', stance);
			prevFootR = rig.stance.place('foot_R', stance);
		}

		look.landed(landed);
		const standHips = rig.stance.place('hips', STANDING);
		const braceHips = rig.stance.place('hips', { ...STANDING, aim: 1, brace: 1 });
		let lowestHipY = Infinity;
		let settledStance: StancePose = STANDING;
		for (let g = 0; g < groundFrames.length; g++) {
			const stance = step(firing(groundFrames[g]!));
			settledStance = stance;
			const footL = rig.stance.place('foot_L', stance);
			const footR = rig.stance.place('foot_R', stance);
			const hips = rig.stance.place('hips', stance);
			expect(length(sub(footL, prevFootL)), `fire-land f${g} foot_L`).toBeLessThan(0.14);
			expect(length(sub(footR, prevFootR)), `fire-land f${g} foot_R`).toBeLessThan(0.15);
			prevFootL = footL;
			prevFootR = footR;
			lowestHipY = Math.min(lowestHipY, hips.y);
		}

		// Absorbs landing deeper than the braced firing crouch, then settles into the wide braced stance (not upright).
		expect(lowestHipY).toBeLessThan(braceHips.y - 0.03);
		expect(rig.stance.place('hips', settledStance).y).toBeCloseTo(braceHips.y, 2);
		expect(rig.stance.place('hips', settledStance).y).toBeLessThan(standHips.y - 0.08);
		const settledSpan =
			rig.stance.place('foot_L', settledStance).x - rig.stance.place('foot_R', settledStance).x;
		expect(settledSpan).toBeGreaterThan(0.75);
	});
});
