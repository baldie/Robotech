import { describe, expect, it } from 'vitest';
import { SCRIPTS, rulesOf } from '../golden.checks';
import { ACTS, isRunAct } from '../net/acts';
import { startRun } from '../net/start';
import { dollShown, pickedUp, stepRun, type Run, type RunInput, type RunRules } from '../run';
import type { ReachTarget } from '../guardian/reach';
import { STAND_STILL } from './pilot';
import { REACH } from './protoculture';

/**
 * Protoculture picked up on the tick (#2425, multiplayer phase 4a item 3):
 * the step finds what the pilot walks into, what a Battloid's hand closes
 * on and the rooftop doll a machine sets down beside, and keeps it in the
 * run. Before this the page's pickup kit found it on frame time and sent
 * a `collect` act.
 */

const script = SCRIPTS.find((s) => s.name === 'on foot')!;
// Without the economy every doll is out, and each one is a tick on every bar (#444).
const rules: RunRules = { ...rulesOf(script), economy: null, dolls: null };
const start = startRun(rules, script.start);
const source = rules.pickups?.source;
const building =
	Array.from({ length: 400 }, (_, i) => i).find((i) => (source?.in(i).length ?? 0) > 0) ?? -1;
const doll = building >= 0 ? source!.in(building)[0]! : null;

const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => STAND_STILL
};

/** The run with the pilot's soles at `at`, standing still. */
function standingAt(at: { x: number; y: number; z: number }): Run {
	const pilot = { ...start.foot!, position: { x: at.x, y: at.y, z: at.z }, vx: 0, vy: 0, vz: 0 };
	return { ...start, foot: pilot, footBefore: pilot };
}

/** The gun bar's most (#444): a doll picked up adds a tick to it. */
const ticks = (run: Run) => run.meters?.gun.max ?? 0;

describe('protoculture is picked up on the step (#2425)', () => {
	it('a pilot walking onto a doll picks it up in the step: its id in the run, said once', () => {
		expect(doll, 'the city rules say where a doll lies').not.toBeNull();
		// Out of reach, or a floor off, it is left.
		for (const off of [
			{ ...doll!, x: doll!.x + REACH + 1.5 },
			{ ...doll!, y: doll!.y + 3.2 }
		]) {
			const left = stepRun(standingAt(off), still, rules);
			expect(left.run.collected ?? []).toEqual([]);
			expect(left.collected ?? []).toEqual([]);
		}
		const s = stepRun(standingAt(doll!), still, rules);
		expect(s.run.collected).toEqual([doll!.id]);
		expect(s.collected?.map((c) => c.id)).toEqual([doll!.id]);
		expect(s.collected?.[0]?.kind).toBe(doll!.kind);
		expect(ticks(s.run)).toBe(ticks(start) + 1);
		// Standing on, the next step takes nothing more.
		const again = stepRun(s.run, still, rules);
		expect(again.collected ?? []).toEqual([]);
		expect(again.run.collected).toEqual([doll!.id]);
		expect(ticks(again.run)).toBe(ticks(s.run));
	});

	it("a Battloid's hand closing on a doll picks it up in the step", () => {
		const target: ReachTarget = {
			id: doll!.id,
			kind: 'protoculture',
			through: 'window',
			hand: { x: doll!.x, y: doll!.y, z: doll!.z },
			building
		};
		const run = { ...start, foot: null, footBefore: null };
		const s = pickedUp({ run, contact: null, hit: null, reached: target }, rules);
		expect(s.run.collected).toEqual([doll!.id]);
		expect(s.collected?.map((c) => c.id)).toEqual([doll!.id]);
		// Closing on it again pays nothing: it is gone.
		const twice = pickedUp({ run: s.run, contact: null, hit: null, reached: target }, rules);
		expect(twice.collected ?? []).toEqual([]);
		expect(ticks(twice.run)).toBe(ticks(s.run));
	});

	it('a doll the run has picked up is no longer shown (dollShown filters what is taken)', () => {
		const p = { id: doll!.id, building };
		expect(dollShown(start, p)).toBe(true);
		expect(dollShown({ ...start, collected: [doll!.id] }, p)).toBe(false);
	});

	it('reach does not offer a doll the run has picked up', () => {
		const reach = rules.reach!;
		const at = { x: doll!.x, y: doll!.y + 8, z: doll!.z };
		const open = (r: Run) => (p: { id: string; building: number }) => dollShown(r, p);
		const offered = reach.targets(at, 60, open(start)).map((t) => t.id);
		expect(offered).toContain(doll!.id);
		const taken = { ...start, collected: [doll!.id] };
		expect(reach.targets(at, 60, open(taken)).map((t) => t.id)).not.toContain(doll!.id);
		const window = reach.windows?.(open(start))[0];
		if (window) {
			const gone = { ...start, collected: [window.id] };
			expect(reach.windows!(open(gone)).map((d) => d.id)).not.toContain(window.id);
		}
	});
});

describe('the `collect` act is gone (#2425): pickups are the step’s', () => {
	it('is no act any more, and off the wire it is refused', () => {
		expect(ACTS as readonly string[]).not.toContain('collect');
		expect(isRunAct({ kind: 'collect', id: 'p1' })).toBe(false);
	});
});
