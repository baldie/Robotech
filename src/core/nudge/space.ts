/**
 * Mission text in space (#3829): when each line is due, on the sim clock.
 *
 * "Chase the intruder" greets as the controls become the player's, and comes back
 * once if they hang far behind the intruder without catching up. Once it is in,
 * whoever stops getting nearer to the hole is told of the breach, until they
 * head for it. Someone doing fine sees the greeting and nothing else.
 */
import { add, cross, length, scale, sub, type Vec3 } from '../math';
import type { Sdf1Layout } from '../mission/breach';
import { HULL_PAD, inAtTheMouth, type Phase } from '../mission/sequencer';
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
	wayMs: 500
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

/** One fixed step: the line that is due, if any. Never two at once: there is one place for one. */
export function stepNudge(n: Nudge, seen: Seen, dtMs: number, text: MissionText): Nudge {
	if (seen.held) return quiet(n);
	switch (seen.phase) {
		case 'free-flight':
			return greet(n, seen, text);
		case 'contact':
		case 'chase':
			return chased(n, seen, dtMs);
		case 'entry':
			return breached(n, seen, dtMs);
		case 'ended':
			return quiet(n);
	}
}

/** No line, and nobody lost: they start afresh from here. */
const quiet = (n: Nudge): Nudge =>
	n.line || n.nearest !== null || n.stuckMs ? { ...n, line: null, nearest: null, stuckMs: 0 } : n;

/** "Chase the intruder", as the controls become the player's (mission time starts there). */
function greet(n: Nudge, { phaseMs }: Seen, text: MissionText): Nudge {
	const known = text === 'first' && n.told.includes('chase');
	const due = !known && phaseMs > 0 && phaseMs <= NUDGE.holdMs;
	return due ? { ...n, line: { id: 'chase', ms: phaseMs } } : quiet(n);
}

/** Once more, for whoever has been far behind for a while and is not catching up. */
function chased(n: Nudge, seen: Seen, dtMs: number): Nudge {
	if (!seen.intruder) return quiet(n);
	const gap = length(sub(seen.intruder, seen.player));
	if (n.line) return heading(n, gap, dtMs, NUDGE.holdMs) ?? quiet(n);
	if (n.again || gap < seen.wait * NUDGE.farShare) return quiet(n);
	const next = stuck(n, gap, NUDGE.chaseGain, dtMs);
	return next.stuckMs < NUDGE.chaseLostMs ? next : { ...shown(next, 'chase', gap), again: true };
}

/** The breach, once the intruder is in at it, for whoever is not on their way there. */
function breached(n: Nudge, seen: Seen, dtMs: number): Nudge {
	if (seen.intruder || !seen.opened) return quiet(n);
	// The goal is the hole from here on: what was near the intruder says nothing of it.
	if (!n.way) n = quiet(n);
	const off = (way: Way) => length(sub(way.at, seen.player)) + way.rest;
	const looks = !n.way || n.wayAgeMs + dtMs >= NUDGE.wayMs;
	const way = looks ? wayToBreach(seen.ship, seen.player, seen.clear) : n.way!;
	const left = off(way);
	// Another way round is longer or shorter at a stroke: only the player's own flying counts.
	const jump = n.way ? left - off(n.way) : 0;
	n = {
		...n,
		way,
		wayAgeMs: looks ? 0 : n.wayAgeMs + dtMs,
		nearest: n.nearest === null ? null : n.nearest + jump,
		farthest: n.farthest + jump
	};
	if (n.line) {
		// From where they turned to it, so the way back out there does not count against them.
		return heading(n, left, dtMs) ?? { ...n, line: null, nearest: left, stuckMs: 0, restedMs: 0 };
	}
	const next = stuck(n, left, NUDGE.breachGain, dtMs);
	const restedMs = n.restedMs === null ? null : n.restedMs + dtMs;
	const due =
		next.stuckMs >= NUDGE.breachLostMs && (restedMs === null || restedMs >= NUDGE.breachRestMs);
	return { ...(due ? shown(next, 'breach', left) : next), restedMs };
}

/** How long since the player last got nearer to what is `off` metres away, by more than `gain`. */
const stuck = (n: Nudge, off: number, gain: number, dtMs: number): Nudge =>
	n.nearest === null || off < n.nearest - gain
		? { ...n, nearest: off, stuckMs: 0 }
		: { ...n, stuckMs: n.stuckMs + dtMs };

const shown = (n: Nudge, id: LineId, off: number): Nudge => ({
	...n,
	line: { id, ms: 0 },
	farthest: off
});

/** The line up a step longer; null once they are heading there, or it has been up `holdMs`. */
function heading(n: Nudge, off: number, dtMs: number, holdMs = Infinity): Nudge | null {
	const ms = n.line!.ms + dtMs;
	const farthest = Math.max(n.farthest, off);
	if (ms > holdMs || off < farthest - NUDGE.headingM) return null;
	return { ...n, line: { ...n.line!, ms }, farthest };
}

/** The point looked for in front of the hole: its own middle lies a hand's breadth off the hull. */
const DOORSTEP = 60;
/** Room the craft wants on every side of its line, metres: a point just past an edge is not flyable. */
const ROOM = 60;

/** The ways straight out of the ship's box from `from`, inside it, nearest first; `from` itself outside. */
function waysOut({ hull }: Sdf1Layout, from: Vec3): Vec3[] {
	const axes = ['x', 'y', 'z'] as const;
	const lo = (a: (typeof axes)[number]) => hull.min[a] - HULL_PAD;
	const hi = (a: (typeof axes)[number]) => hull.max[a] + HULL_PAD;
	if (axes.some((a) => from[a] <= lo(a) || from[a] >= hi(a))) return [from];
	return axes
		.flatMap((a) => [
			{ ...from, [a]: lo(a) - 1 },
			{ ...from, [a]: hi(a) + 1 }
		])
		.sort((p, q) => length(sub(p, from)) - length(sub(q, from)));
}

/** Whether there is room to fly from `from` to `to`. */
function roomy(from: Vec3, to: Vec3, clear: Seen['clear']): boolean {
	if (!clear(from, to)) return false;
	const d = sub(to, from);
	const l = length(d);
	if (l < ROOM) return true;
	const f = scale(d, 1 / l);
	const side = cross(f, Math.abs(f.y) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 });
	const right = scale(side, ROOM / length(side));
	const up = cross(right, f);
	// All round it, and halfway out: the bow of a carrier is narrow enough to slip between four lines.
	for (let k = 0; k < 8; k++) {
		const a = (k * Math.PI) / 4;
		const r = k % 2 ? 0.5 : 1;
		const o = add(scale(right, r * Math.cos(a)), scale(up, r * Math.sin(a)));
		if (!clear(add(from, o), add(to, o))) return false;
	}
	return true;
}

/**
 * The way to the hole from `from`: straight at it when there is room to fly
 * there, else out of the ship's box and round it as the intruder goes
 * (mission/sequencer `inAtTheMouth`), cut short to the furthest point along
 * that there is room to fly to. The hole is given only when it is in sight.
 */
export function wayToBreach(ship: Sdf1Layout, from: Vec3, clear: Seen['clear']): Way {
	const { center, normal } = ship.breach;
	const door = add(center, scale(normal, DOORSTEP));
	const outs = waysOut(ship, from);
	const out =
		outs.find((p) => roomy(from, p, clear)) ?? outs.find((p) => clear(from, p)) ?? outs[0]!;
	// Its last two are the hole and the far side of it.
	const points = [...(out === from ? [] : [out]), ...inAtTheMouth(ship, out).slice(0, -2), door];
	const last = points.length - 1;
	let i = last;
	while (i > 0 && !roomy(from, points[i]!, clear)) i--;
	let rest = 0;
	for (let k = i + 1; k <= last; k++) rest += length(sub(points[k]!, points[k - 1]!));
	return { at: i === last ? center : points[i]!, rest };
}
