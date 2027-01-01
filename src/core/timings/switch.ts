/**
 * Send timings to Mach (#3864): whether this page records its sessions, and the
 * Dev section's switch. In the main chunk; the recorder is its own
 * (`ui/timings`), which `load` fetches only when it is to run.
 *
 * On by itself on David's unlocked devices (#1597), on the live game only. A
 * friend's device never records, never sends and never downloads the recorder.
 */

import type { LoadFrame } from './loads';
import { isDay, LIVE_ORIGINS } from './part';

/** Off when '0'; anything else, or nothing, is on. */
export const TIMINGS_KEY = 'robotech.timings.send';
/** The day of the last session the relay took. */
export const TIMINGS_SENT_KEY = 'robotech.timings.sent';
/** What has not been sent yet (ui/timingsQueue). */
export const TIMINGS_QUEUE_KEY = 'robotech.timings.queue';

export type TimingsStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type TimingsMode = 'off' | 'send' | 'dry';

export interface TimingsWhere {
	readonly unlocked: boolean;
	readonly store: TimingsStore | null;
	readonly origin: string;
	/** `navigator.webdriver`: a script drives the page. */
	readonly automated: boolean;
	readonly search: string;
}

/**
 * Whether this page records. `view`: `?timings=dry` records and sends nothing,
 * for a tool that measures what recording costs (tools/perf/timingsCost.ts), on
 * an unlocked device only; `?timings=off` turns it off for the visit.
 */
export function timingsMode(where: TimingsWhere, on = storedOn(where.store)): TimingsMode {
	if (!where.unlocked) return 'off';
	const word = new URLSearchParams(where.search).get('timings')?.trim().toLowerCase();
	if (word === 'dry') return 'dry';
	if (word === 'off' || !on || where.automated) return 'off';
	return LIVE_ORIGINS.includes(where.origin) ? 'send' : 'off';
}

function storedOn(store: TimingsStore | null): boolean {
	try {
		return store?.getItem(TIMINGS_KEY) !== '0';
	} catch {
		return true;
	}
}

/** The running recorder, as the page feeds it. */
export interface TimingsRecorder {
	/** True while nothing is being played: paused, or on the title. */
	idle: boolean;
	/** True while something hides the world, such as the loading card: a wait, not play. */
	covered: boolean;
	/** Once a frame, what stands between the player and the place: times the waits. */
	frame(frame: LoadFrame): void;
	step(clockMs: number, step: object): void;
	/** A building fell this far off, m. */
	fell(metres: number): void;
	/** Ends it: nothing more is recorded, kept or sent. */
	stop(): void;
}

export interface TimingsSwitch {
	readonly live: TimingsRecorder | null;
	/** What the menu's row shows. */
	row(): { readonly on: boolean; readonly about: string };
	set(on: boolean): void;
	/** The device is being locked: off, with nothing left behind. */
	forget(): void;
}

export function createTimingsSwitch(
	where: TimingsWhere,
	load: (mode: 'send' | 'dry') => Promise<TimingsRecorder>
): TimingsSwitch {
	const { store } = where;
	let on = storedOn(store);
	let live: TimingsRecorder | null = null;
	/** Counts starts and stops: a recorder that lands after a stop is not wanted. */
	let turn = 0;
	const attempt = (f: () => void) => {
		try {
			f();
		} catch {
			// A store that refuses: the change holds for this visit.
		}
	};
	const start = () => {
		const mode = timingsMode(where, on);
		if (mode === 'off' || live) return;
		const mine = ++turn;
		load(mode).then(
			(recorder) => {
				if (mine === turn) live = recorder;
				else recorder.stop();
			},
			// Offline, or a deploy took the chunk away: this visit is not recorded.
			() => {}
		);
	};
	const stop = () => {
		turn++;
		live?.stop();
		live = null;
		attempt(() => store?.removeItem(TIMINGS_QUEUE_KEY));
	};
	start();
	return {
		get live() {
			return live;
		},
		row() {
			let sent: string | null = null;
			attempt(() => (sent = store?.getItem(TIMINGS_SENT_KEY) ?? null));
			const words = [
				'How the game ran on this device, for Mach: never names, chat or anything typed',
				isDay(sent) ? `last sent ${sent}` : 'none sent yet'
			];
			if (!LIVE_ORIGINS.includes(where.origin))
				words.push('from the live game only, not this copy');
			words.push('#3864');
			return { on, about: words.join(' · ') };
		},
		set(next) {
			on = next;
			attempt(() => (on ? store?.removeItem(TIMINGS_KEY) : store?.setItem(TIMINGS_KEY, '0')));
			if (on) start();
			else stop();
		},
		forget() {
			stop();
			attempt(() => store?.removeItem(TIMINGS_KEY));
			attempt(() => store?.removeItem(TIMINGS_SENT_KEY));
		}
	};
}
