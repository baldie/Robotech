import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { defaultAutopilotTuning } from '../mission/autopilot';
import { NEW_SDF1_LAYOUT } from '../mission/breach';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, spaceGunReady, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { defaultBattloidTuning, defaultGuardianTuning, stepGuardian } from './guardian';
import { defaultCoverTuning } from './cover';
import { defaultHopTuning } from './hop';
import { createMode, type ModeState } from './mode';
import { nearBreach, pickSpaceTransform, SPACE_THRUST, spaceTuning, thrustTarget } from './space';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const tuning = { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } };
const START = { x: 0, y: 500, z: 0 };

/** The space run (#905): no ground, no gravity rules, Guardian with its thrusters. */
function spaceRules(over: Partial<RunRules> = {}): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: START, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: spaceTuning(tuning),
			ground: [],
			step: stepGuardian,
			space: SPACE_THRUST
		},
		...over
	};
}

/** Transform presses (tap) and holds on the listed steps, the stick as given. */
function pilot(
	presses: number[] = [],
	holds: number[] = [],
	stick: Partial<InputIntent> = {}
): RunInput {
	let step = 0;
	let holdStep = 0;
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false, ...stick }),
		transform: () => presses.includes(step++),
		hold: () => holds.includes(holdStep++)
	};
}

function fly(run: Run, input: RunInput, n: number, r: RunRules) {
	const out = { run, lowest: run.craft.position.y, footfalls: 0, thuds: 0 };
	for (let i = 0; i < n; i++) {
		const step = stepRun(out.run, input, r);
		out.run = step.run;
		out.lowest = Math.min(out.lowest, out.run.craft.position.y);
		if (step.guardian?.footfall) out.footfalls++;
		if (step.guardian?.landed != null) out.thuds++;
	}
	return out;
}

describe('the kill switch (#905)', () => {
	it('is on unless the link says off', () => {
		expect(pickSpaceTransform('')).toBe(true);
		expect(pickSpaceTransform('?spacetransform=on')).toBe(true);
		expect(pickSpaceTransform('?spacetransform=off')).toBe(false);
		expect(pickSpaceTransform('?spacetransform=0')).toBe(false);
		expect(pickSpaceTransform('?spacetransform=FALSE')).toBe(false);
	});

	it("restores today's space: no Guardian, and the press does nothing", () => {
		const r = spaceRules({ guardian: null });
		const run = createRun(r, 'deck');
		expect(run.mode).toBeNull();
		const after = fly(run, pilot([0], [5]), 120, r).run;
		expect(after.mode).toBeNull();
		expect(after.craft.speed).toBeGreaterThan(40);
	});
});

describe("space's Guardian tuning (#905)", () => {
	it('drops cover, the hop and reaching in, and keeps the rest', () => {
		const city = {
			...tuning,
			cover: defaultCoverTuning,
			hop: defaultHopTuning,
			reach: null
		};
		const space = spaceTuning(city);
		expect(space.cover).toBeNull();
		expect(space.hop).toBeNull();
		expect(space.reach).toBeNull();
		expect(space.walkSpeed).toBe(city.walkSpeed);
		expect(space.battloid).toBe(city.battloid);
	});
});

describe('the thrusters (#905)', () => {
	const pace = { forward: 20, reverse: 10, strafe: 8 };
	it('push along the view line, slide sideways, and climb on boost', () => {
		expect(thrustTarget(0, 0, false, 0, pace, SPACE_THRUST)).toEqual({ speed: 0, side: 0, vy: 0 });
		const level = thrustTarget(1, 0, false, 0, pace, SPACE_THRUST);
		expect(level.speed).toBeCloseTo(20);
		expect(level.vy).toBeCloseTo(0);
		const up = thrustTarget(1, 0, false, Math.PI / 6, pace, SPACE_THRUST);
		expect(up.speed).toBeCloseTo(20 * Math.cos(Math.PI / 6));
		expect(up.vy).toBeCloseTo(10);
		expect(thrustTarget(-1, 0, false, 0, pace, SPACE_THRUST).speed).toBeCloseTo(-10);
		expect(thrustTarget(0, -1, false, 0, pace, SPACE_THRUST).side).toBeCloseTo(-8);
		expect(thrustTarget(0, 0, true, 0, pace, SPACE_THRUST).vy).toBe(SPACE_THRUST.climb);
	});
});

describe('the breach cone (#905)', () => {
	const { breach } = NEW_SDF1_LAYOUT;
	const out = (d: number, across = 0) => ({
		x: breach.center.x + breach.normal.x * d + breach.up.x * across,
		y: breach.center.y + breach.normal.y * d + breach.up.y * across,
		z: breach.center.z + breach.normal.z * d + breach.up.z * across
	});
	it('holds a machine out in front of the opening, and nothing behind it or wide of it', () => {
		expect(nearBreach(out(200), breach, defaultAutopilotTuning)).toBe(true);
		expect(nearBreach(out(-50), breach, defaultAutopilotTuning)).toBe(false);
		expect(nearBreach(out(defaultAutopilotTuning.range + 10), breach, defaultAutopilotTuning)).toBe(
			false
		);
		expect(nearBreach(out(50, 2000), breach, defaultAutopilotTuning)).toBe(false);
	});
});

describe('transforming in space (#905)', () => {
	it('goes Fighter to Guardian on a tap, and back to Fighter on the next', () => {
		const r = spaceRules();
		const run = createRun(r, 'deck');
		expect(run.mode).toMatchObject({ form: 'fighter', progress: 0 });
		const guardian = fly(run, pilot([0]), 60 * 4, r).run;
		expect(guardian.mode).toMatchObject({ form: 'guardian', progress: 1, grounded: false });
		const back = fly(guardian, pilot([0]), 60 * 3, r).run;
		expect(back.mode).toMatchObject({ form: 'fighter', progress: 0, stand: 0 });
		expect(back.craft.speed).toBeGreaterThanOrEqual(r.flight.minSpeed);
	});

	it('goes on to Battloid on a hold, crouches to Guardian on a tap, and a hold flies it off', () => {
		const r = spaceRules();
		const battloid = fly(createRun(r, 'deck'), pilot([], [0]), 60 * 5, r).run;
		expect(battloid.mode).toMatchObject({ form: 'battloid', progress: 1, stand: 1 });
		const guardian = fly(battloid, pilot([0]), 60 * 2, r).run;
		expect(guardian.mode).toMatchObject({ form: 'guardian', progress: 1, stand: 0 });
		const fighter = fly(battloid, pilot([], [0]), 60 * 5, r).run;
		expect(fighter.mode).toMatchObject({ form: 'fighter', progress: 0, stand: 0 });
	});

	it('has no gravity in Guardian or Battloid: hands off the stick, it never sinks', () => {
		const r = spaceRules();
		// Level flight into the press, so none of the fighter's climb or dive is carried.
		for (const holds of [[], [0]]) {
			const presses = holds.length ? [] : [0];
			const out = fly(createRun(r, 'deck'), pilot(presses, holds), 60 * 10, r);
			expect(out.run.mode?.form).toBe(holds.length ? 'battloid' : 'guardian');
			expect(out.lowest).toBeGreaterThan(START.y - 0.01);
			expect(Math.abs(out.run.mode!.vy)).toBeLessThan(0.01);
			// The thrusters damp it down to a drift that stops.
			expect(Math.abs(out.run.craft.speed)).toBeLessThan(0.5);
			// No ground: no footfalls, no landing.
			expect(out.footfalls).toBe(0);
			expect(out.thuds).toBe(0);
			expect(out.run.mode?.grounded).toBe(false);
		}
	});

	it('climbs on boost and holds the height it reached once boost is let go', () => {
		const r = spaceRules();
		const guardian = fly(createRun(r, 'deck'), pilot([0]), 60 * 6, r).run;
		const up = fly(guardian, pilot([], [], { boost: true }), 60 * 2, r).run;
		expect(up.craft.position.y).toBeGreaterThan(guardian.craft.position.y + 15);
		const coast = fly(up, pilot(), 60 * 5, r).run;
		expect(coast.craft.position.y).toBeGreaterThan(up.craft.position.y);
		expect(Math.abs(coast.mode!.vy)).toBeLessThan(0.1);
	});

	it('walks the stick forward into thrust along the heading', () => {
		const r = spaceRules();
		const guardian = fly(createRun(r, 'deck'), pilot([0]), 60 * 6, r).run;
		const moved = fly(guardian, pilot([], [], { pitch: -1 }), 60 * 3, r).run;
		expect(moved.craft.speed).toBeGreaterThan(tuning.walkSpeed * 0.9);
		expect(moved.craft.position.z).toBeGreaterThan(guardian.craft.position.z + 40);
		expect(Math.abs(moved.craft.position.y - guardian.craft.position.y)).toBeLessThan(0.5);
	});

	it('climbs along the view when the view is tilted up', () => {
		const r = spaceRules();
		const guardian = fly(createRun(r, 'deck'), pilot([0]), 60 * 6, r).run;
		const tilted = { ...guardian, look: Math.PI / 6 };
		const moved = fly(tilted, pilot([], [], { pitch: -1 }), 60 * 2, r).run;
		expect(moved.craft.position.y).toBeGreaterThan(guardian.craft.position.y + 10);
	});

	it('folds back to Fighter in the breach cone, and the autopilot takes it in', () => {
		const { breach } = NEW_SDF1_LAYOUT;
		const d = 300;
		const at = {
			x: breach.center.x + breach.normal.x * d,
			y: breach.center.y + breach.normal.y * d,
			z: breach.center.z + breach.normal.z * d
		};
		// Facing the opening: the nose down the normal's reverse.
		const yaw = Math.atan2(-breach.normal.x, -breach.normal.z);
		const r = spaceRules({
			spawn: {
				position: at,
				orientation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
			},
			autopilot: { ...defaultAutopilotTuning }
		});
		const start = createRun(r, 'deck');
		// The hole open, a Guardian standing in the cone.
		const guardianMode: ModeState = { ...createMode(), form: 'guardian', progress: 1 };
		const run: Run = {
			...start,
			mission: { ...start.mission, opened: true },
			mode: guardianMode,
			craft: { ...start.craft, speed: 0 }
		};
		const out = fly(run, pilot(), 60 * 4, r).run;
		expect(out.mode?.form).toBe('fighter');
		expect(out.mode?.progress).toBe(0);
		expect(out.autopilot).not.toBeNull();
	});
});

describe('weapons in space (#905)', () => {
	const line = (craft: { position: { x: number; y: number; z: number } }) => ({
		origin: craft.position,
		direction: { x: 0, y: 0, z: 1 }
	});
	it("arms space's gun in Fighter, and the walker's in Guardian with its legs down", () => {
		const base = spaceRules();
		const r = spaceRules({
			spaceGun: line,
			guardian: { ...base.guardian!, aim: line }
		});
		const run = createRun(r, 'deck');
		expect(run.gun).not.toBeNull();
		expect(spaceGunReady(run, r)).toBe(true);
		const mid = fly(run, pilot([0]), 20, r).run;
		expect(spaceGunReady(mid, r)).toBe(false);
		const guardian = fly(mid, pilot(), 60 * 3, r).run;
		expect(guardian.mode?.progress).toBe(1);
		expect(spaceGunReady(guardian, r)).toBe(true);
	});

	it('holds fire in every form with no gun in space (`?mousefire=off`)', () => {
		const base = spaceRules();
		const r = spaceRules({ spaceGun: null, guardian: { ...base.guardian!, aim: line } });
		const guardian = fly(createRun(r, 'deck'), pilot([0]), 60 * 3, r).run;
		expect(spaceGunReady(guardian, r)).toBe(false);
		let shots = 0;
		let g = guardian;
		for (let i = 0; i < 30; i++) {
			const step = stepRun(g, { ...pilot(), fire: () => true }, r);
			shots += step.gun?.shots.length ?? 0;
			g = step.run;
		}
		expect(shots).toBe(0);
	});
});

describe("the city's transform is unchanged (#905)", () => {
	it('without space, the same step falls under gravity', () => {
		const craft = { position: START, orientation: { x: 0, y: 0, z: 0, w: 1 }, speed: 0 };
		const mode: ModeState = { ...createMode(), form: 'guardian', progress: 1 };
		const intent: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
		const world = { graze: passThrough, grazeRadius: 7, ground: [], minSpeed: 60 };
		let city = { mode, craft };
		let space = { mode, craft };
		for (let i = 0; i < 60; i++) {
			city = stepGuardian(city.mode, city.craft, intent, 1000 / 60, tuning, world);
			space = stepGuardian(space.mode, space.craft, intent, 1000 / 60, tuning, {
				...world,
				zeroG: { look: 0, tuning: SPACE_THRUST }
			});
		}
		expect(city.craft.position.y).toBeLessThan(START.y - 3);
		expect(city.mode.vy).toBeLessThan(-5);
		expect(space.craft.position.y).toBe(START.y);
		expect(space.mode.vy).toBe(0);
	});
});
