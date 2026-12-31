import { describe, expect, it } from 'vitest';
import { estimate } from '../protocol.judge';
import { playArm, stagingsOf, TEMPERS, TOWNS_PLAYED, type Temper } from './scorecard.checks';
import {
	cardOf,
	claims,
	judge,
	parity,
	rangeOf,
	sidesOf,
	type Played,
	type Verdict
} from './scorecard.judge';
import { casesOf, CONTRASTS, KIND_NAMES, type Arm, type ContrastName } from './scorecard.plan';
import type { Encounter } from './scorecard.reduce';

const { sound, dull } = TEMPERS;
const towns = TOWNS_PLAYED;
const every = casesOf('development', towns);
const stagings = stagingsOf(every);
const kept = new Map<string, readonly Encounter[]>();
/** `arm` of one temper in every town, played once for all the tests. */
const arm = (name: Arm, temper: Temper, weights?: string): readonly Encounter[] => {
	const key = `${name} ${weights} ${JSON.stringify(temper)}`;
	const own = kept.get(key) ?? playArm(name, temper, weights ? { weights } : {});
	kept.set(key, own);
	return own;
};
const directed = () => arm('directed', dull);
const candidate = () => arm('candidate', sound);
const said = (
	name: ContrastName,
	encounters: readonly Encounter[],
	more: Partial<Played> = {}
): Verdict => judge(name, { split: 'development', towns, stagings, encounters, ...more });
const overall = (now: readonly Encounter[], was = directed()) => said('overall', [...was, ...now]);

describe('two arms of the colony side by side (#4055)', () => {
	it('is positive for a gain worth having at the same difficulty', () => {
		const v = overall(candidate());
		expect([v.outcome, v.why]).toEqual(['positive', []]);
		expect(v.gain!.delta.towns).toBe(towns.length);
		expect(v.gain!.treatment - v.gain!.control).toBeCloseTo(v.gain!.delta.mean, 9);
		expect(Object.keys(v.axes)).toHaveLength(5);
		expect(Object.keys(v.guards)).toHaveLength(6);
		expect(v.sizes.map((s) => s.total)).toEqual([1, 3, 5, 10, 16]);
	});

	it('is negative for no gain, and for one axis lost however good the rest', () => {
		expect(overall(arm('candidate', dull)).outcome).toBe('negative');
		const v = overall(arm('candidate', { ...sound, regroups: null, tires: 1 }));
		expect([v.outcome, v.why]).toEqual(['negative', ['adaptive is worse']]);
	});

	it('never lets a harder colony win, nor an easier one', () => {
		const farm = overall(arm('candidate', { ...sound, hits: 10 }));
		expect([farm.outcome, farm.why.join()]).toEqual([
			'negative',
			expect.stringContaining('severity: another difficulty')
		]);
		const soft = overall(arm('candidate', { ...sound, hits: 0 }));
		expect([soft.outcome, soft.why.join()]).toEqual([
			'negative',
			expect.stringContaining('damaged: another difficulty')
		]);
		const grip = overall(arm('candidate', { ...sound, loses: false }));
		expect(grip.why.join()).toContain('escaped: another difficulty');
	});

	it('is inconclusive where the difficulty is only unsure', () => {
		const grip = arm('candidate', { ...sound, loses: false });
		const one = candidate().map((e, k) =>
			e.case.startsWith(`${towns[0]}/getaway`) ? grip[k]! : e
		);
		const v = overall(one);
		expect([v.outcome, v.why.join()]).toEqual([
			'inconclusive',
			expect.stringContaining('escaped: maybe another difficulty')
		]);
	});

	it('rejects one that broke a rule, and draws nothing from a control that did', () => {
		const [first, ...rest] = candidate();
		const leak = { type: 'fail', t: 0, id: 1, what: 'leak' } as const;
		const bad = (e: Encounter): Encounter => ({ ...e, events: [leak, ...e.events] });
		expect(overall([bad(first!), ...rest]).outcome).toBe('rejected');
		const [was, ...others] = directed();
		expect(overall(candidate(), [bad(was!), ...others]).outcome).toBe('inconclusive');
	});
});

describe('runs that are not whole and matched show nothing (#4055)', () => {
	const short = (now: readonly Encounter[], was = directed()) => {
		const v = overall(now, was);
		expect([v.outcome, v.gain]).toEqual(['inconclusive', null]);
		return v.why.join('; ');
	};
	const swap = (more: (e: Encounter) => Partial<Encounter>, k = 0) =>
		candidate().map((e, n) => (n === k ? { ...e, ...more(e) } : e));

	it('with a run missing on either side, or a whole town', () => {
		expect(short(candidate().slice(1))).toContain(`1 of ${2 * every.length} runs missing`);
		expect(short(candidate(), directed().slice(0, -1))).toContain('1 of');
		expect(short(candidate().filter((e) => !e.case.startsWith(`${towns[3]}/`)))).toContain(
			`${every.length / towns.length} of`
		);
		expect(short(swap(() => ({ end: 'timeout' })))).toContain('the runner gave up');
	});

	it('with fewer Invid on one side, or a size left out of it', () => {
		const five = candidate().findIndex((e) => e.roster.length === 5);
		const fewer = swap((e) => ({ roster: e.roster.slice(1) }), five);
		expect(short(fewer)).toContain('its roster of 4 is not the one staged');
		expect(short(candidate().filter((e) => e.roster.length !== 16))).toContain('runs missing');
	});

	it('with another start, stream, staging, build or table', () => {
		expect(short(swap(() => ({ before: 'x' })))).toContain('did not begin alike');
		expect(short(swap(() => ({ rng: 1 })))).toContain('another random stream');
		expect(short(swap(() => ({ inputs: 'x' })))).toContain('staged otherwise');
		expect(short(swap(() => ({ weights: 'x' })))).toContain('2 tables of weights');
		expect(short(swap(() => ({ protocol: 'v1' })))).toContain('another protocol');
		const v = overall(swap(() => ({ shared: 'x' })));
		expect([v.outcome, v.why.join()]).toEqual([
			'inconclusive',
			expect.stringContaining('other shared settings')
		]);
	});

	it('with one run told twice, or told as another town’s', () => {
		expect(short([...candidate(), candidate()[0]!])).toContain('there are two of it');
		const other = candidate().findIndex((e) => e.case.startsWith(`${towns[1]}/`));
		const { digest } = candidate()[0]!;
		expect(short(swap(() => ({ digest, again: digest }), other))).toContain('the same run as');
	});

	it('in too few towns, one twice, or a run nobody planned', () => {
		const few = towns.slice(0, 7);
		const own = [...directed(), ...candidate()].filter((e) => few.includes(e.case.split('/')[0]!));
		const v = said('overall', own, { towns: few });
		expect([v.outcome, v.why.join()]).toEqual([
			'inconclusive',
			expect.stringContaining('7 towns, not 8')
		]);
		const twice = said('overall', own, { towns: [...few, few[0]!] });
		expect(twice.why.join()).toContain('a town twice');
		const more = said('overall', [...directed(), ...candidate(), ...arm('candidate', sound)], {
			towns: few
		});
		expect(more.why.join()).toContain('nobody planned it');
	});

	it('or with next to none of them made twice', () => {
		const once = candidate().map((e) => ({ ...e, again: null }));
		const v = overall(once);
		expect([v.outcome, v.why]).toEqual([
			'inconclusive',
			['candidate: too few of its runs made twice']
		]);
		const some = once.map((e, k) => (k % 16 ? e : { ...e, again: e.digest }));
		expect(overall(some).outcome).toBe('positive');
	});

	it('nor on a protected split without its manifest', () => {
		const v = said('overall', [], { split: 'validation', towns: ['v2-validation-01'] });
		expect([v.outcome, v.why.join()]).toEqual([
			'inconclusive',
			expect.stringContaining('no manifest')
		]);
	});
});

describe('which difference may be put down to what (#4055)', () => {
	const muted = () => arm('socialMuted', sound);

	it('shows word passing between Scouts against the same Scouts muted', () => {
		const v = said('social', [...candidate(), ...muted()]);
		expect([v.outcome, v.cause]).toEqual(['positive', true]);
		expect(v.gain!.control).toBe(0);
		// Nobody follows anybody: nothing to show, though the runs are whole.
		const deaf = { ...sound, follows: false };
		const none = said('social', [...arm('candidate', deaf), ...arm('socialMuted', deaf)]);
		expect(none.outcome).toBe('negative');
	});

	it('does not take a Soldier swapped in for a Soldier muted', () => {
		const orders = said('orders', [...candidate(), ...arm('orderMuted', sound)]);
		expect(orders.cause).toBe(true);
		// The muted one's Soldier has to be there.
		const bodiless = arm('orderMuted', sound).map((e) => ({
			...e,
			roster: e.roster.filter((r) => r.role === 'scout')
		}));
		expect(said('orders', [...candidate(), ...bodiless]).why.join()).toContain(
			'not the one staged'
		);

		const { control, treatment } = sidesOf('replacement', 'development', towns);
		expect(control.every((c) => c.leaders === 0 && c.total === 5)).toBe(true);
		expect(treatment.every((c) => c.leaders === 1 && c.total === 5)).toBe(true);
		const both = [...control, ...treatment];
		const swap = CONTRASTS.replacement.swap!;
		const runs = playArm('candidate', sound, {
			sizes: [swap.control, swap.treatment],
			kinds: CONTRASTS.replacement.kinds!
		});
		const v = said('replacement', runs, { stagings: stagingsOf(both) });
		expect([v.outcome, v.cause]).toEqual(['described', false]);
		expect(v.gain).not.toBeNull();
	});

	it('says learned only for a table that beats the hand’s as well as what ships', () => {
		const mid: Temper = { ...sound, latency: 1600 };
		const reference = arm('reference', mid);
		const same = arm('candidate', mid, 'reference');
		const run = (now: readonly Encounter[], mute: readonly Encounter[]) => ({
			overall: said('overall', [...directed(), ...now]),
			learning: said('learning', [...reference, ...now]),
			social: said('social', [...now, ...mute])
		});
		const found = claims(run(candidate(), muted()));
		expect(found).toEqual({ better: true, learned: true, social: true, proposes: false });
		// The hand's own table put forward: better than what ships, and nothing was learned.
		const hand = claims(run(same, arm('socialMuted', mid, 'reference')));
		expect(hand).toMatchObject({ better: true, learned: false, social: true });
		const { overall: o, learning, social } = run(candidate(), muted());
		expect(
			claims({
				overall: { ...o, split: 'final' },
				learning: { ...learning, split: 'final' },
				social: { ...social, split: 'final' }
			}).proposes
		).toBe(true);
		expect(() => claims({ overall: o, learning, social: o })).toThrow('given for social');
	});

	it('finds an arm that differs where it cannot', () => {
		const list = [...candidate(), ...muted(), ...arm('orderMuted', sound)];
		expect(parity(every, list)).toEqual([]);
		const at = list.findIndex((e) => e.arm === 'socialMuted' && e.roster.length === 1);
		const odd = list.map((e, k) => (k === at ? { ...e, digest: 'x' } : e));
		expect(parity(every, odd).length).toBeGreaterThan(0);
	});

	it('reports past the live cap without its counting', () => {
		const past = casesOf('development', towns.slice(0, 1), 'stress', ['notice']);
		const more = playArm('candidate', TEMPERS.freeze, {
			towns: towns.slice(0, 1),
			sizes: 'stress',
			kinds: ['notice']
		});
		expect(overall([...candidate(), ...more])).toEqual(overall(candidate()));
		expect(cardOf('candidate', past, stagingsOf(past), more).composite).toBe(0);
	});
});

describe('the range over towns (#4055)', () => {
	const of = (...list: number[]) => new Map(list.map((d, k) => [towns[k]!, d]));

	it('is the same every time and in any order, and takes a town as one sample', () => {
		const a = of(0.02, 0.05, -0.01, 0.08, 0.04, 0.03, 0.06, 0);
		expect(rangeOf(a)).toEqual(rangeOf(a));
		expect(rangeOf(new Map([...a].reverse()))).toEqual(rangeOf(a));
		const mixed = [...candidate(), ...directed()].reverse();
		expect(said('overall', mixed)).toEqual(overall(candidate()));
		expect(overall(candidate()).gain!.delta.towns).toBe(8);
		expect(KIND_NAMES.length).toBeGreaterThan(1);
	});

	it('is never narrower than v1’s, and is no range at all for one town', () => {
		for (const list of [
			[0, 0.1, 0.2, 0.3],
			[0, 0, 0, 0, 0, 0, 0, 1]
		]) {
			const [r, t] = [rangeOf(of(...list)), estimate(list)];
			expect(r.low).toBeLessThanOrEqual(t.low);
			expect(r.high).toBeGreaterThanOrEqual(t.high);
		}
		expect(rangeOf(of(0.5)).low).toBe(-Infinity);
	});
});
