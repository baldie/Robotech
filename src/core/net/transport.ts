/**
 * How the client's messages reach the server and its replies come back (#835).
 *
 * Single player's pipe is the same-thread loopback here (Decision 0019 as
 * amended, #2847); a shared world has its own client, over a WebSocket
 * (core/net/mp/sharedClient), with the same `NetClient` face.
 */
import { heardBy, type Heard } from '../players/events';
import { SOLO, type PlayerId } from '../players/id';
import { stepReads, type RunInput, type RunRules } from '../run';
import type { RunAct } from './acts';
import type { RunStart } from './start';
import { sampleInput } from './input';
import type { ClientMessage, InputRecord, LocalSync, ServerMessage } from './messages';
import type { Drift, Ease } from './predict';
import { createLocalServer, type LocalServer } from './server';
import type { View } from './view';

export interface Transport {
	/** A message to the server. `LocalSync` only where the server shares the page's thread. */
	send(message: ClientMessage | LocalSync): void;
	/** Every reply from the server; returns the unsubscribe. */
	onMessage(listener: (message: ServerMessage) => void): () => void;
	close(): void;
}

/**
 * The server on the page's own thread: each message handed straight to it,
 * its reply delivered before `send` returns. No worker, no copy.
 */
export function createLoopback(server: LocalServer = createLocalServer()): Transport {
	const listeners = new Set<(message: ServerMessage) => void>();
	let open = true;
	return {
		send(message) {
			if (!open) throw new Error('loopback: closed');
			const reply = server.receive(message);
			if (reply) for (const l of listeners) l(reply);
		},
		onMessage(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		close() {
			open = false;
			listeners.clear();
		}
	};
}

export interface NetClient {
	/**
	 * A new run (core/net/start): the server builds it from `start` under
	 * `rules`, and answers with the player's view of it (core/net/view, #2431).
	 * Every view the client steps from begins here.
	 */
	start(start: RunStart, rules: RunRules): View;
	/**
	 * One fixed step through the server: in place of `stepRun(run, input,
	 * rules)`, and back what this page's player hears of it (#2428, `heardBy`):
	 * the same `RunStep`, and the facts of it (`Facts`). Sends the rules first
	 * when they are not the ones the server holds.
	 */
	step(run: View, input: RunInput, rules: RunRules): Heard;
	/**
	 * What happened between steps (core/net/acts), in place of writing the run:
	 * the server applies `act` to its run and answers with the view after it.
	 */
	act(run: View, act: RunAct, rules: RunRules): View;
	/** The device was cleared (a new run, a suspend): the server drops its latched presses. */
	clear(): void;
	readonly tick: number;
	/**
	 * The record the last step sent (#1556): the multiplayer tracer relays it
	 * to the room. Null before the first step.
	 */
	readonly record: InputRecord | null;
	/** How far prediction and server have been apart (#2432); absent on a client that waits. */
	readonly drift?: Drift;
	/** What is left to draw of a correction, `alpha` of the way through the step (#2432). */
	ease?(alpha: number): Ease | null;
	/**
	 * The page's menu is open, or shut again (#3029). Until it shuts, every step
	 * is a let-go one whatever the devices say. Absent on a client whose world
	 * the menu stops.
	 */
	away?(on: boolean): void;
	close(): void;
}

/**
 * The client of the local server. Slice 1 waits for the step's reply inside
 * `step`, so it needs a transport that answers at once (the loopback); the
 * client that does not wait is a shared world's (core/net/mp/sharedClient, #2434).
 *
 * `me` is the page's own player: what the page answers a step with is theirs,
 * the world's or a foe's, never a teammate's (#2428).
 *
 * The client holds no authority over the run (#813), nor the server's own
 * (#2431): what it holds is the view it was last sent. It steps and acts only
 * on that, and a run changed behind its back (a write
 * outside `start`, `step` and `act`) throws rather than drift from the server.
 */
export function createNetClient(transport: Transport, me: PlayerId = SOLO): NetClient {
	let reply: ServerMessage | null = null;
	const off = transport.onMessage((message) => {
		reply = message;
	});
	let last: View | null = null;
	let held: RunRules | null = null;
	let tick = 0;
	let sent: InputRecord | null = null;
	const syncRules = (rules: RunRules) => {
		if (rules === held) return;
		transport.send({ kind: 'rules', rules });
		held = rules;
	};
	const sync = (run: View, rules: RunRules) => {
		syncRules(rules);
		if (run !== last)
			throw new Error('net client: the run changed between steps without a start or an act (#835)');
	};
	/** The view the server answers `message` with. */
	const asked = (message: ClientMessage): View => {
		reply = null;
		transport.send(message);
		const got = reply as ServerMessage | null;
		if (got?.kind !== 'view') throw new Error(`net client: no view for the ${message.kind}`);
		return (last = got.view);
	};
	return {
		start(start, rules) {
			syncRules(rules);
			return asked({ kind: 'start', start });
		},
		act(run, act, rules) {
			sync(run, rules);
			return asked({ kind: 'act', act });
		},
		step(run, input, rules) {
			sync(run, rules);
			const record = sampleInput(input, tick, stepReads(run, rules));
			reply = null;
			sent = record;
			transport.send({ kind: 'input', input: record });
			const got = reply as ServerMessage | null;
			if (got?.kind !== 'tick' || got.tick !== tick)
				throw new Error('net client: no reply for tick ' + tick);
			tick++;
			last = got.step.run;
			return heardBy(me, got.step);
		},
		clear() {
			transport.send({ kind: 'clear' });
		},
		get tick() {
			return tick;
		},
		get record() {
			return sent;
		},
		close() {
			off();
			transport.close();
		}
	};
}
