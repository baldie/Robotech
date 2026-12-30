// Everything in flight holds still with the run (#3943). What flies is drawn between
// its last two steps, so a held run whose two still differ slides back and forth.
import { describe, expect, it } from 'vitest';
import { armoured as inArmour } from './earth/armourJump.checks';
import { beads, canister, rules as earth, standing, STREET } from './earth/pickups.checks';
import { HOLDS } from './hold/hold';
import { STEP_MS } from './loop';
import type { Vec3 } from './math';
import { hands, rules as city, start, use } from './players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules } from './run';
import { WAVES } from './waves/waves';

const STILL = hands();
const FIRE = hands({ missile: () => true });
const THROW = hands({ exitHeld: () => true });
const after = (run: Run, ticks: number, input: RunInput, rules: RunRules): Run => {
	for (let t = 0; t < ticks; t++) run = stepRun(run, input, rules).run;
	return run;
};

/** One thing in flight: where it was a step back, and where it is. */
interface Flight {
	readonly before: Vec3;
	readonly at: Vec3;
}
const slotsOf = (pool: Run['missiles'] | undefined): Flight[] =>
	(pool?.slots ?? []).flatMap((m) => (m.live ? [{ before: m.before, at: m.position }] : []));
const gap = ({ before, at }: Flight) =>
	Math.hypot(at.x - before.x, at.y - before.y, at.z - before.z);

/** Each kind that flies: a run that has some in the air, got there by playing it, and how to find them. */
const KINDS: Record<string, { rules: RunRules; fly: () => Run; of: (run: Run) => Flight[] }> = {
	"the Veritech's missiles": {
		rules: city,
		fly: () => after(after(start(city), 1, FIRE, city), 30, STILL, city),
		of: (run) => slotsOf(run.missiles)
	},
	"the armour's missiles": {
		rules: earth,
		fly: () => after(inArmour(earth, STREET.x, STREET.z, Math.PI / 2), 14, FIRE, earth),
		of: (run) => slotsOf(run.drive?.armour?.missiles)
	},
	'those its rider left in the air': {
		rules: earth,
		fly: () => {
			const sent = after(inArmour(earth, STREET.x, STREET.z, Math.PI / 2), 14, FIRE, earth);
			// Run dry, it folds and its rider is off it.
			let run: Run = { ...sent, tank: { level: 1e-6, max: 10 } };
			for (let t = 0; t < 60 && !run.aloft; t++) run = stepRun(run, STILL, earth).run;
			return after(run, 1, STILL, earth);
		},
		of: (run) => slotsOf(run.aloft?.missiles)
	},
	'a canister thrown': {
		rules: earth,
		fly: () => {
			const pressed = after(standing(STREET.x, STREET.z, 9), 1, use, earth);
			return after(pressed, Math.ceil(HOLDS.press / STEP_MS) + 6, THROW, earth);
		},
		of: (run) => [...(run.cells!.thrown ?? [])]
	},
	'a canister on its way to the pilot': {
		rules: earth,
		fly: () =>
			after(canister(standing(STREET.x, STREET.z), STREET.x + 1.8, STREET.z), 6, STILL, earth),
		of: (run) => (run.cells!.flying ?? []).filter((f) => f.downAt === undefined)
	},
	'beads on their way to the pilot': {
		rules: earth,
		fly: () =>
			after(beads(standing(STREET.x, STREET.z), STREET.x + 1.5, STREET.z, 2, 0.1), 6, STILL, earth),
		of: (run) => (run.cells!.flying ?? []).filter((f) => f.downAt !== undefined)
	}
};

const lost = (run: Run): Run => ({
	...run,
	death: {
		...run.death,
		mia: { atMs: run.clock, afoot: !!run.foot, at: run.craft.position, from: null }
	}
});
/** Each way the player is held: MIA, MIA while a teammate plays on (#2429), and End run. */
const HOLDS_OF: Record<string, (run: Run) => Run> = {
	'shot down': lost,
	'shot down in a world that goes on': (run) => ({
		...lost(run),
		// Its foes are the world's, and move on: only what the player has in the air holds.
		lead: null,
		others: { onFoot: [], racks: [], worldMoved: { holds: run.tramHolds } }
	}),
	'at End run': (run) => ({
		...run,
		waves: { index: 0, phase: 'quiet', phaseMs: 0, escorts: [], ...run.waves, quit: true }
	})
};

/** Every place in `run` a thing was a step back and is not now, whatever it is. */
function sliding(value: unknown, path = 'run'): string[] {
	if (typeof value !== 'object' || value === null) return [];
	const v = value as Record<string, unknown>;
	const out = Object.entries(v).flatMap(([key, child]) => sliding(child, `${path}.${key}`));
	const now = (v['position'] ?? v['at']) as Vec3 | undefined;
	const was = v['before'] as Vec3 | { position: Vec3 } | undefined;
	if (now && was && v['live'] !== false) {
		const before = 'position' in was ? was.position : was;
		if (gap({ before, at: now }) > 0) out.push(path);
	}
	return out;
}

describe('what flies holds still with the run (#3943)', () => {
	describe.each(Object.entries(KINDS))('%s', (_, { rules, fly, of }) => {
		it.each(Object.entries(HOLDS_OF))('%s', (_, hold) => {
			const flying = hold(fly());
			const moving = of(flying);
			expect(moving.length).toBeGreaterThan(0);
			expect(Math.max(...moving.map(gap))).toBeGreaterThan(0.01);
			const was = JSON.stringify(flying);
			const held = stepRun(flying, STILL, rules).run;
			// Where it was as the hold began, and drawn there all the way through the step.
			expect(of(held).map((f) => f.at)).toEqual(moving.map((f) => f.at));
			expect(of(held).map(gap)).toEqual(moving.map(() => 0));
			expect(sliding(held)).toEqual([]);
			// The run stepped from keeps its own (#1980).
			expect(JSON.stringify(flying)).toBe(was);
		});
	});

	it("the Veritech's missiles, under a wave's cutscene, and fly on after it", () => {
		const { fly, of } = KINDS["the Veritech's missiles"]!;
		const waves = { index: 0, phase: 'rumble', phaseMs: WAVES.rumbleMs, escorts: [] } as const;
		let run: Run = { ...start(city), missiles: fly().missiles, lead: null, waves };
		for (let t = 0; t < 5 && !run.raid?.scene; t++) run = stepRun(run, STILL, city).run;
		expect(run.raid?.scene).toBeTruthy();
		const moving = of(run);
		expect(Math.max(...moving.map(gap))).toBeGreaterThan(0.01);
		const held = stepRun(run, STILL, city).run;
		expect(of(held).map((f) => f.at)).toEqual(moving.map((f) => f.at));
		expect(of(held).map(gap)).toEqual(moving.map(() => 0));
		const skipped = stepRun(held, hands({ skip: () => true }), city).run;
		expect(skipped.raid?.scene ?? null).toBeNull();
		expect(Math.max(...of(stepRun(skipped, STILL, city).run).map(gap))).toBeGreaterThan(0.01);
	});
});
