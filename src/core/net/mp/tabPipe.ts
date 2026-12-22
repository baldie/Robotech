/**
 * The tab pipe (#1556): the room between real pages. A `SharedWorker`'s ports
 * (#835's Worker pipe, with two ends) or, where there is no SharedWorker, a
 * `BroadcastChannel` that one page answers for. Everything that crosses is
 * copied, and checked at the door like any wire message.
 */
import type { Port } from '../port';
import type { RoomHost } from './host';
import type { RoomDown, RoomUp } from './messages';
import type { Link } from './sim';
import { isRoomUp } from './wire';

/** A channel's end as a room link: what arrives is kept only when `accept` says it is a message. */
export function portLink<Out, In>(port: Port, accept: (x: unknown) => x is In): Link<Out, In> {
	const listeners = new Set<(m: In) => void>();
	const closers = new Set<() => void>();
	let open = true;
	const hear = (event: { readonly data: unknown }) => {
		if (!open || !accept(event.data)) return;
		for (const l of listeners) l(event.data);
	};
	port.addEventListener('message', hear);
	port.start?.();
	return {
		send(message) {
			if (open) port.postMessage(message);
		},
		onMessage(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		onClose(listener) {
			closers.add(listener);
		},
		close() {
			if (!open) return;
			open = false;
			port.removeEventListener('message', hear);
			port.close?.();
			for (const c of closers) c();
		},
		get open() {
			return open;
		}
	};
}

/** What a `BroadcastChannel` is to the pipe. */
export interface Channel {
	postMessage(message: unknown): void;
	addEventListener(type: 'message', listener: (event: { readonly data: unknown }) => void): void;
	removeEventListener(type: 'message', listener: (event: { readonly data: unknown }) => void): void;
	close(): void;
}

/** A page's message to the room over the channel, or the room's to one page. */
type Envelope =
	{ readonly up: string; readonly m: unknown } | { readonly down: string; readonly m: unknown };
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

/** A page's link to the room over a channel every page shares, under its own id. */
export function broadcastLink<Out, In>(
	channel: Channel,
	id: string,
	accept: (x: unknown) => x is In
): Link<Out, In> {
	return portLink<Out, In>(
		{
			postMessage: (m) => channel.postMessage({ up: id, m } satisfies Envelope),
			addEventListener: (_, listener) => channel.addEventListener('message', wrap(listener)),
			removeEventListener: (_, listener) => channel.removeEventListener('message', wrap(listener)),
			close: () => channel.close()
		},
		accept
	);
	// The page hears only what is addressed to it, unwrapped.
	function wrap(listener: (event: { readonly data: unknown }) => void) {
		let w = wrapped.get(listener);
		if (!w)
			wrapped.set(
				listener,
				(w = (event) => {
					const e = event.data;
					if (isObject(e) && e['down'] === id) listener({ data: e['m'] });
				})
			);
		return w;
	}
}
const wrapped = new WeakMap<
	(event: { readonly data: unknown }) => void,
	(event: { readonly data: unknown }) => void
>();

/** The page that holds the room answers the channel: one connection per page id. Returns the stop. */
export function serveBroadcast(channel: Channel, host: RoomHost): () => void {
	const pages = new Map<string, (m: unknown) => void>();
	const hear = (event: { readonly data: unknown }) => {
		const e = event.data;
		if (!isObject(e) || typeof e['up'] !== 'string') return;
		const id = e['up'];
		let deliver = pages.get(id);
		if (!deliver) {
			const listeners = new Set<(m: RoomUp) => void>();
			const closers = new Set<() => void>();
			let open = true;
			const link: Link<RoomDown, RoomUp> = {
				send: (m) => {
					if (open) channel.postMessage({ down: id, m } satisfies Envelope);
				},
				onMessage(listener) {
					listeners.add(listener);
					return () => listeners.delete(listener);
				},
				onClose: (listener) => closers.add(listener),
				close() {
					if (!open) return;
					open = false;
					pages.delete(id);
					for (const c of closers) c();
				},
				get open() {
					return open;
				}
			};
			deliver = (m) => {
				if (!isRoomUp(m)) return;
				for (const l of listeners) l(m);
				if (m.kind === 'bye') link.close();
			};
			pages.set(id, deliver);
			host.connect(link);
		}
		deliver(e['m']);
	};
	channel.addEventListener('message', hear);
	return () => channel.removeEventListener('message', hear);
}
