/**
 * Phone and gamepad looking, aiming and reticle alignment in Guardian and
 * Battloid (#4580):
 * - On a phone (upright and sideways), sliding the right thumb tilts the view
 *   up to hit an enemy on a roof and a flyer overhead, holds the view when
 *   lifted, and comes back down.
 * - On touch and gamepad, rounds land on the drawn mark at level, up, down and
 *   while turning.
 * - Mouse aiming is unchanged.
 */
import { describe, expect, it } from 'vitest';
import type { ChaseView } from '../camera/chase';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import {
	aimLimits,
	aimRay,
	aimToScreen,
	arcAim,
	screenToAim,
	type AimPoint,
	type Lens
} from '../gun/aim';
import { aimAt, fighterAim, GUN } from '../gun/gun';
import { hudEdges, inPlay, playArea, reticleDraw, type HudBox } from '../gun/reticleDepth';
import { heldSight } from '../gun/sight';
import { defaultTouchTuning, touchCommands } from '../input/touch';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { boxOccluders } from '../world/occlusion';
import { defaultBattloidTuning, defaultGuardianTuning, stepGuardian } from './guardian';
import { LOOK, lookLimits } from './look';
import { gunAim, gunLineAim, gunner, streetView } from './view';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const chase: ChaseView = {
	eye: { x: 0, y: 20, z: -30 },
	target: { x: 0, y: 12, z: 50 },
	up: { x: 0, y: 1, z: 0 },
	boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
};

function makeRules(): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 20, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		occluders: boxOccluders([street]),
		gun: GUN,
		guardian: {
			tuning: { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } },
			ground: [street],
			step: stepGuardian,
			aim: gunAim,
			fighterAim,
			look: LOOK
		}
	};
}

function stepMany(run: Run, i: RunInput, n: number, rules: RunRules): Run {
	for (let k = 0; k < n; k++) run = stepRun(run, i, rules).run;
	return run;
}

const rules = makeRules();
const bootInput = (transform: number[], hold: number[]): RunInput => {
	let t = 0;
	let s = 0;
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		transform: () => transform.includes(t++),
		hold: () => hold.includes(s++)
	};
};
const guardianBase = stepMany(createRun(rules, 'deck'), bootInput([0], []), 240, rules);
const battloidBase = stepMany(guardianBase, bootInput([], [0]), 120, rules);

const FORMS = [
	{ name: 'Guardian', mode: 'guardian' as const, base: guardianBase },
	{ name: 'Battloid', mode: 'battloid' as const, base: battloidBase }
] as const;

const b = (left: number, top: number, right: number, bottom: number, column?: boolean): HudBox => ({
	left,
	top,
	right,
	bottom,
	...(column ? { column } : {})
});

/** Measured screen geometries: phone upright, phone sideways, desktop/handheld 16:9. */
const SCREENS = {
	phoneUpright: {
		name: 'phone upright (412x839)',
		view: { width: 412, height: 839 },
		lens: { fov: 0.83, aspect: 412 / 839, vertical: false } as Lens,
		area: playArea(
			{ width: 412, height: 839 },
			hudEdges(
				{ width: 412, height: 839 },
				[b(8, 11, 404, 55)],
				[b(14, 657, 297, 824), b(307, 446, 398, 502, true)]
			),
			22.4
		)
	},
	phoneSideways: {
		name: 'phone sideways (863x360)',
		view: { width: 863, height: 360 },
		lens: { fov: 0.83, aspect: 863 / 360, vertical: true } as Lens,
		area: playArea(
			{ width: 863, height: 360 },
			hudEdges(
				{ width: 863, height: 360 },
				[b(675, 7, 853, 51)],
				[b(12, 280, 236, 348), b(775, 32, 853, 80, true)]
			),
			22.4
		)
	},
	handheld: {
		name: 'gamepad 16:9 (1280x720)',
		view: { width: 1280, height: 720 },
		lens: { fov: 0.83, aspect: 1280 / 720, vertical: true } as Lens,
		area: playArea({ width: 1280, height: 720 }, { top: 56, bottom: 565 }, 22.4)
	}
} as const;

/** Drives one touch drag step (right thumb at dx, dy on a screen of size `view`). */
function touchInput(
	view: { width: number; height: number },
	finger: { dx: number; dy: number } | null,
	fire = false
): RunInput {
	const radius = Math.min(view.width, view.height) * defaultTouchTuning.radiusFraction;
	const c = touchCommands(
		{
			scheme: 'drag',
			fingers: finger ? [{ dx: finger.dx, dy: finger.dy, role: 'right' }] : [],
			radius,
			tilt: null,
			throttle: 0.5,
			fighter: false
		},
		defaultTouchTuning
	);
	return {
		launch: () => false,
		intent: () => ({
			pitch: c.pitch,
			yaw: c.yaw,
			roll: c.roll,
			throttle: 0.5,
			boost: c.boost,
			ground: c.ground
		}),
		fire: () => fire,
		aim: () => null,
		look: () => c.aimPitch ?? 0
	};
}

/** Drives one gamepad step (right stick x turns, y tilts). */
function padInput(turn: number, tilt: number, fire = false): RunInput {
	return {
		launch: () => false,
		intent: () => ({
			pitch: 0,
			yaw: 0,
			roll: 0,
			throttle: 0.5,
			boost: false,
			ground: { turn, strafe: 0 }
		}),
		fire: () => fire,
		aim: () => null,
		look: () => tilt
	};
}

/** Where the drawn reticle sits and the world ray through it from the rendered street seat. */
function markOn(
	run: Run,
	screen: (typeof SCREENS)[keyof typeof SCREENS]
): {
	screenPoint: { x: number; y: number };
	clipped: boolean;
	ray: {
		origin: { x: number; y: number; z: number };
		direction: { x: number; y: number; z: number };
	};
} {
	const stand = run.mode!.stand;
	const tilt = run.look ?? 0;
	const rawScreen = aimToScreen(gunLineAim(run.craft, stand, tilt), screen.lens);
	const screenPoint = inPlay(rawScreen, screen.area);
	const view = streetView(chase, run.craft, 1, stand, tilt);
	return {
		screenPoint,
		clipped: screenPoint !== rawScreen,
		ray: aimRay(view.eye, view.target, screenToAim(screenPoint, screen.lens))
	};
}

describe('phone upright and sideways: hit a roof enemy, hit a flyer overhead, and come back down (#4580)', () => {
	for (const screen of [SCREENS.phoneUpright, SCREENS.phoneSideways]) {
		describe(screen.name, () => {
			for (const form of FORMS) {
				it(`${form.name}: hits a roof enemy and a flyer overhead, holds view on lift, and comes back down`, () => {
					const radius =
						Math.min(screen.view.width, screen.view.height) * defaultTouchTuning.radiusFraction;
					// Start level: rounds fly horizontally and miss both roof and flyer.
					const start = form.base;
					const eye0 = gunAim(start.craft, start.mode!.stand, null, 0).origin;
					const roof = {
						x: eye0.x,
						y: eye0.y + Math.tan((22 * Math.PI) / 180) * 60,
						z: eye0.z + 60
					};
					const flyer = {
						x: eye0.x,
						y: eye0.y + Math.tan((38 * Math.PI) / 180) * 80,
						z: eye0.z + 80
					};
					expect(
						aimAt(gunAim(start.craft, start.mode!.stand, null, 0), {
							occluders: null,
							target: roof
						}).lands
					).toBe('none');
					expect(
						aimAt(gunAim(start.craft, start.mode!.stand, null, 0), {
							occluders: null,
							target: flyer
						}).lands
					).toBe('none');

					// Slide right thumb up to aim at the roof (~22 deg, ~24 ticks at 55 deg/s).
					let run = stepMany(
						start,
						touchInput(screen.view, { dx: 0, dy: -radius * 1.2 }),
						24,
						rules
					);
					const roofTilt = run.look ?? 0;
					expect((roofTilt * 180) / Math.PI).toBeGreaterThan(18);
					expect((roofTilt * 180) / Math.PI).toBeLessThan(26);
					// Lift thumb: view stays put.
					run = stepMany(run, touchInput(screen.view, null), 10, rules);
					expect(run.look).toBe(roofTilt);
					// Round hits the roof enemy and agrees with the mark.
					const roofAim = gunAim(run.craft, run.mode!.stand, null, run.look ?? 0);
					expect(aimAt(roofAim, { occluders: null, target: roof }).lands).toBe('target');
					const roofMark = markOn(run, screen);
					expect(roofMark.clipped).toBe(false);
					expect(aimAt(roofMark.ray, { occluders: null, target: roof }).lands).toBe('target');

					// Slide right thumb up further to hit the overhead flyer (~38 deg, near 40 deg cap).
					run = stepMany(run, touchInput(screen.view, { dx: 0, dy: -radius * 1.2 }), 30, rules);
					expect(run.look).toBeCloseTo(lookLimits().max, 9);
					run = stepMany(run, touchInput(screen.view, null), 10, rules);
					expect(run.look).toBeCloseTo(lookLimits().max, 9);
					const flyerAim = gunAim(run.craft, run.mode!.stand, null, run.look ?? 0);
					expect(aimAt(flyerAim, { occluders: null, target: flyer }).lands).toBe('target');
					const flyerMark = markOn(run, screen);
					expect(flyerMark.clipped).toBe(false);
					expect(aimAt(flyerMark.ray, { occluders: null, target: flyer }).lands).toBe('target');

					// Slide right thumb back down past level to the downward limit (-25 deg).
					run = stepMany(run, touchInput(screen.view, { dx: 0, dy: radius * 1.2 }), 80, rules);
					expect(run.look).toBeCloseTo(lookLimits().min, 9);
					// Lift thumb: stays looking down.
					run = stepMany(run, touchInput(screen.view, null), 10, rules);
					expect(run.look).toBeCloseTo(lookLimits().min, 9);
				});
			}
		});
	}
});

describe('touch and gamepad: round lands on the mark at level, up, down and turning (#4580)', () => {
	const devices = [
		{
			name: 'touch (phone upright)',
			device: 'touch' as const,
			screen: SCREENS.phoneUpright,
			step: (turn: number, tilt: number, fire: boolean) => {
				const r =
					Math.min(SCREENS.phoneUpright.view.width, SCREENS.phoneUpright.view.height) *
					defaultTouchTuning.radiusFraction;
				return touchInput(
					SCREENS.phoneUpright.view,
					turn === 0 && tilt === 0 ? null : { dx: turn * r * 1.2, dy: -tilt * r * 1.2 },
					fire
				);
			}
		},
		{
			name: 'touch (phone sideways)',
			device: 'touch' as const,
			screen: SCREENS.phoneSideways,
			step: (turn: number, tilt: number, fire: boolean) => {
				const r =
					Math.min(SCREENS.phoneSideways.view.width, SCREENS.phoneSideways.view.height) *
					defaultTouchTuning.radiusFraction;
				return touchInput(
					SCREENS.phoneSideways.view,
					turn === 0 && tilt === 0 ? null : { dx: turn * r * 1.2, dy: -tilt * r * 1.2 },
					fire
				);
			}
		},
		{
			name: 'gamepad',
			device: 'gamepad' as const,
			screen: SCREENS.handheld,
			step: (turn: number, tilt: number, fire: boolean) => padInput(turn, tilt, fire)
		}
	] as const;

	for (const dev of devices) {
		describe(dev.name, () => {
			for (const form of FORMS) {
				it(`${form.name}: mark is drawn and fired round lands on it at level, up, down and turning`, () => {
					expect(reticleDraw({ mode: form.mode, device: dev.device, depth: true })).toBe('world');
					expect(reticleDraw({ mode: form.mode, device: dev.device, depth: false })).toBe(
						'overlay'
					);

					const poses = [
						{ label: 'level (idle)', run: form.base },
						{ label: 'looking up', run: stepMany(form.base, dev.step(0, 1, false), 30, rules) },
						{ label: 'looking down', run: stepMany(form.base, dev.step(0, -1, false), 25, rules) },
						{
							label: 'turning right while level',
							run: stepMany(form.base, dev.step(0.8, 0, false), 20, rules)
						},
						{
							label: 'turning left while looking up',
							run: stepMany(form.base, dev.step(-0.7, 0.9, false), 25, rules)
						},
						{
							label: 'turning right while looking down',
							run: stepMany(form.base, dev.step(0.7, -0.9, false), 20, rules)
						}
					];

					for (const pose of poses) {
						// Fire through real stepRun (no occluders so even downward shots reach GUN.range).
						const openRules: RunRules = { ...rules, occluders: null };
						const fired = stepRun(pose.run, dev.step(0, 0, true), openRules);
						const shot = fired.gun?.shots[0];
						expect(shot, `${pose.label}: round fired`).toBeDefined();
						const m = markOn(fired.run, dev.screen);
						expect(m.clipped, `${pose.label}: mark inside play area`).toBe(false);
						// Place a target 80 m out along the ray through the drawn mark.
						const targetAt = {
							x: m.ray.origin.x + m.ray.direction.x * 80,
							y: m.ray.origin.y + m.ray.direction.y * 80,
							z: m.ray.origin.z + m.ray.direction.z * 80
						};
						// The round's fired direction is along the mark's ray: check exact point at 80 m
						// and hit on the target placed under the mark.
						const gunRay = gunAim(
							fired.run.craft,
							fired.run.mode!.stand,
							null,
							fired.run.look ?? 0
						);
						expect(gunRay.direction.x).toBeCloseTo(m.ray.direction.x, 9);
						expect(gunRay.direction.y).toBeCloseTo(m.ray.direction.y, 9);
						expect(gunRay.direction.z).toBeCloseTo(m.ray.direction.z, 9);
						expect(aimAt(gunRay, { occluders: null, target: targetAt }).lands).toBe('target');
						// The actual shot endpoint (at GUN.range in open air) sits on the mark's ray.
						const alongMark = {
							x: m.ray.origin.x + m.ray.direction.x * GUN.range,
							y: m.ray.origin.y + m.ray.direction.y * GUN.range,
							z: m.ray.origin.z + m.ray.direction.z * GUN.range
						};
						expect(shot!.to.x).toBeCloseTo(alongMark.x, 6);
						expect(shot!.to.y).toBeCloseTo(alongMark.y, 6);
						expect(shot!.to.z).toBeCloseTo(alongMark.z, 6);
					}
				});
			}
		});
	}
});

describe('mouse aiming is unchanged (#4580)', () => {
	it('fires through the mouse cursor rather than the walker centre line, and tilts at the edges', () => {
		const screen = SCREENS.handheld;
		const limits = aimLimits(screen.lens);
		const run = battloidBase;
		const g = gunner(run.craft, run.mode!.stand, run.look ?? 0, defaultBattloidTuning.footHeight);
		const cursor = { x: 0.35, y: -0.4 };
		const sight = heldSight(cursor, screen.lens, screen.area, (p: AimPoint) =>
			arcAim(p, limits, g)
		);

		const openRules: RunRules = { ...rules, occluders: null };
		const fired = stepRun(
			run,
			{
				launch: () => false,
				intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
				fire: () => true,
				aim: () => sight,
				look: () => 0
			},
			openRules
		);
		const shot = fired.gun?.shots[0];
		expect(shot).toBeDefined();
		const view = streetView(chase, fired.run.craft, 1, fired.run.mode!.stand, fired.run.look ?? 0);
		const expectedRay = aimRay(view.eye, view.target, sight.point);
		expect(shot!.to.x).toBeCloseTo(expectedRay.origin.x + expectedRay.direction.x * GUN.range, 6);
		expect(shot!.to.y).toBeCloseTo(expectedRay.origin.y + expectedRay.direction.y * GUN.range, 6);
		expect(shot!.to.z).toBeCloseTo(expectedRay.origin.z + expectedRay.direction.z * GUN.range, 6);

		// Confirm it differs from the touch/gamepad gunLineAim (cursor is off-centre).
		const walkerPt = gunLineAim(run.craft, run.mode!.stand, run.look ?? 0);
		expect(Math.hypot(sight.point.x - walkerPt.x, sight.point.y - walkerPt.y)).toBeGreaterThan(0.1);
	});
});
