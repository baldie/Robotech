// The shoulder camera kept in the pilot's room in the Earth town (#3288): a
// sample of one town's houses (roomClip.sweep.test has every house of many).
import { expect, it } from 'vitest';
import { townLayout } from '../earth/town';
import { throughWalls } from './roomClip.checks';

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
