/**
 * The tab pipe (#1556): the room between real pages. A `SharedWorker`'s ports
 * (#835's Worker pipe, with two ends) or, where there is no SharedWorker, a
 * `BroadcastChannel` that one page answers for. Everything that crosses is
 * copied, and checked at the door like any wire message.
 */
import type { Port } from '../port';
import type { RoomHost } from './host';
import type { Link } from './sim';

/** A channel's end as a room link: what arrives is kept only when `accept` says it is a message. */
export function portLink<Out, In>(port: Port, accept: (x: unknown) => x is In): Link<Out, In> {
	// Stub (#1556, test first).
	void port;
	void accept;
	return { send() {}, onMessage: () => () => {}, onClose() {}, close() {}, open: false };
}

/** What a `BroadcastChannel` is to the pipe. */
export interface Channel {
	postMessage(message: unknown): void;
	addEventListener(type: 'message', listener: (event: { readonly data: unknown }) => void): void;
	removeEventListener(type: 'message', listener: (event: { readonly data: unknown }) => void): void;
	close(): void;
}

/** A page's link to the room over a channel every page shares, under its own id. */
export function broadcastLink<Out, In>(
	channel: Channel,
	id: string,
	accept: (x: unknown) => x is In
): Link<Out, In> {
	// Stub (#1556, test first).
	void channel;
	void id;
	void accept;
	return { send() {}, onMessage: () => () => {}, onClose() {}, close() {}, open: false };
}

/** The page that holds the room answers the channel: one connection per page id. Returns the stop. */
export function serveBroadcast(channel: Channel, host: RoomHost): () => void {
	// Stub (#1556, test first).
	void channel;
	void host;
	return () => {};
}
