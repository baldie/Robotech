// Creeping in through the hive's flowers (#4365) by every way in, in ten towns.
import { it } from 'vitest';
import { checkSneak } from './hive.checks';

for (let seed = 1; seed <= 10; seed++)
	it(`lets you in unseen until a shot, town ${seed}`, () => {
		for (const k of [0, 1, 2]) checkSneak(seed, k);
	});
