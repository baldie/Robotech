/**
 * What the hands are at on foot (#4083), through the run: a canister thrown, one
 * poured, scrap worked at, a mine set and the beacon planted. On the rules both a
 * page and a server build (core/net/cityRules).
 */
import { describe, expect, it } from 'vitest';
import { BEACON, roofUnder } from '../beacon/beacon';
import { MINE } from '../earth/mines';
import * as mines from '../earth/mines.checks';
import { bike, rules as town, standing, STREET } from '../earth/pickups.checks';
import * as scrap from '../earth/scrap.checks';
import { partNow } from '../earth/scrapStep';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { JOB_MS, type Job } from '../onfoot/handJobs';
import { placePilot } from '../onfoot/placePilot';
import { createWorld, joinWorld, stepWorld } from '../players/world';
import { afoot, calm, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';

const STAND = hands();
const HOLD = hands({ exitHeld: () => true });
const TAP = hands({ exitTap: () => true });
const WALK = { ...onFoot.STAND_STILL, forward: 1 };
/** The Use pressed, held, and let go `ms` after the press. */
const held =
	(ms: number, after: RunInput = STAND) =>
	(t: number) => {
		if (t === 0) return use;
		if (t * STEP_MS < ms) return t * STEP_MS >= HOLDS.press ? HOLD : STAND;
		// Let go early, it was a tap.
		return ms < HOLDS.press && (t - 1) * STEP_MS < ms ? TAP : after;
	};

function play(run: Run, ms: number, at: (t: number) => RunInput, rules: RunRules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t * STEP_MS < ms; t++) {
		steps.push(stepRun(run, at(t), rules));
		run = steps.at(-1)!.run;
	}
	return steps;
}
const jobs = (steps: readonly RunStep[]) => steps.map((s) => s.run.foot?.job?.how);
const of = (steps: readonly RunStep[], how: Job) =>
	steps.filter((s) => s.run.foot?.job?.how === how);
const bare = (run: Run): Run => {
	if (!run.foot) return run;
	const { job, ...foot } = run.foot;
	void job;
	return { ...run, foot };
};
/** The same run whether or not the pose is ever on the record: it is looks alone. */
function onlyLooks(run: Run, ms: number, at: (t: number) => RunInput, rules: RunRules) {
	const seen = play(run, ms, at, rules);
	let plain = run;
	for (let t = 0; t < seen.length; t++) plain = bare(stepRun(plain, at(t), rules).run);
	const { footBefore: _a, ...end } = bare(seen.at(-1)!.run);
	const { footBefore: _b, ...want } = plain;
	void [_a, _b];
	expect(end).toEqual(want);
}

describe('the throw (#4083)', () => {
	const run = () => standing(STREET.x, STREET.z, 6);

	it('is drawn back from the press, and leaves the step it always did', () => {
		const steps = play(run(), 1200, held(500), town);
		const gone = steps.findIndex((s) => s.cells?.thrown);
		expect(gone * STEP_MS).toBeCloseTo(HOLDS.press, -2);
		expect(new Set(jobs(steps.slice(0, gone)))).toEqual(new Set(['wind']));
		expect(steps[gone - 1]!.run.foot!.job!.ms).toBeGreaterThan(HOLDS.press - 60);
		expect(steps[gone]!.run.foot!.job).toEqual({ how: 'throw', ms: 0 });
		const ms = of(steps, 'throw').length * STEP_MS;
		expect(Math.abs(ms - JOB_MS.throw)).toBeLessThan(40);
		expect(jobs(steps).at(-1)).toBeUndefined();
		onlyLooks(run(), 1200, held(500), town);
	});

	it('is let go of with the Use, and thrown on the run they run on', () => {
		const early = play(run(), 400, held(150), town);
		expect(of(early, 'wind').length).toBeGreaterThan(5);
		expect(jobs(early).at(-1)).toBeUndefined();
		expect(of(early, 'throw')).toEqual([]);
		const running = (t: number) => {
			const base = held(500)(t);
			return { ...base, foot: () => ({ ...WALK, sprint: true }) };
		};
		const steps = play(run(), 700, running, town);
		expect(of(steps, 'throw').length).toBeGreaterThan(5);
		onlyLooks(run(), 700, running, town);
	});
});

describe('the pour (#4083)', () => {
	const beside = () => standing(bike.x, bike.z - 0.9, 9, 1);

	it('goes on at the filler for as long as it pours, each canister anew', () => {
		const steps = play(beside(), 1700, held(1300), town);
		const pours = of(steps, 'pour');
		const poured = steps.filter((s, i) => i && s.run.tank!.level > steps[i - 1]!.run.tank!.level);
		expect(poured.length).toBeGreaterThan(30);
		expect(poured.every((s) => s.run.foot!.job?.how === 'pour')).toBe(true);
		expect(jobs(steps).at(-1)).toBeUndefined();
		const { at } = pours[0]!.run.foot!.job!;
		expect(at!.y - bike.y).toBeGreaterThan(0.9);
		expect(Math.hypot(at!.x - bike.x, at!.z - bike.z)).toBeLessThan(0.4);
		const ms = pours.map((s) => s.run.foot!.job!.ms);
		expect(ms.some((m, i) => i > 0 && m < ms[i - 1]!)).toBe(true);
		expect(Math.max(...ms)).toBeLessThan(HOLDS.fill);
		onlyLooks(beside(), 1700, held(1300), town);
	});
});

describe('the salvage (#4083)', () => {
	const car = () => scrap.at(scrap.placeOf('car'));

	it('goes on at the part while it is worked at, and stops as the Use is let go', () => {
		const steps = play(car(), 1500, held(1000), scrap.rules);
		const working = steps.filter((s) => s.scrap?.working);
		expect(working.length).toBeGreaterThan(20);
		expect(of(steps, 'scrap')).toEqual(working);
		const { job } = working.at(-1)!.run.foot!;
		const { x, y, z } = partNow(car(), scrap.rules, scrap.placeOf('car'), true)!;
		expect(job!.at).toEqual({ x, y, z });
		expect(job!.ms).toBeGreaterThan(900);
		onlyLooks(car(), 1500, held(1000), scrap.rules);
	});

	it('begins again with the next go (#4332), and is over once it is out', () => {
		const once = play(car(), 1500, held(1000), scrap.rules).at(-1)!.run;
		const again = play(once, HOLDS.salvage + 100, held(Infinity), scrap.rules);
		expect(of(again, 'scrap')[0]!.run.foot!.job!.ms).toBeLessThan(HOLDS.press + 60);
		expect(again.some((s) => s.scrap?.out)).toBe(true);
		expect(jobs(again).at(-1)).toBeUndefined();
	});
});

describe('the mine and the beacon (#4083)', () => {
	const street = () => mines.holding(-60, 0, Math.PI / 2);
	/** On the first roof there is, the beacon in hand, held out to be planted. */
	const roofed = (): Run => {
		const run = afoot(calm);
		const { roofs, tuning, post } = calm.beacon!;
		const at = roofs
			.map((r) => ({ r, x: r.x0 + 3, y: r.y1, z: r.z0 + 3 }))
			.find((p) => roofUnder(roofs, p, tuning) === p.r && post(p))!;
		return placePilot(
			{ ...run, beacon: { ...run.beacon!, phase: 'carried' } },
			calm,
			{ x: at.x, y: at.y, z: at.z },
			0
		);
	};

	it('are down for as long as the pilot is, at the thing set', () => {
		expect([JOB_MS.mine, JOB_MS.beacon]).toEqual([MINE.crouchMs, BEACON.plantCrouchMs]);
		const mine = play(street(), 1500, held(400), mines.rules);
		const beacon = play(roofed(), 1500, held(400), calm);
		for (const [how, steps] of [
			['mine', mine],
			['beacon', beacon]
		] as const) {
			const first = steps.findIndex((s) => s.mines?.planted ?? s.beacon?.planted);
			expect(first, how).toBeGreaterThan(0);
			const { mines: m, beacon: b, foot } = steps[first]!.run;
			const at = how === 'mine' ? m!.set[0]!.at : b!.planted!.at;
			expect(foot!.job).toEqual({ how, ms: 0, at });
			expect(Math.abs(of(steps, how).length * STEP_MS - MINE.crouchMs), how).toBeLessThan(40);
			expect(jobs(steps).at(-1)).toBeUndefined();
		}
		onlyLooks(street(), 1500, held(400), mines.rules);
		onlyLooks(roofed(), 1500, held(400), calm);
	});

	it('are left as soon as the pilot steps away, or jumps', () => {
		for (const more of [WALK, { ...onFoot.STAND_STILL, jump: true }]) {
			const go = hands({ foot: () => more });
			const steps = play(street(), 1000, held(750, go), mines.rules);
			const left = steps.findIndex((s, t) => t > 25 && !s.run.foot?.job);
			expect(left * STEP_MS).toBeGreaterThan(700);
			expect(left * STEP_MS).toBeLessThan(800);
		}
	});

	it('are the hands of whoever does it, in a world of two', () => {
		const ben = placePilot(afoot(calm), calm, { x: -719.4, y: 0, z: 57 }, 0);
		let world = joinWorld(createWorld(roofed(), 'ada'), 'ben', ben);
		const seen = { ada: 0, ben: 0 };
		for (let t = 0; t < 40; t++) {
			({ world } = stepWorld(world, { ada: held(400)(t), ben: STAND }, calm));
			for (const id of ['ada', 'ben'] as const)
				if (world.players[id]!.foot?.job?.how === 'beacon') seen[id]++;
		}
		expect(seen.ada).toBeGreaterThan(5);
		expect(seen.ben).toBe(0);
	});
});

it('somebody at work does not flinch: they are doing something else (#4083)', () => {
	const run = scrap.at(scrap.placeOf('car'));
	const { x, z } = run.foot!.position;
	const mined: Run = {
		...run,
		mines: {
			...run.mines!,
			set: [{ id: 0, at: { x: x + 12, y: 0, z }, yaw: 0, setAt: 0, goesAt: 700 }]
		}
	};
	const flinches = (at: (t: number) => RunInput) =>
		play({ ...mined, clock: 0 }, 1200, at, scrap.rules).filter(
			(s) => s.run.foot?.reaction?.how === 'flinch'
		).length;
	expect(flinches(() => STAND)).toBeGreaterThan(5);
	expect(flinches(held(Infinity))).toBe(0);
});
