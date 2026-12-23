import { expect, it } from 'vitest';
import { course } from './run';

it('finishes the city course without sustained unproductive loops', async () => {
	const rows = await course(3);
	expect(rows.length).toBeGreaterThanOrEqual(60);
	expect(
		rows.filter((r) => r.loop),
		'Replay with npx tsx tools/regult/course/run.ts 3'
	).toEqual([]);
}, 120000);
