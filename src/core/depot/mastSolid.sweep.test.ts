// The slower cases of mastSolid.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { citySim } from '../city/simCity';
import { fittingBoxes } from '../city/fittings';
import { LAYER } from '../world/layers';
import { depotsOf } from './depots';
import { MAST_TIERS } from './mast';
import { SEED, sim } from './mastSolid.checks';

describe('the depot comms mast stands solid (#1699)', () => {
	it('is in the world as structure, one per depot, its depot’s fitting', () => {
		const depots = depotsOf(sim.layout);
		expect(depots.length).toBeGreaterThan(0);
		for (const d of depots) {
			const mine = fittingBoxes(sim.proxies, d.building);
			expect(mine.length).toBe(MAST_TIERS + 1);
			const entries = sim.world.boxes.filter((e) => mine.includes(e.box));
			for (const e of entries) expect(e.layers).toBe(LAYER.STRUCTURE);
		}
		// `?depotmast=off` takes the solids away with the drawn masts.
		const off = citySim('?depotmast=off', SEED, { lowPower: false, graze: defaultGrazeTuning });
		expect(off.world.boxes.length).toBe(sim.world.boxes.length - depots.length * (MAST_TIERS + 1));
	});
});
