// The town's own weapons, windows, blasts and falling houses as evidence (#4057), each
// played through `stepRun` in the real Earth town: ./colony.md has the table.
import { describe, expect, it } from 'vitest';
import { groundTop } from '../../../src/core/city/ground';
import { footprintOf } from '../../../src/core/city/ruin';
import { ARMOUR, standsArmoured } from '../../../src/core/drive/armour';
import { withColony } from '../../../src/core/earth/colony';
import type { Occurrence } from '../../../src/core/earth/colony/evidence';
import { wentOff } from '../../../src/core/earth/colony/bangs';
import { MINE } from '../../../src/core/earth/mines';
import { royalAt } from '../../../src/core/earth/royal';
import { scoutAt } from '../../../src/core/earth/scout';
import { trooperAt } from '../../../src/core/earth/trooper';
import { STEP_MS } from '../../../src/core/loop';
import { placePilot } from '../../../src/core/onfoot/placePilot';
import type { Vec3 } from '../../../src/core/math';
import type { Run, RunRules, RunStep } from '../../../src/core/run';
import type { Beat } from './cases';
import { playOn, withoutColony } from './colony.inject';
import { beginRun, make, rulesFor } from './runner';

const FOOT = make({ scenario: 'stand', town: 5, rng: 1, scouts: 1 });
/** The town afresh, nobody else in it unless `scouts` says so. */
function begin(c = FOOT): { rules: RunRules; plain: RunRules; run: Run } {
	const plain = rulesFor(c);
	const rules = withColony(plain);
	return { rules, plain, run: { ...beginRun(c, rules), scouts: [] } };
}
const plainly = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
const all = (steps: readonly RunStep[]): Occurrence[] =>
	steps.flatMap(({ run }) => [...run.colony!.sealed]);
const keys = (steps: readonly RunStep[]) => all(steps).map((o) => o.key);
const of = (steps: readonly RunStep[], source: Occurrence['source']) =>
	all(steps).filter((o) => o.source === source);
const press = (what: NonNullable<Beat['press']>[number], from = 0): Beat => ({
	...{ from, ticks: 1 },
	press: [what]
});

/** Out on the main street, on the Cyclone and in its armour, facing +x. */
function armoured() {
	const town = begin();
	const { rules, run } = town;
	const c = { ...FOOT, player: { ...FOOT.player, x: -40, z: 0, yaw: Math.PI / 2, ride: 0 } };
	const riding: Run = { ...beginRun(c, rules), scouts: [] };
	expect(run.drive).toBeFalsy();
	const changed = playOn(
		riding,
		rules,
		[press('transform')],
		Math.ceil(ARMOUR.changeMs / STEP_MS) + 3
	).at(-1)!.run;
	expect(standsArmoured(changed.drive)).toBe(true);
	return { ...town, riding, run: changed };
}

describe('the Cyclone’s guns and missiles (#4057)', () => {
	it('in armour: each shot goes off once and strikes once, later, somewhere else', () => {
		const { rules, run } = armoured();
		// Down at the road ahead.
		const down = { ...run, foot: { ...run.foot!, pitch: -0.12 } };
		const steps = playOn(down, rules, [{ from: 0, ticks: 60, fire: true }], 100);
		const shots = steps.flatMap((s) => s.armour?.shot ?? []);
		expect(shots.length).toBeGreaterThan(2);
		expect(shots.every((s) => s.lands === 'world')).toBe(true);
		const muzzles = of(steps, 'weapon');
		const strikes = of(steps, 'impact').filter((o) => o.key === 'armour:strike');
		expect(muzzles.map((o) => [o.key, o.cue.at])).toEqual(
			shots.map((s) => ['armour:muzzle', s.from])
		);
		expect(strikes.map((o) => o.cue.at)).toEqual(shots.map((s) => s.to));
		expect(strikes[0]!.onset).toBeGreaterThan(muzzles[0]!.onset);
		// Heard by a Soldier already, and felt by nobody.
		expect(muzzles[0]!.cue).toMatchObject({ echo: ['sound'] });
		expect(muzzles[0]!.cue.channels).not.toHaveProperty('pulse');
	});

	it('a missile leaving is one thing and its burst another, and an empty press is neither', () => {
		const { rules, run } = armoured();
		const down = { ...run, foot: { ...run.foot!, pitch: -0.12 } };
		const steps = playOn(down, rules, [press('missile'), press('missile', 40)], 150);
		expect(steps.filter((s) => s.armour?.empty)).toHaveLength(1);
		const left = steps.filter((s) => s.armour?.launched);
		const burst = steps.flatMap((s) => s.armour?.bursts ?? []);
		expect(burst).toHaveLength(ARMOUR.missiles.salvo);
		expect(of(steps, 'weapon').map((o) => o.key)).toEqual(left.map(() => 'armour:launch'));
		const blasts = of(steps, 'blast');
		expect(blasts.map((o) => o.cue.at)).toEqual(burst.map((b) => b.at));
		expect(blasts.every((o) => o.danger && o.cue.echo.join() === 'sound,shake')).toBe(true);
		// Out of its forearms, and a good way off.
		const [from] = of(steps, 'weapon');
		expect(from!.cue.at.y).toBeCloseTo(ARMOUR.shoulder, 1);
		expect(blasts[0]!.cue.at.x - from!.cue.at.x).toBeGreaterThan(5);
	});

	it('from the saddle: it is seen and heard, and no Protoculture is felt', () => {
		const { rules, riding } = armoured();
		const steps = playOn(riding, rules, [press('shoot')], 60);
		const shot = steps[0]!.blaster!;
		expect(shot).toMatchObject({ saddle: true });
		const [gun] = of(steps, 'weapon');
		const rest = of(steps, 'impact');
		expect(gun).toMatchObject({ key: 'saddle:muzzle', source: 'weapon' });
		expect(Object.keys(gun!.cue.channels)).toEqual(['flash', 'sound']);
		expect(gun!.cue.echo).toEqual(['sound']);
		expect(rest.map((o) => o.key)).toEqual(shot.shot!.lands === 'world' ? ['saddle:strike'] : []);
	});
});

/** `run` with mines at `spots`: the first is due in `ticks`, the rest wait on something else. */
const mined = (run: Run, spots: readonly Vec3[], ticks: number | null): Run => ({
	...run,
	mines: {
		...{ held: false, next: spots.length },
		set: spots.map((at, id) => ({
			...{ id, at, yaw: 0, setAt: run.clock },
			...(id || ticks === null ? {} : { goesAt: run.clock + ticks * STEP_MS })
		}))
	}
});
/** Open road, well clear of the pilot. */
const ROAD = { x: -40, y: 0, z: 0 };
const ALONG = { ...ROAD, x: ROAD.x + MINE.chain - 1 };
const away = (run: Run, rules: RunRules) => placePilot(run, rules, { x: -420, y: 0, z: -300 }, 0);

describe('blasts (#4057)', () => {
	it('one that sets off another is two, each once, where and when it went', () => {
		const { rules, run } = begin();
		const steps = playOn(mined(away(run, rules), [ROAD, ALONG], 5), rules, [], 60);
		const blew = steps.flatMap((s, t) => (s.mines?.blew ?? []).map((at) => ({ t: t + 1, at })));
		expect(blew).toHaveLength(2);
		const blasts = of(steps, 'blast');
		expect(blasts.map((o) => o.key)).toEqual(blew.map((b) => `mine:${b.t}:0`));
		expect(blasts.map((o) => ({ t: o.onset, at: o.cue.at }))).toEqual(blew);
		// The bang and its smoke are one, and there is more to see of it after.
		expect(all(steps).filter((o) => o.key.startsWith('mine'))).toHaveLength(2);
		expect(Object.keys(blasts[0]!.cue.channels)).toEqual(['sight', 'flash', 'sound', 'shake']);
		expect(blasts[0]!.cue.life).toBeGreaterThan(60);
		expect(blasts[1]!.onset - blasts[0]!.onset).toBeGreaterThanOrEqual(
			Math.floor(MINE.chainMs / STEP_MS)
		);
	});

	it('a car whose fuel goes, and the mine beside it that it sets off, are two as well', () => {
		const { rules, run } = begin();
		const { cars } = rules.drive!;
		const car = cars.find((c) => c.cls === 'car')!;
		const burning = {
			...{ id: car.id, ...ROAD, heading: 0, health: 0, dead: true },
			burning: { until: run.clock + 5 * STEP_MS }
		};
		const mine = { ...ROAD, x: ROAD.x + MINE.chain - 1 };
		const start = { ...mined(away(run, rules), [mine], null), cars: [burning] };
		const steps = playOn(start, rules, [], 60);
		expect(steps.flatMap((s) => s.carBlasts ?? [])).toHaveLength(1);
		const [fuel, next, ...more] = of(steps, 'blast');
		expect([fuel!.key, next!.key, more]).toEqual([`car:${car.id}`, `mine:${next!.onset}:0`, []]);
		expect(next!.onset).toBeGreaterThan(fuel!.onset);
		// A Soldier has heard nothing of a car by any older path, and the ground shook for both.
		expect([fuel!.cue.echo, next!.cue.echo]).toEqual([['shake'], ['sound', 'shake']]);
	});

	it('are seen in the open, and not at all by a Scout with a house between', () => {
		const { rules, run } = begin();
		const { world } = rules.scouts!;
		const { layout } = world;
		const b = layout.buildings.find((o) => {
			const p = footprintOf(o);
			return !o.prefab && o.parts[0]!.y1 >= 4 && p.x1 - p.x0 > 6;
		})!;
		const p = footprintOf(b);
		const x = (p.x0 + p.x1) / 2;
		// Off its south side, a Scout on the north of it looking that way, and one on the south.
		const at = { x, y: 0, z: p.z0 - 7 };
		const north = { ...scoutAt(world, { x, z: p.z1 + 5 }, Math.PI), id: 1 };
		const south = { ...scoutAt(world, { x: x + 14, z: p.z0 - 7 }, -Math.PI / 2), id: 2 };
		const start = { ...mined(away(run, rules), [at], 0), scouts: [north, south] };
		const [step] = playOn(start, rules, [], 1);
		expect(keys([step!])).toContain('mine:1:0');
		const [hid, saw] = step!.run.scouts!;
		// Of the blast; what windows it broke round the corner are another matter.
		expect(hid!.senses ?? []).not.toContainEqual(
			expect.objectContaining({ by: expect.arrayContaining(['flash']) })
		);
		expect(saw!.senses![0]).toMatchObject({ by: ['sight', 'flash'], where: { kind: 'patch' } });
	});
});

describe('a house coming down (#4057)', () => {
	it('is one collapse as it starts to go, apart from the mines that felled it, and seen over its walls', () => {
		const { rules, run } = begin();
		const { world } = rules.scouts!;
		const house = world.layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 === 4);
		const p = footprintOf(world.layout.buildings[house]!);
		const z = (p.z0 + p.z1) / 2;
		const spots = [0, 1, 2, 3, 4].map((k) => ({ x: p.x0 - 1, y: 0, z: z + k * 0.1 }));
		const steps = playOn(mined(away(run, rules), spots, 0), rules, [], 900);
		const fall = steps.findIndex((s) =>
			s.ruins?.events?.some((e) => e.kind === 'fall' && e.building === house)
		);
		expect(fall).toBeGreaterThan(0);
		const down = of(steps, 'collapse').filter((o) => o.key === `house:${house}`);
		expect(down).toHaveLength(1);
		expect(down[0]).toMatchObject({ onset: fall + 1, danger: true });
		expect(of(steps, 'blast')).toHaveLength(5);
		// One looking at it from across the way, as it goes.
		const before = steps[fall - 1]!.run;
		const watcher = { ...scoutAt(world, { x: p.x0 - 16, z }, Math.PI / 2), id: 1 };
		const [seen] = playOn({ ...before, scouts: [watcher] }, rules, [], 1);
		expect(seen!.run.scouts![0]!.senses).toContainEqual(
			expect.objectContaining({ by: ['sight'], where: expect.objectContaining({ kind: 'patch' }) })
		);
	});
});

describe('who has it (#4058)', () => {
	/** The ways each of `scouts` had what happened under `key`, on the first of `steps` it did. */
	const waysOf = (steps: readonly RunStep[], key: string) => {
		const step = steps.find((s) => s.run.colony!.sealed.some((o) => o.key === key));
		expect(step, key).toBeDefined();
		return step!.run.scouts!.map((s) => (s.senses ?? []).flatMap((o) => o.by));
	};

	it('a Royal hears the armour’s guns and its missiles leave, marked as heard already', () => {
		const { rules, run } = armoured();
		// Its back to them.
		const royal = royalAt(rules.scouts!.world, { x: 20, z: 0 }, Math.PI / 2, 1, 0, 'pink');
		for (const [beat, key] of [
			[{ from: 0, ticks: 1, fire: true }, 'armour:muzzle'],
			[press('missile'), 'armour:launch']
		] as const) {
			const steps = playOn({ ...run, scouts: [royal] }, rules, [beat], 10);
			expect(waysOf(steps, key)[0], key).toContain('sound');
			const step = steps.find((s) => s.run.colony!.sealed.some((o) => o.key === key))!;
			expect(step.run.scouts![0]!.senses).toContainEqual(expect.objectContaining({ echo: true }));
		}
	});

	it('a Shock Trooper under the ground feels a mine, a car and a house come down', () => {
		const { rules, run } = begin();
		const { world } = rules.scouts!;
		const under = trooperAt(world, { x: ROAD.x + 30, z: ROAD.z }, 0, 1);
		expect(under.trooper!.phase).toBe('under');
		const car = rules.drive!.cars.find((c) => c.cls === 'car')!;
		const burning = {
			...{ id: car.id, ...ROAD, heading: 0, health: 0, dead: true },
			burning: { until: run.clock + 5 * STEP_MS }
		};
		const start = {
			...mined(away(run, rules), [{ ...ROAD, x: ROAD.x - 20 }], 2),
			...{ cars: [burning], scouts: [under] }
		};
		const steps = playOn(start, rules, [], 20);
		expect(waysOf(steps, of(steps, 'blast').find((o) => o.key.startsWith('mine'))!.key)).toEqual([
			['shake']
		]);
		expect(waysOf(steps, `car:${car.id}`)).toEqual([['shake']]);
		// Any house at all, told as it starts down.
		world.layout.buildings.forEach((_, building) => {
			const events = [{ kind: 'fall' as const, building }];
			const [fact] = wentOff({
				...{ was: run, rules, tick: 1 },
				step: { run, contact: null, hit: null, ruins: { events } }
			});
			const { at, radius } = fact!;
			const over = at.y - groundTop(world.layout, at.x, at.z);
			expect(over, `house ${building}`).toBeLessThanOrEqual(1 + radius!);
		});
	});
});

describe('what the game does with it', () => {
	it('is nothing: missiles, mines and broken glass play out just as without', () => {
		const [a, b] = [armoured(), armoured()];
		const script: Beat[] = [
			press('missile'),
			{ from: 20, ticks: 60, fire: true },
			press('missile', 90)
		];
		const start = (r: Run, rules: RunRules): Run => ({
			...mined(r, [{ x: r.drive!.x + 25, y: 0, z: 2 }], 30),
			scouts: [{ ...scoutAt(rules.scouts!.world, { x: r.drive!.x + 40, z: 0 }, 0), id: 1 }]
		});
		const on = playOn(start(a.run, a.rules), a.rules, script, 200);
		const off = playOn(start(withoutColony(b.run), b.plain), b.plain, script, 200);
		expect(all(on).length).toBeGreaterThan(5);
		on.forEach((step, t) =>
			expect(plainly({ ...step, run: withoutColony(step.run) }), `tick ${t}`).toEqual(
				plainly(off[t])
			)
		);
	});
});
