/**
 * What waits on the device to be sent to Mach (#3864): the last few parts of a
 * session, in localStorage, so a tab closed without warning loses at most the
 * time since the last copy. Every failure is silent: play carries on.
 */
import { isPart, type Stretch, type TimingsPart } from '../core/timings/part';
import { TIMINGS_QUEUE_KEY, TIMINGS_SENT_KEY, type TimingsStore } from '../core/timings/switch';

export const QUEUE = {
	/** Parts kept waiting, the newest. */
	parts: 4,
	/** Between two sends, ms: the relay takes one per address in five seconds. */
	gapMs: 6000
} as const;

/** The relay will never take this one: not a part, or too large. */
const HOPELESS: readonly number[] = [400, 413];

export interface TimingsQueue {
	/** Keeps a part, in place of an earlier copy of the same one. */
	keep(part: TimingsPart): void;
	/** Sends what waits, oldest first, one at a time; `growing` says which part is still being added to, and that one stays. */
	send(growing?: () => TimingsPart | undefined): Promise<void>;
	/** Drops everything, and whatever is on its way. */
	stop(): void;
	readonly waiting: number;
}

/**
 * The part as a relay from before `chip` (#4561) takes it. The relay follows the page (#2602), so
 * for some minutes after a release, or longer if its deploy fails, it holds a part to an older list.
 */
function forOlderRelay(part: TimingsPart): TimingsPart | null {
	if (part.stretches.every((s) => s.chip === undefined)) return null;
	const stretches = part.stretches.map((s) => {
		const rest: { -readonly [K in keyof Stretch]: Stretch[K] } = { ...s };
		delete rest.chip;
		return rest;
	});
	return { ...part, stretches };
}

const same = (a: TimingsPart, b: TimingsPart) => a.id === b.id && a.part === b.part;

export function createTimingsQueue(options: {
	readonly store: TimingsStore | null;
	readonly url: string;
	readonly fetch: (url: string, init: RequestInit) => Promise<Pick<Response, 'status'>>;
	readonly wait?: (ms: number) => Promise<void>;
}): TimingsQueue {
	const { store } = options;
	const wait = options.wait ?? ((ms) => new Promise<void>((done) => setTimeout(done, ms)));
	const off = new AbortController();
	/** What the device would not store: held for this visit only. */
	let held: readonly TimingsPart[] = [];
	let sending = false;

	// Read back each time: another tab of his may keep parts here too.
	const read = (): readonly TimingsPart[] => {
		let kept: readonly TimingsPart[] = [];
		try {
			const stored: unknown = JSON.parse(store?.getItem(TIMINGS_QUEUE_KEY) ?? '[]');
			if (Array.isArray(stored)) kept = stored.filter(isPart);
		} catch {
			// Blocked, or not ours: nothing waits there.
		}
		return [...kept.filter((p) => !held.some((h) => same(h, p))), ...held].slice(-QUEUE.parts);
	};
	const write = (parts: readonly TimingsPart[]) => {
		held = [];
		try {
			if (!store) held = parts;
			else if (parts.length) store.setItem(TIMINGS_QUEUE_KEY, JSON.stringify(parts));
			else store.removeItem(TIMINGS_QUEUE_KEY);
		} catch {
			held = parts;
		}
	};
	const drop = (part: TimingsPart) => write(read().filter((p) => !same(p, part)));

	return {
		get waiting() {
			return read().length;
		},
		keep(part) {
			if (off.signal.aborted) return;
			const parts = [...read()];
			const at = parts.findIndex((p) => same(p, part));
			if (at < 0) parts.push(part);
			else parts[at] = part;
			write(parts.slice(-QUEUE.parts));
		},
		async send(growing) {
			if (sending || off.signal.aborted) return;
			sending = true;
			try {
				for (let first = true; ; first = false) {
					// Asked afresh each time: a part may be first kept while this one is on its way.
					const next = () => {
						const open = growing?.();
						return read().find((p) => !open || !same(p, open));
					};
					if (!next()) return;
					if (!first) await wait(QUEUE.gapMs);
					const part = next();
					if (!part || off.signal.aborted) return;
					// Plain text, so the browser asks the relay nothing first: a closing page has no time for it.
					const { status } = await options.fetch(options.url, {
						method: 'POST',
						body: JSON.stringify(part),
						keepalive: true,
						credentials: 'omit',
						signal: off.signal
					});
					if (off.signal.aborted) return;
					if (status === 200 || status === 201) {
						drop(part);
						try {
							store?.setItem(TIMINGS_SENT_KEY, part.day);
						} catch {
							// The menu says an older day.
						}
					} else if (HOPELESS.includes(status)) {
						// Kept so on the device too: if the page closes first, the next visit sends it.
						const older = forOlderRelay(part);
						if (older) write(read().map((p) => (same(p, part) ? older : p)));
						else drop(part);
					} else return;
				}
			} catch {
				// Offline, or called off: what waits goes next time.
			} finally {
				sending = false;
			}
		},
		stop() {
			off.abort();
			held = [];
			try {
				store?.removeItem(TIMINGS_QUEUE_KEY);
			} catch {
				// Nothing to drop.
			}
		}
	};
}
