// The Cyclone's armour come down on every tree, lamp post and water tank of many towns (#3299): armourJump.test.ts is the sample, and armourJump.*.sweep.test.ts the many, side by side (#3815). Towns 10, 11 and 19 (#4032).
import { describe, it } from 'vitest';
import { checkTops, TOP_TOWNS } from './armourJump.checks';

describe('safe on no tree, lamp post or water tank, on its feet or its wheels (#3387)', () => {
	for (const seed of TOP_TOWNS[2]) it(`seed ${seed}`, () => checkTops(seed), 180_000);
});
