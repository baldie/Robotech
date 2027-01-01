/**
 * Lost on foot, a player's pose is the Veritech they left (#3032): the same body as one who has
 * got back in. A page that draws them climbing in (#4084) has to tell the two apart.
 */
import { describe, expect, it } from 'vitest';
import { createPilot } from '../../onfoot/pilot';
import { createWorld, joinWorld, playerIdOf } from '../../players/world';
import { createRun, type Run } from '../../run';
import { OPEN_AIR } from '../predict.checks';
import { viewOf } from '../view';
import { createPoseTrack } from './interp';
import { seatPose } from './seat';
import { othersIn } from './sharedPoses';

const flown = createRun(OPEN_AIR, 'deck');
const { x, y, z } = flown.craft.position;
const beside = { x: x + 4, y, z };
const afoot: Run = { ...flown, foot: createPilot(beside, 0) };
const mia = { atMs: flown.clock, afoot: true, at: beside, from: null };
const lost: Run = { ...afoot, death: { ...afoot.death, mia } };

const [a, b] = [playerIdOf('a'), playerIdOf('b')];
const seenOf = (run: Run) => {
	const world = joinWorld(createWorld(run, a), b, flown);
	return othersIn(viewOf(world, b, OPEN_AIR), [{ id: 1, player: a }], 10, OPEN_AIR)[0]!.pose;
};

describe('a Veritech whose pilot was lost out of it (#4084)', () => {
	it('says so to the others of a shared world, and one flown or left parked does not', () => {
		expect(seenOf(lost)).toMatchObject({ body: 'craft', lost: true });
		expect(seenOf(flown).lost).toBeUndefined();
		expect(seenOf(afoot).body).toBe('pilot');
		expect(seenOf(afoot).lost).toBeUndefined();
	});

	it('still says so between two snapshots', () => {
		const before = { ...seatPose(flown, 10), lost: true as const };
		const track = createPoseTrack();
		track.push(before);
		track.push({ ...before, tick: 20 });
		const drawn = track.sample(0)!;
		expect(drawn.tick).toBeLessThan(20);
		expect(drawn.lost).toBe(true);
	});
});
