import { describe, expect, it } from 'vitest';
import { ceilingBreach } from './arrival/ceiling';
import { cityLayout } from './city/layout';
import { footprintOf } from './city/ruin';
import { FIGHTER_BODY, legsBody, type Body } from './city/breakThrough';
import { defaultGrazeTuning, type Graze } from './collision/graze';
import { defaultShieldTuning } from './collision/shield';
import { box } from './collision/proxy';
import { DEATH, MIA_TIMELINE } from './death/death';
import { createArcadeModel } from './flight/arcade';
import { defaultTuning } from './flight/model';
import { defaultGuardianTuning, stepGuardian } from './guardian/guardian';
import { boulevardZ, leadRoute } from './guide/route';
import { STEP_MS } from './loop';
import { defaultMissionTuning } from './mission/sequencer';
import * as onFootCode from './onfoot';
import { PILOT } from './onfoot';
import { createRun, type Run, type RunRules } from './run';
import type { Vec3 } from './math';
import { breakThroughStreet, buildingDown, worldStepMs } from './worldStep';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const rules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	arrival: breach,
	lead: leadRoute(breach, boulevardZ(layout, breach)),
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
	shield: defaultShieldTuning,
	death: DEATH
};
const noDeath: RunRules = { ...rules, death: null };

/** The chase, the craft at `speed` m/s going from `from` to `to`, the intruder out of the way. */
function flying(from: Vec3, to: Vec3, speed: number, over: Partial<Run> = {}): [Run, Run] {
	const run = { ...createRun(rules, 'chase', speed), lead: null } as Run;
	const prev = { ...run, craft: { ...run.craft, position: from, speed } };
	return [
		prev,
		{ ...prev, craftBefore: prev.craft, craft: { ...prev.craft, position: to }, ...over }
	];
}

describe('the destructible city on the fixed step (#813)', () => {
	it('moves a step of game time each step, and none once MIA freezes the frame', () => {
		const run = createRun(rules, 'chase', 150);
		expect(worldStepMs(run, rules)).toBe(STEP_MS);
		expect(worldStepMs(run, noDeath)).toBe(STEP_MS);
		const dead = (since: number): Run => ({
			...run,
			death: {
				...run.death,
				mia: { atMs: run.clock - since, afoot: false, at: run.craft.position, from: null }
			}
		});
		// The killing blow plays out slowly: the steps come slower, each still a step.
		expect(worldStepMs(dead(0), rules)).toBe(STEP_MS);
		expect(worldStepMs(dead(MIA_TIMELINE.slowMs - 1), rules)).toBe(STEP_MS);
		// Then the frame holds, and the city with it.
		expect(worldStepMs(dead(MIA_TIMELINE.slowMs), rules)).toBe(0);
		expect(worldStepMs(dead(5000), rules)).toBe(0);
	});

	it('slows the craft by what it runs over, never stops it, and says how much it lost', () => {
		const [prev, now] = flying({ x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 3 }, 120);
		const seen: { from: Vec3; to: Vec3; body: Body }[] = [];
		const out = breakThroughStreet(prev, now, rules, (from, to, body) => {
			seen.push({ from, to, body });
			return [1400];
		});
		expect(seen).toEqual([
			{ from: prev.craft.position, to: now.craft.position, body: FIGHTER_BODY }
		]);
		expect(out.run.craft.speed).toBeGreaterThan(0);
		expect(out.run.craft.speed).toBeLessThan(120);
		expect(out.lost).toBeCloseTo(120 - out.run.craft.speed, 9);
		// Backing up, it keeps its sign.
		const back = breakThroughStreet(
			prev,
			{ ...now, craft: { ...now.craft, speed: -20 } },
			rules,
			() => [1400]
		);
		expect(back.run.craft.speed).toBeLessThan(0);
		expect(back.run.craft.speed).toBeGreaterThan(-20);
	});

	it('leaves the run as it was when nothing is in the way, and reaches with the legs in Guardian', () => {
		const [prev, now] = flying({ x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 3 }, 120);
		const out = breakThroughStreet(prev, now, rules, () => []);
		expect(out.run).toBe(now);
		expect(out.lost).toBe(0);
		const legged = { ...now, mode: { form: 'guardian', progress: 1 } } as Run;
		const bodies: Body[] = [];
		breakThroughStreet(prev, legged, rules, (_, __, body) => {
			bodies.push(body);
			return [];
		});
		expect(bodies).toEqual([legsBody(defaultGuardianTuning.footHeight)]);
	});

	it('knocks nothing over for the craft on foot or on the autopilot', () => {
		const [prev, now] = flying({ x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: 3 }, 120);
		let asked = 0;
		const through = () => {
			asked++;
			return [1400];
		};
		const afoot = { ...now, foot: onFootCode.createPilot({ x: 0, y: 0, z: 0 }, 0) } as Run;
		expect(breakThroughStreet(prev, afoot, rules, through).run).toBe(afoot);
		const auto = { ...now, autopilot: {} } as Run;
		expect(breakThroughStreet(prev, auto, rules, through).run).toBe(auto);
		expect(asked).toBe(0);
	});

	const id = layout.buildings.findIndex((b) => b.parts.length > 0);
	const b = layout.buildings[id]!;
	const f = footprintOf(b);
	const top = Math.max(...b.parts.map((p) => p.y1));
	const middle = { x: (f.x0 + f.x1) / 2, z: (f.z0 + f.z1) / 2 };
	const afoot = (at: Vec3): Run =>
		({
			...createRun(rules, 'chase', 0),
			foot: onFootCode.createPilot(at, 0)
		}) as Run;

	it('kills the pilot inside a building as it falls, with Death on (#454)', () => {
		const inside = afoot({ ...middle, y: 1 });
		const down = buildingDown(inside, rules, layout, id);
		expect(down.death.mia).not.toBeNull();
		expect(down.death.mia!.afoot).toBe(true);
		// Death off: the pilot drops through its floors onto the pile instead.
		expect(buildingDown(inside, noDeath, layout, id).death.mia).toBeNull();
	});

	it('spares the pilot outside it, or on its roof, and ignores a building not there', () => {
		const outside = afoot({ x: f.x1 + 5, y: 1, z: middle.z });
		expect(buildingDown(outside, rules, layout, id).death.mia).toBeNull();
		const roof = afoot({ ...middle, y: top });
		expect(buildingDown(roof, rules, layout, id).death.mia).toBeNull();
		const inside = afoot({ ...middle, y: 1 });
		expect(buildingDown(inside, rules, layout, layout.buildings.length + 5)).toBe(inside);
	});
});
