/** A teammate's Veritech mended with a kit, in a hosted room (#3033): the room and both pages have it whole. */
import { describe, expect, it } from 'vitest';
import { HOLDS } from '../../hold/hold';
import { STEP_MS } from '../../loop';
import { STAND_STILL } from '../../onfoot';
import { afoot, calm, start } from '../../players/stepWorld.checks';
import { machineOf, playerIdOf } from '../../players/world';
import type { Run } from '../../run';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
import type { SimOptions } from './sim';

const beside: Run = start(calm, { kind: 'repair', pose: 'craft', out: null });
const far = {
	...beside.craft,
	position: { ...beside.craft.position, x: beside.craft.position.x + 200 }
};
/** Her own far off and whole; the damaged one beside her is his, and he is in it. */
const mender: Run = {
	...beside,
	craft: far,
	craftBefore: far,
	death: { hits: 0, hitAt: null, mia: null }
};
const owner: Run = { ...beside, repair: afoot(calm).repair!, foot: null, footBefore: null };

const PRESS = 40;
const PIPES: readonly [string, SimOptions][] = [
	['a perfect pipe', {}],
	['a slow, jittered pipe', { delay: 100, jitter: 20 }]
];

describe.each(PIPES)('a kit on a teammate’s Veritech, on %s (#3033)', (_, pipe) => {
	it.each([0, 1])('seat %i holds the Use by it: both pages see it mended', (seat) => {
		let seated = 0;
		const h = createSharedRoom({
			rules: calm,
			pipe,
			world: { start: () => (seated++ === seat ? mender : owner) },
			alive: false,
			script: (i, tick) => {
				const uses = i === seat;
				const r = record(tick, {
					foot: STAND_STILL,
					presses: uses && tick === PRESS ? ['exit'] : []
				});
				return { ...r, held: { ...r.held, exitDown: uses && tick >= PRESS } };
			}
		});
		h.run(PRESS);
		const [hers, his] = [h.pages[seat]!, h.pages[1 - seat]!];
		const smokes = () => Object.values(hers.run!.machines!).map((m) => !!m.smokes);
		expect(his.run!.death.hits).toBeGreaterThan(0);
		expect(smokes()).toEqual([true]);
		h.run(Math.ceil(HOLDS.repair / STEP_MS) + 60);
		expect(machineOf(h.inside.world!, playerIdOf(his.mp.token!)).hull.hits).toBe(0);
		expect(his.run!.death.hits).toBe(0);
		expect(smokes()).toEqual([false]);
		expect(hers.run!.repair!.toolkit).toBe(false);
		// Each hears it once.
		for (const p of [hers, his]) {
			expect(p.heard.filter((s) => s.repair?.repaired)).toHaveLength(1);
			expect(p.wrong).toBe(0);
		}
	});
});
