// Down into the saddle out of the air (#4263): drawn from where they were as core has them
// on it, over what is left of the fall, and the bike dips as they reach it and not before.
import { expect, it } from 'vitest';
import { boardCar, cycloneAt } from '../../core/drive';
import { STEP_MS } from '../../core/loop';
import { createRideLook } from './rideLook';

const bike = cycloneAt(0, { x: 0, y: 0, z: 0 }, 0);
const drive = boardCar({ car: bike, runs: true }, undefined);

/** Come down on it at `speed`, 1.2 m up: the pose each frame of the next half second. */
const down = (speed: number) => {
	const look = createRideLook();
	look(null, 0);
	look.dropped({ right: 0.3, ahead: 0.9 }, 1.2, speed);
	look.landed(speed);
	return Array.from({ length: 30 }, (_, i) => look(drive, (i + 1) * STEP_MS)!.pose);
};

it('draws them down from where they were into the saddle, at the speed they fell', () => {
	const all = down(10);
	expect(all[0]!.drop).toBeGreaterThan(0.9);
	expect(all[0]!.drop).toBeLessThan(1.2);
	expect(all[0]!.dropRight).toBeGreaterThan(0.2);
	expect(all[0]!.dropAhead).toBeGreaterThan(0.6);
	for (const [i, p] of all.entries()) if (i) expect(p.drop).toBeLessThanOrEqual(all[i - 1]!.drop);
	const frames = all.filter((p) => p.drop > 0).length;
	expect(frames).toBeGreaterThan(4);
	expect(frames).toBeLessThan(9);
	expect(down(14).filter((p) => p.drop > 0).length).toBeLessThan(frames);
	expect(all.at(-1)).toMatchObject({ drop: 0, dropRight: 0, dropAhead: 0, beside: 0 });
});

it('dips the bike and folds its rider as they reach it, and no foot goes down before', () => {
	const all = down(10);
	const sat = all.findIndex((p) => p.drop === 0);
	expect(sat).toBeGreaterThan(3);
	for (const p of all.slice(0, sat)) expect([p.squash, p.fold, p.foot]).toEqual([0, 0, 0]);
	const after = all.slice(sat, sat + 12);
	expect(Math.max(...after.map((p) => p.squash))).toBeGreaterThan(0.08);
	expect(Math.max(...after.map((p) => p.fold))).toBeGreaterThan(0.4);
});
