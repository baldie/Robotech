import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOST_WORLD } from './enterWorld';
import { abandonJoin } from './titleJoin';

describe('a join whose city could not load (#2512)', () => {
	it('gives the seat up, closes the socket, then shows the title and offers the worlds again', () => {
		const did: string[] = [];
		abandonJoin(
			{
				client: { close: () => did.push('bye') },
				link: { close: () => did.push('socket closed') }
			},
			(message) => did.push(message),
			() => did.push('row')
		);
		// The seat's goodbye needs the socket open; the row polls only while the title shows.
		expect(did).toEqual([
			'bye',
			'socket closed',
			"The city couldn't load. Reload to try again.",
			'row'
		]);
	});

	it('says so when it was the server that went (#2876)', () => {
		const said: string[] = [];
		const end = { close() {} };
		const why = new Error(LOST_WORLD);
		abandonJoin(
			{ client: end, link: end },
			(m) => said.push(m),
			() => {},
			why
		);
		expect(said).toEqual([LOST_WORLD]);
	});

	it('main.ts does it when the load fails, and only before the city is entered', () => {
		const main = readFileSync(resolve(__dirname, '../../main.ts'), 'utf8');
		const failed = main.slice(main.indexOf('Could not enter multiplayer city'));
		expect(failed.slice(0, 700)).toMatch(
			/if \(joinedCity\) joined\.client\.close\(\);\s*else\s*abandonJoin\(\s*joined,\s*overlay\.restore/
		);
		// Without the link's `?world=`, which would open the join window by itself.
		expect(failed.slice(0, 700)).toMatch(/mountTitleJoin\(\{ \.\.\.title, initialWorld: null \}\)/);
	});
});
