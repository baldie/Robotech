import { describe, expect, it } from 'vitest';
import { GEAR_PARTS } from '../../src/core/gear/gear';
import { MODELS } from './config';

/**
 * The models that do not pivot about their centre, each with the pivot it must
 * have. One model per line, in alphabetical order, so two PRs that each add a
 * model rarely touch the same line. A model not listed pivots about its centre.
 */
const NOT_CENTRED: Record<string, 'base' | 'source'> = {
	'alpha-fighter': 'source',
	'alpha-veritech': 'source',
	'armoured-rider': 'source',
	'beta-fighter': 'source',
	canister: 'source',
	cyclone: 'source',
	'earth-pilot': 'base',
	'earth-rider': 'source',
	gallant: 'source',
	'invid-enforcer': 'source',
	'invid-scout': 'source',
	'invid-shock-trooper': 'source',
	'invid-soldier': 'source',
	'lunk-truck': 'source',
	mine: 'source',
	pilot: 'base',
	'pilot-trellis': 'base',
	'rand-cyclone': 'source',
	'rook-cyclone': 'source',
	'royal-command-battloid': 'source',
	'vf1j-battloid': 'source',
	'vf1j-fighter': 'source'
};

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
	// about their feet. The pilots (#421, #649) stand: on their soles. The Cyclone
	// and its rider share the bike's own frame (#3068): moving either pivot would
	// take the rider out of the saddle. Other `source` models keep their made frame.
	it('pivots every variant about its centre, but the models listed in NOT_CENTRED, on the pivot beside each', () => {
		for (const m of MODELS) {
			for (const v of Object.values(m.variants))
				expect(v.pivot, m.id).toBe(NOT_CENTRED[m.id] ?? 'centre');
		}
	});

	it('lists in NOT_CENTRED only models that exist', () => {
		const ids = MODELS.map((m) => m.id);
		for (const id of Object.keys(NOT_CENTRED)) expect(ids, id).toContain(id);
	});

	// The game finds the gear's pivots by name (src/render/gear.ts, #229).
	it('keeps the parts the game turns as the hero slice gear', () => {
		const slice = MODELS.find((m) => m.id === 'vermillion')!.variants.slice!;
		expect(Object.keys(slice.articulate ?? {}).sort()).toEqual([...GEAR_PARTS].sort());
	});
});
