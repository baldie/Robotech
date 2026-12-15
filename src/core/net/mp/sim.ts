/**
 * The simulated pipe (#1556, spec section 11): two ends of a channel on a
 * manual clock, delivering by its options and its seed. Delay, jitter, drop,
 * duplicates, reordering, stalls and a hard disconnect, so lag and loss are
 * tested here and not left for play. A WebSocket never drops or reorders
 * (loss shows as a stall, then a burst): the stall cases model the real pipe,
 * the drop cases prove the protocol does not lean on a reliability it may lose.
 */
import { seeded } from '../../breach/random';
import type { ManualClock } from './clock';

/** One end of a channel: what it sends goes to the other end. */
export interface Link<Out, In> {
	send(message: Out): void;
	/** Every message that arrives; returns the unsubscribe. */
	onMessage(listener: (message: In) => void): () => void;
	/** Hears the channel go down (either end closed it, or the pipe was cut). */
	onClose(listener: () => void): void;
	/** Closes the channel, both ends. */
	close(): void;
	readonly open: boolean;
}

export interface SimOptions {
	/** Milliseconds each message takes. */
	readonly delay?: number;
	/** Each message's delay moves by up to this many milliseconds either way. */
	readonly jitter?: number;
	/** The chance a message is lost, 0..1. */
	readonly drop?: number;
	/** The chance a message arrives twice, 0..1. */
	readonly duplicate?: number;
	/** Jittered messages may overtake each other (an ordered pipe holds them back). */
	readonly reorder?: boolean;
	/** Windows (from `at`, for `ms`) in which nothing arrives: what was due then arrives at the end, in a burst. */
	readonly stalls?: readonly { readonly at: number; readonly ms: number }[];
	/** The channel goes down for good at this time. */
	readonly disconnectAt?: number;
	readonly seed?: number;
}

/** Both ends of a simulated pipe: the client's and the server's. */
export interface SimTransport<Up, Down> {
	readonly client: Link<Up, Down>;
	readonly server: Link<Down, Up>;
}

export function createSimTransport<Up, Down>(
	clock: ManualClock,
	options: SimOptions = {}
): SimTransport<Up, Down> {
	// Stub (#1556, test first): a pipe that delivers nothing.
	void seeded;
	void clock;
	void options;
	const end = <Out, In>(): Link<Out, In> => ({
		send() {},
		onMessage: () => () => {},
		onClose() {},
		close() {},
		open: false
	});
	return { client: end<Up, Down>(), server: end<Down, Up>() };
}
