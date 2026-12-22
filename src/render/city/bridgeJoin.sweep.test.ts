import { describe } from 'vitest';
import { bridgeJoinChecks } from './bridgeJoin.checks';

describe('where a footbridge meets a building, every door (#1250)', () => {
	bridgeJoinChecks([1, 2, 3, 4, 5, 6, 7, 8]);
});
