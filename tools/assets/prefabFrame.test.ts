import { describe, expect, it } from 'vitest';
import { PREFAB_IDS } from '../../src/core/city/kits';
import { checkPrefabFrame } from './prefabFrame.checks';

// The pre-built buildings' parts where their models are drawn (#1413): every
// Tactical City kind, sealed and walk-in, facing the street two ways. Every kind
// (the landmark towers too) every way round: prefabFrame.sweep.test.ts (#472).
describe('pre-built buildings: parts where the model is drawn (#1413)', () => {
	for (const kind of PREFAB_IDS)
		it(`${kind}: its footprint and every off-centre part bounded by its drawn model`, async () => {
			const bad: string[] = [];
			for (const side of ['z1', 'x0'] as const) await checkPrefabFrame(kind, side, false, bad);
			expect(bad).toEqual([]);
		});

	it('the walk-in bank and cafe: their footprint, parts and shut doors on the drawn model', async () => {
		const bad: string[] = [];
		for (const kind of ['bank', 'cafe_pavilion'] as const)
			await checkPrefabFrame(kind, 'x1', true, bad);
		expect(bad).toEqual([]);
	});
});
