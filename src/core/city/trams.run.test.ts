import { describe, expect, it } from 'vitest';
import { bodiesOf } from '../run';
import { TRACKS } from './levels';
import { board, doorOnPilot, ride, rider, RULES, tram, waitForDoors } from './trams.checks';

/**
 * The walked tram (#1016) through the run, a sample: on each track, at the
 * station its train first comes to, in and carried away; and a door closing
 * on the pilot. The sweep beside it rides both trains a whole round, getting
 * off and on at every station both ways, held at every door.
 */
describe('walking on and off the tram (#1016)', () => {
	it.each(TRACKS.map((k) => [k]))('track %i: walks in, and is carried away', (k) => {
		const at = k === 0 ? 1 : tram.stations.length - 1;
		const r = rider(k, at, 0.5);
		waitForDoors(r, k, at);
		board(r, k);
		// No press, no prompt: the pilot is the pilot, met by the world as ever.
		expect(r.run.tramRide ?? null).toBeNull();
		expect(bodiesOf(r.run, r.run, RULES).bodies.map((b) => b.kind)).toContain('pilot');
		expect(ride(r, k, 12)).toBeNull();
	});

	it('opens the doors again for the pilot in a doorway, and never traps or pushes them', () => {
		const at = tram.stations.length - 1;
		const r = rider(1, at, 0.5);
		doorOnPilot(r, 1, at, 2, 4);
	});
});
