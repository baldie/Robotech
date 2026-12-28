// Who tells whom, on Earth (#3424): a call stops them, an order sends them, a rank wins, and with the caller gone it is over.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Pulse } from './feel';
import {
	call,
	cutStrings,
	give,
	keepOn,
	ORDERS,
	RANK,
	toldOn,
	type Caller,
	type Order
} from './invidOrders';
import { SCOUT, scoutAt, scoutUp, stepScout, type Scout, type ScoutQuarry } from './scout';
import { apart, at, townOf } from './scout.checks';
import { soldierAt } from './soldier';

const { world } = townOf(5, '&saddlegun=off');
const EAST = Math.PI / 2;
/** Up the main street, behind them all. */
const chief: Caller = { id: 90, rank: RANK.soldier, position: at(-70, 0) };
const boss: Caller = { id: 91, rank: RANK.royalCommand, position: at(-80, 0) };
const PLACE = at(40, 0);
const orderOf = (by: Caller, place: Vec3 = PLACE, leave: readonly Vec3[] = []): Order => ({
	by: by.id,
	rank: by.rank,
	at: place,
	leave
});
/** Four of them down the street, their backs to the caller. */
const crowd = (): readonly Scout[] =>
	[-40, -36, -32, -28].map((x, k) => scoutAt(world, { x, z: k % 2 ? 3 : -3 }, EAST, k + 1));

/** `invid` on for `seconds`; `each` sees every step. */
function on(
	invid: readonly Scout[],
	seconds: number,
	quarry: ScoutQuarry | null = null,
	pulses: readonly Pulse[] = [],
	each: (now: readonly Scout[], ms: number) => void = () => {}
): readonly Scout[] {
	for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) {
		invid = invid.map(
			(s) => stepScout(toldOn(s, STEP_MS), quarry, world, STEP_MS, undefined, pulses).scout
		);
		each(invid, (t + 1) * STEP_MS);
	}
	return invid;
}

describe('an order among the Invid (#3424)', () => {
	it('is heard as a call first: every one near stops and turns to it, and one out of earshot walks on', () => {
		const far = scoutAt(world, { x: chief.position.x + ORDERS.reach + 25, z: 0 }, EAST, 9);
		const walking = on([...crowd(), far], 2);
		const called = on(call(walking, chief), 1);
		called.slice(0, 4).forEach((s) => {
			expect(s.speed, 'stopped').toBeLessThan(0.05);
			const to = Math.atan2(chief.position.x - s.position.x, chief.position.z - s.position.z);
			expect(Math.cos(s.heading - to), 'turned to it').toBeGreaterThan(0.97);
		});
		expect(called[4]!.told).toBeUndefined();
		expect(called[4]!.speed).toBeGreaterThan(1);
	});

	it('sends them where it says from two sides, half each way', () => {
		const sent = give(call(crowd(), chief), chief, orderOf(chief));
		expect(sent.map((s) => s.alert.at)).toEqual(sent.map(() => PLACE));
		const widest = sent.map(() => 0);
		const near = sent.map(() => Infinity);
		on(sent, 25, null, [], (now) =>
			now.forEach((s, k) => {
				if (near[k]! < 5) return;
				if (Math.abs(s.position.z) > Math.abs(widest[k]!)) widest[k] = s.position.z;
				near[k] = Math.min(near[k]!, apart(s.position, PLACE));
			})
		);
		expect(widest.filter((z) => z > 12)).toHaveLength(2);
		expect(widest.filter((z) => z < -12)).toHaveLength(2);
		near.forEach((d) => expect(d, 'and they all get there').toBeLessThan(5));
	});

	it('says to leave a decoy alone: a Scout crowding a cracked cell goes off after the order instead', () => {
		const cell = at(-34, 0);
		const pulse: Pulse = { at: cell, reach: 260, runs: true, loose: true };
		const drawn = on(crowd(), 8, null, [pulse]);
		drawn.forEach((s) => expect(apart(s.position, cell)).toBeLessThan(6));
		const told = give(drawn, chief, orderOf(chief, PLACE, [cell]));
		const gone = on(told, 14, null, [pulse]);
		gone.forEach((s) => expect(apart(s.position, cell)).toBeGreaterThan(25));
	});

	it('does not pull one off somebody right in front of it', () => {
		const quarry = { position: at(-24, 0), afoot: true };
		const [near] = on([scoutAt(world, { x: -40, z: 0 }, EAST)], 1.5, quarry);
		expect(near!.alert).toMatchObject({ state: 'spotted', sees: true });
		expect(apart(near!.position, quarry.position)).toBeLessThan(SCOUT.sure);
		const [same] = give(call([near!], chief), chief, orderOf(chief));
		expect(same).toBe(near);
		// Further off, it listens: this is the one that takes orders.
		expect(call(crowd(), chief).every((s) => s.told?.phase === 'call')).toBe(true);
	});

	it('goes by rank: a Soldier takes a Royal Command Battloid’s and no Scout’s, and that one wins', () => {
		const soldier = soldierAt(world, { x: -50, z: 0 }, EAST, 90);
		const other = at(0, 0);
		const [led, ...scouts] = give([soldier, ...crowd()], boss, orderOf(boss, other));
		expect(led!.told).toMatchObject({ phase: 'go', by: boss.id, at: other });
		// The Soldier says otherwise, to those the Battloid has just sent: not one of them turns.
		const after = give(call(scouts, chief), chief, orderOf(chief));
		expect(after.map((s) => s.told?.by)).toEqual(scouts.map(() => boss.id));
		// Nobody orders a Battloid's Soldier but one above it, nor does one Soldier another.
		const [mine] = give([soldierAt(world, { x: -50, z: 0 }, EAST, 92)], chief, orderOf(chief));
		expect(mine!.told).toBeUndefined();
		// ...and an order wears off.
		const later = scouts.map((s) => ({ ...s, told: { ...s.told!, ms: ORDERS.lastsMs } }));
		const [free] = later.map((s) => toldOn(s, STEP_MS));
		expect(free!.told).toBeUndefined();
	});

	it('ends with whoever gave it: they stop, look about, and are on their rounds inside two seconds', () => {
		const sent = on(give(call(crowd(), chief), chief, orderOf(chief)), 2);
		expect(sent.every((s) => s.alert.state === 'heard')).toBe(true);
		let stopped = 0;
		const cut = on(cutStrings(sent, chief.id), 2, null, [], (now, ms) => {
			if (ms > 600 && ms < 700) stopped = now.filter((s) => s.speed < 0.05).length;
		});
		expect(stopped, 'every one of them stops').toBe(4);
		cut.forEach((s) => {
			expect(scoutUp(s)).toBe(true);
			expect(s.told).toBeUndefined();
			expect(s.alert.state).toBe('unaware');
			expect(s.speed, 'and is walking again').toBeGreaterThan(1);
		});
		// Somebody else's order stands.
		const others = give(crowd(), boss, orderOf(boss));
		expect(cutStrings(others, chief.id)).toEqual(others);
		expect(others[0]!.told?.by).toBe(boss.id);
	});

	it('never puts two Scouts on one post, even when more heed later (#3619)', () => {
		const posts = [
			{ x: 0, z: 0, look: { x: 0, z: 4 }, building: 1 },
			{ x: 6, z: 0, look: { x: 6, z: 4 }, building: 1 },
			{ x: 12, z: 0, look: { x: 12, z: 4 }, building: 1 },
			{ x: 18, z: 0, look: { x: 18, z: 4 }, building: 1 }
		];
		const shortOrder: Order = { ...orderOf(chief), posts: posts.slice(0, 3) };
		const given = give(crowd(), chief, shortOrder);
		const assigned = given.flatMap((s) => (s.told?.post ? [s.told.post] : []));
		expect(assigned).toHaveLength(3);
		expect(new Set(assigned.map((p) => `${p.x},${p.z}`)).size).toBe(3);

		// keepOn: two Scouts already hold posts; two newcomers take the remaining free posts, never doubling up.
		const fullOrder: Order = { ...orderOf(boss), posts };
		const first = give(crowd().slice(0, 2), boss, fullOrder);
		const both = keepOn([...first, ...crowd().slice(2)], boss, fullOrder);
		const allPosts = both.flatMap((s) => (s.told?.post ? [s.told.post] : []));
		expect(allPosts).toHaveLength(4);
		expect(new Set(allPosts.map((p) => `${p.x},${p.z}`)).size).toBe(4);
	});
});
