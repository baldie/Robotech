// What the quick test and the sweep of ./colony.trace.cases both ask.
import { expect } from 'vitest';
import type { RunStep } from '../../../src/core/run';
import { CASES, judge, playLaid, seedOf, type CaseName } from './colony.trace.cases';

/** One step's run, as a digest of it would have it: to the last field, in order. */
const plain = ({ run }: RunStep) => JSON.stringify(run);

/** `name` goes as it has to in `town`; a failure says which one, why, and how to see it again. */
export function holds(name: CaseName, town: string) {
	const verdict = judge(name, town);
	expect(verdict.failures).toEqual([]);
	return verdict;
}

/** With nobody recording or asking anything, `name` is the same run on every tick. */
export function sameUnrecorded(name: CaseName, town: string, recorded: readonly RunStep[]) {
	const c = CASES[name];
	const bare = playLaid(c.lay(seedOf(town), false));
	expect(bare).toHaveLength(recorded.length);
	expect(bare.every((s) => !s.curious && !s.minds)).toBe(true);
	const parts = recorded.findIndex((s, t) => plain(s) !== plain(bare[t]!));
	expect(parts, `${name}@${town}: the tick recording first changed something`).toBe(-1);
}
