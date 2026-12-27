// The birds in a run's rules and its start (#3239): what core/net wires up.
// What they do is core/earth's birds.test.ts.
import { describe, expect, it } from 'vitest';
import toggleEntry from '../earth/birds.experiment';
import { birdPerches, BIRDS, pickBirds } from '../earth/birds';
import { rulesFor, sim } from '../earth/flowers.checks';
import { city } from '../players/stepWorld.checks';
import { experimentSearch } from '../experiments';
import { startRun } from './start';

const start = { from: 'deck', speed: 0, stages: [] } as const;

describe('the birds in a run’s rules (#3239)', () => {
	it('are there with their Experimental switch on, on Earth alone, and off by default', () => {
		const search = experimentSearch('?biome=earth', { birds: toggleEntry.options[1]!.value! });
		expect(pickBirds(search)).toBe(true);
		expect([pickBirds(''), pickBirds('?birds=off')]).toEqual([false, false]);
		const on = rulesFor('&birds=on');
		expect([on, rulesFor(), city(false)].map((r) => !!r.birds)).toEqual([true, false, false]);
		expect(startRun(rulesFor(), start).birds).toBeUndefined();
	});

	it('bring the town’s perches, a flock on each of the first', () => {
		const on = rulesFor('&birds=on');
		expect(on.birds?.at).toEqual(birdPerches(sim));
		expect(startRun(on, start).birds).toHaveLength(BIRDS.flocks);
	});
});
