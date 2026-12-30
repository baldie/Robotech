/**
 * How long the player waits for a place (Mach on #3864): from choosing it to
 * the first frame its run plays in. Choosing is leaving the title, the click on
 * joining a world, opening the page where that starts a run (a link, Start in,
 * Continue), or playing on into the next place. The wait takes in the card's
 * own least time and its fade: it is what the player sits through.
 *
 * Told once a frame what covers the world; it reads nothing itself.
 */
import { firstFrameOf, type Load, type LoadedFrom, type Place } from './part';

/** One frame, as far as a wait goes. */
export interface LoadFrame {
	/** The title is up: nothing is chosen yet. */
	readonly title: boolean;
	/** A world is being joined. */
	readonly joining: boolean;
	/** The place is loading, or its card holds the run. */
	readonly loading: boolean;
	/** Nothing covers the world and the run's clock moves. */
	readonly playable: boolean;
	readonly paused: boolean;
}

export interface LoadWatch {
	/** Once a frame: the wait that ended with it, or null. */
	frame(frame: LoadFrame, nowMs: number): Load | null;
	/** The tab was hidden: a wait under way can't be measured. */
	away(): void;
}

export function createLoadWatch(options: {
	/** The page opened on the title. */
	readonly titled: boolean;
	readonly place: () => Place;
	/** Whether the page was in the background before `ms`, before anything here ran. */
	readonly hiddenBefore: (ms: number) => boolean;
}): LoadWatch {
	let from: LoadedFrom = options.titled ? 'title' : 'page';
	/** When the wait under way began; null with none, NaN when it began before this was here to see. */
	let since: number | null = options.titled ? Number.NaN : 0;
	let spoiled = false;
	let late = true;
	const begin = (how: LoadedFrom, at: number) => {
		from = how;
		since = at;
		spoiled = false;
	};
	return {
		frame({ title, joining, loading, playable, paused }, nowMs) {
			// Joined over the title: the click counts, not the title going.
			if (joining) {
				if (from !== 'join' || since === null) begin('join', late ? Number.NaN : nowMs);
			} else if (title) begin('title', nowMs);
			else if (since === null && loading) begin('play', nowMs);
			late = false;
			if (since === null) return null;
			if (paused) spoiled = true;
			if (!playable) return null;
			const away = spoiled || (from === 'page' && options.hiddenBefore(nowMs));
			const ms = firstFrameOf(Math.round(nowMs - since), away);
			since = null;
			return { from, place: options.place(), ms };
		},
		away() {
			spoiled = true;
		}
	};
}
