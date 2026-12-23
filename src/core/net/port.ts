/**
 * The local server across a real message channel (#835 slice 2, Decision 0019).
 *
 * A Web Worker, a `MessagePort` and (later) a WebSocket's wrapper all speak the
 * same small shape: post a message, hear messages. `createPortTransport` is the
 * client's end of such a channel and `servePort` the server's. Everything that
 * crosses is copied (`structuredClone` for a worker), so only the wire messages
 * may: a `LocalSync` (`rules`) carries the page's own code,
 * and is refused at both ends rather than half-copied.
 *
 * Not used by the game yet: the client still waits for each step's reply
 * (the plan's slice 2, send-now and draw the latest snapshot, comes first).
 * Until then the same-thread loopback (core/net/transport) is single player's
 * pipe.
 */
import { NET_VERSION, PRESSES, type ClientMessage, type ServerMessage } from './messages';
import { isRunAct } from './acts';
import { isRunStart } from './start';
import { isRulesData } from './rules';
import type { LocalServer } from './server';
import type { Transport } from './transport';

/** What a message event carries: the copy that crossed. */
export interface PortEvent {
	readonly data: unknown;
}

/**
 * One end of a message channel: a `Worker`, a worker's own global scope, a
 * `MessagePort` (the browser's or node's). `start` is a `MessagePort`'s, which
 * queues messages until it is called.
 */
export interface Port {
	postMessage(message: unknown): void;
	addEventListener(type: 'message', listener: (event: PortEvent) => void): void;
	removeEventListener(type: 'message', listener: (event: PortEvent) => void): void;
	start?(): void;
	close?(): void;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isPress = (x: unknown) => (PRESSES as readonly unknown[]).includes(x);

/**
 * True when `x` is a message the server takes off the wire: an input record
 * of the right shape, the rules' data, a start, an act, or a clear. Anything else (a `LocalSync`, a stranger's
 * post, a record from another protocol version) is not.
 */
export function isClientMessage(x: unknown): x is ClientMessage {
	if (!isRecord(x)) return false;
	if (x['kind'] === 'clear') return true;
	if (x['kind'] === 'world') return isRulesData(x['world']);
	if (x['kind'] === 'act') return isRunAct(x['act']);
	if (x['kind'] === 'start') return isRunStart(x['start']);
	if (x['kind'] !== 'input' || !isRecord(x['input'])) return false;
	const r = x['input'];
	return (
		r['v'] === NET_VERSION &&
		typeof r['tick'] === 'number' &&
		Array.isArray(r['presses']) &&
		r['presses'].every(isPress) &&
		(r['stick'] === null || isRecord(r['stick'])) &&
		isRecord(r['held'])
	);
}

/** True when `x` is a server's reply: a step for a tick, or the view after a start or an act. */
export function isServerMessage(x: unknown): x is ServerMessage {
	if (!isRecord(x)) return false;
	if (x['kind'] === 'view') return isRecord(x['view']);
	return x['kind'] === 'tick' && typeof x['tick'] === 'number' && isRecord(x['step']);
}

/**
 * The client's end of a channel to the server. Replies arrive when the channel
 * delivers them, not before `send` returns: a client on this transport sends
 * its record and draws from the latest snapshot (the plan's slice 2), so the
 * waiting `createNetClient` of slice 1 cannot drive it.
 */
export function createPortTransport(port: Port): Transport {
	const listeners = new Set<(message: ServerMessage) => void>();
	const hear = (event: PortEvent) => {
		if (!isServerMessage(event.data)) return;
		for (const l of listeners) l(event.data);
	};
	port.addEventListener('message', hear);
	port.start?.();
	let open = true;
	return {
		send(message) {
			if (!open) throw new Error('port transport: closed');
			if (message.kind === 'rules')
				throw new Error(`port transport: '${message.kind}' is same-thread only, never on the wire`);
			port.postMessage(message);
		},
		onMessage(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		close() {
			open = false;
			listeners.clear();
			port.removeEventListener('message', hear);
			port.close?.();
		}
	};
}

/**
 * The server's end: every wire message in to `server`, every reply posted
 * back. What is not a wire message is dropped, never stepped. Returns the stop.
 */
export function servePort(port: Port, server: LocalServer): () => void {
	const hear = (event: PortEvent) => {
		if (!isClientMessage(event.data)) return;
		const reply = server.receive(event.data);
		if (reply) port.postMessage(reply);
	};
	port.addEventListener('message', hear);
	port.start?.();
	return () => port.removeEventListener('message', hear);
}
