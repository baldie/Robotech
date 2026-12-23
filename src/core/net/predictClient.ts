/**
 * Single player's client that does not wait (#2432; multiplayer spec section
 * 4.7): the same `NetClient` the page steps through (core/net/transport), over a
 * pipe that answers when it can, a Worker's. Each step is predicted at once
 * (core/net/predict) and what the server has said since the last one is taken
 * in first. Over a pipe that answers at once it is the client that waits: the
 * server's word is there before the step returns.
 *
 * What the page hears of it, and when, is core/net/hearing's.
 */
import { heardBy, type ToldEvent } from '../players/events';
import { SOLO, type PlayerId } from '../players/id';
import { createWorld } from '../players/world';
import { stepReads, type RunRules } from '../run';
import { createHearing } from './hearing';
import { sampleInput } from './input';
import type { ClientMessage, InputRecord, LocalSync, ServerMessage } from './messages';
import { createPredictor } from './predict';
import { startRun } from './start';
import type { NetClient, Transport } from './transport';
import { viewOf, type View } from './view';

export interface PredictClientOptions {
	/** How the server is told of `rules`: their data across a wire (`world`), or themselves on one thread. */
	readonly rulesMessage: (rules: RunRules) => ClientMessage | LocalSync;
	/** The page's own player. */
	readonly me?: PlayerId;
}

export function createPredictClient(
	transport: Transport,
	{ rulesMessage, me = SOLO }: PredictClientOptions
): NetClient {
	const predictor = createPredictor(me);
	const inbox: ServerMessage[] = [];
	const off = transport.onMessage((message) => void inbox.push(message));
	/** The view the page was last given: what it must come back with. */
	let last: View | null = null;
	let held: RunRules | null = null;
	let tick = 0;
	let sent: InputRecord | null = null;
	/** The starts and acts the server has still to answer, in order: it answers each with a view. */
	let asked: number[] = [];
	/** The tick this run began on: an older one is another run's. */
	let began = 0;
	const hearing = createHearing(me);

	const syncRules = (rules: RunRules) => {
		if (rules === held) return;
		transport.send(rulesMessage(rules));
		held = rules;
	};
	const sync = (run: View, rules: RunRules) => {
		if (run !== last)
			throw new Error('net client: the run changed between steps without a start or an act (#835)');
		syncRules(rules);
	};

	/** Takes in all that has come. `fresh`: this step's own events, not yet given to the page. */
	const read = (fresh: ToldEvent[] = []) => {
		for (const message of inbox.splice(0)) {
			if (message.kind === 'view') {
				const seq = asked.shift();
				if (seq !== undefined) predictor.take({ through: { seq }, view: message.view });
				continue;
			}
			if (message.tick < began) continue;
			const { step, hash } = message;
			predictor.take({
				through: { tick: message.tick },
				view: step.run,
				...(hash === undefined ? {} : { hash })
			});
			hearing.told(message.tick, step.events, message.tick === tick ? fresh : []);
		}
	};

	return {
		start(start, rules) {
			syncRules(rules);
			// What has come and was not read is of the run that is over: its views are answered for.
			for (const m of inbox.splice(0)) if (m.kind === 'view') asked.shift();
			hearing.clear();
			began = tick;
			// Core builds the same run here as on the server (core/net/start).
			const view = viewOf(createWorld(startRun(rules, start), me), me, rules);
			asked.push(predictor.begin(view, rules));
			transport.send({ kind: 'start', start });
			read();
			return (last = predictor.run);
		},
		act(run, act, rules) {
			sync(run, rules);
			asked.push(predictor.act(act, rules));
			transport.send({ kind: 'act', act });
			read();
			return (last = predictor.run);
		},
		step(run, input, rules) {
			sync(run, rules);
			read();
			predictor.settle();
			const record = sampleInput(input, tick, stepReads(predictor.run, rules));
			sent = record;
			const step = predictor.step(record, rules);
			const fresh = hearing.stepped(tick, step.events as readonly ToldEvent[]);
			transport.send({ kind: 'input', input: record });
			read(fresh);
			hearing.given(tick, fresh);
			tick++;
			last = predictor.run;
			// The card holds the page too: what came meanwhile waits for it.
			if (step.held) return heardBy(me, { run: last, held: step.held, events: [] });
			return heardBy(me, { run: last, events: [...hearing.take(), ...fresh] });
		},
		clear() {
			predictor.clear();
			transport.send({ kind: 'clear' });
		},
		get tick() {
			return tick;
		},
		get record() {
			return sent;
		},
		drift: predictor.drift,
		ease: (alpha) => predictor.ease(alpha),
		close() {
			off();
			asked = [];
			transport.close();
		}
	};
}
