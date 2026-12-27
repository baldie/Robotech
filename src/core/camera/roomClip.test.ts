// The shoulder camera kept in the pilot's room in the Earth town (#3288): a
// sample of one town's houses (roomClip.sweep.test has every house of many).
import { expect, it } from 'vitest';
import { townLayout } from '../earth/town';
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

for (const backwards of [false, true])
	it(`the eye never jumps as the pilot walks ${backwards ? 'backwards' : 'forwards'} through a doorway (#3305)`, () => {
		const { passes, worst, bad } = doorwayPasses(townLayout(1), 6, backwards, 1);
		expect(passes).toBeGreaterThan(100);
		expect(
			bad.slice(0, 5),
			`${bad.length} of ${passes} passes, the worst ${worst.toFixed(2)} m`
		).toEqual([]);
	});
