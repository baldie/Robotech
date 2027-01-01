// What a Scout makes of another that has plainly noticed something (#4297).
import { describe, expect, it } from 'vitest';
import { NEIGHBORS } from '../neighbors';
import { scoutAt, type Scout } from '../scout';
import { townOf } from '../scout.checks';
import { ATTENTION, notice, type Attention, type Focus } from './attention';
import { COMPANY, showingIn, shownBy, shownTo, type Shown } from './company';
import type { Sensed } from './evidence';

const { world } = townOf(5);
const EAST = Math.PI / 2;
const TICK = 500;
const [X, Z] = [-120, 0];
const at = (id: number, d: number, heading: number, more: Partial<Scout> = {}): Scout => ({
	...scoutAt(world, { x: X + d, z: Z }, heading, id),
	...more
});
/** One with its mind on a spot `off` m east of (X, Z), `long` ticks now. */
const minding = (
	off: number,
	long: number = COMPANY.after,
	more: Partial<Focus> = {}
): Attention => ({
	known: [],
	focus: {
		...{ family: 'seen', salience: 0.6, novel: 1, asked: 1, tried: [] },
		...{ onset: TICK - long, since: TICK - long, last: TICK },
		where: { kind: 'patch', x: X + off, z: Z, radius: 4 },
		...more
	}
});
/** Looks east down the street at the other, 20 m on, who looks further on still. */
const me = at(1, 0, EAST);
const other = (attention: Attention = minding(36), more: Partial<Scout> = {}) =>
	at(2, 20, EAST, { attention, ...more });
const sees = (o: Scout, by: Scout = me, hides?: () => boolean) =>
	shownTo(by, [by, o], showingIn([by, o], TICK), world.sight, hides);

describe('what another shows', () => {
	it('is that it looks, which way and how surely: a guess at where, and never the place itself', () => {
		const [shown] = sees(other());
		expect(shown).toEqual({
			where: { kind: 'patch', x: X + 20 + COMPANY.ahead, z: Z, radius: COMPANY.ahead },
			salience: Math.round(0.6 * COMPANY.trust * 100) / 100,
			age: COMPANY.after
		});
		// However far off the thing really is, it is told the same.
		for (const off of [30, 60, 200]) expect(sees(other(minding(off)))).toEqual([shown]);
		// Who it was is a tool's to know.
		const all = [me, other()];
		expect(shownBy(me, all, showingIn(all, TICK), world.sight, undefined)[0]![0]).toBe(2);
	});

	it('takes the other a while, and is nothing once it is quiet', () => {
		expect(sees(other(minding(36, COMPANY.after - 1)))).toEqual([]);
		expect(sees(at(2, 20, EAST))).toEqual([]);
		expect(sees(other({ known: [], ended: { how: 'failed', at: TICK } }))).toEqual([]);
	});

	it('is there for its own eyes alone', () => {
		expect(sees(other(), at(1, 0, -EAST))).toEqual([]);
		expect(sees(other(), me, () => true)).toEqual([]);
		expect(sees(other(), at(1, 20 - NEIGHBORS.range - 1, EAST))).toEqual([]);
	});

	it('is nothing where the other looks at it', () => {
		expect(sees(at(2, 20, -EAST, { attention: minding(-20) }))).toEqual([]);
	});

	it('is nothing of one that is after the player, told what to do, or striking', () => {
		const { alert } = me;
		const spotted = {
			...alert,
			state: 'spotted',
			sees: true,
			at: { x: X, z: Z }
		} as Scout['alert'];
		const told = { by: 9, phase: 'go', at: { x: X, y: 0, z: Z } } as unknown as Scout['told'] &
			object;
		const claw = { phase: 'raise', ms: 0 } as unknown as Scout['claw'] & object;
		for (const more of [{ alert: spotted }, { told }, { claw }])
			expect(sees(other(undefined, more))).toEqual([]);
	});

	it('dies out: fainter each time, never enough to startle, and nothing after a few', () => {
		let strength = 1;
		let hops = 0;
		for (; ; hops++) {
			const [next] = sees(other(minding(36, COMPANY.after, { salience: strength })));
			if (!next || next.salience < ATTENTION.least) break;
			expect(next.salience).toBeLessThan(Math.min(strength, ATTENTION.strong));
			strength = next.salience;
		}
		expect(hops).toBeLessThan(9);
	});
});

describe('what it does to its mind', () => {
	const from = { x: X, z: Z };
	const shown = (off: number, salience = 0.4, age = 0): Shown => ({
		...{ salience, age },
		where: { kind: 'patch', x: X + off, z: Z, radius: COMPANY.ahead }
	});
	const own = (off: number, salience = 0.5, age = 0): Sensed => ({
		...shown(off, salience, age),
		by: ['sight']
	});
	const step = (
		tick: number,
		was: Attention | undefined,
		{
			senses = [],
			company = [],
			alerted = false
		}: { senses?: Sensed[]; company?: Shown[]; alerted?: boolean }
	) => notice(was, { tick, from, senses, shown: company, alerted });

	it('is one more thing to have its mind on, of a kind of its own', () => {
		expect(step(1, undefined, { company: [shown(28)] })?.focus).toMatchObject({
			...{ family: 'shown', salience: 0.4, novel: 1 }
		});
		expect(step(1, undefined, { company: [shown(28)], alerted: true })?.focus).toBeUndefined();
	});

	it('gives way to its own senses at the same place, and never takes over from them', () => {
		const second = step(1, undefined, { company: [shown(28)] });
		const first = step(2, second, { senses: [own(24)], company: [shown(28)] });
		expect(first?.focus).toMatchObject({ family: 'seen', where: own(24).where, since: 1 });
		const still = step(3, first, { company: [shown(28, 0.68)] });
		expect(still?.focus).toMatchObject({ family: 'seen', salience: 0.5, last: 2 });
	});

	it('is no news of a place it has been about itself, and that stays known as its own', () => {
		const was: Attention = {
			known: [{ family: 'seen', where: own(24).where, onset: 0, last: 5, count: 1, peak: 0.5 }]
		};
		const now = step(20, was, { company: [shown(28, 0.4, 10)] });
		expect(now?.focus).toBeUndefined();
		// Nor is it any fresher for that.
		expect(now?.known).toEqual(was.known);
	});
});
