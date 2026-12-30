// The shoulder camera kept in the pilot's room in the Earth town (#3288): a
// sample of one town's houses (roomClip.*.sweep.test have every house of many).
import { expect, it } from 'vitest';
import { townLayout } from '../earth/town';
import { footCamera } from '../onfoot/camera';
import { PILOT } from '../onfoot/pilot';
import { doorwayPasses, throughWalls } from './roomClip.checks';

it('the eye never leaves the room for the next one, in a sample of an Earth town (#3288)', () => {
	const { poses, bad } = throughWalls(townLayout(1), {
		houses: 6,
		step: 0.7,
		yaws: 12,
		pitches: [-0.6, 0, 0.5]
	});
	expect(poses).toBeGreaterThan(10_000);
	expect(bad.slice(0, 5), `${bad.length} of ${poses} poses`).toEqual([]);
});

it('the boxes left out as past the boom change no eye (#4032)', () => {
	let [seen, other] = [0, 0];
	throughWalls(
		townLayout(1),
		{ houses: 25, step: 1.1, yaws: 12, pitches: [-0.6, 0, 0.6] },
		(pilot, eye, all, doorways) => {
			const whole = footCamera(pilot, null, 16, PILOT, all, doorways).eye;
			seen++;
			if (whole.x !== eye.x || whole.y !== eye.y || whole.z !== eye.z) other++;
		}
	);
	expect(seen).toBeGreaterThan(5_000);
	expect(other).toBe(0);
});

for (const backwards of [false, true])
	it(`the eye never jumps as the pilot walks ${backwards ? 'backwards' : 'forwards'} through a doorway (#3305)`, () => {
		const { passes, worst, bad } = doorwayPasses(townLayout(1), 6, backwards, 1);
		expect(passes).toBeGreaterThan(100);
		expect(
			bad.slice(0, 5),
			`${bad.length} of ${passes} passes, the worst ${worst.toFixed(2)} m`
		).toEqual([]);
	});
