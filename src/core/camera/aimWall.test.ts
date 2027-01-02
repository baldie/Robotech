/**
 * Camera pull-in never bends aim (#4578): with a wall behind, beside or touching,
 * on foot, in Cyclone armour (grounded or mid-jump), and in Guardian or Battloid,
 * rounds land on what the reticle covers; and a jolt in Fighter moves the view
 * by the same angle pulled in as in the open.
 */
import { describe, expect, it } from 'vitest';
import { box, rayBox, type Box } from '../collision/proxy';
import { shakeView } from '../collision/shake';
import { ARMOUR } from '../drive/armour';
import { streetView, gunAim } from '../guardian/view';
import { aimRay, type AimPoint } from '../gun/aim';
import { aimAt } from '../gun/gun';
import { STEP_MS } from '../loop';
import { add, approach, dot, length, scale, sub, type Vec3 } from '../math';
import { BLASTER, traceBlaster, type BlasterTuning } from '../onfoot/blaster';
import { footCamera, SHOULDER } from '../onfoot/camera';
import { createPilot, lookFrom, PILOT, type PilotTuning } from '../onfoot/pilot';
import { citySim } from '../city/simCity';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { STAND_STILL } from '../onfoot/pilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput } from '../run';
import { boxOccluders } from '../world/occlusion';
import { boxCaster, chaseCamera, clipBoom } from './chase';
import { cityHold, HOLD_CLEARANCE, holdVolume, keepInHull } from './hull';
import { CITY } from '../city/layout';

const unit = (v: Vec3): Vec3 => {
	const n = length(v) || 1;
	return { x: v.x / n, y: v.y / n, z: v.z / n };
};

/** Degrees between two directions. */
const angleDeg = (a: Vec3, b: Vec3): number =>
	(Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) * 180) / Math.PI;

/** Where the ray from `origin` along unit `dir` first meets one of `boxes` (m), up to `max`. */
function firstRayHit(boxes: readonly Box[], origin: Vec3, dir: Vec3, max: number): Vec3 {
	let best = max;
	for (const b of boxes) {
		const d = rayBox(b, origin, dir, best);
		if (d !== null && d > 1e-6) best = d;
	}
	return add(origin, scale(dir, best));
}

/** Perpendicular distance from point `p` to the ray `(origin, unitDir)`. */
function rayMiss(origin: Vec3, unitDir: Vec3, p: Vec3): number {
	const v = sub(p, origin);
	const along = dot(v, unitDir);
	return length(sub(v, scale(unitDir, along)));
}

const worldOf = (boxes: readonly Box[]) => ({
	near: (x: number, z: number, reach: number, y0: number, y1: number) =>
		boxes.filter(
			(b) =>
				Math.abs(b.center.x - x) <= b.half.x + reach &&
				Math.abs(b.center.z - z) <= b.half.z + reach &&
				b.center.y + b.half.y >= y0 &&
				b.center.y - b.half.y <= y1
		)
});

describe('on foot and in Cyclone armour: shots land on what the mark covers (#4578)', () => {
	const suits: readonly {
		readonly name: string;
		readonly tuning: PilotTuning;
		readonly blaster: BlasterTuning;
	}[] = [
		{ name: 'on foot', tuning: PILOT, blaster: BLASTER },
		{ name: 'in armour', tuning: ARMOUR.legs, blaster: ARMOUR.gun as BlasterTuning }
	];

	for (const { name, tuning, blaster } of suits) {
		describe(name, () => {
			const pilot = { ...createPilot({ x: 0, y: 0, z: 0 }, 0), pitch: 0 };
			const { dir } = lookFrom(pilot, tuning);
			const walls: readonly { readonly label: string; readonly wall: Box }[] = [
				// Wall 1 m behind the pilot.
				{ label: 'wall behind', wall: box({ x: 0, y: 4, z: -2 }, { x: 20, y: 6, z: 1 }) },
				// Wall 0.2 m past the body's right side, cutting across the shoulder boom.
				{
					label: 'wall beside',
					wall: box({ x: tuning.radius + 0.2 + 1, y: 4, z: -4 }, { x: 1, y: 6, z: 6 })
				},
				// Wall touching the pilot's back.
				{
					label: 'wall touching behind',
					wall: box({ x: 0, y: 4, z: -tuning.radius - 1 }, { x: 20, y: 6, z: 1 })
				},
				// Wall touching the pilot's right side.
				{
					label: 'wall touching beside',
					wall: box({ x: tuning.radius + 1, y: 4, z: -4 }, { x: 1, y: 6, z: 6 })
				}
			];

			for (const { label, wall } of walls) {
				for (const [distLabel, dist] of [
					['near', 4],
					['far', 30]
				] as const) {
					it(`${label} (${distLabel}, ${dist} m): shot lands under the mark with no view swing`, () => {
						const target = box({ x: 0, y: 4, z: dist + 0.5 }, { x: 40, y: 20, z: 0.5 });
						const boxes = [wall, target];
						const view = footCamera(pilot, null, 0, tuning, boxes);
						const viewDir = unit(sub(view.target, view.eye));
						const mark = firstRayHit(boxes, view.eye, viewDir, blaster.range);
						const shot = traceBlaster(pilot, tuning, worldOf(boxes), null, null, [], 1, blaster);
						expect(length(sub(shot.to, mark))).toBeLessThan(0.05);
						expect(angleDeg(viewDir, dir)).toBeLessThan(0.05);
					});
				}
			}

			it('in the open: shot lands along the unclipped shoulder line as before', () => {
				const target = box({ x: 0, y: 4, z: 30.5 }, { x: 40, y: 20, z: 0.5 });
				const boxes = [target];
				const view = footCamera(pilot, null, 0, tuning, boxes);
				const shot = traceBlaster(pilot, tuning, worldOf(boxes), null, null, [], 1, blaster);
				expect(shot.to.x).toBeCloseTo(SHOULDER.right, 3);
				expect(shot.to.y).toBeCloseTo(lookFrom(pilot, tuning).head.y + SHOULDER.up, 3);
				expect(shot.to.z).toBeCloseTo(30, 3);
				expect(shot.to.x).toBeCloseTo(view.eye.x, 3);
				expect(shot.to.y).toBeCloseTo(view.eye.y, 3);
			});
		});
	}
});

describe('Cyclone armour in a full jump: shots land on the mark from level to 45 deg up (#4578)', () => {
	const SEARCH = '?biome=earth&cityseed=5';
	const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
	const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
	const rules = buildCityRules(data, code, { sim });
	const STILL = hands();
	const CHANGE = Math.ceil(ARMOUR.changeMs / STEP_MS) + 2;

	function play(run: Run, ticks: number, input: RunInput): Run {
		for (let t = 0; t < ticks; t++) run = stepRun(run, input, rules).run;
		return run;
	}

	function standingArmour(): Run {
		const base = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		const bike = base.cars![0]!;
		const mounted = play(placePilot(base, rules, { x: bike.x, y: 0, z: bike.z - 0.9 }, 0), 1, use);
		const onStreet: Run = {
			...mounted,
			drive: { ...mounted.drive!, x: -40, z: 0, heading: Math.PI / 2, vx: 0, vz: 0 },
			foot: { ...mounted.foot!, yaw: Math.PI / 2, facing: Math.PI / 2, pitch: 0 },
			tank: { level: 10, max: 10 },
			scouts: []
		};
		const up = play(play(onStreet, 1, hands({ transform: () => true })), CHANGE, STILL);
		expect(up.drive?.armour?.k).toBe(1);
		return up;
	}

	it('aiming 0, 15, 30 and 45 degrees up mid-jump, the camera is not lifted and shots match the mark', () => {
		let run = standingArmour();
		let aloft = 0;
		const jumpStart = hands({ foot: () => ({ ...STAND_STILL, jump: true, up: true }) });
		const jumpHold = hands({ foot: () => ({ ...STAND_STILL, up: true }) });
		for (let t = 0; t < 34; t++) {
			run = stepRun(run, t === 0 ? jumpStart : jumpHold, rules).run;
			aloft = approach(aloft, run.drive!.air ? 1 : 0, STEP_MS, run.drive!.air ? 0.3 : 0.2);
		}
		// High in the air during a full jump, camera eased back.
		expect(run.drive!.air).toBe(true);
		expect(run.foot!.grounded).toBe(false);
		expect(run.foot!.position.y).toBeGreaterThan(6);
		expect(aloft).toBeGreaterThan(0.8);

		const further = aloft * SHOULDER.aloft;
		for (const deg of [0, 15, 30, 45]) {
			const pitch = (deg * Math.PI) / 180;
			const aimed: Run = { ...run, foot: { ...run.foot!, pitch } };
			const p = aimed.foot!.position;
			const { dir } = lookFrom(aimed.foot!, ARMOUR.legs);
			const near = rules.foot!.world.near(p.x, p.z, 12, p.y - 10, p.y + 12);
			const view = footCamera(aimed.foot!, null, 0, ARMOUR.legs, near, [], further);
			const viewDir = unit(sub(view.target, view.eye));
			const step = stepRun(aimed, hands({ fire: () => true }), rules);
			const shot = step.armour?.shot;
			expect(shot, `pitch ${deg}° fired`).toBeDefined();
			// The round lands on the screen-center line of the jumping camera.
			const afterFoot = step.run.foot!;
			const afterNear = rules.foot!.world.near(
				afterFoot.position.x,
				afterFoot.position.z,
				12,
				afterFoot.position.y - 10,
				afterFoot.position.y + 12
			);
			const afterAloft = approach(
				aloft,
				step.run.drive!.air ? 1 : 0,
				STEP_MS,
				step.run.drive!.air ? 0.3 : 0.2
			);
			const afterView = footCamera(
				afterFoot,
				null,
				0,
				ARMOUR.legs,
				afterNear,
				[],
				afterAloft * SHOULDER.aloft
			);
			const afterDir = unit(sub(afterView.target, afterView.eye));
			expect(rayMiss(afterView.eye, afterDir, shot!.to), `pitch ${deg}°`).toBeLessThan(0.05);
			// No bogus floor clamp lifting the camera when mid-air.
			expect(angleDeg(viewDir, dir), `pitch ${deg}°`).toBeLessThan(0.05);
		}
	});

	it('mid-jump with a wall behind the longer boom, traceBlaster matches footCamera', () => {
		const pilot = {
			...createPilot({ x: 0, y: 10, z: 0 }, 0),
			grounded: false,
			pitch: (45 * Math.PI) / 180
		};
		const ground = box({ x: 0, y: -2.5, z: 0 }, { x: 200, y: 2.5, z: 200 });
		// A wall 4 m behind the pilot: clear of the 3.2 m grounded boom, hit by the 7.2 m jump boom.
		const behind = box({ x: 0, y: 10, z: -5 }, { x: 20, y: 20, z: 1 });
		const target = box({ x: 0, y: 30, z: 28.5 }, { x: 40, y: 40, z: 0.5 });
		const boxes = [ground, behind, target];
		const view = footCamera(pilot, null, 0, ARMOUR.legs, boxes, [], SHOULDER.aloft);
		const viewDir = unit(sub(view.target, view.eye));
		const mark = firstRayHit(boxes, view.eye, viewDir, ARMOUR.gun.range);
		// Mid-jump camera was pulled in by `behind` (which a 3.2 m grounded boom wouldn't reach).
		expect(view.eye.z).toBeGreaterThan(-4);
		// No bogus lift from y=10 floor clamp.
		expect(angleDeg(viewDir, lookFrom(pilot, ARMOUR.legs).dir)).toBeLessThan(0.05);
		expect(mark.z).toBeCloseTo(28, 2);
		const shot = traceBlaster(
			pilot,
			ARMOUR.legs,
			worldOf(boxes),
			null,
			null,
			[],
			1,
			ARMOUR.gun as BlasterTuning,
			[],
			undefined,
			SHOULDER.aloft
		);
		expect(length(sub(shot.to, mark))).toBeLessThan(0.05);
	});
});

describe('Guardian and Battloid: clipBoom keeps aim on the mark with no view swing (#4578)', () => {
	const pose = {
		position: { x: 0, y: 11.4, z: 0 },
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		speed: 0
	};
	const chase = chaseCamera(pose, null, 16, 0.2);

	for (const [name, stand] of [
		['Guardian', 0],
		['Battloid', 1]
	] as const) {
		describe(name, () => {
			const seat = streetView(chase, pose, 1, stand, 0);
			const walls: readonly { readonly label: string; readonly wall: Box }[] = [
				// Wall 8 m behind the craft.
				{ label: 'wall behind', wall: box({ x: 0, y: 20, z: -10 }, { x: 40, y: 30, z: 2 }) },
				// Wall 3 m right of the craft (cuts Battloid's 5.5 m shoulder boom).
				{ label: 'wall beside', wall: box({ x: 5, y: 20, z: -10 }, { x: 2, y: 30, z: 12 }) },
				// Wall touching behind the craft (4 m from pivot).
				{ label: 'wall touching', wall: box({ x: 0, y: 20, z: -6 }, { x: 40, y: 30, z: 2 }) }
			];
			const reticles: readonly AimPoint[] = [
				{ x: 0, y: 0 },
				{ x: -0.15, y: 0.1 }
			];

			for (const { label, wall } of walls) {
				for (const [distLabel, dist] of [
					['near', 25],
					['far', 100]
				] as const) {
					it(`${label} (${distLabel}, ${dist} m): zero view swing and shots land on the mark`, () => {
						const targetWall = box({ x: 0, y: 20, z: dist + 1 }, { x: 120, y: 80, z: 1 });
						const clipped = clipBoom(seat, pose.position, boxCaster([wall]), null, 16);
						const seatDir = sub(seat.target, seat.eye);
						const clipDir = sub(clipped.view.target, clipped.view.eye);
						const allBoxes = [wall, targetWall];
						for (const reticle of reticles) {
							const markRay = aimRay(clipped.view.eye, clipped.view.target, reticle);
							const mark = firstRayHit(allBoxes, markRay.origin, markRay.direction, 900);
							const shot = aimAt(gunAim(pose, stand, reticle, 0), {
								occluders: boxOccluders(allBoxes),
								target: null
							});
							expect(shot.lands).toBe('world');
							// Parallel rays separated only by boom margin difference (~0.3 m max).
							expect(length(sub(shot.to, mark))).toBeLessThan(0.4);
						}
						// Zero view swing when pulled in.
						expect(angleDeg(clipDir, seatDir)).toBeLessThan(0.01);
					});
				}
			}

			it('in the open: clipBoom returns the seat untouched and shots match exactly', () => {
				const clipped = clipBoom(seat, pose.position, () => null, null, 16);
				expect(clipped.view).toBe(seat);
				const targetWall = box({ x: 0, y: 20, z: 101 }, { x: 120, y: 80, z: 1 });
				const markRay = aimRay(seat.eye, seat.target, { x: 0, y: 0 });
				const mark = firstRayHit([targetWall], markRay.origin, markRay.direction, 900);
				const shot = aimAt(gunAim(pose, stand, { x: 0, y: 0 }, 0), {
					occluders: boxOccluders([targetWall]),
					target: null
				});
				expect(length(sub(shot.to, mark))).toBeLessThan(1e-4);
			});
		});
	}

	it('clipBoom sets pivot to the craft so keepInHull never marches from a shifted target', () => {
		const hold = holdVolume(cityHold());
		const c = HOLD_CLEARANCE.craft;
		// Craft inside the hold near the +z wall, facing +z (toward the wall).
		const nearWall = {
			position: { x: 0, y: 20, z: CITY.z1 - 10 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			speed: 0
		};
		const seat = chaseCamera(nearWall, null, 16, 0.2);
		// A wall behind pulls the eye forward ~25 m, shifting target +25 m past CITY.z1 (outside the hold!).
		const behind = box({ x: 0, y: 20, z: nearWall.position.z - 8 }, { x: 40, y: 30, z: 2 });
		const clipped = clipBoom(seat, nearWall.position, boxCaster([behind]), null, 16);
		expect(clipped.view.target.z).toBeGreaterThan(CITY.z1);
		expect(clipped.view.pivot).toEqual(nearWall.position);
		// If keepInHull runs when eye is also close to a wall, it marches from pivot (inside the hold).
		const pushedEye = { ...clipped.view, eye: { ...clipped.view.eye, z: CITY.z1 + 5 } };
		const kept = keepInHull(pushedEye, hold, c);
		expect(hold.depth(kept.eye)).toBeGreaterThanOrEqual(c - 1e-6);
		expect(kept.eye.z).toBeLessThan(CITY.z1);
	});
});

describe('Fighter: a jolt with the camera pulled in moves the view by the same angle as in the open (#4578)', () => {
	it('no 10x whip when bumping a building with the boom squeezed in close', () => {
		const pose = {
			position: { x: 0, y: 30, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			speed: 100
		};
		const seat = chaseCamera(pose, null, 16, 0.2);
		const shaken = shakeView({ amplitude: 3.5, time: 17 }, seat);
		const openWhip = angleDeg(sub(shaken.target, shaken.eye), sub(seat.target, seat.eye));
		expect(openWhip).toBeGreaterThan(1);
		expect(openWhip).toBeLessThan(10);

		// A wall right behind the fighter squeezes the boom to its 3 m nearest reach.
		const tightWall = box({ x: 0, y: 30, z: -5 }, { x: 40, y: 40, z: 1 });
		const clipped = clipBoom(shaken, pose.position, boxCaster([tightWall]), null, 16);
		const pulledWhip = angleDeg(
			sub(clipped.view.target, clipped.view.eye),
			sub(seat.target, seat.eye)
		);
		expect(pulledWhip).toBeCloseTo(openWhip, 5);
	});
});
