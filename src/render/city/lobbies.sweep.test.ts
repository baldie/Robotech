import { describe } from 'vitest';
import { lobbyBudgets } from './lobbies.checks';

// The pilot at every street door of the heaviest cities (#410): the sweep behind
// lobbies.test.ts's every eighth (#472). Slow, so not in ci:fast; `npm test`,
// `npm run ci` and CI's `ci` job run it.
describe('the lobbies round the pilot, every street door (#410)', () => {
	lobbyBudgets(1);
});
