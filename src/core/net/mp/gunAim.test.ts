/**
 * Another player's Battloid taking aim (#4077): its page has to know where the
 * gun points, or both hands hold it level whatever it fires at. The point its
 * last round was going to crosses with the arms (#3006), on the relay and in
 * one world alike.
 */
import { describe, expect, it } from 'vitest';
import { createGun, stepGun, type Aim } from '../../gun/gun';
import { STEP_MS } from '../../loop';
import { createWorld, joinWorld, playerIdOf } from '../../players/world';
import { createRun, stepRun, type Run, type RunInput } from '../../run';
import { OPEN_AIR } from '../predict.checks';
import { viewOf } from '../view';
import { blendArms } from './arms';
import type { Pose, PoseArms } from './messages';
import { HANDS } from './script.checks';
import { seatPose } from './seat';
import { othersIn } from './sharedPoses';
import { decodeSnap, encodeSnap } from './snap';
import { isPose } from './wire';

const open = { occluders: null, target: null };
const up: Aim = { origin: { x: 0, y: 10, z: 0 }, direction: { x: 0, y: 0.6, z: 0.8 } };
const AT = { x: 12.34, y: 80.5, z: -200.01 };

/** A Battloid stood on the open floor, its gun as `gun`. */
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
const firing: Run = {
	...stood,
	gun: { ...createGun(), fired: 3, last: { x: 12.3401, y: 80.5, z: -200.0099 } }
};

describe('the gun remembers where its last round was going (#4077)', () => {
	it('while it fires, and after the round has landed', () => {
		const shot = stepGun(createGun(), true, true, up, open, STEP_MS);
		expect(shot.gun.last).toEqual(shot.shots[0]!.to);
		let gun = shot.gun;
		for (let i = 0; i < 90; i++) gun = stepGun(gun, false, true, up, open, STEP_MS).gun;
		expect(gun.rounds).toHaveLength(0);
		expect(gun.last).toEqual(shot.shots[0]!.to);
	});
});

describe('where a Battloid aims, on the wire (#4077)', () => {
	const pose = (arms: PoseArms): Pose => ({ ...seatPose(stood, 9), arms });
	const aiming: PoseArms = { idle: false, fired: 3, aim: AT };
	const back = (p: Pose) => decodeSnap(encodeSnap({ tick: 9, players: [{ id: 1, pose: p }] }));

	it('the door lets it in and a snapshot brings it back, with the reach beside it too', () => {
		const reach = { amount: 0.5, target: { x: 1, y: 2, z: 3 }, lean: 0.4 };
		for (const p of [pose(aiming), pose({ ...aiming, reach })]) {
			expect(isPose(p)).toBe(true);
			expect(back(p)?.players[0]!.pose).toEqual(p);
		}
	});

	it('refuses a point that is none, and a snapshot cut off inside it', () => {
		// One that is a point passes: it is the point that is judged, not the field.
		expect(isPose(pose(aiming))).toBe(true);
		for (const aim of [{ x: 1, y: 2 }, { ...AT, z: NaN }, null])
			expect(isPose({ ...pose(aiming), arms: { idle: false, fired: 3, aim } })).toBe(false);
		const data = encodeSnap({ tick: 9, players: [{ id: 1, pose: pose(aiming) }] });
		for (const n of [1, 2, 3]) expect(decodeSnap(data.slice(0, -n))).toBeNull();
	});

	it('its page says it to the relay, to a centimetre', () => {
		expect(seatPose(firing, 10).arms?.aim).toEqual(AT);
	});

	it('a shared world says it to the others', () => {
		const [a, b] = [playerIdOf('a'), playerIdOf('b')];
		const world = joinWorld(createWorld(firing, a), b, stood);
		const seen = othersIn(viewOf(world, b, OPEN_AIR), [{ id: 1, player: a }], 10, OPEN_AIR);
		expect(seen[0]!.pose.arms?.aim).toEqual(AT);
	});

	it('swings between two snapshots, and never through the hands of a machine that just began', () => {
		const later = { ...aiming, aim: { ...AT, y: 60.5 } };
		expect(blendArms(aiming, later, 0.25, 0)?.aim?.y).toBeCloseTo(75.5, 6);
		expect(blendArms({ idle: true, fired: 0 }, aiming, 0.25, 0)?.aim).toEqual(AT);
	});
});
