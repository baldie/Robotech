// The Cyclone armour's missiles at a home's open doorway (#3543), as the game plays it:
// in at it as the armour's gun is (#3498), and stopped by whatever stops the gun.
import { describe, expect, it } from 'vitest';
import type { Pane } from '../city/glass';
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
import { homeOpening, openFloor } from './homeInterior';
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
const homes = homesOf(sim.layout.buildings);
const DOORS = homes.flatMap((h) =>
	insides
		.interiorFor(h.building)
		.doors.map((d) => ({ d, lot: h.b.lot, name: `${h.id} ${d.back ? 'back' : 'front'}` }))
);
/** An opening in a wall: its two ends, and the way out of it. */
type Gap = Pick<StreetDoor, 'a' | 'b' | 'out'>;
/** `off` metres out from the middle of the doorway, `left` of straight before it, at height `y`. */
const spot = (d: Gap, off: number, left = 0, y = 0): Vec3 => ({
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
function before(d: Gap, off: number, scouts: Scout[], up = 1.1): Run {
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
const soldier = (d: Gap, off: number): Scout => {
	const position = spot(d, off, 0, off < 0 ? 0.3 : 0);
	const s = soldierAt(world, position, Math.atan2(d.out[0], d.out[1]));
	return { ...s, position, before: { ...s.before, position } };
};
const FIRE = hands({ fire: () => true });
const MISSILES = hands({ missile: () => true });
/** What a gun's round, or a salvo, takes off the only Soldier there is, who stands where it is. */
function takes(run: Run, by: 'gun' | 'salvo', r = rules): number {
	const [held] = run.scouts!;
	let most = 0;
	const ticks = by === 'gun' ? 1 : 70;
	for (let t = 0; t < ticks; t++) {
		const stood = { ...run, scouts: [held!] };
		run = stepRun(stood, t ? hands() : by === 'gun' ? FIRE : MISSILES, r).run;
		const left = run.scouts?.[0]?.health.left ?? 0;
		most = Math.max(most, SOLDIER.health - left);
	}
	return most;
}

describe('the armour’s missiles at a home’s open doorway (#3543)', () => {
	it.each([1.5, 3])('hurt a Soldier %d m inside, as its gun does', (deep) => {
		expect(DOORS.length).toBeGreaterThan(30);
		const seen = DOORS.filter(({ d }) => takes(before(d, 6, [soldier(d, -deep)]), 'gun') > 0);
		// The gun is the control: furniture or a room's wall may stand before one of them.
		expect(seen.length).toBeGreaterThan(25);
		const unhurt = seen.filter(({ d }) => !takes(before(d, 6, [soldier(d, -deep)]), 'salvo'));
		expect(unhurt.map((x) => x.name)).toEqual([]);
	});

	it('hurt one behind a home’s broken window, as its gun does', () => {
		const atHome = (p: Pane) =>
			homes.some(({ b: { lot: l } }) => p.x > l.x0 && p.x < l.x1 && p.z > l.z0 && p.z < l.z1);
		const low = rules.windows!.all.filter((p) => p.open && p.y < 3 && atHome(p));
		const seen = low
			.filter((_, i) => i % 4 === 0)
			.map((p) => {
				// From 5 m, this side of the yards’ fences.
				const end = (k: number) => [p.x + p.along[0] * k, p.z + p.along[1] * k] as const;
				const d = { a: end(-p.width / 2), b: end(p.width / 2), out: p.out };
				return { name: p.id, run: before(d, 5, [soldier(d, -2)], p.y) };
			})
			.filter(({ run }) => takes(run, 'gun') > 0);
		expect(seen.length).toBeGreaterThan(20);
		// Most sills are too high for a lock, so a pair flies in either side of the reticle. At
		// one a yard's prop stops the pair on its left, and the frame the pair on its right.
		const unhurt = seen.filter(({ run }) => !takes(run, 'salvo')).map((x) => x.name);
		expect(unhurt.length, unhurt.join()).toBeLessThan(2);
	});

	it('hurt one upstairs under the hole in a hurt home’s roof, from over it', () => {
		const from = before(DOORS[0]!.d, 6, [soldier(DOORS[0]!.d, 0)]);
		const names = homes.flatMap(({ b, id }) => {
			const hole = homeOpening(b, id);
			if (!hole) return [];
			const at = { x: (hole.x0 + hole.x1) / 2, y: openFloor(b, id), z: (hole.z0 + hole.z1) / 2 };
			const [one] = from.scouts!;
			const scouts = [{ ...one!, position: at, before: { ...one!.before, position: at } }];
			// In the air on its jump, looking down at it from one side or another.
			const seen = [0, 1, 2, 3].flatMap((turn) =>
				[0, 0.1, 0.2].flatMap((more) => {
					const yaw = (turn * Math.PI) / 2;
					const [back, up] = [3, 8];
					const position = {
						x: at.x - Math.sin(yaw) * back,
						y: at.y + up,
						z: at.z - Math.cos(yaw) * back
					};
					const pitch = more - Math.atan2(up + 0.6, back);
					const foot = { ...from.foot!, position, yaw, facing: yaw, pitch, grounded: false };
					const drive = { ...from.drive!, ...position, heading: yaw };
					const run: Run = { ...from, scouts, foot, drive };
					return takes(run, 'gun') > 0 ? [run] : [];
				})
			);
			for (const run of seen) expect(takes(run, 'salvo'), id).toBeGreaterThan(0);
			return seen.length ? [id] : [];
		});
		expect(names.length).toBeGreaterThan(4);
	});

	it('go no further than its rooms, and nowhere through a wall', () => {
		let deepest = 0;
		const bad = DOORS.filter((_, i) => i % 3 === 0).flatMap(({ d, lot, name }) => {
			let run = before(d, 6, []);
			const out: string[] = [];
			for (let t = 0; t < 70; t++) {
				const step = stepRun(run, t ? hands() : MISSILES, rules);
				run = step.run;
				for (const { at } of step.armour?.bursts ?? []) {
					const deep = (d.a[0] - at.x) * d.out[0] + (d.a[1] - at.z) * d.out[1];
					deepest = Math.max(deepest, deep);
					const inLot = at.x > lot.x0 && at.x < lot.x1 && at.z > lot.z0 && at.z < lot.z1;
					if (deep > 0.5 && !inLot) out.push(`${name}: ${deep.toFixed(1)}`);
				}
			}
			// The same doorway with nothing open there: a wall, and its Soldier safe behind it.
			const shut = { ...rules, windows: { ...rules.windows!, all: [], doors: [] } };
			if (takes(before(d, 6, [soldier(d, -2)]), 'salvo', shut)) out.push(`${name}: through`);
			return out;
		});
		expect(bad).toEqual([]);
		expect(deepest).toBeGreaterThan(3);
	});
});
