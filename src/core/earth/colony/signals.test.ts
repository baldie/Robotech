// What an order looks like on whoever gives it and whoever gets it (#4060): off their own records, by core's own counts.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../../loop';
import { enforcerAt } from '../enforcer';
import { call, cutStrings, give, keepOn, ORDERS, toldOn, type Order } from '../invidOrders';
import { ROYAL, royalAt } from '../royal';
import { townOf } from '../scout.checks';
import { scoutAt, type Scout } from '../scout';
import { callerOf, SOLDIER, soldierAt, stepSoldier } from '../soldier';
import { TROOPER, trooperAt } from '../trooper';
import { expressionOf } from './expression';
import { followSignal, POINTS_MS, signalOf, type Following } from './signals';

const { world } = townOf(5);
const PLACE = { x: -80, y: 0, z: 0 };
const STREET = { x: -120, z: 0 };
const chief = soldierAt(world, STREET, Math.PI / 2, 9);
const near = (d: number) => ({ x: STREET.x + d, z: 4 });
const up = (s: Scout): Scout => ({
	...s,
	trooper: { ...s.trooper!, phase: 'up', sunk: 0, sunkBefore: 0 }
});
const followers = [
	scoutAt(world, near(-6), 0, 1),
	up(trooperAt(world, near(-12), 0, 2)),
	enforcerAt(world, near(-22), 0, 3)
];
const order: Order = { by: 9, rank: 1, at: PLACE, leave: [] };

describe('whoever gives an order (#4060)', () => {
	it('calls, then points at the place it says, and is done a second after it says it', () => {
		// It has heard somebody down the street, and there is a Scout to send.
		let s: Scout = { ...chief, alert: { ...chief.alert, state: 'heard', at: PLACE } };
		const seen: { does: string | null; ms: number; order: boolean }[] = [];
		for (let t = 0; t < 180; t++) {
			const step = stepSoldier(s, null, world, STEP_MS, { others: followers });
			s = step.scout;
			const now = signalOf(s);
			if (now) expect(now.at).toEqual(PLACE);
			seen.push({ does: now?.does ?? null, ms: now?.ms ?? 0, order: !!step.order });
		}
		const kinds = seen.map((x) => x.does).filter((d, k, all) => d !== all[k - 1]);
		expect(kinds).toEqual(['calls', 'points', null]);
		// The order goes on the very tick its arm starts down, as ever.
		expect(seen.findIndex((x) => x.order)).toBe(seen.findIndex((x) => x.does === 'points'));
		const pointed = seen.filter((x) => x.does === 'points');
		expect(pointed.length * STEP_MS).toBeCloseTo(POINTS_MS, -2);
		// One count, with no jump where the record's own ends.
		for (let k = 1; k < pointed.length; k++)
			expect(pointed[k]!.ms - pointed[k - 1]!.ms).toBeCloseTo(STEP_MS, 3);
		expect(POINTS_MS).toBeGreaterThan(SOLDIER.point.dropMs);
	});

	it('points no more once its laser comes up, or where its arm was cut short', () => {
		const said = (ms: number, more: object = {}): Scout => ({
			...chief,
			soldier: { ...chief.soldier!, said: PLACE, restMs: SOLDIER.point.restMs - ms, ...more }
		});
		expect(signalOf(said(600))).toMatchObject({ does: 'points', at: PLACE });
		expect(signalOf(said(600, { laser: { phase: 'aim', ms: 0, at: PLACE } }))).toBeNull();
		expect(signalOf(said(100))).toBeNull();
		expect(signalOf(said(POINTS_MS + 1))).toBeNull();
		expect(signalOf({ ...said(600), health: { max: 1, left: 0 } })).toBeNull();
	});

	it('a Royal calls first and points after, and where it sends them to look it points as well', () => {
		const one = royalAt(world, STREET, 0, 7, ROYAL.high.watches, 'green');
		const with_ = (more: Partial<NonNullable<Scout['royal']>>): Scout => ({
			...one,
			royal: { ...one.royal!, ...more }
		});
		expect(signalOf(with_({ point: { phase: 'raise', ms: 100, at: PLACE } }))?.does).toBe('calls');
		expect(signalOf(with_({ point: { phase: 'hold', ms: 100, at: PLACE } }))?.does).toBe('points');
		const goal = { x: PLACE.x, z: PLACE.z, up: 22 };
		const rest = { point: ROYAL.sends.restMs - 200, gun: 0, pods: 0 };
		expect(signalOf(with_({ goal, rest }))).toEqual({ does: 'points', at: PLACE, ms: 200, by: 7 });
		expect(signalOf(with_({ goal, rest: { ...rest, point: ROYAL.point.restMs } }))).toBeNull();
	});
});

describe('whoever gets one (#4060)', () => {
	const only = (all: readonly Scout[]) => all.map((s) => signalOf(s)?.does ?? null);

	it('each kind looks to its caller, then to the place, and stands about with its leader gone', () => {
		const called = call(followers, callerOf(chief));
		expect(only(called)).toEqual(['called', 'called', 'called']);
		for (const s of called) expect(signalOf(s)!.at).toEqual(chief.position);
		const sent = give(called, callerOf(chief), order);
		expect(only(sent)).toEqual(['sent', 'sent', 'sent']);
		for (const s of sent) expect(signalOf(s)).toMatchObject({ at: PLACE, by: 9 });
		// Between the call and the order, or after it.
		for (const all of [called, sent]) {
			let lost = cutStrings(all, 9);
			expect(only(lost)).toEqual(['lost', 'lost', 'lost']);
			for (const s of lost) expect(signalOf(s)!.at).toBeUndefined();
			for (let ms = 0; ms <= ORDERS.lostMs; ms += STEP_MS)
				lost = lost.map((s) => toldOn(s, STEP_MS));
			expect(only(lost)).toEqual([null, null, null]);
		}
	});

	it('goes by whoever is higher, and no Soldier’s call shows on it then', () => {
		const royal = callerOf(royalAt(world, near(10), 0, 7));
		const mine = give(followers, callerOf(chief), order);
		const theirs = give(mine, royal, { ...order, by: 7, rank: 2, at: { x: -160, y: 0, z: 0 } });
		const after = call(theirs, callerOf(chief));
		for (const s of after) expect(signalOf(s)).toMatchObject({ does: 'sent', by: 7 });
		// ...nor does the Soldier's fall.
		expect(only(cutStrings(after, 9))).toEqual(['sent', 'sent', 'sent']);
	});

	it('takes the same leader saying it again for one order, and another leader for a new one', () => {
		const royal = callerOf(royalAt(world, near(10), 0, 7));
		const says = { ...order, by: 7, rank: 2 };
		let s = give([followers[2]!], royal, says)[0]!;
		let f: Following | null = null;
		for (let t = 0; t < 120; t++) {
			if (t % 30 === 0) s = keepOn([s], royal, says)[0]!;
			s = toldOn(s, STEP_MS);
			f = followSignal(f, s, STEP_MS);
		}
		expect(signalOf(s)!.ms).toBeLessThan(510);
		expect(f!.since).toBeGreaterThan(1900);
		expect(followSignal({ ...f!, by: 9 }, s, STEP_MS)!.since).toBeLessThan(510);
	});

	it('shows nothing under the ground, knocked over, coming down out of the sky or dead', () => {
		const [s, t] = call([followers[0]!, followers[1]!], callerOf(chief)) as [Scout, Scout];
		const { under } = TROOPER.sunk;
		const down = { ...t, trooper: { ...t.trooper!, phase: 'under' as const, sunk: under } };
		expect(signalOf(down)).toBeNull();
		expect(signalOf({ ...s, health: { max: 1, left: 0 } })).toBeNull();
		expect(
			signalOf({ ...s, knocked: { ms: 100 } as unknown as Scout['knocked'] & object })
		).toBeNull();
	});
});

it('is no order: nothing in core reads a signal, and a bearing only as a thing seen', () => {
	const files = (dir: string): string[] =>
		readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
			f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]
		);
	const readers = (what: RegExp) =>
		files('src/core')
			.filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
			.filter((f) => what.test(readFileSync(f, 'utf8')))
			.map((f) => f.replaceAll('\\', '/').replace('src/core/', ''))
			.sort();
	expect(readers(/from '[^']*\/signals'/)).toEqual([]);
	expect(readers(/from '[^']*\/expression'/)).toEqual([
		// What another Scout can see of it, as one more thing to notice (#4297)...
		'earth/colony/company.ts',
		// ...one that says that it changed, for the ear (#4064)...
		'earth/colony/cues.ts',
		// ...and one that hands a page what shows, in place of the mind (#4065).
		'earth/colony/shown.ts'
	]);
	// ...and what it says is put in the step, passed on and heard. Nobody in core goes by it.
	expect(readers(/\b(invidCues|cuesOf|InvidCue)\b/)).toEqual([
		...['audio/invidReactions.ts', 'earth/colony/attend.ts', 'earth/colony/cues.ts'],
		...['players/events.ts', 'run.ts']
	]);
	expect(readers(/\.\s*invidCues\b/)).toEqual([]);
});

it('a Royal Command Battloid in the air has an expression, but not with its arm or a weapon up (#4060)', () => {
	const s = royalAt(world, STREET, 0, 7);
	expect(s.flight).toBeTruthy();
	expect(expressionOf(s, 5)?.mood).toBe('quiet');
	const with_ = (more: object) => ({ ...s, royal: { ...s.royal!, ...more } });
	expect(expressionOf(with_({ act: { kind: 'guard', ms: 0, idleMs: 0 } }), 5)).toBeNull();
	expect(expressionOf(with_({ point: { phase: 'raise', ms: 0, at: PLACE } }), 5)).toBeNull();
});
