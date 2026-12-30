import type { Vec3 } from '../math';
import type { Sdf1Layout } from '../mission/breach';
import type { Phase } from '../mission/sequencer';
import type { LineId, LineUp, MissionText } from './lines';

/** Every number is Scout's pick (#3829), there to change by playing. */
export const NUDGE = {
	/** "Chase the intruder" stays up this long. */
	holdMs: 4000,
	/** Far behind: this share of the distance the intruder waits at (its patrol ends there too). */
	farShare: 0.9,
	/** This long far behind without getting closer, and the first line comes back, once. */
	chaseLostMs: 15_000,
	/** Getting closer to the intruder is by more than this, metres. */
	chaseGain: 20,
	/** This long without getting nearer to the hole than before, and the breach line comes up. */
	breachLostMs: 10_000,
	/** Getting nearer to the hole is by more than this, metres. */
	breachGain: 10,
	/** Heading there: this much closer than while the line was up, metres, and it goes. */
	headingM: 100,
	/** Gone, the breach line stays away this long. */
	breachRestMs: 20_000,
	/** How often the way round to the hole is looked for again. */
	wayMs: 250
};

/** The way to the hole from where the player is. */
export interface Way {
	/** Where to head now: the hole, or while the ship is between, the next point round it. */
	readonly at: Vec3;
	/** What is left from there to the hole, metres. */
	readonly rest: number;
}

/** The mission text on a run (`Run.nudge`): the line up, and what core keeps to know who is lost. */
export interface Nudge {
	readonly line: LineUp | null;
	/** The lines that do not greet this device (`RunStart.told`). */
	readonly told: readonly LineId[];
	/** "Chase the intruder" has come back: it does so once. */
	readonly again: boolean;
	/** The nearest yet to what is being chased, since far behind it or since the hole became the goal. */
	readonly nearest: number | null;
	/** How long since that last got nearer. */
	readonly stuckMs: number;
	/** The farthest off while the line is up. */
	readonly farthest: number;
	/** How long since the breach line went; null before its first. */
	readonly restedMs: number | null;
	/** The way to the hole once the intruder is in; the marker stands at its `at`. */
	readonly way: Way | null;
	readonly wayAgeMs: number;
}

/** What a step sees of the run. */
export interface Seen {
	readonly phase: Phase;
	readonly phaseMs: number;
	/** The hole is open. */
	readonly opened: boolean;
	readonly player: Vec3;
	/** Where the intruder is, while it is outside. */
	readonly intruder: Vec3 | null;
	/** The distance it waits at (MissionTuning). */
	readonly wait: number;
	/** The game flies the player in, or their run is over: no line. */
	readonly held: boolean;
	readonly ship: Sdf1Layout;
	/** Whether nothing solid stands between two points. */
	readonly clear: (from: Vec3, to: Vec3) => boolean;
}

export function createNudge(told: readonly LineId[] = []): Nudge {
	return {
		line: null,
		told,
		again: false,
		nearest: null,
		stuckMs: 0,
		farthest: 0,
		restedMs: null,
		way: null,
		wayAgeMs: 0
	};
}

/** One fixed step. */
export function stepNudge(n: Nudge, seen: Seen, dtMs: number, text: MissionText): Nudge {
	void seen;
	void dtMs;
	void text;
	return n;
}

/** The way to the hole from `from`: straight at it when it can be seen, else round the ship. */
export function wayToBreach(ship: Sdf1Layout, from: Vec3, clear: Seen['clear']): Way {
	void from;
	void clear;
	return { at: ship.breach.center, rest: 0 };
}
