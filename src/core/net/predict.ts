/**
 * The client's prediction (#2432; multiplayer spec section 4.7, phase 4b item
 * 2): a page steps its own player at once, on its own hands, and is put right
 * by what the server says of each step later. The pipe is somebody else's
 * (core/net/mp/sharedClient, the hosted room's client): records and truths in,
 * the view to draw out.
 *
 * - **The step is the server's own** (core/run `stepPlayer`), against the
 *   latest world it was told of. What a round does to a foe is the server's to
 *   say: the prediction leaves every foe, wave and mission as it was told them.
 * - **The cars this player hurled** fly on with each step (#2857, core/run
 *   `hurledOn`), and from a truth to the page's own tick. What they do where
 *   they come down is the server's to say. So do the foes they threw (#2866,
 *   `thrownOn`). Neither moves on a tick the server holds the world still
 *   (MIA, a cut): the cars by the server's own rule (#2870, core/run
 *   `worldHeld`), the foes once its word shows them stopped.
 * - **A planted beacon** rides its falling roof down at the page's own clock,
 *   which is what the fall is drawn by (#3169, `RunRules.ruins.beaconOn`).
 * - **The log** holds each record, act and clear the server has not spoken for,
 *   with the state predicted after it.
 * - **A truth** (`take`) speaks for the log up to one entry. Where the state
 *   predicted there agrees (core/net/own `near`), only the world is new, and it
 *   goes under the player as predicted: no step is run again. Where it does
 *   not, or the player has changed the world in a way the truth is too old to
 *   know (a pickup, a broken pane), the log is replayed from the truth.
 * - **A replay is spread out**: a step costs a phone several milliseconds and
 *   a slow pipe holds dozens, so at most `REPLAY_PER_STEP` are replayed a tick,
 *   behind the state still drawn, and the page moves over when it is whole.
 * - **The move is eased** (`ease`) over 100 ms, for the page to add to what it
 *   draws. Past `EASE_MOST` it is a cut.
 */
import { STEP_MS } from '../loop';
import {
	add,
	length,
	multiply,
	normalizeQuat,
	scale,
	slerp,
	sub,
	type Quat,
	type Vec3
} from '../math';
import { stepEvents, type WorldEvent } from '../players/events';
import { createWorld, OWNER, seatOf, SOLO, type PlayerId, type World } from '../players/world';
import {
	hurledOn,
	letGo,
	noPresses,
	stepPlayer,
	thrownBy,
	thrownOn,
	worldHeld,
	type Run,
	type RunRules
} from '../run';
import { applyAct, type RunAct } from './acts';
import { createLatch, handsOnly, latch, replayInput, type Latch } from './input';
import type { InputRecord, Press } from './messages';
import { isDesync, near, ownHash, ownOf, poseError, type PoseError } from './own';
import { KEPT, type View } from './view';

/** The most records replayed on one tick. */
export const REPLAY_PER_STEP = 6;
/** A correction is drawn out over this many ticks: 100 ms. */
export const EASE_STEPS = 6;
/** Past this many metres a correction is a cut. */
export const EASE_MOST = 5;

/** How far prediction and truth have been apart. */
export interface Drift {
	/** Truths compared with what was predicted. */
	readonly snaps: number;
	/** ...and of them, those whose pose was off by more than the tolerance (core/net/own). */
	readonly desyncs: number;
	readonly worst: PoseError;
	/** Exact hashes compared (tests alone send them), and those that differed. */
	readonly hashes: number;
	readonly hashMisses: number;
	/** Times the state predicted was wrong and replaced. */
	readonly corrections: number;
	/** Steps run again. */
	readonly replayed: number;
	/** Corrections too long to ease. */
	readonly cuts: number;
}

/** What is left to draw of a correction: added to the body's pose, it is where it was drawn before. */
export interface Ease {
	readonly body: 'craft' | 'foot' | 'car';
	readonly offset: Vec3;
	/** The craft's: turns what is drawn. */
	readonly turn: Quat;
	/** The pilot's and the car's: added to the way they face. */
	readonly facing: number;
}

export interface Truth {
	/** The last entry it speaks for: a record by its tick, a start or an act by its number. */
	readonly through: { readonly tick: number } | { readonly seq: number };
	readonly view: View;
	/** The server's `ownHash` of it. */
	readonly hash?: string;
}

export interface Predictor {
	/** The view to draw. */
	readonly run: View;
	/** Records the server has not spoken for. */
	readonly unacked: number;
	readonly drift: Drift;
	/** A new run, its number for `take`: what came before it is forgotten. */
	begin(view: View, rules: RunRules): number;
	/** One tick on `record`, and what this player did in it. */
	step(
		record: InputRecord,
		rules: RunRules
	): { readonly run: View; readonly held?: 'card'; readonly events: readonly WorldEvent[] };
	/** Something between ticks (core/net/acts), and its number for `take`. */
	act(act: RunAct, rules: RunRules): number;
	/** The device was cleared. */
	clear(): void;
	take(truth: Truth): void;
	/** Takes the tick's turn at replaying now, for a look at `run` before its `step`; `step` does so itself otherwise. */
	settle(): void;
	/** What is left of the last correction, `alpha` of the way through the tick; null for none. */
	ease(alpha: number): Ease | null;
}

/** A state of the log: the view, and the presses no step has read yet. */
interface State {
	readonly run: View;
	readonly pending: ReadonlySet<Press>;
}

/** What an entry of the log makes of the state before it. */
interface Made {
	readonly state: State;
	/** `Entry.claims`. */
	readonly claims: boolean;
}

interface Entry {
	readonly seq: number;
	readonly tick: number | null;
	readonly apply: (from: State) => Made;
	state: State;
	/** Its player changed the world: a truth from before it does not know. */
	claims: boolean;
	/** The same on the line being replayed, once that has come this far. */
	again: Made | null;
}

const NOTHING: ReadonlySet<Press> = new Set();

/** What of the world is the server's alone to move: a prediction keeps it as told. */
const TOLD_ONLY = ['lead', 'waves', 'mission', 'missionBefore', 'intruderHealth', 'raid'] as const;

/** The world's fields a player's own step can change, for `claimed`. The clock and the trains' doors move every tick. */
const CLAIMED = (Object.keys(OWNER) as (keyof typeof OWNER)[]).filter(
	(k) =>
		(OWNER[k] === 'world' || k === 'cars' || k === 'cassette' || k === 'beacon') &&
		k !== 'clock' &&
		k !== 'tramHolds' &&
		!(KEPT as readonly string[]).includes(k)
);

type Loose = { -readonly [K in keyof Run]: Run[K] };

/** `next` as a client may have it: hits are the server's, unless the foe is in this player's hands. */
function predicted(was: Run, next: Run): View {
	const out: Loose = { ...next };
	for (const k of KEPT) delete out[k];
	if (!was.mode?.grip && !next.mode?.grip)
		for (const k of TOLD_ONLY) {
			if (k in was) Object.assign(out, { [k]: was[k] });
			else delete (out as Partial<Loose>)[k];
		}
	return out as View;
}

/** Whether the player changed the world between `was` and `next`. */
function claimed(was: Run, next: Run): boolean {
	return (
		CLAIMED.some((k) => was[k] !== next[k]) ||
		was.hangar?.wreck !== next.hangar?.wreck ||
		(was.ram !== next.ram &&
			!(
				near(was.ram?.foeDrift, next.ram?.foeDrift) && near(was.ram?.foeOffset, next.ram?.foeOffset)
			))
	);
}

/**
 * The world of `told` with the player of `mine` in it, on `mine`'s clock, and
 * the cars and foes they threw flown on to it, a planted beacon on its roof.
 * `since` is the player's own line from `told` to `mine`, a state after each
 * entry of the log.
 */
function under(
	told: View,
	mine: View,
	since: readonly View[],
	me: PlayerId,
	rules: RunRules
): View {
	const world = createWorld(told, me);
	const own = createWorld(mine, me);
	const joined: World = { ...world, players: own.players, machines: own.machines };
	// The seat's fields whole, absent ones absent: none of `told`'s own may show through.
	const out: Record<string, unknown> = { ...told };
	for (const k of Object.keys(OWNER)) delete out[k];
	Object.assign(out, seatOf(joined, me), { clock: mine.clock });
	delete out['tramHolds'];
	if (mine.tramHolds) out['tramHolds'] = mine.tramHolds;
	if (told.others) out['others'] = told.others;
	const late = Math.round((mine.clock - told.clock) / STEP_MS);
	const run = out as unknown as Run;
	const flown = run.hurled ? late - heldTicks(run, told, since, rules) : late;
	return onRoof(thrownOn(hurledOn(run, me, flown, rules), me, late, rules), rules);
}

/** `run` with a planted beacon where its roof is at the run's clock (#3169). */
const onRoof = (run: Run, rules: RunRules): View => (rules.ruins?.beaconOn(run) ?? run) as View;

/** Of the ticks from `told` along `since`, those the world of `run` stood still on (#2870): the player's own hold as it was on each. */
function heldTicks(run: Run, told: View, since: readonly View[], rules: RunRules): number {
	let held = 0;
	let was = told;
	for (const now of since) {
		const { clock, death, windowCut = null } = was;
		if (now.clock !== clock && worldHeld({ ...run, clock, death, windowCut }, rules)) held++;
		was = now;
	}
	return held;
}

const NO_ERROR: PoseError = { metres: 0, radians: 0 };
const NO_TURN: Quat = { x: 0, y: 0, z: 0, w: 1 };
const conj = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

/** What takes the body as `to` has it back to where `from` had it; null when they are in different ones. */
function shift(from: Run, to: Run): Ease | null {
	const faced = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
	if (from.drive || to.drive)
		return from.drive && to.drive && from.drive.id === to.drive.id
			? {
					body: 'car',
					offset: sub(from.drive, to.drive),
					turn: NO_TURN,
					facing: faced(from.drive.heading, to.drive.heading)
				}
			: null;
	if (from.foot || to.foot)
		return from.foot && to.foot
			? {
					body: 'foot',
					offset: sub(from.foot.position, to.foot.position),
					turn: NO_TURN,
					facing: faced(from.foot.facing, to.foot.facing)
				}
			: null;
	return {
		body: 'craft',
		offset: sub(from.craft.position, to.craft.position),
		turn: normalizeQuat(multiply(from.craft.orientation, conj(to.craft.orientation))),
		facing: 0
	};
}

const part = (e: Ease, k: number): Ease => ({
	body: e.body,
	offset: scale(e.offset, k),
	turn: slerp(NO_TURN, e.turn, k),
	facing: e.facing * k
});

/**
 * What the server makes of a record before it steps it, on the run it steps
 * (#2434): the prediction makes the same of it, each time it is replayed.
 */
export type HandsOf = (record: InputRecord, run: Run, rules: RunRules) => InputRecord;

export function createPredictor(me: PlayerId = SOLO, hands: HandsOf = handsOnly): Predictor {
	let state: State = { run: {} as View, pending: NOTHING };
	let log: Entry[] = [];
	let seq = 0;
	/** The replay under way: the line it has made, and the entries of the log it has done. */
	let redo: { state: State; done: number } | null = null;
	/** How far off the page was when that replay began: known, and on its way out. */
	let known: PoseError = NO_ERROR;
	/** This tick's turn at easing and replaying is taken: `settle` came before `step`. */
	let turned = false;
	/** The last entry the server has spoken for, as it had it. */
	let heard: Entry | null = null;
	/** The last world told, for a line that ends after a newer one came. */
	let told: View | null = null;
	let easing: { from: Ease; left: number } | null = null;
	/** The rules last stepped by. */
	let rules: RunRules;
	const drift = {
		snaps: 0,
		desyncs: 0,
		worst: { metres: 0, radians: 0 } as PoseError,
		hashes: 0,
		hashMisses: 0,
		corrections: 0,
		replayed: 0,
		cuts: 0
	};

	const push = (tick: number | null, apply: Entry['apply']): Entry => {
		const made = apply(state);
		const entry: Entry = { seq: ++seq, tick, apply, ...made, again: null };
		log.push(entry);
		state = made.state;
		return entry;
	};
	/** An entry that is no step: `f` of the state before it. */
	const between =
		(f: (from: State) => State): Entry['apply'] =>
		(from) => {
			const next = f(from);
			return { state: next, claims: claimed(from.run, next.run) };
		};

	/** The step on `record`, and what it did, for the one time it is told. */
	const stepOn = (record: InputRecord, rules: RunRules, from: State) => {
		const own: Latch = from.pending.size ? { pending: new Set(from.pending) } : createLatch();
		latch(own, record);
		const step = stepPlayer(from.run, replayInput(own, hands(record, from.run, rules)), rules);
		const after = predicted(from.run, step.run);
		// Those in the air before the step: one it hurled itself leaves the hand on it. Their
		// flight, and a beacon's ride down, are no claim on the world, only the room's own
		// ahead of its word.
		const flying = from.run.hurled && new Set(from.run.hurled.map((h) => h.car));
		let run = after;
		if (after.clock !== from.run.clock) {
			if (flying && !worldHeld(from.run, rules))
				run = hurledOn(run as Run, me, 1, rules, flying) as View;
			run = onRoof(thrownOn(run as Run, me, 1, rules, thrownBy(from.run, me)), rules);
		}
		return {
			step,
			state: { run, pending: own.pending.size ? own.pending : NOTHING },
			claims: claimed(from.run, after)
		};
	};

	/** The page moves over to `next`; what it leaves behind is eased away. */
	const moveTo = (next: State) => {
		drift.corrections++;
		const by = shift(state.run, next.run);
		const had =
			easing && by?.body === easing.from.body ? part(easing.from, easing.left / EASE_STEPS) : null;
		const from: Ease | null =
			by && had
				? {
						body: by.body,
						offset: add(by.offset, had.offset),
						turn: normalizeQuat(multiply(had.turn, by.turn)),
						facing: by.facing + had.facing
					}
				: by;
		const cut = !from || length(from.offset) > EASE_MOST;
		if (cut) drift.cuts++;
		easing = cut ? null : { from, left: EASE_STEPS };
		state = next;
	};

	/** Whether any of the log's own changes to the world are still to be told of. */
	const claiming = () => log.some((e) => e.claims);

	/** The player's own states since the server's last word. */
	const since = () => log.map((e) => e.state.run);

	/** Once a tick: the last correction eases on, and a replay gets its share. */
	const turn = () => {
		if (easing && --easing.left <= 0) easing = null;
		replay(REPLAY_PER_STEP);
	};

	/** Runs the replay on by at most `most` steps, and moves over when it reaches the page. */
	const replay = (most: number) => {
		if (!redo) return;
		let steps = 0;
		while (redo.done < log.length) {
			const entry = log[redo.done]!;
			if (entry.tick !== null) {
				if (steps >= most) return;
				steps++;
				drift.replayed++;
			}
			entry.again = entry.apply(redo.state);
			redo.state = entry.again.state;
			redo.done++;
		}
		const whole = redo.state;
		redo = null;
		for (const e of log) {
			if (e.again) ({ state: e.state, claims: e.claims } = e.again);
			e.again = null;
		}
		const same = near(ownOf(whole.run, me), ownOf(state.run, me));
		// Only the world was behind: nothing of the player's moves.
		if (same) state = whole;
		else moveTo(whole);
		if (told && !claiming()) state = { ...state, run: under(told, state.run, since(), me, rules) };
	};

	return {
		get run() {
			return state.run;
		},
		get unacked() {
			return log.reduce((n, e) => n + (e.tick === null ? 0 : 1), 0);
		},
		drift,
		begin(view, by) {
			rules = by;
			log = [];
			redo = null;
			easing = null;
			told = null;
			heard = null;
			state = { run: view, pending: NOTHING };
			return push(
				null,
				between((from) => from)
			).seq;
		},
		step(record, by) {
			rules = by;
			if (!turned) turn();
			turned = false;
			const was = state.run;
			// Stepped once here, for what it did; the log steps it again only to correct.
			const first = stepOn(record, by, state);
			let once: Made | null = first;
			push(record.tick, (from) => {
				const { state: next, claims } = once ?? stepOn(record, by, from);
				once = null;
				return { state: next, claims };
			});
			const { held } = first.step;
			const seen: Run = { ...was, others: { ...(was.others ?? ALONE), worldMoved: MOVED } };
			const events = stepEvents(me, seen, first.step, by).filter(
				(e) => !!e.who && 'player' in e.who && e.who.player === me
			);
			return { run: state.run, ...(held ? { held } : {}), events };
		},
		act: (act, rules) =>
			push(
				null,
				between((from) => ({
					...from,
					run: (act.kind === 'suspend' && from.run.others
						? letGo(from.run)
						: applyAct(from.run, rules, act)) as View
				}))
			).seq,
		clear() {
			push(
				null,
				between((from) => ({ run: noPresses(from.run) as View, pending: NOTHING }))
			);
		},
		take({ through, view, hash }) {
			const speaksFor = (e: Entry) =>
				'tick' in through ? e.tick === through.tick : e.seq === through.seq;
			const at = log.findIndex(speaksFor);
			// Of a run that is over, or older than one heard already. The last one again is
			// news: with no record to read, the server has stepped on without one.
			const entry = at < 0 ? (heard && speaksFor(heard) ? heard : null) : log[at]!;
			if (!entry) return;
			log = log.slice(at + 1);
			if (redo) redo.done = Math.max(0, redo.done - at - 1);
			told = view;
			// A replay that has passed this entry is the client's word for it now.
			const line = entry.again?.state ?? entry.state;
			drift.snaps++;
			// The worst is of what the page drew. It counts once while a replay is putting it
			// right: again only for what that replay did not know of.
			const drawn = poseError(entry.state.run, view);
			const error = entry.again ? poseError(line.run, view) : drawn;
			const more =
				redo && !entry.again
					? {
							metres: Math.abs(error.metres - known.metres),
							radians: Math.abs(error.radians - known.radians)
						}
					: error;
			if (isDesync(more)) drift.desyncs++;
			drift.worst = {
				metres: Math.max(drift.worst.metres, drawn.metres),
				radians: Math.max(drift.worst.radians, drawn.radians)
			};
			if (hash !== undefined) {
				drift.hashes++;
				if (hash !== ownHash(line.run, me)) drift.hashMisses++;
			}
			const right =
				near(ownOf(line.run, me), ownOf(view, me)) &&
				near(line.run.clock, view.clock) &&
				near(line.run.tramHolds, view.tramHolds);
			const passed = !!entry.again;
			heard = { ...entry, state: { run: view, pending: line.pending }, again: null };
			// Nothing since: the page has the server's own word, to the last bit.
			if (!log.length) {
				redo = null;
				const next = { run: view, pending: line.pending };
				if (right) state = next;
				else moveTo(next);
				return;
			}
			// A replay that is past this goes on to its end, right or not: begun again at every
			// truth that disagrees it would never reach the page. The next truth after it is
			// measured against what it made, and begins another.
			if (passed) {
				if (right && !claiming())
					state = { ...state, run: under(view, state.run, since(), me, rules) };
				return;
			}
			if (right && !claiming()) {
				redo = null;
				state = { ...state, run: under(view, state.run, since(), me, rules) };
				return;
			}
			for (const e of log) e.again = null;
			known = drawn;
			redo = { state: { run: view, pending: line.pending }, done: 0 };
		},
		settle() {
			turn();
			turned = true;
		},
		ease(alpha) {
			return easing ? part(easing.from, (easing.left - alpha) / EASE_STEPS) : null;
		}
	};
}

/** The step the events are told of is this player's alone: the world's are the server's to tell. */
const MOVED = { holds: undefined };
const ALONE = { onFoot: [], racks: [] };
