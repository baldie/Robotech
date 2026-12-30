// Keep Protoculture Full (#4044) in a run: the menu's act, the rides it keeps
// the tank full through, and the server's side of it.
import { describe, expect, it } from 'vitest';
import { standsArmoured } from '../drive';
import { CHANGE, riding, rulesOf, STILL } from '../earth/armourSkid.checks';
import { begin, openingOf, rulesAt, until } from '../earth/opening.checks';
import { hands, use } from '../players/hands.checks';
import { placePilot } from '../onfoot/placePilot';
import { stepRun, type Run, type RunInput } from '../run';
import { applyAct, isRunAct, type RunAct } from './acts';
import { createLocalServer } from './server';
import { createLoopback, createNetClient } from './transport';

const ON: RunAct = { kind: 'fullTank', on: true };
const OFF: RunAct = { kind: 'fullTank', on: false };
const rules = rulesOf(5);
/** On the Cyclone in the main street at `speed`, `level` in the tank. */
const rider = (level: number, speed = 0): Run => {
	const run = riding(rules, -120, 0, Math.PI / 2, speed);
	return { ...run, tank: { ...run.tank!, level } };
};
/** Each step's run. */
function runs(run: Run, inputs: readonly RunInput[]): Run[] {
	const out: Run[] = [];
	for (const input of inputs) out.push((run = stepRun(run, input, rules).run));
	return out;
}
const idle = (n: number) => Array.from({ length: n }, () => STILL);
const levels = (all: readonly Run[]) => new Set(all.map((r) => r.tank!.level));

describe('Keep Protoculture Full (#4044)', () => {
	it('is plain data over the wire, and nothing but a yes or no', () => {
		for (const act of [ON, OFF]) expect(isRunAct(JSON.parse(JSON.stringify(act)))).toBe(true);
		for (const on of [undefined, 1, 'on', null])
			expect(isRunAct({ kind: 'fullTank', on })).toBe(false);
	});

	it('fills the tank at once, to what it holds now', () => {
		expect(applyAct(rider(2), rules, ON).tank).toEqual({ level: 10, max: 10 });
		const bigger = { ...rider(2), tank: { level: 2, max: 18 } };
		expect(applyAct(bigger, rules, ON).tank).toEqual({ level: 18, max: 18 });
	});

	it('stays full riding, changing to armour, in it, and changing back', () => {
		const all = runs(applyAct(rider(2), rules, ON), [
			...idle(60),
			CHANGE,
			...idle(150),
			CHANGE,
			...idle(150)
		]);
		expect(levels(all)).toEqual(new Set([10]));
		expect(all.some((r) => standsArmoured(r.drive!))).toBe(true);
		expect(standsArmoured(all.at(-1)!.drive!)).toBe(false);
	});

	it('follows a bigger tank bought while it is on', () => {
		const on = applyAct(rider(2), rules, ON);
		const [next] = runs({ ...on, tank: { ...on.tank!, max: 14 } }, [STILL]);
		expect(next!.tank).toEqual({ level: 14, max: 14 });
	});

	it('burns as ever once it is off again, in both forms', () => {
		const armoured = runs(rider(10), [CHANGE, ...idle(150)]).at(-1)!;
		for (const from of [rider(10), { ...armoured, tank: { level: 10, max: 10 } }]) {
			const kept = runs(applyAct(from, rules, ON), idle(60)).at(-1)!;
			expect(kept.tank!.level).toBe(10);
			const off = runs(applyAct(kept, rules, OFF), idle(60)).at(-1)!;
			const never = runs(from, idle(60)).at(-1)!;
			expect(off.tank!.level).toBeLessThan(10);
			expect(off.tank!.level).toBeCloseTo(never.tank!.level, 6);
		}
	});

	it('starts an engine that had run dry', () => {
		const dry = runs(rider(0.0001, 15), idle(5)).at(-1)!;
		expect(dry.drive!.dry).toBe(true);
		const on = applyAct(dry, rules, ON);
		expect(on.drive!.dry).toBeUndefined();
		expect(runs(on, idle(5)).at(-1)!.drive!.dry).toBeUndefined();
	});

	it('leaves a run with no tank as it was, and marks one it was on in', () => {
		const { tank, ...none } = rider(2);
		void tank;
		expect(applyAct(none, rules, ON)).toBe(none);
		const run = rider(2);
		expect(applyAct(run, rules, OFF)).toBe(run);
		expect(applyAct(applyAct(run, rules, ON), rules, OFF).fullTank).toBe(false);
	});

	it('the opening still goes on: the Cyclone in the yard is ready to ride', () => {
		const yardRules = rulesAt('opening');
		const start = applyAct(begin(yardRules), yardRules, ON);
		const yard = until(start, (r) => openingOf(r).phase === 'yard', 500, yardRules).at(-1)!.run;
		expect(yard.tank!.level).toBe(yard.tank!.max);
		const bike = yard.cars!.find((c) => c.id === yardRules.drive!.standing![0]!.id)!;
		const beside = placePilot(yard, yardRules, { x: bike.x, y: bike.y, z: bike.z - 0.9 }, 0);
		const on = stepRun(beside, use, yardRules).run;
		expect(on.drive?.cls).toBe('cyclone');
		until(on, (r) => openingOf(r).phase !== 'yard', 60, yardRules, hands());
	});

	it('the server keeps it full too, and the page sees what it has', () => {
		const server = createLocalServer();
		const client = createNetClient(createLoopback(server));
		let run = client.start({ from: 'deck', speed: 0, stages: [] }, rules);
		expect(run.tank!.level).toBeLessThan(run.tank!.max);
		run = client.act(run, ON, rules);
		for (let t = 0; t < 5; t++) run = client.step(run, STILL, rules).run;
		expect(run.fullTank).toBe(true);
		expect(run.tank!.level).toBe(run.tank!.max);
		expect(server.run!.tank).toEqual(run.tank);
	});
});
