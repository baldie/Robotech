import { describe, expect, it } from 'vitest';
import type { Lead } from '../../guide/lead';
import type { Vec3 } from '../../math';
import type { View } from '../view';
import { gunner } from './coop.checks';
import { GLIDE_MOST, glided } from './foeGlide';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
import { SMALL } from './coop.checks';

/** The Intruders between two words of the room, 50 ms apart (#3030): they move on as they were moving. */
const base = gunner(0);
const foe = (over: Partial<Lead> = {}): Lead => ({
	...base.lead!,
	before: { x: 0, y: 10, z: 0 },
	position: { x: 2, y: 9, z: 0 },
	health: { ...base.lead!.health, left: 1 },
	...over
});
const seen = (lead: Lead, escorts: Lead[] = []) =>
	({ ...base, lead, waves: { ...base.waves!, escorts } }) as unknown as View;
const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('an Intruder between two words of the room (#3030)', () => {
	it('goes on the way it was going, a step a tick, escorts too, and never far', () => {
		const view = seen(foe(), [foe({ id: 8 })]);
		expect(glided(view, 0)).toBe(view);
		const on = glided(view, 2);
		for (const f of [on.lead!, on.waves!.escorts[0]!]) {
			expect(f.before).toEqual({ x: 4, y: 8, z: 0 });
			expect(f.position).toEqual({ x: 6, y: 7, z: 0 });
		}
		// A stalled pipe: it goes no further than this, and then stands.
		const most = glided(view, 1000).lead!;
		expect(most.position).toEqual({ x: 2 + 2 * GLIDE_MOST, y: 9 - GLIDE_MOST, z: 0 });
		expect(most.before).toEqual(most.position);
	});

	it('not one that is down, held or thrown, nor through the street it lands on', () => {
		const held = { grappled: { phase: 'held', by: 'ada' } } as unknown as Partial<Lead>;
		const down = foe({ health: { ...base.lead!.health, left: 0 } });
		for (const still of [down, foe(held)])
			expect(glided(seen(foe(), [still]), 2).waves!.escorts[0]).toBe(still);
		const lands = foe({ drop: { delayMs: 0, to: { x: 0, y: 40, z: 0 }, land: 8, speed: 60 } });
		expect(
			glided(seen({ ...lands, drop: { ...lands.drop!, stage: 'down' } }), 3).lead!.position.y
		).toBe(8);
	});

	it('so a page draws it moving smoothly, not three ticks at a time', () => {
		// Followed down its route, 210 m/s at most.
		const far = { ...base, lead: { ...foe({ role: 'tactical' }), travelled: 0 } };
		const h = createSharedRoom({
			rules: SMALL,
			pipe: { delay: 50 },
			world: { start: () => far },
			script: (_, t) => record(t)
		});
		h.run(20);
		const steps: number[] = [];
		const seams: number[] = [];
		let last = h.pages[1]!.run!.lead!;
		for (let t = 0; t < 30; t++) {
			h.run(1);
			const now = h.pages[1]!.run!.lead!;
			steps.push(gap(now.before, now.position));
			seams.push(gap(last.position, now.before));
			last = now;
		}
		expect(Math.max(...steps)).toBeGreaterThan(2);
		// Where one tick's drawing ends the next begins, but for the turn it took meanwhile.
		expect(Math.max(...seams)).toBeLessThan(0.25);
	});
});
