/**
 * The inside of a hosted room that steps one world (#2434; multiplayer spec
 * phase 4b item 4).
 */
import type { PlayerId, World } from '../../players/world';
import type { Run, RunRules } from '../../run';
import type { Snapshot } from '../snapshots';
import type { View } from '../view';
import type { Screen, SeatId } from './messages';
import type { SeatRead } from './room';

export interface RoomWorldOptions {
	readonly rules: RunRules;
	/** How a player starts; `WORLD_START` unless a test says. */
	readonly start?: (rules: RunRules) => Run;
	/** The pipes can lose a snapshot (core/net/snapshots). */
	readonly lossy?: boolean;
	/** Send each seat the exact hash of its own record every this many ticks: a test's. */
	readonly hashEvery?: number;
}

export interface RoomWorld {
	playerOf(token: string): PlayerId;
	enter(seat: SeatId, token: string, screen: Screen): void;
	has(seat: SeatId): boolean;
	leave(seat: SeatId): void;
	letGo(seat: SeatId): void;
	screen(seat: SeatId, screen: Screen): void;
	took(seat: SeatId, snap: number | null): void;
	step(tick: number, reads: ReadonlyMap<SeatId, SeatRead | null>): void;
	snap(seat: SeatId, tick: number): { readonly snap: Snapshot; readonly hash?: string } | null;
	truth(seat: SeatId): View | null;
	readonly world: World | null;
}

export function createRoomWorld(options: RoomWorldOptions): RoomWorld {
	void options;
	return {
		playerOf: () => '',
		enter() {},
		has: () => false,
		leave() {},
		letGo() {},
		screen() {},
		took() {},
		step() {},
		snap: () => null,
		truth: () => null,
		world: null
	};
}
