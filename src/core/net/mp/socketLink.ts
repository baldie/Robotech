/**
 * The page's end of a WebSocket as a room link (#1799, spec section 4.8):
 * JSON each way, checked at the door like any wire message. A WebSocket is
 * ordered and reliable, so the link is not `lossy`. Sends made while it is
 * still connecting wait for the open; a socket that never opens (no server)
 * closes the link, and the tracer says it is offline. Nothing waits on it.
 */
import type { Link } from './sim';

/** What the page needs of the browser's `WebSocket` (and Node's, in tests). */
export interface SocketLike {
	readonly readyState: number;
	send(data: string): void;
	close(): void;
	addEventListener(type: 'open' | 'close' | 'error', listener: () => void): void;
	addEventListener(type: 'message', listener: (event: { readonly data: unknown }) => void): void;
}

export type SocketState = 'connecting' | 'open' | 'closed';

export interface SocketLink<Out, In> extends Link<Out, In> {
	readonly state: SocketState;
}

export function socketLink<Out, In>(
	socket: SocketLike,
	accept: (x: unknown) => x is In
): SocketLink<Out, In> {
	const listeners = new Set<(m: In) => void>();
	const closers = new Set<() => void>();
	let state: SocketState = 'connecting';
	let waiting: string[] = [];
	const shut = () => {
		if (state === 'closed') return;
		state = 'closed';
		waiting = [];
		for (const c of closers) c();
	};
	socket.addEventListener('open', () => {
		if (state !== 'connecting') return;
		state = 'open';
		for (const text of waiting) socket.send(text);
		waiting = [];
	});
	socket.addEventListener('message', (event) => {
		if (state !== 'open' || typeof event.data !== 'string') return;
		let message: unknown;
		try {
			message = JSON.parse(event.data);
		} catch {
			return;
		}
		if (!accept(message)) return;
		for (const l of listeners) l(message);
	});
	socket.addEventListener('error', shut);
	socket.addEventListener('close', shut);
	return {
		send(message) {
			const text = JSON.stringify(message);
			if (state === 'open') socket.send(text);
			else if (state === 'connecting') waiting.push(text);
		},
		onMessage(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		onClose(listener) {
			closers.add(listener);
		},
		close() {
			if (state === 'closed') return;
			socket.close();
			shut();
		},
		get open() {
			return state !== 'closed';
		},
		get state() {
			return state;
		}
	};
}

/** What the tracer's line says about the server: '' once seated. */
export function hostLine(
	state: SocketState,
	seated: boolean,
	refused: string | null,
	url: string
): string {
	if (state === 'closed') return `Offline: no multiplayer server at ${url}`;
	if (refused === 'version') return 'The server is newer than this page. Reload to update';
	if (refused) return `The server refused this page: ${refused}`;
	if (state === 'connecting') return `Connecting to ${url}…`;
	return seated ? '' : `Joining ${url}…`;
}
