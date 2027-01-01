// No Invid sees or shoots through a solid wall (#4293): not the outer one of a house, not
// one between two of its rooms, and not its far one. A window lets a look or a shot by only
// where the whole of the line is clear.
import { describe, expect, it } from 'vitest';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunStep } from '../run';
import { add, length, scale, sub, type Vec3 } from '../math';
import { ENFORCER, enforcerAt, FRESH, muzzleOf, stepEnforcer } from './enforcer';
import { beamLine } from './enforcerBeam';
import { discsFrom } from './invidDiscs';
import { lines, some, type Line, type Way } from './invidWalls.checks';
import { ROYAL, royalAt, stepRoyal } from './royal';
import { SCOUT, scoutAt, stepScout, type Scout, type ScoutQuarry } from './scout';
import { dataOf, townOf } from './scout.checks';
import { SOLDIER, soldierAt, stepSoldier } from './soldier';
import { stepTrooper, TROOPER, trooperAt } from './trooper';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rules = buildCityRules(dataOf(5, OPEN), code, { sim });
const start = startRun(rules, { from: 'deck', speed: 0, stages: [], draw: 3 });
const DT = 1000 / 60;
const toward = (a: Vec3, b: Vec3) => Math.atan2(b.x - a.x, b.z - a.z);

/** Every kind of Invid with eyes: how high they are, one stood somewhere, and one step of it. */
const KINDS: Record<
	string,
	{
		eye: number;
		make: (yaw: number) => Scout;
		step: (s: Scout, q: ScoutQuarry) => { scout: Scout };
	}
> = {
	Scout: {
		eye: SCOUT.eye,
		make: (yaw) => scoutAt(world, { x: 0, z: 0 }, yaw),
		step: (s, q) => stepScout(s, q, world, DT)
	},
	Soldier: {
		eye: SOLDIER.eye,
		make: (yaw) => soldierAt(world, { x: 0, z: 0 }, yaw),
		step: (s, q) => stepSoldier(s, q, world, DT)
	},
	'Shock Trooper': {
		eye: TROOPER.eye,
		make: (yaw) => {
			const s = trooperAt(world, { x: 0, z: 0 }, yaw, 1, true);
			return { ...s, trooper: { ...s.trooper!, phase: 'up' } };
		},
		step: (s, q) => stepTrooper(s, q, world, DT)
	},
	'pink Royal Command Battloid': {
		eye: ROYAL.eye,
		make: (yaw) => royalAt(world, { x: 0, z: 0 }, yaw, 1, 0, 'pink'),
		step: (s, q) => stepRoyal(s, q, world, DT)
	},
	'green Royal Command Battloid': {
		eye: ROYAL.eye,
		make: (yaw) => royalAt(world, { x: 0, z: 0 }, yaw, 1, 0, 'green'),
		step: (s, q) => stepRoyal(s, q, world, DT)
	},
	Enforcer: {
		eye: ENFORCER.eye,
		make: (yaw) => enforcerAt(world, { x: 0, z: 0 }, yaw),
		step: (s, q) => stepEnforcer(s, q, world, DT)
	}
};

/** How far off a look or a shot from so high can come in at a window and be out by another (m). */
const OFF = (high: number): readonly [number, number] => (high > 5 ? [22, 54] : [12, 40]);
/** The pilot's chest, as the Invid's eyes look for it (guide/alert `glimpse`). */
const CHEST = 1.4;

describe.each(Object.entries(KINDS))('the eyes of a %s (#4293)', (_, { eye, make, step }) => {
	const looks = ({ from, soles }: Line): boolean => {
		const yaw = toward(from, soles);
		const position = { x: from.x, y: 0, z: from.z };
		const s = { ...make(yaw), position, before: { position, heading: yaw } };
		return step(s, { position: soles, afoot: true }).scout.alert.sees;
	};
	const cases: readonly [Way, boolean][] = [
		['wall', false],
		['solid', false],
		['offset', false],
		['windowThenRoom', false],
		['alignedThenRoom', false],
		['window', true],
		['aligned', true]
	];
	it.each(cases)('%s: sees them, %s', (way, seen) => {
		const all = some(3, way, eye, CHEST, OFF(eye));
		expect(all.length, 'lines to look along').toBeGreaterThan(0);
		expect(all.map(looks)).toEqual(all.map(() => seen));
	});
});

function play(run: Run, seconds: number) {
	const steps: RunStep[] = [];
	for (let t = 0; t < seconds * 60 && !run.death.mia; t++) {
		const step = stepRun(run, hands(), rules);
		steps.push(step);
		run = step.run;
	}
	return { run, steps };
}
const met = (p: Vec3, scouts: readonly Scout[], run = start): Run => ({
	...placePilot(run, rules, p, 0),
	scouts
});
const unhurt = (run: Run) => expect([run.death.mia, run.pilotHurt ?? null]).toEqual([null, null]);

/** An Enforcer with its beam just coming on, its muzzle at `from`, at whoever is at `soles`. */
function firing({ from, soles }: Pick<Line, 'from' | 'soles'>): Scout {
	const yaw = toward(from, soles);
	const { z: ahead } = ENFORCER.muzzle;
	const position = { x: from.x - Math.sin(yaw) * ahead, y: 0, z: from.z - Math.cos(yaw) * ahead };
	const s = { ...enforcerAt(world, position, yaw, 50), position };
	const line = beamLine(world, muzzleOf(s), { ...soles, y: soles.y + ENFORCER.at });
	return {
		...s,
		before: { position, heading: yaw },
		enforcer: { ...FRESH, phase: 'beam', aim: soles, line }
	};
}
const BEAM_OFF = OFF(ENFORCER.muzzle.y);
const beams = (way: Way, n = 3) => some(n, way, ENFORCER.muzzle.y, ENFORCER.at, BEAM_OFF);
const hpOf = (run: Run, id: number) => run.ruins?.buildings.hurt[id]?.hp ?? 80;

describe('an Enforcer’s beam (#4293)', () => {
	it.each(['wall', 'solid', 'offset', 'windowThenRoom', 'alignedThenRoom'] as const)(
		'%s: stops there, and nobody behind it is hurt',
		(way) => {
			const all = beams(way);
			expect(all.length).toBeGreaterThan(0);
			for (const l of all) unhurt(play(met(l.soles, [firing(l)]), 1.5).run);
		}
	);

	it('goes in at a window and out at another in line with it, and hurts whoever is there', () => {
		const { foot, windows } = rules;
		const reached = (l: Line) => {
			const way = sub({ ...l.soles, y: l.soles.y + ENFORCER.at }, l.from);
			const far = length(way);
			const dir = scale(way, 1 / far);
			const gone = new Set(windows!.all.map((p) => p.id));
			// Nothing else in the line of it: a sofa, a tree.
			return (
				foot!.code.traceBeam(l.from, dir, far, foot!.world, windows!, gone, []).lands === 'none'
			);
		};
		for (const way of ['window', 'aligned'] as const) {
			let tried = 0;
			for (const l of lines(way, ENFORCER.muzzle.y, ENFORCER.at, BEAM_OFF)) {
				if (!reached(l)) continue;
				expect(play(met(l.soles, [firing(l)]), 1.5).run.death.mia, way).not.toBeNull();
				if (++tried === 2) break;
			}
			expect(tried, way).toBeGreaterThan(0);
		}
	});

	it('does not hurt somebody who gets behind cover while it is on', () => {
		const [l] = beams('solid', 1);
		const yaw = toward(l!.from, l!.soles);
		const aside = add(l!.soles, { x: Math.cos(yaw) * 4, y: 0, z: -Math.sin(yaw) * 4 });
		const first = play(met(aside, [firing(l!)]), 0.6);
		expect(first.steps.at(-1)!.scouts?.heavy?.beam).toBeDefined();
		const then = play(met(l!.soles, first.run.scouts!, first.run), 1);
		expect(then.steps[0]!.scouts?.heavy?.beam).toBeDefined();
		unhurt(then.run);
	});

	it('does not hurt somebody pressed to the other side of the wall it hits', () => {
		const pressed = beams('wall').flatMap((l) => {
			const { from, soles } = l;
			const way = sub(soles, from);
			// Half a metre in from where the line meets the outside of the house.
			const flat = scale({ ...way, y: 0 }, 1 / Math.hypot(way.x, way.z));
			const { x0, x1, z0, z1 } = sim.layout.buildings[l.building]!.parts[0]!;
			for (let d = 0; d < 60; d += 0.05) {
				const p = add({ ...from, y: soles.y }, scale(flat, d));
				if (p.x > x0 + 0.75 && p.x < x1 - 0.75 && p.z > z0 + 0.75 && p.z < z1 - 0.75)
					return [{ ...l, soles: p }];
			}
			return [];
		});
		expect(pressed.length).toBeGreaterThan(0);
		for (const l of pressed) unhurt(play(met(l.soles, [firing(l)]), 1).run);
	});

	it('still wrecks the house they are behind', () => {
		const [l] = beams('solid', 1);
		const { run, steps } = play(met(l!.soles, [firing(l!)]), 2.4);
		unhurt(run);
		expect(80 - hpOf(run, l!.building)).toBeGreaterThan(38);
		expect(steps.some((s) => s.tremors?.some((t) => t.kind === 'beam'))).toBe(true);
	});
});

describe('every other Invid’s shot stops at a wall (#4293)', () => {
	const up = 1.1;
	const [l] = some(1, 'solid', 2, up, [12, 40]);
	const { from, soles } = l!;
	const chest = { ...soles, y: soles.y + up };
	const dir = scale(sub(chest, from), 1 / length(sub(chest, from)));
	const near = met(soles, []);
	const quarry = { position: soles, afoot: true };
	const { soldiers, troopers, royals } = rules.scouts!;
	const by = soldierAt(world, { x: from.x, z: from.z }, toward(from, soles), 3);
	const discs = (who?: 'scout' | 'royalCommand') =>
		discsFrom('t', [from], chest).map((d) => (who ? { ...d, who } : d));
	const flies = (run: Run) => {
		const hits: number[] = [];
		for (let t = 0; t < 60 * 5 && (run.discs?.length || run.swarm?.length); t++) {
			const a = troopers!.flying(run, [], quarry, rules);
			const b = royals!.swarming(a.run, [], quarry, rules);
			hits.push([...a.landed, ...b.landed].filter((d) => d.hit).length);
			run = b.run;
		}
		expect(hits.length).toBeGreaterThan(5);
		expect(hits.reduce((a, b) => a + b, 0)).toBe(0);
		return run;
	};
	it('a Soldier’s laser', () => {
		const { run, beams } = soldiers!.firing(
			near,
			[{ scout: by, beam: { from, dir } }],
			quarry,
			rules
		);
		expect(beams).toHaveLength(1);
		expect(beams[0]!.hit).toBeUndefined();
		expect(length(sub(beams[0]!.to, from))).toBeLessThan(length(sub(chest, from)));
		unhurt(run);
	});
	it.each([['scout'], ['royalCommand'], [undefined]] as const)('discs: %s', (who) => {
		unhurt(flies({ ...near, discs: discs(who) }));
	});
	it('a Royal Command Battloid’s missiles', () => {
		const missile = {
			...{ id: 'r', by: 3, nth: 0, at: from, before: from, from, dir, aim: chest },
			...{ ageMs: 900, blind: true as const }
		};
		unhurt(flies({ ...near, swarm: [missile] }));
	});
});
