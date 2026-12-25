/**
 * The repair kit on a teammate's Veritech (#3033; David, #1976 A; multiplayer
 * spec section 7.4): whoever holds one mends any damaged machine they stand
 * beside, as they do their own.
 */
import { describe, expect, it } from 'vitest';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import { STAND_STILL } from '../onfoot';
import { activeHold, repairNow, type Run } from '../run';
import { afoot, calm, go, hands, start } from './stepWorld.checks';
import { createWorld, joinWorld, machineOf, seatOf, type World } from './world';

/** Beside a damaged Veritech, facing it, the kit in hand. */
const beside = start(calm, { kind: 'repair', pose: 'craft', out: null });
const HITS = beside.death.hits;
const away = (run: Run, x: number): Run => {
	const craft = { ...run.craft, position: { ...run.craft.position, x: run.craft.position.x + x } };
	return { ...run, craft, craftBefore: craft };
};
/** Ada there with her kit, her own Veritech far off, one hit in. */
const ada: Run = { ...away(beside, 200), death: { ...beside.death, hits: 1 } };
/** Ben's is the one beside her; he is in it, or out on foot on the far side. */
const aboard: Run = { ...beside, repair: afoot(calm).repair!, foot: null, footBefore: null };
const out: Run = (() => {
	const { foot } = beside;
	const { position: c } = beside.craft;
	const position = {
		...foot!.position,
		x: 2 * c.x - foot!.position.x,
		z: 2 * c.z - foot!.position.z
	};
	const there = { ...foot!, position };
	return { ...aboard, foot: there, footBefore: there };
})();

const holding = hands({ foot: () => STAND_STILL, exitHeld: () => true });
const FULL = Math.ceil(HOLDS.repair / STEP_MS) + 1;
const orders = (a: Run, b: Run): [string, World][] => [
	['ada', joinWorld(createWorld(a, 'ada'), 'ben', b)],
	['ben', joinWorld(createWorld(b, 'ben'), 'ada', a)]
];
const hits = (w: World, id: string) => machineOf(w, id).hull.hits;

describe('a kit mends a teammate’s Veritech (#3033)', () => {
	it.each([
		['aboard it', aboard],
		['out beside it', out]
	])('its owner %s: held, it is whole, the kit is spent, and her own is as it was', (_, ben) => {
		expect(HITS).toBeGreaterThan(0);
		for (const [first, world] of orders(ada, ben)) {
			const seat = seatOf(world, 'ada');
			expect(repairNow(seat, calm), `${first} first`).toBe('repair');
			expect(activeHold(seat, calm)).toMatchObject({ action: 'repair' });
			const half = go(world, FULL - 10, { ada: holding }, calm).world;
			expect(hits(half, 'ben')).toBe(HITS);
			const done = go(half, 12, { ada: holding }, calm);
			expect(hits(done.world, 'ben')).toBe(0);
			expect(machineOf(done.world, 'ben').hull.hitAt).toBeNull();
			expect(hits(done.world, 'ada')).toBe(1);
			expect(done.world.players['ada']!.repair).toMatchObject({ toolkit: false, heldMs: 0 });
			// Both pages chime: hers for the kit spent, his for the hull whole again.
			const told = done.events.filter((e) => e.kind === 'repair').map((e) => e.who);
			expect(told).toEqual(expect.arrayContaining([{ player: 'ada' }, { player: 'ben' }]));
			expect(told).toHaveLength(2);
		}
	});

	it('is offered for a damaged one in reach and in front of her, and only with a kit', () => {
		const offer = (a: Run, b: Run) => repairNow(seatOf(orders(a, b)[0]![1], 'ada'), calm);
		// The Veritech stands on her -z side.
		const turned = { ...ada.foot!, yaw: 0 };
		expect({
			beside: offer(ada, aboard),
			whole: offer(ada, { ...aboard, death: { ...aboard.death, hits: 0 } }),
			far: offer(ada, away(aboard, 40)),
			behind: offer({ ...ada, foot: turned }, aboard),
			empty: offer({ ...ada, repair: afoot(calm).repair! }, aboard)
		}).toEqual({ beside: 'repair', whole: null, far: null, behind: null, empty: null });
	});
});
