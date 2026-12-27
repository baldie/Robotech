// Every doorway in town (#2901); mines.test.ts holds a few to the same check.
import { it } from 'vitest';
import { doorwayMines } from './mines.checks';

it('a mine in any doorway kills the Invid that comes to it after a pilot inside', () => {
	doorwayMines(1);
}, 60_000);
