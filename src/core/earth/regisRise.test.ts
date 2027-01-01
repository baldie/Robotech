// "Rise from below!" (#4338): as the Regis says it, every Shock Trooper under the ground comes up.
import { describe, expect, it } from 'vitest';
import type { Run } from '../run';
import { RINGS } from './land';
import { REGIS_CODE, type RegisSaid } from './regis';
import { handRules, play, regisRules, start, talks, world } from './regis.checks';
import { scoutAt, type Scout } from './scout';
import { soldierAt } from './soldier';
import { trooperAt, TROOPER, type TrooperPhase } from './trooper';

const rules = handRules();
/** Out on the open sand, the pilot in the middle of it. */
const SAND = { x: 0, z: RINGS.sand[1] + 50 };
const pilot = { kind: 'pilot', at: { x: SAND.x, y: 0, z: SAND.z }, yaw: 0 };
const trooper = (id: number, x: number, z: number, phase: TrooperPhase = 'under'): Scout => {
	const s = trooperAt(world, { x: SAND.x + x, z: SAND.z + z }, 0, id, phase !== 'under');
	return { ...s, trooper: { ...s.trooper!, phase, restMs: phase === 'up' ? 30_000 : 0 } };
};
/** One whose own time under the ground is over, its ridge run: it swells next step. */
const due = (id: number, x: number, z: number): Scout => {
	const s = trooper(id, x, z);
	const over = { ms: TROOPER.burrow.underRoamMs, run: TROOPER.ridge + 1 };
	return { ...s, trooper: { ...s.trooper!, ...over } };
};
const scout = scoutAt(world, { x: SAND.x + 20, z: SAND.z - 20 }, 0, 9);
const chief = soldierAt(world, { x: SAND.x + 20, z: SAND.z + 20 }, 0, 10);
const field = (scouts: readonly Scout[], r = rules): Run => ({
	...talks(start(r, [pilot])),
	scouts: [...scouts]
});
const FOUR = [due(1, -30, 0), trooper(2, 30, 10), trooper(3, 0, 40), trooper(4, -25, -40)];
const isRise = (s: RegisSaid) => s.kind === 'starts' && s.moment === 'trooper';
const phases = (run: Run) => run.scouts!.flatMap((s) => s.trooper?.phase ?? []);

describe('“Rise from below!” (#4338)', () => {
	it('brings up every one under the ground on cue, through a Scout with only Scouts and Troopers there', () => {
		const swelled = new Map<number, number>();
		const { run, said } = play(rules, field([...FOUR, scout]), 260, (step, tick) => {
			for (const s of step.run.scouts!)
				if (s.trooper?.phase === 'swell' && !swelled.has(s.id)) swelled.set(s.id, tick);
		});
		const cue = said.find(isRise)!;
		expect(cue).toMatchObject({ who: 9, what: 'scout' });
		for (const id of [1, 2, 3, 4]) {
			expect(swelled.get(id), `${id} swells`).toBeDefined();
			// Within a tenth of a second of her first word.
			expect(Math.abs(swelled.get(id)! - cue.tick), `${id} on cue`).toBeLessThanOrEqual(6);
		}
		expect(phases(run)).toEqual(['up', 'up', 'up', 'up']);
		// Once: those she brought up do not set her off again.
		expect(said.filter(isRise)).toHaveLength(1);
	});

	it('leaves them under the ground while she says nothing', () => {
		const off = regisRules('');
		const { run } = play(off, field([...FOUR, scout], off), 200);
		expect(phases(run)).toEqual(['up', 'under', 'under', 'under']);
	});

	it('changes nothing for one already above the ground', () => {
		// The same run, but that nobody does as she says.
		const unheard = { ...REGIS_CODE, obeyed: (all: readonly Scout[]) => all };
		const deaf = { ...rules, scouts: { ...rules.scouts!, regis: unheard as typeof REGIS_CODE } };
		const ups = (r: typeof rules) => {
			const seen: (Scout | undefined)[] = [];
			const all = [...FOUR, trooper(5, 40, -30, 'up'), chief];
			const { run, said } = play(r, field(all), 90, (step) => {
				seen.push(step.run.scouts!.find((s) => s.id === 5));
			});
			expect(said.some(isRise)).toBe(true);
			return { seen, phases: phases(run) };
		};
		const [told, not] = [ups(rules), ups(deaf)];
		expect(told.seen).toEqual(not.seen);
		expect(told.phases.slice(0, 4)).toEqual(['climb', 'climb', 'climb', 'climb']);
		expect(not.phases.slice(0, 4)).toEqual(['climb', 'under', 'under', 'under']);
	});

	it('is the only line that does it', () => {
		const waits = [{ moment: 'attack', at: null, ms: 0, sort: 0.9, which: 0 }] as const;
		const begun = field([trooper(2, 30, 10), trooper(3, 0, 40), chief]);
		const { run, said } = play(rules, { ...begun, regis: { ...begun.regis!, waits } }, 120);
		expect(said.some((s) => s.kind === 'starts' && s.moment === 'attack')).toBe(true);
		expect(phases(run)).toEqual(['under', 'under']);
	});
});
