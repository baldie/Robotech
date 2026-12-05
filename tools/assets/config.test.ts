import { describe, expect, it } from 'vitest';
import { MODELS } from './config';

describe('config', () => {
	// The rig variant keeps its skeleton. Baking or joining it would discard the
	// rig, and the hand-composed rig test in stages.variants.test.ts would never
	// notice, because it hardcodes its own settings.
	it('keeps the vermillion rig variant unbaked and unjoined', () => {
		const rig = MODELS.find((m) => m.id === 'vermillion')!.variants.rig!;
		expect(rig.bakePose).toBe(false);
		expect(rig.join).toBe(false);
	});

	// Free-flying craft rotate about their middle; a base pivot would swing them
	// about their feet.
	it('pivots every variant about its centre', () => {
		for (const m of MODELS) {
			for (const v of Object.values(m.variants)) expect(v.pivot, m.id).toBe('centre');
		}
	});
});
