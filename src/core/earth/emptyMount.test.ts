// Getting on the Cyclone with nothing in its tank (#4095), played through `stepRun` as the game plays it.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import type { FootIntent } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { driveOffer, stepRun, type Run, type RunInput, type RunStep } from '../run';
import { CELLS, emptyWords } from './cells';
import { PICKUP } from './pickups';
import { dataOf, townOf } from './scout.checks';

const rules = buildCityRules(dataOf(5, '&scout=off'), code, { sim: townOf(5).sim });
const kit = rules.drive!;
const bikeId = kit.cars.find((c) => c.cls === 'cyclone')!.id;
const STILL = hands();
const foot = (f: Partial<FootIntent>, more: Partial<RunInput> = {}) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, ...f }), ...more });
const GAS = foot({ gas: true });

function play(run: Run, ticks: number, input: RunInput): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, rules));
	return steps;
}
const after = (run: Run, ticks: number, input: RunInput) => play(run, ticks, input).at(-1)!.run;
const clicks = (steps: readonly RunStep[]) => steps.filter((s) => s.drive?.clicked).length;
const speed = (run: Run) => Math.hypot(run.drive!.vx, run.drive!.vz);

/** Beside the Cyclone, with `level` in its tank. */
function beside(level: number): Run {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const { x, y, z } = run.cars!.find((c) => c.id === bikeId)!;
	return {
		...placePilot(run, rules, { x, y, z: z - 0.9 }, 0),
		tank: { ...run.tank!, level },
		hand: { ...run.hand!, dropped: [] },
		cells: { ...run.cells!, belt: 0, whole: 0 }
	};
}
/** On it, empty, the Use let go. */
function mounted(): Run {
	const on = after(after(beside(0), 1, use), 1, STILL);
	expect(on.drive?.id).toBe(bikeId);
	return on;
}
/** `run` with a canister's worth on its way to the tank, as one lying near flies there. */
const refuelled = (run: Run, ticks: number = CELLS.cell): Run => {
	const { x, y, z } = run.drive!;
	const at = { x: x + 0.5, y: y + 0.3, z };
	const since = run.clock - PICKUP.flyMs;
	return { ...run, cells: { ...run.cells!, flying: [{ from: at, at, before: at, ticks, since }] } };
};

describe('getting on an empty Cyclone (#4095)', () => {
	it('is on offer, takes them on, says it is empty, and keeps them on it', () => {
		const run = beside(0);
		expect(driveOffer(run, rules)).toBe('in');
		const on = stepRun(run, use, rules);
		expect(on.run.drive?.id).toBe(bikeId);
		expect(on.drive?.in).toMatchObject({ bike: true, dry: true });
		expect(emptyWords(on.run)).toBe('Protoculture fuel empty');
		const sat = after(on.run, 5 * 60, STILL);
		expect(sat.drive?.id).toBe(bikeId);
		expect(emptyWords(sat)).toBe('Protoculture fuel empty');
		// The Use gets them off as ever, and nothing is said on foot.
		const off = after(sat, 1, use);
		expect(off.drive ?? null).toBeNull();
		expect(emptyWords(off)).toBeNull();
	});

	it('with something in it, says and clicks nothing', () => {
		const on = stepRun(beside(CELLS.start), use, rules);
		expect(on.drive?.in).toEqual({ runs: true, seat: 'driver', bike: true });
		expect(emptyWords(on.run)).toBeNull();
		const steps = play(after(on.run, 1, STILL), 60, GAS);
		expect(clicks(steps)).toBe(0);
		expect(speed(steps.at(-1)!.run)).toBeGreaterThan(5);
	});

	it('clicks once a press, however long it is held, again at the next, and never moves', () => {
		const first = play(mounted(), 120, GAS);
		expect(first.map((s) => !!s.drive?.clicked).indexOf(true)).toBe(0);
		expect(clicks(first)).toBe(1);
		const let_ = play(first.at(-1)!.run, 1, STILL);
		expect(clicks(let_)).toBe(0);
		const again = play(let_.at(-1)!.run, 120, GAS);
		expect(clicks(again)).toBe(1);
		expect(speed(again.at(-1)!.run)).toBe(0);
		expect(again.at(-1)!.run.drive!.boost).toBe(0);
		// The brake, the bars and pushing up are no throttle.
		const rest = after(again.at(-1)!.run, 1, STILL);
		for (const f of [{ forward: -1 }, { right: 1 }, { forward: 1, sprint: true }])
			expect(clicks(play(rest, 10, foot(f)))).toBe(0);
	});

	it('the button already down as they get on is no try, till it is let go', () => {
		const on = after(beside(0), 1, foot({ gas: true }, { exit: () => true }));
		expect(on.drive?.id).toBe(bikeId);
		expect(clicks(play(on, 30, GAS))).toBe(0);
		expect(clicks(play(after(on, 1, STILL), 30, GAS))).toBe(1);
	});

	it('refuelled under them, the words go and the throttle drives, held through it or pressed anew', () => {
		for (const held of [true, false]) {
			const tried = after(mounted(), 10, GAS);
			const steps = play(refuelled(held ? tried : after(tried, 1, STILL)), 60, GAS);
			const end = steps.at(-1)!.run;
			expect(end.tank!.level).toBeGreaterThan(0);
			expect(emptyWords(end)).toBeNull();
			expect(speed(end), `held ${held}`).toBeGreaterThan(5);
			// Pressed anew, the tick before the fuel is in may still click.
			expect(clicks(steps)).toBeLessThanOrEqual(held ? 0 : 1);
			expect(clicks(play(after(end, 1, STILL), 30, GAS))).toBe(0);
		}
	});

	it('filled from outside the saddle, by a teammate at a truck, it runs too', () => {
		const run = mounted();
		const full = after({ ...run, tank: { ...run.tank!, level: 5 } }, 1, STILL);
		expect(emptyWords(full)).toBeNull();
		expect(speed(after(full, 60, GAS))).toBeGreaterThan(5);
	});

	it('run dry on the way with the button held, that press is no new try; the next one is, and it still puts them off', () => {
		const on = after(after(beside(CELLS.start), 1, use), 1, STILL);
		const fast = after(on, 60, GAS);
		const steps = play({ ...fast, tank: { ...fast.tank!, level: 1e-6 } }, 30, GAS);
		expect(steps.some((s) => s.cells?.dry)).toBe(true);
		expect(clicks(steps)).toBe(0);
		const rolling = steps.at(-1)!.run;
		expect(emptyWords(rolling)).toBe('Protoculture fuel empty');
		expect(clicks(play(after(rolling, 1, STILL), 30, GAS))).toBe(1);
		const off = after(rolling, 30 * 60, STILL);
		expect(off.drive ?? null).toBeNull();
		// ...and they may get back on it.
		const { x, y, z } = off.cars!.find((c) => c.id === bikeId)!;
		const by = placePilot(off, rules, { x, y, z: z - 0.9 }, 0);
		const back = after(by, 1, use);
		expect(after(back, 60, STILL).drive?.id).toBe(bikeId);
	});

	it('never folds into its armour empty, and the press does nothing else', () => {
		const run = after(mounted(), 1, hands({ transform: () => true }));
		const end = after(run, Math.ceil(2000 / STEP_MS), STILL);
		expect([end.drive?.id, kit.code.inArmour(end.drive!)]).toEqual([bikeId, false]);
	});

	it('the phone keeps its Accelerate button up, there to try', () => {
		const on = mounted().drive!;
		expect(kit.code.takesGas(on)).toBe(false);
		expect(kit.code.offersGas(on)).toBe(true);
		expect(kit.code.offersGas({ ...on, dead: true })).toBe(false);
		expect(kit.code.offersGas({ ...on, seat: 'passenger' })).toBe(false);
		expect(kit.code.offersGas(null)).toBe(false);
	});
});
