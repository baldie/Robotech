// Which of the Invid can bring a house down, and what one coming down does to them (#3418).
import { describe, expect, it } from 'vitest';
import { smokeWindows, burnWindows, fireWindows } from '../city/burnWindows';
import { footprintOf, RUIN, RUIN_STAGES, Ruins, toughness } from '../city/ruin';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunStep } from '../run';
import { homeWindows } from './homeInterior';
import { homesOf } from './homes.checks';
import {
	beamHarm,
	beside,
	clearOfFall,
	FELLS,
	HOUSE_FALL,
	INVID_HARM,
	shakenBy,
	type InvidHit
} from './houseHarm';
import { RANK } from './invidOrders';
import { scoutAt, scoutUp, type Scout } from './scout';
import { soldierAt, stepSoldier } from './soldier';
import { at, dataOf, townOf } from './scout.checks';
import type { InvidKind } from './tremors';

const { sim, world } = townOf(5);
const rules = buildCityRules(dataOf(5, '&scout=on'), code, { sim });
const { layout } = sim;
const KINDS = Object.keys(FELLS) as InvidKind[];
/** A plain house, 4 m tall, clear all round. */
const HOUSE = layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 === 4);
const plan = footprintOf(layout.buildings[HOUSE]!);
const mid = { x: (plan.x0 + plan.x1) / 2, z: (plan.z0 + plan.z1) / 2 };
/** A house's whole strength. */
const strength = (k: number) => toughness(layout.buildings[k]!, { mul: RUIN_STAGES.hpMul });
/** Just inside its west wall. */
const wall = at(plan.x0 + 0.3, mid.z, 1.2);
const STAND = hands();
const FAR = at(-420, -300);
const away = (): Run => ({
	...placePilot(startRun(rules, { from: 'deck', speed: 0, stages: [] }), rules, FAR, 0),
	scouts: []
});
const hurt = (run: Run) => run.ruins?.buildings.hurt[HOUSE];

/** The buildings stepped alone, `hits` landing on each tick. */
function harm(run: Run, seconds: number, hits: (t: number) => readonly InvidHit[]) {
	const events: { t: number; kind: string; stage?: string | undefined }[] = [];
	for (let k = 0; k < (seconds * 1000) / STEP_MS; k++) {
		const now = { ...run, clock: run.clock + STEP_MS };
		const said: RunStep = { run: now, contact: null, hit: null, invidHits: hits(k) };
		const step = rules.ruins!.step(run, said, rules);
		run = step.run;
		for (const e of step.ruins?.events ?? [])
			if (e.building === HOUSE) events.push({ t: run.clock / 1000, kind: e.kind, stage: e.stage });
	}
	return { run, events };
}
const claws = (who: InvidKind, damage: number = INVID_HARM.claw) => [{ who, at: wall, damage }];
const mines = (run: Run, n: number) => {
	for (let k = 0; k < n; k++) {
		const now = { ...run, clock: run.clock + STEP_MS };
		const said: RunStep = { run: now, contact: null, hit: null, mines: { blew: [wall] } };
		run = rules.ruins!.step(run, said, rules).run;
	}
	return run;
};

describe('who can bring a house down (#3418)', () => {
	it.each(KINDS)('a %s, hitting one for as long as it likes', (who) => {
		const { run, events } = harm(away(), 60, () => claws(who, 5));
		const stages = events.flatMap((e) => e.stage ?? []);
		const fells = who === 'enforcer' || who === 'royalCommand';
		expect(stages).toEqual(['light', 'medium', 'heavy', ...(fells ? ['lastLeg'] : [])]);
		expect(events.some((e) => e.kind === 'fall')).toBe(fells);
		expect(events.some((e) => e.kind === 'wounded')).toBe(fells);
		if (fells) return;
		expect(hurt(run)!.hp).toBeGreaterThan(80 * RUIN_STAGES.share.lastLeg);
		// It shakes now and then: as badly hurt as it can be, and still up.
		expect(events.filter((e) => e.kind === 'tremor').length).toBeGreaterThan(3);
	});

	it('what the others took counts, and the player’s next hit goes on from there', () => {
		const { run } = harm(away(), 60, () => claws('scout'));
		const left = hurt(run)!.hp;
		expect(left).toBeLessThan(80 * RUIN_STAGES.share.heavy);
		const { events } = harm(mines(run, 1), 20, () => []);
		expect(events.map((e) => e.kind)).toContain('fall');
		// ...as one alone never would.
		expect(hurt(mines(away(), 1))!.hp).toBe(80 - 22);
	});

	it('takes nothing off one already on its last leg, whoever put it there', () => {
		const run = mines(away(), 4);
		const { hp } = hurt(run)!;
		expect(hp).toBeCloseTo(0);
		const low = { ...run, ruins: { ...run.ruins!, buildings: { ...run.ruins!.buildings } } };
		const hurtNow = { ...low.ruins.buildings.hurt, [HOUSE]: { ...hurt(run)!, hp: 5 } };
		const five: Run = {
			...low,
			ruins: { ...low.ruins, buildings: { ...low.ruins.buildings, hurt: hurtNow } }
		};
		expect(hurt(harm(five, 20, () => claws('scout')).run)!.hp).toBe(5);
	});

	it('an Enforcer’s beam does harm for as long as it is on it, and warns before the fall', () => {
		const burning = harm(away(), 60, () => claws('scout')).run;
		const beam = (s: number) => (k: number) =>
			k * STEP_MS < s * 1000 ? claws('enforcer', beamHarm(STEP_MS)) : [];
		const swept = harm(away(), 1, beam(0.25)).run;
		const held = harm(away(), 1, beam(0.75)).run;
		expect(80 - hurt(held)!.hp).toBeCloseTo(3 * (80 - hurt(swept)!.hp), 0);
		// One already burning badly does not survive a full one.
		const { events } = harm(burning, 20, beam(1.5));
		const last = events.find((e) => e.stage === 'lastLeg')!.t;
		const fall = events.find((e) => e.kind === 'fall')!.t;
		expect(fall - last).toBeGreaterThanOrEqual(RUIN_STAGES.floorS + RUIN.rumbleS - 0.05);
	});

	it('hits the house it lands on and no other, and none where there is none', () => {
		const ruins = new Ruins(layout);
		ruins.wear(at(plan.x0 - 3, mid.z, 1), 5, INVID_HARM.reach, 0, true);
		expect(ruins.state.pending).toEqual([]);
		ruins.wear(wall, 5, INVID_HARM.reach, 0, true);
		expect(ruins.state.pending.map((p) => p.building)).toEqual([HOUSE]);
	});
});

/** The run played on, whole steps, till `s` have gone. */
function play(run: Run, s: number, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let k = 0; k < (s * 1000) / STEP_MS; k++) {
		const step = stepRun(run, STAND, r);
		steps.push(step);
		run = step.run;
	}
	return steps;
}
const scoutBy = (off: number): Scout => scoutAt(world, { x: plan.x0 - off, z: mid.z }, Math.PI / 2);

describe('a Scout at a house (#3418)', () => {
	it('tears at the wall between it and a pilot it sees inside, never past the last leg', () => {
		// By its claws alone: with nothing to carry its discs (#3895) it fires none.
		const { world: town, start: starts } = rules.scouts!;
		const clawsOnly = { ...rules, scouts: { world: town, start: starts } };
		// In at a ground floor window of each home, a pilot 3 m back from it.
		const tore = homesOf(layout.buildings).flatMap(({ building, b, id }) => {
			const w = homeWindows(b, id).find((p) => p.y0 < 3);
			if (!w) return [];
			const mid = { x: (w.a[0] + w.b[0]) / 2, z: (w.a[1] + w.b[1]) / 2 };
			const off = (d: number) => at(mid.x + w.out[0] * d, mid.z + w.out[1] * d, d < 0 ? 0.3 : 0);
			const facing = Math.atan2(-w.out[0], -w.out[1]);
			const start = placePilot(away(), rules, off(-3), facing + Math.PI);
			const s = scoutAt(world, off(6), facing);
			const steps = play({ ...start, scouts: [s] }, 8, clawsOnly);
			const end = steps.at(-1)!.run;
			const clawed = steps.flatMap((x) => x.invidHits ?? []);
			const took = end.ruins?.buildings.hurt[building];
			if (!clawed.length) return [];
			expect(took?.hp, id).toBeCloseTo(strength(building) - clawed.length * INVID_HARM.claw);
			expect(end.death.mia, id).toBeNull();
			return [clawed.length];
		});
		expect(tore.length).toBeGreaterThan(3);
		expect(Math.max(...tore)).toBeGreaterThan(3);
	});
});

describe('a house coming down on the Invid (#3418)', () => {
	const standing = (off: number, more: Partial<Scout> = {}) => {
		const run: Run = { ...away(), scouts: [{ ...scoutBy(off), ...more }] };
		return harm(run, 25, (k) => (k < 5 ? claws('enforcer', 30) : []));
	};

	it('takes one right against it, and not one eight metres off or in the air', () => {
		expect(scoutUp(standing(2.6).run.scouts![0]!)).toBe(false);
		expect(scoutUp(standing(8).run.scouts![0]!)).toBe(true);
		const flight = { phase: 'air', ms: 0, to: mid, vy: 0, legs: 1 } as const;
		expect(scoutUp(standing(2.6, { flight }).run.scouts![0]!)).toBe(true);
	});

	it('one that knows the rumble gets clear in time', () => {
		const run: Run = { ...away(), scouts: [scoutBy(2.6)] };
		// Rumbling, as the whole step then plays on.
		let now = harm(run, 0.1, () => claws('enforcer', 30)).run;
		for (let k = 0; !rules.ruins!.rumbles().length && k < 1200; k++)
			now = harm(now, STEP_MS / 1000, () => []).run;
		expect(rules.ruins!.rumbles().map((r) => r.building)).toEqual([HOUSE]);
		const steps = play({ ...now, scouts: [scoutBy(2.6)] }, 6);
		expect(steps.some((s) => s.ruins?.events?.some((e) => e.kind === 'fall'))).toBe(true);
		expect(scoutUp(steps.at(-1)!.run.scouts![0]!)).toBe(true);
	});

	it('a Soldier, who only walks, gets clear too', () => {
		// Told to stand and look, it is going nowhere but for the rumble.
		const told = {
			by: 1,
			rank: RANK.royalCommand,
			phase: 'call',
			ms: 0,
			at: at(0, 0),
			look: { x: plan.x0 - 30, z: mid.z },
			leave: []
		} as const;
		const ends = (rumbles: boolean) => {
			let s = soldierAt(world, { x: plan.x0 - 1.2, z: mid.z }, Math.PI / 2);
			s = { ...s, told };
			for (let ms = 0; ms < RUIN.rumbleS * 1000; ms += STEP_MS)
				s = stepSoldier(s, null, world, STEP_MS, {
					rumbles: rumbles ? [{ building: HOUSE, plan, ms }] : []
				}).scout;
			return beside(plan, s.position, HOUSE_FALL.near);
		};
		expect(ends(false), 'it stands there').toBe(true);
		expect(ends(true)).toBe(false);
	});

	it('one with its eyes on its quarry stays too long', () => {
		const r = { building: HOUSE, plan, ms: 2000 };
		const here = { x: plan.x0 - 2.4, z: mid.z };
		expect(shakenBy([r], here, false)).toBe(r);
		expect(shakenBy([r], here, true)).toBeUndefined();
		expect(shakenBy([{ ...r, ms: HOUSE_FALL.holdMs }], here, true)).toBeDefined();
		expect(shakenBy([{ ...r, ms: 100 }], here, false)).toBeUndefined();
		const out = clearOfFall(r, here, (p) => p)!;
		expect(beside(plan, out, HOUSE_FALL.near)).toBe(false);
		expect(out.x).toBeLessThan(here.x);
		expect(clearOfFall(r, here, () => here)).toBeNull();
	});
});

describe('the homes’ smoke and fire (#3418)', () => {
	it('come out of their own broken windows, never the air round them', () => {
		for (const { building, b } of homesOf(layout.buildings)) {
			const windows = burnWindows(layout, building, 10);
			expect(windows.length, b.prefab!.id).toBeGreaterThan(0);
			const body = b.parts.at(-1)!;
			const off = (p: Vec3) => Math.max(body.x0 - p.x, p.x - body.x1, body.z0 - p.z, p.z - body.z1);
			for (const p of [
				...fireWindows(layout, building, 10),
				...smokeWindows(layout, building, 6)
			]) {
				expect(off(p), b.prefab!.id).toBeCloseTo(0.5, 1);
				expect(p.y).toBeGreaterThan(body.y0);
				expect(p.y).toBeLessThanOrEqual(body.y1);
			}
		}
	});
});
