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
	/**
	 * The pipe can lose a message (spec section 4.3): the client then repeats
	 * what the room has not acknowledged. Absent or false: ordered and reliable.
	 */
	readonly lossy?: boolean;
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
	/** Says the pipe can lose a message whatever `drop` is (default: when `drop` is above 0). */
	readonly lossy?: boolean;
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
	const random = seeded(options.seed ?? 1);
	const lossy = options.lossy ?? (options.drop ?? 0) > 0;
	let open = true;
	const closers = new Set<() => void>();
	const shut = () => {
		if (!open) return;
		open = false;
		for (const c of closers) c();
	};
	if (options.disconnectAt !== undefined) clock.at(options.disconnectAt, shut);
	const stalled = (at: number) => {
		for (const s of options.stalls ?? []) if (at >= s.at && at < s.at + s.ms) return s.at + s.ms;
		return at;
	};
	function end<Out, In>(
		listeners: Set<(m: In) => void>,
		far: Set<(m: Out) => void>
	): Link<Out, In> {
		let last = 0;
		return {
			send(message) {
				// Every draw is made whatever the options, so one option never shifts another's luck.
				const lost = random() < (options.drop ?? 0);
				const shake = (random() * 2 - 1) * (options.jitter ?? 0);
				const twice = random() < (options.duplicate ?? 0);
				if (!open || lost) return;
				let at = Math.max(clock.now, clock.now + (options.delay ?? 0) + shake);
				if (!options.reorder) at = Math.max(at, last);
				at = stalled(at);
				last = Math.max(last, at);
				const copy = structuredClone(message);
				const deliver = () => {
					if (!open) return;
					for (const l of far) l(structuredClone(copy));
				};
				clock.at(at, deliver);
				if (twice) clock.at(at, deliver);
			},
			onMessage(listener) {
				listeners.add(listener);
				return () => listeners.delete(listener);
			},
			onClose(listener) {
				closers.add(listener);
			},
			close: shut,
			get open() {
				return open;
			},
			lossy
		};
	}
	const toClient = new Set<(m: Down) => void>();
	const toServer = new Set<(m: Up) => void>();
	return { client: end<Up, Down>(toClient, toServer), server: end<Down, Up>(toServer, toClient) };
}
