import { describe, expect, it } from 'vitest';
import {
	constantGen3,
	createEngagement,
	GEN3,
	GEN3_ROWS,
	GEN3_SCHEMA,
	gen3Policy,
	gen3Row,
	MOVES,
	observeGen3,
	rememberGen3,
	stepEngagement,
	validGen3,
	type Engagement,
	type View
} from './regultGen3';

const here = { x: 0, z: 0 };
const there = { x: 100, z: 0 };
const view = (over: Partial<View> = {}): View => ({
	eye: here,
	speed: 0,
	at: there,
	sees: true,
	line: () => true,
	standoff: 170,
	weak: false,
	fired: false,
	mark: 1,
	overridden: false,
	angle: () => null,
	dtMs: 100,
	...over
});
const start = () => createEngagement(there, 1);
/** Steps its memory for `ms` of `v`. */
function live(e: Engagement, ms: number, v: Partial<View> = {}): Engagement {
	for (let t = 0; t < ms; t += 100) e = rememberGen3(e, view(v))!;
	return e;
}
/** A glimpse of you, then nothing: a look that came to nothing. */
const peek = (e: Engagement, v: Partial<View> = {}) =>
	live(live(e, 800, v), 1000, { ...v, sees: false });

describe('Regult Gen 3: what it remembers of a fight (#2672)', () => {
	it('counts looks that came to nothing, and where it stood for them', () => {
		const once = peek(start());
		expect(once.failed).toBeCloseTo(1, 0);
		expect(once.spots).toHaveLength(1);
		const thrice = peek(peek(once));
		expect(observeGen3(thrice, view()).failed).toBe(2);
		expect(observeGen3(thrice, view()).stale).toBe(1);
		// The same place is one place; somewhere else is not stale.
		expect(thrice.spots).toHaveLength(1);
		expect(observeGen3(thrice, view({ eye: { x: 0, z: 40 } })).stale).toBe(0);
	});

	it('does not hold a look against itself that fired, or found you somewhere new', () => {
		const fired = live(live(live(start(), 500), 100, { fired: true }), 500, { sees: false });
		expect(fired.failed).toBe(0);
		expect(observeGen3(fired, view()).fired).toBe(1);
		const moved = { x: 100, z: GEN3.news + 1 };
		expect(peek(start(), { at: moved }).failed).toBe(0);
	});

	it('counts a long look with no shot, though it never loses you', () => {
		expect(live(start(), GEN3.lookMs - 200).failed).toBe(0);
		expect(live(start(), GEN3.lookMs + 200).failed).toBeGreaterThan(0.9);
	});

	it('lets it all fade, and forgets a cold trail', () => {
		const e = peek(peek(start()));
		const later = live(e, GEN3.spotMs, { fired: false });
		expect(later.spots.some((s) => s.ms > GEN3.spotMs)).toBe(false);
		let cold: Engagement | null = e;
		for (let t = 0; t <= GEN3.forgetMs && cold; t += 100)
			cold = rememberGen3(cold, view({ sees: false }));
		expect(cold).toBeNull();
		expect(peek(peek(peek(peek(peek(peek(e)))))).spots.length).toBeLessThanOrEqual(GEN3.spots);
	});

	it('notices a move that got it nowhere, unless something overrode it', () => {
		const moving = { ...start(), move: 'advance' as const };
		expect(observeGen3(live(moving, 1000), view()).stuck).toBe(1);
		expect(observeGen3(live(moving, 1000, { overridden: true }), view()).stuck).toBe(0);
		expect(observeGen3(live(moving, 1000, { speed: 20 }), view()).stuck).toBe(0);
	});

	it('reads a fresh encounter with its memory off', () => {
		const o = observeGen3(peek(peek(start())), view(), false);
		expect([o.failed, o.fired, o.stale, o.stuck]).toEqual([0, 0, 0, 0]);
	});
});

describe('Regult Gen 3: its choice (#2672)', () => {
	it('gives every observation its own row', () => {
		const rows = new Set<number>();
		for (let contact = 0; contact < 4; contact++)
			for (let range = 0; range < 3; range++)
				for (let pressed = 0; pressed < 2; pressed++)
					for (let failed = 0; failed < 3; failed++)
						for (let k = 0; k < 8; k++)
							rows.add(
								gen3Row({
									contact,
									range,
									pressed,
									failed,
									fired: k & 1,
									stale: (k >> 1) & 1,
									stuck: k >> 2
								})
							);
		expect(rows.size).toBe(GEN3_ROWS);
		expect(Math.max(...rows)).toBe(GEN3_ROWS - 1);
	});

	it('takes only a whole table of whole rankings', () => {
		const good = { schema: GEN3_SCHEMA, id: 't', memory: true, rows: '0123'.repeat(GEN3_ROWS) };
		expect(validGen3(good)).toBe(true);
		for (const bad of [
			null,
			{},
			{ ...good, schema: 'regult-gen3/obs-v0' },
			{ ...good, memory: undefined },
			{ ...good, rows: good.rows.slice(4) },
			{ ...good, rows: '0122' + good.rows.slice(4) }
		])
			expect(validGen3(bad)).toBe(false);
	});

	it('takes the best legal move of its row', () => {
		// Advance first, then reposition, then hold.
		const policy = gen3Policy({
			schema: GEN3_SCHEMA,
			id: 't',
			memory: true,
			rows: '1302'.repeat(GEN3_ROWS)
		});
		const pick = (v: Partial<View>) => stepEngagement(start(), view(v), policy)!;
		expect(pick({}).engagement.move).toBe('advance');
		// Too near to advance, and no other angle: it holds.
		const near = pick({ at: { x: GEN3.near - 5, z: 0 } });
		expect(near.engagement.move).toBe('hold');
		expect(near.decided!.legal).toEqual(['hold', 'backpedal']);
		const angled = pick({ at: { x: GEN3.near - 5, z: 0 }, angle: () => ({ x: 0, z: 90 }) });
		expect(angled.engagement).toMatchObject({ move: 'reposition', goal: { x: 0, z: 90 } });
	});

	it('sticks to a move, and thinks again at once when it loses sight or is hit', () => {
		const policy = constantGen3('hold');
		const { engagement } = stepEngagement(start(), view(), policy)!;
		expect(stepEngagement(engagement, view(), policy)!.decided).toBeNull();
		expect(stepEngagement(engagement, view({ sees: false }), policy)!.decided).not.toBeNull();
		expect(stepEngagement(engagement, view({ mark: 2 }), policy)!.decided).not.toBeNull();
	});

	it('asks for its guns only when it decides', () => {
		let asked = 0;
		const line = () => (asked++, true);
		let e = start();
		for (let t = 0; t < 1000; t += 100)
			e = stepEngagement(e, view({ line }), constantGen3('hold'))!.engagement;
		expect(asked).toBe(2);
		expect(MOVES).toHaveLength(4);
	});
});
