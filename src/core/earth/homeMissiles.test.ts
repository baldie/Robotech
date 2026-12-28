// The Cyclone armour's missiles at a home's open doorway (#3543), as the game plays it:
// in at it as the armour's gun is (#3498), and stopped by whatever stops the gun.
import { describe, expect, it } from 'vitest';
import { createInteriors, type StreetDoor } from '../city/interior';
import { citySim } from '../city/simCity';
import type { Drive } from '../drive';
import { ARMOUR, createArmour, standsArmoured } from '../drive/armour';
import type { Vec3 } from '../math';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { SHOULDER } from '../onfoot/camera';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run } from '../run';
import { homesOf } from './homes.checks';
import type { Scout } from './scout';
import { townOf } from './scout.checks';
import { SOLDIER, soldierAt } from './soldier';

const SEARCH = '?biome=earth&cityseed=5&bigger=waves&saddlegun=off';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const { world } = townOf(5, '&bigger=waves&saddlegun=off');
const insides = createInteriors(sim.layout, sim.layout.buildings.length);
const DOORS = homesOf(sim.layout.buildings).flatMap((h) =>
	insides
		.interiorFor(h.building)
		.doors.map((d) => ({ d, name: `${h.id} ${d.back ? 'back' : 'front'}` }))
);
/** `off` metres out from the middle of the doorway, `left` of straight before it, at height `y`. */
const spot = (d: StreetDoor, off: number, left = 0, y = 0): Vec3 => ({
	x: (d.a[0] + d.b[0]) / 2 + d.out[0] * off + d.out[1] * left,
	y,
	z: (d.a[1] + d.b[1]) / 2 + d.out[1] * off - d.out[0] * left
});

const riding = ((): Run => {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	const on = stepRun(
		placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0),
		use,
		rules
	).run;
	expect(on.drive?.cls).toBe('cyclone');
	return on;
})();

/** Stood in armour `off` m before the doorway, the reticle on what is `up` m over its middle. */
function before(d: StreetDoor, off: number, scouts: Scout[], up = 1.1): Run {
	const { x, z } = spot(d, off, SHOULDER.right);
	const heading = Math.atan2(-d.out[0], -d.out[1]);
	const armour = { ...createArmour(), k: 1, up: true };
	const drive: Drive = { ...riding.drive!, x, y: 0, z, heading, vx: 0, vz: 0, armour };
	const pitch = Math.atan2(up - (ARMOUR.legs.height - 0.12 + SHOULDER.up), off);
	const foot = { ...riding.foot!, position: { x, y: 0, z }, yaw: heading, facing: heading, pitch };
	const run: Run = { ...riding, drive, foot, tank: { level: 10, max: 10 }, scouts };
	expect(standsArmoured(run.drive)).toBe(true);
	return run;
}
/** A Soldier `off` m out from the doorway (in past it, below 0), looking out. */
const soldier = (d: StreetDoor, off: number): Scout => {
	const position = spot(d, off, 0, off < 0 ? 0.3 : 0);
	const s = soldierAt(world, position, Math.atan2(d.out[0], d.out[1]));
	return { ...s, position, before: { ...s.before, position } };
};
const FIRE = hands({ fire: () => true });
const MISSILES = hands({ missile: () => true });
/** What a gun's round, or a salvo, takes off the only Soldier there is, who stands where it is. */
function takes(run: Run, by: 'gun' | 'salvo'): number {
	const [held] = run.scouts!;
	const ticks = by === 'gun' ? 1 : 70;
	for (let t = 0; t < ticks; t++) {
		const stood = { ...run, scouts: [held!] };
		run = stepRun(stood, t ? hands() : by === 'gun' ? FIRE : MISSILES, rules).run;
		const left = run.scouts?.[0]?.health.left ?? 0;
		if (left < SOLDIER.health) return SOLDIER.health - left;
	}
	return 0;
}

describe('the armour’s missiles at a home’s open doorway (#3543)', () => {
	it.each([1.5, 2, 3])('hurt a Soldier %d m inside, as its gun does', (deep) => {
		expect(DOORS.length).toBeGreaterThan(30);
		const seen = DOORS.filter(({ d }) => takes(before(d, 6, [soldier(d, -deep)]), 'gun') > 0);
		// The gun is the control: furniture or a room's wall may stand before one of them.
		expect(seen.length).toBeGreaterThan(25);
		const unhurt = seen.filter(({ d }) => !takes(before(d, 6, [soldier(d, -deep)]), 'salvo'));
		expect(unhurt.map((x) => x.name)).toEqual([]);
	});
});
