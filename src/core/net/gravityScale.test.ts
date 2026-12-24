import { describe, expect, it } from 'vitest';
import { actSeat, createWorld, joinWorld, seatOf } from '../players/world';
import type { RunInput } from '../run';
import { applyAct, isRunAct, type RunAct } from './acts';
import { createRoom } from './mp/room';
import { PLAIN_SCREEN } from './mp/roomSight';
import { createRoomWorld } from './mp/roomWorld';
import { createSharedRoom, deck } from './mp/sharedRoom.checks';
import { isRoomUp } from './mp/wire';
import { ownHash } from './own';
import { OPEN_AIR, wander } from './predict.checks';
import { createPredictClient } from './predictClient';
import { channel } from './predictClient.checks';
import { createPortTransport, servePort } from './port';
import { createLocalServer } from './server';
import { startRun } from './start';
import { createLoopback, createNetClient, type NetClient } from './transport';

/**
 * The player's gravity slider (#2848) on its way to the sim: an act between
 * ticks, so the same seed and inputs give the same run; and never a word in a
 * world somebody else is in.
 */
const START = { from: 'deck', speed: 120, stages: [] } as const;
const heavy: RunAct = { kind: 'gravity', scale: 2 };

/** A Guardian at once, then hands off: it falls. */
const hands = (t: number): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
	transform: () => t === 0
});

function fall(client: NetClient, acts: Record<number, RunAct>, after = () => {}, ticks = 120) {
	let run = client.start(START, OPEN_AIR);
	const heights: number[] = [];
	for (let t = 0; t < ticks; t++) {
		const act = acts[t];
		if (act) run = client.act(run, act, OPEN_AIR);
		run = client.step(run, hands(t), OPEN_AIR).run;
		heights.push(run.craft.position.y);
		after();
	}
	return { run, heights };
}
const loop = () => createNetClient(createLoopback());

describe('the gravity act (#2848)', () => {
	it('reaches the sim live: from the tick it is sent on, the mech falls faster', () => {
		const plain = fall(loop(), {});
		const scaled = fall(loop(), { 60: heavy });
		expect(scaled.heights.slice(0, 60)).toEqual(plain.heights.slice(0, 60));
		expect(scaled.heights.at(-1)!).toBeLessThan(plain.heights.at(-1)! - 1);
	});

	it('the same seed, inputs and slider give the same run', () => {
		const acts = { 30: heavy, 80: { kind: 'gravity', scale: 0.5 } } as const;
		const once = fall(loop(), acts);
		expect(fall(loop(), acts)).toEqual(once);
		// The slider did something, so the comparison means something.
		expect(once.heights).not.toEqual(fall(loop(), {}).heights);
	});

	it('at 1.0x leaves the run as it is with no slider at all, field for field', () => {
		const heavier = applyAct(startRun(OPEN_AIR, START), OPEN_AIR, heavy);
		expect(heavier.gravityScale).toBe(2);
		expect(applyAct(heavier, OPEN_AIR, { kind: 'gravity', scale: 1 })).not.toHaveProperty(
			'gravityScale'
		);
		expect(fall(loop(), { 0: { kind: 'gravity', scale: 1 } })).toEqual(fall(loop(), {}));
	});

	it('across a Worker answering three steps late, the page predicts what the server has', () => {
		const server = createLocalServer();
		const { page, worker, deliver } = channel();
		servePort(worker, server);
		server.receive({ kind: 'rules', rules: OPEN_AIR });
		const port = createPortTransport(page);
		const client = createPredictClient(
			// The rules are handed over above: only plain data crosses.
			{ ...port, send: (m) => (m.kind === 'rules' ? undefined : port.send(m)) },
			{ rulesMessage: (rules) => ({ kind: 'rules', rules }) }
		);
		const { run } = fall(client, { 40: heavy }, () => deliver(3));
		expect(server.run!.gravityScale).toBe(2);
		expect(ownHash(run)).toBe(ownHash(server.run!));
		expect(client.drift?.desyncs).toBe(0);
	});

	it('is checked off the wire: a number, and one the slider can show', () => {
		for (const scale of [0.5, 1, 3]) expect(isRunAct({ kind: 'gravity', scale })).toBe(true);
		for (const scale of [0, -1, 0.4, 3.1, 1e9, NaN, Infinity, '2', null, undefined])
			expect(isRunAct({ kind: 'gravity', scale })).toBe(false);
	});
});

describe('one player’s slider never changes a shared world (#2848)', () => {
	it('alone it is theirs; with somebody else in the world it changes nothing', () => {
		const run = startRun(OPEN_AIR, START);
		const alone = actSeat(createWorld(run, 'ada'), 'ada', heavy, OPEN_AIR);
		expect(seatOf(alone, 'ada').gravityScale).toBe(2);
		const world = joinWorld(createWorld(run, 'ada'), 'ben', run);
		expect(actSeat(world, 'ada', heavy, OPEN_AIR)).toEqual(world);
	});

	it('a page in a hosted world that asks for it plays on at 1.0x, and so does everybody', () => {
		const h = createSharedRoom({ script: wander, world: { hashEvery: 30 } });
		h.run(30);
		// The act that takes hold for a page playing alone...
		expect(fall(loop(), { 0: heavy }, undefined, 1).run.gravityScale).toBe(2);
		// ...is nothing here.
		const [ada] = h.pages;
		expect(ada!.client.act(ada!.run!, heavy, h.rules)).toBe(ada!.run);
		h.run(120);
		for (const p of h.pages) {
			expect(h.inside.truth(p.mp.you!)).not.toHaveProperty('gravityScale');
			expect(p.run).not.toHaveProperty('gravityScale');
			expect(p.client.drift!.desyncs).toBe(0);
			expect(p.client.drift!.hashMisses).toBe(0);
		}
	});

	it('the room refuses it off the wire', () => {
		const inside = createRoomWorld({ rules: OPEN_AIR, start: deck });
		const room = createRoom({ seed: 1, world: inside });
		room.receive(1, { kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
		const before = inside.world;
		// Well formed: it is refused for being an act, not for its shape.
		expect(isRunAct(heavy)).toBe(true);
		for (const m of [{ kind: 'act', act: heavy }, heavy]) {
			expect(isRoomUp(m)).toBe(false);
			expect(room.receive(1, m)).toEqual([]);
		}
		expect(inside.world).toBe(before);
	});
});
