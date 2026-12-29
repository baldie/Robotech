/**
 * Send timings to Mach (#3864): whether this page records its sessions, and the
 * Dev section's switch. In the main chunk; the recorder is its own
 * (`ui/timings`), which `load` fetches only when it is to run.
 *
 * On by itself on David's unlocked devices (#1597), on the live game only. A
 * friend's device never records, never sends and never downloads the recorder.
 */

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

export function timingsMode(where: TimingsWhere): TimingsMode {
	return where.unlocked ? 'off' : 'dry';
}

/** The running recorder, as the page feeds it. */
export interface TimingsRecorder {
	/** True while nothing is being played: paused, or on the title. */
	idle: boolean;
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
	return {
		live: null,
		row: () => ({ on: !load, about: where.origin.slice(0, 0) }),
		set() {},
		forget() {}
	};
}
