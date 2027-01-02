// The heaps of rubble round the Earth town are ramps to the Cyclone (#3827), and
// its armour's run goes on into its wheels: each alone, then one into the other
// through `stepRun`, as it is played.
import { describe, expect, it } from 'vitest';
import { ARMOUR, inArmour, standsArmoured } from '../drive/armour';
import { forwardSpeed, type Drive } from '../drive';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunStep } from '../run';
import { TOWN } from './town';
import { HEAPS, ridden, rough, ways } from './rubbleRamp.checks';

const SOME = HEAPS.filter((_, i) => i % 8 === 0);
const rides = (speed: number) => SOME.flatMap((m) => ways(4).map((w) => ridden(m, w, speed)));

describe('a heap of rubble under the Cyclone (#3827)', () => {
	it('is ridden over from any side, slow or fast, into nothing and at its own speed', () => {
		expect(SOME.length).toBeGreaterThan(3);
		for (const speed of [4, 24]) expect(rough(SOME, 4, speed)).toEqual([]);
	});

	it('is rolled over at low speed, its wheels on it all the way', () => {
		for (const r of rides(4)) {
			expect(r.air, r.it).toBe(0);
			expect(r.jolt, r.it).toBeLessThan(1.8);
		}
	});

	it('throws it off its crest at speed, no jump pressed, and it lands still going', () => {
		for (const speed of [16, 24, 34]) {
			const all = rides(speed);
			const flown = all.filter((r) => r.air > 0.25);
			expect(flown.length / all.length, `${speed} m/s`).toBeGreaterThan(0.75);
			for (const r of flown) expect(r.landed, r.it).toBeGreaterThan(0.9);
		}
	});

	it('throws it further the faster it goes, and never over the roofs', () => {
		const mean = (speed: number) => {
			const all = rides(speed);
			for (const r of all) expect(r.clear, r.it).toBeLessThan(6);
			return all.reduce((sum, r) => sum + r.air, 0) / all.length;
		};
		const [slow, fast, flat] = [mean(12), mean(24), mean(50)];
		expect(fast).toBeGreaterThan(slow + 0.1);
		expect(flat).toBeGreaterThan(fast);
	});
});

const SEARCH = '?biome=earth&cityseed=5&saddlegun=off';
const rules = buildCityRules(
	cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false }),
	code
);
const stick = (forward: number, right: number, sprint = false): RunInput =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, forward, right, sprint }) });
const STILL = hands();
const CHANGE = Math.ceil(ARMOUR.changeMs / (1000 / 60)) + 2;
const speedOf = (d: Drive) => Math.hypot(d.vx, d.vz);

function play(run: Run, ticks: number, input: RunInput): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, rules));
	return steps;
}
const after = (run: Run, ticks: number, input: RunInput) => play(run, ticks, input).at(-1)!.run;

/** Stood in armour at (x, z), looking along `heading`, nothing else about. */
function armoured(x = -40, z = 0, heading = Math.PI / 2): Run {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const left = run.cars![0]!;
	const on = after(placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0), 1, use);
	const seat: Run = {
		...on,
		drive: { ...on.drive!, x, z, heading, vx: 0, vz: 0 },
		foot: { ...on.foot!, yaw: heading, facing: heading, pitch: 0 },
		tank: { level: 10, max: 10 },
		scouts: []
	};
	const up = after(after(seat, 1, hands({ transform: () => true })), CHANGE, STILL);
	expect(standsArmoured(up.drive)).toBe(true);
	return up;
}
/** Transform pressed on the run, the stick as it was. */
const folds = (run: Run, input: RunInput): RunStep[] => {
	const first = stepRun(run, { ...input, transform: () => true }, rules);
	return [first, ...play(first.run, CHANGE, input)];
};

describe('running armour folded into its wheels (#3827)', () => {
	it('keeps its speed and its way every tick of the change, jogging or at a sprint', () => {
		for (const sprint of [false, true]) {
			const input = stick(1, 0, sprint);
			const run = after(armoured(), 60, input);
			const pace = speedOf(run.drive!);
			expect(pace).toBeGreaterThan(sprint ? 14 : 9);
			// Button up through the change: coasts at the armour's speed (#3827; holding sprint pulls away, #4577).
			const steps = folds(run, STILL);
			for (const s of steps.filter((q) => inArmour(q.run.drive))) {
				expect(speedOf(s.run.drive!)).toBeCloseTo(pace, 1);
				expect(s.run.drive!.vz).toBeCloseTo(0, 1);
			}
			const end = steps.at(-1)!.run.drive!;
			expect(inArmour(end)).toBe(false);
			expect(forwardSpeed(end)).toBeGreaterThan(pace - 0.5);
		}
	});

	it('goes the way it ran, not the way it looked: the bike turns to it', () => {
		for (const [forward, right] of [
			[1, 1],
			[1, -1],
			[0, 1]
		] as const) {
			// Past the end of the main street, with room to either side.
			const run = after(armoured(TOWN.mainReach + 5), 40, stick(forward, right));
			const { vx, vz } = run.drive!;
			const pace = Math.hypot(vx, vz);
			// The last of it still in armour: past that it rolls as a bike does.
			const end = folds(run, STILL)
				.filter((q) => inArmour(q.run.drive))
				.at(-1)!.run.drive!;
			expect(end.vx, `${forward},${right}`).toBeCloseTo(vx, 0);
			expect(end.vz, `${forward},${right}`).toBeCloseTo(vz, 0);
			expect(forwardSpeed(end), `${forward},${right}`).toBeGreaterThan(pace - 0.5);
		}
	});

	it('run backward, it rolls on backward, never spun right round', () => {
		const run = after(armoured(), 60, stick(-1, 0));
		const { vx, heading } = run.drive!;
		const end = folds(run, STILL).at(-1)!.run.drive!;
		expect(vx).toBeLessThan(-5);
		expect(end.vx).toBeCloseTo(vx, 0);
		expect(end.heading).toBeCloseTo(heading, 1);
	});

	it('standing, it stays where it stands', () => {
		const run = armoured();
		const end = folds(run, STILL).at(-1)!.run.drive!;
		expect(Math.hypot(end.x - run.drive!.x, end.z - run.drive!.z)).toBeLessThan(0.05);
	});
});

describe('the two together (#3827)', () => {
	it('running at a heap, folded just short of it, it is thrown off the crest and rides on', () => {
		const sprint = stick(1, 0, true);
		let flown = 0;
		for (const m of SOME)
			for (const way of ways(4)) {
				const { x, z } = m.box.center;
				const [s, c] = [Math.sin(way), Math.cos(way)];
				const at = `${x.toFixed(0)},${z.toFixed(0)} heading ${way.toFixed(1)}`;
				const on = armoured(x - s * 14, z - c * 14, way);
				// Its run-up, given it: the ground short of a heap is short.
				const ran = { ...on, drive: { ...on.drive!, vx: s * 16, vz: c * 16 } };
				const steps = [...folds(ran, sprint), ...play(folds(ran, sprint).at(-1)!.run, 90, STILL)];
				const past = steps.map((q) => q.run.drive!);
				if (past.some((d) => d.air)) flown++;
				const over = past.find((d) => (d.x - x) * s + (d.z - z) * c > 7);
				expect(over, at).toBeDefined();
				expect(speedOf(over!), at).toBeGreaterThan(12);
			}
		expect(flown).toBeGreaterThan(SOME.length * 4 * 0.6);
	});
});
