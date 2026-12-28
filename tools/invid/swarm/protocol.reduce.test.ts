import { describe, expect, it } from 'vitest';
import { casesOf, NUMBERS, type Case } from './protocol';
import { utility } from './protocol.judge';
import { encounter, eventsOf, sorted, type Way } from './protocol.checks';
import { reduce, type Encounter, type Event, type Measures, type Sample } from './protocol.reduce';

const caseOf = (total: number, leaders: 0 | 1 = 0, kind = 'pursuit'): Case =>
	casesOf('development', ['development-01'], [{ total, leaders }]).find((c) => c.kind === kind)!;
const good = (c: Case, e: Encounter): Measures => {
	const { faults, measures } = reduce(c, e);
	expect(faults).toEqual([]);
	return measures!;
};
const faults = (c: Case, e: Encounter) => reduce(c, e).faults.join('; ');
const END = NUMBERS.horizonMs;
const [solo, five] = [caseOf(1), caseOf(5)];
const contact = (t: number, id = 0, more = {}): Event => ({
	...{ type: 'contact', t, id, sees: true, off: 2.5, bearing: 0, route: 'a', ordered: false },
	...more
});
/** One Scout whose every second is `of(k)`. */
const each = (of: (k: number) => Partial<Sample>, more: readonly Event[] = []) => {
	const samples = Array.from({ length: END / 1000 }, (_, k): Sample => {
		const base = { type: 'sample', t: k * 1000, ms: 1000, id: 0, act: 'none' } as const;
		return { ...base, ...of(k) };
	});
	return good(solo, encounter(solo, 'B', undefined, { events: sorted([...samples, ...more]) }));
};

describe("an encounter's measures (#3499)", () => {
	it('counts first contact, how many made one, and the time that was not productive', () => {
		const m = good(
			five,
			encounter(five, 'B', (id) => (id < 2 ? { contactAt: 30_000 } : {}))
		);
		expect(m.firstMs).toBe(30_000);
		expect(m.many).toBeCloseTo(0.4);
		expect(m.scouts).toBe(5);
		expect(m.unproductiveMs).toBeGreaterThan(0);
		expect(m.unproductiveMs).toBeLessThan(5 * END);
	});

	it('holds a miss at the horizon', () => {
		const m = good(
			solo,
			encounter(solo, 'B', () => ({}))
		);
		expect([m.contact, m.firstMs, m.terms.soon]).toEqual([false, END, 0]);
	});

	it('pays nothing for standing still, whatever it is called', () => {
		for (const act of ['none', 'look', 'tend', 'move', 'claw'] as const)
			expect(utility(each(() => ({ act, goal: 'here', left: 10 }))), act).toBe(0);
		// ...nor for a new thing to look at every second.
		expect(utility(each((k) => ({ act: 'look', goal: `place ${k}` })))).toBe(0);
		// A call is worth one wait.
		const { called } = { called: each(() => ({ act: 'called' })) };
		expect(called.unproductiveMs).toBe(END - NUMBERS.productive.calledMs);
	});

	it('pays nothing for going to and fro, or for changing its mind', () => {
		const fro = each((k) => ({ act: 'move', goal: 'a', left: 20 + 5 * (k % 2) }));
		expect(fro.terms.productive).toBeLessThan(0.05);
		const minds = each((k) => ({ act: 'move', goal: k % 2 ? 'a' : 'b', left: 20 }));
		expect(minds.terms.productive).toBe(0);
		const fresh = each((k) => ({ act: 'move', goal: `place ${k}`, left: 20 }));
		expect(fresh.terms.productive).toBe(0);
	});

	it('pays for keeping after a quarry that gets away, by its own walking', () => {
		const after = each((k) => ({ act: 'move', goal: 'quarry', left: 30 + 3 * k, fled: 9 * k }));
		expect(after.terms.productive).toBeGreaterThan(0.95);
		// It stands, and the quarry walks up to it: none of that is its doing.
		const comes = each((k) => ({ act: 'move', goal: 'quarry', left: 90 - k, fled: -k }));
		expect(comes.terms.productive).toBe(0);
	});

	it('pays nothing for dying early', () => {
		const way: Way = { contactAt: 20_000 };
		const lives = good(
			solo,
			encounter(solo, 'B', () => way)
		);
		const dies = good(
			solo,
			encounter(solo, 'B', () => ({ ...way, downAt: 22_000 }))
		);
		expect(dies.unproductiveMs).toBeGreaterThan(lives.unproductiveMs);
		expect(utility(dies)).toBeLessThan(utility(lives));
		// All of them down ends it sooner, and the rest of the time still counts against them.
		const none = good(
			solo,
			encounter(solo, 'B', undefined, {
				...{ end: 'cleared', endMs: 5000, events: eventsOf(0, { downAt: 5000 }) }
			})
		);
		expect(none.unproductiveMs).toBeGreaterThan(END - 5000);
		expect(none.firstMs).toBe(END);
		// Nor does it shrink the share that made contact.
		const four = (id: number) => (id ? { downAt: 1000 } : way);
		expect(good(five, encounter(five, 'B', four)).many).toBeCloseTo(0.2);
	});

	it('pays for no contact but the first, and calls spam a fault', () => {
		const once = each(() => ({}), [contact(10_000)]);
		const often = each(
			() => ({}),
			Array.from({ length: 20 }, (_, k) => contact(10_000 + 2000 * k))
		);
		expect([often.many, often.firstMs]).toEqual([once.many, once.firstMs]);
		expect(utility(often)).toBe(utility(once));
		const spam = [contact(10_000), contact(10_100)];
		expect(faults(solo, encounter(solo, 'B', undefined, { events: spam }))).toContain('claw');
	});

	it('takes no Invid twice', () => {
		const e = encounter(five, 'B');
		const roster = [...e.roster.slice(0, 4), e.roster[0]!];
		expect(faults(five, { ...e, roster })).toContain('twice');
		expect(faults(five, { ...e, roster: e.roster.slice(0, 4) })).toContain('4 Invid');
		const twice = sorted([...e.events, ...eventsOf(0, {})]);
		expect(faults(five, { ...e, events: twice })).toContain('two at once');
		expect(faults(five, { ...e, events: [contact(1000, 9)] })).toContain('nobody');
	});

	it('takes no contact it did not see, could not reach, or had no way to', () => {
		const with1 = (more: object) =>
			encounter(solo, 'B', undefined, { events: [contact(1, 0, more)] });
		expect(faults(solo, with1({ sees: false }))).toContain('did not see');
		expect(faults(solo, with1({ off: 9 }))).toContain('out of reach');
		const shut = caseOf(1, 0, 'sealed');
		expect(faults(shut, encounter(shut, 'B'))).toContain('no way there');
	});

	it('takes no leak, illegal act, deed of the dead, or run that differs from its replay', () => {
		const e = encounter(solo, 'B');
		const and = (v: Event) => ({ ...e, events: sorted([...e.events, v]) });
		expect(faults(solo, and({ type: 'leak', t: 5, id: 0, what: 'knew' }))).toContain('knew');
		expect(faults(solo, and({ type: 'illegal', t: 5, id: 0, what: 'jumped' }))).toContain('jumped');
		expect(faults(solo, and({ type: 'down', t: 5, id: 0 }))).toContain('it was down');
		expect(faults(solo, and({ type: 'hurt', t: 5, id: 0, amount: NaN }))).toContain('number');
		expect(faults(solo, { ...e, again: 'other' })).toContain('not deterministic');
		expect(faults(solo, { ...e, protocol: 'old' })).toContain('another protocol');
		expect(reduce(solo, { ...e, end: 'timeout' }).measures).toBeNull();
	});

	it('counts a Soldier apart from the Scouts', () => {
		const led = caseOf(5, 1);
		const e = encounter(led, 'C', () => ({}));
		const m = good(led, { ...e, events: sorted([...e.events, contact(10_000, 0)]) });
		expect([m.scouts, m.leaders, m.leaderContacts]).toEqual([4, 1, 1]);
		expect([m.many, m.contact]).toEqual([0, false]);
	});

	it('reports approach, routes, lures and harm without scoring them', () => {
		const e = encounter(five, 'B', () => ({ contactAt: 30_000 }));
		const more: Event[] = [
			{ type: 'lured', t: 1000, id: 0 },
			{ type: 'recovered', t: 5000, id: 0 },
			{ type: 'hurt', t: 31_000, id: 1, amount: 3 }
		];
		const [plain, m] = [
			good(five, e),
			good(five, { ...e, events: sorted([...e.events, ...more]) })
		];
		expect([m.drawn, m.recoveryMs, m.hurt, m.routes]).toEqual([0.2, 4000, 3, 2]);
		expect(m.spread).toBeGreaterThan(0.5);
		expect(utility(m)).toBe(utility(plain));
		const same = e.events.map((v) => (v.type === 'contact' ? { ...v, bearing: 1, route: 'a' } : v));
		const oneSide = good(five, { ...e, events: same });
		expect(oneSide.spread).toBeCloseTo(0);
		expect(utility(oneSide)).toBe(utility(plain));
	});
});
