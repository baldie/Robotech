// The sleepers in the hive's wall (#4502, Experimental `?alphahives=on`): each pod broken by
// itself, and some of the rest waking, one after another, as its guards go down.
import { describe, expect, it } from 'vitest';
import { steps, STILL } from '../earth/armourSkid.checks';
import { fromHive, HIVE, type Hive } from '../earth/hive';
import { PODS, type Pod } from '../earth/hivePods';
import { scoutUp, type Scout } from '../earth/scout';
import { dataOf, townOf } from '../earth/scout.checks';
import { STEP_MS } from '../loop';
import { STAND_STILL } from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { stepRun, type Run, type RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { startRun } from './start';

const MORE = '&alphahives=on';
const ON = buildCityRules(dataOf(5, MORE), code, { sim: townOf(5, MORE).sim });
const s = (sec: number) => Math.round((sec * 1000) / STEP_MS);
const hive: Hive = ON.hive!.at;
const begin = () => startRun(ON, { from: 'deck', speed: 0, stages: [] });
/** The town's pods; with none, the test fails here. */
function pods(): readonly Pod[] {
	expect(hive.pods.length, 'pods in the wall').toBeGreaterThan(9);
	return hive.pods;
}
const states = (run: Run) => run.hive!.pods ?? {};
const broken = (run: Run) =>
	Object.entries(states(run))
		.filter(([, p]) => p.broke !== undefined)
		.map(([k]) => Number(k));
const dead = (g: Scout): Scout => ({ ...g, health: { ...g.health, left: 0 } });
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

/** The pilot on the chamber's floor, `off` m before pod `k`, looking at it, nobody else about. */
function before(k: number, off = 12, run: Run = begin()): Run {
	const { at, yaw } = pods()[k]!;
	const p = { x: at.x + Math.sin(yaw) * off, y: 0, z: at.z + Math.cos(yaw) * off };
	return { ...placePilot(run, ON, p, yaw + Math.PI), scouts: [] };
}
/** The pilot shoots, a press every so often, till `until` or `sec` are up. */
function shoots(run: Run, sec: number, until: (run: Run) => boolean): Run {
	for (let t = 0; t < s(sec) && !until(run); t++)
		run = stepRun(run, hands({ shoot: () => t % 30 === 0 }), ON).run;
	return run;
}
/** One guard of the hive's own, dead on the floor in the middle. */
const downed = (run: Run, many: number): Run => ({
	...run,
	scouts: begin()
		.scouts!.filter((g) => g.hive)
		.slice(0, many)
		.map(dead)
});
/** Every step of `sec` with the pilot stood still and unhurt, and what each told. */
function stays(run: Run, sec: number, rules: RunRules = ON) {
	const shattered: { ms: number; pod: number }[] = [];
	const freed: Scout[] = [];
	for (let t = 0; t < s(sec); t++) {
		const was = new Set(broken(run));
		const step = stepRun(run, STILL, rules);
		run = { ...step.run, discs: [] };
		delete (run as { pilotHurt?: unknown }).pilotHurt;
		for (const pod of broken(run).filter((k) => !was.has(k))) {
			shattered.push({ ms: t * STEP_MS, pod });
			expect(step.pods?.shattered?.length, 'it is told').toBeGreaterThan(0);
		}
		for (const g of run.scouts!) if (g.hatch && !freed.some((f) => f.id === g.id)) freed.push(g);
	}
	return { run, shattered, freed };
}

describe('the sleepers in the hive’s wall (#4502)', () => {
	it('has pods all round the chamber, proud of its wall, off one another and its ways', () => {
		const all = pods();
		all.forEach((p, k) => {
			expect(fromHive(hive, p.at)).toBeGreaterThan(38);
			expect(fromHive(hive, p.out)).toBeLessThan(fromHive(hive, p.at) - 3);
			for (const o of all.slice(k + 1)) expect(gap(p.at, o.at)).toBeGreaterThan(6);
		});
	});

	it('stops a pilot at a pod, short of the wall', () => {
		const walk = hands({ foot: () => ({ ...STAND_STILL, forward: 1 }) });
		const run = steps(before(3, 8), [[s(4), walk]], ON).at(-1)!.run;
		const { at, yaw } = pods()[3]!;
		const p = run.foot!.position;
		const off = (p.x - at.x) * Math.sin(yaw) + (p.z - at.z) * Math.cos(yaw);
		expect(off).toBeGreaterThan(PODS.proud - 0.3);
		expect(off).toBeLessThan(PODS.proud + 1.2);
	});

	it('breaks the pod that is shot, and none beside it, and nothing comes out', () => {
		pods();
		const one = stepRun(before(3), hands({ shoot: () => true }), ON).run;
		expect(states(one)[3]?.hits, 'one round is not enough').toBe(1);
		expect(broken(one)).toEqual([]);
		const run = shoots(before(3), 20, (r) => broken(r).length > 0);
		expect(broken(run)).toEqual([3]);
		expect(states(run)[3]!.freed).toBeUndefined();
		expect(Object.keys(states(run))).toEqual(['3']);
		const after = stays({ ...run, scouts: [] }, 4);
		expect(after.freed).toEqual([]);
		expect(broken(after.run)).toEqual([3]);
	});

	it('wakes some of them one after another as its guards go down, each from its own pod', () => {
		const all = pods();
		let run = downed(before(3, 30), 3);
		const { shattered, freed, run: end } = stays(run, 45);
		expect(shattered.length).toBe(3);
		shattered
			.slice(1)
			.forEach((b, k) => expect(b.ms - shattered[k]!.ms).toBeGreaterThanOrEqual(PODS.apartMs));
		expect(new Set(shattered.map((b) => b.pod)).size).toBe(3);
		expect(freed.map((g) => g.hatch!.pod)).toEqual(shattered.map((b) => b.pod));
		for (const g of freed) {
			expect(g.kind).toBe('shockTrooper');
			expect(gap(g.position, all[g.hatch!.pod]!.at)).toBeLessThan(1.5);
			const now = end.scouts!.find((o) => o.id === g.id)!;
			expect(now.hatch).toBeUndefined();
			expect(now.guest).toBe(true);
		}
		// Put down in their turn, they wake no more than a raid's worth.
		run = end;
		for (let k = 0; k < 8; k++) run = stays({ ...run, scouts: run.scouts!.map(dead) }, 12).run;
		expect(broken(run).length).toBe(PODS.most);
	}, 60_000);

	it('clears the wall, and comes for who is there', () => {
		pods();
		const start = downed(before(3, 30), 1);
		const first = stays(start, 12);
		const one = first.freed[0]!;
		expect(one).toBeDefined();
		const ground = (g: Scout) => fromHive(hive, g.position);
		let run = first.run;
		let fired = 0;
		let near = Infinity;
		for (let t = 0; t < s(20); t++) {
			const step = stepRun(run, STILL, ON);
			run = { ...step.run, discs: [] };
			fired += step.scouts?.fired?.length ?? 0;
			const g = run.scouts!.find((o) => o.id === one.id)!;
			if (!g.hatch) expect(ground(g)).toBeLessThan(HIVE.dome.half - HIVE.shell.wall - 2);
			near = Math.min(near, gap(g.position, run.foot!.position));
		}
		expect(near).toBeLessThan(24);
		expect(fired).toBeGreaterThan(0);
	}, 60_000);

	it('wakes none while no guard has gone down, nor for nobody inside', () => {
		pods();
		expect(stays(before(3, 30), 20).shattered).toEqual([]);
		const out = placePilot(begin(), ON, { x: hive.x + 140, y: 0, z: hive.z }, 0);
		expect(stays(downed(out, 3), 20).shattered).toEqual([]);
	}, 60_000);

	it('wakes only those whose pods are whole', () => {
		const all = pods();
		const gone = Object.fromEntries(all.map((_, k) => [k, { hits: 3, broke: 0 }]));
		const run = downed(before(3, 30), 3);
		const none = { ...run, hive: { ...run.hive!, pods: gone } };
		expect(stays(none, 20).freed).toEqual([]);
		// All but one: that one wakes, once.
		const left = { ...gone };
		delete left[5];
		const last = stays({ ...run, hive: { ...run.hive!, pods: left } }, 30);
		expect(last.freed.map((g) => g.hatch!.pod)).toEqual([5]);
	}, 60_000);

	it('kills one that is waking if its pod is broken first', () => {
		pods();
		let run = downed(before(3, 30), 1);
		for (let t = 0; t < s(20) && !Object.values(states(run)).some((p) => p.stirs); t++)
			run = stepRun(run, STILL, ON).run;
		const [k] = Object.entries(states(run)).find(([, p]) => p.stirs !== undefined) ?? [];
		expect(k, 'one stirs').toBeDefined();
		const there = { ...before(Number(k), 12, run), scouts: [] };
		const shot = shoots(
			{
				...there,
				hive: { ...run.hive!, pods: { [Number(k)]: { ...states(run)[Number(k)]!, hits: 2 } } }
			},
			1,
			(r) => broken(r).length > 0
		);
		expect(broken(shot)).toEqual([Number(k)]);
		expect(stays(shot, 4).freed).toEqual([]);
	}, 60_000);

	it('is the same wall for everybody in a shared world, over the wire', () => {
		pods();
		let world = joinWorld(createWorld(before(3, 30), SOLO), 'ben', before(7));
		const shoot = (t: number) => hands({ shoot: () => t % 30 === 0 });
		for (let t = 0; t < s(8); t++) {
			world = stepWorld(world, { [SOLO]: STILL, ben: shoot(t) }, ON).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
		}
		expect(broken(seatOf(world, SOLO))).toEqual([7]);
		expect(seatOf(world, 'ben').hive).toEqual(seatOf(world, SOLO).hive);
		// A guard down with the two of them inside: one wakes, for both.
		const run = downed(seatOf(world, SOLO), 1);
		world = { ...world, scouts: run.scouts! };
		for (let t = 0; t < s(12); t++)
			world = stepWorld(world, { [SOLO]: STILL, ben: STILL }, ON).world;
		expect(broken(seatOf(world, 'ben'))).toHaveLength(2);
		expect(seatOf(world, 'ben').scouts!.filter((g) => g.hive && scoutUp(g))).not.toHaveLength(0);
		expect(seatOf(world, 'ben').hive).toEqual(seatOf(world, SOLO).hive);
	}, 60_000);
});
