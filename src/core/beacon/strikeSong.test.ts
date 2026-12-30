// #3941: what the Destroid's strike does during its cutscene (#1030) counts as
// it would in play. A Zentraedi it blows up beside the playing boombox takes
// the boombox with it and wakes the held (#450), and the noise of its rounds
// and its kills (#1150) is heard once the foes move again.
import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { foeById, idOf } from '../body/foes';
import {
	CASSETTE,
	createCassette,
	playDisc,
	songOn,
	stereoStands,
	takeDisc
} from '../cassette/cassette';
import type { CassetteSites, Shop } from '../cassette/sites';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { defaultShieldTuning } from '../collision/shield';
import { createHealth } from '../combat/damage';
import { DEATH } from '../death/death';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { FOE_LOOKS, foeModel, PODS } from '../foes/pods';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { ALERT } from '../guide/alert';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld, startRoam } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import { HAND } from '../hand/hand';
import type { Vec3 } from '../math';
import { defaultMissionTuning, lookRotation } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { cityWorld } from '../world/city';
import { BEACON, type RoofPart } from './beacon';
import { cutWatching, DESTROID_CUT } from './cutscene';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const world = roamWorld(layout, cityWorld(layout));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const roof: RoofPart = {
	building: 9,
	x0: 100,
	x1: 140,
	z0: boulevard - 60,
	z1: boulevard - 20,
	y0: 0,
	y1: 20
};
const onRoof = { x: 120, y: 20, z: boulevard - 40 };
const hatch = { at: { x: onRoof.x + 520, y: 0, z: boulevard }, yaw: Math.PI / 2 };

/** Where the strike's target stands: inside the beacon's marks. */
const TARGET = { x: onRoof.x + 110, z: boulevard };
/** Where the other pod stands: outside the marks however far the song walks it, in its earshot. */
const OTHER = { x: onRoof.x - 450, z: boulevard };
/** The same with no song: outside the marks, near enough for a grunt's ear (#909) to catch the strike. */
const LISTENER = { x: onRoof.x - 270, z: boulevard };

const shop = (building: number, at: Vec3): Shop => ({
	building,
	door: {
		a: [at.x - 1, at.z + 2.6],
		b: [at.x + 1, at.z + 2.6],
		out: [0, 1],
		y0: 0,
		y1: 2.4,
		shop: true,
		street: true
	},
	at,
	out: { x: 0, z: 1 },
	sign: 'RADIO',
	top: 0.758,
	yaw: 0
});
const sitesAt = (x: number): CassetteSites => ({
	stores: [shop(1, { x: -600, y: 0, z: boulevard - 20 })],
	stereos: [shop(2, { x, y: 0, z: boulevard - 20 })]
});
/** The boombox beside the target, and one past `foeBlast` of it. */
const BESIDE = TARGET.x + 5;
const FAR = TARGET.x + CASSETTE.foeBlast + 60;

function rulesFor(cut: boolean, stereoX: number): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		arrival: breach,
		lead: leadRoute(breach, boulevardZ(layout, breach)),
		roam: roamRules(world, undefined, null, ALERT),
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: () => ({ origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 1 } })
		},
		foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
		shield: defaultShieldTuning,
		death: DEATH,
		hand: { tuning: HAND },
		pods: PODS,
		cassette: { sites: sitesAt(stereoX), tops: () => 0, tuning: CASSETTE },
		beacon: {
			site: { building: 1, at: { x: 20, y: 0, z: boulevard - 30 }, yaw: 0 },
			roofs: [roof],
			post: () => ({ from: { ...hatch.at, x: hatch.at.x + 42 }, post: hatch.at }),
			tuning: BEACON,
			cut: cut ? { hatch: () => hatch, tuning: DESTROID_CUT } : null
		}
	};
}

const input = (over: Partial<RunInput> = {}): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	exit: () => false,
	drop: () => false,
	foot: () => onFootCode.STAND_STILL,
	...over
});

interface Case {
	readonly cut?: boolean;
	/** The disc plays in the boombox. */
	readonly song?: boolean;
	readonly stereoX?: number;
	/** A press skips the cutscene. */
	readonly skip?: boolean;
}

/** The beacon planted by the pilot on the roof, the target in its marks and the other pod out of them. */
function planted({ cut = true, song = true, stereoX = BESIDE }: Case) {
	const rules = rulesFor(cut, stereoX);
	const run0 = createRun(rules, 'chase', 150);
	const stand = FOE_LOOKS[foeModel('tactical', PODS)].stand!;
	const pod = (at: { x: number; z: number }): Lead => {
		const position = { x: at.x, y: stand, z: at.z };
		return {
			...run0.lead!,
			role: 'tactical',
			health: createHealth('grunt'),
			position,
			before: position,
			// Its back to the pilot: it never sees them.
			orientation: lookRotation({ x: -1, y: 0, z: 0 }),
			drop: null,
			travelled: 1,
			walker: { stand, grounded: true, stride: 0, hopMs: 1e9, ground: 0 }
		};
	};
	const craft = {
		position: { x: 0, y: defaultGuardianTuning.parkFootHeight, z: boulevard + 8 },
		orientation: lookRotation({ x: 1, y: 0, z: 0 }),
		speed: 0
	};
	let run: Run = {
		...run0,
		arrival: { ...run0.arrival!, phase: 'flight' },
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
		foot: onFootCode.createPilot(onRoof, 0),
		footBefore: null,
		death: { hits: 0, hitAt: 0, mia: null },
		beacon: { ...run0.beacon!, phase: 'carried' }
	} as Run;
	run = stepRun(run, input({ exit: () => true }), rules).run;
	for (let i = 0; i < 60 && run.beacon!.phase !== 'planted'; i++)
		run = stepRun(run, input({ exitHeld: () => true }), rules).run;
	expect(run.beacon!.phase).toBe('planted');
	const fresh = takeDisc(createCassette(rules.cassette!.sites), 0);
	run = {
		...run,
		// The other pod leads, so it steps; the target stands still as the wave's.
		lead: startRoam(pod(song ? OTHER : LISTENER), rules.roam!),
		waves: { index: 0, phase: 'fighting', phaseMs: 0, escorts: [{ ...pod(TARGET), roam: null }] },
		// Its beat alone is long over: it holds whoever hears it.
		...(song ? { cassette: playDisc(fresh, 0, run.clock - CASSETTE.leadMs - 1000) } : {})
	};
	return { run, rules };
}

/** The strike played to its end, and what its steps said. */
function struck(c: Case) {
	const { run: start, rules } = planted(c);
	let run = start;
	const steps: { step: RunStep; inCut: boolean }[] = [];
	for (let i = 0; i < 6000 && run.beacon!.phase === 'planted'; i++) {
		const inCut = c.cut !== false && cutWatching(run.beacon, run.clock);
		const step = stepRun(run, input({ skip: () => !!c.skip && inCut }), rules);
		steps.push({ step, inCut });
		run = step.run;
	}
	expect(run.beacon!.phase).toBe('spent');
	const downs = steps.filter(({ step }) => step.events?.some((e) => e.kind === 'down'));
	expect(downs).toHaveLength(1);
	return { run, rules, steps, down: downs[0]! };
}

describe('the strike blows up a Zentraedi beside the playing boombox (#3941)', () => {
	for (const [name, c] of [
		['during its cutscene', { cut: true }],
		['its cutscene skipped', { cut: true, skip: true }],
		['with no cutscene', { cut: false }]
	] as const)
		it(`${name}: the song cuts out with the kill and the held wake`, () => {
			const { run, steps, down } = struck(c);
			expect(down.inCut).toBe(c.cut);
			expect(down.step.cassette?.silenced).toBe(true);
			expect(steps.filter(({ step }) => step.cassette?.silenced)).toHaveLength(1);
			expect(stereoStands(run.cassette!, 0)).toBe(false);
			expect(songOn(run.cassette, run.clock)).toBe(false);
			// It was held by the song up to the kill, and is itself again.
			const other = idOf(run.lead!, 0);
			const before = steps[steps.indexOf(down) - 1]!.step.run;
			expect(foeById(before, other)!.transfix?.state).toBe('held');
			expect(run.lead!.transfix?.state).toBe('woken');
		});

	it('leaves a boombox out of the blast playing, and the held held', () => {
		const { run, steps } = struck({ stereoX: FAR });
		expect(steps.some(({ step }) => step.cassette?.silenced)).toBe(false);
		expect(songOn(run.cassette, run.clock)).toBe(true);
		expect(run.lead!.transfix?.state).toBe('held');
	});
});

describe('the strike is heard after its cutscene (#3941, #1150)', () => {
	for (const skip of [false, true])
		it(`${skip ? 'skipped' : 'watched'}: every round and the kill, by a pod that knew nothing`, () => {
			const { run, rules, steps } = struck({ song: false, skip });
			const landed = steps.flatMap(({ step }) => step.beacon?.landed ?? []);
			expect(landed.length).toBeGreaterThan(0);
			expect(run.lead!.roam!.alert!.state).toBe('unaware');
			const kept = (run.worldNoise ?? []).map((n) => n.world?.kind);
			expect(kept.filter((k) => k === 'strike')).toHaveLength(landed.length);
			expect(kept.filter((k) => k === 'death')).toHaveLength(1);
			// Back in play it hears them, once: the next step's noise is its own.
			const next = stepRun(run, input(), rules).run;
			expect(next.lead!.roam!.alert).toMatchObject({ state: 'heard', world: true });
			expect(next.worldNoise).toBeUndefined();
		});
});
