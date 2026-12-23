import { describe, expect, it } from 'vitest';
import { goldenHash, SCRIPTS } from '../golden.checks';
import { GOLDEN } from '../golden.pins';
import type { ToldEvent } from '../players/events';
import { SOLO } from '../players/id';
import type { RunInput } from '../run';
import { ownHash } from './own';
import { OPEN_AIR } from './predict.checks';
import { createPredictClient } from './predictClient';
import { byHand, overLoopback, overWorker } from './predictClient.checks';

/**
 * Single player across a pipe that does not answer at once (#2432; multiplayer
 * spec section 4.7, phase 4b): the page steps on, and the run is the same one.
 * `predictClient.sweep.test.ts` plays every golden script.
 */
const TICKS = 120;
const named = (name: string) => SCRIPTS.find((s) => s.name === name)!;

describe('over the loopback the client that does not wait is the one that does (#2432)', () => {
	it.each(['deck to flight', 'driving'])('%s: the same views, the same things heard', (name) => {
		const waits = overLoopback(named(name), 60, true);
		const goes = overLoopback(named(name), 60, false);
		expect(goes.heard).toHaveLength(60);
		goes.heard.forEach((h, t) => expect(h, `step ${t}`).toEqual(waits.heard[t]));
		expect(goes.client.drift?.corrections).toBe(0);
		expect(goes.client.drift?.snaps).toBeGreaterThanOrEqual(60);
	});
});

describe('single player on the Worker is single player on the loopback (#2432)', () => {
	it.each(['deck to flight', 'on foot'])('%s: the server’s run keeps the golden', (name) => {
		const { server, client, run } = overWorker(named(name), TICKS);
		expect(server.run).not.toBeNull();
		expect(goldenHash(server.run!)).toBe(GOLDEN[name]![TICKS]);
		expect(goldenHash(run)).toBe(GOLDEN[name]![TICKS]);
		expect(client.drift?.desyncs).toBe(0);
	});

	it('three steps late, the page is still where its hands have put it', () => {
		const { server, client, run } = overWorker(named('on foot'), TICKS, 3);
		expect(server.run).not.toBeNull();
		expect(goldenHash(server.run!)).toBe(GOLDEN['on foot']![TICKS]);
		expect(ownHash(run)).toBe(ownHash(server.run!));
		expect(client.drift?.desyncs).toBe(0);
		expect(client.drift?.snaps).toBeGreaterThan(100);
	});
});

const hands = (over: Partial<RunInput> = {}): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
	...over
});
const START = { from: 'deck', speed: 120, stages: [] } as const;
function page() {
	const pipe = byHand();
	const client = createPredictClient(pipe.transport, {
		rulesMessage: (rules) => ({ kind: 'rules', rules })
	});
	return { ...pipe, client };
}

describe('what the page hears of a step (#2432)', () => {
	it('its own doing at once, before the server has said a word, and never twice', () => {
		const { client, deliver } = page();
		let run = client.start(START, OPEN_AIR);
		const first = client.step(run, hands({ transform: () => true }), OPEN_AIR);
		expect(first.form?.to).toBe('guardian');
		run = first.run;
		for (let t = 0; t < 4; t++) {
			deliver();
			const step = client.step(run, hands(), OPEN_AIR);
			expect(step.form).toBeUndefined();
			run = step.run;
		}
	});

	it('what only the server could know, when it is told: a hit on its shield', () => {
		const { client, deliver } = page();
		let run = client.start(START, OPEN_AIR);
		run = client.step(run, hands(), OPEN_AIR).run;
		const hit = {
			kind: 'shield',
			who: { player: SOLO },
			at: null,
			said: { absorbed: true }
		} as unknown as ToldEvent;
		deliver((m) =>
			m.kind === 'tick' ? { ...m, step: { ...m.step, events: [...m.step.events, hit] } } : m
		);
		const step = client.step(run, hands(), OPEN_AIR);
		expect(step.hit).toEqual({ absorbed: true });
		expect(client.step(step.run, hands(), OPEN_AIR).hit).toBeNull();
	});

	it('a new run is not told what the last one did', () => {
		const { client, deliver } = page();
		let run = client.start(START, OPEN_AIR);
		for (let t = 0; t < 5; t++) run = client.step(run, hands(), OPEN_AIR).run;
		const fresh = client.start(START, OPEN_AIR);
		deliver();
		const step = client.step(fresh, hands(), OPEN_AIR);
		expect(step.run.clock).toBeCloseTo(fresh.clock + 1000 / 60, 6);
		expect(client.drift?.desyncs).toBe(0);
	});

	it('an act shows at once, and the server’s word for it changes nothing', () => {
		const { client, deliver } = page();
		let run = client.start(START, OPEN_AIR);
		run = client.step(run, hands(), OPEN_AIR).run;
		run = client.act(run, { kind: 'card', entry: 'start', cut: false }, OPEN_AIR);
		expect(run.card?.phase).toBe('black');
		const held = client.step(run, hands(), OPEN_AIR);
		expect(held.held).toBe('card');
		deliver();
		const next = client.step(held.run, hands(), OPEN_AIR);
		expect(next.held).toBe('card');
		expect(client.drift?.corrections).toBe(0);
	});

	it('a run changed behind its back is refused', () => {
		const { client } = page();
		const run = client.start(START, OPEN_AIR);
		expect(() => client.step({ ...run }, hands(), OPEN_AIR)).toThrow(/without a start or an act/);
		expect(() => client.act({ ...run }, { kind: 'suspend' }, OPEN_AIR)).toThrow(
			/without a start or an act/
		);
	});
});
