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
import type { ModeState } from '../guardian/mode';
import { boulevardZ, leadRoute } from '../guide/route';
import { lookRotation, defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import { machineFeet } from '../onfoot/shape';
import { createRun, repairNow, stepRun, type Run, type RunInput, type RunRules } from '../run';
import type { Vec3 } from '../math';
import { REPAIR, repairOffer, type Rack } from './repair';
import { HOLDS } from '../hold/hold';
import { parkedWheels, wheelHeight } from '../spare/takeoff';
import { repairPose, repairPoseKind, wantsRepairPose } from './pose';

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

/** Presses on the steps in `on`, holds through the steps in `held`, taps (#920) on `tapped`. */
const input = (
	on: number[],
	held: (step: number) => boolean = () => false,
	tapped?: number[]
): RunInput => {
	let step = -1;
	return {
		launch: () => false,
		intent: () => {
			step++;
			return { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
		},
		exit: () => on.includes(step),
		exitHeld: () => held(step),
		exitTap: () => (tapped ?? []).includes(step),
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

const steps = Math.ceil(HOLDS.repair / (1000 / 60)) + 2;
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
		expect(after.repair!.heldMs).toBeLessThan(HOLDS.repair);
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
});

describe('repair never through a floor (#2359)', () => {
	/** The pilot's floor `dy` from the street, a slab there for them to stand on. */
	function floorAt(dy: number) {
		const slab = box({ x: 0, y: dy - 1, z: 0 }, { x: 5000, y: 1, z: 5000 });
		return { ...r, foot: { ...r.foot!, world: { near: () => [slab] } } } as RunRules;
	}

	for (const dy of [-4.5, 10]) {
		it(`${dy} m from the street, 3 m from the machine on plan: no offer, and a held Use mends nothing`, () => {
			const rules = floorAt(dy);
			let run = go(standing(racks[0]!.at), input([0]), 2).run;
			expect(run.repair!.toolkit).toBe(true);
			const at = { x: run.craft.position.x + 3, y: dy, z: run.craft.position.z };
			run = { ...run, foot: onFootCode.createPilot(at, 0) };
			expect(repairNow(run, rules)).toBeNull();
			const i = input([0], () => true);
			for (let k = 0; k < steps; k++) run = stepRun(run, i, rules).run;
			expect(run.foot!.position.y).toBeCloseTo(dy, 0);
			expect(run.death.hits).toBe(2);
			expect(run.repair!.toolkit).toBe(true);
		});
	}
});

describe('repair, wherever David can reach it (#754)', () => {
	const parked = standing(racks[0]!.at);

	/** The machine parked at the same spot in each form the pilot can leave it in, soles or tyres on the street. */
	const g = r.guardian!.tuning;
	const inForm = (over: Partial<ModeState>, y: number, wheels: Run['wheels'] = null): Run => {
		const craft = { ...parked.craft, position: { ...parked.craft.position, y } };
		return { ...parked, craft, craftBefore: craft, mode: { ...parked.mode!, ...over }, wheels };
	};
	const forms: readonly [string, Run][] = [
		['Guardian', parked],
		['Battloid', inForm({ form: 'battloid', stand: 1 }, g.battloid.footHeight)],
		[
			'Fighter on its wheels',
			inForm(
				{ form: 'fighter', progress: 0, stand: 0, grounded: false },
				wheelHeight(parked.craft.orientation),
				parkedWheels()
			)
		]
	];

	it.each(forms)('%s: reaches from every spot the pilot could get back in from', (_, run) => {
		// Every point within the boarding reach round the machine's box (#3116: the Fighter's is the longest).
		const mode = run.mode!;
		const { craft } = run;
		const feet = machineFeet(craft, mode, g);
		expect(feet.y).toBeCloseTo(0);
		const missed: string[] = [];
		let tried = 0;
		for (let a = 0; a < 360; a += 5) {
			for (let d = 0; d < 30; d += 0.1) {
				const rad = (a * Math.PI) / 180;
				const at = {
					x: craft.position.x + Math.cos(rad) * d,
					y: 0,
					z: craft.position.z + Math.sin(rad) * d
				};
				const pilot = onFootCode.createPilot(at, 0);
				if (!onFootCode.canBoard(pilot, craft, mode, g)) continue;
				tried++;
				if (repairOffer({ toolkit: true, heldMs: 0 }, racks, at, feet, 1) !== 'repair')
					missed.push(`${a} deg, ${d.toFixed(1)} m`);
			}
		}
		expect(missed).toEqual([]);
		expect(tried).toBeGreaterThan(100);
	});

	it.each([
		['nose', 1],
		['tail', -1]
	])(
		"Use held as soon as Get in shows off the wheeled Fighter's %s mends it, never boards (#3116)",
		(_, end) => {
			const fighter = forms[2]![1];
			// Its nose is along +x: 2.2 m off the end of the fuselage, facing it.
			const at = { ...fighter.craft.position, x: end * 9.3, y: 0 };
			const run: Run = {
				...fighter,
				foot: onFootCode.createPilot(at, (-end * Math.PI) / 2),
				repair: { toolkit: true, heldMs: 0 }
			};
			expect(onFootCode.canBoard(run.foot!, run.craft, run.mode!, g)).toBe(true);
			const { run: after, seen } = go(
				run,
				input([0], () => true),
				steps
			);
			expect(seen).toEqual({ taken: 0, repaired: 1, boarded: 0 });
			expect(after.death.hits).toBe(0);
			expect(after.foot).not.toBeNull();
		}
	);

	it('`?repairpose=rack` (#920, capture only) stands the pilot at the first rack, no kit yet', () => {
		expect(repairPoseKind('?at=chase&repairpose=rack')).toBe('rack');
		expect(repairPoseKind('?at=chase&repairpose=1')).toBe('craft');
		expect(repairPoseKind('?at=chase')).toBeNull();
		const posed = repairPose(createRun(r, 'chase', 150), r, 'rack', { x: 0, z: 1 })!;
		expect(posed.repair).toMatchObject({ toolkit: false });
		expect(repairNow(posed, r)).toBe('kit');
	});

	it('`?repairpose=1` parks it on the street, the pilot out beside it with a kit and a hit', () => {
		expect(wantsRepairPose('?at=chase&repairpose=1')).toBe(true);
		expect(wantsRepairPose('?at=chase')).toBe(false);
		const posed = repairPose(createRun(r, 'chase', 150), r)!;
		expect(posed).not.toBeNull();
		expect(posed.foot).not.toBeNull();
		expect(posed.mode).toMatchObject({ form: 'guardian', grounded: true, progress: 1 });
		expect(posed.repair).toMatchObject({ toolkit: true, heldMs: 0 });
		expect(posed.death.hits).toBe(1);
		expect(repairNow(posed, r)).toBe('repair');
		// Without repair there is no pose.
		expect(
			repairPose(createRun({ ...r, repair: null }, 'chase', 150), { ...r, repair: null })
		).toBeNull();
	});

	it('G held from the pose repairs it, the radial filling as it goes; never gets in', () => {
		const posed = repairPose(createRun(r, 'chase', 150), r)!;
		const fills: number[] = [];
		let run = posed;
		const i = input([0], () => true);
		let repaired = 0;
		let boarded = 0;
		for (let k = 0; k < steps; k++) {
			const s = stepRun(run, i, r);
			run = s.run;
			if (s.repair?.repaired) repaired++;
			if (s.foot?.boarded) boarded++;
			fills.push(run.repair!.heldMs);
		}
		expect(repaired).toBe(1);
		expect(boarded).toBe(0);
		expect(run.death.hits).toBe(0);
		// Rising all the way until the hold is spent.
		const rising = fills.slice(0, fills.indexOf(0));
		for (let k = 1; k < rising.length; k++) expect(rising[k]).toBeGreaterThan(rising[k - 1]!);
	});
});

describe('the Use beside the damaged Veritech with a kit (#920)', () => {
	const kitted = () => {
		const run = go(standing(racks[0]!.at), input([0]), 2).run;
		return { ...run, foot: onFootCode.createPilot(beside(run), 0) };
	};

	it('a tap gets in, the hits and the kit kept', () => {
		// The press goes down on step 0 and is let go a few steps later: a tap.
		const { run, seen } = go(
			kitted(),
			input([0], (k) => k < 3, [3]),
			6
		);
		expect(seen.boarded).toBe(1);
		expect(seen.repaired).toBe(0);
		expect(run.foot).toBeNull();
		expect(run.repair!.toolkit).toBe(true);
		expect(run.death.hits).toBe(2);
	});

	it('the press alone (no tap yet) never gets in: the hold may still come', () => {
		const { seen } = go(kitted(), input([0]), 3);
		expect(seen.boarded).toBe(0);
	});

	it('a tap away from it, with nothing on offer, does nothing', () => {
		const run = go(standing(racks[0]!.at), input([0]), 2).run;
		const far = {
			...run,
			foot: onFootCode.createPilot({ ...run.craft.position, x: run.craft.position.x + 80, y: 0 }, 0)
		};
		expect(
			go(
				far,
				input([], () => false, [0]),
				3
			).seen.boarded
		).toBe(0);
	});
});
