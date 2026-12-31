// Every loading tip is true of the game as it ships (#4108): ./proofs.checks has the rule behind each.
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../../core/experiments';
import { PROOFS } from './proofs.checks';
import { TIPS } from './tips';

describe('every tip is true (#4108)', () => {
	it.each(TIPS)('$id: $words', ({ id }) => {
		expect(PROOFS[id], `${id} has no proof in proofs.checks.ts`).toBeDefined();
		PROOFS[id]!();
	});

	it('no proof outlives its tip', () => {
		const ids = TIPS.map((t) => t.id);
		expect(Object.keys(PROOFS).filter((id) => !ids.includes(id))).toEqual([]);
	});

	it('none is about something behind an Experimental switch', () => {
		const behind = new Set(EXPERIMENTS.map((e) => e.issue));
		expect(TIPS.filter((t) => behind.has(t.issue)).map((t) => t.id)).toEqual([]);
	});
});
