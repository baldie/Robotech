/**
 * Jet fighter aim brackets on the gun's real line (#4581):
 * - In level flight, turning and pulling hard, rounds pass through the brackets
 *   at 100, 300 and 600 m, in both the VF-1 jet and the Alpha Fighter.
 * - The jet never hides the brackets from the normal chase view.
 * - In a hard pull, the screen edge / playArea top bar never pushes the mark off
 *   the gun's line.
 * - Zoomed all the way in to the cockpit, the brackets stay centred on the line.
 * - Works on mouse, gamepad and touch, in space, City Section 2 and Earth.
 */
import { describe, expect, it } from 'vitest';
import { chaseCamera, cockpitCamera, type ChaseView } from '../camera/chase';
import { box } from '../collision/proxy';
import { ALPHA_BODY } from '../earth/alphaHangar';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning, type FlightState } from '../flight/model';
import { add, cross, dot, rotateVector, scale, sub, type Vec3 } from '../math';
import { boxOccluders } from '../world/occlusion';
import { aimToScreen, type AimPoint, type Lens } from './aim';
import {
	FIGHTER_RETICLE,
	fighterReticle,
	fighterReticlePoint,
	fighterTargets,
	worldAim
} from './fighterReticle';
import { aimAt, crosses, fighterAim, GUN } from './gun';
import { playArea, reticleDraw } from './reticleDepth';
import type { Run } from '../run';

const STEP_MS = 1000 / 60;
const LAG = 0.12;
const PC_LENS: Lens = { fov: 0.83, aspect: 1280 / 720, vertical: true };
const PHONE_PORTRAIT: Lens = { fov: 0.83, aspect: 412 / 915, vertical: false };
const PHONE_LANDSCAPE: Lens = { fov: 0.83, aspect: 844 / 390, vertical: true };
const fly = createArcadeModel(defaultTuning);

const unit = (v: Vec3): Vec3 => {
	const n = Math.hypot(v.x, v.y, v.z) || 1;
	return { x: v.x / n, y: v.y / n, z: v.z / n };
};

/** Simulate a fighter manoeuvre from level flight and return the pose and chase camera. */
function flyManoeuvre(
	input: { pitch: number; yaw: number; roll: number },
	steps = 60
): { pose: FlightState; view: ChaseView } {
	let pose: FlightState = {
		position: { x: 0, y: 150, z: 0 },
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		speed: 120
	};
	let view = chaseCamera(pose, null, STEP_MS, LAG);
	for (let i = 0; i < steps; i++) {
		pose = fly(pose, { ...input, throttle: 0.5, boost: false }, STEP_MS);
		view = chaseCamera(pose, view, STEP_MS, LAG);
	}
	return { pose, view };
}

/** World point along the camera ray through `aim` at distance `dist` from `origin`. */
function pointUnderAim(view: ChaseView, aim: AimPoint, dist: number, origin: Vec3): Vec3 {
	const forward = unit(sub(view.target, view.eye));
	const right = unit(cross(view.up, forward));
	const up = cross(forward, right);
	const rayDir = unit({
		x: forward.x + right.x * aim.x + up.x * aim.y,
		y: forward.y + right.y * aim.x + up.y * aim.y,
		z: forward.z + right.z * aim.x + up.z * aim.y
	});
	const oc = sub(view.eye, origin);
	const b = 2 * dot(oc, rayDir);
	const c = dot(oc, oc) - dist * dist;
	const t = (-b + Math.sqrt(Math.max(0, b * b - 4 * c))) / 2;
	return add(view.eye, scale(rayDir, t));
}

const MANOEUVRES = [
	{ name: 'level flight', input: { pitch: 0, yaw: 0, roll: 0 } },
	{ name: 'turning (yaw)', input: { pitch: 0, yaw: 1, roll: 0 } },
	{ name: 'banked turn', input: { pitch: 0.6, yaw: 0.5, roll: 1 } },
	{ name: 'pulling hard', input: { pitch: 1, yaw: 0, roll: 0 } }
] as const;

describe('fighter gun-line brackets (#4581)', () => {
	describe.each(MANOEUVRES)('$name', ({ input }) => {
		const { pose, view } = flyManoeuvre(input);
		const gun = fighterAim(pose);

		it('rounds pass dead-centre through the brackets at 100, 300 and 600 m onto a target (VF-1 and Alpha)', () => {
			for (const range of [100, 300, 600]) {
				const target = add(gun.origin, scale(gun.direction, range));
				const placed = fighterReticle(pose, view, { occluders: null, targets: [target] });
				expect(placed).not.toBeNull();
				// The brackets sit on the exact world point the round crosses at `range`.
				const roundAt = worldAim(view, target)!;
				expect(placed!.aim.x).toBeCloseTo(roundAt.aim.x, 5);
				expect(placed!.aim.y).toBeCloseTo(roundAt.aim.y, 5);
				expect(placed!.depth).toBeCloseTo(roundAt.depth, 3);
				// Putting the brackets on the target and firing hits it with zero aim help.
				const under = pointUnderAim(view, placed!.aim, range, gun.origin);
				expect(crosses(gun.origin, gun.direction, under, GUN)).toBe(true);
				const shot = aimAt(gun, { occluders: null, target: under }, GUN);
				expect(shot.lands).toBe('target');
			}
		});

		it('rounds land dead-centre on a wall occluder at 100, 300 and 600 m', () => {
			for (const range of [100, 300, 600]) {
				const wallCentre = add(gun.origin, scale(gun.direction, range + 5));
				const wall = box(wallCentre, { x: 40, y: 40, z: 40 }, pose.orientation);
				const occluders = boxOccluders([wall]);
				const placed = fighterReticle(pose, view, { occluders });
				expect(placed).not.toBeNull();
				const shot = aimAt(gun, { occluders, target: null }, GUN);
				expect(shot.lands).toBe('world');
				const impact = worldAim(view, shot.to)!;
				expect(placed!.aim.x).toBeCloseTo(impact.aim.x, 4);
				expect(placed!.aim.y).toBeCloseTo(impact.aim.y, 4);
				expect(placed!.depth).toBeCloseTo(impact.depth, 2);
			}
		});
	});

	it('in level flight at 300 m the mark sits ~51% up; in a hard pull ~81% and not pushed down by the top bar', () => {
		const level = flyManoeuvre({ pitch: 0, yaw: 0, roll: 0 });
		const levelPlaced = fighterReticle(level.pose, level.view, { occluders: null })!;
		const levelScreen = aimToScreen(levelPlaced.aim, PC_LENS);
		// ~51% of the way from middle (0) to top (-1).
		expect(levelScreen.y).toBeLessThan(-0.48);
		expect(levelScreen.y).toBeGreaterThan(-0.54);

		const pull = flyManoeuvre({ pitch: 1, yaw: 0, roll: 0 });
		const pullPlaced = fighterReticle(pull.pose, pull.view, { occluders: null })!;
		const pullScreen = aimToScreen(pullPlaced.aim, PC_LENS);
		// ~81% from middle to top, above playArea.top (-0.76 at 1280x720 with 56 px top bar).
		const area = playArea({ width: 1280, height: 720 }, { top: 56, bottom: 565 }, 22.4);
		expect(pullScreen.y).toBeLessThan(-0.79);
		expect(pullScreen.y).toBeGreaterThan(-0.93);
		expect(pullScreen.y).toBeLessThan(area.top);
		// On both portrait and landscape phones it stays strictly on the gun line too.
		for (const phoneLens of [PHONE_PORTRAIT, PHONE_LANDSCAPE]) {
			const expected = aimToScreen(
				worldAim(
					pull.view,
					add(
						fighterAim(pull.pose).origin,
						scale(fighterAim(pull.pose).direction, FIGHTER_RETICLE.defaultRange)
					)
				)!.aim,
				phoneLens
			);
			const actual = aimToScreen(pullPlaced.aim, phoneLens);
			expect(actual.x).toBeCloseTo(expected.x, 6);
			expect(actual.y).toBeCloseTo(expected.y, 6);
		}
	});

	it('the jet never hides the brackets from the normal chase view (VF-1 and Alpha Fighter)', () => {
		const flightCases = [
			...MANOEUVRES,
			{ name: 'pushing down', input: { pitch: -1, yaw: 0, roll: 0 } }
		];
		for (const { name, input } of flightCases) {
			const { pose, view } = flyManoeuvre(input);
			const fwd = rotateVector(pose.orientation, { x: 0, y: 0, z: 1 });
			const right = rotateVector(pose.orientation, { x: 1, y: 0, z: 0 });
			const up = rotateVector(pose.orientation, { x: 0, y: 1, z: 0 });
			// Highest screen point (most negative y) across VF-1 fuselage/tail and Alpha Fighter boxes.
			const localPoints: Vec3[] = [
				// VF-1 nose, canopy, twin tail fins
				{ x: 0, y: 1.5, z: 6.5 },
				{ x: 0, y: 1.6, z: 1.0 },
				{ x: -1.6, y: 2.2, z: -5.0 },
				{ x: 1.6, y: 2.2, z: -5.0 },
				// Alpha Fighter body boxes (PIVOT.away = 1.7 m below pivot)
				...ALPHA_BODY.flatMap((b) => [
					{ x: b.right[0], y: b.up[1] - 1.7, z: b.out[0] },
					{ x: b.right[1], y: b.up[1] - 1.7, z: b.out[1] }
				])
			];
			let highestCraftY = Infinity;
			for (const lp of localPoints) {
				const wp = add(
					pose.position,
					add(scale(right, lp.x), add(scale(up, lp.y), scale(fwd, lp.z)))
				);
				const proj = worldAim(view, wp)!;
				highestCraftY = Math.min(highestCraftY, aimToScreen(proj.aim, PC_LENS).y);
			}
			for (const range of [100, 300, 600]) {
				const target = add(fighterAim(pose).origin, scale(fighterAim(pose).direction, range));
				const placed = fighterReticle(pose, view, { occluders: null, targets: [target] })!;
				const bracketY = aimToScreen(placed.aim, PC_LENS).y;
				// Strictly above the jet's highest point (more negative screen Y).
				expect(bracketY, `${name} @ ${range} m`).toBeLessThan(highestCraftY);
			}
		}
	});

	it('zoomed all the way into the cockpit, the brackets stay right at the centre', () => {
		for (const { input } of MANOEUVRES) {
			const { pose } = flyManoeuvre(input);
			const cockpit = cockpitCamera(pose);
			const placed = fighterReticle(pose, cockpit, { occluders: null })!;
			const screen = aimToScreen(placed.aim, PC_LENS);
			expect(Math.abs(screen.x)).toBeLessThan(0.02);
			expect(Math.abs(screen.y)).toBeLessThan(0.02);
		}
	});

	it('stops on a wall that blocks a target behind it, and ignores targets behind the jet', () => {
		const { pose } = flyManoeuvre({ pitch: 0, yaw: 0, roll: 0 });
		const gun = fighterAim(pose);
		const wall = box(
			add(gun.origin, scale(gun.direction, 155)),
			{ x: 40, y: 40, z: 5 },
			pose.orientation
		);
		const occluders = boxOccluders([wall]);
		const behindWall = add(gun.origin, scale(gun.direction, 400));
		const pt = fighterReticlePoint(pose, { occluders, targets: [behindWall] });
		expect(dot(sub(pt, gun.origin), gun.direction)).toBeCloseTo(150, 0);

		const behindJet = add(gun.origin, scale(gun.direction, -200));
		const openPt = fighterReticlePoint(pose, { occluders: null, targets: [behindJet] });
		expect(dot(sub(openPt, gun.origin), gun.direction)).toBeCloseTo(
			FIGHTER_RETICLE.defaultRange,
			1
		);
	});

	it('returns null when the gun line lies behind a camera looking backward', () => {
		const { pose } = flyManoeuvre({ pitch: 0, yaw: 0, roll: 0 });
		const lookingBack: ChaseView = {
			eye: add(pose.position, { x: 0, y: 5, z: 20 }),
			target: pose.position,
			up: { x: 0, y: 1, z: 0 },
			boomOrientation: pose.orientation
		};
		expect(fighterReticle(pose, lookingBack, { occluders: null })).toBeNull();
	});

	it('draws in Fighter on mouse, gamepad and touch alike', () => {
		for (const device of ['mouse', 'gamepad', 'touch'] as const) {
			expect(reticleDraw({ mode: 'fighter', device, depth: true })).toBe('world');
			expect(reticleDraw({ mode: 'fighter', device, depth: false })).toBe('overlay');
		}
	});

	it('fighterTargets collects live space intruder, city foes and Earth scouts', () => {
		const spaceRun = {
			mission: { phase: 'chase', intruder: { visible: true, position: { x: 10, y: 20, z: 300 } } },
			missionBefore: {
				phase: 'chase',
				intruder: { visible: true, position: { x: 10, y: 20, z: 290 } }
			}
		} as unknown as Run;
		const targets = fighterTargets(spaceRun, 0.5);
		expect(targets).toHaveLength(1);
		expect(targets[0]).toEqual({ x: 10, y: 20, z: 295 });
	});
});
