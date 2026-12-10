import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { defaultShieldTuning } from '../collision/shield';
import { box } from '../collision/proxy';
import { DEATH } from '../death/death';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { boulevardZ, leadRoute } from '../guide/route';
import { lookRotation, defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import {
	buildingFell,
	createRun,
	repairNow,
	stepRun,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import type { Vec3 } from '../math';
import { REPAIR, type Rack } from './repair';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
// A fake depot's rack a short walk from where the machine is parked.
const racks: Rack[] = [{ building: 3, at: { x: 40, y: 0, z: boulevard - 20 } }];

const r: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	arrival: breach,
	lead: route,
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
	shield: defaultShieldTuning,
	death: DEATH,
	repair: { racks, tuning: REPAIR }
};

/** Parked on the boulevard with `hits` on the hull, the pilot out at `at`. */
function standing(at: Vec3, hits = 2, over: Partial<Run> = {}): Run {
	const run = createRun(r, 'chase', 150);
	const craft = {
		position: { x: 0, y: defaultGuardianTuning.parkFootHeight, z: boulevard + 8 },
		orientation: lookRotation({ x: 1, y: 0, z: 0 }),
		speed: 0
	};
	return {
		...run,
		arrival: { ...run.arrival!, phase: 'flight' },
		craft,
		craftBefore: craft,
		mode: {
			form: 'guardian',
			progress: 1,
			stand: 0,
			vy: 0,
			grounded: true,
			stride: 0,
			gait: 0,
			park: 1,
			canopy: 1
		},
		foot: onFootCode.createPilot(at, 0),
		footBefore: null,
		lead: null,
		death: { hits, hitAt: 0, mia: null },
		...over
	} as Run;
}

/** Presses on the steps in `on`, holds through the steps in `held`. */
const input = (on: number[], held: (step: number) => boolean = () => false): RunInput => {
	let step = -1;
	return {
		launch: () => false,
		intent: () => {
			step++;
			return { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
		},
		exit: () => on.includes(step),
		exitHeld: () => held(step),
		foot: () => onFootCode.STAND_STILL
	};
};

function go(run: Run, i: RunInput, n: number) {
	const seen = { taken: 0, repaired: 0, boarded: 0 };
	for (let k = 0; k < n; k++) {
		const s = stepRun(run, i, r);
		run = s.run;
		if (s.repair?.taken) seen.taken++;
		if (s.repair?.repaired) seen.repaired++;
		if (s.foot?.boarded) seen.boarded++;
	}
	return { run, seen };
}

const steps = Math.ceil(REPAIR.holdMs / (1000 / 60)) + 2;
const beside = (run: Run) => ({ ...run.craft.position, x: run.craft.position.x + 3, y: 0 });

describe('repair in a run (#446)', () => {
	it('starts with no toolkit every run, and not at all with it off', () => {
		expect(createRun(r, 'chase', 150).repair).toMatchObject({ toolkit: false, heldMs: 0 });
		expect(createRun({ ...r, repair: null }, 'chase', 150).repair).toBeUndefined();
	});

	it('takes a toolkit with the context press at a rack, and stays on foot', () => {
		const { run, seen } = go(standing(racks[0]!.at), input([0]), 2);
		expect(seen.taken).toBe(1);
		expect(run.repair!.toolkit).toBe(true);
		expect(run.foot).not.toBeNull();
	});

	it('held beside the damaged Veritech, mends every hit and spends the toolkit; never gets in', () => {
		let run = go(standing(racks[0]!.at), input([0]), 2).run;
		run = { ...run, foot: onFootCode.createPilot(beside(run), 0) };
		const { run: after, seen } = go(
			run,
			input([0], () => true),
			steps
		);
		expect(seen.repaired).toBe(1);
		expect(seen.boarded).toBe(0);
		expect(after.death.hits).toBe(0);
		expect(after.repair!.toolkit).toBe(false);
		expect(after.foot).not.toBeNull();
	});

	it('letting go stops the fill: half a hold mends nothing', () => {
		let run = go(standing(racks[0]!.at), input([0]), 2).run;
		run = { ...run, foot: onFootCode.createPilot(beside(run), 0) };
		const half = Math.floor(steps / 2);
		const { run: after, seen } = go(
			run,
			input([], (k) => k < half),
			steps
		);
		expect(seen.repaired).toBe(0);
		expect(after.death.hits).toBe(2);
		expect(after.repair!.heldMs).toBeGreaterThan(0);
		expect(after.repair!.heldMs).toBeLessThan(REPAIR.holdMs);
	});

	it('without damage the press beside it gets in, the toolkit kept', () => {
		let run = go(standing(racks[0]!.at, 0), input([0]), 2).run;
		run = { ...run, foot: onFootCode.createPilot(beside(run), 0) };
		const { run: after, seen } = go(run, input([0]), 3);
		expect(seen.boarded).toBe(1);
		expect(after.repair!.toolkit).toBe(true);
	});

	it('one at a time (#620): with a kit in hand a rack gives none and offers no Take', () => {
		const first = go(standing(racks[0]!.at), input([0]), 2).run;
		expect(first.repair!.toolkit).toBe(true);
		expect(repairNow(first, r)).toBeNull();
		const { run, seen } = go(first, input([0, 1, 2]), 4);
		expect(seen.taken).toBe(0);
		expect(run.repair).toEqual(first.repair);
	});

	it('a fallen depot has no toolkits for the rest of the run', () => {
		const run = buildingFell(standing(racks[0]!.at), r, racks[0]!.building);
		expect(run.repair!.gone).toEqual([racks[0]!.building]);
		const { seen } = go(run, input([0]), 2);
		expect(seen.taken).toBe(0);
	});
});
