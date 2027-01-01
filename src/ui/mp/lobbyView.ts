/**
 * What the lobby's page says and where its marker goes (#4494), apart from the
 * page so it can be tested. A stub: the tests come first.
 */
import type { LobbyInfo, RosterEntry, SeatId } from '../../core/net/mp/messages';

export interface LobbySight {
	readonly you: SeatId | null;
	readonly roster: readonly RosterEntry[];
	/** Null once the game has begun. */
	readonly lobby: LobbyInfo | null;
	/** This page has the level loaded. */
	readonly loaded: boolean;
}

export interface PlayerRow {
	readonly id: SeatId;
	readonly name: string;
	readonly colour: string;
	readonly host: boolean;
	readonly state: string;
}

export function playerRows(_sight: LobbySight): readonly PlayerRow[] {
	return [];
}

/** The line over Start. */
export function lobbyLine(_sight: LobbySight): string {
	return '';
}

/** What Start says; null where there is none to press. */
export function startLabel(_sight: LobbySight): string | null {
	return null;
}

export type Way = 'up' | 'down' | 'left' | 'right';
export interface Spot {
	readonly row: number;
	readonly col: number;
}

/** From `at` one step `way` over rows of so many things each; null where there is nothing at all. */
export function stepSpot(_rows: readonly number[], _at: Spot | null, _way: Way): Spot | null {
	return null;
}
