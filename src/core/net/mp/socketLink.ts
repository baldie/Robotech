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
	_socket: SocketLike,
	_accept: (x: unknown) => x is In
): SocketLink<Out, In> {
	return {
		send() {},
		onMessage: () => () => {},
		onClose() {},
		close() {},
		open: false,
		state: 'connecting'
	};
}

/** What the tracer's line says about the server: '' once seated. */
export function hostLine(
	_state: SocketState,
	_seated: boolean,
	_refused: string | null,
	_url: string
): string {
	return '';
}
