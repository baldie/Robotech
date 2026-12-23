// The barrage's warning in a run (#1618, #1727): stepped on the fixed tick, read off
// the strike's own clock, and the same through the local server's loopback.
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
import { defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import { createLoopback, createNetClient, startRun, type RunStart } from '../net';
import { viewOf } from '../net/view';
import { createWorld, SOLO } from '../players/world';
import { stepRun, type RunInput, type RunRules, type RunStep } from '../run';
import { HAND } from '../hand/hand';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import { BARRAGE, firstLandAt } from './barrage';
import { BEACON, type BeaconSite, type RoofPart } from './beacon';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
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
// A hall in the ring with nothing solid in it for the test: the pilot can stand inside.
const hall: RoofPart = { ...roof, building: 12, x0: 200, x1: 240, y1: 15 };
const block = box(
	{ x: (roof.x0 + roof.x1) / 2, y: 10, z: (roof.z0 + roof.z1) / 2 },
	{ x: 20, y: 10, z: 20 }
);
const site: BeaconSite = { building: 1, at: { x: 20, y: 0, z: boulevard - 30 }, yaw: 0 };
const onRoof = { x: 120, y: 20, z: boulevard - 40 };
const inHall = { x: 220, y: 0, z: boulevard - 40 };
const post = { from: { x: 520, y: 0, z: boulevard }, post: { x: 478, y: 0, z: boulevard } };

const rules = (warn: boolean): RunRules => ({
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
	foot: { tuning: PILOT, world: { near: () => [street, block] }, code: onFootCode },
	shield: defaultShieldTuning,
	death: DEATH,
	hand: { tuning: HAND },
	beacon: {
		site,
		roofs: [roof, hall],
		post: () => post,
		tuning: BEACON,
		...(warn ? { warn: BARRAGE } : {})
	}
});

/** Carrying the beacon, on the roof: the run's own start, staged as the page stages it. */
const START: RunStart = {
	from: 'chase',
	speed: 150,
	stages: [
		{ kind: 'beacon', pose: 'carry', fireIn: 1200, shot: 'hatch' },
		{ kind: 'pilot', at: onRoof, yaw: 0 }
	]
};

/** The ticks the plant's short hold takes from the press (#1868, `HOLDS.beacon`). */
const HOLD_TICKS = Math.round(HOLDS.beacon / STEP_MS);

/**
 * The Use pressed on the first step and held for the plant's short hold
 * (#1868), then let go, the stick still. The step times it (#2430).
 */
function plantOnce(): RunInput {
	let ticks = 0;
	let pressed = false;
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		exit: () => !pressed && (pressed = true),
		exitDown: () => ticks++ < HOLD_TICKS + 4,
		drop: () => false,
		skip: () => false,
		foot: () => onFootCode.STAND_STILL
	};
}

/** `steps` steps from the one that plants (#1868: the hold's ticks before it left out). */
function direct(r: RunRules, steps: number): RunStep[] {
	const input = plantOnce();
	let run = startRun(r, START);
	const out: RunStep[] = [];
	for (let i = 0; i < steps + HOLD_TICKS - 1; i++) {
		const s = stepRun(run, input, r);
		run = s.run;
		out.push(s);
	}
	return out.slice(HOLD_TICKS - 1);
}

function loopback(r: RunRules, steps: number): RunStep[] {
	const input = plantOnce();
	const client = createNetClient(createLoopback());
	let run = client.start(START, r);
	const out: RunStep[] = [];
	for (let i = 0; i < steps + HOLD_TICKS - 1; i++) {
		const s = client.step(run, input, r);
		run = s.run;
		out.push(s);
	}
	return out.slice(HOLD_TICKS - 1);
}

describe("the barrage's warning in a run (#1618)", () => {
	it('planted with the warning on, the siren starts and the ring shows round the beacon', () => {
		const [first, second] = direct(rules(true), 2);
		expect(first!.beacon?.planted).toBe(true);
		const at = first!.run.beacon!.planted!.at;
		expect(first!.barrage).toMatchObject({ at, radius: BARRAGE.radius, warn: true, siren: true });
		expect(first!.barrage!.left).toBe(firstLandAt(first!.run.beacon!.strike!) - first!.run.clock);
		expect(second!.barrage?.siren).toBeUndefined();
		expect(second!.barrage?.warn).toBe(true);
		// Off (`?barragewarn=off`): the same plant says nothing of it.
		expect(direct(rules(false), 1)[0]!.barrage).toBeUndefined();
	});

	it('whether the pilot is in the zone, stepped on the tick, for every kind of pilot (#1727)', () => {
		const r = rules(true);
		const planted = direct(r, 1)[0]!.run;
		const at = planted.beacon!.planted!.at;
		const afoot = (p: { x: number; y: number; z: number }) => {
			const pilot = onFootCode.createPilot(p, 0);
			return stepRun({ ...planted, foot: pilot, footBefore: pilot }, plantOnce(), r).barrage!;
		};
		// On foot inside a building in the ring: in, with its building.
		const inside = afoot(inHall);
		expect(inside.inZone?.building).toBe(hall.building);
		expect(inside.inZone!.clear).toBeGreaterThan(0);
		// On foot outdoors in the ring: in, no building; past the ring: out.
		const street = afoot({ x: at.x, y: 0, z: at.z + 60 });
		expect(street.inZone).not.toBeNull();
		expect(street.inZone!.building).toBeNull();
		expect(afoot({ x: at.x, y: 0, z: at.z + BARRAGE.radius + 20 }).inZone).toBeNull();
		// In the machine: its position decides, in or out.
		const machine = (z: number) =>
			stepRun(
				{
					...planted,
					foot: null,
					footBefore: null,
					craft: { ...planted.craft, position: { x: at.x, y: 3, z } }
				},
				plantOnce(),
				r
			).barrage!;
		expect(machine(at.z + 40).inZone).not.toBeNull();
		expect(machine(at.z + BARRAGE.radius + 40).inZone).toBeNull();
		// Plain data for the wire.
		expect(JSON.parse(JSON.stringify(inside))).toEqual(inside);
	});

	it('with no foe to fire on it holds fire (#1282): the warning ends there, the ring stays till it withdraws', () => {
		const r = rules(true);
		let run = direct(r, 1)[0]!.run;
		const fireAt = run.beacon!.strike!.fireAt;
		let lastWarn = 0;
		let firstQuiet = 0;
		const input = plantOnce();
		input.exit = () => false;
		for (let i = 0; i < 6000 && run.beacon!.phase === 'planted'; i++) {
			const s = stepRun(run, input, r);
			run = s.run;
			if (s.barrage?.warn) lastWarn = run.clock;
			else if (s.barrage && !firstQuiet) firstQuiet = run.clock;
		}
		expect(lastWarn).toBeGreaterThan(0);
		expect(lastWarn).toBeLessThan(fireAt);
		expect(firstQuiet).toBeGreaterThanOrEqual(fireAt);
		expect(run.beacon!.phase).toBe('spent');
	});
});

describe('the loopback (#835): the same seed and inputs give the same run, the warning too', () => {
	it('direct and through the local server agree, step by step', () => {
		const r = rules(true);
		const a = direct(r, 240);
		const b = loopback(r, 240);
		expect(a[0]!.barrage?.siren).toBe(true);
		// What the client holds is the view of the same run (#2431).
		const seen = (s: RunStep) => viewOf(createWorld(s.run), SOLO, r);
		for (let t = 0; t < a.length; t += 30) {
			expect(b[t]!.run).toEqual(seen(a[t]!));
			expect(b[t]!.barrage).toEqual(a[t]!.barrage);
		}
		expect(b.at(-1)!.run).toEqual(seen(a.at(-1)!));
	});
});
