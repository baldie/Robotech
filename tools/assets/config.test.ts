import { describe, expect, it } from 'vitest';
import { GEAR_PARTS } from '../../src/core/gear/gear';
import { MODELS } from './config';

describe('config', () => {
	// The rig variant keeps its skeleton. Baking or joining it would discard the
	// rig, and the hand-composed rig test in stages.variants.bake.test.ts would never
	// notice, because it hardcodes its own settings.
	it('keeps the vermillion rig variant unbaked and unjoined', () => {
		const rig = MODELS.find((m) => m.id === 'vermillion')!.variants.rig!;
		expect(rig.bakePose).toBe(false);
		expect(rig.join).toBe(false);
	});

	// Free-flying craft rotate about their middle; a base pivot would swing them
	// about their feet. The pilot (#421, #649) is the one who stands: on its soles.
	// The Cyclone and its rider share the bike's own frame (#3068): moving either
	// pivot would take the rider out of the saddle.
	it('pivots every variant about its centre, but the pilots on their feet, the Cyclone, the Invid Scout, Lunk’s truck, the armoured riders, the Gallant, the canister and the Royal Command Battloid as made', () => {
		for (const m of MODELS) {
			for (const v of Object.values(m.variants))
				expect(v.pivot, m.id).toBe(
					m.id.startsWith('pilot') || m.id === 'earth-pilot'
						? 'base'
						: /^cyclone|^earth-rider|^invid-|^lunk-truck|^armoured-rider|^rook-cyclone|^rand-cyclone|^alpha-fighter|^beta-fighter|^gallant|^canister|^royal-/.test(
									m.id
							  )
							? 'source'
							: 'centre'
				);
		}
	});

	// The game finds the gear's pivots by name (src/render/gear.ts, #229).
	it('keeps the parts the game turns as the hero slice gear', () => {
		const slice = MODELS.find((m) => m.id === 'vermillion')!.variants.slice!;
		expect(Object.keys(slice.articulate ?? {}).sort()).toEqual([...GEAR_PARTS].sort());
	});
});
