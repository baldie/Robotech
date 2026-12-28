// Pushing through a Flower of Life (#3371) through `stepRun`: slowed, steered,
// never stopped, and told once as it is touched. What it sounds like is ui/rustleAudio.
import { describe, expect, it } from 'vitest';
import { createArmour } from '../drive/armour';
import { STEP_MS } from '../loop';
import { STAND_STILL, type FootIntent } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { go, hands, kinds, two } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { PATCH, type Patch } from './flowers';
import { begin, bikeBeside, last, patches, play, rules, STAND, tapped } from './flowers.checks';
import { at } from './scout.checks';

const walk = (over: Partial<FootIntent> = {}): RunInput =>
	hands({ foot: () => ({ ...STAND_STILL, forward: 1, ...over }) });
const WALK = walk();
const SPRINT = walk({ sprint: true });

/** The pilot `off` m short of (x, z), going `yaw`, nobody about. */
const facing = (x: number, z: number, yaw: number, off: number, r = rules): Run => ({
	...placePilot(begin(r), r, at(x - Math.sin(yaw) * off, z - Math.cos(yaw) * off), yaw),
	scouts: []
});
const spotOf = (run: Run) => run.drive ?? run.foot!.position;
const speedOf = (run: Run) => {
	const { vx, vz } = run.drive ?? run.foot!;
	return Math.hypot(vx, vz);
};
const from = (run: Run, p: { x: number; z: number }) =>
	Math.hypot(spotOf(run).x - p.x, spotOf(run).z - p.z);
const brushes = (steps: readonly RunStep[]) => steps.filter((s) => s.brushed).length;
/** The steps with the pilot well among `p`'s vines, and those well past them. */
const inside = (steps: readonly RunStep[], p: { x: number; z: number }) =>
	steps.filter((s) => from(s.run, p) < PATCH.spread - 0.6);
const open = (ms: number, input: RunInput) => {
	// The same walk with no flowers there: the ruins' patch's spot, 12 m off it.
	const p = patches.at(-1)!;
	return speedOf(last(play(facing(p.x, p.z, 0, 20), ms, input)));
};

/** Seed 5's rules with a dense stand of plants round the street's, each into the next. */
const [street] = patches as [Patch, ...Patch[]];
const dense: RunRules = {
	...rules,
	flowers: {
		...rules.flowers!,
		at: [0, 1.5, 3, 4.5].map((dx) => ({ ...street, x: street.x + dx }))
	}
};

describe('pushing through a Flower of Life (#3371)', () => {
	it('crosses a plant from any side, slowed and never stopped, and is as quick as ever past it', () => {
		const jog = open(1000, WALK);
		for (const p of patches)
			for (const yaw of [0, 0.7, Math.PI / 2, 2.5, 4]) {
				const steps = play(facing(p.x, p.z, yaw, 3), 4000, WALK);
				const it = `the ${p.kind} patch, going ${yaw}`;
				const among = inside(steps, p).map((s) => speedOf(s.run));
				expect(among.length, it).toBeGreaterThan(10);
				expect(Math.max(...among), it).toBeLessThan(jog * 0.6);
				expect(Math.min(...among), it).toBeGreaterThan(jog * 0.3);
				// Straight on, and out: back up to speed within half a metre.
				const out = steps.find((s, k) => k > 60 && from(s.run, p) > PATCH.spread + 0.5)!;
				expect(speedOf(out.run), it).toBeGreaterThan(jog * 0.9);
				expect(brushes(steps), it).toBe(1);
			}
	}, 20_000);

	it('slows a sprint and a jump through it too', () => {
		const run = () => facing(street.x, street.z, 0, 4);
		const sprint = open(1500, SPRINT);
		for (const input of [SPRINT, walk({ sprint: true, jump: true })]) {
			const among = inside(play(run(), 3000, input), street);
			expect(among.length).toBeGreaterThan(5);
			expect(speedOf(among.at(-1)!.run)).toBeLessThan(sprint * 0.6);
		}
	});

	it('is steered as ever from the middle of it', () => {
		const middle = facing(street.x, street.z, 0, 0);
		const right = last(play(middle, 500, walk({ forward: 0, right: 1 })));
		expect(spotOf(right).x - street.x).toBeGreaterThan(0.6);
		expect(Math.abs(spotOf(right).z - street.z)).toBeLessThan(0.1);
		const back = last(play(middle, 500, walk({ forward: -1 })));
		expect(street.z - spotOf(back).z).toBeGreaterThan(0.6);
	});

	it('crosses a dense stand of them, on one rustle', () => {
		const steps = play(facing(street.x, street.z, Math.PI / 2, 3, dense), 7000, WALK, dense);
		expect(spotOf(last(steps)).x).toBeGreaterThan(street.x + 4.5 + PATCH.spread);
		expect(brushes(steps)).toBe(1);
	});

	it('says so as it is touched, not while one stands in it, and again on coming back', () => {
		const into = play(facing(street.x, street.z, 0, 3), 1200, WALK);
		expect(brushes(into)).toBe(1);
		const told = into.find((s) => s.brushed)!;
		expect(from(told.run, street)).toBeLessThan(PATCH.spread);
		expect(told.brushed).toEqual(told.run.foot!.position);
		const stood = play(last(into), 3000, STAND);
		expect(brushes(stood)).toBe(0);
		const out = play(last(stood), 3000, WALK);
		expect(from(last(out), street)).toBeGreaterThan(PATCH.spread + 1);
		expect(brushes(out)).toBe(0);
		expect(brushes(play(last(out), 3000, walk({ forward: -1 })))).toBe(1);
	});

	it('does not chatter at its edge', () => {
		// In and out by a hand's breadth, over and over.
		let run = facing(street.x, street.z, 0, PATCH.spread - 0.05);
		let told = 0;
		for (let k = 0; k < 40; k++) {
			const off = PATCH.spread + (k % 2 ? 0.05 : -0.05);
			run = { ...run, foot: { ...run.foot!, position: at(street.x, street.z - off) } };
			const step = stepRun(run, STAND, rules);
			if (step.brushed) told++;
			run = step.run;
		}
		expect(told).toBe(1);
	});

	it('takes the edge off a Cyclone, and wrecks nothing', () => {
		const parked = bikeBeside(facing(street.x, street.z, 0, 30));
		const riding = tapped(parked).run;
		expect(riding.drive).toBeTruthy();
		const drive = {
			...riding.drive!,
			x: street.x,
			z: street.z - 8,
			heading: 0,
			vx: 0,
			vz: 30
		};
		const steps = play({ ...riding, drive }, 1500, walk({ forward: 0 }));
		const v = (s: RunStep) => speedOf(s.run);
		const before = steps.filter((s) => s.run.drive!.z < street.z - PATCH.spread).at(-1)!;
		expect(last(steps).drive!.z, 'it gets through').toBeGreaterThan(street.z + PATCH.spread);
		const after = steps.find((s) => s.run.drive!.z > street.z + PATCH.spread)!;
		expect(v(after)).toBeLessThan(v(before) * 0.8);
		expect(v(after)).toBeGreaterThan(5);
		expect(Math.abs(after.run.drive!.x - street.x)).toBeLessThan(0.05);
		expect(steps.some((s) => s.drive && 'step' in s.drive && s.drive.step?.bump)).toBe(false);
		expect(brushes(steps)).toBe(1);
	});

	it('holds back the Cyclone’s armour on its legs as it does the pilot', () => {
		const riding = tapped(bikeBeside(facing(street.x, street.z, 0, 30))).run;
		const armour = { ...createArmour(), k: 1, up: true };
		const stood = (off: number, by: { x: number; z: number } = street): Run => {
			const [x, z] = [by.x, by.z - off];
			const drive = { ...riding.drive!, x, z, heading: 0, vx: 0, vz: 0, armour };
			return { ...riding, drive, foot: { ...riding.foot!, position: at(x, z), yaw: 0, facing: 0 } };
		};
		const free = speedOf(last(play(stood(20, patches.at(-1)!), 700, WALK)));
		const steps = play(stood(6), 3000, WALK);
		const among = inside(steps, street).map((s) => speedOf(s.run));
		expect(among.length).toBeGreaterThan(5);
		expect(among.at(-1)).toBeLessThan(free * 0.6);
		expect(spotOf(last(steps)).z).toBeGreaterThan(street.z + PATCH.spread);
		expect(brushes(steps)).toBe(1);
	});

	it('slows and tells each of two players alike, and only the one in it', () => {
		const ada = facing(street.x, street.z, 0, 3);
		const ben = facing(street.x, street.z, Math.PI, 40);
		const n = Math.round(4000 / STEP_MS);
		const { world, steps, events } = go(two(ada, ben), n, { ada: WALK, ben: WALK }, rules);
		const alone = play(ada, n * STEP_MS, WALK).slice(0, n);
		expect(world.players['ada']!.foot!.position).toEqual(last(alone).foot!.position);
		expect(kinds(events, 'brushed').map((e) => e.who)).toEqual([{ player: 'ada' }]);
		expect(steps.findIndex((s) => kinds(s.events, 'brushed').length)).toBe(
			alone.findIndex((s) => s.brushed)
		);
	});
});
