/**
 * Two pages in one hosted room, and an Intruder that stomps the pilot at its
 * feet (#3017): the room says who is lost, both pages hear the one foot come
 * down, and the pilot standing clear is told of no harm.
 */
import { describe, expect, it } from 'vitest';
import { intruder, pilotAt, spot } from '../../foes/footStomp.checks';
import { rules } from '../../players/stepWorld.checks';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
import type { SimOptions } from './sim';

const foe = intruder({ role: 'officer' });
const PIPES: readonly [string, SimOptions][] = [
	['a perfect pipe', {}],
	['a 100 ms pipe', { delay: 100 }]
];

describe('an Intruder’s stomp, as both pages see it (#3017)', () => {
	for (const [name, pipe] of PIPES)
		it.each([0, 1])(`on ${name}, seat %i at its feet is lost and the other is not`, (near) => {
			let seated = 0;
			const h = createSharedRoom({
				rules,
				pipe,
				world: { start: () => pilotAt(foe, seated++ === near ? spot(5, 2) : spot(16, 0)) },
				script: (_, tick) => record(tick, {})
			});
			h.run(200);
			const mia = h.pages.map((p) => !!p.run?.death.mia);
			expect(mia).toEqual([near === 0, near === 1]);
			for (const p of h.pages) {
				const lands = p.heard.flatMap((s) => s.events ?? []).filter((e) => e.kind === 'land');
				expect(lands).toHaveLength(1);
				expect(p.wrong).toBe(0);
			}
		});
});
