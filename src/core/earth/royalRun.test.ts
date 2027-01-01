// The pink Royal Command Battloid in a run of the Earth town (#3432): when it comes, what sets it off, and what it does to you and the houses.
import { describe, expect, it } from 'vitest';
import { RUIN } from '../city/ruin';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { applyHit, stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import type { Vec3 } from '../math';
import { invidCrushed } from '../worldStep';
import { ROYAL, royalAt, type RoyalMind } from './royal';
import { isRuinId } from './ruinPlans';
import { SWARM } from './royalSwarm';
import { scoutAt, scoutUp, type Scout } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';
import { tremorFelt } from './tremors';
import {
	blackCount,
	greenCount,
	invidCount,
	pinkCount,
	soldierCount,
	trooperCount
} from './waveCounts';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rulesFor = (words: string): RunRules =>
	buildCityRules(dataOf(5, `${OPEN}${words}`), code, { sim });
const begin = (r: RunRules): Run => startRun(r, { from: 'deck', speed: 0, stages: [], draw: 3 });
const rules = rulesFor('');
const isRoyal = (s: Scout) => s.kind === 'royalCommand';
const STILL = hands();
const EAST = Math.PI / 2;
/** The hand blaster, once. */
const shoots = hands({ shoot: () => true });
const HERE = at(0, 0);

function play(
	run: Run,
	seconds: number,
	input: RunInput | ((t: number, run: Run) => RunInput) = STILL,
	r = rules
) {
	const steps: RunStep[] = [];
	for (let t = 0; t < seconds * 60 && !run.death.mia; t++) {
		const step = stepRun(run, typeof input === 'function' ? input(t, run) : input, r);
		steps.push(step);
		run = step.run;
	}
	return { run, steps };
}
/** The pilot in the main street looking along it (`yaw`), the pink one hanging `off` m to the west of them. */
function met(
	off: number,
	mind: Partial<RoyalMind> = {},
	yaw = -EAST,
	rest: Partial<Run> = {}
): Run {
	const run = placePilot(begin(rules), rules, HERE, yaw);
	const s = royalAt(world, { x: -off, z: 0 }, EAST, 50, 5);
	return { ...run, scouts: [{ ...s, royal: { ...s.royal!, ...mind } }], ...rest };
}
const did = (steps: readonly RunStep[]) => steps.flatMap((s) => (s.scouts ? [s.scouts] : []));
const ROUSED = { roused: { ms: 5000, quietMs: 0 } } as const;

describe('when it comes (#3432)', () => {
	it('is first in the seventh wave with Scouts alone, then in the eighth and every third after it, one at a time (#4358)', () => {
		const counts = Array.from({ length: 40 }, (_, k) => pinkCount(k));
		expect(counts.flatMap((n, k) => (n ? [k + 1] : []))).toEqual([
			7,
			8,
			11,
			14,
			...Array.from({ length: 25 }, (_, i) => 16 + i)
		]);
		expect(Math.max(...counts)).toBe(1);
		expect(soldierCount(6) + trooperCount(6)).toBe(0);
		for (const wave of [7, 9, 11]) {
			const run = begin(rulesFor(`&at=chase&wave=${wave}`));
			expect(run.scouts).toHaveLength(invidCount(wave - 1));
			expect(run.scouts!.filter(isRoyal), `wave ${wave}`).toHaveLength(
				pinkCount(wave - 1) + greenCount(wave - 1) + blackCount(wave - 1)
			);
			expect(new Set(run.scouts!.map((s) => s.id)).size).toBe(run.scouts!.length);
			expect(run.scouts!.filter((s) => s.kind === 'soldier')).toHaveLength(soldierCount(wave - 1));
		}
		expect(begin(rulesFor('&at=chase&wave=7&bigger=off')).scouts!.some(isRoyal)).toBe(false);
	});

	it('comes in over the others, in the air all the way', () => {
		const r = rulesFor('&at=chase&wave=7');
		const start = begin(r);
		const one = start.scouts!.find(isRoyal);
		expect(one).toBeDefined();
		expect(one!.position.y).toBeGreaterThan(40);
		const { run } = play(start, 12, STILL, r);
		const now = run.scouts!.find(isRoyal)!;
		expect(apart(now.position, HERE)).toBeLessThan(apart(one!.position, HERE) - 100);
	});

	it('has the green one join the pink in the eighth, the finale, and both together from there, one of each (#4358)', () => {
		const counts = Array.from({ length: 30 }, (_, k) => greenCount(k));
		expect(counts.flatMap((n, k) => (n ? [k + 1] : []))).toEqual([
			8,
			11,
			14,
			...Array.from({ length: 15 }, (_, i) => 16 + i)
		]);
		expect([soldierCount(7), trooperCount(7), pinkCount(7)]).toEqual([0, 0, 1]);
		for (const [wave, hues] of [
			[8, ['green', 'pink']],
			[11, ['green', 'pink']]
		] as const) {
			const run = begin(rulesFor(`&at=chase&wave=${wave}`));
			expect(run.scouts).toHaveLength(invidCount(wave - 1));
			expect(run.scouts!.flatMap((s) => s.royal?.hue ?? []).sort()).toEqual(hues);
			expect(new Set(run.scouts!.map((s) => s.id)).size).toBe(run.scouts!.length);
			expect(run.scouts!.filter((s) => s.kind === 'soldier')).toHaveLength(soldierCount(wave - 1));
		}
	});

	it('Meet one now has the green one too', () => {
		const run = begin(rulesFor('&at=chase&bigger=green'));
		expect(run.scouts!.flatMap((s) => (s.guest ? (s.royal?.hue ?? []) : []))).toEqual(['green']);
	});

	it('Meet one now puts it in the first wave with a few Scouts, off the score', () => {
		const run = begin(rulesFor('&at=chase&bigger=pink'));
		const guests = run.scouts!.filter((s) => s.guest);
		expect(guests.filter(isRoyal)).toHaveLength(1);
		expect(guests.length).toBeGreaterThan(2);
		expect(run.scouts!.some((s) => s.kind === 'soldier' || s.trooper)).toBe(false);
	});
});

describe('the stand-off (#3432)', () => {
	it('a pilot who holds their fire is looked at and never shot at; one who shoots is, and it warned them', () => {
		const calm = play(met(26), 30);
		expect(calm.run.death.mia).toBeNull();
		const [s] = calm.run.scouts!;
		expect(s!.alert.sees).toBe(true);
		expect(did(calm.steps).some((x) => x.fired || x.launches)).toBe(false);
		// One shot into the ground.
		const shot = play(calm.run, 14, (t) => (t === 0 ? shoots : STILL));
		const when = shot.steps.findIndex((x) => x.scouts?.fired || x.scouts?.launches);
		expect(when).toBeGreaterThanOrEqual(60);
		expect(shot.run.death.mia).not.toBeNull();
	});

	it('a shot at another Invid rouses it; a mine going off and a cell thrown do not', () => {
		const scout = scoutAt(world, { x: -14, z: 0 }, EAST, 3);
		const run = met(30);
		const roused = (r: Run) => r.scouts!.find(isRoyal)!.royal!.roused;
		const hit = play({ ...run, scouts: [...run.scouts!, scout] }, 0.5, (t) =>
			t === 0 ? shoots : STILL
		).run;
		expect(roused(hit)).not.toBeNull();
		const mine = { id: 0, at: at(40, 0), yaw: 0, setAt: run.clock, goesAt: run.clock };
		const blew = play({ ...run, mines: { held: false, set: [mine], next: 1 } }, 0.5);
		expect(blew.steps.some((x) => x.mines?.blew?.length)).toBe(true);
		expect(roused(blew.run)).toBeNull();
	});

	it('sends the Scouts at them, and gets them turned the moment it calls', () => {
		const crowd = [-34, -38].map((x, k) => scoutAt(world, { x, z: k ? 4 : -4 }, -EAST, k + 1));
		const run = met(26);
		const { run: after, steps } = play({ ...run, scouts: [...crowd, ...run.scouts!] }, 5);
		expect(did(steps).filter((x) => x.calls)).toHaveLength(1);
		// Called first, then sent to where the pilot is: neither has seen them.
		const told = (id: number) =>
			steps.flatMap(({ run: r }) => r.scouts!.find((s) => s.id === id)!.told ?? []);
		for (const id of [1, 2]) {
			expect(told(id)[0]).toMatchObject({ by: 50, phase: 'call' });
			const sent = told(id).find((t) => t.phase === 'go');
			expect(sent).toMatchObject({ by: 50 });
			expect(apart(sent!.at, HERE)).toBeLessThan(1);
		}
		for (const s of after.scouts!.filter((o) => !o.kind)) {
			expect(s.told?.by === 50 || s.alert.sees).toBe(true);
			expect(s.position.x).toBeGreaterThan(-34);
		}
	});
});

describe('getting away from it (#3432)', () => {
	/** Off across its line from the moment there is something to see coming. */
	const dodging = (sideways: 1 | -1) => (_t: number, run: Run) => {
		const near = (run.swarm ?? []).some((m) => apart(m.at, run.foot!.position) < 34);
		const go = near || !!run.discs?.length;
		return go
			? hands({ foot: () => ({ ...onFoot.STAND_STILL, right: sideways, sprint: true }) })
			: STILL;
	};
	const only = (what: 'gun' | 'pods') =>
		met(28, {
			...ROUSED,
			rest: { point: 0, gun: what === 'gun' ? 0 : 99_000, pods: what === 'pods' ? 0 : 99_000 }
		});

	it.each(['gun', 'pods'] as const)('its %s puts down whoever stands there for it', (what) => {
		expect(play(only(what), 9).run.death.mia).not.toBeNull();
	});

	it('its missiles still in the air hang still once they are down, drawn where they are', () => {
		const end = play(only('pods'), 9).run;
		expect(end.swarm!.length).toBeGreaterThan(0);
		expect(end.swarm!.some((m) => apart(m.at, m.before) > 0.1)).toBe(true);
		const held = stepRun(end, STILL, rules).run.swarm!;
		expect(held.map((m) => m.at)).toEqual(end.swarm!.map((m) => m.at));
		expect(held.map((m) => m.before)).toEqual(held.map((m) => m.at));
	});

	it.each([
		['gun', 1],
		['gun', -1],
		['pods', 1],
		['pods', -1]
	] as const)('its %s misses somebody who breaks to the side as it comes (%i)', (what, side) => {
		const { steps, run } = play(only(what), 5.5, dodging(side));
		const let_go = did(steps).filter((x) => x.fired || x.launches).length;
		expect(let_go).toBeGreaterThan(0);
		expect(run.death.mia).toBeNull();
	});

	it('its missiles stop at a wall between, and harm the house', () => {
		const { lot } = world.layout.buildings
			.filter((b) => !b.prefab || !isRuinId(b.prefab.id))
			.at(-1)!;
		const mid = { x: (lot.x0 + lot.x1) / 2, z: lot.z1 + 2.5 };
		const start = placePilot(met(28), rules, { ...mid, y: 0 }, 0);
		const front = royalAt(world, { x: mid.x, z: lot.z0 - 24 }, 0, 50, 1);
		// It has just lost them behind there, its pods already open.
		const last = { ...front.alert, state: 'spotted' as const, at: { ...mid, y: 0 }, seeMs: 900 };
		const act = { kind: 'pods', ms: ROYAL.missiles.openMs - 20, gone: 0 } as const;
		const one = {
			...front,
			alert: last,
			royal: { ...front.royal!, ...ROUSED, act, rest: { point: 0, gun: 0, pods: 60_000 } }
		};
		const { run, steps } = play({ ...start, scouts: [one] }, 6);
		expect(did(steps).flatMap((x) => x.launches ?? []).length).toBe(SWARM.count);
		expect(did(steps).flatMap((x) => x.bursts ?? []).length).toBe(SWARM.count);
		expect(run.death.mia).toBeNull();
		expect(steps.flatMap((x) => x.invidHits ?? []).every((h) => h.who === 'royalCommand')).toBe(
			true
		);
		expect(steps.some((x) => x.invidHits?.length)).toBe(true);
	});

	it('brings a house down by damage alone, with the whole warning first', () => {
		const id = world.layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 === 4);
		const { lot } = world.layout.buildings[id]!;
		const wall = at(lot.x0 + 0.2, lot.z0 + 1.0, 1.5);
		const r = rulesFor('&bigger=waves');
		let run: Run = {
			...placePilot(begin(r), r, at(-300, -300), 0),
			scouts: [royalAt(world, { x: 0, z: 250 }, 0, 50)]
		};
		const events: { t: number; kind: string }[] = [];
		let rumbles: number | null = null;
		for (let t = 0; t < 60 * 30; t++) {
			const near = {
				id: `h${t}`,
				by: 50,
				nth: 0,
				aim: wall,
				from: wall,
				ageMs: 900,
				blind: true as const
			};
			const p = { ...wall, x: wall.x - 2 };
			const m = { ...near, at: p, before: p, dir: { x: 1, y: 0, z: 0 } };
			const step = stepRun(t % 20 ? run : { ...run, swarm: [...(run.swarm ?? []), m] }, STILL, r);
			run = step.run;
			if (r.ruins!.rumbles().some((x) => x.building === id)) rumbles ??= t;
			for (const e of step.ruins?.events ?? [])
				if (e.building === id) events.push({ t, kind: e.kind });
		}
		const fell = events.find((e) => e.kind === 'fall');
		expect(fell).toBeDefined();
		expect(r.ruins!.fallen(id)).toBe(true);
		expect(rumbles).not.toBeNull();
		expect((fell!.t - rumbles!) / 60).toBeGreaterThan(RUIN.rumbleS - 0.1);
	});
});

describe('the green one in the town (#3432)', () => {
	it('brings down the house it saw the pilot go into, warned by the rumble, and by nothing but damage', () => {
		const r = rulesFor('&bigger=waves');
		const id = world.layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 === 4);
		const { lot } = world.layout.buildings[id]!;
		const z = (lot.z0 + lot.z1) / 2;
		const s = royalAt(world, { x: lot.x0 - 28, z }, EAST, 50, 3, 'green');
		// It has just lost them at the wall; they are off behind it all.
		const alert = { ...s.alert, state: 'spotted' as const, at: at(lot.x0 - 2, z), seeMs: 900 };
		const one = { ...s, alert, royal: { ...s.royal!, saw: at(lot.x0 - 2, z) } };
		let run: Run = { ...placePilot(begin(r), r, at(-300, -300), 0), scouts: [one] };
		let rumbles: number | null = null;
		let fell: number | null = null;
		let after = 0;
		for (let t = 0; t < 60 * 60 && (fell === null || t < fell + 300); t++) {
			const step = stepRun(run, STILL, r);
			run = step.run;
			if (r.ruins!.rumbles().some((x) => x.building === id)) rumbles ??= t;
			if (step.ruins?.events?.some((e) => e.kind === 'fall' && e.building === id)) fell ??= t;
			if (fell !== null && t > fell + 60) after += step.scouts?.launches?.length ?? 0;
		}
		expect(fell).not.toBeNull();
		expect((fell! - rumbles!) / 60).toBeGreaterThan(RUIN.rumbleS - 0.1);
		expect(after).toBe(0);
		expect(run.scouts![0]!.royal!.razes).toBeUndefined();
	});

	it('does not hang in lands when landing while besieging a house (#3772)', () => {
		// Player-reachable shipped town with only the Bigger Invid Experimental toggle (`&bigger=green`).
		const { sim: shippedSim, world: shippedWorld } = townOf(5);
		const r = buildCityRules(dataOf(5, '&bigger=green'), code, { sim: shippedSim });
		const id = shippedWorld.layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 === 4);
		const { lot } = shippedWorld.layout.buildings[id]!;
		const z = (lot.z0 + lot.z1) / 2;
		const s = royalAt(shippedWorld, { x: lot.x0 - 28, z }, EAST, 50, 3, 'green');
		const alert = { ...s.alert, state: 'spotted' as const, at: at(lot.x0 - 2, z), seeMs: 900 };
		let run: Run = {
			...placePilot(begin(r), r, at(-300, -300), 0),
			scouts: [{ ...s, alert, royal: { ...s.royal!, saw: at(lot.x0 - 2, z) } }]
		};
		let cur = 0;
		let maxLandMs = 0;
		let landed = 0;
		for (let t = 0; t < 60 * 40; t++) {
			const step = stepRun(run, STILL, r);
			run = step.run;
			const royal = run.scouts!.find(isRoyal)!;
			if (royal.royal!.phase === 'lands') {
				cur += 1000 / 60;
				maxLandMs = Math.max(maxLandMs, cur);
			} else {
				if (cur > 0) landed++;
				cur = 0;
			}
		}
		expect(landed).toBeGreaterThan(0);
		expect(maxLandMs).toBeLessThan(4000);
	});
});

describe('what hurts it (#3432)', () => {
	const mineAt = (run: Run, p: Vec3): Run => ({
		...run,
		mines: { held: false, set: [{ id: 0, at: p, yaw: 0, setAt: run.clock - 5000 }], next: 1 }
	});

	it('a mine where it lands, and none it flies over', () => {
		const p = at(-30, 0);
		const lands = mineAt(met(30, { phase: 'lands', goal: { x: -30, z: 0, up: 0 } }), p);
		const { run, steps } = play(lands, 3);
		expect(steps.some((s) => s.mines?.blew?.length)).toBe(true);
		expect(run.scouts![0]!.health.left).toBeLessThan(ROYAL.health - 10);
		const over = play(mineAt(met(30), p), 2);
		expect(over.steps.some((s) => s.mines?.blew?.length)).toBe(false);
	});

	it('shot down, it falls, shakes the ground once, and counts as one, not as a Scout', () => {
		const dead = applyHit(
			met(30),
			{ victim: { kind: 'scout', id: 50 }, damage: ROYAL.health },
			rules
		).run;
		const { run, steps } = play(dead, 3);
		expect(did(steps).flatMap((s) => s.down ?? [])).toHaveLength(1);
		expect(did(steps).reduce((n, s) => n + (s.soldiers ?? 0), 0)).toBe(1);
		const lands = steps.flatMap((s) => s.tremors ?? []);
		expect(lands).toHaveLength(1);
		expect(lands[0]!.who).toBe('royalCommand');
		expect(tremorFelt(run, at(-28, 0), lands)).toBeGreaterThan(0);
		// On sand, nothing.
		expect(tremorFelt(run, at(2, 420), [{ ...lands[0]!, at: at(0, 420) }])).toBe(0);
	});

	it('its shields stop shots from in front, and its missiles go with it', () => {
		const guard = { kind: 'guard', ms: 900, idleMs: 0 } as const;
		const hit = { victim: { kind: 'scout' as const, id: 50 }, damage: 6 };
		const left = (shooter: Vec3) =>
			applyHit(met(30, { act: guard }), { ...hit, shooter }, rules).run.scouts![0]!.health.left;
		expect(left(at(0, 0))).toBe(ROYAL.health);
		expect(left(at(-70, 0))).toBeLessThan(ROYAL.health - 6);
	});

	/** In the Cyclone's armour in the street, the pink one 30 m up it (`mind`), and a salvo let go at it. */
	const salvo = (mind: Partial<RoyalMind>, heading = EAST) => {
		const change = hands({ transform: () => true });
		const begun = begin(rules);
		const left = begun.cars![0]!;
		const beside = placePilot(begun, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0);
		const on = stepRun(beside, use, rules).run;
		const at = { x: 0, z: 0, heading: -EAST, vx: 0, vz: 0 };
		const rides: Run = {
			...on,
			drive: { ...on.drive!, ...at },
			foot: { ...on.foot!, yaw: -EAST, facing: -EAST, pitch: 0 },
			scouts: []
		};
		const armoured = play(rides, 1.2, (t) => (t === 0 ? change : STILL)).run;
		expect(armoured.drive!.armour!.k).toBe(1);
		const [s] = met(30, { roused: null, ...mind }).scouts!;
		const one = { ...s!, heading, position: { ...s!.position, y: 1.6 } };
		const { run, steps } = play({ ...armoured, scouts: [one] }, 1.5, (t) =>
			t === 0 ? hands({ missile: () => true }) : STILL
		);
		expect(steps.flatMap((x) => x.armour?.bursts ?? []).length).toBeGreaterThan(2);
		return ROYAL.health - run.scouts![0]!.health.left;
	};

	it('a salvo from in front is stopped but for the first of it; one from behind, or into its open pods, is not', () => {
		const open = { kind: 'pods', ms: 500, gone: 0 } as const;
		const front = salvo({});
		expect(front).toBeLessThanOrEqual(12);
		expect(salvo({}, -EAST)).toBeGreaterThan(front + 5);
		expect(salvo({ act: open, roused: { ms: 5000, quietMs: 0 } })).toBeGreaterThan(front + 5);
	});

	it('takes no harm from a house coming down under it, and goes with one it stands against', () => {
		const { x0, x1, z0, z1 } = world.layout.buildings[0]!.lot;
		const house = { x0, x1, z0, z1, top: 6 };
		const by = royalAt(world, { x: x0 - 2, z: (z0 + z1) / 2 }, 0, 50, 8);
		const left = (s: Scout) => invidCrushed({ ...met(30), scouts: [s] }, rules, house).scouts![0]!;
		expect(scoutUp(left(by))).toBe(true);
		const { flight, ...stood } = by;
		void flight;
		expect(scoutUp(left({ ...stood, royal: { ...by.royal!, phase: 'ground' } }))).toBe(false);
	});
});
