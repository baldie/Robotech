/** Whom an Intruder goes for in a world of several players (#3031; multiplayer spec section 7.5). */
import { describe, expect, it } from 'vitest';
import { createHealth } from '../combat/damage';
import { createAlert, type Alert } from '../guide/alert';
import type { Lead } from '../guide/lead';
import type { Quarry, Roam } from '../guide/roam';
import { STEP_MS } from '../loop';
import { createBoss } from './bossMoves';
import { chosen, harmedBy, ranked, TARGETS, type Prey, type Weighed } from './targets';

const AT = { x: 0, y: 0, z: 0 };
const alert = (state: Alert['state'], sees = false): Alert => ({
	...createAlert(),
	state,
	sees,
	at: state === 'unaware' ? null : AT
});
const seen = alert('spotted', true);
const lost = alert('spotted');
const heard = alert('heard');
const none = alert('unaware');

const at = (id: string, metres: number, know: Alert, afoot = false): Weighed => ({
	id,
	metres,
	afoot,
	alert: know
});
const NOBODY = { after: null, blindMs: TARGETS.blindMs };
const AFTER_BEN = { after: 'ben', blindMs: 0 };

describe('the choice (#3031)', () => {
	it.each<[string, readonly Weighed[], { after: string | null; blindMs: number }, string]>([
		['seen beats heard, however far', [at('ada', 50, heard), at('ben', 600, seen)], NOBODY, 'ben'],
		['heard beats nothing known', [at('ada', 50, none), at('ben', 600, heard)], NOBODY, 'ben'],
		['near beats far', [at('ada', 300, seen), at('ben', 200, seen)], NOBODY, 'ben'],
		[
			'a pilot close by beats a nearer machine',
			[at('ada', 15, seen), at('ben', 50, seen, true)],
			NOBODY,
			'ben'
		],
		[
			'the one it is after, of two about as near',
			[at('ada', 200, seen), at('ben', 200 + TARGETS.keep - 5, seen)],
			AFTER_BEN,
			'ben'
		],
		[
			'the one it is after, gone behind a corner this moment',
			[at('ada', 200, seen), at('ben', 200, lost)],
			{ ...AFTER_BEN, blindMs: TARGETS.blindMs - 100 },
			'ben'
		]
	])('%s', (_, known, hunt, first) => {
		expect(ranked(known, hunt)[0]!.id).toBe(first);
		expect(ranked([...known].reverse(), hunt)[0]!.id).toBe(first);
	});

	it('the bonus is no more than that: nearer by more, or long out of sight, and it turns', () => {
		const first = (known: readonly Weighed[], blindMs: number) =>
			ranked(known, { after: 'ben', blindMs })[0]!.id;
		expect([
			first([at('ben', 200 + TARGETS.keep + 5, seen), at('ada', 200, seen)], 0),
			first([at('ben', 200, lost), at('ada', 200, seen)], TARGETS.blindMs)
		]).toEqual(['ada', 'ada']);
	});
});

const foe = (id: number, over: Partial<Lead> = {}): Lead => ({
	id,
	travelled: 0,
	position: { x: id * 2, y: 13, z: 0 },
	before: AT,
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	moving: false,
	health: createHealth('leader'),
	role: 'tactical',
	roam: { alert: createAlert(), left: 0, actionMs: 9000 } as unknown as Roam,
	...over
});
const machine = (x: number): Quarry => ({
	position: { x, y: 9, z: 0 },
	afoot: false,
	forward: null
});
const people = (where: Readonly<Record<string, number>>): Prey[] =>
	Object.entries(where).map(([id, x]) => ({ id, quarry: machine(x) }));

/** `foes` stepped `ticks` on, `eyes` what each makes of a player; its own mind's look at the one it is after with it. */
function go(
	foes: readonly (Lead | null)[],
	prey: readonly Prey[],
	eyes: (id: string, slot: number) => Alert,
	ticks = 30,
	from = 0
) {
	const who = (q: Quarry) => prey.find((p) => p.quarry === q)!.id;
	for (let t = 0; t < ticks; t++) {
		foes = chosen(foes, {
			prey,
			clock: from + t * STEP_MS,
			dtMs: STEP_MS,
			sense: (_, slot, q) => eyes(who(q), slot)
		});
		foes = foes.map((f, k) =>
			f?.hunt?.after ? { ...f, roam: { ...f.roam!, alert: eyes(f.hunt.after, k) } } : f
		);
	}
	return foes;
}
const after = (foes: readonly (Lead | null)[]) => foes.map((f) => f?.hunt?.after);
const sees = () => seen;

describe('what a foe keeps in mind (#3031)', () => {
	it('four players at the most, of eight: the nearest, and those it hears', () => {
		const eight = people({ a: 700, b: 100, c: 650, d: 200, e: 600, f: 300, g: 550, h: 610 });
		const loud = eight.map((p) =>
			p.id === 'h' ? { ...p, quarry: { ...p.quarry, noise: [{ at: AT, reach: 700 }] } } : p
		);
		const [one] = go([foe(1)], loud, () => none);
		const known = [one!.hunt?.after, ...Object.keys(one!.hunt?.minds ?? {})];
		expect(known.sort()).toEqual(['b', 'd', 'f', 'h']);
	});

	it('turning to another, it takes what it knew of them, and keeps what it knew of the first', () => {
		const two = people({ ada: 100, ben: 300 });
		const was = go([foe(1)], two, (id) => (id === 'ada' ? heard : none));
		expect(after(was)).toEqual(['ada']);
		const [now] = go(was, two, (id) => (id === 'ada' ? heard : seen));
		expect(now!.hunt!.after).toBe('ben');
		expect(now!.roam!.alert).toEqual(seen);
		expect(now!.hunt!.minds).toEqual({ ada: heard });
	});

	it('one who is gone is forgotten, and with nobody left it is after nobody', () => {
		const was = go([foe(1)], people({ ada: 100, ben: 300 }), sees);
		expect(after(was)).toEqual(['ada']);
		const left = go(was, people({ ben: 300 }), sees);
		expect(after(left)).toEqual(['ben']);
		expect(left[0]!.hunt!.minds).toEqual({});
		const alone = go(left, [], sees);
		expect(after(alone)).toEqual([null]);
		expect(alone[0]!.roam!.alert!.state).toBe('unaware');
	});
});

describe('the wave spreads out (#3031)', () => {
	const five = Array.from({ length: 5 }, (_, k) => foe(k + 1));
	const count = (foes: readonly (Lead | null)[], id: string) =>
		after(foes).filter((a) => a === id).length;

	it('no more than half of it on one player while another is in sight', () => {
		const foes = go(five, people({ ada: 200, ben: 500 }), sees);
		expect([count(foes, 'ada'), count(foes, 'ben')]).toEqual([3, 2]);
		// ...and somebody walking in draws no more than their share, however near.
		const three = go(foes, people({ ada: 200, ben: 500, cat: 20 }), sees, 60, 1000);
		expect(count(three, 'cat')).toBe(3);
	});

	it('all of it on the only one any of them sees', () => {
		const foes = go(five, people({ ada: 60, ben: 500 }), (id) => (id === 'ben' ? seen : none));
		expect(count(foes, 'ben')).toBe(5);
	});
});

describe('found by the review of #3143', () => {
	it('one of two foes spread on to the further player stays on them while they blink out of sight', () => {
		const two = people({ ada: 60, ben: 300 });
		let foes = go([foe(1), foe(2)], two, sees);
		const was = after(foes);
		expect([...was].sort()).toEqual(['ada', 'ben']);
		// Ben is hidden for 0.2 s of every 2 s.
		for (let t = 30; t < 600; t++) {
			const hidden = t % 120 < 12;
			foes = go(foes, two, (id) => (id === 'ben' && hidden ? lost : seen), 1, t * STEP_MS);
			expect(after(foes), `tick ${t}`).toEqual(was);
		}
	});

	it('a boss whose target is gone gives the next one a lock of their own, and none of the last one’s swarm', () => {
		const two = people({ ada: 100, ben: 300 });
		const [was] = go([foe(1, { role: 'boss' })], two, sees);
		expect(after([was!])).toEqual(['ada']);
		const turnedWith = (over: object) =>
			go([{ ...was!, boss: { ...createBoss(1), ...over } }], people({ ben: 300 }), sees, 1)[0]!;
		const locking = turnedWith({ bay: 'lock', bayMs: 50, locks: 1, lockedAt: AT });
		expect(locking.hunt!.after).toBe('ben');
		expect(locking.boss).toMatchObject({ bay: 'loaded', bayMs: 0, locks: 1 });
		const leaving = turnedWith({ bay: 'away', bayMs: 400, queue: 7, locks: 1, lockedAt: AT });
		expect(leaving.boss).toMatchObject({ bay: 'away', queue: 0 });
	});
});

describe('shot by somebody else (#3031)', () => {
	const two = people({ ada: 100, ben: 300 });
	const from = two[1]!.quarry.position;
	const hit = (f: Lead, amount: number, clock: number) => harmedBy(f, 'ben', amount, clock, from);
	const big = createHealth('leader').max * TARGETS.harm;

	it('turns on them at once, and stays on them a while', () => {
		const [was] = go([foe(1)], two, sees);
		const turned = go([hit(was!, big, 500)], two, (id) => (id === 'ada' ? seen : heard), 1, 500);
		expect(after(turned)).toEqual(['ben']);
		const eyes = (id: string) => (id === 'ada' ? seen : heard);
		const still = Math.floor(TARGETS.turnMs / STEP_MS) - 5;
		expect(after(go(turned, two, eyes, still, 520))).toEqual(['ben']);
		expect(after(go(turned, two, eyes, still + 30, 520))).toEqual(['ada']);
	});

	it('one round does not turn it off somebody it has spotted; round on round does', () => {
		const [was] = go([foe(1)], two, sees);
		const once = hit(was!, big * 0.6, 500);
		expect(after(go([once], two, sees, 1, 500))).toEqual(['ada']);
		expect(after(go([hit(once, big * 0.6, 900)], two, sees, 1, 900))).toEqual(['ben']);
		expect(after(go([hit(once, big * 0.6, 9000)], two, sees, 1, 9000))).toEqual(['ada']);
	});

	it('any hit turns one that had not spotted anybody, to where the shot came from', () => {
		const [was] = go([foe(1)], two, () => none);
		expect(after([was!])).toEqual(['ada']);
		const [now] = chosen([hit(was!, 0.01, 500)], {
			prey: two,
			clock: 500,
			dtMs: STEP_MS,
			sense: (_f, _s, _q, known) => known
		});
		expect(now!.hunt!.after).toBe('ben');
		expect(now!.roam!.alert).toMatchObject({ state: 'heard', at: from, shot: true });
	});

	it('a boss locked on keeps its target until its swarm has left', () => {
		const boss = { ...createBoss(1), bay: 'lock' as const };
		const [was] = go([foe(1)], two, sees);
		const locked = { ...hit(was!, big, 500), role: 'boss' as const, boss };
		expect(after(go([locked], two, sees, 1, 500))).toEqual(['ada']);
		const left = { ...locked, boss: { ...boss, bay: 'reload' as const } };
		expect(after(go([left], two, sees, 1, 516))).toEqual(['ben']);
	});
});
