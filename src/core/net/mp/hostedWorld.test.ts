import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../../guardian/guardian';
import { gunAim } from '../../guardian/view';
import * as foot from '../../onfoot';
import { isRulesData } from '../rules';
import { startRun } from '../start';
import { hostedRules, worldCitySearch, worldData } from './hostedWorld';
import { createSharedRoom } from './sharedRoom.checks';
import { record } from './script.checks';

/** The rules and the city of a shared world come of its seed alone (#2434; multiplayer spec section 4.4). */
describe('what a shared world is made of (#2434)', () => {
	it('its seed decides all of it, the supplies too, on any device', () => {
		const data = worldData(7);
		expect(data.seed).toBe(7);
		expect(worldData(7)).toEqual(data);
		expect(worldData(8).supplySeed).not.toBe(data.supplySeed);
		expect(isRulesData(JSON.parse(JSON.stringify(data)))).toBe(true);
	});

	it('a page builds its city from the world’s query: its own link’s switches stay out, its Graphics come', () => {
		const q = new URLSearchParams(
			worldCitySearch('?foot=off&cityseed=3&glints=off&cityink=off&waves=on', 7)
		);
		expect(q.get('cityseed')).toBe('7');
		expect(q.has('foot')).toBe(false);
		expect(q.get('waves')).toBe('off');
		expect([q.get('glints'), q.get('cityink')]).toEqual(['off', 'off']);
	});
});

describe('two players in a real city (#2434)', () => {
	it('a car one drives off is where the server has it for the other, and stays there when they go', () => {
		const rules = hostedRules(5, { core: { stepGuardian }, view: { gunAim }, foot });
		let n = 0;
		const h = createSharedRoom({
			rules,
			world: {
				start: (r) =>
					startRun(r, {
						from: 'deck',
						speed: 0,
						stages: n++ ? [] : [{ kind: 'drive', dying: false }]
					})
			},
			pipe: { delay: 50 },
			script: (i, t) =>
				record(t, i ? {} : { foot: { ...foot.STAND_STILL, forward: 1, turn: 0.01 } })
		});
		h.run(120);
		const [a, b] = h.pages;
		const id = a!.run?.drive?.id;
		expect(id).toBeDefined();
		const from = rules.drive!.cars[id!]!;
		const seen = () => b!.run!.cars!.find((c) => c.id === id)!;
		expect(seen().drivenBy).toBe(h.room.roster.find((r) => r.id === a!.mp.you)!.player);
		expect(Math.hypot(seen().x - from.x, seen().z - from.z)).toBeGreaterThan(3);
		// ...and drawn there, its driver in it.
		expect(b!.mp.latest(a!.mp.you!)!.car).toMatchObject({ seat: 'driver', dead: false });
		expect(b!.wrong).toBe(0);
		a!.mp.close();
		h.run(20);
		expect(seen().drivenBy).toBeUndefined();
		const left = seen();
		h.run(20);
		expect(seen()).toEqual(left);
	});
});
