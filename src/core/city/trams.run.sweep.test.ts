import { describe, it } from 'vitest';
import { TRACKS } from './levels';
import { alight, board, doorOnPilot, ride, rider, tram, waitForDoors } from './trams.checks';

/**
 * The walked tram (#1016), exhaustively: each train ridden a whole round of
 * the line, there and back, so every station both ways; at each stop the
 * pilot walks out onto the island, back to the doorway as the doors close
 * (they open again), and in, and rides on.
 */
describe('walking on and off the tram, every station both ways (#1016)', () => {
	it.each(TRACKS.map((k) => [k]))(
		'track %i: a whole round',
		(k) => {
			const first = k === 0 ? 0 : tram.stations.length - 1;
			const r = rider(k, first, 0.5);
			waitForDoors(r, k, first);
			board(r, k);
			// There and back: every station, the end ones once, the rest from both sides.
			const legs = 2 * (tram.stations.length - 1);
			for (let n = 0; n < legs; n++) {
				const at = ride(r, k)!;
				alight(r, k, at);
				doorOnPilot(r, k, at, 2, 3);
			}
		},
		120_000
	);
});
