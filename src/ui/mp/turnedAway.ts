/**
 * Why a join came to nothing once its city stood (#3344). That join ends in a
 * reload (./enterWorld), so the line is kept in this tab for the next title to
 * say, once. View only: the room gave the seat up, this only tells the player.
 */
type NoteStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The seat went because the tab was left hidden. */
export const AWAY_TOO_LONG = 'You were away too long, so your place was given up.';
/** The server is there and the world never came. */
export const NO_ANSWER = 'That world did not answer.';

const NOTE_KEY = 'robotech.turnedAway';

/** Never throws: with storage blocked the title just says nothing. */
export function leaveNote(store: NoteStore | null, why: string): void {
	try {
		store?.setItem(NOTE_KEY, why);
	} catch {
		// Nothing to do: the title comes without it.
	}
}

/** The line the last join left, cleared as it is read. */
export function takeNote(store: NoteStore | null): string | null {
	try {
		const why = store?.getItem(NOTE_KEY) || null;
		store?.removeItem(NOTE_KEY);
		return why;
	} catch {
		return null;
	}
}

/** A world this tab is on its way back to (#4494), and what to say there of the game just lost. */
export interface WayBack {
	readonly world: string;
	readonly said: string;
}

const BACK_KEY = 'robotech.wayBack';

/** Everybody was down, and the page starts over: the next title goes straight back to that world's lobby. */
export function leaveWayBack(store: NoteStore | null, back: WayBack): void {
	try {
		store?.setItem(BACK_KEY, JSON.stringify(back));
	} catch {
		// Blocked storage: the title comes up, and the world is on its list.
	}
}

/** The way back left for this page, cleared as it is read. */
export function takeWayBack(store: NoteStore | null): WayBack | null {
	try {
		const left = JSON.parse(store?.getItem(BACK_KEY) ?? 'null') as Partial<WayBack> | null;
		store?.removeItem(BACK_KEY);
		return typeof left?.world === 'string' && typeof left.said === 'string'
			? { world: left.world, said: left.said }
			: null;
	} catch {
		return null;
	}
}

/**
 * Hidden this long, a page may have been frozen, and the room frees a silent
 * seat after 30 s with no word to it (core/net/mp/room `HOLD_TICKS`).
 */
const AWAY_MS = 30_000;

export interface AwayWatch {
	/** Hidden now. */
	readonly hidden: boolean;
	/** Hidden for long enough, in one go, to have lost the seat by it. */
	readonly long: boolean;
	stop(): void;
}

/** Watches how long the page is hidden, from now until `stop`. */
export function watchAway(page: Document | undefined = globalThis.document): AwayWatch {
	let since = page?.hidden ? Date.now() : null;
	let longest = 0;
	const count = () => {
		if (since !== null) longest = Math.max(longest, Date.now() - since);
	};
	const turned = () => {
		count();
		since = page?.hidden ? (since ?? Date.now()) : null;
	};
	page?.addEventListener('visibilitychange', turned);
	return {
		get hidden() {
			return !!page?.hidden;
		},
		get long() {
			count();
			return longest >= AWAY_MS;
		},
		stop: () => page?.removeEventListener('visibilitychange', turned)
	};
}
