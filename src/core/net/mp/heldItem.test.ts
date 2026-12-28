/**
 * What another player's pilot holds (#3037): it was drawn on their own page
 * and on no other, for neither room said it. Played by core's own step in both:
 * the relay, and one stepped world.
 */
import { describe, expect, it } from 'vitest';
import type { CarRide, Pose } from './messages';
import { seatPose } from './seat';
import { decodeSnap, encodeSnap } from './snap';
import { isPose } from './wire';
import { bare, handCases, HOLDERS, ROOMS, usedUp } from './heldItem.checks';

/** On the slow pipe, a tape and a beacon, and a kit used up; every room, pipe and holder is `heldItem.sweep.test.ts`'s. */
const SLOW = ROOMS.filter(([, , pipe]) => pipe.delay);
const SAMPLE = HOLDERS.filter(([kind]) => kind !== 'kit');

describe.each(SLOW)("another pilot's hand, %s on %s (#3037)", (room, _, pipe) => {
	handCases(room, pipe, SAMPLE);
	// It takes seconds to use up, and the shared world is the slower to step.
	if (room === 'relay') usedUp(room, pipe);
});

describe('a held item on the wire (#3037)', () => {
	const pose = seatPose(bare, 90);
	const car: CarRide = {
		key: 500_000_123,
		seat: 'driver',
		pitch: 0,
		roll: 0,
		lift: 0,
		health: 5,
		dead: false,
		blown: false
	};
	it.each(['kit', 'tape', 'beacon'] as const)(
		'%s: the door lets it in and a snapshot brings it back, in any stance and in a car',
		(held) => {
			const poses: Pose[] = [
				{ ...pose, held },
				{ ...pose, held, stance: 'crouch' },
				{ ...pose, held, stance: 'air' },
				{ ...pose, held, car }
			];
			for (const p of poses) expect(isPose(p)).toBe(true);
			for (const wrong of ['gun', '', 1, null, undefined])
				expect(isPose({ ...pose, held: wrong }), String(wrong)).toBe(false);
			const players = [...poses, pose].map((p, i) => ({ id: i + 1, pose: p }));
			const data = encodeSnap({ tick: 90, players });
			expect(decodeSnap(data)).toEqual({ tick: 90, players });
			// It costs a snapshot no number.
			const empty = encodeSnap({ tick: 90, players: [{ id: 1, pose }] });
			expect(encodeSnap({ tick: 90, players: [{ id: 1, pose: { ...pose, held } }] })).toHaveLength(
				empty.length
			);
		}
	);
});
