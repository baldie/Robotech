/**
 * How the client's messages reach the server and its replies come back (#835).
 *
 * One interface, several pipes: the same-thread loopback here (slice 1, kept
 * for debugging and tests), a Web Worker's message channel next, a WebSocket
 * to the hosted server later. Only the pipe changes; the messages do not.
 */
import { stepReads, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { applyAct, type RunAct } from './acts';
import { sampleInput } from './input';
import type { ClientMessage, LocalSync, ServerMessage } from './messages';
import { createLocalServer, type LocalServer } from './server';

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
	 * One fixed step through the server: in place of `stepRun(run, input,
	 * rules)`, and the same `RunStep` back. Sends an amend first when `run` is
	 * not the run the server last returned (main.ts changed it between steps),
	 * and the rules when they are not the ones it holds.
	 */
	step(run: Run, input: RunInput, rules: RunRules): RunStep;
	/**
	 * What happened between steps (core/net/acts), in place of writing the run:
	 * the server applies `act` to its run, and the run back is the client's
	 * own, the same rule applied to `run`. Syncs first as `step` does.
	 */
	act(run: Run, act: RunAct, rules: RunRules): Run;
	/** The device was cleared (a new run, a suspend): the server drops its latched presses. */
	clear(): void;
	/** Runs the client replaced between steps: the authority it still holds (#813). */
	readonly amends: number;
	readonly tick: number;
	close(): void;
}

/**
 * The client of the local server. Slice 1 waits for the step's reply inside
 * `step`, so it needs a transport that answers at once (the loopback); the
 * worker slice turns this into send-now, draw-the-latest-snapshot.
 */
export function createNetClient(transport: Transport): NetClient {
	let reply: ServerMessage | null = null;
	const off = transport.onMessage((message) => {
		reply = message;
	});
	let last: Run | null = null;
	let held: RunRules | null = null;
	let amends = 0;
	let tick = 0;
	const sync = (run: Run, rules: RunRules) => {
		if (rules !== held) {
			transport.send({ kind: 'rules', rules });
			held = rules;
		}
		if (run !== last) {
			transport.send({ kind: 'amend', run });
			// The first run is the start, not a correction.
			if (last) amends++;
		}
	};
	return {
		act(run, act, rules) {
			sync(run, rules);
			transport.send({ kind: 'act', act });
			last = applyAct(run, rules, act);
			return last;
		},
		step(run, input, rules) {
			sync(run, rules);
			const record = sampleInput(input, tick, stepReads(run, rules));
			reply = null;
			transport.send({ kind: 'input', input: record });
			const got = reply as ServerMessage | null;
			if (!got || got.tick !== tick) throw new Error('net client: no reply for tick ' + tick);
			tick++;
			last = got.step.run;
			return got.step;
		},
		clear() {
			transport.send({ kind: 'clear' });
		},
		get amends() {
			return amends;
		},
		get tick() {
			return tick;
		},
		close() {
			off();
			transport.close();
		}
	};
}

/** `?netloop=on` (#835, Options > Experimental): step through the local server. Off is today's loop. */
export function pickNetLoop(search: string): boolean {
	const raw = new URLSearchParams(search).get('netloop')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}
