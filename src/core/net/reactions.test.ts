/**
 * What the body does for what happens on foot (#4082), through the run: a
 * window gone through, a blast close by, a claw. On the rules both a page and a
 * server build (core/net/cityRules).
 */
import { describe, expect, it } from 'vitest';
import type { Pane } from '../city/glass';
import { citySim } from '../city/simCity';
import { SCOUT, scoutAt } from '../earth/scout';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { FLINCH, STAGGER, type Reacts } from '../onfoot/reactions';
import { createWorld, joinWorld, stepWorld } from '../players/world';
import { afoot, calm, code, hands, sim as macross } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { buildCityRules } from './cityRules';
import { cityRulesData } from './rules';
import { startRun } from './start';

const SEARCH = '?biome=earth&cityseed=5&saddlegun=off';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const town = buildCityRules(data, code, {
	sim: citySim(SEARCH, 5, { lowPower: false, graze: data.graze })
});
const inTown = (): Run => ({
	...startRun(town, { from: 'deck', speed: 0, stages: [] }),
	scouts: []
});

const STILL = hands();
const go = (more: Partial<onFoot.FootIntent>) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, ...more }) });
const RUN = go({ forward: 1, sprint: true });

function play(run: Run, ticks: number, at: (t: number) => RunInput, rules: RunRules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		steps.push(stepRun(run, at(t), rules));
		run = steps.at(-1)!.run;
	}
	return steps;
}
const how = (s: RunStep): Reacts | undefined => s.run.foot?.reaction?.how;
const times = (steps: readonly RunStep[], what: Reacts) => steps.filter((s) => how(s) === what);

describe('the guard through broken glass (#4082)', () => {
	/** In at `pane`'s middle, or out of it, from `off` m away: the glass-side distance at each step too. */
	const cross = (
		rules: RunRules,
		run: Run,
		pane: Pane,
		side: 1 | -1,
		off: number,
		at: (t: number) => RunInput,
		ticks = 70
	) => {
		const [ox, oz] = [pane.out[0] * side, pane.out[1] * side];
		const spot = { x: pane.x + ox * off, y: pane.ground + 0.05, z: pane.z + oz * off };
		const placed = placePilot(run, rules, spot, Math.atan2(-ox, -oz));
		const steps = play(placed, ticks, at, rules);
		const gap = (s: RunStep) => {
			const p = s.run.foot!.position;
			return (p.x - pane.x) * ox + (p.z - pane.z) * oz;
		};
		return { steps, gaps: steps.map(gap) };
	};
	const low = (panes: readonly Pane[], sill: (h: number) => boolean) =>
		panes.filter(
			(p) =>
				sill(p.y - p.height / 2 - p.ground) && p.width > 1 && p.y + p.height / 2 - p.ground > 1.8
		);
	/** Up before the glass, still up at it, and down again soon after. */
	const guarded = ({ steps, gaps }: ReturnType<typeof cross>) => {
		const at = gaps.findIndex((g) => g < 0);
		if (at < 0) return null;
		const first = steps.findIndex((s) => how(s) === 'glass');
		return {
			before: first >= 0 && first < at && gaps[first]! < 2.6,
			there: how(steps[at]!) === 'glass',
			after: how(steps.at(-1)!) === undefined
		};
	};
	const YES = { before: true, there: true, after: true };

	it('jumping through one, glass in the frame or none left, from either side', () => {
		const windows = low(macross.roam.panes!.ofBuilding(3), (s) => s < 1.2).slice(0, 4);
		const jump = (t: number) => go({ forward: 1, sprint: true, jump: t === 10 });
		let went = 0;
		for (const pane of windows)
			for (const side of [1, -1] as const)
				for (const cleared of [false, true]) {
					const run: Run = {
						...afoot(calm),
						broken: [pane.id],
						...(cleared ? { clearedPanes: [pane.id] } : {})
					};
					const seen = guarded(cross(calm, run, pane, side, 2.5, jump));
					if (!seen) continue;
					went++;
					expect(seen, `${pane.id} ${side} ${cleared}`).toEqual(YES);
				}
		expect(went).toBeGreaterThan(3);
	});

	it("through an Earth home's window, broken before the run began", () => {
		const jump = (t: number) => go({ forward: 1, sprint: true, jump: t === 10 });
		const broken = new Set(inTown().broken);
		const all = town.windows!.all.filter((p) => p.width > 0.7 && p.y - p.ground < 2.4);
		// A home's, open from the start, and any other building's with its glass gone.
		const homes = all.filter((p) => p.open);
		const others = all.filter((p) => !p.open && broken.has(p.id));
		const went = (open: readonly Pane[]) =>
			open
				.flatMap((p) =>
					([1, -1] as const).map((side) => guarded(cross(town, inTown(), p, side, 2.5, jump)))
				)
				.filter((s) => s);
		for (const some of [went(homes.slice(0, 12)), went(others.slice(0, 6))]) {
			expect(some.length).toBeGreaterThan(2);
			expect(some).toEqual(some.map(() => YES));
		}
	});

	it('goes down again for one come up to and not gone through, and never comes up for whole glass', () => {
		const pane = low(macross.roam.panes!.ofBuilding(3), (s) => s < 1.2)[0]!;
		const run: Run = { ...afoot(calm), broken: [pane.id] };
		// A run at it, let go of a metre and a half short; then a jog off along the wall.
		const short = cross(calm, run, pane, 1, 4, (t) => (t < 18 ? RUN : STILL), 90);
		expect(Math.min(...short.gaps)).toBeGreaterThan(0);
		expect(how(short.steps.at(-1)!)).toBeUndefined();
		const jump = (t: number) => go({ forward: 1, sprint: true, jump: t === 10 });
		const whole = cross(calm, afoot(calm), pane, 1, 2.5, jump);
		expect(times(whole.steps, 'glass')).toEqual([]);
		// ...where it does for that same window, broken.
		expect(times(cross(calm, run, pane, 1, 2.5, jump).steps, 'glass').length).toBeGreaterThan(5);
	});
});

describe('the flinch at a close blast (#4082)', () => {
	const SPOT = { x: -719.4, y: 0, z: 57 };
	/** A car on fire `off` m from them whose fuse has `inMs` left. */
	const beside = (run: Run, off: number, inMs: number): Run => {
		const { id } = calm.drive!.cars[0]!;
		const { x, z } = run.foot!.position;
		const burning = { until: run.clock + inMs };
		const car = { id, x: x + off, y: 0, z, heading: 0, health: 0, dead: true, burning };
		return { ...run, cars: [car] };
	};
	const stood = () => placePilot(afoot(calm), calm, SPOT, 0);

	it('stood or crouched, close by; never running, nor far off', () => {
		const flinches = (off: number, input: RunInput) =>
			times(
				play(beside(stood(), off, 400), 90, () => input, calm),
				'flinch'
			).length * STEP_MS;
		const crouched = go({ crouch: true });
		for (const input of [STILL, crouched]) {
			expect(flinches(9, input)).toBeGreaterThan(FLINCH.ms - 40);
			expect(flinches(9, input)).toBeLessThan(FLINCH.ms + 40);
			expect(flinches(60, input)).toBe(0);
		}
		expect(flinches(9, RUN)).toBe(0);
	});

	it('is over the step they set off', () => {
		const steps = play(beside(stood(), 9, 100), 40, (t) => (t < 14 ? STILL : RUN), calm);
		expect(how(steps[13]!)).toBe('flinch');
		expect(how(steps[14]!)).toBeUndefined();
	});

	it("everybody by it flinches, whosever step it went off in, and none on another's behalf", () => {
		const ada = beside(stood(), 9, 100);
		const far = { ...SPOT, x: SPOT.x + 120 };
		let world = joinWorld(createWorld(ada, 'ada'), 'ben', placePilot(afoot(calm), calm, SPOT, 0));
		world = joinWorld(world, 'cal', placePilot(afoot(calm), calm, far, 0));
		const seen = { ada: 0, ben: 0, cal: 0 };
		for (let t = 0; t < 20; t++) {
			({ world } = stepWorld(world, { ada: STILL, ben: STILL, cal: STILL }, calm));
			for (const id of ['ada', 'ben', 'cal'] as const)
				if (world.players[id]!.foot?.reaction?.how === 'flinch') seen[id]++;
		}
		expect(seen.ada).toBeGreaterThan(5);
		expect(seen.ben).toBeGreaterThan(5);
		expect(seen.cal).toBe(0);
	});
});

describe('the stagger from a claw (#4082)', () => {
	const AT = { x: -20, y: 0, z: 0 };
	/** Stood in the street, a Scout `way` round from +z with its claw about to land. */
	const clawed = (way: number): Run => {
		const run = placePilot(inTown(), town, AT, Math.PI / 2);
		const spot = { x: AT.x + Math.sin(way) * 2.4, z: AT.z + Math.cos(way) * 2.4 };
		const s = scoutAt(town.scouts!.world, spot, way + Math.PI, 1);
		const scout = {
			...s,
			alert: { ...s.alert, state: 'spotted' as const, sees: true, at: AT, unseenMs: 0 },
			claw: { phase: 'swipe' as const, ms: SCOUT.claw.swipeMs - 50 }
		};
		return { ...run, scouts: [scout] };
	};
	const WAYS = [0, 1, 2, 3].map((k) => (k * Math.PI) / 2);

	it.each(WAYS)('from %f round: away from it, and over in its time', (way) => {
		const steps = play(clawed(way), 60, () => STILL, town);
		const hit = steps.findIndex((s) => s.death?.pilot);
		expect(hit).toBeGreaterThanOrEqual(0);
		const { reaction, vx, vz } = steps[hit]!.run.foot!;
		expect(reaction?.how).toBe('claw');
		// The way it shoves them is away from where it stands.
		expect(Math.cos(reaction!.shove! - (way + Math.PI))).toBeGreaterThan(0.95);
		expect(Math.cos(Math.atan2(vx, vz) - reaction!.shove!)).toBeGreaterThan(0.99);
		const ms = times(steps, 'claw').length * STEP_MS;
		expect(ms).toBeGreaterThan(STAGGER.ms - 40);
		expect(ms).toBeLessThan(STAGGER.ms + 40);
	});

	it('takes neither a step nor a shot from them', () => {
		const at = (t: number) =>
			hands({
				foot: () => ({ ...onFoot.STAND_STILL, forward: t > 8 ? 1 : 0 }),
				shoot: () => t === 12
			});
		const steps = play(clawed(0), 40, at, town);
		const shot = steps.findIndex((s) => s.blaster?.shot);
		expect(shot).toBe(12);
		expect(how(steps[shot]!)).toBe('claw');
		// As fast along the look by then as with no reaction on their record at all.
		let run = clawed(0);
		for (let t = 0; t < 40; t++) {
			const next = stepRun(run, at(t), town).run;
			const { reaction, ...foot } = next.foot!;
			void reaction;
			run = { ...next, foot };
		}
		expect(steps.at(-1)!.run.foot!.position).toEqual(run.foot!.position);
	});
});
