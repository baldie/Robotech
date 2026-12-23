/**
 * How the client's messages reach the server and its replies come back (#835).
 *
 * One interface, several pipes: the same-thread loopback here (slice 1, kept
 * for debugging and tests), a Web Worker's message channel next, a WebSocket
 * to the hosted server later. Only the pipe changes; the messages do not.
 */
import { heardBy, type Heard } from '../players/events';
import { SOLO, type PlayerId } from '../players/id';
import { stepReads, type Run, type RunInput, type RunRules } from '../run';
import { applyAct, type RunAct } from './acts';
import { startRun, type RunStart } from './start';
import { sampleInput } from './input';
import type { ClientMessage, InputRecord, LocalSync, ServerMessage } from './messages';
import { createLocalServer, type LocalServer } from './server';

export interface Transport {
	/** A message to the server. `LocalSync` only where the server shares the page's thread. */
	send(message: ClientMessage | LocalSync): void;
	/** Every reply from the server; returns the unsubscribe. */
	onMessage(listener: (message: ServerMessage) => void): () => void;
	close(): void;
	/**
	 * The server's own run, only where the server shares the page's thread
	 * (the loopback). The client then holds that very object after a start
	 * or an act, as the in-page loop held its own, rather than an equal copy
	 * (#1176): the page's render side tells some things apart by reference,
	 * and a copy made the first step after a start look new (a stray tracer
	 * in the city-hullseat and city-depot shots). A pipe that copies (a
	 * worker, a socket) leaves it out and the client builds its own.
	 */
	run?(): Run | null;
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
		},
		run: () => server.run
	};
}

export interface NetClient {
	/**
	 * A new run (core/net/start): the server builds it from `start` under
	 * `rules`, and the run back is the client's own, the same build. Every run
	 * the client steps begins here.
	 */
	start(start: RunStart, rules: RunRules): Run;
	/**
	 * One fixed step through the server: in place of `stepRun(run, input,
	 * rules)`, and back what this page's player hears of it (#2428, `heardBy`):
	 * the same `RunStep`, and the facts of it (`Facts`). Sends the rules first
	 * when they are not the ones the server holds.
	 */
	step(run: Run, input: RunInput, rules: RunRules): Heard;
	/**
	 * What happened between steps (core/net/acts), in place of writing the run:
	 * the server applies `act` to its run, and the run back is the client's
	 * own, the same rule applied to `run`.
	 */
	act(run: Run, act: RunAct, rules: RunRules): Run;
	/** The device was cleared (a new run, a suspend): the server drops its latched presses. */
	clear(): void;
	readonly tick: number;
	/**
	 * The record the last step sent (#1556): the multiplayer tracer relays it
	 * to the room. Null before the first step.
	 */
	readonly record: InputRecord | null;
	close(): void;
}

/**
 * The client of the local server. Slice 1 waits for the step's reply inside
 * `step`, so it needs a transport that answers at once (the loopback); the
 * worker slice turns this into send-now, draw-the-latest-snapshot.
 *
 * `me` is the page's own player: what the page answers a step with is theirs,
 * the world's or a foe's, never a teammate's (#2428).
 *
 * The client holds no authority over the run (#813): it steps and acts only
 * on the run it last got back, and a run changed behind its back (a write
 * outside `start`, `step` and `act`) throws rather than drift from the server.
 */
export function createNetClient(transport: Transport, me: PlayerId = SOLO): NetClient {
	let reply: ServerMessage | null = null;
	const off = transport.onMessage((message) => {
		reply = message;
	});
	let last: Run | null = null;
	let held: RunRules | null = null;
	let tick = 0;
	let sent: InputRecord | null = null;
	const syncRules = (rules: RunRules) => {
		if (rules === held) return;
		transport.send({ kind: 'rules', rules });
		held = rules;
	};
	const sync = (run: Run, rules: RunRules) => {
		syncRules(rules);
		if (run !== last)
			throw new Error('net client: the run changed between steps without a start or an act (#835)');
	};
	return {
		start(start, rules) {
			syncRules(rules);
			transport.send({ kind: 'start', start });
			last = transport.run?.() ?? startRun(rules, start);
			return last;
		},
		act(run, act, rules) {
			sync(run, rules);
			transport.send({ kind: 'act', act });
			last = transport.run?.() ?? applyAct(run, rules, act);
			return last;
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
