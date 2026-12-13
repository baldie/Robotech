import { describe, it } from 'vitest';
import { TRACKS, type Track } from './levels';
import { alight, board, doorOnPilot, ride, rider, tram, waitForDoors } from './trams.checks';

/**
 * The walked tram (#1016), exhaustively: each train ridden a whole round of
 * the line, there and back, so every station both ways; at each stop the
 * pilot walks out onto the island, back to the doorway as the doors close
 * (they open again), and in, and rides on.
 *
 * Each round is two tests, one from each end of the line (#1118): a whole
 * round in one test took about 13 s alone and timed out at Vitest's 30 s
 * under load. A half boards fresh at its end, so the round still alights at
 * every station from both sides.
 */
describe('walking on and off the tram, every station both ways (#1016)', () => {
	const last = tram.stations.length - 1;
	const halves = TRACKS.flatMap((k): [Track, number][] => [
		[k, 0],
		[k, last]
	]);
	it.each(halves)(
		'track %i: from station %i to the far end',
		(k, first) => {
			const r = rider(k, first, 0.5);
			waitForDoors(r, k, first);
			board(r, k);
			for (let n = 0; n < last; n++) {
				const at = ride(r, k)!;
				alight(r, k, at);
				doorOnPilot(r, k, at, 2, 3);
			}
		},
		120_000
	);
});
