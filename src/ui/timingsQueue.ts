/** What waits on the device to be sent (#3864). */
import type { TimingsPart } from '../core/timings/part';
import type { TimingsStore } from '../core/timings/switch';

export const QUEUE = {
	/** Parts kept waiting, the newest. */
	parts: 4,
	/** Between two sends, ms: the relay takes one per address in five seconds. */
	gapMs: 6000
} as const;

export interface TimingsQueue {
	/** Keeps a part, in place of an earlier copy of the same one. */
	keep(part: TimingsPart): void;
	/** Sends what waits, oldest first, one at a time; `but` is still growing and stays. */
	send(but?: TimingsPart): Promise<void>;
	/** Drops everything, and whatever is on its way. */
	stop(): void;
	readonly waiting: number;
}

export function createTimingsQueue(options: {
	readonly store: TimingsStore | null;
	readonly url: string;
	readonly fetch: (url: string, init: RequestInit) => Promise<Pick<Response, 'status'>>;
	readonly wait?: (ms: number) => Promise<void>;
}): TimingsQueue {
	return {
		keep() {},
		send: () => Promise.resolve(),
		stop() {},
		waiting: options ? -1 : 0
	};
}
