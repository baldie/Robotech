/**
 * Two or more predicting clients of one stepped world (#2432; multiplayer spec
 * section 11), each on its own simulated pipe, all on one manual clock. The
 * relay's harness (./harness) has a room that steps nothing; this one's keeps a
 * `World`, reads one record a seat a tick from a queue (section 4.3) and sends
 * each seat its view, as what changed since the last one it says it has
 * (../snapshots, #2433), in JSON. Phase 4b item 4 puts the same inside the hosted room.
 *
 * `clock: 'host'` steps the world at 60 Hz off the clock and sends every third
 * tick; `clock: 'client'` steps it once a record its one client sends, and
 * answers each (single player).
 */
import type { PlayerId } from '../../players/id';
import { createWorld, joinWorld, stepWorld, type World } from '../../players/world';
import type { Run, RunInput, RunRules } from '../../run';
import { fingerprint } from '../../world/fingerprint';
import { createLatches, handsOnly, latch, replayInput } from '../input';
import type { InputRecord } from '../messages';
import { exact, ownHash } from '../own';
import { createPredictor, type Predictor } from '../predict';
import { createSnapReceiver, createSnapSender, type Snapshot } from '../snapshots';
import { viewOf, type View } from '../view';
import { createManualClock, type ManualClock } from './clock';
import { createSimTransport, type SimOptions } from './sim';

/** Records a message, ticks a snapshot, and how long a queue may stay (spec section 4.3). */
const BATCH = 3;
const SNAP_EVERY = 3;
const QUEUE_LONG = 6;
/** Records a message holds at most, repeats and all. */
const MESSAGE_MOST = 60;

interface Up {
	readonly records: readonly InputRecord[];
	/** The last snapshot the client took (#2433). */
	readonly snap: number | null;
}
interface Down {
	/** The last record the world was stepped on. */
	readonly ack: number;
	readonly snap: Snapshot;
	readonly hash?: string;
}

export interface WorldHarnessOptions {
	/** Each player's run at the start. */
	readonly starts: readonly Run[];
	readonly rules: RunRules;
	readonly clock: 'host' | 'client';
	readonly pipe?: SimOptions;
	readonly seed?: number;
	/** What player `i`'s hands do on their client tick; null once they have let go for good. */
	readonly script: (player: number, tick: number) => InputRecord | null;
	/** Hashes each seat's own record every this many ticks. */
	readonly hashEvery?: number;
	/** Hears each player's client after every tick of theirs. */
	readonly watch?: (player: number, tick: number, client: Predictor) => void;
}

export interface DownCount {
	/** Snapshots sent, and of them those sent whole. */
	readonly snaps: number;
	readonly keyframes: number;
	/** What the client has heard happen, in order: each its tick and its kind. */
	readonly heard: readonly string[];
}

export interface WorldHarness {
	readonly clock: ManualClock;
	readonly world: World;
	readonly ticks: number;
	readonly clients: readonly Predictor[];
	/** What the server has of player `i`, as it would send it now. */
	truth(player: number): View;
	/** Every snapshot applied: whether the client's world was then the server's at that tick. */
	readonly applied: readonly {
		readonly player: number;
		readonly tick: number;
		readonly same: boolean;
		/** ...and whether what came off the wire was, to the last field, the view that was sent (#2433). */
		readonly whole: boolean;
	}[];
	/** What each client's pipe has carried down (#2433). */
	readonly wire: readonly DownCount[];
	/** Everything the world told its players, in order, for `DownCount.heard`. */
	readonly happened: readonly string[];
	/** Moves the clock on `ticks` ticks. */
	run(ticks: number): void;
	/** Stops the world where it is and lets the pipes run dry: `ticks` more of the clock. */
	drain(ticks: number): void;
}

/** Everybody's part of a view, as one string. */
const shared = ({ lead, waves, mission, cars, broken, street, supplies }: View) =>
	fingerprint({ lead, waves, mission, cars, broken, street, supplies });

const idOf = (i: number): PlayerId => `p${i}`;

export function createWorldHarness(options: WorldHarnessOptions): WorldHarness {
	const { rules, starts } = options;
	const clock = createManualClock();
	let world = createWorld(starts[0]!, idOf(0));
	for (let i = 1; i < starts.length; i++) world = joinWorld(world, idOf(i), starts[i]!);
	const latches = createLatches();
	let ticks = 0;
	let halted = false;
	/** The world as it was sent, by its tick; and each seat's whole view, by seat and tick. */
	const sent = new Map<number, string>();
	const views = new Map<string, string>();
	const applied: { player: number; tick: number; same: boolean; whole: boolean }[] = [];
	const wire = starts.map(() => ({ snaps: 0, keyframes: 0, heard: [] as string[] }));
	const happened: string[] = [];
	const truth = (i: number) => viewOf(world, idOf(i), rules);
	const seats = starts.map((_, i) => {
		const pipe = createSimTransport<Up, string>(clock, {
			...options.pipe,
			seed: ((options.seed ?? 1) * 7919 + i * 104729) >>> 0
		});
		const client = createPredictor(idOf(i));
		client.begin(truth(i), rules);
		const queue: InputRecord[] = [];
		const seat = {
			pipe,
			client,
			queue,
			last: null as InputRecord | null,
			sent: [] as InputRecord[],
			unsent: 0,
			sender: createSnapSender({ lossy: pipe.server.lossy || !!options.pipe?.reorder }),
			receiver: createSnapReceiver()
		};
		pipe.server.onMessage(({ records, snap }) => {
			seat.sender.acked(snap);
			for (const r of records) {
				if (queue.some((q) => q.tick === r.tick) || r.tick <= (seat.last?.tick ?? -1)) continue;
				const at = queue.findIndex((q) => q.tick > r.tick);
				queue.splice(at < 0 ? queue.length : at, 0, r);
				if (options.clock === 'client') tick();
			}
		});
		pipe.client.onMessage((text) => {
			const m = JSON.parse(text) as Down;
			// One that was overtaken says nothing new.
			const got = seat.receiver.take(m.snap);
			if (!got) return;
			const { tick } = m.snap;
			for (const { tick: t, events } of got.events)
				wire[i]!.heard.push(...events.map((e) => `${t} ${e.kind}`));
			seat.sent = seat.sent.filter((r) => r.tick > m.ack);
			client.take({
				through: { tick: m.ack },
				view: got.view,
				...(m.hash === undefined ? {} : { hash: m.hash })
			});
			applied.push({
				player: i,
				tick,
				same: shared(client.run) === sent.get(tick),
				whole: exact(got.view) === views.get(`${i} ${tick}`)
			});
		});
		return seat;
	});
	/** The seat's hands this tick: its next record, or the last one's levels with no presses. */
	const handsOf = (i: number): RunInput => {
		const seat = seats[i]!;
		const pending = latches.of(idOf(i));
		while (seat.queue.length > QUEUE_LONG) latch(pending, (seat.last = seat.queue.shift()!));
		const next = seat.queue.shift();
		if (next) seat.last = next;
		const record = next ?? { ...seat.last!, presses: [] };
		latch(pending, record);
		return replayInput(pending, handsOnly(record));
	};
	function tick() {
		// The world begins once everybody in it has said something.
		if (seats.some((s) => !s.last && !s.queue.length)) return;
		const inputs = Object.fromEntries(seats.map((_, i) => [idOf(i), handsOf(i)]));
		const out = stepWorld(world, inputs, rules);
		world = out.world;
		ticks++;
		for (const s of seats) s.sender.happened(ticks, out.events);
		happened.push(...out.events.map((e) => `${ticks} ${e.kind}`));
		const { hashEvery } = options;
		const hashed = !!hashEvery && ticks % hashEvery === 0;
		if (options.clock === 'host' && ticks % SNAP_EVERY && !hashed) return;
		send(hashed);
	}
	function send(hashed: boolean) {
		seats.forEach((s, i) => {
			const view = truth(i);
			if (!i) sent.set(ticks, shared(view));
			views.set(`${i} ${ticks}`, exact(JSON.parse(JSON.stringify(view))));
			const down: Down = {
				ack: s.last!.tick,
				snap: s.sender.send(ticks, view),
				...(hashed ? { hash: ownHash(view, idOf(i)) } : {})
			};
			wire[i]!.snaps++;
			if (down.snap.base === null) wire[i]!.keyframes++;
			s.pipe.server.send(JSON.stringify(down));
		});
	}
	let frame = 0;
	const step = () => {
		seats.forEach((s, i) => {
			const record = options.script(i, frame);
			if (record) {
				s.client.step(record, rules);
				s.sent.push(record);
				s.unsent++;
			} else s.client.settle();
			options.watch?.(i, frame, s.client);
			const full = s.unsent >= (options.clock === 'client' ? 1 : BATCH);
			if (!full && (record || !s.unsent) && !(s.pipe.client.lossy && !record && s.sent.length))
				return;
			// What the pipe may have lost is said again until it is acknowledged (spec section 4.3).
			const records = s.pipe.client.lossy ? s.sent.slice(-MESSAGE_MOST) : s.sent.slice(-s.unsent);
			s.unsent = 0;
			s.pipe.client.send({ records, snap: s.receiver.tick });
		});
		// Halted, the last snapshot is said until it is heard: a pipe may lose it.
		if (halted) send(false);
		else if (options.clock === 'host') tick();
		frame++;
		clock.at(((frame + 1) * 1000) / 60, step);
	};
	clock.at(1000 / 60, step);
	return {
		clock,
		get world() {
			return world;
		},
		get ticks() {
			return ticks;
		},
		clients: seats.map((s) => s.client),
		truth,
		applied,
		wire,
		happened,
		run: (n) => clock.advance((n * 1000) / 60),
		drain(n) {
			halted = true;
			clock.advance((n * 1000) / 60);
		}
	};
}
