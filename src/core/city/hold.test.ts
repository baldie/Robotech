import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { createShield, defaultShieldTuning } from '../collision/shield';
import type { InputIntent } from '../input/intent';
import { lookRotation } from '../mission/sequencer';
import { createRun, stepRun } from '../run';
import {
	battloid,
	battloidDashes,
	battloidPresses,
	boost,
	boulevard,
	breach,
	cityRules,
	graze,
	guardianDashes,
	guardianPresses,
	pilot,
	pose,
	roof,
	standing,
	start,
	steps,
	WALLS,
	within,
	z1
} from './hold.checks';

/**
 * The hold is a sealed box (#295): the street, the ceiling and the four walls
 * hold every form at top speed, at any angle, through the arrival too.
 */
describe('the hold is sealed (#295)', () => {
	const down = { x: 0.3, y: -1, z: 0 };
	const up = { x: 0.3, y: 1, z: 0 };

	it('holds the fighter diving at full boost into the street', () => {
		const r = cityRules({ intro: null, spawn: pose({ x: -900, y: 300, z: boulevard }, down) });
		within(start(r), pilot(boost(0)), r, 60 * 6);
	});

	it('holds the fighter climbing at full boost into the ceiling', () => {
		const r = cityRules({ intro: null, spawn: pose({ x: -900, y: 300, z: boulevard }, up) });
		within(start(r), pilot(boost(0)), r, 60 * 6);
	});

	for (const [name, nose] of [
		['far wall', { x: -1, y: 0, z: 0 }],
		['window wall', { x: 1, y: 0, z: 0 }],
		['side wall', { x: 0, y: 0, z: 1 }],
		['other side wall', { x: 0, y: 0, z: -1 }],
		['far wall at a glance', { x: -1, y: 0, z: 0.4 }]
	] as const) {
		it(`holds the fighter flying at full boost into the ${name}`, () => {
			const r = cityRules({ intro: null, spawn: pose({ x: 0, y: roof - 30, z: 0 }, nose) });
			within(start(r), pilot(boost(0)), r, 60 * 10);
		});
	}

	// A sample of the presses and the walls; every one is in hold.sweep.test.ts,
	// which `npm run ci` and CI run (#472).
	guardianPresses(steps(30, 58, 4));

	it('holds a Guardian transformed nose-down against the street', () => {
		const r = cityRules({
			intro: null,
			spawn: pose({ x: -900, y: 40, z: boulevard }, { x: 0.05, y: -1, z: 0 })
		});
		for (let press = 10; press < 20; press++) {
			const run = within(start(r), pilot(boost(0), [press]), r, 60 * 3);
			expect(run.mode?.grounded, `press at step ${press}`).toBe(true);
		}
	});

	guardianDashes(WALLS.filter(([name]) => name === 'window wall'));

	it('holds a Guardian dropped from the ceiling: it lands on the street', () => {
		const r = cityRules({
			intro: null,
			spawn: pose({ x: -900, y: roof - 12, z: boulevard }, { x: 1, y: 0, z: 0 })
		});
		const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
		const run = within(start(r), pilot(still, [0]), r, 60 * 15);
		expect(run.mode?.grounded).toBe(true);
	});

	it('holds a Guardian hovering up into the ceiling', () => {
		const r = cityRules({
			intro: null,
			spawn: pose({ x: -900, y: 300, z: boulevard }, { x: 1, y: 0, z: 0 })
		});
		const hover: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: true };
		within(start(r), pilot(hover, [0]), r, 60 * 30);
	});

	it('holds a Guardian taking off into the ceiling', () => {
		const r = cityRules({
			intro: null,
			spawn: pose({ x: -900, y: roof - 20, z: boulevard }, { x: 1, y: 0, z: 0 })
		});
		const climb: InputIntent = { pitch: -1, yaw: 0, roll: 0, throttle: 1, boost: true };
		within(start(r), pilot(climb, [0, 30]), r, 60 * 8);
	});

	it('holds the arrival: down through the breach, then a full-boost dive and a transform', () => {
		const r = cityRules({ intro: null, arrival: breach });
		let run = createRun(r, 'arrival', 150);
		run = within(
			run,
			pilot((s) => (s < 60 * 6 ? boost(0) : boost(1))),
			r,
			60 * 12
		);
		within(run, pilot(boost(1), [0]), r, 60 * 6);
	});

	it('puts a craft that starts a step inside a slab back just inside, heading and speed kept', () => {
		const orientation = lookRotation({ x: 1, y: 0, z: 0 });
		const radius = defaultGrazeTuning.radius;
		for (const [where, from, to] of [
			['deep in the street', { x: 0, y: -40, z: 0 }, { x: 5, y: -41, z: 0 }],
			['in the ceiling', { x: 0, y: roof + 40, z: 0 }, { x: 5, y: roof + 41, z: 0 }],
			['in a side wall', { x: 0, y: 100, z: z1 + 40 }, { x: 5, y: 100, z: z1 + 41 }]
		] as const) {
			const out = graze(
				{ position: from, orientation, speed: 300 },
				{ position: to, orientation, speed: 300 },
				1000 / 60
			);
			const p = out.state.position;
			expect(p.y, where).toBeGreaterThanOrEqual(radius);
			expect(p.y, where).toBeLessThanOrEqual(roof - radius);
			expect(Math.abs(p.z), where).toBeLessThanOrEqual(z1 - radius);
			expect(out.state.speed).toBe(300);
			expect(out.state.orientation).toEqual(orientation);
		}
	});

	it('puts it back silently: a correction alone is no contact and drains no shield', () => {
		// Far outside the hold, past its slabs: the sweep finds nothing, only the net moves it.
		const orientation = lookRotation({ x: 1, y: 0, z: 0 });
		const out = graze(
			{ position: { x: 0, y: -200, z: 0 }, orientation, speed: 300 },
			{ position: { x: 5, y: -201, z: 0 }, orientation, speed: 300 },
			1000 / 60
		);
		expect(out.state.position.y).toBe(defaultGrazeTuning.radius);
		expect(out.contact).toBeNull();
		const r = cityRules({
			intro: null,
			guardian: null,
			shield: { ...defaultShieldTuning },
			spawn: pose({ x: 0, y: -200, z: 0 }, { x: 1, y: 0, z: 0 })
		});
		const step = stepRun(start(r), pilot(boost(0)), r);
		expect(step.run.craft.position.y).toBeGreaterThan(0);
		expect(step.contact).toBeNull();
		expect(step.hit).toBeNull();
		expect(step.run.shield).toEqual(createShield());
	});
});

describe('the hold holds Battloid too (#219, on the same swept probe)', () => {
	battloidPresses(steps(30, 58, 9));
	battloidDashes(WALLS.filter(([name]) => name === 'far wall'));

	it('holds a Battloid taking off into the ceiling', () => {
		const r = battloid({
			intro: null,
			spawn: pose({ x: -900, y: roof - 20, z: boulevard }, { x: 1, y: 0, z: 0 })
		});
		const climb: InputIntent = { pitch: -1, yaw: 0, roll: 0, throttle: 1, boost: true };
		within(start(r), standing(climb, [0], [60]), r, 60 * 8);
	});
});
