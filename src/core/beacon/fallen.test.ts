// A planted beacon comes down with its building (#3078), in the real city.
import { describe, expect, it } from 'vitest';
import { heightOf, pileLieAt, RUIN, RUIN_STAGES, rubbleShape, toughness } from '../city/ruin';
import type { RuinSim } from '../city/ruinSim';
import { rulesOf, SCRIPTS } from '../golden.checks';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { startRun } from '../net/start';
import { stepRun, type Run, type RunInput, type RunStep } from '../run';
import { plant, type Beacon } from './beacon';
import { cutWatching, DESTROID_CUT, withCut } from './cutscene';

const script = SCRIPTS.find((s) => s.name === 'on foot')!;
const rules = rulesOf(script);
const { layout } = (rules.ruins as RuinSim).sim;
/** On foot in the street, nobody else about. */
const start: Run = { ...startRun(rules, script.start), lead: null };

/** Plain blocks out of the pilot's way: one box, level on top, 20 to 40 m tall. */
const blocks = layout.buildings.flatMap((b, id) => {
	const p = b.parts[0]!;
	const far = Math.hypot(p.x0 - start.foot!.position.x, p.z0 - start.foot!.position.z) > 150;
	const plain = b.parts.length === 1 && p.shape === 'box' && !p.slope && !b.depot && !b.prefab;
	return plain && far && heightOf(b) > 20 && heightOf(b) < 40 ? [id] : [];
});
const id = blocks[0]!;
const part = layout.buildings[id]!.parts[0]!;
/** Its roof, a few metres in from a corner: clear of the stair's headhouse. */
const spot: Vec3 = { x: part.x0 + 3, y: part.y1, z: part.z0 + 3 };
const post = { x: spot.x + 300, y: 0, z: spot.z };

const idle: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};
const input: RunInput = { ...idle, foot: () => rules.foot!.code.STAND_STILL };

/** The beacon planted on that roof as the run stands. */
function planted(run: Run): Beacon {
	const carried: Beacon = { phase: 'carried', planted: null, strike: null, marked: [] };
	const b = plant(carried, spot, rules.beacon!.roofs, run.clock, { from: post, post });
	expect(b.planted?.building).toBe(id);
	return b;
}

/** `run` with the building shot to nothing: the run's own ruin record, from the real ruins step. */
function doomed(run: Run): Run {
	const wall = { x: part.x0 + 0.5, y: part.y0 + 5, z: (part.z0 + part.z1) / 2 };
	const rounds = Math.ceil(toughness(layout.buildings[id]!, { mul: RUIN_STAGES.hpMul })) + 1;
	const shots = Array.from({ length: rounds }, () => ({ kind: 'pulse', to: wall, travelMs: 0 }));
	const hit = { intruderFire: { shots, blasts: [] } } as unknown as Partial<RunStep>;
	const said = { contact: null, hit: null, ...hit, run };
	return rules.ruins!.step(run, said, rules).run;
}

const at = (run: Run) => run.beacon!.planted!.at;
/** Stepped until the building starts down, or has settled. */
function until(run: Run, kind: 'fall' | 'settle', each: (run: Run) => void = () => {}): Run {
	const most = ((RUIN_STAGES.floorS + RUIN.rumbleS + RUIN.sinkS + 2) * 1000) / STEP_MS;
	for (let i = 0; i < most; i++) {
		const s = stepRun(run, input, rules);
		run = s.run;
		expect(run.death.mia).toBeNull();
		each(run);
		if (s.ruins?.events?.some((e) => e.kind === kind && e.building === id)) return run;
	}
	throw new Error(`no ${kind}`);
}
const pile = rubbleShape(layout, id);
const down = (run: Run) => {
	// On the rubble as it is drawn, not hovering over it.
	expect(at(run).y).toBeCloseTo(pileLieAt(pile, spot.x, spot.z)!, 6);
	expect(at(run).x).toBe(spot.x);
	expect(at(run).z).toBe(spot.z);
};

describe('a planted beacon comes down with its building (#3078)', () => {
	it('spent, it rides the roof down onto the rubble', () => {
		const spent: Beacon = { ...planted(start), phase: 'spent' };
		let run = until(doomed({ ...start, beacon: spent }), 'fall');
		// Still standing until then: not moved at all.
		expect(at(run).y).toBeGreaterThan(spot.y - 0.1);
		let last = at(run).y;
		run = until(run, 'settle', (r) => {
			expect(at(r).y).toBeLessThanOrEqual(last + 1e-9);
			last = at(r).y;
		});
		down(run);
		expect(run.beacon!.phase).toBe('spent');
	});

	it('with the strike still on, held in its cutscene too', () => {
		let run = until(doomed(start), 'fall');
		// Planted so the cut is on by the time the roof goes: the plant is what the clock says.
		const back = { ...run, clock: run.clock - DESTROID_CUT.leadMs };
		run = { ...run, beacon: withCut(planted(back), { at: post, yaw: 0 }) };
		expect(cutWatching(run.beacon, run.clock)).toBe(true);
		run = until(run, 'settle', (r) => expect(cutWatching(r.beacon, r.clock)).toBe(true));
		down(run);
		expect(run.beacon!.phase).toBe('planted');
	});

	it('stays exactly where it was set down while its building stands', () => {
		const beacon = planted(start);
		let run: Run = { ...start, beacon };
		for (let i = 0; i < 60; i++) run = stepRun(run, input, rules).run;
		expect(at(run)).toBe(beacon.planted!.at);
	});
});
