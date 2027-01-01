// What one Invid has its mind on (#4059), by made-up senses: nobody and nowhere else in it.
import { describe, expect, it } from 'vitest';
import { ATTENTION, notice, settled, type Attention } from './attention';
import type { Channel, Sensed } from './evidence';

const FROM = { x: 0, z: 0 };
const spot = (
	x: number,
	z: number,
	salience = 0.5,
	age = 0,
	by: Channel[] = ['sight']
): Sensed => ({
	...{ by, salience, age },
	where: { kind: 'patch', x, z, radius: 4 }
});
const way = (sector: number, salience = 0.5, age = 0, by: Channel[] = ['sound']): Sensed => ({
	...{ by, salience, age },
	where: { kind: 'way', sector }
});
const at = (tick: number, was: Attention | undefined, ...senses: Sensed[]) =>
	notice(was, { tick, from: FROM, senses, alerted: false });
/** From tick `from` to before `to` with `senses` of each. */
function over(
	from: number,
	to: number,
	was: Attention | undefined,
	senses: (tick: number) => Sensed[] = () => []
) {
	for (let t = from; t < to; t++) was = at(t, was, ...senses(t));
	return was;
}
/** One bang at (x, z) on `tick`, seen, and dealt with a while later. */
const met = (tick: number, was?: Attention, x = 0, z = 20) =>
	over(tick + 1, tick + 5, at(tick, was, spot(x, z)));

/** Its focus over, as nothing much or not. */
const done = (a: Attention | undefined, tick: number, harmless = true) =>
	settled(a!, tick, harmless);

describe('a focus', () => {
	it('is the thing it sensed, where it perceived it and when it began', () => {
		const a = at(10, undefined, spot(0, 20, 0.6, 3));
		expect(a?.focus).toMatchObject({
			...{ family: 'seen', salience: 0.6, novel: 1, onset: 7, since: 10, last: 10 },
			...{ where: { kind: 'patch', x: 0, z: 20, radius: 4 }, asked: 0, tried: [] }
		});
	});

	it('is nothing where nothing was sensed, and nothing for what is too faint', () => {
		expect(at(1, undefined)).toBeUndefined();
		expect(at(1, undefined, spot(0, 20, 0.03))?.focus).toBeUndefined();
	});

	it('is the strongest of several, the first told of two alike', () => {
		const [a, b, c] = [spot(0, 20, 0.4), spot(40, 0, 0.6), spot(-40, 0, 0.6)];
		expect(at(1, undefined, a, b, c)?.focus?.where).toEqual(b.where);
		expect(at(1, undefined, c, b, a)?.focus?.where).toEqual(c.where);
	});

	it('is one thing however many ways it came, and one exposure', () => {
		const a = at(1, undefined, spot(0, 20, 0.6, 0, ['sight', 'flash', 'sound']));
		expect(a?.known ?? []).toHaveLength(0);
		expect(done(a!, 2).known).toMatchObject([{ family: 'seen', count: 1 }]);
	});

	it('is forgotten with no more of it for so long, and not a tick before', () => {
		const a = at(1, undefined, spot(0, 20));
		expect(over(2, 2 + ATTENTION.forget, a)?.focus).toBeDefined();
		const gone = over(2, 3 + ATTENTION.forget, a);
		expect(gone?.focus).toBeUndefined();
		expect(gone?.ended?.how ?? 'forgotten').toBe('forgotten');
	});

	it('stays while it is seen again, and is no new thing for that', () => {
		// Smoke, in sight but for a while behind something.
		const smoke = (t: number) => (t > 40 && t < 100 ? [] : [spot(0, 20, 0.5, t - 1)]);
		const a = over(1, 400, undefined, smoke);
		expect(a?.focus).toMatchObject({ onset: 1, since: 1, last: 399, novel: 1 });
	});
});

describe('two at once', () => {
	it('it keeps to the one it has for a while, then goes over to one that is so much more', () => {
		const old = spot(0, 20, 0.3);
		const more = spot(40, 0, 0.55);
		const both = (t: number) => [
			{ ...old, age: t - 1 },
			...(t > 1 ? [{ ...more, age: t - 2 }] : [])
		];
		expect(over(1, 1 + ATTENTION.dwell, undefined, both)?.focus?.where).toEqual(old.where);
		const a = over(1, 3 + ATTENTION.dwell, undefined, both);
		expect(a?.focus?.where).toEqual(more.where);
		// Both known: the one before is remembered for a double take, and no longer.
		expect(a?.before?.where).toEqual(old.where);
		expect(over(20, 21 + 2 * ATTENTION.forget, a)?.before).toBeUndefined();
	});

	it('one hardly stronger never takes its mind off, however long', () => {
		const a = over(1, 300, undefined, (t) => [
			spot(0, 20, 0.5, t - 1),
			...(t > 1 ? [spot(40, 0, 0.55, t - 2)] : [])
		]);
		expect(a?.focus).toMatchObject({ since: 1, where: { x: 0, z: 20 } });
	});

	it('something strong does at once', () => {
		const a = at(2, at(1, undefined, spot(0, 20, 0.3)), spot(40, 0, 0.9));
		expect(a?.focus).toMatchObject({ since: 2, where: { x: 40, z: 0 } });
	});

	it('never go back and forth between them', () => {
		let turns = 0;
		let a: Attention | undefined;
		for (let t = 1; t < 600; t++) {
			const was = a?.focus?.since;
			// Each the stronger in turn.
			const k = Math.floor(t / 30) % 2;
			a = at(t, a, spot(0, 20, k ? 0.3 : 0.6, t - 1), spot(40, 0, k ? 0.6 : 0.3, t - 1));
			if (a?.focus && a.focus.since !== was) turns++;
		}
		expect(turns).toBeLessThanOrEqual(2);
	});
});

describe('getting used to a thing', () => {
	const EVERY = 200;
	/** How new the `n`th of `n` bangs is, each settled as nothing much. */
	function nth(n: number, where: (k: number) => Sensed) {
		let a: Attention | undefined;
		let novel = 0;
		for (let k = 0; k < n; k++) {
			a = at(1 + k * EVERY, a, where(k));
			novel = a?.focus?.novel ?? 0;
			if (a?.focus) a = done(a, 5 + k * EVERY);
		}
		return novel;
	}

	it('goes by how often it has come to nothing at about that place', () => {
		const same = [1, 2, 3].map((n) => nth(n, () => spot(0, 20)));
		expect(same[0]).toBe(1);
		expect(same[1]).toBeLessThan(same[0]!);
		expect(same[2]).toBeLessThan(same[1]!);
		// About there is there; across the street is not, nor is another sort of thing.
		expect(nth(3, (k) => spot(k * 4, 20))).toBe(same[2]);
		expect(nth(3, (k) => spot(k * 40, 20))).toBe(1);
		expect(nth(3, (k) => (k < 2 ? spot(0, 20) : way(0)))).toBe(1);
	});

	it('wears off with quiet, all of it in the end', () => {
		const a = done(at(1, undefined, spot(0, 20)), 5);
		expect(at(2 + ATTENTION.recover / 2, a, spot(0, 20))?.focus?.novel).toBeGreaterThan(2 / 3);
		expect(at(10 + ATTENTION.recover, a, spot(0, 20))?.focus?.novel).toBe(1);
		// Never for good: bangs for ever, then quiet.
		let b: Attention | undefined;
		for (let k = 0; k < 50; k++) {
			b = at(1 + k * EVERY, b, spot(0, 20));
			if (b?.focus) b = done(b, 5 + k * EVERY);
		}
		const later = 50 * EVERY + ATTENTION.tired * ATTENTION.recover;
		expect(at(later, b, spot(0, 20))?.focus?.novel).toBe(1);
	});

	it('is no matter to one that is much stronger than ever', () => {
		let a: Attention | undefined;
		for (let k = 0; k < 3; k++) a = done(at(1 + k * EVERY, a, spot(0, 20, 0.3)), 5 + k * EVERY);
		expect(at(700, a, spot(0, 20, 0.9))?.focus?.novel).toBe(1);
	});

	it('starts over when it was not harmless', () => {
		const a = done(met(1), 6);
		const b = done(met(201, a), 206, false);
		expect(at(401, b, spot(0, 20))?.focus?.novel).toBe(1);
	});

	it('counts one thing that goes on, or goes off again at once, a single time', () => {
		// Settled, it still smokes: no news, however long.
		const smoke = (t: number) => [spot(0, 20, 0.5, t - 1)];
		const a = done(over(1, 10, undefined, smoke), 10);
		const b = over(11, 2000, a, smoke);
		expect(b?.focus).toBeUndefined();
		expect(b?.known).toMatchObject([{ count: 1, onset: 1, last: 1999 }]);
		// A gun: every 10 ticks, for ten seconds.
		const gun = (t: number) => (t % 10 ? [] : [spot(0, 20)]);
		const c = over(11, 600, done(over(1, 11, undefined, gun)!, 11), gun);
		expect(c?.focus).toBeUndefined();
		expect(c?.known).toMatchObject([{ count: 1 }]);
	});

	it('holds no more than so many things, the one it is most used to longest', () => {
		let a = done(met(1), 6);
		a = done(met(201, a), 206);
		for (let k = 1; k < 9; k++) a = done(met(201 + k * 10, a, k * 40), 206 + k * 10);
		expect(a.known).toHaveLength(ATTENTION.most);
		expect(a.known.some((n) => n.where.kind === 'patch' && n.where.x === 0)).toBe(true);
	});

	it('has a fifth thing happen again, with four it is more used to, and goes on (#4066)', () => {
		// Used to four places, each met twice...
		let a: Attention | undefined;
		for (let k = 0; k < 8; k++) a = done(at(1 + k * 70, a, spot((k % 4) * 60, 20)), 2 + k * 70);
		expect(a?.known).toHaveLength(ATTENTION.most);
		// ...it has its mind on a fifth, and before it is through with that, there it is again.
		const first = at(600, a, spot(0, -90));
		expect(first?.focus).toMatchObject({ onset: 600, novel: 1 });
		const again = at(600 + ATTENTION.episode + 1, first, spot(0, -90));
		// Met once, to no harm: as new to it as it would be with room to remember that.
		const roomy = at(600 + ATTENTION.episode + 1, at(600, undefined, spot(0, -90)), spot(0, -90));
		expect(again?.focus).toEqual(roomy?.focus);
		expect(again?.known).toHaveLength(ATTENTION.most);
	});
});

describe('no event counts twice (#4157)', () => {
	it('one an older path has answered is no focus, and nor is what is left of it to see', () => {
		const shot: Sensed = { ...spot(0, 20, 0.9, 0, ['flash', 'sound']), echo: true };
		const a = at(1, undefined, shot);
		expect(a?.focus).toBeUndefined();
		// Its smoke, tick after tick: the mark is only on the tick it went off.
		const b = over(2, 300, a, (t) => [spot(0, 20, 0.5, t - 1)]);
		expect(b?.focus).toBeUndefined();
		expect(b?.known.every((k) => k.count === 0)).toBe(true);
	});

	it('nor one that got no such mark, where the older path has it alerted', () => {
		const n = { tick: 5, from: FROM, senses: [spot(0, 20, 0.9)], alerted: true };
		const a = notice(undefined, n);
		expect(a?.focus).toBeUndefined();
		expect(over(6, 300, a, (t) => [spot(0, 20, 0.6, t - 5)])?.focus).toBeUndefined();
		// Another there, once that is over, is news.
		expect(at(400, a, spot(0, 20))?.focus).toBeDefined();
	});

	it('one heard from that way and then seen there is one', () => {
		// (0, 20) is dead ahead: sector 0.
		const a = done(at(1, undefined, way(0, 0.5, 0)), 3);
		expect(at(4, a, spot(0, 20, 0.6, 3))?.focus).toBeUndefined();
		// Off to the side, or of another time, it is another.
		expect(at(4, a, spot(40, 0, 0.6, 3))?.focus).toBeDefined();
		expect(at(200, a, spot(0, 20, 0.6, 0))?.focus).toBeDefined();
	});

	it('one told of under two names, its flash and its smoke, is one', () => {
		// Side by side on the grid, begun on one tick: one mind on it, one time it came to nothing.
		const both = (t: number) => [
			...(t === 1 ? [spot(0, 20, 0.8, 0, ['flash'])] : []),
			spot(4, 20, 0.5, t - 1)
		];
		const a = over(1, 30, undefined, both);
		expect(a?.focus).toMatchObject({ since: 1, onset: 1 });
		const b = over(31, 300, done(a, 30), both);
		expect(b?.focus).toBeUndefined();
		expect(b?.known).toMatchObject([{ count: 1 }]);
	});

	it('an alert takes its mind off everything, and it was not harmless', () => {
		const a = notice(met(1), { tick: 6, from: FROM, senses: [], alerted: true });
		expect(a?.focus).toBeUndefined();
		expect(a?.doing).toBeUndefined();
		expect(a?.known).toMatchObject([{ count: 0, onset: 1 }]);
	});
});

it('is plain data, the same from JSON at any tick, and keeps nothing that is over', () => {
	const senses = (t: number) => [
		...(t % 97 === 0 ? [spot(0, 20, 0.8)] : []),
		...(t % 61 < 20 && t < 900 ? [way(3, 0.4, t % 61)] : [])
	];
	const whole = over(1, 1500, undefined, senses);
	const half = JSON.parse(JSON.stringify(over(1, 700, undefined, senses))) as Attention;
	expect(over(700, 1500, half, senses)).toEqual(whole);
	expect(JSON.parse(JSON.stringify(whole))).toEqual(whole);
	expect(whole!.known.length).toBeGreaterThan(0);
	const all = 1500 + ATTENTION.forget + (ATTENTION.tired + 1) * ATTENTION.recover;
	expect(over(1500, all, whole)).toBeUndefined();
});
