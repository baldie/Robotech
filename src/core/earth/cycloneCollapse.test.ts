// A building that comes down on the Cyclone's rider takes the Cyclone with them
// (#4467), as every other end on it does (#2902, garageStep).
import { describe, expect, it } from 'vitest';
import { RUIN } from '../city/ruin';
import type { RuinSim } from '../city/ruinSim';
import { createArmour, standsArmoured } from '../drive/armour';
import type { Drive } from '../drive';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { code, hands } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunStep } from '../run';
import { dataOf, townOf } from './scout.checks';

const { sim } = townOf(5);
const rules = buildCityRules(dataOf(5, '&scout=off'), code, { sim });
const kit = rules.drive!;
const bike = kit.cars.find((c) => c.cls === 'cyclone')!;
const station = sim.layout.buildings.findIndex((b) => !!b.prefab?.whole);
const CLOCK = 10_000;
const FALL = CLOCK + STEP_MS;

/** On the Cyclone at `x`, `z`, the gas station coming down on the next step. */
function ridingAt(x: number, z: number, over: Partial<Drive> = {}): Run {
	const start = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const drive: Drive = {
		...kit.code.boardCar({ car: bike, runs: true }, start.cars, kit.tuning),
		...{ x, y: 0, z, vx: 0, vz: 0 },
		...over
	};
	const foot = kit.code.seatedPilot(start.foot!, drive, kit.code.STILL, rules.foot!.tuning);
	const ruins = rules.ruins as RuinSim;
	const rumbleAt = FALL / 1000 - RUIN.rumbleS;
	ruins.stand(undefined, rumbleAt * 1000);
	ruins.ruins.finish(station, rumbleAt, { x, y: 0, z }, null);
	ruins.ruins.step(rumbleAt);
	const cars = (start.cars ?? []).filter((c) => c.id !== bike.id);
	return { ...start, clock: CLOCK, drive, foot, footBefore: foot, cars, ruins: ruins.state };
}

/** The middle of the station's canopy: the part that stands open underneath. */
function underCanopy() {
	const { parts } = sim.layout.buildings[station]!;
	const { x0, x1, z0, z1 } = parts.find((p) => p.y1 >= 4) ?? parts[0]!;
	return [(x0 + x1) / 2, (z0 + z1) / 2] as const;
}

const blasts = (steps: readonly RunStep[]) =>
	steps.flatMap((s) => s.carBlasts ?? []).filter((b) => b.id === bike.id);

describe('a building coming down on the Cyclone’s rider (#4467)', () => {
	const armour = { ...createArmour(), k: 1, up: true };
	it.each([
		['riding', {}],
		['in its armour', { armour }]
	])('takes the Cyclone with them, once: %s', (_, over) => {
		const run = ridingAt(...underCanopy(), over);
		expect(standsArmoured(run.drive)).toBe('armour' in over);
		const fell = stepRun(run, hands(), rules);
		expect(fell.ruins?.events).toContainEqual(
			expect.objectContaining({ kind: 'fall', building: station })
		);
		expect(fell.run.death.mia?.building).toBe(station);
		expect(fell.run.drive).toMatchObject({ id: bike.id, blown: true, dead: true, health: 0 });
		expect(fell.drive?.lost).toBe(true);
		expect(blasts([fell])).toHaveLength(1);
		// Nobody is left to ride a spare: no garage opens.
		expect(fell.run.garages?.open).toEqual([]);
		// The world held after it, it blows no more.
		const steps = [fell];
		for (let t = 0; t < 30; t++) steps.push(stepRun(steps.at(-1)!.run, hands(), rules));
		expect(blasts(steps)).toHaveLength(1);
	});

	it('leaves the Cyclone of a rider clear of it alone', () => {
		const { lot } = sim.layout.buildings[station]!;
		const fell = stepRun(ridingAt(lot.x0 - 30, (lot.z0 + lot.z1) / 2), hands(), rules);
		expect(fell.ruins?.events?.some((e) => e.kind === 'fall')).toBe(true);
		expect(fell.run.death.mia).toBeNull();
		expect(fell.run.drive?.blown).toBeUndefined();
		expect(blasts([fell])).toHaveLength(0);
	});
});
