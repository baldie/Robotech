// Every check of the hive's place (#4365) in ten towns: its ticket's own number.
import { it } from 'vitest';
import { checkChamber, checkHive, checkPods, checkWalks } from './hive.checks';

for (let seed = 1; seed <= 10; seed++)
	it(`stands inside the ruins with a way in, town ${seed}`, () => {
		checkHive(seed);
		checkWalks(seed);
		checkChamber(seed);
		checkPods(seed);
	});
