/**
 * Another player's Battloid rocking from a blow (#4079): its motion does not say
 * it was hit, so the page that draws it reads the last blow on its shield, which
 * a shared world's view already carries.
 */
import { describe, expect, it } from 'vitest';
import { defaultShieldTuning } from '../../collision/shield';
import { createWorld, joinWorld, playerIdOf } from '../../players/world';
import { applyHit, createRun, stepRun, type Run, type RunInput } from '../../run';
import { OPEN_AIR } from '../predict.checks';
import { viewOf } from '../view';
import { createPoseTrack } from './interp';
import type { Pose } from './messages';
import { HANDS } from './script.checks';
import { seatPose } from './seat';
import { othersIn } from './sharedPoses';

/** A Battloid stood on the open floor. */
const stood = (() => {
	const hands = (hold: boolean): RunInput => ({
		launch: () => false,
		intent: () => HANDS,
		hold: () => hold
	});
	let run = createRun(OPEN_AIR, 'deck');
	for (let i = 0; i < 480; i++) run = stepRun(run, hands(i === 0), OPEN_AIR).run;
	return run;
})();
const direction = { x: 0.6, y: 0, z: 0.8 };
/** It struck from there by a real hit, as anything that hurts a machine strikes it. */
const hurt = applyHit(
	stood,
	{ victim: { kind: 'machine' }, damage: 1, flare: { strength: 0.9, direction }, source: null },
	{ ...OPEN_AIR, shield: defaultShieldTuning }
).run;

const [a, b] = [playerIdOf('a'), playerIdOf('b')];
const seenOf = (run: Run) => {
	const world = joinWorld(createWorld(run, a), b, stood);
	return othersIn(viewOf(world, b, OPEN_AIR), [{ id: 1, player: a }], 10, OPEN_AIR)[0]!.pose;
};

describe("a blow on another player's Battloid (#4079)", () => {
	it('is told to the others of a shared world: when, how hard, and where from', () => {
		expect(hurt.shield.hitAt).toBe(stood.clock);
		expect(seenOf(hurt).struck).toEqual({
			atMs: stood.clock,
			strength: 0.9,
			direction,
			down: false
		});
		expect(seenOf(stood).struck).toBeUndefined();
	});

	it('is still there between two snapshots, the newer of them saying so', () => {
		const before: Pose = seatPose(stood, 10);
		const blow = { atMs: 5, strength: 1, direction, down: true };
		const track = createPoseTrack();
		track.push(before);
		track.push({ ...before, tick: 20, struck: blow });
		const drawn = track.sample(0)!;
		expect(drawn.tick).toBeLessThan(20);
		expect(drawn.struck).toEqual(blow);
	});
});
