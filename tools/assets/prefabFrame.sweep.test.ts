import { describe, expect, it } from 'vitest';
import { ALL_KINDS, checkPrefabFrame, SIDES } from './prefabFrame.checks';

// Every pre-built building, sealed and walk-in, the landmark towers too, facing
// each of the four ways: its parts where its model is drawn (#1413). The sample
// is prefabFrame.test.ts.
describe('pre-built buildings: parts where the model is drawn, every kind every way (#1413)', () => {
	for (const [kind, open] of ALL_KINDS)
		it(`${open ? 'walk-in ' : ''}${kind}`, async () => {
			const bad: string[] = [];
			for (const side of SIDES) await checkPrefabFrame(kind, side, open, bad);
			expect(bad).toEqual([]);
		}, 60_000);
});
