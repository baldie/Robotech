/**
 * The inside of a hosted room that steps one world (#2434; multiplayer spec
 * section 4.1, phase 4b item 4): the only truth about every player in it. The
 * room (./room) has the seats, their queues, the chat and the clock; this has
 * the `World`, each seat's player in it, and what each has been sent of it.
 *
 * Built from its rules alone: no page's word changes it but by the hands of its
 * own player. The room hands it in (`RoomOptions.world`), so a page that only
 * relays never loads the sim's server side.
 */
import type { WorldEvent } from '../../players/events';
import {
	createWorld,
	joinWorld,
	leaveWorld,
	playerIdOf,
	stepLate,
	stepWorld,
	withSeat,
	seatOf,
	type PlayerId,
	type World
} from '../../players/world';
import { holdable } from '../../players/held';
import { letGo, type Run, type RunInput, type RunRules } from '../../run';
import { createLatches, replayInput } from '../input';
import { ownHash } from '../own';
import { createSnapSender, type Snapshot, type SnapSender } from '../snapshots';
import { startRun } from '../start';
import { viewOf, type View } from '../view';
import { WAVES_START, WORLD_START } from './hostedWorld';
import type { Screen, SeatId } from './messages';
import type { SeatRead } from './room';
import { cleanScreen, fromWire, withSight } from './roomSight';

export interface RoomWorldOptions {
	readonly rules: RunRules;
	/** How a player starts; `WORLD_START`, or with waves `WAVES_START`, unless a test says. */
	readonly start?: (rules: RunRules) => Run;
	/** The pipes can lose a snapshot (core/net/snapshots). */
	readonly lossy?: boolean;
	/** Send each seat the exact hash of its own record every this many ticks: a test's. */
	readonly hashEvery?: number;
}

export interface RoomWorld {
	/** Whom a seat's token stands for: told to everybody, where the token never is. */
	playerOf(token: string): PlayerId;
	/** `seat` into the world: a new craft, or the one it has unless that player is MIA. All of it is sent anew. */
	enter(seat: SeatId, token: string, screen: Screen): void;
	has(seat: SeatId): boolean;
	/** The seat is freed: its player goes (core/players/world `leaveWorld`). */
	leave(seat: SeatId): void;
	/** The seat's hands are off the stick and the buttons. */
	letGo(seat: SeatId): void;
	screen(seat: SeatId, screen: Screen): void;
	/** The last snapshot the seat's page says it has. */
	took(seat: SeatId, snap: number | null): void;
	/** Whether the seat's player can wait where they are for a record that has not come (#3011). */
	holds(seat: SeatId): boolean;
	/**
	 * The room's tick, stepped once: each seat in `reads` on what it read, hands
	 * off (null), or waiting where they are ('held', #3011). A player whose seat
	 * is not in it stands still. Those in `late` first step on a record for a
	 * tick they waited through.
	 */
	step(
		tick: number,
		reads: ReadonlyMap<SeatId, SeatRead | null | 'held'>,
		late?: ReadonlyMap<SeatId, SeatRead>
	): void;
	/** What to send `seat` at `tick`; null while it is not in the world. */
	snap(seat: SeatId, tick: number): { readonly snap: Snapshot; readonly hash?: string } | null;
	/** `seat`'s view of the world now. */
	truth(seat: SeatId): View | null;
	/** The Intruders come in it (#3030): every page is told, and builds its rules to match. */
	readonly waves?: boolean;
	/** Null until somebody has entered. */
	readonly world: World | null;
}

interface Inside {
	readonly player: PlayerId;
	screen: Screen;
	sender: SnapSender;
}

/** `world` with somebody coming into it, back or new, after everybody was lost (#3030): its run is not over. */
function goesOn(world: World): World {
	if (!world.waves?.over) return world;
	const waves = { ...world.waves };
	delete (waves as { over?: unknown }).over;
	return { ...world, waves };
}

export function createRoomWorld(options: RoomWorldOptions): RoomWorld {
	const { rules, hashEvery } = options;
	const start =
		options.start ?? ((r: RunRules) => startRun(r, r.waves ? WAVES_START : WORLD_START));
	const seats = new Map<SeatId, Inside>();
	const latches = createLatches();
	let world: World | null = null;
	/** Whom the last tick did not step: each page is told, for its own throws (#2939). */
	let still: ReadonlySet<PlayerId> = new Set();
	const sender = () => createSnapSender({ lossy: !!options.lossy });
	/** `seat`'s hands this tick: a press waits in its latch until a step reads it. */
	const handsOf = ({ player, screen }: Inside, { record, presses }: SeatRead): RunInput => {
		const pending = latches.of(player);
		for (const p of presses) pending.pending.add(p);
		return replayInput(pending, withSight(fromWire(record), screen, seatOf(world!, player), rules));
	};
	return {
		playerOf: playerIdOf,
		enter(seat, token, screen) {
			const player = playerIdOf(token);
			if (world?.players[player]?.mia) world = leaveWorld(world, player, rules);
			if (!world) world = createWorld(start(rules), player);
			else if (!world.players[player]) world = joinWorld(goesOn(world), player, start(rules));
			latches.clear(player);
			seats.set(seat, { player, screen: cleanScreen(screen), sender: sender() });
		},
		has: (seat) => seats.has(seat),
		leave(seat) {
			const inside = seats.get(seat);
			if (!inside || !world) return;
			seats.delete(seat);
			latches.clear(inside.player);
			world = leaveWorld(world, inside.player, rules);
		},
		letGo(seat) {
			const inside = seats.get(seat);
			if (!inside || !world) return;
			latches.clear(inside.player);
			// Never `suspendRun`: the world goes on, however few are in it.
			world = withSeat(world, inside.player, letGo(seatOf(world, inside.player)));
		},
		screen(seat, screen) {
			const inside = seats.get(seat);
			if (inside) inside.screen = cleanScreen(screen);
		},
		took: (seat, snap) => seats.get(seat)?.sender.acked(snap),
		holds: (seat) => {
			const inside = seats.get(seat);
			return !!inside && !!world && holdable(seatOf(world, inside.player));
		},
		step(tick, reads, late) {
			if (!world) return;
			const events: WorldEvent[] = [];
			for (const [seat, read] of late ?? []) {
				const inside = seats.get(seat);
				if (!inside) continue;
				const out = stepLate(world, inside.player, handsOf(inside, read), rules);
				world = out.world;
				events.push(...out.events);
			}
			const inputs: Record<PlayerId, RunInput> = {};
			const idle = new Set<PlayerId>();
			const waiting = new Set<PlayerId>();
			for (const [seat, inside] of seats) {
				const read = reads.get(seat);
				if (read === undefined) idle.add(inside.player);
				else if (read === 'held') waiting.add(inside.player);
				else if (read) inputs[inside.player] = handsOf(inside, read);
			}
			still = idle;
			const out = stepWorld(world, inputs, rules, still, waiting);
			world = out.world;
			events.push(...out.events);
			for (const { sender: to } of seats.values()) to.happened(tick, events);
		},
		snap(seat, tick) {
			const inside = seats.get(seat);
			if (!inside || !world) return null;
			const view = viewOf(world, inside.player, rules, { still });
			const hashed = !!hashEvery && tick % hashEvery === 0;
			return {
				snap: inside.sender.send(tick, view),
				...(hashed ? { hash: ownHash(view, inside.player) } : {})
			};
		},
		truth(seat) {
			const inside = seats.get(seat);
			return inside && world ? viewOf(world, inside.player, rules, { still }) : null;
		},
		waves: !!rules.waves,
		get world() {
			return world;
		}
	};
}
