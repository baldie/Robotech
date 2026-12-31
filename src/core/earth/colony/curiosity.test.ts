// The Scout's new choice (#4059): what it could do, what it would rather, and when it is done.
import { describe, expect, it } from 'vitest';
import { NO_NEIGHBORS, type NeighborView } from '../neighbors';
import { apart, townOf } from '../scout.checks';
import { SCOUT, scoutAt, type Scout } from '../scout';
import { STEP_MS } from '../../loop';
import { ACTS, bearingTo, type Act, type Attention, type Focus } from './attention';
import {
	CARES,
	CURIOUS,
	CURIOUS_RANGES,
	CURIOUS_REFERENCE,
	goOn,
	optionsFor,
	pickAct,
	readCurious,
	worthOf,
	type Curious
} from './curiosity';
import { expressionOf, MOOD_TICKS } from './expression';

const { world, ground } = townOf(5);
const W = CURIOUS_REFERENCE.weights;
const NONE = Object.fromEntries(CARES.map((c) => [c, 0])) as unknown as Curious;
/** On the main street, looking down it. */
const STREET = { x: -120, z: 0 };
const scout = scoutAt(world, STREET, Math.PI / 2);
const TICK = 100;
const seen = (ahead: number, more: Partial<Focus> = {}): Focus => ({
	...{ family: 'seen', salience: 0.6, novel: 1, onset: TICK, since: TICK, last: TICK },
	...{ asked: 0, tried: [] },
	where: { kind: 'patch', x: STREET.x + ahead, z: 0, radius: 4 },
	...more
});
const heard: Focus = { ...seen(0), family: 'heard', where: { kind: 'way', sector: 4 } };
const all = (f: Focus, s: Scout = scout, tick = TICK, view: NeighborView = NO_NEIGHBORS) =>
	optionsFor(s, f, ground, tick, view);
const can = (f: Focus, s?: Scout) =>
	all(f, s)
		.filter((o) => o.feasible)
		.map((o) => o.does);
const picks = (f: Focus, w: Curious = W, s?: Scout) => pickAct(w, all(f, s))?.does ?? null;

describe('what it could do', () => {
	it('is always one of each, and carrying on whatever else', () => {
		for (const f of [seen(30), heard, seen(500)]) {
			expect(all(f).map((o) => o.does)).toEqual(ACTS);
			expect(can(f)).toContain('carry on');
		}
	});

	it('goes to see only a place it has perceived, never a direction alone', () => {
		expect(can(seen(30))).toEqual(['carry on', 'glance', 'inspect']);
		expect(can(heard)).toEqual(['carry on', 'glance']);
	});

	it('goes to where it can stand, short of the thing, by its own ground', () => {
		const { to } = all(seen(30)).find((o) => o.does === 'inspect')!;
		expect(apart(ground.free(to!), to!)).toBeLessThan(1e-6);
		expect(apart(to!, { x: STREET.x + 30, z: 0 })).toBeGreaterThan(CURIOUS.off - 0.5);
		expect(apart(to!, STREET)).toBeLessThan(30);
	});

	it('goes neither too far, nor off a roof, nor to what it has been to', () => {
		expect(can(seen(CURIOUS.furthest + 10))).toEqual(['carry on', 'glance']);
		expect(can(seen(30), { ...scout, roof: 0 })).toEqual(['carry on', 'glance']);
		expect(can(seen(30, { tried: ['glance', 'inspect'] }))).toEqual(['carry on']);
	});

	it('draws off only from what is close, and away from it', () => {
		expect(can(seen(8))).toContain('withdraw');
		const { to } = all(seen(8)).find((o) => o.does === 'withdraw')!;
		expect(apart(to!, { x: STREET.x + 8, z: 0 })).toBeGreaterThan(8 + CURIOUS.away / 2);
	});

	it('says why it cannot', () => {
		for (const o of all(heard)) expect(!!o.why).toBe(!o.feasible);
	});
});

describe('what it would rather, by the reference', () => {
	it('looks first, then goes to see what is still there', () => {
		expect(picks(seen(30))).toBe('glance');
		expect(picks(seen(30, { tried: ['glance'] }))).toBe('inspect');
	});

	it('leaves alone what it is used to, and a faint thing while it tends a plant', () => {
		expect(picks(seen(30, { novel: 0 }))).toBe('carry on');
		const tends = { ...scout, mind: { ...scout.mind, tends: true as const } };
		expect(picks(seen(30, { salience: 0.3 }))).toBe('glance');
		expect(picks(seen(30, { salience: 0.3 }), W, tends)).toBe('carry on');
		expect(picks(seen(30, { salience: 0.8 }), W, tends)).toBe('glance');
	});

	it('draws off from something strong right by it', () => {
		expect(picks(seen(5, { salience: 0.95 }))).toBe('withdraw');
	});
});

describe('each weight', () => {
	it.each([
		['glance', 'glance', heard],
		['probe', 'inspect', seen(30)],
		['alarm', 'withdraw', seen(8)],
		['habit', 'carry on', seen(30)]
	] as const)('%s alone has it %s', (care, act, focus) => {
		expect(picks(focus, { ...NONE, [care]: 1 })).toBe(act);
	});

	it('stretch keeps it from going so far, and company has it go where others go', () => {
		const w = { ...NONE, probe: 0.5, habit: 0.5 };
		expect(picks(seen(50, { salience: 0.8 }), w)).toBe('inspect');
		expect(picks(seen(50, { salience: 0.8 }), { ...w, stretch: 1 })).toBe('carry on');
		const others = (ahead: number): NeighborView => ({
			neighbors: [{ separation: 0, bearing: 0.5, moving: { ahead, right: 0 } }],
			density: 0.25
		});
		const f = seen(30, { salience: 0.45 });
		const by = (company: number, ahead: number) =>
			pickAct({ ...w, company }, all(f, scout, TICK, others(ahead)))?.does;
		expect([by(0, 1), by(2, 1), by(2, -1)]).toEqual(['carry on', 'inspect', 'carry on']);
	});

	it('is worth its cue and no more, whatever the others are', () => {
		for (const o of all(seen(8)))
			expect(worthOf(W, o)).toBeCloseTo(CARES.reduce((n, c) => n + W[c] * (o.cues[c] ?? 0), 0));
	});
});

describe('a table', () => {
	const { weights } = CURIOUS_REFERENCE;
	it('is read whole or not at all', () => {
		const read = readCurious(JSON.parse(JSON.stringify(CURIOUS_REFERENCE)));
		expect(read).toEqual({ ok: true, table: CURIOUS_REFERENCE });
		const bad: [unknown, string][] = [
			[null, 'record'],
			[{ ...CURIOUS_REFERENCE, more: 1 }, 'more'],
			[{ ...CURIOUS_REFERENCE, version: 9 }, 'version'],
			[{ ...CURIOUS_REFERENCE, weights: { ...weights, glance: -0.1 } }, 'glance'],
			[{ ...CURIOUS_REFERENCE, weights: { ...weights, alarm: 2.1 } }, 'alarm'],
			[{ ...CURIOUS_REFERENCE, weights: { ...weights, habit: NaN } }, 'habit'],
			[{ ...CURIOUS_REFERENCE, weights: { glance: 1 } }, 'probe']
		];
		for (const [raw, why] of bad) {
			const out = readCurious(raw);
			expect(out.ok ? '' : out.why).toContain(why);
		}
		for (const c of CARES) expect(weights[c]).toBeLessThanOrEqual(CURIOUS_RANGES[c].most);
	});
});

describe('seeing it through', () => {
	const doing = (does: Exclude<Act, 'carry on'>, focus = seen(30)): Attention => ({
		...{ focus, known: [], doing: { does, since: TICK } },
		...(does === 'glance' ? {} : { doing: { does, since: TICK, to: { x: STREET.x + 26, z: 0 } } })
	});
	/** `a` until it has ended, `s` where `path` says: how, and after how many ticks. */
	function until(a: Attention, path: (n: number) => Scout) {
		for (let n = 1; n < 2000; n++) {
			a = goOn(a, path(n), TICK + n);
			if (!a.doing) return { how: a.ended?.how, n, a };
		}
		return { how: undefined, n: Infinity, a };
	}
	const stood = () => scout;
	const walking = (n: number): Scout => {
		const x = Math.min(STREET.x + (SCOUT.speed.rounds * STEP_MS * n) / 1000, STREET.x + 26);
		return { ...scout, position: { x, y: 0, z: 0 } };
	};

	it('a look is over after so long, and is not done again', () => {
		const { how, n, a } = until(doing('glance'), stood);
		expect([how, n]).toEqual(['done', CURIOUS.glance]);
		expect(a.focus?.tried).toEqual(['glance']);
	});

	it('it gets there, looks it over, and has dealt with it', () => {
		const { how, n, a } = until(doing('inspect'), walking);
		expect(how).toBe('done');
		expect(n).toBeGreaterThan(CURIOUS.stands + 200);
		expect(a.focus).toBeUndefined();
		expect(a.known).toMatchObject([{ count: 1 }]);
	});

	it('it gives up where it gets no nearer, and thinks again without that', () => {
		const { how, n, a } = until(doing('inspect'), stood);
		expect([how, n]).toEqual(['failed', CURIOUS.noNearer + 1]);
		expect(a.focus?.tried).toEqual(['inspect']);
	});
});

describe('what it shows', () => {
	const shown = (attention: Attention | undefined, tick = TICK, more: Partial<Scout> = {}) =>
		expressionOf({ ...scout, ...more, ...(attention ? { attention } : {}) }, tick);
	const focus = seen(30);

	it('is what is on its mind, and which way that is', () => {
		expect(shown(undefined)).toMatchObject({ mood: 'quiet' });
		const east = Math.PI / 2;
		// Seen still; with no more of it, it is less sure by the tick.
		const uncertain = shown({ focus: { ...focus, last: TICK + 5 }, known: [] }, TICK + 5)!;
		expect(shown({ focus, known: [] }, TICK + 60)?.confidence).toBeCloseTo(0.3);
		expect(uncertain).toMatchObject({ mood: 'uncertain', since: 5, confidence: 0.6 });
		expect(uncertain.bearing).toBeCloseTo(east);
		expect(bearingTo(STREET, heard.where)).toBeCloseTo(east);
		const going = { does: 'inspect', since: TICK, to: STREET } as const;
		expect(shown({ focus, known: [], doing: going })?.mood).toBe('inspecting');
		expect(shown({ focus, known: [], doing: { ...going, does: 'withdraw' } })?.mood).toBe('wary');
	});

	it('starts at something strong, and settles', () => {
		const strong = { focus: seen(30, { salience: 0.9 }), known: [] };
		expect(shown(strong)?.mood).toBe('startled');
		expect(shown(strong, TICK + MOOD_TICKS.startled)?.mood).toBe('uncertain');
	});

	it('looks from one to the other only where it knows both', () => {
		const before = { where: { kind: 'way', sector: 0 }, until: TICK + 50 } as const;
		const both = shown({ focus, known: [], before });
		expect(both).toMatchObject({ mood: 'torn' });
		expect(both?.other).toBeCloseTo(0);
		expect(shown({ focus, known: [], before }, TICK + 50)?.mood).toBe('uncertain');
	});

	it('is at a loss for a while when it lost it or could not get there, and not when it was through', () => {
		const ended = (how: 'done' | 'forgotten' | 'failed') => ({
			...{ known: [], ended: { how, at: TICK } }
		});
		expect(shown(ended('forgotten'))?.mood).toBe('lost');
		expect(shown(ended('failed'))?.mood).toBe('lost');
		expect(shown(ended('done'))?.mood).toBe('quiet');
		expect(shown(ended('forgotten'), TICK + MOOD_TICKS.lost)?.mood).toBe('quiet');
	});

	it('is nothing where a pose of the game has it, and changes nothing', () => {
		const a: Attention = { focus, known: [] };
		const { alert } = scout;
		const at = { x: 0, y: 0, z: 0 };
		expect(shown(a, TICK, { alert: { ...alert, state: 'heard', at } })).toBeNull();
		expect(shown(a, TICK, { claw: { phase: 'rest', ms: 0 } })).toBeNull();
		expect(shown(a, TICK, { health: { max: 1, left: 0 } })).toBeNull();
		const s = Object.freeze({ ...scout, attention: Object.freeze(a) });
		const was = JSON.stringify(s);
		expressionOf(s, TICK);
		expect(JSON.stringify(s)).toBe(was);
	});
});
