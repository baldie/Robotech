/**
 * Smart, not psychic (#2687): out of its sight and silent, a foe knows where it
 * last saw or heard you and nothing else. One lost-contact moment is replayed
 * with the machine hidden in different places, and the foe must do the same in
 * each until it gives you up. Only its prowl after that (#691) knows roughly
 * where you are, on purpose.
 */
import { describe, expect, it } from 'vitest';
import { BOSS_MOVES, createBoss, stepBoss } from '../../../src/core/foes/bossMoves';
import { createAlert } from '../../../src/core/guide/alert';
import type { Lead } from '../../../src/core/guide/lead';
import { ROAM } from '../../../src/core/guide/roam';
import { STEP_MS } from '../../../src/core/loop';
import { begin, flat, play, type Fight, type Flat } from './encounters';
import {
	labChecks,
	all,
	PLACES,
	as,
	losses,
	audit,
	inAir,
	hurt,
	replay
} from './lostContact.checks';

describe('A foe that has lost you is not psychic (#2687)', () => {
	// Gen 1's pod: lostContact.sweep.test.ts.
	labChecks(['Rules', 'Gen 2']);

	for (const body of ['officer', 'flyer', 'boss'] as const)
		it(`${body}: a hidden machine changes nothing it does`, () => {
			const { moments, changed } = audit(body, null);
			expect(moments).toBeGreaterThan(3);
			expect(changed).toEqual([]);
		});

	it('cannot tell which way a hidden machine points', () => {
		let moments = 0;
		for (const e of all)
			for (const from of losses(e, null)) {
				const at = from.lead.roam!.alert!.at!;
				const d = flat(from.lead.position, at);
				const nose = (way: number) => ({
					x: (way * (from.lead.position.x - at.x)) / d,
					y: 0,
					z: (way * (from.lead.position.z - at.z)) / d
				});
				const run = (way: number) =>
					play(e, from, null, 6000, { quarryAt: () => PLACES[3]!, nose: nose(way) }).fight.lead;
				moments++;
				expect(run(1), e.id).toEqual(run(-1));
			}
		expect(moments).toBeGreaterThan(3);
	});

	it('keeps its prowl back toward you once it has given you up (#691)', () => {
		const e = all.find((o) => o.id === '3:open:0:still')!;
		const start = begin(e);
		const calm: Fight = {
			...start,
			lead: {
				...start.lead,
				roam: {
					...start.lead.roam!,
					alert: { ...start.lead.roam!.alert!, state: 'unaware', at: null }
				}
			}
		};
		// Off the edge of the city, so it never comes near enough to see it.
		for (const x of [6000, -6000]) {
			const at = { x: e.site.target.x + x, z: e.site.target.z };
			const { fight } = play(e, calm, null, 30000, { quarryAt: () => at });
			expect(fight.lead.roam!.alert!.state).toBe('unaware');
			expect(flat(fight.lead.position, at)).toBeLessThan(flat(calm.lead.position, at) - 200);
		}
	});
});

/**
 * The boss's own moves (#2695, core/foes/bossMoves) go by the same rule: her
 * swarm and her feet aim at where she last had you.
 */
describe('The boss’s swarm and feet are not psychic (#2695)', () => {
	it('her swarm locks, backs away and lands the same wherever the machine hides', () => {
		const { shown, changed } = replay(
			(lead) => ({ ...lead, health: hurt, boss: createBoss(1, 0, inAir) }),
			inAir,
			(last) => last.boss!.salvos > 0
		);
		expect(changed).toEqual([]);
		expect(shown).toBeGreaterThan(3);
	});

	describe('with no lead at all', () => {
		const e = all.find((o) => o.id === '3:open:0:still')!;
		const { world } = e.site;
		const start = as('boss', begin(e)).lead;
		// Over an intersection near the middle of the city, so there is street to walk every way.
		const mid = {
			x: world.xs[Math.floor(world.xs.length / 2)]!,
			y: ROAM.height.hunt,
			z: world.zs[Math.floor(world.zs.length / 2)]!
		};
		const calm: Lead = {
			...start,
			position: mid,
			before: mid,
			health: hurt,
			roam: { ...start.roam!, alert: createAlert() },
			boss: { ...createBoss(1), feetMs: 200 }
		};
		/** Her own moves alone, `off` from the machine, for `ms`. */
		const run = (off: Flat, ms = 9000) => {
			const position = { x: mid.x + off.x, y: 11, z: mid.z + off.z };
			let lead = calm;
			for (let t = 0; t < ms; t += STEP_MS)
				lead = stepBoss(
					lead,
					{ lead: { ...lead, before: lead.position }, shots: [], blasts: [] },
					{ position, afoot: false, forward: null },
					world,
					BOSS_MOVES,
					STEP_MS
				).lead;
			return lead;
		};

		it('does not walk to a machine hidden near her, nor lock on it', () => {
			const lead = run({ x: 0, z: 400 });
			expect(lead).toEqual(run({ x: 0, z: -400 }));
			expect(lead).toEqual(run({ x: 400, z: 0 }));
			expect(lead.boss!.feet).toBe('air');
			expect(lead.boss!.locks).toBe(0);
		});

		it('keeps her walk back toward you when you are far off, as her prowl does (#691)', () => {
			for (const z of [800, -800]) {
				const { boss, position } = run({ x: 0, z });
				expect(boss!.stride).toBeGreaterThan(0);
				expect(Math.sign(position.z - mid.z)).toBe(Math.sign(z));
				expect(boss!.locks).toBe(0);
			}
		});
	});
});
