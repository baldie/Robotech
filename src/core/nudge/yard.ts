/**
 * Mission text in the yard on Earth (#3830): when each line is due, on the sim
 * clock. For whoever has never heard of Protoculture or a Cyclone: find the
 * canister, pour it in, and, if they still only stand there, get on.
 *
 * What the Invid do when the engine starts is theirs to find out: no line hints
 * at it (#2734), and there is none once the yard is over.
 *
 * Whoever does as a line asks never sees it twice. It goes the moment it is
 * done, and comes back after a while, or as they get on the Cyclone dry.
 */
import type { Vec3 } from '../math';
import type { LineId, LineUp, MissionText } from './lines';

/** Every number is Scout's pick (#3830), there to change by playing. */
export const YARD_NUDGE = {
	/** The yard is the player's this long before the first line. */
	firstMs: 2000,
	/** Each line stays up this long. */
	holdMs: 5000,
	/** Still not done this long after it went, and it comes back. */
	againMs: 30_000,
	/** Fuel in the tank and nobody on it for this long, and they are told to get on. */
	boardMs: 10_000
};

/** What there is to do next in the yard, each with a line of its own. */
type Errand = Extract<LineId, 'fuel' | 'refuel' | 'board'>;

/** The mission text on a run in the yard (`Run.nudge`). */
export interface YardNudge {
	readonly line: LineUp | null;
	/** The lines that do not greet this device (`RunStart.told`). */
	readonly told: readonly LineId[];
	/** What they are to do now; null before the yard is theirs, and on the Cyclone. */
	readonly errand: Errand | null;
	/** How long they have been at it with no line up: since the last one went, if one has. */
	readonly quietMs: number;
	/** Its line has been up. */
	readonly asked: boolean;
	/** Where the Cyclone stands, while it is marked: from the pour's line coming back till there is fuel in it. */
	readonly bike: Vec3 | null;
	/** Space's (./space): there is no way to show here. */
	readonly way: null;
}

/** What a step sees of the run. */
export interface YardSeen {
	/** The yard is the player's: not the landing, the engine, the turn or the ride, and they are alive. */
	readonly free: boolean;
	/** They have something to pour. */
	readonly carrying: boolean;
	/** There is fuel in the Cyclone, and it is going in now. */
	readonly fuelled: boolean;
	readonly pouring: boolean;
	/** On the Cyclone, with fuel in it. */
	readonly riding: boolean;
	/** They got on this step and it was dry (#4095). */
	readonly triedDry: boolean;
	readonly bike: Vec3 | null;
}

export const createYardNudge = (told: readonly LineId[] = []): YardNudge => ({
	line: null,
	told,
	errand: null,
	quietMs: 0,
	asked: false,
	bike: null,
	way: null
});

function errandOf({ free, carrying, fuelled, riding }: YardSeen): Errand | null {
	if (!free || riding) return null;
	if (fuelled) return 'board';
	return carrying ? 'refuel' : 'fuel';
}

/** One fixed step: the line that is due, if any. Never two at once: there is one thing to do next. */
export function stepYard(n: YardNudge, seen: YardSeen, dtMs: number, text: MissionText): YardNudge {
	const errand = errandOf(seen);
	// Done, whatever it was: its line is gone, and the next one's time starts.
	if (errand !== n.errand) n = { ...createYardNudge(n.told), errand };
	if (!errand) return n;
	const known = text === 'first' && n.told.includes(errand);
	const up = (again: boolean): YardNudge => ({
		...n,
		line: { id: errand, ms: 0 },
		quietMs: 0,
		asked: true,
		bike: again && errand === 'refuel' ? seen.bike : n.bike
	});
	if (seen.triedDry) return up(true);
	if (n.line) {
		const ms = n.line.ms + dtMs;
		return { ...n, line: ms < YARD_NUDGE.holdMs ? { ...n.line, ms } : null };
	}
	// Still pouring is not standing about.
	const quietMs = seen.pouring ? 0 : n.quietMs + dtMs;
	const again = n.asked || known;
	return quietMs >= (again ? YARD_NUDGE.againMs : FIRST[errand]) ? up(again) : { ...n, quietMs };
}

/** How long each waits before its first showing. */
const FIRST: Readonly<Record<Errand, number>> = {
	fuel: YARD_NUDGE.firstMs,
	refuel: 0,
	board: YARD_NUDGE.boardMs
};
