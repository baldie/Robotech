// Shock Troopers in a run of the Earth town (#3425): who comes in which wave, what they feel, and what their discs do.
import { describe, expect, it } from 'vitest';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import {
	applyHit,
	stepRun,
	type DiscLanded,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { FELLS } from './houseHarm';
import { discAt, DISCS, discsFrom, type Disc } from './invidDiscs';
import type { Scout } from './scout';
import { isRuinId } from './ruinPlans';
import { apart, at, dataOf, townOf } from './scout.checks';
import { softGround } from './softGround';
import { stepTrooper, TROOPER, trooperAt } from './trooper';
import { blown, SHAKES } from './trooperStep';
import { tremorFelt } from './tremors';
import { invidCount, soldierCount, trooperCount } from './waveCounts';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rulesFor = (words: string): RunRules =>
	buildCityRules(dataOf(5, `${OPEN}${words}`), code, { sim });
const begin = (r: RunRules): Run => startRun(r, { from: 'deck', speed: 0, stages: [], draw: 3 });
const rules = rulesFor('');
const isTrooper = (s: Scout) => s.kind === 'shockTrooper';
const STILL = hands();
const going = (forward: number, sprint = false, crouch = false) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, forward, sprint, crouch }) });
const SAND = at(0, 420);

function play(run: Run, seconds: number, input: RunInput = STILL, r = rules) {
	const steps: RunStep[] = [];
	for (let t = 0; t < seconds * 60 && !run.death.mia; t++) {
		const step = stepRun(run, input, r);
		steps.push(step);
		run = step.run;
	}
	return { run, steps };
}
/** The pilot out on the sand looking north, one Shock Trooper under it `off` m to the east. */
function met(off: number, more: Partial<Run> = {}): Run {
	const run = placePilot(begin(rules), rules, SAND, 0);
	return { ...run, scouts: [trooperAt(world, { x: off, z: SAND.z }, 0, 50)], ...more };
}

describe('who comes (#3425)', () => {
	it('has two in wave 4 by default, with no Soldier in that one, and never more than three in any; none with ?bigger=off (#4358)', () => {
		const counts = Array.from({ length: 40 }, (_, k) => trooperCount(k));
		expect(counts.slice(0, 5)).toEqual([0, 0, 0, 2, 2]);
		expect(soldierCount(3)).toBe(0);
		expect(Math.max(...counts)).toBe(3);
		for (const wave of [3, 4, 5, 9]) {
			const run = begin(rulesFor(`&at=chase&wave=${wave}`));
			const all = run.scouts!;
			expect(all).toHaveLength(invidCount(wave - 1));
			expect(all.filter(isTrooper), `wave ${wave}`).toHaveLength(trooperCount(wave - 1));
			expect(all.filter((s) => s.kind === 'soldier')).toHaveLength(soldierCount(wave - 1));
		}
		expect(begin(rulesFor('&at=chase&wave=4&bigger=off')).scouts!.some(isTrooper)).toBe(false);
	});

	it('Meet one now puts one in the first wave with a few Scouts, under soft ground, and off the score', () => {
		const run = begin(rulesFor('&at=chase&bigger=trooper'));
		const guests = run.scouts!.filter((s) => s.guest);
		expect(guests.filter(isTrooper)).toHaveLength(1);
		expect(guests.length).toBeGreaterThan(2);
		expect(run.scouts!.some((s) => s.kind === 'soldier')).toBe(false);
		const one = guests.find(isTrooper)!;
		expect(softGround(world.layout, world.world).at(one.position)).toBe(true);
	});

	it('comes down out of the sky with its wave, and digs in where it lands', () => {
		const r = rulesFor('&at=chase&wave=4');
		const { run, steps } = play(begin(r), 38, STILL, r);
		const all = run.scouts!.filter(isTrooper);
		expect(all).toHaveLength(2);
		for (const s of all) expect(s.trooper!.phase).toBe('under');
		expect(steps.some((s) => s.scouts?.digs)).toBe(true);
		expect(steps.some((s) => s.scouts?.breaks)).toBe(false);
	});
});

describe('what it feels (#3425)', () => {
	const knows = (input: RunInput, off = 30) => {
		const { run, steps } = play(met(off), 1.5, input);
		expect(steps.length).toBeGreaterThan(60);
		return run.scouts![0]!.alert.state;
	};
	it('a jog and a sprint, but nobody who walks, crouches or stands still', () => {
		expect(knows(going(1))).toBe('heard');
		expect(knows(going(1, true))).toBe('heard');
		expect(knows(STILL)).toBe('unaware');
		expect(knows(going(0.5))).toBe('unaware');
		expect(knows(going(1, false, true))).toBe('unaware');
		expect(knows(going(1), SHAKES.jog + 15)).toBe('unaware');
		expect(knows(going(1, true), SHAKES.jog + 10)).toBe('heard');
	});

	it('a mine going off', () => {
		const run = met(90);
		const mine = { id: 0, at: at(20, SAND.z), yaw: 0, setAt: run.clock, goesAt: run.clock };
		const after = play({ ...run, mines: { held: false, set: [mine], next: 1 } }, 0.2).run;
		const { alert } = after.scouts![0]!;
		expect(alert.state).toBe('heard');
		expect(apart(alert.at!, mine.at)).toBeLessThan(1);
		// It sets off for there, under the ground.
		const { position } = play(after, 3).run.scouts![0]!;
		expect(apart(position, mine.at)).toBeLessThan(50);
	});

	it('a car going off, left where it burnt or still in the street', () => {
		const run = met(90);
		const spot = at(20, SAND.z);
		const until = run.clock + 3 * STEP_MS;
		const car = { ...run.cars![0]!, ...spot, health: 0, dead: true, burning: { until } };
		const { run: after, steps } = play({ ...run, cars: [car] }, 0.2);
		expect(steps.flatMap((s) => s.carBlasts ?? [])).toHaveLength(1);
		const { alert } = after.scouts![0]!;
		expect(alert.state).toBe('heard');
		expect(apart(alert.at!, spot)).toBeLessThan(1);
		// One of the street's own is said another way.
		const still = { run, contact: null, hit: null };
		const told = blown({ ...still, street: { blasts: [{ id: 3, at: spot }] } });
		expect(told.run.scouts![0]!.alert).toMatchObject({ state: 'heard', at: spot });
		expect(blown(still)).toBe(still);
	});
});

describe('a Shock Trooper in the town (#3425)', () => {
	it('sprinted past, comes up behind or beside and puts down a pilot who stands there for it, and never shakes the view', () => {
		const first = play(met(48), 1, going(1, true)).run;
		const { run, steps } = play(first, 14);
		const did = steps.flatMap((s) => (s.scouts ? [s.scouts] : []));
		expect(did.some((s) => s.ridges)).toBe(true);
		expect(did.some((s) => s.breaks)).toBe(true);
		expect(did.flatMap((s) => s.discs ?? []).some((d) => d.hit)).toBe(true);
		expect(run.death.mia).not.toBeNull();
		for (const s of steps) expect(tremorFelt(s.run, SAND, s.tremors)).toBe(0);
	});

	it('is told apart from a Scout as it takes off, so a voice for the Scouts never silences it', () => {
		const run = met(0);
		const one = run.scouts![0]!;
		const up: Scout = {
			...one,
			alert: { ...one.alert, state: 'heard', at: at(85, SAND.z) },
			trooper: { ...one.trooper!, phase: 'up', sunk: 0, sunkBefore: 0 }
		};
		const { steps } = play({ ...run, scouts: [up] }, 5);
		const swelled = steps.filter((s) => s.run.scouts![0]!.flight?.phase === 'swell');
		expect(swelled.length).toBeGreaterThan(0);
		expect(steps.flatMap((s) => s.scouts?.takeoffs ?? [])).toHaveLength(1);
		expect(steps.flatMap((s) => s.scouts?.lifts ?? [])).toEqual([]);
	});

	it('is heard on its feet and as it lands, never in the air or under the ground (#3746)', () => {
		const run = met(0);
		const one = run.scouts![0]!;
		const up: Scout = {
			...one,
			alert: { ...one.alert, state: 'heard', at: at(85, SAND.z) },
			trooper: { ...one.trooper!, phase: 'up', sunk: 0, sunkBefore: 0 }
		};
		const { steps } = play({ ...run, scouts: [up] }, 25);
		let was = up;
		let [walks, lands] = [0, 0];
		for (const s of steps) {
			const now = s.run.scouts![0]!;
			const heard = s.scouts?.stomps ?? [];
			const down = was.flight?.phase === 'air' && now.flight?.phase !== 'air';
			// One a stride while it walks, one as it comes down, and nothing else.
			const strode =
				!was.flight &&
				was.trooper!.phase === 'up' &&
				Math.floor(now.walked / TROOPER.stride) > Math.floor(was.walked / TROOPER.stride);
			expect(heard).toHaveLength(down || strode ? 1 : 0);
			if (down) lands++;
			if (strode) walks++;
			was = now;
		}
		expect(lands).toBe(1);
		expect(walks).toBeGreaterThan(3);
		// Under the ground it is its ridge that is heard, not feet.
		const under = play(met(48), 1.5, going(1, true)).steps;
		expect(under.some((s) => s.run.scouts![0]!.speed > 1)).toBe(true);
		expect(under.flatMap((s) => s.scouts?.stomps ?? [])).toEqual([]);
	});

	it('is dodged by a step aside as the discs come', () => {
		const first = play(met(48), 1, going(1, true)).run;
		let run = first;
		const flew = new Set<string>();
		const landed: DiscLanded[] = [];
		for (let t = 0; t < 60 * 14 && !run.death.mia; t++) {
			// Off across its line as soon as the ball is there.
			const firing = run.scouts![0]!.trooper!.gun.heldMs !== null || !!run.discs?.length;
			const s = run.scouts![0]!.position;
			const p = run.foot!.position;
			const yaw = Math.atan2(s.x - p.x, s.z - p.z) + Math.PI / 2;
			if (firing) run = { ...run, foot: { ...run.foot!, yaw } };
			const step = stepRun(run, firing ? going(1, true) : STILL, rules);
			landed.push(...(step.scouts?.discs ?? []));
			for (const d of step.run.discs ?? []) flew.add(d.id);
			run = step.run;
		}
		expect(run.discs ?? []).toEqual([]);
		expect(run.death.mia).toBeNull();
		expect(run.scouts![0]!.trooper!.bursts).toBeGreaterThan(0);
		// A whole burst at least went by, and none of it met them.
		expect(flew.size).toBeGreaterThanOrEqual(DISCS.pairs * 2);
		expect(landed.filter((d) => d.hit)).toEqual([]);
	});

	it('sets off a mine its ridge runs over, and is hurt; one it passes deep under is left', () => {
		const run = met(50);
		const armed = (p: Vec3) => ({
			held: false,
			set: [{ id: 0, at: p, yaw: 0, setAt: run.clock - 5000 }],
			next: 1
		});
		const start = play({ ...run, mines: armed(at(38, SAND.z + 1)) }, 0.5, going(1, true)).run;
		const { run: after, steps } = play(start, 4);
		expect(steps.some((s) => s.mines?.blew?.length)).toBe(true);
		expect(after.scouts![0]!.health.left).toBeLessThanOrEqual(TROOPER.health - 6);
		// One deep under a road, right below a mine on it.
		const s = trooperAt(world, { x: 60, z: 0 }, 0, 50);
		const on = { ...met(50), scouts: [s], mines: armed(at(60, 0)) };
		expect(play(on, 0.2).steps.some((x) => x.mines?.blew?.length)).toBe(false);
	});

	it('is out of reach under the ground: somebody walks right over it', () => {
		// Straight ahead of them, a few steps off.
		const one = trooperAt(world, { x: 0, z: SAND.z + 4 }, 0, 50);
		const walked = play({ ...met(0), scouts: [one] }, 3, going(0.5)).run;
		expect(walked.foot!.position.z).toBeGreaterThan(SAND.z + 6);
		expect(walked.scouts![0]!.health.left).toBe(TROOPER.health);
	});

	it('goes down for good, and is counted once, whether it was half out with its gun up or right under', () => {
		const hit = { victim: { kind: 'scout' as const, id: 50 }, damage: TROOPER.health };
		let up = play(met(48), 1, going(1, true)).run;
		for (let t = 0; t < 60 * 12 && up.scouts![0]!.trooper!.gun.heldMs === null; t++)
			up = stepRun(up, STILL, rules).run;
		expect(up.scouts![0]!.trooper!.phase).toBe('up');
		for (const run of [met(30), up]) {
			const { steps, run: after } = play(applyHit(run, hit, rules).run, 2);
			expect(steps.flatMap((s) => s.scouts?.down ?? [])).toHaveLength(1);
			expect(steps[0]!.scouts!.soldiers).toBe(1);
			expect(after.scouts![0]!.fell).toBe(true);
			expect(after.discs ?? []).toEqual([]);
			expect(after.death.mia).toBeNull();
		}
	});

	it('breaks out at a pilot sitting still on a running Cyclone instead of shuttling until the tank runs dry (#3776)', () => {
		const { sim: sim8, world: w8 } = townOf(8);
		const r8 = buildCityRules(dataOf(8, '&bigger=waves'), code, { sim: sim8 });
		const base = begin(r8);
		const bike0 = base.cars![0]!;
		const mounted = stepRun(
			placePilot(base, r8, { x: bike0.x, y: 0, z: bike0.z - 0.9 }, 0),
			use,
			r8
		).run;
		expect(mounted.drive?.cls).toBe('cyclone');
		const q = at(-117.9, 25.8);
		let run: Run = {
			...mounted,
			drive: { ...mounted.drive!, x: q.x, z: q.z, vx: 0, vz: 0 },
			foot: { ...mounted.foot!, position: q },
			scouts: [trooperAt(w8, { x: -70.7, z: 45.5 }, 0, 50)]
		};
		let broke = false;
		for (let t = 0; t < 60 * 60 && !run.death.mia && !broke; t++) {
			const step = stepRun(run, STILL, r8);
			if (step.scouts?.breaks?.length) broke = true;
			run = step.run;
		}
		expect(broke).toBe(true);
	});
});

describe('searching for somebody it lost (#3964)', () => {
	/** On its feet 15 m from its lead, the `k`th hiding place, stepped until it makes for another well off. */
	function searching(k: number): Run | null {
		const { x, z } = world.places.hiding[k]!;
		const from = softSpot({ x, z }, 15);
		if (!from) return null;
		const one = trooperAt(world, from, Math.atan2(x - from.x, z - from.z), 50);
		const up: Scout = {
			...one,
			alert: { ...one.alert, state: 'heard', at: at(x, z) },
			trooper: { ...one.trooper!, phase: 'up', sunk: 0, sunkBefore: 0, restMs: 60_000 }
		};
		let run: Run = { ...placePilot(begin(rules), rules, at(0, -900), 0), scouts: [up] };
		for (let t = 0; t < 60 * 12; t++) {
			run = stepRun(run, STILL, rules).run;
			const s = run.scouts![0]!;
			const place = s.mind.place === null ? null : world.places.hiding[s.mind.place]!;
			if (place && !s.flight && s.alert.state === 'heard' && apart(place, s.position) > 15)
				return run;
		}
		return null;
	}
	const ground = softGround(world.layout, world.world);
	function softSpot(p: { x: number; z: number }, off: number) {
		for (let k = 0; k < 16; k++) {
			const a = (k / 16) * 2 * Math.PI;
			const q = { x: p.x + Math.sin(a) * off, z: p.z + Math.cos(a) * off };
			if (ground.at(q, 2.4)) return q;
		}
		return null;
	}
	const starts = world.places.hiding
		.map((_, k) => k)
		.filter((k) => k % 5 === 0)
		.flatMap((k) => searching(k) ?? [])
		.slice(0, 5);

	it('shot in the back, turns on the shooter and goes for them, not on to the place it was making for', () => {
		expect(starts.length).toBeGreaterThan(2);
		for (const run of starts) {
			const s = run.scouts![0]!;
			const place = world.places.hiding[s.mind.place!]!;
			// Right behind it, the far side of it from the place it is making for.
			const away = Math.atan2(s.position.x - place.x, s.position.z - place.z);
			const p = at(s.position.x + Math.sin(away) * 75, s.position.z + Math.cos(away) * 75);
			const placed = { ...placePilot(run, rules, p, 0), scouts: run.scouts! };
			const shooter = placed.foot!.position;
			const hit = { victim: { kind: 'scout' as const, id: 50 }, damage: 1, shooter };
			const { steps } = play(applyHit(placed, hit, rules).run, 3);
			const turned = steps.findIndex(({ run: { scouts } }) => {
				const now = scouts![0]!;
				const to = Math.atan2(shooter.x - now.position.x, shooter.z - now.position.z);
				return Math.cos(to - now.heading) > Math.cos(0.6);
			});
			const where = `from ${s.position.x.toFixed(0)}, ${s.position.z.toFixed(0)}`;
			expect(turned, where).toBeGreaterThanOrEqual(0);
			expect(turned / 60, where).toBeLessThan(1.5);
			const end = steps.at(-1)!.run.scouts![0]!;
			expect(end.alert.state, where).not.toBe('unaware');
			expect(apart(end.position, shooter), where).toBeLessThan(apart(s.position, shooter) - 3);
		}
	});

	it('goes after an engine it feels, and keeps to its search for one that has hardly moved', () => {
		const s = starts[0]!.scouts![0]!;
		const lead = s.alert.at!;
		const feels = (p: Vec3) =>
			stepTrooper(s, null, world, STEP_MS, { pulses: [{ at: p, reach: 300 }] }).scout.mind;
		expect(feels({ ...lead, x: lead.x + 0.5 }).place).toBe(s.mind.place);
		expect(feels({ ...lead, x: lead.x + 40 }).place).toBeNull();
		// Creeping on under a metre a step, it has gone somewhere else all the same.
		let now = s;
		for (let k = 1; k <= 10; k++)
			now = stepTrooper(now, null, world, STEP_MS, {
				pulses: [{ at: { ...lead, x: lead.x + k * 0.3 }, reach: 300 }]
			}).scout;
		expect(now.mind.place).toBeNull();
	});
});

describe('its discs (#3425)', () => {
	const flying = (discs: readonly Disc[], pilot: Vec3): Run => ({
		...placePilot(begin(rules), rules, pilot, 0),
		scouts: [trooperAt(world, { x: 0, z: 500 }, 0, 50)],
		discs
	});
	const houseId = world.layout.buildings
		.map((b, i) => (b.prefab && isRuinId(b.prefab.id) ? -1 : i))
		.filter((i) => i >= 0)
		.at(-1)!;
	const lot = world.layout.buildings[houseId]!.lot;
	/** At a house's middle, from well out in front of one of its sides. */
	const shots = (n: number) =>
		discsFrom(`a${n}`, [at((lot.x0 + lot.x1) / 2, lot.z0 - 6, 2)], {
			x: (lot.x0 + lot.x1) / 2,
			y: 1.6,
			z: (lot.z0 + lot.z1) / 2
		});

	it('hurt a house up to its last leg and never bring it down', () => {
		expect(FELLS.shockTrooper).toBe(false);
		const id = houseId;
		let run = flying(shots(0), SAND);
		const first = play(run, 1);
		expect(first.steps.flatMap((s) => s.scouts?.discs ?? [])).toHaveLength(1);
		expect(first.steps.flatMap((s) => s.invidHits ?? [])[0]?.who).toBe('shockTrooper');
		run = first.run;
		for (let n = 1; n < 120; n++) run = play({ ...run, discs: shots(n) }, 0.4).run;
		expect(run.ruins!.buildings.hurt[id]).toBeDefined();
		expect(rules.ruins!.fallen(id)).toBe(false);
	});

	it('break a window, and stop at it', () => {
		const pane = rules.windows!.all.find(
			(p) => p.y < 3 && !sim.brokenPanes.some((b) => b.id === p.id) && Math.abs(p.out[1]) > 0.9
		)!;
		const out = (by: number) => at(pane.x + pane.out[0] * by, pane.z + pane.out[1] * by, pane.y);
		const { run, steps } = play(flying(discsFrom('w', [out(4)], out(0)), SAND), 0.6);
		expect(steps.flatMap((s) => s.scouts?.discs ?? []).map((d) => d.pane)).toEqual([pane.id]);
		expect(run.broken).toContain(pane.id);
	});

	it('reach somebody on a low roof, and nobody through a wall', () => {
		const p = at(SAND.x, SAND.z);
		const over = { ...p, y: p.y + 1.1 };
		const hit = play(flying(discsFrom('h', [at(p.x + 12, p.z, 4)], over), p), 1);
		expect(hit.run.death.mia).not.toBeNull();
		const mid = at((lot.x0 + lot.x1) / 2, lot.z1 + 5);
		const wall = play(flying(shots(0), mid), 1);
		expect(wall.steps.flatMap((s) => s.scouts?.discs ?? []).some((d) => d.hit)).toBe(false);
		expect(wall.run.death.mia).toBeNull();
		expect(wall.steps.flatMap((s) => s.scouts?.discs ?? [])).toHaveLength(1);
	});

	it('hang still once they have killed somebody, and so does one on its way into the ground', () => {
		const p = at(SAND.x, SAND.z);
		const chest = { ...p, y: p.y + 1.1 };
		const near = discsFrom('n', [at(p.x + 3, p.z, 1.1)], chest);
		const late = discsFrom('l', [at(p.x + 60, p.z, 1.1)], chest);
		const start = flying([...near, ...late], p);
		const [one] = start.scouts!;
		const digs = { ...one!.trooper!, phase: 'dig' as const, sunk: 1, sunkBefore: 1 };
		const { run, steps } = play({ ...start, scouts: [{ ...one!, trooper: digs }] }, 1);
		expect(run.death.mia).not.toBeNull();
		const [disc] = run.discs!;
		const { sunk } = run.scouts![0]!.trooper!;
		expect(sunk).toBeGreaterThan(1);
		// In the air, a picture between two steps has it between them.
		const [was] = steps.at(-2)!.run.discs!.slice(-1);
		expect(discAt(disc!, STEP_MS)).toEqual(discAt(was!));
		// Held, there is nothing between them.
		for (let k = 0, held = run; k < 3; k++) {
			held = stepRun(held, STILL, rules).run;
			const [d] = held.discs!;
			expect(discAt(d!)).toEqual(discAt(disc!));
			expect(discAt(d!, STEP_MS)).toEqual(discAt(d!));
			expect(held.scouts![0]!.trooper!).toMatchObject({ sunk, sunkBefore: sunk });
		}
	});
});
